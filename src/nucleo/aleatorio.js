// @ts-check

/**
 * @typedef {object} Aleatorio
 * @property {() => number} proximo número uniforme em [0, 1)
 * @property {(a: number, b: number) => number} entre número uniforme em [a, b)
 * @property {() => number} normal normal padrão (média 0, desvio 1)
 */

/**
 * Gerador pseudoaleatório determinístico (mulberry32).
 * @param {number} seed
 * @returns {Aleatorio}
 */
export function criarAleatorio(seed) {
  let estado = seed >>> 0;

  function proximo() {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** @param {number} a @param {number} b */
  function entre(a, b) {
    return a + (b - a) * proximo();
  }

  function normal() {
    // Box-Muller
    const u = 1 - proximo();
    const v = proximo();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  return { proximo, entre, normal };
}
