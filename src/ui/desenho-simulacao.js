// @ts-check

import { BOLA } from '../nucleo/campo.js';
import { limitar } from '../nucleo/util.js';
import { paraPixels, metrosParaPx } from './escala.js';
import { raioJogadorPx } from './desenho-jogadores.js';

/**
 * Desenho da simulação no Canvas 2D (C6): jogadores dos dois times e a bola com
 * sombra. Só desenha o snapshot (contrato 1.2); não tem regra de jogo.
 * A vista é de cima (D3): a altura da bola aparece pela sombra (que fica no chão)
 * e pelo tamanho e deslocamento do desenho da bola.
 *
 * @typedef {import('./escala.js').Vista} Vista
 * @typedef {import('../sim/simulacao.js').Snapshot} Snapshot
 *
 * @typedef {object} CoresSimulacao
 * @property {string} casa preenchimento dos jogadores de linha da casa
 * @property {string} casaGoleiro preenchimento do goleiro da casa
 * @property {string} visitante preenchimento dos jogadores de linha do visitante
 * @property {string} visitanteGoleiro preenchimento do goleiro do visitante
 * @property {string} texto número do jogador
 * @property {string} borda contorno
 * @property {string} posse anel do jogador que controla a bola
 * @property {string} bola preenchimento da bola
 * @property {string} bolaBorda contorno da bola
 * @property {string} sombra cor da sombra (o alfa vem da altura)
 *
 * @typedef {object} GeometriaBola
 * @property {{ x: number, y: number, raio: number, alfa: number }} sombra no chão, sob a bola (pixels CSS; alfa 0-1)
 * @property {{ x: number, y: number, raio: number }} corpo a bola desenhada (pixels CSS)
 */

/** Raio visual da bola no chão, em metros (a real, 0,11 m, some na tela). */
export const RAIO_BOLA_VISUAL_M = 0.32;
/** Menor raio da bola na tela, em pixels CSS. */
export const RAIO_BOLA_MIN_PX = 4;
/** Altura (m) em que o desenho da bola chega ao tamanho máximo. */
export const ALTURA_MAX_VISUAL_M = 6;
/** Quanto o desenho da bola cresce na altura máxima (1 = não cresce). */
export const FATOR_TAMANHO_MAX = 2;
/** Alfa da sombra com a bola no chão. */
export const ALFA_SOMBRA_CHAO = 0.45;
/** Alfa da sombra na altura máxima. */
export const ALFA_SOMBRA_ALTA = 0.15;
/** Deslocamento do desenho da bola por metro de altura, em metros na tela (para cima e para a direita). */
const DESLOC_ALTURA_Y = 0.55;
const DESLOC_ALTURA_X = 0.25;

/**
 * Posição, tamanho e sombra da bola desenhada. A sombra fica no ponto do chão
 * (x, y) da bola; o corpo sobe e cresce com a altura. No chão (z = raio da bola)
 * o corpo cobre a sombra, sem deslocamento e com o tamanho base.
 *
 * @param {Vista} vista
 * @param {{ x: number, y: number, z: number }} bola metros; z = altura do centro
 * @returns {GeometriaBola}
 */
export function geometriaBola(vista, bola) {
  const altura = Number.isFinite(bola.z) ? Math.max(bola.z - BOLA.raio, 0) : 0;
  const t = limitar(altura / ALTURA_MAX_VISUAL_M, 0, 1);
  const chao = paraPixels(vista, bola);
  const base = Math.max(RAIO_BOLA_MIN_PX, metrosParaPx(vista, RAIO_BOLA_VISUAL_M));
  const subida = metrosParaPx(vista, altura);
  return {
    sombra: {
      x: chao.x,
      y: chao.y,
      raio: base,
      alfa: ALFA_SOMBRA_CHAO + (ALFA_SOMBRA_ALTA - ALFA_SOMBRA_CHAO) * t,
    },
    corpo: {
      x: chao.x + subida * DESLOC_ALTURA_X,
      y: chao.y - subida * DESLOC_ALTURA_Y,
      raio: base * (1 + (FATOR_TAMANHO_MAX - 1) * t),
    },
  };
}

/**
 * @param {Snapshot['jogadores'][number]} j
 * @param {CoresSimulacao} cores
 * @returns {string}
 */
export function corDoJogador(j, cores) {
  const goleiro = j.funcao === 'goleiro';
  if (j.time === 'casa') return goleiro ? cores.casaGoleiro : cores.casa;
  return goleiro ? cores.visitanteGoleiro : cores.visitante;
}

/**
 * Desenha os 22 jogadores (o que controla a bola ganha um anel) e a bola com sombra.
 * Não limpa o canvas: o campo é desenhado antes.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {Snapshot} estado
 * @param {CoresSimulacao} cores
 */
export function desenharSimulacao(ctx, vista, estado, cores) {
  const raio = raioJogadorPx(vista);
  ctx.setTransform(vista.dpr, 0, 0, vista.dpr, 0, 0);

  // Sombra da bola por baixo de todo mundo; o corpo da bola vai por cima.
  const g = geometriaBola(vista, estado.bola);
  ctx.globalAlpha = g.sombra.alfa;
  ctx.beginPath();
  ctx.arc(g.sombra.x, g.sombra.y, g.sombra.raio, 0, Math.PI * 2);
  ctx.fillStyle = cores.sombra;
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(raio * 1.05)}px system-ui, sans-serif`;
  for (const j of estado.jogadores) {
    const p = paraPixels(vista, j);
    if (j.id === estado.bola.dono) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, raio + 4, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = cores.posse;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, raio, 0, Math.PI * 2);
    ctx.fillStyle = corDoJogador(j, cores);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = cores.borda;
    ctx.stroke();
    ctx.fillStyle = cores.texto;
    ctx.fillText(String(j.num), p.x, p.y + 0.5);
  }

  ctx.beginPath();
  ctx.arc(g.corpo.x, g.corpo.y, g.corpo.raio, 0, Math.PI * 2);
  ctx.fillStyle = cores.bola;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = cores.bolaBorda;
  ctx.stroke();
}
