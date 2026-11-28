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

/** Coeficiente de arrasto por massa (1/m): a = -K·v² (mesmo da física da bola). */
const K = (0.5 * BOLA.densidadeAr * BOLA.arrasto * BOLA.area) / BOLA.massa;

/**
 * Distância (m) que a bola rasteira percorre até parar ao sair com `v0`,
 * sob a = -c - K·v² (D10): ln(1 + K·v0²/c) / (2K).
 *
 * @param {number} v0 m/s
 * @returns {number}
 */
export function distanciaParadaBola(v0) {
  if (!(v0 > 0)) return 0;
  return Math.log(1 + (K * v0 * v0) / BOLA.rolagem) / (2 * K);
}

/**
 * Tempo (s) até a bola rasteira chegar ao destino (D10): rolagem constante
 * `BOLA.rolagem` (c) mais o arrasto do ar K·v², em forma fechada
 * t = [atan(v0·√(K/c)) − atan(v·√(K/c))] / √(cK), com v a velocidade no destino.
 * Infinity se ela para antes.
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
  if (d > distanciaParadaBola(velocidade)) return Infinity;
  const c = BOLA.rolagem;
  // v² no destino: (c + K·v0²)·e^(−2K·d) = c + K·v²
  const v2 = ((c + K * velocidade * velocidade) * Math.exp(-2 * K * d) - c) / K;
  const v = Math.sqrt(Math.max(0, v2));
  const q = Math.sqrt(K / c);
  return (Math.atan(velocidade * q) - Math.atan(v * q)) / Math.sqrt(c * K);
}
