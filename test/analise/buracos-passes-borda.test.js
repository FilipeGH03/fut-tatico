import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buracos, linhasPasse } from '../../src/analise/buracos-passes.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

test('snapshot real da simulacao: buracos e linhas de passe sem NaN, riscos em 0-1', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('5-4-1'), seed: 7 });
  sim.avancar(8);
  const estado = sim.estado();
  for (const time of ['casa', 'visitante']) {
    for (const b of buracos(estado, time)) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y));
      assert.ok(b.distanciaMarcador >= 5);
    }
  }
  const portador = estado.jogadores.find((j) => j.id === (estado.bola.dono || 'casa-8'));
  const linhas = linhasPasse(estado, portador.id);
  assert.equal(linhas.length, 10);
  for (const l of linhas) {
    assert.ok(Number.isFinite(l.risco) && l.risco >= 0 && l.risco <= 1);
    assert.equal(l.livre, l.risco < 0.5);
  }
});

test('estado sem jogadores ou vazio: listas vazias, sem erro', () => {
  assert.deepEqual(buracos({}, 'casa'), []);
  assert.deepEqual(linhasPasse({}, 'casa-8'), []);
});
