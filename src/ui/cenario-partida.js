// @ts-check

import { listarCenarios } from '../sim/cenarios.js';

/**
 * Seletor de cenário, duração e seed (C9): lógica pura (sem DOM) que lê e valida o que a
 * pessoa digitou. Não tem regra de jogo: a lista de cenários e as durações padrão vêm de
 * `src/sim/cenarios.js`; quem simula é `src/sim`.
 */

/** Cenário inicial da prancheta (o contrato 1.5 chama de "Partida corrida"). */
export const CENARIO_PADRAO = 'partida';

/** Cenário em que a duração é configurável (nos demais vale a duração padrão do cenário). */
export const CENARIO_DURACAO_LIVRE = 'partida';

/** Menor e maior duração (s) aceitas na partida corrida. */
export const DURACAO_MIN = 10;
export const DURACAO_MAX = 5400;

/** Maior seed aceita: inteiro de 31 bits, sem sinal. */
export const SEED_MAX = 2 ** 31 - 1;

/**
 * @typedef {object} ConfigPartida
 * @property {string} cenario id do contrato 1.5
 * @property {number} seed inteiro de 0 a `SEED_MAX`
 * @property {number} duracao s simulados
 */

/**
 * Opções do seletor, na ordem do contrato.
 * @returns {{ valor: string, rotulo: string }[]}
 */
export function opcoesCenarios() {
  return listarCenarios().map((c) => ({ valor: c.id, rotulo: c.nome }));
}

/**
 * Duração padrão do cenário (s), ou `null` se o id não existe.
 * @param {string} id
 * @returns {number | null}
 */
export function duracaoPadraoDoCenario(id) {
  return listarCenarios().find((c) => c.id === id)?.duracaoPadrao ?? null;
}

/**
 * A duração só é livre na partida corrida.
 * @param {string} id
 * @returns {boolean}
 */
export function duracaoEditavel(id) {
  return id === CENARIO_DURACAO_LIVRE;
}

/**
 * Lê a seed digitada: inteiro decimal sem sinal, de 0 a `SEED_MAX`.
 * @param {string} texto
 * @returns {{ ok: true, valor: number } | { ok: false, erro: string }}
 */
export function lerSeed(texto) {
  const t = String(texto).trim();
  if (!/^\d+$/.test(t)) return { ok: false, erro: 'Seed deve ser um número inteiro, sem sinal.' };
  const n = Number(t);
  if (n > SEED_MAX) return { ok: false, erro: `Seed deve ser no máximo ${SEED_MAX}.` };
  return { ok: true, valor: n };
}

/**
 * Lê a duração digitada (segundos inteiros).
 * @param {string} texto
 * @returns {{ ok: true, valor: number } | { ok: false, erro: string }}
 */
export function lerDuracao(texto) {
  const t = String(texto).trim();
  if (!/^\d+$/.test(t)) return { ok: false, erro: 'Duração deve ser um número inteiro de segundos.' };
  const n = Number(t);
  if (n < DURACAO_MIN || n > DURACAO_MAX) {
    return { ok: false, erro: `Duração deve ficar entre ${DURACAO_MIN} e ${DURACAO_MAX} segundos.` };
  }
  return { ok: true, valor: n };
}

/**
 * Monta a configuração a partir dos campos. Cenário fora da lista é erro; fora da partida
 * corrida a duração é a padrão do cenário e o texto da duração é ignorado.
 * @param {{ cenario: string, seed: string, duracao: string }} campos
 * @returns {{ ok: true, config: ConfigPartida } | { ok: false, erros: string[] }}
 */
export function montarConfig({ cenario, seed, duracao }) {
  const padrao = duracaoPadraoDoCenario(cenario);
  if (padrao === null) return { ok: false, erros: [`Cenário desconhecido: ${String(cenario)}.`] };
  /** @type {string[]} */
  const erros = [];
  const s = lerSeed(seed);
  if (!s.ok) erros.push(s.erro);
  let d = padrao;
  if (duracaoEditavel(cenario)) {
    const r = lerDuracao(duracao);
    if (r.ok) d = r.valor;
    else erros.push(r.erro);
  }
  if (!s.ok || erros.length > 0) return { ok: false, erros };
  return { ok: true, config: { cenario, seed: s.valor, duracao: d } };
}
