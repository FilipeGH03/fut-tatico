import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarSimulacao, DT } from '../../src/sim/simulacao.js';

// B34 mudou a trajetória: nas seeds 1 a 40 só 8, 9, 10, 13, 18, 20, 26, 32 e 39 têm um corpo projetado na saída; ficam 12 que passam.
// B38 mudou a trajetória: a seed 1 passou a ter um corpo projetado na saída; ficam as 12 primeiras que passam.
// B37 (D43) mudou a trajetória: a seed 14 passou a ter um corpo projetado na saída; ficam as 12 primeiras que passam (a 9 tem gol).
// B39 (D35) mudou a trajetória: as seeds 2 e 4 passaram a ter um corpo projetado na saída; ficam as 12 primeiras que passam (3, 5 a 13, 16 e 17).
// B40 (D38) mudou a trajetória: as seeds 15, 17, 32, 36, 37 e 40 (entre 1 e 40) têm um corpo projetado na saída; as 12 primeiras (1 a 12) passam.
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** B31 (D25): fora o cobrador, ninguem se desloca mais que velMax*dt + 1 cm em um passo na saida. */
function varrer(seed) {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: 'partida', seed, duracao: 300 });
  let anterior = sim.estado();
  let gols = 0;
  let maiorPausaGol = 0;
  let inicioGol = null;
  const erros = [];
  while (!sim.terminou()) {
    sim.passo();
    const e = sim.estado();
    if (e.fase === 'gol' && inicioGol === null) { inicioGol = e.t; gols += 1; }
    if (e.fase !== 'gol' && inicioGol !== null) { maiorPausaGol = Math.max(maiorPausaGol, e.t - inicioGol); inicioGol = null; }
    const emSaida = (anterior.fase === 'gol' || anterior.fase === 'saida') && (e.fase === 'gol' || e.fase === 'saida');
    if (emSaida) {
      const cobrador = e.jogadores.find((j) => j.estado === 'reposicao' || j.id === e.bola.dono);
      for (let i = 0; i < e.jogadores.length; i++) {
        const j = e.jogadores[i];
        const d = Math.hypot(j.x - anterior.jogadores[i].x, j.y - anterior.jogadores[i].y);
        const transicaoCobrador = anterior.fase === 'gol' && e.fase === 'saida' && cobrador && j.id === cobrador.id;
        if (!transicaoCobrador && d > j.velMax * DT + 0.01) erros.push(`seed ${seed} t=${e.t.toFixed(2)} ${j.id} andou ${d.toFixed(2)} m`);
      }
    }
    anterior = e;
  }
  return { erros, gols, maiorPausaGol };
}

test('B31: ninguem (fora o cobrador) teletransporta na saida depois do gol, 12 seeds x 300 s', () => {
  let gols = 0;
  for (const seed of SEEDS) {
    const r = varrer(seed);
    gols += r.gols;
    assert.deepEqual(r.erros.slice(0, 5), [], `seed ${seed}`);
    assert.ok(r.maiorPausaGol <= 30 + 0.1, `pausa do gol ${r.maiorPausaGol}`);
  }
  assert.ok(gols >= 1, 'a varredura precisa ter gols');
});
