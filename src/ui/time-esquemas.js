// @ts-check

import { FORMACOES, criarEsquema } from '../nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../nucleo/esquemas-prontos.js';
import { listarEsquemas, carregarEsquema, salvarEsquema } from '../nucleo/persistencia.js';
import { limitar01 } from '../nucleo/util.js';

/**
 * Parâmetros do time e escolha de esquemas (sem DOM): os quatro controles do
 * time (contrato 1.1), a lista de esquemas que a barra oferece (formações,
 * prontos e salvos) e a gravação com nome. Só monta e valida esquemas com o
 * núcleo; não tem regra de jogo.
 */

/** @typedef {import('../nucleo/esquema.js').Esquema} Esquema */
/** @typedef {import('../nucleo/persistencia.js').StorageLike} StorageLike */
/** @typedef {keyof import('../nucleo/esquema.js').TimeEsquema} CampoTime */

/**
 * Os parâmetros do time, na ordem do painel (os quatro do contrato 1.1 e a
 * progressão, D40).
 * @type {ReadonlyArray<{ campo: CampoTime, rotulo: string, dica: string }>}
 */
export const PARAMETROS_TIME = Object.freeze([
  { campo: 'alturaLinha', rotulo: 'Altura da linha', dica: 'Limita só o quanto a linha defensiva sobe além da posição desenhada ao seguir a bola (0 = não sobe além da posição desenhada, 1 = pode subir até o gol adversário).' },
  { campo: 'compactacao', rotulo: 'Compactação', dica: 'Quanto o bloco se aproxima da bola.' },
  { campo: 'largura', rotulo: 'Largura', dica: 'Quanto o time se abre pelos lados.' },
  { campo: 'pressao', rotulo: 'Pressão', dica: 'Quão cedo o time vai buscar a bola.' },
  { campo: 'progressao', rotulo: 'Progressão', dica: 'Quanto o time arrisca para frente, mesmo quando não é a melhor opção (0 = joga como hoje; 100% = arrisca mais para frente).' },
]);

/** Passo dos controles (0-1). */
export const PASSO_TIME = 0.01;

/** @param {unknown} campo @returns {campo is CampoTime} */
export function ehCampoTime(campo) {
  return PARAMETROS_TIME.some((p) => p.campo === campo);
}

/**
 * Esquema com um parâmetro do time trocado. O valor é limitado a 0-1 e
 * arredondado em centésimos; campo desconhecido ou valor que não é número
 * finito lança erro (a tela nunca os envia). Sem mudança, devolve o mesmo
 * esquema.
 * @param {Esquema} esquema
 * @param {string} campo
 * @param {number} valor
 * @returns {Esquema}
 */
export function comParametroTime(esquema, campo, valor) {
  if (!ehCampoTime(campo)) {
    throw new Error(`Parâmetro do time desconhecido: ${String(campo)}. Use ${PARAMETROS_TIME.map((p) => p.campo).join(', ')}.`);
  }
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new RangeError(`Valor inválido: ${String(valor)}. Use um número.`);
  }
  const novo = Math.round(limitar01(valor) * 100) / 100;
  if (esquema.time[campo] === novo) return esquema;
  return { ...esquema, time: { ...esquema.time, [campo]: novo } };
}

/** Nomes dos esquemas prontos na tela. */
const ROTULO_PRONTO = Object.freeze({
  retranca541: 'Retranca 5-4-1',
  posse433: 'Posse 4-3-3',
  pressaoAlta442: 'Pressão alta 4-4-2',
});

/**
 * @typedef {object} OpcaoEsquema
 * @property {string} valor `formacao:<f>`, `pronto:<chave>` ou `salvo:<nome>`
 * @property {string} rotulo
 */

/**
 * @typedef {object} GrupoOpcoes
 * @property {string} rotulo
 * @property {OpcaoEsquema[]} opcoes
 */

/**
 * Esquemas que a barra oferece, em grupos: formações, prontos e salvos (este
 * só aparece se houver algum salvo). Sem storage, não há salvos.
 * @param {StorageLike | null} [storage]
 * @returns {GrupoOpcoes[]}
 */
export function opcoesEsquemas(storage = null) {
  /** @type {GrupoOpcoes[]} */
  const grupos = [
    { rotulo: 'Formações', opcoes: FORMACOES.map((f) => ({ valor: `formacao:${f}`, rotulo: f })) },
    {
      rotulo: 'Prontos',
      opcoes: Object.keys(ESQUEMAS_PRONTOS).map((chave) => ({
        valor: `pronto:${chave}`,
        rotulo: ROTULO_PRONTO[/** @type {keyof typeof ROTULO_PRONTO} */ (chave)] ?? chave,
      })),
    },
  ];
  const salvos = storage ? listarEsquemas(storage) : [];
  if (salvos.length > 0) {
    grupos.push({ rotulo: 'Salvos', opcoes: salvos.map((n) => ({ valor: `salvo:${n}`, rotulo: n })) });
  }
  return grupos;
}

/**
 * Esquema novo da opção escolhida, ou `null` se a opção não existe (formação ou
 * pronto desconhecido, salvo que sumiu ou ficou inválido).
 * @param {string} valor
 * @param {StorageLike | null} [storage]
 * @returns {Esquema | null}
 */
export function esquemaDaOpcao(valor, storage = null) {
  const i = typeof valor === 'string' ? valor.indexOf(':') : -1;
  if (i < 0) return null;
  const tipo = valor.slice(0, i);
  const chave = valor.slice(i + 1);
  if (tipo === 'formacao') return FORMACOES.includes(chave) ? criarEsquema(chave) : null;
  if (tipo === 'pronto') {
    return Object.prototype.hasOwnProperty.call(ESQUEMAS_PRONTOS, chave)
      ? ESQUEMAS_PRONTOS[/** @type {keyof typeof ESQUEMAS_PRONTOS} */ (chave)]()
      : null;
  }
  if (tipo === 'salvo') return storage ? carregarEsquema(storage, chave) : null;
  return null;
}

/**
 * Salva o esquema com o nome pedido (o do esquema, se o nome vier vazio). O
 * esquema salvo leva o nome.
 * @param {StorageLike} storage
 * @param {Esquema} esquema
 * @param {string} nome
 * @returns {{ ok: boolean, erros: string[], esquema: Esquema }}
 */
export function salvarComNome(storage, esquema, nome) {
  const limpo = typeof nome === 'string' ? nome.trim() : '';
  const com = limpo === '' || limpo === esquema.nome ? esquema : { ...esquema, nome: limpo };
  const r = salvarEsquema(storage, com);
  return { ok: r.ok, erros: r.erros, esquema: com };
}
