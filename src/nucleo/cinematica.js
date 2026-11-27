// @ts-check

import { BOLA, JOGADOR } from './campo.js';

/**
 * Cinemática compartilhada (contrato 1.6): a mesma conta serve ao risco de
 * passe da IA e ao pitch control.
 */

/**
 * @typedef {object} CorpoMovel
 * @property {number} x m
 * @property {number} y m
 * @property {number} vx m/s
 * @property {number} vy m/s
 * @property {number} velMax m/s
 * @property {number} aceleracao m/s²
 */

/**
 * Tempo (s) que o jogador leva para chegar ao ponto. Durante `reacao` segundos
 * ele segue com a velocidade atual; depois corre em linha reta até o ponto,
 * acelerando até `velMax`. Só a componente da velocidade na direção do ponto
 * conta na fase de corrida: se for contrária, ele primeiro freia até parar.
 *
 * @param {CorpoMovel} jogador
 * @param {{x:number, y:number}} ponto
 * @param {number} [reacao] s
 * @returns {number}
 */
export function tempoChegada(jogador, ponto, reacao = 0.7) {
  const dx0 = ponto.x - jogador.x;
  const dy0 = ponto.y - jogador.y;
  const d0 = Math.hypot(dx0, dy0);
  if (d0 === 0) return 0;

  // Passa pelo ponto ainda durante a reação: só se a trajetória atual de fato
  // cruza o ponto (desvio lateral dentro do corpo) a tempo.
  const v2 = jogador.vx * jogador.vx + jogador.vy * jogador.vy;
  if (v2 > 0) {
    const tProj = (jogador.vx * dx0 + jogador.vy * dy0) / v2;
    const lateral = Math.abs(dx0 * jogador.vy - dy0 * jogador.vx) / Math.sqrt(v2);
    if (tProj > 0 && tProj <= reacao && lateral <= JOGADOR.raioCorpo) return tProj;
  }

  const px = jogador.x + jogador.vx * reacao;
  const py = jogador.y + jogador.vy * reacao;
  const dx = ponto.x - px;
  const dy = ponto.y - py;
  const d = Math.hypot(dx, dy);
  if (d === 0) return reacao;

  const { velMax, aceleracao: a } = jogador;
  let v0 = (jogador.vx * dx + jogador.vy * dy) / d;
  let dist = d;
  let t = reacao;
  if (v0 < 0) {
    // Freia até parar, depois acelera do zero.
    t += -v0 / a;
    dist += (v0 * v0) / (2 * a);
    v0 = 0;
  }
  if (v0 > velMax) v0 = velMax;

  const distAcel = (velMax * velMax - v0 * v0) / (2 * a);
  if (dist <= distAcel) {
    // Chega ainda acelerando: dist = v0 t + a t²/2.
    return t + (Math.sqrt(v0 * v0 + 2 * a * dist) - v0) / a;
  }
  return t + (velMax - v0) / a + (dist - distAcel) / velMax;
}

/**
 * Tempo (s) até a bola rasteira chegar ao destino, com a desaceleração de
 * rolagem de `BOLA.rolagem` (sem arrasto do ar). Infinity se ela para antes.
 *
 * @param {{x:number, y:number}} origem
 * @param {{x:number, y:number}} destino
 * @param {number} velocidade m/s
 * @returns {number}
 */
export function tempoBola(origem, destino, velocidade) {
  const d = Math.hypot(destino.x - origem.x, destino.y - origem.y);
  if (d === 0) return 0;
  if (!(velocidade > 0)) return Infinity;
  const a = BOLA.rolagem;
  const resto = velocidade * velocidade - 2 * a * d;
  if (resto < 0) return Infinity;
  return (velocidade - Math.sqrt(resto)) / a;
}
