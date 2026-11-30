// @ts-check

import { CAMPO } from '../nucleo/campo.js';
import { limitar } from '../nucleo/util.js';
import { paraPixels, metrosParaPx } from './escala.js';
import { raioJogadorPx } from './desenho-jogadores.js';

/**
 * Desenho dos overlays de análise no Canvas 2D (C8): cobertura (heatmap do pitch
 * control), rede de passes, linhas de passe livres ou bloqueadas e buracos na
 * marcação. Só desenha os dados que `src/analise` calculou (`overlays.js` os junta);
 * não tem cálculo de análise. Cobertura, rede e linhas vão por baixo dos jogadores
 * (`desenharOverlaysFundo`); os buracos, em anel por cima (`desenharOverlaysTopo`).
 *
 * @typedef {import('./escala.js').Vista} Vista
 * @typedef {import('../sim/simulacao.js').Snapshot} Snapshot
 * @typedef {import('./overlays.js').DadosOverlays} DadosOverlays
 * @typedef {import('../analise/pitch-control.js').GradePitchControl} GradePitchControl
 *
 * @typedef {object} CoresOverlays
 * @property {string} casa cobertura e rede da casa
 * @property {string} visitante cobertura e rede do visitante
 * @property {string} livre linha de passe livre
 * @property {string} bloqueada linha de passe bloqueada
 * @property {string} buraco anel dos buracos
 * @property {string} texto número do jogador na rede e contorno do texto dos buracos
 * @property {string} borda contorno dos círculos da rede
 */

/** Opacidade máxima de uma célula da cobertura (quando um time chega com certeza). */
export const ALFA_COBERTURA_MAX = 0.55;

/**
 * Retângulo de uma célula da grade do pitch control, em metros, cortado nas linhas do
 * campo. A grade é centrada no campo (contrato 1.7): células de borda passam um pouco da linha.
 *
 * @param {Pick<GradePitchControl, 'passo' | 'colunas' | 'linhas'>} grade
 * @param {number} coluna
 * @param {number} linha linha a partir de y = 0
 * @returns {{ x0: number, y0: number, x1: number, y1: number }}
 */
export function celulaDaGrade(grade, coluna, linha) {
  const cx = (CAMPO.comprimento - (grade.colunas - 1) * grade.passo) / 2 + coluna * grade.passo;
  const cy = (CAMPO.largura - (grade.linhas - 1) * grade.passo) / 2 + linha * grade.passo;
  const meio = grade.passo / 2;
  return {
    x0: limitar(cx - meio, 0, CAMPO.comprimento),
    y0: limitar(cy - meio, 0, CAMPO.largura),
    x1: limitar(cx + meio, 0, CAMPO.comprimento),
    y1: limitar(cy + meio, 0, CAMPO.largura),
  };
}

/**
 * Opacidade e dono de uma célula: P(casa) 0,5 não pinta; 0 ou 1 pinta com `ALFA_COBERTURA_MAX`.
 * @param {number} pCasa 0–1
 * @returns {{ time: 'casa' | 'visitante', alfa: number }}
 */
export function pinturaDaCelula(pCasa) {
  const p = Number.isFinite(pCasa) ? limitar(pCasa, 0, 1) : 0.5;
  return { time: p >= 0.5 ? 'casa' : 'visitante', alfa: Math.abs(p - 0.5) * 2 * ALFA_COBERTURA_MAX };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {GradePitchControl} grade
 * @param {CoresOverlays} cores
 */
function desenharCobertura(ctx, vista, grade, cores) {
  for (let l = 0; l < grade.linhas; l++) {
    for (let c = 0; c < grade.colunas; c++) {
      const { time, alfa } = pinturaDaCelula(grade.casa[l * grade.colunas + c]);
      if (alfa < 0.01) continue;
      const m = celulaDaGrade(grade, c, l);
      const a = paraPixels(vista, { x: m.x0, y: m.y1 });
      const b = paraPixels(vista, { x: m.x1, y: m.y0 });
      ctx.globalAlpha = alfa;
      ctx.fillStyle = time === 'casa' ? cores.casa : cores.visitante;
      // Meio pixel a mais para não deixar fresta entre células vizinhas.
      ctx.fillRect(a.x, a.y, b.x - a.x + 0.5, b.y - a.y + 0.5);
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Seta da rede: linha deslocada para o lado (A→B e B→A não se sobrepõem) com uma ponta no meio.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @param {number} largura
 * @param {string} cor
 */
function desenharArestaRede(ctx, a, b, largura, cor) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (!(d > 0)) return;
  const ux = dx / d;
  const uy = dy / d;
  const desloc = 3 + largura * 0.5;
  const ox = -uy * desloc;
  const oy = ux * desloc;
  const x1 = a.x + ox;
  const y1 = a.y + oy;
  const x2 = b.x + ox;
  const y2 = b.y + oy;
  ctx.strokeStyle = cor;
  ctx.fillStyle = cor;
  ctx.lineWidth = largura;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const comp = 6 + largura;
  ctx.beginPath();
  ctx.moveTo(mx + ux * comp * 0.6, my + uy * comp * 0.6);
  ctx.lineTo(mx - ux * comp * 0.4 - uy * comp * 0.5, my - uy * comp * 0.4 + ux * comp * 0.5);
  ctx.lineTo(mx - ux * comp * 0.4 + uy * comp * 0.5, my - uy * comp * 0.4 - ux * comp * 0.5);
  ctx.closePath();
  ctx.fill();
}

/** Espessura (px) da seta da rede para `n` passes: de 1,5 a 7,5. */
export function larguraAresta(n) {
  return 1.5 + Math.min(Math.max(n, 0), 10) * 0.6;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {NonNullable<DadosOverlays['rede']>} rede
 * @param {CoresOverlays} cores
 */
function desenharRede(ctx, vista, rede, cores) {
  const base = raioJogadorPx(vista);
  for (const lado of /** @type {const} */ (['casa', 'visitante'])) {
    const cor = cores[lado];
    const { nos, arestas } = rede[lado];
    /** @type {Map<string, { x: number, y: number, passes: number }>} */
    const pos = new Map();
    for (const no of nos) {
      if (no.x === null || no.y === null) continue;
      const p = paraPixels(vista, { x: no.x, y: no.y });
      pos.set(no.id, { x: p.x, y: p.y, passes: no.passes });
    }
    ctx.globalAlpha = 0.75;
    for (const a of arestas) {
      const de = pos.get(a.de);
      const para = pos.get(a.para);
      if (de && para) desenharArestaRede(ctx, de, para, larguraAresta(a.n), cor);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(base * 0.9)}px system-ui, sans-serif`;
    for (const [id, p] of pos) {
      const r = base * 0.7 + Math.sqrt(p.passes) * base * 0.35;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = cor;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = cores.borda;
      ctx.stroke();
      ctx.fillStyle = cores.texto;
      ctx.fillText(id.slice(id.lastIndexOf('-') + 1), p.x, p.y + 0.5);
    }
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {Snapshot} estado
 * @param {NonNullable<DadosOverlays['linhas']>} linhas
 * @param {CoresOverlays} cores
 */
function desenharLinhas(ctx, vista, estado, linhas, cores) {
  const origem = estado.jogadores.find((j) => j.id === linhas.de);
  if (!origem) return;
  const a = paraPixels(vista, origem);
  ctx.lineCap = 'round';
  // Bloqueadas primeiro: as livres ficam por cima.
  for (const livre of [false, true]) {
    for (const item of linhas.itens) {
      if (item.livre !== livre) continue;
      const alvo = estado.jogadores.find((j) => j.id === item.para);
      if (!alvo) continue;
      const b = paraPixels(vista, alvo);
      ctx.strokeStyle = livre ? cores.livre : cores.bloqueada;
      ctx.lineWidth = livre ? 3 : 2;
      ctx.globalAlpha = livre ? 0.95 : 0.8;
      ctx.setLineDash(livre ? [] : [7, 6]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/**
 * Overlays que ficam por baixo dos jogadores: cobertura, rede de passes e linhas de passe.
 * Não limpa o canvas: o campo é desenhado antes.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {Snapshot} estado
 * @param {DadosOverlays} dados
 * @param {CoresOverlays} cores
 */
export function desenharOverlaysFundo(ctx, vista, estado, dados, cores) {
  ctx.setTransform(vista.dpr, 0, 0, vista.dpr, 0, 0);
  if (dados.cobertura) desenharCobertura(ctx, vista, dados.cobertura, cores);
  if (dados.rede) desenharRede(ctx, vista, dados.rede, cores);
  if (dados.linhas) desenharLinhas(ctx, vista, estado, dados.linhas, cores);
}

/**
 * Overlay que fica por cima dos jogadores: um anel tracejado de `raio` metros em volta de
 * cada adversário sem marcador, com a distância ao defensor mais próximo.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {DadosOverlays} dados
 * @param {CoresOverlays} cores
 */
export function desenharOverlaysTopo(ctx, vista, dados, cores) {
  if (!dados.buracos) return;
  ctx.setTransform(vista.dpr, 0, 0, vista.dpr, 0, 0);
  const raio = metrosParaPx(vista, dados.buracos.raio);
  const base = raioJogadorPx(vista);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `600 ${Math.max(10, Math.round(base * 0.85))}px system-ui, sans-serif`;
  for (const b of dados.buracos.lista) {
    const p = paraPixels(vista, b);
    ctx.beginPath();
    ctx.arc(p.x, p.y, raio, 0, Math.PI * 2);
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = cores.buraco;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = cores.buraco;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (Number.isFinite(b.distanciaMarcador)) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = cores.texto;
      const texto = `${Math.round(b.distanciaMarcador)} m`;
      ctx.strokeText(texto, p.x, p.y + base + 3);
      ctx.fillStyle = cores.buraco;
      ctx.fillText(texto, p.x, p.y + base + 3);
    }
  }
}
