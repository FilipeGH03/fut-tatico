// @ts-check

import { paraPixels, metrosParaPx } from './escala.js';
import { RAIO_JOGADOR_METROS } from './editor.js';

/**
 * Desenho dos jogadores no Canvas 2D. Só desenha; as posições vêm do editor
 * (`jogadoresNaFase`) e as cores do tema.
 */

/** @typedef {import('./escala.js').Vista} Vista */
/** @typedef {import('./editor.js').JogadorNaFase} JogadorNaFase */

/**
 * @typedef {object} CoresJogadores
 * @property {string} corpo preenchimento dos jogadores de linha
 * @property {string} goleiro preenchimento do goleiro
 * @property {string} texto número do jogador
 * @property {string} borda contorno
 * @property {string} selecao anel do jogador selecionado
 */

/**
 * @typedef {object} CoresZona
 * @property {string} preenchimento
 * @property {string} borda
 */

/**
 * Desenha a zona de marcação: círculo de `raio` metros em volta de `centro`
 * (metros), tracejado, por baixo dos jogadores.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {{ x: number, y: number, raio: number }} zona
 * @param {CoresZona} cores
 */
export function desenharZona(ctx, vista, zona, cores) {
  const c = paraPixels(vista, zona);
  ctx.setTransform(vista.dpr, 0, 0, vista.dpr, 0, 0);
  ctx.beginPath();
  ctx.arc(c.x, c.y, metrosParaPx(vista, zona.raio), 0, Math.PI * 2);
  ctx.fillStyle = cores.preenchimento;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = cores.borda;
  ctx.stroke();
  ctx.setLineDash([]);
}

/**
 * Raio do círculo em pixels CSS: o real, com um mínimo legível.
 * @param {Vista} vista
 * @returns {number}
 */
export function raioJogadorPx(vista) {
  return Math.max(9, metrosParaPx(vista, RAIO_JOGADOR_METROS));
}

/**
 * Desenha os jogadores; o selecionado vai por último (fica por cima).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Vista} vista
 * @param {JogadorNaFase[]} jogadores
 * @param {CoresJogadores} cores
 * @param {{ selecionado?: number | null, arrastando?: boolean }} [opcoes]
 */
export function desenharJogadores(ctx, vista, jogadores, cores, opcoes = {}) {
  const { selecionado = null, arrastando = false } = opcoes;
  const raio = raioJogadorPx(vista);
  const ordem = [...jogadores].sort((a, b) => Number(a.id === selecionado) - Number(b.id === selecionado));

  ctx.setTransform(vista.dpr, 0, 0, vista.dpr, 0, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(raio * 1.05)}px system-ui, sans-serif`;

  for (const j of ordem) {
    const p = paraPixels(vista, j);
    const ativo = j.id === selecionado;
    const r = ativo && arrastando ? raio * 1.15 : raio;

    if (ativo) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = cores.selecao;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = j.funcao === 'goleiro' ? cores.goleiro : cores.corpo;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = cores.borda;
    ctx.stroke();

    ctx.fillStyle = cores.texto;
    ctx.fillText(String(j.id), p.x, p.y + 0.5);
  }
}
