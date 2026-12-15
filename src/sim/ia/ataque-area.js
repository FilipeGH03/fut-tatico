// @ts-check

import { CAMPO } from '../../nucleo/campo.js';
import { xAtaque } from '../regras.js';
import { CRUZAMENTO_ABERTURA_MIN, CRUZAMENTO_X_MIN } from './com-bola.js';
import { pontoDoEscanteio } from './escanteio.js';

/**
 * Ataque à área quando a bola chega pelo lado (B39, D35). Funções puras, sem DOM, sem relógio e sem
 * aleatoriedade: quem guarda o estado e move os jogadores é a simulação.
 *
 * Com o time em ataque e o portador aberto no último terço (mesma região do cruzamento da IA com a bola,
 * {@link CRUZAMENTO_X_MIN} e {@link CRUZAMENTO_ABERTURA_MIN}), até {@link MAX_NA_AREA} companheiros de ataque
 * (função `atacante`, `ponta` ou `meia`, fora da linha defensiva e sem o goleiro) vão para a grande área
 * adversária, nos pontos de {@link PONTOS_ATAQUE_AREA}: assim o portador tem para quem cruzar. O portador
 * solta o grupo só quando volta para mais perto do meio que {@link ABERTURA_SOLTA} m (histerese: sem ela a
 * turma entra e sai da área a cada decisão da IA).
 *
 * @typedef {import('../../nucleo/esquema.js').Ponto} Ponto
 * @typedef {'casa' | 'visitante'} Time
 *
 * @typedef {object} JogadorArea
 * @property {number} num id do esquema (1-11)
 * @property {string} funcao
 * @property {number} x m
 * @property {number} y m
 *
 * @typedef {object} EntradaAtaqueArea
 * @property {Time} time time que ataca
 * @property {Ponto} portador m
 * @property {ReadonlyArray<JogadorArea>} companheiros sem o portador
 * @property {ReadonlySet<number>} linhaDefensiva ids do esquema que não saem da linha
 * @property {boolean} [ativo] true se o ataque à área já estava em curso na decisão anterior (histerese)
 */

/** Quantos companheiros (no máximo) entram na área enquanto o portador cruza pelo lado. */
export const MAX_NA_AREA = 2;
/** Funções que atacam a área. */
export const FUNCOES_DE_AREA = Object.freeze(['atacante', 'ponta', 'meia']);
/**
 * Pontos de espera (`dx` m da linha de fundo adversária, `dy` m do centro do gol; positivo para o lado do
 * portador): marca do pênalti, segundo pau e primeiro pau, na ordem de preenchimento.
 */
export const PONTOS_ATAQUE_AREA = Object.freeze([
  Object.freeze({ dx: 11, dy: 0 }),
  Object.freeze({ dx: 8, dy: -6 }),
  Object.freeze({ dx: 8, dy: 4.5 }),
]);
/** Abertura (m do meio em y) abaixo da qual o ataque à área em curso termina. */
export const ABERTURA_SOLTA = CRUZAMENTO_ABERTURA_MIN - 3;

/**
 * Para onde vão os companheiros que atacam a área enquanto o portador cruza pelo lado (vazio se o
 * portador não está no lado do último terço). Cada um vai ao ponto livre mais próximo; só entra no
 * resultado quem muda de alvo.
 * @param {EntradaAtaqueArea} entrada
 * @returns {Map<number, Ponto>} id do esquema → ponto (m)
 */
export function atacarAreaPeloLado({ time, portador, companheiros, linhaDefensiva, ativo = false }) {
  /** @type {Map<number, Ponto>} */
  const pontos = new Map();
  const abertura = Math.abs(portador.y - CAMPO.largura / 2);
  if (xAtaque(time, portador.x) < CRUZAMENTO_X_MIN || abertura < (ativo ? ABERTURA_SOLTA : CRUZAMENTO_ABERTURA_MIN)) return pontos;
  const lugares = PONTOS_ATAQUE_AREA.slice(0, MAX_NA_AREA).map((p) => pontoDoEscanteio(time, { x: 0, y: portador.y }, p.dx, p.dy));
  const candidatos = companheiros.filter((c) => FUNCOES_DE_AREA.includes(c.funcao) && !linhaDefensiva.has(c.num));
  // Cada lugar, na ordem, fica com o candidato mais próximo dele (empate: menor id).
  const usados = new Set();
  for (const lugar of lugares) {
    /** @type {JogadorArea | null} */
    let melhor = null;
    let menor = Infinity;
    for (const c of candidatos) {
      if (usados.has(c.num)) continue;
      const d = Math.hypot(c.x - lugar.x, c.y - lugar.y);
      if (d < menor - 1e-9 || (Math.abs(d - menor) <= 1e-9 && melhor !== null && c.num < melhor.num)) {
        menor = d;
        melhor = c;
      }
    }
    if (!melhor) break;
    usados.add(melhor.num);
    pontos.set(melhor.num, lugar);
  }
  return pontos;
}
