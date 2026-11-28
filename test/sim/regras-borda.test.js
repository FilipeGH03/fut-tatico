import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { detectarSaida, decidirReposicao } from '../../src/sim/regras.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { CAMPO } from '../../src/nucleo/campo.js';

const FASES = ['saida', 'jogo', 'lateral', 'escanteio', 'tiro_meta', 'tiro_livre', 'gol', 'fim'];

test('partida longa com a IA real (seed fixa): fases válidas, placar coerente com eventos gol, sem NaN', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 7, duracao: 240 });
  while (!sim.terminou()) {
    sim.passo();
    const e = sim.estado();
    assert.ok(FASES.includes(e.fase), e.fase);
    assert.ok(Number.isFinite(e.bola.x) && Number.isFinite(e.bola.y) && Number.isFinite(e.bola.z));
  }
  const gols = sim.eventos().filter((x) => x.tipo === 'gol');
  const p = sim.estado().placar;
  assert.equal(p.casa + p.visitante, gols.length);
  assert.equal(p.casa, gols.filter((g) => g.time === 'casa').length);
  const ts = sim.eventos().map((x) => x.t);
  assert.deepEqual(ts, [...ts].sort((a, b) => a - b));
});

test('mesma seed: eventos idênticos em duas partidas completas', () => {
  const mk = () => criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('3-5-2'), seed: 11, duracao: 120 });
  const a = mk();
  const b = mk();
  a.avancar(120);
  b.avancar(120);
  assert.deepEqual(a.eventos(), b.eventos());
});

test('detectarSaida: z exatamente 2,44 não é gol', () => {
  const s = detectarSaida({ x: 104, y: 34, z: CAMPO.golAltura }, { x: 106, y: 34, z: CAMPO.golAltura });
  assert.equal(s.tipo, 'fundo');
});

test('decidirReposicao: linha de fundo do visitante após toque do visitante vira escanteio da casa', () => {
  const s = detectarSaida({ x: 104, y: 10, z: 0.11 }, { x: 106, y: 10, z: 0.11 });
  const r = decidirReposicao(s, 'visitante', 'casa');
  assert.equal(r.fase, 'escanteio');
  assert.equal(r.time, 'casa');
  assert.equal(r.x, CAMPO.comprimento);
});
