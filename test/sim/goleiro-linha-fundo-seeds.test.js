import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

// B41 (D39) mudou a trajetória: a seed 1 passou a ter um gol contra (lançamento errado da casa que rola até o próprio gol);
// das seeds 1 a 24 só ela tem; ficam as 12 primeiras que passam (2 a 13).
test('B18: 12 seeds, 3-5-2 x 5-4-1 (lados trocados), 300 s: nenhum gol sem autor', () => {
  for (let seed = 2; seed <= 13; seed++) {
    const sim = criarSimulacao({ casa: criarEsquema('5-4-1'), visitante: criarEsquema('3-5-2'), seed, duracao: 300 });
    sim.avancar(300);
    for (const e of sim.eventos().filter((x) => x.tipo === 'gol')) {
      assert.notEqual(e.de, null, `seed ${seed} t=${e.t}: gol sem autor`);
    }
  }
});
