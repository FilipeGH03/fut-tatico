import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';

function nova(extra = {}) {
  return criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: criarEsquema('3-5-2'), seed: 1, ...extra });
}

test('avancar alem da duracao para em t = duracao com historico completo', () => {
  const sim = nova({ duracao: 2 });
  sim.avancar(5);
  assert.equal(sim.terminou(), true);
  assert.equal(sim.estado().t, 2);
  assert.equal(sim.estado().fase, 'fim');
  assert.equal(sim.historico().length, 21);
  assert.equal(sim.historico().at(-1).t, 2);
});

test('esquema sem jogador (11 -> 10) lanca Error em portugues', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores.pop();
  assert.throws(() => criarSimulacao({ casa: e, visitante: criarEsquema('4-4-2') }), /11 jogadores/);
});

test('esquema nulo lanca Error', () => {
  assert.throws(() => criarSimulacao({ casa: null, visitante: criarEsquema('4-4-2') }), Error);
});
