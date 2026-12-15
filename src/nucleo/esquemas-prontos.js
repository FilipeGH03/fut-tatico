// @ts-check

import { criarEsquema } from './esquema.js';

/**
 * Esquemas prontos para o adversário. Cada função devolve um esquema novo
 * (sem estado compartilhado), válido em `validarEsquema`.
 * @typedef {import('./esquema.js').Esquema} Esquema
 * @typedef {import('./esquema.js').JogadorEsquema} JogadorEsquema
 */

/**
 * @param {JogadorEsquema} j
 * @param {import('./esquema.js').Estilo} estilo
 */
function definirEstilo(j, estilo) {
  j.estilo = estilo;
}

/**
 * D16: a altura da linha só limita o deslize; a foto de defesa não é puxada
 * para trás pelo teto. Nos prontos de linha alta a foto de defesa dos
 * defensores fica na altura da linha, e meio e ataque ficam à frente dela.
 * @param {Esquema} e
 */
function adiantarFotoDeDefesa(e) {
  const linha = e.time.alturaLinha;
  for (const j of e.jogadores) {
    const p = j.posicoes.defesa;
    if (j.funcao === 'goleiro') continue;
    if (j.funcao === 'zagueiro') p.x = Math.max(p.x, linha - 0.02);
    else if (j.funcao === 'lateral') p.x = Math.max(p.x, linha);
    else if (j.funcao === 'atacante' || j.funcao === 'ponta') p.x = Math.max(p.x, Math.min(linha + 0.15, 0.95));
    else p.x = Math.max(p.x, Math.min(linha + 0.1, 0.95));
  }
}

/**
 * 5-4-1 de retranca: linha baixa, time compacto e estreito, pouca pressão,
 * saída em lançamentos para o atacante.
 * @returns {Esquema}
 */
export function retranca541() {
  const e = criarEsquema('5-4-1', 'Retranca 5-4-1');
  e.time = { alturaLinha: 0.3, compactacao: 0.85, largura: 0.45, pressao: 0.3, progressao: 0 };
  for (const j of e.jogadores) {
    if (j.funcao === 'goleiro') continue;
    j.marcacao = { tipo: 'zona', raio: j.funcao === 'atacante' ? 15 : 10 };
    if (j.funcao === 'atacante') {
      definirEstilo(j, { passeCurto: 0.5, lancamento: 0.1, conducao: 0.2, chute: 0.2 });
    } else {
      definirEstilo(j, { passeCurto: 0.4, lancamento: 0.35, conducao: 0.1, chute: 0.15 });
    }
    // Defesa e meio recuam: a linha toda fica atrás da bola.
    j.posicoes.defesa.x = Math.min(j.posicoes.defesa.x, 0.3);
    j.posicoes.transicao.x = Math.min(j.posicoes.transicao.x, 0.45);
  }
  return e;
}

/**
 * 4-3-3 de posse: linha alta, time largo, passe curto e paciência.
 * @returns {Esquema}
 */
export function posse433() {
  const e = criarEsquema('4-3-3', 'Posse 4-3-3');
  e.time = { alturaLinha: 0.6, compactacao: 0.7, largura: 0.8, pressao: 0.6, progressao: 0 };
  for (const j of e.jogadores) {
    if (j.funcao === 'goleiro') {
      definirEstilo(j, { passeCurto: 0.8, lancamento: 0.15, conducao: 0, chute: 0.05 });
      continue;
    }
    j.atributos.passe = j.funcao === 'meia' || j.funcao === 'volante' ? 0.7 : 0.6;
    j.atributos.controle = 0.65;
    if (j.funcao === 'meia' || j.funcao === 'volante') {
      definirEstilo(j, { passeCurto: 0.72, lancamento: 0.08, conducao: 0.12, chute: 0.08 });
    } else if (j.funcao === 'atacante' || j.funcao === 'ponta') {
      definirEstilo(j, { passeCurto: 0.5, lancamento: 0.05, conducao: 0.3, chute: 0.15 });
    } else {
      definirEstilo(j, { passeCurto: 0.7, lancamento: 0.12, conducao: 0.1, chute: 0.08 });
    }
  }
  adiantarFotoDeDefesa(e);
  return e;
}

/**
 * 4-4-2 de pressão alta: linha adiantada, compacto, marcação agressiva e
 * jogo direto quando recupera a bola.
 * @returns {Esquema}
 */
export function pressaoAlta442() {
  const e = criarEsquema('4-4-2', 'Pressão alta 4-4-2');
  e.time = { alturaLinha: 0.72, compactacao: 0.8, largura: 0.6, pressao: 0.9, progressao: 0 };
  for (const j of e.jogadores) {
    if (j.funcao === 'goleiro') continue;
    j.marcacao = { tipo: 'zona', raio: 18 };
    j.atributos.desarme = 0.65;
    j.atributos.velMax = 8.8;
    j.atributos.aceleracao = 3.8;
    definirEstilo(j, { passeCurto: 0.4, lancamento: 0.2, conducao: 0.2, chute: 0.2 });
  }
  adiantarFotoDeDefesa(e);
  return e;
}

/** Catálogo por chave. */
export const ESQUEMAS_PRONTOS = Object.freeze({
  retranca541,
  posse433,
  pressaoAlta442,
});
