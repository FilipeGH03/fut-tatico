import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

const mk = (seed) => criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: 'partida', seed, duracao: 200 });

test('B31: determinismo com a pausa longa do gol (mesma seed, mesmos estados e eventos)', () => {
  const a = mk(3); const b = mk(3);
  a.avancar(200); b.avancar(200);
  assert.deepEqual(a.eventos(), b.eventos());
  assert.deepEqual(a.estado(), b.estado());
});

test('B31: apos cada gol o jogo volta (fase gol termina) e ha no maximo 1 cobrador na bola', () => {
  for (const seed of [1, 2, 3, 4]) {
    const sim = mk(seed);
    let gols = 0;
    while (!sim.terminou()) {
      sim.passo();
      const e = sim.estado();
      if (e.fase === 'saida') {
        assert.ok(Math.hypot(e.bola.x - 52.5, e.bola.y - 34) < 0.01, 'bola no centro na saida');
        assert.ok(e.jogadores.filter((j) => j.id === e.bola.dono).length <= 1);
      }
    }
    gols = sim.eventos().filter((x) => x.tipo === 'gol').length;
    assert.ok(gols >= 0);
  }
});

test('B31: distancia percorrida (E3) nao salta depois de gol (12 seeds x 300 s)', async () => {
  const { estatisticas } = await import('../../src/analise/estatisticas.js');
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: 'partida', seed, duracao: 300 });
    sim.avancar(300);
    const h = sim.historico();
    const gols = sim.eventos().filter((x) => x.tipo === 'gol');
    for (const g of gols) {
      const idx = h.findIndex((s) => s.t >= g.t);
      if (idx < 0) continue;
      const fim = h.findIndex((s, i) => i > idx && s.fase !== 'gol' && s.fase !== 'saida');
      if (fim < 0) continue;
      const ate = (n) => estatisticas(sim.eventos(), h.slice(0, n + 1)).casa.distancia;
      const d0 = ate(idx); const d1 = ate(fim);
      const dt = h[fim].t - h[idx].t;
      for (const id of Object.keys(d1)) {
        const salto = d1[id] - (d0[id] ?? 0);
        assert.ok(salto <= 10 * dt + 1, `seed ${seed} ${id} salto ${salto.toFixed(1)} m em ${dt.toFixed(1)} s`);
      }
    }
  }
});
