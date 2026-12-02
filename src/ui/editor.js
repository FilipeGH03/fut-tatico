// @ts-check

import { criarEsquema, validarEsquema, paraMetros, deMetros } from '../nucleo/esquema.js';
import { limitar01 } from '../nucleo/util.js';
import { paraPixels, dePixels } from './escala.js';

/**
 * Editor tático: estado e operações puras (sem DOM). Escolher a formação,
 * achar o jogador sob o ponteiro (hit-test), arrastá-lo e alternar a fase.
 *
 * Só o time da casa é editado. Cada jogador tem três "fotos" (ataque, defesa,
 * transição); arrastar atualiza apenas a foto da fase ativa. Todas as funções
 * devolvem estado novo e não mexem no recebido (o que não muda é compartilhado).
 */

/** @typedef {import('../nucleo/esquema.js').Esquema} Esquema */
/** @typedef {import('./escala.js').Vista} Vista */
/** @typedef {import('./escala.js').Ponto} Ponto */
/** @typedef {'ataque' | 'defesa' | 'transicao'} Fase */

/** Fases editáveis, na ordem da barra. */
export const FASES = /** @type {const} */ (['ataque', 'defesa', 'transicao']);

/** Formação inicial do editor. */
export const FORMACAO_INICIAL = '4-3-3';

/** Raio do jogador desenhado, em metros. */
export const RAIO_JOGADOR_METROS = 1.1;
/** Raio mínimo de toque, em pixels CSS (dedo no celular). */
export const RAIO_TOQUE_MIN_PX = 16;

/**
 * @typedef {object} Arrasto
 * @property {number} id id do jogador no esquema
 * @property {Fase} fase foto que está sendo editada
 * @property {number} dx metros do centro do jogador até onde o ponteiro o pegou (x)
 * @property {number} dy idem (y)
 */

/**
 * @typedef {object} EstadoEditor
 * @property {Esquema} esquema esquema do time da casa
 * @property {Fase} fase fase ativa
 * @property {number | null} selecionado id do jogador selecionado
 * @property {Arrasto | null} arrasto arrasto em andamento
 */

/**
 * @typedef {object} JogadorNaFase
 * @property {number} id
 * @property {string} funcao
 * @property {number} x metros
 * @property {number} y metros
 */

/** @param {unknown} fase @returns {fase is Fase} */
export function ehFase(fase) {
  return typeof fase === 'string' && /** @type {readonly string[]} */ (FASES).includes(fase);
}

/**
 * Limita um ponto normalizado (0-1) ao campo.
 * @param {Ponto} p
 * @returns {Ponto}
 */
export function limitarAoCampo(p) {
  return { x: limitar01(p.x), y: limitar01(p.y) };
}

/**
 * Estado inicial do editor.
 * @param {string} [formacao]
 * @returns {EstadoEditor}
 */
export function criarEditor(formacao = FORMACAO_INICIAL) {
  return { esquema: criarEsquema(formacao), fase: 'ataque', selecionado: null, arrasto: null };
}

/**
 * Troca a formação: gera um esquema novo (as edições do anterior se perdem).
 * Formação desconhecida lança erro (vem de `criarEsquema`).
 * @param {EstadoEditor} estado
 * @param {string} formacao
 * @returns {EstadoEditor}
 */
export function trocarFormacao(estado, formacao) {
  return { ...estado, esquema: criarEsquema(formacao), selecionado: null, arrasto: null };
}

/**
 * Põe um esquema pronto (salvo, importado ou escolhido na lista) no lugar do
 * atual: a seleção e o arrasto terminam. Esquema inválido lança erro (a tela
 * só entrega os que passaram por `validarEsquema`).
 * @param {EstadoEditor} estado
 * @param {Esquema} esquema
 * @returns {EstadoEditor}
 */
export function trocarEsquema(estado, esquema) {
  const r = validarEsquema(esquema);
  if (!r.ok) throw new Error(`Esquema inválido: ${r.erros.join(' ')}`);
  return { ...estado, esquema, selecionado: null, arrasto: null };
}

/**
 * Alterna a fase ativa. Um arrasto em andamento termina.
 * @param {EstadoEditor} estado
 * @param {string} fase
 * @returns {EstadoEditor}
 */
export function trocarFase(estado, fase) {
  if (!ehFase(fase)) throw new Error(`Fase inválida: ${String(fase)}. Use ${FASES.join(', ')}.`);
  if (fase === estado.fase) return estado;
  return { ...estado, fase, arrasto: null };
}

/**
 * Posição de cada jogador na foto da fase, em metros (time da casa).
 * @param {Esquema} esquema
 * @param {Fase} fase
 * @returns {JogadorNaFase[]}
 */
export function jogadoresNaFase(esquema, fase) {
  return esquema.jogadores.map((j) => {
    const m = paraMetros(j.posicoes[fase], 'casa');
    return { id: j.id, funcao: j.funcao, x: m.x, y: m.y };
  });
}

/**
 * Hit-test: o jogador mais perto do ponto (pixels CSS) dentro do raio de toque,
 * ou null. O raio é o do desenho, com o mínimo de toque. No empate, o último da
 * lista (o que fica por cima no desenho).
 *
 * @param {Esquema} esquema
 * @param {Fase} fase
 * @param {Vista} vista
 * @param {Ponto} px ponto em pixels CSS (mesmo espaço de `vista`)
 * @param {number} [raioPx] raio de toque; padrão: o desenhado, no mínimo `RAIO_TOQUE_MIN_PX`
 * @returns {number | null} id do jogador
 */
export function acharJogador(esquema, fase, vista, px, raioPx) {
  const raio = raioPx ?? Math.max(RAIO_TOQUE_MIN_PX, RAIO_JOGADOR_METROS * vista.escala);
  let melhor = null;
  let melhorDist = Infinity;
  for (const j of jogadoresNaFase(esquema, fase)) {
    const c = paraPixels(vista, j);
    const d = Math.hypot(c.x - px.x, c.y - px.y);
    if (d <= raio && d <= melhorDist) {
      melhor = j.id;
      melhorDist = d;
    }
  }
  return melhor;
}

/**
 * Ponteiro apertado em `px`: pega o jogador sob ele (e o seleciona) ou, se não
 * há ninguém, limpa a seleção.
 * @param {EstadoEditor} estado
 * @param {Vista} vista
 * @param {Ponto} px
 * @returns {EstadoEditor}
 */
export function apertar(estado, vista, px) {
  const id = acharJogador(estado.esquema, estado.fase, vista, px);
  if (id === null) return { ...estado, selecionado: null, arrasto: null };
  const jogador = estado.esquema.jogadores.find((j) => j.id === id);
  if (!jogador) return { ...estado, selecionado: null, arrasto: null };
  const centro = paraMetros(jogador.posicoes[estado.fase], 'casa');
  const alvo = dePixels(vista, px);
  return {
    ...estado,
    selecionado: id,
    arrasto: { id, fase: estado.fase, dx: centro.x - alvo.x, dy: centro.y - alvo.y },
  };
}

/**
 * Esquema com a posição de um jogador trocada em UMA fase; as outras fases e os
 * outros jogadores ficam intactos (mesmos objetos).
 * @param {Esquema} esquema
 * @param {number} id
 * @param {Fase} fase
 * @param {Ponto} pos normalizada (será limitada ao campo)
 * @returns {Esquema}
 */
export function comPosicao(esquema, id, fase, pos) {
  const nova = limitarAoCampo(pos);
  return {
    ...esquema,
    jogadores: esquema.jogadores.map((j) =>
      j.id === id ? { ...j, posicoes: { ...j.posicoes, [fase]: nova } } : j,
    ),
  };
}

/**
 * Ponteiro movido para `px` durante um arrasto: leva o jogador junto, sem sair
 * do campo, só na foto da fase em que o arrasto começou. Sem arrasto, devolve o
 * mesmo estado.
 * @param {EstadoEditor} estado
 * @param {Vista} vista
 * @param {Ponto} px
 * @returns {EstadoEditor}
 */
export function mover(estado, vista, px) {
  const a = estado.arrasto;
  if (!a) return estado;
  const alvo = dePixels(vista, px);
  const pos = deMetros({ x: alvo.x + a.dx, y: alvo.y + a.dy }, 'casa');
  return { ...estado, esquema: comPosicao(estado.esquema, a.id, a.fase, pos) };
}

/**
 * Ponteiro solto: encerra o arrasto (a seleção fica).
 * @param {EstadoEditor} estado
 * @returns {EstadoEditor}
 */
export function soltar(estado) {
  return estado.arrasto ? { ...estado, arrasto: null } : estado;
}
