// @ts-check

import { CAMPO } from '../nucleo/campo.js';
import { geometriaCampo, LINHA_ESPESSURA } from './geometria-campo.js';
import { paraPixels, metrosParaPx } from './escala.js';

/**
 * Desenho do campo no Canvas 2D (visto de cima). Só desenha; não decide nada de
 * jogo. As cores vêm do tema (variáveis CSS lidas por `principal.js`).
 */

/**
 * @typedef {object} CoresCampo
 * @property {string} fundo área fora do campo
 * @property {string} grama1 faixa clara
 * @property {string} grama2 faixa escura
 * @property {string} linha linhas do campo
 * @property {string} rede fundo da rede dos gols
 */

/** @typedef {import('./escala.js').Vista} Vista */

const geometria = geometriaCampo();

/**
 * Espessura da linha em pixels CSS: a real (12 cm) com um mínimo legível.
 * @param {Vista} vista
 * @returns {number}
 */
export function espessuraLinha(vista) {
  return Math.max(1.5, metrosParaPx(vista, LINHA_ESPESSURA) * 1.6);
}

/**
 * Desenha o campo inteiro: fundo, faixas, linhas, áreas, círculo e gols.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {CoresCampo} cores
 */
export function desenharCampo(ctx, vista, cores) {
  ctx.setTransform(vista.dpr, 0, 0, vista.dpr, 0, 0);
  ctx.clearRect(0, 0, vista.largura, vista.altura);
  ctx.fillStyle = cores.fundo;
  ctx.fillRect(0, 0, vista.largura, vista.altura);

  // Faixas do gramado.
  const topo = paraPixels(vista, { x: 0, y: CAMPO.largura }).y;
  const alturaPx = metrosParaPx(vista, CAMPO.largura);
  for (const f of geometria.faixas) {
    const x0 = paraPixels(vista, { x: f.x0, y: 0 }).x;
    const x1 = paraPixels(vista, { x: f.x1, y: 0 }).x;
    ctx.fillStyle = f.indice % 2 === 0 ? cores.grama1 : cores.grama2;
    // +0,5 px evita frestas entre faixas vizinhas por arredondamento.
    ctx.fillRect(x0, topo, x1 - x0 + 0.5, alturaPx);
  }

  ctx.lineWidth = espessuraLinha(vista);
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  ctx.strokeStyle = cores.linha;

  // Gols: fundo da rede e contorno.
  for (const r of geometria.retangulos.slice(1)) {
    if (r.x < 0 || r.x >= CAMPO.comprimento) {
      const canto = paraPixels(vista, { x: r.x, y: r.y + r.altura });
      ctx.fillStyle = cores.rede;
      ctx.fillRect(canto.x, canto.y, metrosParaPx(vista, r.largura), metrosParaPx(vista, r.altura));
    }
  }

  // Contorno, áreas e gols.
  for (const r of geometria.retangulos) {
    const canto = paraPixels(vista, { x: r.x, y: r.y + r.altura });
    ctx.strokeRect(canto.x, canto.y, metrosParaPx(vista, r.largura), metrosParaPx(vista, r.altura));
  }

  // Linha do meio.
  for (const l of geometria.linhas) {
    const a = paraPixels(vista, l.de);
    const b = paraPixels(vista, l.ate);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Círculo central.
  for (const c of geometria.circulos) {
    const p = paraPixels(vista, c);
    ctx.beginPath();
    ctx.arc(p.x, p.y, metrosParaPx(vista, c.raio), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Meias-luas e escanteios.
  for (const pts of geometria.arcos) {
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const p = paraPixels(vista, pt);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }

  // Marcas do centro e dos pênaltis.
  ctx.fillStyle = cores.linha;
  for (const m of geometria.pontos) {
    const p = paraPixels(vista, m);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2, metrosParaPx(vista, m.raio)), 0, Math.PI * 2);
    ctx.fill();
  }
}
