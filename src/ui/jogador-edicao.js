// @ts-check

import { ESCANTEIOS, FUNCOES, funcaoEscanteio, paraMetros } from '../nucleo/esquema.js';
import { limitar, limitar01 } from '../nucleo/util.js';

/**
 * Edição do jogador selecionado (painel): função, marcação, cobertura, estilo e
 * atributos. Funções puras e sem DOM: recebem um esquema e devolvem um esquema
 * novo (o que não muda é compartilhado), sempre dentro dos limites do contrato
 * 1.1, para o esquema continuar válido depois de qualquer edição.
 *
 * Valor fora da faixa é limitado à faixa; valor que não é número finito, id
 * inexistente ou função proibida lançam erro (a tela nunca os envia).
 */

/** @typedef {import('../nucleo/esquema.js').Esquema} Esquema */
/** @typedef {import('../nucleo/esquema.js').JogadorEsquema} JogadorEsquema */
/** @typedef {import('../nucleo/esquema.js').Atributos} Atributos */
/** @typedef {import('../nucleo/esquema.js').Estilo} Estilo */
/** @typedef {import('./editor.js').EstadoEditor} EstadoEditor */
/** @typedef {import('./editor.js').Fase} Fase */
/** @typedef {keyof Atributos} CampoAtributo */
/** @typedef {keyof Estilo} CampoEstilo */

/** Faixa e passo de cada atributo (contrato 1.1). */
export const LIMITES_ATRIBUTOS = Object.freeze({
  velMax: Object.freeze({ min: 6, max: 10, passo: 0.1, unidade: 'm/s' }),
  aceleracao: Object.freeze({ min: 2, max: 5, passo: 0.1, unidade: 'm/s²' }),
  passe: Object.freeze({ min: 0, max: 1, passo: 0.01, unidade: '' }),
  finalizacao: Object.freeze({ min: 0, max: 1, passo: 0.01, unidade: '' }),
  desarme: Object.freeze({ min: 0, max: 1, passo: 0.01, unidade: '' }),
  controle: Object.freeze({ min: 0, max: 1, passo: 0.01, unidade: '' }),
  goleiro: Object.freeze({ min: 0, max: 1, passo: 0.01, unidade: '' }),
});

/** Atributos, na ordem do painel. */
export const CAMPOS_ATRIBUTO = /** @type {CampoAtributo[]} */ (Object.keys(LIMITES_ATRIBUTOS));

/** Campos do estilo, na ordem do painel. */
export const CAMPOS_ESTILO = /** @type {const} */ (['passeCurto', 'lancamento', 'conducao', 'chute']);

/** Raio da marcação por zona, em metros (contrato 1.1). */
export const RAIO_ZONA = Object.freeze({ min: 3, max: 30, padrao: 12 });

/** @param {unknown} v @returns {number} */
function numeroFinito(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new RangeError(`Valor inválido: ${String(v)}. Use um número.`);
  }
  return v;
}

/** @param {unknown} id @returns {id is number} */
function ehId(id) {
  return Number.isInteger(id) && /** @type {number} */ (id) >= 1 && /** @type {number} */ (id) <= 11;
}

/** @param {number} v */
function arredondar3(v) {
  return Math.round(v * 1000) / 1000;
}

/**
 * Jogador do esquema pelo id, ou null.
 * @param {Esquema} esquema
 * @param {number | null} id
 * @returns {JogadorEsquema | null}
 */
export function jogadorPorId(esquema, id) {
  return esquema.jogadores.find((j) => j.id === id) ?? null;
}

/**
 * Esquema com o jogador `id` trocado por `mudar(jogador)`; os demais ficam
 * intactos (mesmos objetos). Id que não existe lança erro.
 * @param {Esquema} esquema
 * @param {number} id
 * @param {(j: JogadorEsquema) => JogadorEsquema} mudar
 * @returns {Esquema}
 */
export function editarJogador(esquema, id, mudar) {
  if (!jogadorPorId(esquema, id)) throw new Error(`Jogador ${String(id)} não existe no esquema.`);
  return { ...esquema, jogadores: esquema.jogadores.map((j) => (j.id === id ? mudar(j) : j)) };
}

/**
 * Funções que o jogador pode assumir: o goleiro continua goleiro e ninguém mais
 * vira goleiro (o contrato exige exatamente um).
 * @param {Esquema} esquema
 * @param {number} id
 * @returns {string[]}
 */
export function funcoesPermitidas(esquema, id) {
  const j = jogadorPorId(esquema, id);
  if (!j) return [];
  return j.funcao === 'goleiro' ? ['goleiro'] : FUNCOES.filter((f) => f !== 'goleiro');
}

/** @param {string} funcao */
function nomePadrao(funcao) {
  return funcao.charAt(0).toUpperCase() + funcao.slice(1);
}

/**
 * Troca a função do jogador. Se o nome ainda é o gerado ("Meia 6"), acompanha a
 * nova função.
 * @param {Esquema} esquema
 * @param {number} id
 * @param {string} funcao
 * @returns {Esquema}
 */
export function comFuncao(esquema, id, funcao) {
  if (!funcoesPermitidas(esquema, id).includes(funcao)) {
    throw new Error(`Função "${String(funcao)}" não permitida para o jogador ${id}.`);
  }
  return editarJogador(esquema, id, (j) => {
    const nomeAuto = `${nomePadrao(j.funcao)} ${j.id}`;
    return { ...j, funcao, nome: j.nome === nomeAuto ? `${nomePadrao(funcao)} ${j.id}` : j.nome };
  });
}

/**
 * Marcação por zona com o raio em metros (limitado a 3-30).
 * @param {Esquema} esquema
 * @param {number} id
 * @param {number} raio
 * @returns {Esquema}
 */
export function comMarcacaoZona(esquema, id, raio) {
  const r = limitar(numeroFinito(raio), RAIO_ZONA.min, RAIO_ZONA.max);
  return editarJogador(esquema, id, (j) => ({ ...j, marcacao: { tipo: 'zona', raio: r } }));
}

/**
 * Marcação individual de um adversário (id 1-11 do esquema adversário).
 * @param {Esquema} esquema
 * @param {number} id
 * @param {number} alvo
 * @returns {Esquema}
 */
export function comMarcacaoIndividual(esquema, id, alvo) {
  if (!ehId(alvo)) throw new Error(`Alvo inválido: ${String(alvo)}. Use um id de 1 a 11 do adversário.`);
  return editarJogador(esquema, id, (j) => ({ ...j, marcacao: { tipo: 'individual', alvo } }));
}

/**
 * Quem o jogador cobre: o id de um companheiro (≠ ele mesmo) ou null.
 * @param {Esquema} esquema
 * @param {number} id
 * @param {number | null} cobre
 * @returns {Esquema}
 */
export function comCobre(esquema, id, cobre) {
  if (cobre !== null) {
    if (cobre === id || !jogadorPorId(esquema, cobre)) {
      throw new Error(`O jogador ${id} só pode cobrir um companheiro (veio ${String(cobre)}).`);
    }
  }
  return editarJogador(esquema, id, (j) => ({ ...j, cobre }));
}

/**
 * Valores de escanteio que o jogador pode ter (D27): o goleiro só "fica".
 * @param {Esquema} esquema
 * @param {number} id
 * @returns {string[]}
 */
export function escanteiosPermitidos(esquema, id) {
  const j = jogadorPorId(esquema, id);
  if (!j) return [];
  return j.funcao === 'goleiro' ? ['fica'] : [...ESCANTEIOS];
}

/**
 * Onde o jogador vai no escanteio a favor (D27). Valor igual ao padrão da
 * função remove o campo (o jogador segue o padrão se mudar de função); o
 * goleiro só aceita "fica". Valor desconhecido lança erro.
 * @param {Esquema} esquema
 * @param {number} id
 * @param {string} valor
 * @returns {Esquema}
 */
export function comEscanteio(esquema, id, valor) {
  if (!escanteiosPermitidos(esquema, id).includes(valor)) {
    throw new Error(`Escanteio "${String(valor)}" não permitido para o jogador ${id}.`);
  }
  return editarJogador(esquema, id, (j) => {
    const { escanteio: _antigo, ...resto } = j;
    return funcaoEscanteio(resto) === valor ? resto : { ...resto, escanteio: /** @type {any} */ (valor) };
  });
}

/**
 * Novo estilo depois de mudar UM campo para `valor` (0-1): os outros três são
 * reescalados na mesma proporção para a soma voltar a 1 (se todos eram zero, o
 * resto se divide igual). Valores com 3 casas; a sobra do arredondamento vai
 * para o maior dos outros, então a soma fecha em 1 e nada fica negativo.
 * @param {Estilo} estilo
 * @param {CampoEstilo} campo
 * @param {number} valor
 * @returns {Estilo}
 */
export function renormalizarEstilo(estilo, campo, valor) {
  if (!CAMPOS_ESTILO.includes(campo)) throw new Error(`Campo de estilo desconhecido: ${String(campo)}.`);
  const v = arredondar3(limitar01(numeroFinito(valor)));
  const outros = CAMPOS_ESTILO.filter((c) => c !== campo);
  const somaOutros = outros.reduce((s, c) => s + Math.max(0, estilo[c]), 0);
  const resto = 1 - v;

  /** @type {Record<string, number>} */
  const novo = { [campo]: v };
  for (const c of outros) {
    const bruto = somaOutros > 0 ? (Math.max(0, estilo[c]) / somaOutros) * resto : resto / outros.length;
    novo[c] = arredondar3(bruto);
  }
  const sobra = arredondar3(1 - v - outros.reduce((s, c) => s + novo[c], 0));
  if (sobra !== 0) {
    const maior = outros.reduce((a, c) => (novo[c] > novo[a] ? c : a), outros[0]);
    novo[maior] = arredondar3(novo[maior] + sobra);
  }
  return /** @type {Estilo} */ ({
    passeCurto: novo.passeCurto,
    lancamento: novo.lancamento,
    conducao: novo.conducao,
    chute: novo.chute,
  });
}

/**
 * Muda um campo do estilo do jogador; os outros se renormalizam para somar 1.
 * @param {Esquema} esquema
 * @param {number} id
 * @param {CampoEstilo} campo
 * @param {number} valor
 * @returns {Esquema}
 */
export function comEstilo(esquema, id, campo, valor) {
  return editarJogador(esquema, id, (j) => ({ ...j, estilo: renormalizarEstilo(j.estilo, campo, valor) }));
}

/**
 * Muda um atributo do jogador (limitado à faixa do contrato).
 * @param {Esquema} esquema
 * @param {number} id
 * @param {CampoAtributo} campo
 * @param {number} valor
 * @returns {Esquema}
 */
export function comAtributo(esquema, id, campo, valor) {
  if (!Object.prototype.hasOwnProperty.call(LIMITES_ATRIBUTOS, campo)) {
    throw new Error(`Atributo desconhecido: ${String(campo)}.`);
  }
  const { min, max } = LIMITES_ATRIBUTOS[campo];
  const v = limitar(numeroFinito(valor), min, max);
  return editarJogador(esquema, id, (j) => ({ ...j, atributos: { ...j.atributos, [campo]: v } }));
}

/**
 * Alvo inicial ao passar para marcação individual: o primeiro adversário que
 * não é goleiro; sem esquema adversário, o id 2.
 * @param {Esquema | null | undefined} adversario
 * @returns {number}
 */
export function alvoPadrao(adversario) {
  const j = adversario?.jogadores.find((o) => o.funcao !== 'goleiro');
  return j ? j.id : 2;
}

/**
 * Círculo da marcação por zona do jogador na fase, em metros (time da casa),
 * ou null se o jogador não existe ou marca individualmente.
 * @param {Esquema} esquema
 * @param {Fase} fase
 * @param {number | null} id
 * @returns {{ x: number, y: number, raio: number } | null}
 */
export function zonaDoJogador(esquema, fase, id) {
  const j = jogadorPorId(esquema, id);
  if (!j || j.marcacao.tipo !== 'zona') return null;
  const c = paraMetros(j.posicoes[fase], 'casa');
  return { x: c.x, y: c.y, raio: j.marcacao.raio };
}

/**
 * Estado do editor com o esquema trocado pelo resultado de `edicao`. Se nada
 * mudou, devolve o mesmo estado.
 * @param {EstadoEditor} estado
 * @param {(e: Esquema) => Esquema} edicao
 * @returns {EstadoEditor}
 */
export function editarEsquema(estado, edicao) {
  const esquema = edicao(estado.esquema);
  return esquema === estado.esquema ? estado : { ...estado, esquema };
}
