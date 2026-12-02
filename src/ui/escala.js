// @ts-check

import { CAMPO } from '../nucleo/campo.js';

/**
 * Conversão metros <-> pixels da tela. Lógica pura (sem DOM), testável no Node.
 *
 * Metros: x 0-105 para a direita, y 0-68 para CIMA (D7). Pixels: y cresce para
 * baixo, então a conversão inverte o eixo y.
 *
 * Dois espaços de pixels:
 * - CSS: o que o navegador reporta (clientX, getBoundingClientRect). O desenho
 *   usa este espaço, com `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`.
 * - dispositivo: pixels reais do canvas (CSS x dpr), para telas hiDPI.
 */

/** Folga ao redor do campo, em metros, onde cabem os gols e a borda. */
export const MARGEM_METROS = 3;

/**
 * @typedef {object} Vista
 * @property {number} largura largura da área de desenho, em pixels CSS
 * @property {number} altura altura da área de desenho, em pixels CSS
 * @property {number} dpr pixels do dispositivo por pixel CSS
 * @property {number} escala pixels CSS por metro
 * @property {number} esquerda pixel CSS (x) da linha de fundo esquerda (x = 0 m)
 * @property {number} base pixel CSS (y) da lateral inferior (y = 0 m)
 * @property {number} larguraDispositivo largura do canvas em pixels reais
 * @property {number} alturaDispositivo altura do canvas em pixels reais
 */

/** @typedef {{ x: number, y: number }} Ponto */

/**
 * Calcula a vista: o campo inteiro (mais a margem) cabe na área e fica centrado.
 *
 * @param {{ largura: number, altura: number, dpr?: number, margem?: number }} opcoes
 * @returns {Vista}
 */
export function criarVista({ largura, altura, dpr = 1, margem = MARGEM_METROS }) {
  if (!(largura > 0) || !(altura > 0) || !Number.isFinite(largura) || !Number.isFinite(altura)) {
    throw new RangeError(`Área de desenho inválida: ${largura} x ${altura}`);
  }
  if (!(dpr > 0) || !Number.isFinite(dpr)) {
    throw new RangeError(`dpr inválido: ${dpr}`);
  }
  if (!(margem >= 0) || !Number.isFinite(margem)) {
    throw new RangeError(`Margem inválida: ${margem}`);
  }
  const escala = Math.min(
    largura / (CAMPO.comprimento + 2 * margem),
    altura / (CAMPO.largura + 2 * margem),
  );
  return {
    largura,
    altura,
    dpr,
    escala,
    esquerda: (largura - CAMPO.comprimento * escala) / 2,
    base: (altura + CAMPO.largura * escala) / 2,
    larguraDispositivo: Math.max(1, Math.round(largura * dpr)),
    alturaDispositivo: Math.max(1, Math.round(altura * dpr)),
  };
}

/**
 * Metros -> pixels CSS (y invertido).
 * @param {Vista} vista
 * @param {Ponto} p
 * @returns {Ponto}
 */
export function paraPixels(vista, p) {
  return { x: vista.esquerda + p.x * vista.escala, y: vista.base - p.y * vista.escala };
}

/**
 * Pixels CSS -> metros (inversa de `paraPixels`).
 * @param {Vista} vista
 * @param {Ponto} px
 * @returns {Ponto}
 */
export function dePixels(vista, px) {
  return { x: (px.x - vista.esquerda) / vista.escala, y: (vista.base - px.y) / vista.escala };
}

/**
 * Metros -> pixels do dispositivo (CSS x dpr).
 * @param {Vista} vista
 * @param {Ponto} p
 * @returns {Ponto}
 */
export function paraPixelsDispositivo(vista, p) {
  const c = paraPixels(vista, p);
  return { x: c.x * vista.dpr, y: c.y * vista.dpr };
}

/**
 * Pixels do dispositivo -> metros (inversa de `paraPixelsDispositivo`).
 * @param {Vista} vista
 * @param {Ponto} px
 * @returns {Ponto}
 */
export function dePixelsDispositivo(vista, px) {
  return dePixels(vista, { x: px.x / vista.dpr, y: px.y / vista.dpr });
}

/**
 * Distância em metros -> pixels CSS.
 * @param {Vista} vista
 * @param {number} metros
 * @returns {number}
 */
export function metrosParaPx(vista, metros) {
  return metros * vista.escala;
}

/**
 * Distância em pixels CSS -> metros.
 * @param {Vista} vista
 * @param {number} px
 * @returns {number}
 */
export function pxParaMetros(vista, px) {
  return px / vista.escala;
}

/**
 * O ponto (em metros) está dentro das linhas do campo?
 * @param {Ponto} p
 * @returns {boolean}
 */
export function dentroDoCampo(p) {
  return p.x >= 0 && p.x <= CAMPO.comprimento && p.y >= 0 && p.y <= CAMPO.largura;
}
