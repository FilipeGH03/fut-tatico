// @ts-check

import { editarJogador, jogadorPorId } from './jogador-edicao.js';
import { jogadoresNaFase, acharJogador } from './editor.js';
import { raioJogadorPx } from './desenho-jogadores.js';
import { paraPixels } from './escala.js';

/**
 * Setas de passe: quem passa para quem (`passes[]` do contrato 1.1) e com que
 * peso (1, 2 ou 3). Lógica pura e sem DOM, testável no Node:
 *
 * - operações sobre o esquema: criar, alternar o peso e remover (devolvem um
 *   esquema novo; o que não muda é compartilhado);
 * - geometria e hit-test das setas em pixels;
 * - o gesto (arrastar de um jogador a outro cria a seta; clicar nela alterna o
 *   peso; Delete ou botão direito remove) como uma máquina de estados.
 *
 * Os passes não dependem da fase: a mesma seta vale no ataque, na defesa e na
 * transição; só as pontas mudam de lugar com a foto da fase.
 */

/** @typedef {import('../nucleo/esquema.js').Esquema} Esquema */
/** @typedef {import('../nucleo/esquema.js').Passe} Passe */
/** @typedef {import('./editor.js').EstadoEditor} EstadoEditor */
/** @typedef {import('./editor.js').Fase} Fase */
/** @typedef {import('./escala.js').Vista} Vista */
/** @typedef {import('./escala.js').Ponto} Ponto */

/** Pesos possíveis, em ordem (contrato 1.1). */
export const PESOS = /** @type {const} */ ([1, 2, 3]);

/** Peso de uma seta recém-criada. */
export const PESO_INICIAL = 1;

/** Tolerância mínima de clique na seta, em pixels CSS (dedo no celular). */
export const TOLERANCIA_SETA_PX = 9;

/** Afastamento lateral de duas setas opostas (A→B e B→A), em pixels CSS. */
export const DESLOCAMENTO_OPOSTAS_PX = 5;

/**
 * @typedef {object} IdSeta
 * @property {number} de jogador que passa
 * @property {number} para jogador que recebe
 */

/**
 * @typedef {object} Seta
 * @property {number} de
 * @property {number} para
 * @property {number} peso 1, 2 ou 3
 */

/**
 * Segmento de uma seta em pixels CSS: já recuado da borda dos jogadores e
 * afastado da seta oposta, se houver.
 * @typedef {object} Segmento
 * @property {number} x1
 * @property {number} y1
 * @property {number} x2
 * @property {number} y2
 */

/**
 * @typedef {object} EstadoSetas
 * @property {boolean} ativo modo "setas de passe" ligado
 * @property {number | null} origem jogador de onde a seta está sendo arrastada
 * @property {Ponto | null} cursor ponteiro durante o arrasto (pixels CSS)
 * @property {IdSeta | null} selecionada seta selecionada (a que recebeu o último clique)
 */

// ---------------------------------------------------------------------------
// Operações sobre o esquema
// ---------------------------------------------------------------------------

/**
 * Próximo peso do ciclo 1 → 2 → 3 → 1.
 * @param {number} peso
 * @returns {number}
 */
export function proximoPeso(peso) {
  if (peso === 1) return 2;
  if (peso === 2) return 3;
  if (peso === 3) return 1;
  throw new RangeError(`Peso inválido: ${String(peso)}. Use 1, 2 ou 3.`);
}

/**
 * O passe de `de` para `para`, ou null.
 * @param {Esquema} esquema
 * @param {number} de
 * @param {number} para
 * @returns {Passe | null}
 */
export function acharPasse(esquema, de, para) {
  return jogadorPorId(esquema, de)?.passes.find((p) => p.para === para) ?? null;
}

/**
 * Todas as setas do esquema: (de, para, peso), na ordem dos jogadores e da lista.
 * @param {Esquema} esquema
 * @returns {Seta[]}
 */
export function listarSetas(esquema) {
  return esquema.jogadores.flatMap((j) => j.passes.map((p) => ({ de: j.id, para: p.para, peso: p.peso })));
}

/**
 * Cria a seta de `de` para `para` com peso 1. Se ela já existe, devolve o mesmo
 * esquema. Jogador inexistente, ou `de` igual a `para`, lança erro.
 * @param {Esquema} esquema
 * @param {number} de
 * @param {number} para
 * @returns {Esquema}
 */
export function criarPasse(esquema, de, para) {
  if (!jogadorPorId(esquema, de)) throw new Error(`Jogador ${String(de)} não existe no esquema.`);
  if (!jogadorPorId(esquema, para)) throw new Error(`Jogador ${String(para)} não existe no esquema.`);
  if (de === para) throw new Error(`O jogador ${de} não pode passar para si mesmo.`);
  if (acharPasse(esquema, de, para)) return esquema;
  return editarJogador(esquema, de, (j) => ({ ...j, passes: [...j.passes, { para, peso: PESO_INICIAL }] }));
}

/**
 * Alterna o peso da seta (1 → 2 → 3 → 1). Seta que não existe lança erro.
 * @param {Esquema} esquema
 * @param {number} de
 * @param {number} para
 * @returns {Esquema}
 */
export function alternarPeso(esquema, de, para) {
  const atual = acharPasse(esquema, de, para);
  if (!atual) throw new Error(`Não há passe do jogador ${String(de)} para o ${String(para)}.`);
  const peso = proximoPeso(atual.peso);
  return editarJogador(esquema, de, (j) => ({
    ...j,
    passes: j.passes.map((p) => (p.para === para ? { ...p, peso } : p)),
  }));
}

/**
 * Remove a seta. Se ela não existe, devolve o mesmo esquema (remover é
 * idempotente); jogador inexistente lança erro.
 * @param {Esquema} esquema
 * @param {number} de
 * @param {number} para
 * @returns {Esquema}
 */
export function removerPasse(esquema, de, para) {
  if (!jogadorPorId(esquema, de)) throw new Error(`Jogador ${String(de)} não existe no esquema.`);
  if (!acharPasse(esquema, de, para)) return esquema;
  return editarJogador(esquema, de, (j) => ({ ...j, passes: j.passes.filter((p) => p.para !== para) }));
}

// ---------------------------------------------------------------------------
// Geometria e hit-test
// ---------------------------------------------------------------------------

/**
 * Largura do traço da seta em pixels CSS: cresce com o peso (3,5 / 5,5 / 7,5).
 * @param {number} peso
 * @returns {number}
 */
export function larguraSeta(peso) {
  return 1.5 + 2 * peso;
}

/**
 * Segmento da seta de `a` para `b` (pixels CSS): afastado da borda dos jogadores
 * e, se há a seta oposta, deslocado para o lado direito de quem anda, para as
 * duas ficarem visíveis. Null se os dois pontos coincidem.
 *
 * @param {Ponto} a centro de quem passa (pixels)
 * @param {Ponto} b centro de quem recebe (pixels)
 * @param {number} recuo distância da borda do jogador ao começo da seta (pixels)
 * @param {boolean} oposta existe a seta de `b` para `a`
 * @returns {Segmento | null}
 */
export function segmentoDaSeta(a, b, recuo, oposta) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (!(d > 0)) return null;
  const ux = dx / d;
  const uy = dy / d;
  const r = Math.min(recuo, d / 4);
  const lado = oposta ? DESLOCAMENTO_OPOSTAS_PX : 0;
  // Direita de quem anda, na tela (y para baixo): (-uy, ux) rotaciona 90° no sentido horário.
  const ox = -uy * lado;
  const oy = ux * lado;
  return {
    x1: a.x + ux * r + ox,
    y1: a.y + uy * r + oy,
    x2: b.x - ux * r + ox,
    y2: b.y - uy * r + oy,
  };
}

/**
 * Seta pronta para desenhar ou clicar: o passe com o segmento em pixels.
 * @typedef {object} SetaNaTela
 * @property {number} de
 * @property {number} para
 * @property {number} peso
 * @property {Segmento} seg
 */

/**
 * As setas do esquema na foto da fase, em pixels da vista. Setas sem
 * segmento (jogadores no mesmo ponto) ficam de fora.
 * @param {Esquema} esquema
 * @param {Fase} fase
 * @param {Vista} vista
 * @returns {SetaNaTela[]}
 */
export function setasNaTela(esquema, fase, vista) {
  const centros = new Map(jogadoresNaFase(esquema, fase).map((j) => [j.id, paraPixels(vista, j)]));
  const recuo = raioJogadorPx(vista) + 2;
  /** @type {SetaNaTela[]} */
  const saida = [];
  for (const s of listarSetas(esquema)) {
    const a = centros.get(s.de);
    const b = centros.get(s.para);
    if (!a || !b) continue;
    const seg = segmentoDaSeta(a, b, recuo, acharPasse(esquema, s.para, s.de) !== null);
    if (seg) saida.push({ ...s, seg });
  }
  return saida;
}

/**
 * Distância de um ponto a um segmento.
 * @param {Ponto} p
 * @param {Segmento} s
 * @returns {number}
 */
export function distanciaAoSegmento(p, s) {
  const vx = s.x2 - s.x1;
  const vy = s.y2 - s.y1;
  const t = vx === 0 && vy === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - s.x1) * vx + (p.y - s.y1) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(p.x - (s.x1 + t * vx), p.y - (s.y1 + t * vy));
}

/**
 * Hit-test: a seta mais perto do ponto (pixels CSS) dentro da tolerância, ou
 * null. A tolerância é a metade da largura do traço mais uma folga, no mínimo
 * `TOLERANCIA_SETA_PX`. No empate, a última da lista (a que fica por cima).
 * @param {Esquema} esquema
 * @param {Fase} fase
 * @param {Vista} vista
 * @param {Ponto} px
 * @returns {IdSeta | null}
 */
export function acharSeta(esquema, fase, vista, px) {
  /** @type {IdSeta | null} */
  let melhor = null;
  let melhorDist = Infinity;
  for (const s of setasNaTela(esquema, fase, vista)) {
    const d = distanciaAoSegmento(px, s.seg);
    const tolerancia = Math.max(TOLERANCIA_SETA_PX, larguraSeta(s.peso) / 2 + 4);
    if (d <= tolerancia && d <= melhorDist) {
      melhor = { de: s.de, para: s.para };
      melhorDist = d;
    }
  }
  return melhor;
}

// ---------------------------------------------------------------------------
// Gesto
// ---------------------------------------------------------------------------

/**
 * Estado inicial: modo desligado, sem arrasto nem seta selecionada.
 * @returns {EstadoSetas}
 */
export function criarSetas() {
  return { ativo: false, origem: null, cursor: null, selecionada: null };
}

/**
 * Liga ou desliga o modo. Desligar encerra o arrasto e limpa a seta selecionada.
 * @param {EstadoSetas} setas
 * @param {boolean} ativo
 * @returns {EstadoSetas}
 */
export function definirModo(setas, ativo) {
  if (ativo === setas.ativo) return setas;
  return ativo ? { ...setas, ativo } : criarSetas();
}

/**
 * Limpa a seleção se a seta deixou de existir no esquema (trocou a formação,
 * removeu-se a seta). Fora isso devolve o mesmo estado.
 * @param {EstadoSetas} setas
 * @param {Esquema} esquema
 * @returns {EstadoSetas}
 */
export function sincronizar(setas, esquema) {
  const s = setas.selecionada;
  const origemValida = setas.origem === null || jogadorPorId(esquema, setas.origem) !== null;
  const selecaoValida = s === null || acharPasse(esquema, s.de, s.para) !== null;
  if (origemValida && selecaoValida) return setas;
  return {
    ...setas,
    origem: origemValida ? setas.origem : null,
    cursor: origemValida ? setas.cursor : null,
    selecionada: selecaoValida ? s : null,
  };
}

/**
 * @typedef {object} Resultado
 * @property {EstadoSetas} setas
 * @property {EstadoEditor} editor
 */

/**
 * Ponteiro apertado em `px`, com o modo ligado:
 * - sobre um jogador: ele é selecionado e começa o arrasto da seta;
 * - sobre uma seta: seleciona e alterna o peso (1 → 2 → 3 → 1);
 * - em lugar nenhum: limpa as seleções.
 * Com o modo desligado, não faz nada.
 * @param {EstadoSetas} setas
 * @param {EstadoEditor} editor
 * @param {Vista} vista
 * @param {Ponto} px
 * @returns {Resultado}
 */
export function apertarSeta(setas, editor, vista, px) {
  if (!setas.ativo) return { setas, editor };
  const id = acharJogador(editor.esquema, editor.fase, vista, px);
  if (id !== null) {
    return {
      setas: { ...setas, origem: id, cursor: px, selecionada: null },
      editor: { ...editor, selecionado: id, arrasto: null },
    };
  }
  const seta = acharSeta(editor.esquema, editor.fase, vista, px);
  if (seta) {
    const esquema = alternarPeso(editor.esquema, seta.de, seta.para);
    return { setas: { ...setas, origem: null, cursor: null, selecionada: seta }, editor: { ...editor, esquema, arrasto: null } };
  }
  return {
    setas: { ...setas, origem: null, cursor: null, selecionada: null },
    editor: { ...editor, selecionado: null, arrasto: null },
  };
}

/**
 * Ponteiro movido durante o arrasto da seta. Sem arrasto, devolve o mesmo estado.
 * @param {EstadoSetas} setas
 * @param {Ponto} px
 * @returns {EstadoSetas}
 */
export function moverSeta(setas, px) {
  if (setas.origem === null) return setas;
  return { ...setas, cursor: px };
}

/**
 * Ponteiro solto em `px`: se há outro jogador ali, cria a seta da origem até ele
 * (se já existia, só a seleciona). Soltar no vazio ou no próprio jogador
 * cancela o arrasto sem mudar o esquema.
 * @param {EstadoSetas} setas
 * @param {EstadoEditor} editor
 * @param {Vista} vista
 * @param {Ponto} px
 * @returns {Resultado}
 */
export function soltarSeta(setas, editor, vista, px) {
  const origem = setas.origem;
  if (origem === null) return { setas, editor };
  const limpo = { ...setas, origem: null, cursor: null };
  const destino = acharJogador(editor.esquema, editor.fase, vista, px);
  if (destino === null || destino === origem) return { setas: limpo, editor };
  const esquema = criarPasse(editor.esquema, origem, destino);
  return {
    setas: { ...limpo, selecionada: { de: origem, para: destino } },
    editor: esquema === editor.esquema ? editor : { ...editor, esquema },
  };
}

/**
 * Cancela o arrasto da seta (pointercancel, Esc).
 * @param {EstadoSetas} setas
 * @returns {EstadoSetas}
 */
export function cancelarSeta(setas) {
  return setas.origem === null ? setas : { ...setas, origem: null, cursor: null };
}

/**
 * Remove a seta selecionada. Sem seleção, não faz nada.
 * @param {EstadoSetas} setas
 * @param {EstadoEditor} editor
 * @returns {Resultado}
 */
export function removerSelecionada(setas, editor) {
  const s = setas.selecionada;
  if (!s) return { setas, editor };
  const esquema = removerPasse(editor.esquema, s.de, s.para);
  return { setas: { ...setas, selecionada: null }, editor: esquema === editor.esquema ? editor : { ...editor, esquema } };
}

/**
 * Remove a seta que está sob `px` (botão direito). Sem seta ali, não faz nada.
 * @param {EstadoSetas} setas
 * @param {EstadoEditor} editor
 * @param {Vista} vista
 * @param {Ponto} px
 * @returns {Resultado}
 */
export function removerNoPonto(setas, editor, vista, px) {
  if (!setas.ativo) return { setas, editor };
  const seta = acharSeta(editor.esquema, editor.fase, vista, px);
  if (!seta) return { setas, editor };
  const esquema = removerPasse(editor.esquema, seta.de, seta.para);
  return { setas: { ...setas, origem: null, cursor: null, selecionada: null }, editor: { ...editor, esquema } };
}

/**
 * Ponta da seta em arrasto: o centro do jogador sob o cursor (encaixa) ou o
 * próprio cursor, em pixels; null sem arrasto. Usado só para desenhar.
 * @param {EstadoSetas} setas
 * @param {EstadoEditor} editor
 * @param {Vista} vista
 * @returns {{ de: Ponto, ate: Ponto, destino: number | null } | null}
 */
export function setaEmArrasto(setas, editor, vista) {
  if (setas.origem === null || !setas.cursor) return null;
  const origem = jogadoresNaFase(editor.esquema, editor.fase).find((j) => j.id === setas.origem);
  if (!origem) return null;
  const sobre = acharJogador(editor.esquema, editor.fase, vista, setas.cursor);
  const destino = sobre !== null && sobre !== setas.origem ? sobre : null;
  const alvo = destino !== null ? jogadoresNaFase(editor.esquema, editor.fase).find((j) => j.id === destino) : null;
  return {
    de: paraPixels(vista, origem),
    ate: alvo ? paraPixels(vista, alvo) : setas.cursor,
    destino,
  };
}
