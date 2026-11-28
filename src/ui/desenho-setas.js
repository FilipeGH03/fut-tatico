// @ts-check

import { larguraSeta, setasNaTela } from './passes.js';

/**
 * Desenho das setas de passe no Canvas 2D: linha com ponta, espessura pelo peso.
 * Só desenha; os segmentos vêm de `passes.js` e as cores do tema.
 */

/** @typedef {import('../nucleo/esquema.js').Esquema} Esquema */
/** @typedef {import('./editor.js').Fase} Fase */
/** @typedef {import('./escala.js').Vista} Vista */
/** @typedef {import('./escala.js').Ponto} Ponto */
/** @typedef {import('./passes.js').IdSeta} IdSeta */
/** @typedef {import('./passes.js').Segmento} Segmento */

/**
 * @typedef {object} CoresSetas
 * @property {string} seta traço das setas
 * @property {string} selecao seta selecionada
 * @property {string} fantasma seta em arrasto (ainda não criada)
 */

/**
 * Ponta da seta (triângulo) no fim do segmento, do tamanho do traço.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Segmento} s
 * @param {number} largura largura do traço
 */
function desenharPonta(ctx, s, largura) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const d = Math.hypot(dx, dy);
  if (!(d > 0)) return;
  const ux = dx / d;
  const uy = dy / d;
  const comp = Math.min(d * 0.6, 8 + largura * 1.6);
  const meia = comp * 0.5;
  const bx = s.x2 - ux * comp;
  const by = s.y2 - uy * comp;
  ctx.beginPath();
  ctx.moveTo(s.x2, s.y2);
  ctx.lineTo(bx - uy * meia, by + ux * meia);
  ctx.lineTo(bx + uy * meia, by - ux * meia);
  ctx.closePath();
  ctx.fill();
}

/**
 * Traça uma seta: linha até a base da ponta e a ponta.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Segmento} s
 * @param {number} largura
 * @param {string} cor
 */
function desenharSeta(ctx, s, largura, cor) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const d = Math.hypot(dx, dy);
  if (!(d > 0)) return;
  const comp = Math.min(d * 0.6, 8 + largura * 1.6);
  const fx = s.x2 - (dx / d) * comp * 0.8;
  const fy = s.y2 - (dy / d) * comp * 0.8;
  ctx.strokeStyle = cor;
  ctx.fillStyle = cor;
  ctx.lineWidth = largura;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(s.x1, s.y1);
  ctx.lineTo(fx, fy);
  ctx.stroke();
  desenharPonta(ctx, s, largura);
}

/**
 * Desenha as setas de passe do esquema na foto da fase (por baixo dos
 * jogadores). A selecionada fica por cima, na cor de seleção.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {Esquema} esquema
 * @param {Fase} fase
 * @param {CoresSetas} cores
 * @param {{ selecionada?: IdSeta | null }} [opcoes]
 */
export function desenharSetas(ctx, vista, esquema, fase, cores, opcoes = {}) {
  const { selecionada = null } = opcoes;
  const setas = setasNaTela(esquema, fase, vista);
  const ehSelecionada = (/** @type {{ de: number, para: number }} */ s) =>
    selecionada !== null && s.de === selecionada.de && s.para === selecionada.para;

  ctx.setTransform(vista.dpr, 0, 0, vista.dpr, 0, 0);
  ctx.globalAlpha = 0.92;
  for (const s of setas.filter((x) => !ehSelecionada(x))) desenharSeta(ctx, s.seg, larguraSeta(s.peso), cores.seta);
  for (const s of setas.filter(ehSelecionada)) desenharSeta(ctx, s.seg, larguraSeta(s.peso), cores.selecao);
  ctx.globalAlpha = 1;
}

/**
 * Desenha a seta que está sendo arrastada (do jogador de origem até o cursor ou
 * o jogador sob ele), tracejada e com o peso inicial.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {{ de: Ponto, ate: Ponto, destino: number | null }} arrasto
 * @param {CoresSetas} cores
 */
export function desenharSetaEmArrasto(ctx, vista, arrasto, cores) {
  ctx.setTransform(vista.dpr, 0, 0, vista.dpr, 0, 0);
  const largura = larguraSeta(1);
  ctx.setLineDash([8, 6]);
  const seg = { x1: arrasto.de.x, y1: arrasto.de.y, x2: arrasto.ate.x, y2: arrasto.ate.y };
  desenharSeta(ctx, seg, largura, arrasto.destino !== null ? cores.selecao : cores.fantasma);
  ctx.setLineDash([]);
}
