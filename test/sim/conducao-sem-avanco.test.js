// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { decidirComBola } from '../../src/sim/ia/com-bola.js';

/** B38: 'sem progresso' mede avanço rumo ao gol, não velocidade. */

test('B38: semProgresso faz o portador conduzindo (em movimento) passar mesmo abaixo do limiar', () => {
  const J = (id, x, y, f = 'meia', vx = 0, vy = 0) => ({ id, num: Number(id.split('-')[1]), funcao: f, x, y, vx, vy, velMax: 8.5, aceleracao: 3.5 });
  const esquema = structuredClone(criarEsquema('4-3-3').jogadores.find((j) => j.id === 5));
  esquema.passes = [];
  const portador = J('casa-5', 10, 3, 'zagueiro', 0, 3);
  const companheiros = [J('casa-8', 20, 20), J('casa-6', 12, 30)];
  const adversarios = [J('visitante-1', 100, 34, 'goleiro'), J('visitante-9', 21, 21, 'atacante'), J('visitante-10', 13, 31, 'atacante')];
  const base = { time: /** @type {'casa'} */ ('casa'), portador, esquema, companheiros, adversarios };
  assert.equal(decidirComBola({ ...base, semProgresso: true }).tipo, 'passe');
});

test('B38: 12 seeds x 300 s: nenhuma posse de jogador de linha com mais de 8 s sem passe, chute ou perda', () => {
  let maior = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed, duracao: 300 });
    let donoAnt = null;
    let inicio = 0;
    while (!sim.terminou()) {
      sim.passo();
      const e = sim.estado();
      const dono = e.fase === 'jogo' ? e.bola.dono : null;
      if (dono !== donoAnt) {
        donoAnt = dono;
        inicio = e.t;
      }
      const j = dono && e.jogadores.find((x) => x.id === dono);
      if (j && j.funcao !== 'goleiro' && e.fase === 'jogo') {
        const dur = e.t - inicio;
        if (dur > maior) maior = dur;
        assert.ok(dur <= 8, `seed ${seed} t=${e.t}: ${dono} ha ${dur.toFixed(1)} s com a bola`);
      }
    }
  }
  assert.ok(maior >= 0);
});
