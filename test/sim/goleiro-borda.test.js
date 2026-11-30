import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { lancar } from '../../src/sim/bola.js';
import { ALTURA_DEFESA, probabilidadeDefesa } from '../../src/sim/ia/goleiro.js';

function chuteAlto(seed) {
  const { sim, interno } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed, duracao: 20 });
  interno.corpo('casa-9').x = 85;
  interno.corpo('casa-9').y = 34;
  interno.bola.x = 85;
  interno.bola.y = 34;
  lancar(interno.bola, 24, 40, 0);
  interno.registrarChute({ de: 'casa-9', xDest: 105, yDest: 34 });
  return sim;
}

test('chute muito alto (acima da altura de defesa) nunca vira defesa', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const sim = chuteAlto(seed);
    sim.avancar(4);
    const r = sim.eventos().find((e) => e.tipo === 'chute').resultado;
    assert.notEqual(r, 'defesa', `seed ${seed}`);
  }
});

test('probabilidadeDefesa: atributo goleiro 0,9 > 0,2 em toda a faixa de velocidade e distancia', () => {
  for (const v of [5, 15, 25, 35]) {
    for (const d of [0, 0.9, 1.7]) {
      const base = { velocidadeRelativa: v, distancia: d, altura: 0.5 };
      assert.ok(probabilidadeDefesa({ ...base, goleiro: 0.9 }) > probabilidadeDefesa({ ...base, goleiro: 0.2 }), `v ${v} d ${d}`);
    }
  }
  assert.ok(ALTURA_DEFESA > 0);
});

test('sem chute a gol, o goleiro com a bola longe nao sai da area em 60 s (casa e visitante)', () => {
  const { sim } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 7, duracao: 60 });
  sim.avancar(60);
  for (const s of sim.historico()) {
    for (const g of s.jogadores.filter((j) => j.funcao === 'goleiro')) {
      assert.ok(g.x > -2 && g.x < 107 && g.y > 0 && g.y < 68);
    }
  }
});
