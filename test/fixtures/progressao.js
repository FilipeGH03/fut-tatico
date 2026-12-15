import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { estaImpedido } from '../../src/sim/regras.js';

/** B42 (D40): passe "para frente" é o que a mira ganha pelo menos este tanto (m) de x rumo ao gol adversário. */
export const GANHO_FRENTE = 3;

/**
 * B42 (D40): mede os passes do time da casa (4-3-3, `progressao` dada) contra o 4-4-2 sem progressão, 300 s:
 * quantos passes, quantos para frente (a mira ganha {@link GANHO_FRENTE} m ou mais de x), a soma do ganho de x da mira
 * sobre a origem do toque, os passes apitados em impedimento e as amostras de 0,1 s com companheiro do portador da
 * casa em posição de impedimento (estaImpedido, com a bola rolando e a casa com a bola).
 * @param {number} seed
 * @param {number} progressao
 * @param {number} [duracao]
 * @returns {{ passes: number, frente: number, ganho: number, impedimentos: number, amostras: number, impedidas: number, chutes: number }}
 */
export function medirProgressao(seed, progressao, duracao = 300) {
  const casa = criarEsquema('4-3-3');
  casa.time.progressao = progressao;
  const sim = criarSimulacao({ casa, visitante: criarEsquema('4-4-2'), cenario: 'partida', seed, duracao });
  while (!sim.terminou()) sim.passo();
  const m = { passes: 0, frente: 0, ganho: 0, impedimentos: 0, amostras: 0, impedidas: 0, chutes: 0 };
  for (const e of sim.eventos()) {
    if (e.tipo === 'chute' && e.time === 'casa') m.chutes++;
    if (e.tipo !== 'passe' || e.time !== 'casa') continue;
    m.passes++;
    const ganho = e.xDest - e.x;
    m.ganho += ganho;
    if (ganho >= GANHO_FRENTE) m.frente++;
    if (e.resultado === 'impedimento') m.impedimentos++;
  }
  for (const s of sim.historico()) {
    if (s.fase !== 'jogo' || s.posse !== 'casa') continue;
    const portador = s.jogadores.find((j) => j.id === s.bola.dono);
    if (!portador || portador.time !== 'casa') continue;
    m.amostras++;
    const adversarios = s.jogadores.filter((j) => j.time === 'visitante');
    if (s.jogadores.some((j) => j.time === 'casa' && j.id !== portador.id && estaImpedido('casa', s.bola, j, adversarios))) m.impedidas++;
  }
  return m;
}

/**
 * Soma {@link medirProgressao} nas seeds de `de` a `ate`.
 * @param {number} progressao
 * @param {number} [de]
 * @param {number} [ate]
 */
export function somarProgressao(progressao, de = 1, ate = 12) {
  const soma = { passes: 0, frente: 0, ganho: 0, impedimentos: 0, amostras: 0, impedidas: 0, chutes: 0 };
  for (let s = de; s <= ate; s++) {
    const m = medirProgressao(s, progressao);
    for (const k of Object.keys(soma)) soma[k] += m[k];
  }
  return soma;
}
