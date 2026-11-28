import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pitchControl } from '../../src/analise/pitch-control.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

const jog = (time, x, y, vx, vy) => ({ time, x, y, vx, vy });

test('passo que nao divide o campo: dimensoes por teto, sem NaN e dentro de 0-1', () => {
  for (const passo of [0.5, 3, 7, 105]) {
    const g = pitchControl({ jogadores: [jog('casa', 20, 20, 0, 0), jog('visitante', 80, 40, 0, 0)] }, { passo });
    assert.equal(g.colunas, Math.ceil(105 / passo));
    assert.equal(g.linhas, Math.ceil(68 / passo));
    assert.equal(g.casa.length, g.colunas * g.linhas);
    for (const p of g.casa) assert.ok(p >= 0 && p <= 1, `passo ${passo}: ${p}`);
  }
});

test('passo NaN lanca erro; estado sem jogadores devolve 0,5', () => {
  assert.throws(() => pitchControl({ jogadores: [] }, { passo: NaN }), RangeError);
  const g = pitchControl({}, { passo: 10 });
  for (const p of g.casa) assert.equal(p, 0.5);
});

test('snapshot real da simulacao: 22 jogadores, 22 jogadores com velocidade, sem NaN', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('5-4-1'), seed: 7 });
  sim.avancar(5);
  const g = pitchControl(sim.estado());
  assert.ok(g.casa.every((p) => Number.isFinite(p) && p >= 0 && p <= 1));
  const soma = g.casa.reduce((a, b) => a + b, 0) / g.casa.length;
  assert.ok(soma > 0.2 && soma < 0.8, `media ${soma}`);
});

test('trocar os times inverte a grade (visitante = 1 - casa)', () => {
  const a = [jog('casa', 30, 20, 2, 0), jog('visitante', 70, 40, -1, 1)];
  const b = a.map((j) => ({ ...j, time: j.time === 'casa' ? 'visitante' : 'casa' }));
  const ga = pitchControl({ jogadores: a }, { passo: 5 });
  const gb = pitchControl({ jogadores: b }, { passo: 5 });
  for (let i = 0; i < ga.casa.length; i++) assert.ok(Math.abs(ga.casa[i] + gb.casa[i] - 1) < 1e-5);
});
