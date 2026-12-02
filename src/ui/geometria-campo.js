// @ts-check

import { CAMPO } from '../nucleo/campo.js';

/**
 * Geometria do campo em metros (y para cima), a partir de `CAMPO`. Lógica pura:
 * só descreve formas; quem desenha converte com `escala.js`.
 */

/** Profundidade da rede dos gols (só visual), em metros. */
export const GOL_PROFUNDIDADE = 2;
/** Raio do arco de escanteio, em metros. */
export const ESCANTEIO_RAIO = 1;
/** Quantidade de faixas de gramado (ímpar: a do meio fica escura). */
export const FAIXAS = 15;
/** Espessura das linhas do campo, em metros (12 cm, como na regra). */
export const LINHA_ESPESSURA = 0.12;
/** Raio do ponto da marca do pênalti e do centro, em metros. */
export const MARCA_RAIO = 0.22;

/**
 * @typedef {{ x: number, y: number }} Ponto
 * @typedef {{ x: number, y: number, largura: number, altura: number }} Retangulo canto inferior esquerdo + tamanho
 */

/**
 * @typedef {object} GeometriaCampo
 * @property {{ x0: number, x1: number, indice: number }[]} faixas faixas verticais do gramado
 * @property {Retangulo[]} retangulos contorno, áreas e gols
 * @property {{ de: Ponto, ate: Ponto }[]} linhas linha do meio
 * @property {{ x: number, y: number, raio: number }[]} circulos círculo central
 * @property {{ x: number, y: number, raio: number }[]} pontos marcas (centro e pênaltis)
 * @property {Ponto[][]} arcos polilinhas: meias-luas das áreas e escanteios
 */

/**
 * Amostra um arco circular como polilinha.
 * @param {number} cx
 * @param {number} cy
 * @param {number} raio
 * @param {number} a0 ângulo inicial (rad, anti-horário com y para cima)
 * @param {number} a1 ângulo final (rad)
 * @param {number} segmentos
 * @returns {Ponto[]}
 */
function arco(cx, cy, raio, a0, a1, segmentos) {
  /** @type {Ponto[]} */
  const pts = [];
  for (let i = 0; i <= segmentos; i += 1) {
    const a = a0 + ((a1 - a0) * i) / segmentos;
    pts.push({ x: cx + raio * Math.cos(a), y: cy + raio * Math.sin(a) });
  }
  return pts;
}

/**
 * @returns {GeometriaCampo}
 */
export function geometriaCampo() {
  const c = CAMPO;
  const meioY = c.largura / 2;

  const faixas = [];
  const larguraFaixa = c.comprimento / FAIXAS;
  for (let i = 0; i < FAIXAS; i += 1) {
    faixas.push({ x0: i * larguraFaixa, x1: (i + 1) * larguraFaixa, indice: i });
  }

  /** @type {Retangulo[]} */
  const retangulos = [{ x: 0, y: 0, largura: c.comprimento, altura: c.largura }];
  for (const lado of /** @type {const} */ ([0, 1])) {
    const gol = (/** @type {number} */ profundidade) => (lado === 0 ? -profundidade : c.comprimento);
    const area = (/** @type {number} */ profundidade) => (lado === 0 ? 0 : c.comprimento - profundidade);
    retangulos.push({
      x: area(c.areaGrandeProfundidade),
      y: meioY - c.areaGrandeLargura / 2,
      largura: c.areaGrandeProfundidade,
      altura: c.areaGrandeLargura,
    });
    retangulos.push({
      x: area(c.areaPequenaProfundidade),
      y: meioY - c.areaPequenaLargura / 2,
      largura: c.areaPequenaProfundidade,
      altura: c.areaPequenaLargura,
    });
    retangulos.push({
      x: gol(GOL_PROFUNDIDADE),
      y: meioY - c.golLargura / 2,
      largura: GOL_PROFUNDIDADE,
      altura: c.golLargura,
    });
  }

  const linhas = [{ de: { x: c.comprimento / 2, y: 0 }, ate: { x: c.comprimento / 2, y: c.largura } }];
  const circulos = [{ x: c.comprimento / 2, y: meioY, raio: c.circuloCentralRaio }];
  const pontos = [
    { x: c.comprimento / 2, y: meioY, raio: MARCA_RAIO },
    { x: c.marcaPenalti, y: meioY, raio: MARCA_RAIO },
    { x: c.comprimento - c.marcaPenalti, y: meioY, raio: MARCA_RAIO },
  ];

  // Meia-lua: parte do círculo (raio 9,15 m em torno da marca) fora da área grande.
  const meiaLua = Math.acos((c.areaGrandeProfundidade - c.marcaPenalti) / c.circuloCentralRaio);
  const arcos = [
    arco(c.marcaPenalti, meioY, c.circuloCentralRaio, -meiaLua, meiaLua, 32),
    arco(c.comprimento - c.marcaPenalti, meioY, c.circuloCentralRaio, Math.PI - meiaLua, Math.PI + meiaLua, 32),
    arco(0, 0, ESCANTEIO_RAIO, 0, Math.PI / 2, 8),
    arco(0, c.largura, ESCANTEIO_RAIO, -Math.PI / 2, 0, 8),
    arco(c.comprimento, 0, ESCANTEIO_RAIO, Math.PI / 2, Math.PI, 8),
    arco(c.comprimento, c.largura, ESCANTEIO_RAIO, Math.PI, (3 * Math.PI) / 2, 8),
  ];

  return { faixas, retangulos, linhas, circulos, pontos, arcos };
}
