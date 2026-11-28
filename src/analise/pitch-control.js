// @ts-check

import { CAMPO } from '../nucleo/campo.js';
import { tempoChegada } from '../nucleo/cinematica.js';

/**
 * Pitch control (contrato 1.7): probabilidade de cada time chegar primeiro a
 * cada célula da grade. Função pura sobre o snapshot do contrato 1.2; devolve
 * só dados (quem desenha é a frente C).
 */

/** Escala (s) da logística: P(casa) = 1 / (1 + exp(−(tVisitante − tCasa) / ESCALA)). */
const ESCALA = 0.45;

/**
 * O snapshot (1.2, D13) traz `velMax` e `aceleracao` de cada jogador e o pitch
 * control usa esses valores individuais (D4). O padrão de `criarEsquema` só vale
 * para estados montados à mão, sem os atributos.
 */
export const VEL_MAX_PADRAO = 8.5;
export const ACELERACAO_PADRAO = 3.5;

/**
 * @typedef {object} JogadorPitch
 * @property {string} time "casa" ou "visitante"
 * @property {number} x m
 * @property {number} y m
 * @property {number} vx m/s
 * @property {number} vy m/s
 * @property {number} [velMax] m/s (vem no snapshot; ausente: padrão 8,5)
 * @property {number} [aceleracao] m/s² (vem no snapshot; ausente: padrão 3,5)
 */

/**
 * @typedef {object} GradePitchControl
 * @property {number} passo lado da célula (m)
 * @property {number} colunas células ao longo de x
 * @property {number} linhas células ao longo de y
 * @property {Float32Array} casa P(casa) 0–1, linha a linha a partir de y=0; visitante = 1 − casa
 */

/**
 * Centro da célula `i` de um eixo de comprimento `total` com `n` células. A
 * grade fica centrada no campo (simétrica: células de borda passam um pouco da
 * linha quando `total` não é múltiplo de `passo`), e todo centro cai dentro do
 * campo. Com 105 m e passo 2, a coluna 26 está exatamente na linha do meio.
 *
 * @param {number} i
 * @param {number} n
 * @param {number} passo
 * @param {number} total
 * @returns {number}
 */
function centro(i, n, passo, total) {
  return (total - (n - 1) * passo) / 2 + i * passo;
}

/**
 * @param {{ jogadores: JogadorPitch[] }} estado snapshot (contrato 1.2)
 * @param {{ passo?: number }} [opcoes] `passo` em metros (padrão 2)
 * @returns {GradePitchControl}
 */
export function pitchControl(estado, { passo = 2 } = {}) {
  if (!(passo > 0)) throw new RangeError('passo deve ser maior que zero');
  const colunas = Math.ceil(CAMPO.comprimento / passo);
  const linhas = Math.ceil(CAMPO.largura / passo);
  const casa = new Float32Array(colunas * linhas);

  const corpos = (estado.jogadores || []).map((j) => ({
    casa: j.time === 'casa',
    x: j.x,
    y: j.y,
    vx: j.vx || 0,
    vy: j.vy || 0,
    velMax: j.velMax ?? VEL_MAX_PADRAO,
    aceleracao: j.aceleracao ?? ACELERACAO_PADRAO,
  }));
  const dosCasa = corpos.filter((c) => c.casa);
  const dosVisitante = corpos.filter((c) => !c.casa);

  const ponto = { x: 0, y: 0 };
  for (let l = 0; l < linhas; l++) {
    ponto.y = centro(l, linhas, passo, CAMPO.largura);
    for (let c = 0; c < colunas; c++) {
      ponto.x = centro(c, colunas, passo, CAMPO.comprimento);
      const tCasa = menorTempo(dosCasa, ponto);
      const tVisitante = menorTempo(dosVisitante, ponto);
      casa[l * colunas + c] = probabilidade(tCasa, tVisitante);
    }
  }
  return { passo, colunas, linhas, casa };
}

/**
 * @param {import('../nucleo/cinematica.js').CorpoMovel[]} time
 * @param {{x:number, y:number}} ponto
 * @returns {number}
 */
function menorTempo(time, ponto) {
  let menor = Infinity;
  for (const j of time) {
    const t = tempoChegada(j, ponto);
    if (t < menor) menor = t;
  }
  return menor;
}

/**
 * @param {number} tCasa
 * @param {number} tVisitante
 * @returns {number}
 */
function probabilidade(tCasa, tVisitante) {
  if (tCasa === tVisitante) return 0.5; // inclui "nenhum dos dois chega"
  if (tCasa === Infinity) return 0;
  if (tVisitante === Infinity) return 1;
  return 1 / (1 + Math.exp(-(tVisitante - tCasa) / ESCALA));
}
