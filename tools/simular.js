// @ts-check

/**
 * Roda uma partida sem tela e imprime placar e estatísticas.
 *
 * Uso: node tools/simular.js [--seed 42] [--duracao 300] [--cenario partida]
 *                            [--casa 4-3-3] [--visitante 4-4-2] [--json]
 * `--casa` e `--visitante` aceitam uma formação (4-4-2, 4-3-3, 3-5-2, 4-2-3-1, 5-4-1)
 * ou um esquema pronto (retranca541, posse433, pressaoAlta442).
 */

import { pathToFileURL } from 'node:url';
import { criarSimulacao } from '../src/sim/simulacao.js';
import { criarEsquema } from '../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../src/nucleo/esquemas-prontos.js';
import { estatisticas } from '../src/analise/estatisticas.js';

/**
 * @param {string} nome formação ou esquema pronto
 * @returns {import('../src/nucleo/esquema.js').Esquema}
 */
function esquemaPorNome(nome) {
  const pronto = /** @type {Record<string, () => any>} */ (ESQUEMAS_PRONTOS)[nome];
  return pronto ? pronto() : criarEsquema(nome);
}

/**
 * Roda a partida e devolve a simulação terminada e as estatísticas.
 *
 * @param {{ seed?: number, duracao?: number, cenario?: string, casa?: string, visitante?: string }} [opcoes]
 */
export function simular(opcoes = {}) {
  const sim = criarSimulacao({
    casa: esquemaPorNome(opcoes.casa ?? '4-3-3'),
    visitante: esquemaPorNome(opcoes.visitante ?? '4-4-2'),
    cenario: opcoes.cenario ?? 'partida',
    seed: opcoes.seed ?? 42,
    duracao: opcoes.duracao ?? 300,
  });
  while (!sim.terminou()) sim.passo();
  const eventos = sim.eventos();
  const estat = estatisticas(eventos, sim.historico());
  return { sim, eventos, estat };
}

/**
 * @param {string[]} argv
 * @returns {Record<string, string|true>}
 */
function lerArgumentos(argv) {
  /** @type {Record<string, string|true>} */
  const r = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Error(`Argumento inesperado: ${a}.`);
    const chave = a.slice(2);
    if (chave === 'json') r[chave] = true;
    else {
      const valor = argv[++i];
      if (valor === undefined || valor.startsWith('--')) throw new Error(`Falta o valor de --${chave}.`);
      r[chave] = valor;
    }
  }
  return r;
}

/**
 * @param {string|true|undefined} v
 * @param {string} nome
 * @returns {number|undefined}
 */
function numero(v, nome) {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (typeof v !== 'string' || !Number.isFinite(n)) throw new Error(`Valor inválido em --${nome}: ${String(v)}.`);
  return n;
}

/** @param {number} n */
const pct = (n) => `${(n * 100).toFixed(0)}%`;

function principal() {
  const args = lerArgumentos(process.argv.slice(2));
  const seed = numero(args.seed, 'seed') ?? 42;
  const duracao = numero(args.duracao, 'duracao') ?? 300;
  const casa = typeof args.casa === 'string' ? args.casa : '4-3-3';
  const visitante = typeof args.visitante === 'string' ? args.visitante : '4-4-2';
  const cenario = typeof args.cenario === 'string' ? args.cenario : 'partida';

  const { sim, eventos, estat } = simular({ seed, duracao, cenario, casa, visitante });
  const final = sim.estado();

  if (args.json) {
    console.log(JSON.stringify({ seed, duracao, cenario, placar: final.placar, estatisticas: estat, eventos: eventos.length }, null, 2));
    return;
  }

  console.log(`Partida: ${casa} (casa) x ${visitante} (visitante) | cenário ${cenario} | seed ${seed} | ${duracao} s`);
  console.log(`Placar: casa ${final.placar.casa} x ${final.placar.visitante} visitante`);
  console.log('');
  console.log('Estatística'.padEnd(18) + 'casa'.padStart(8) + 'visitante'.padStart(12));
  /** @type {Array<[string, (e: typeof estat.casa) => string]>} */
  const linhas = [
    ['Posse', (e) => pct(e.posse)],
    ['Passes certos', (e) => String(e.passesCertos)],
    ['Passes errados', (e) => String(e.passesErrados)],
    ['Finalizações', (e) => String(e.finalizacoes)],
    ['Gols', (e) => String(e.gols)],
    ['Recuperações', (e) => String(e.recuperacoes)],
    ['Distância (m)', (e) => Object.values(e.distancia).reduce((s, d) => s + d, 0).toFixed(0)],
  ];
  for (const [nome, f] of linhas) {
    console.log(nome.padEnd(18) + f(estat.casa).padStart(8) + f(estat.visitante).padStart(12));
  }
  console.log('');
  console.log(`Eventos: ${eventos.length}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    principal();
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  }
}
