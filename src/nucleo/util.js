// @ts-check

/**
 * Utilitários numéricos compartilhados por nucleo, sim e ui (D15: a função de
 * limitar existe uma vez só). Sem DOM, sem relógio, sem aleatoriedade.
 */

/**
 * Limita `v` ao intervalo [min, max].
 * @param {number} v
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function limitar(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

/**
 * Limita `v` ao intervalo [0, 1].
 * @param {number} v
 * @returns {number}
 */
export function limitar01(v) {
  return limitar(v, 0, 1);
}
