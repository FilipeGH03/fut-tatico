import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { DIST_MIN } from '../../src/sim/jogador.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

const METADE = CAMPO.comprimento / 2;
const RAIO = CAMPO.circuloCentralRaio;

function varrer(casa, visitante, seed, duracao) {
  const sim = criarSimulacao({ casa, visitante, cenario: 'partida', seed, duracao });
  const erros = [];
  let vistos = 0, esperando = true, cobrador = 'casa', saidas = 0, gols = 0;
  while (!sim.terminou()) {
    sim.passo();
    const est = sim.estado();
    if (esperando) {
      const js = est.jogadores;
      for (let i = 0; i < js.length; i++) for (let k = i + 1; k < js.length; k++) {
        if (Math.hypot(js[i].x - js[k].x, js[i].y - js[k].y) < DIST_MIN - 1e-3) erros.push(`${seed} t=${est.t} corpos ${js[i].id}/${js[k].id}`);
      }
    }
    const ev = sim.eventos();
    for (; vistos < ev.length; vistos++) {
      const e = ev[vistos];
      if (e.tipo === 'gol') { gols++; esperando = true; cobrador = e.time === 'casa' ? 'visitante' : 'casa'; }
      else if (esperando && e.tipo !== 'recuperacao' && e.tipo !== 'desarme') {
        for (const j of est.jogadores) {
          if (j.time === 'casa' ? j.x > METADE + 1e-9 : j.x < METADE - 1e-9) erros.push(`${seed} ${j.id} campo adversario`);
          if (j.time !== cobrador && Math.hypot(j.x - e.x, j.y - e.y) < RAIO) erros.push(`${seed} ${j.id} dentro do circulo`);
        }
        saidas++; esperando = false;
      }
    }
  }
  return { erros, saidas, gols };
}

test('saida: formacoes trocadas (3-5-2 x 5-4-1 e 4-2-3-1 x 4-3-3), 12 seeds x 300 s', () => {
  let saidas = 0;
  for (const [a, b] of [['3-5-2', '5-4-1'], ['4-2-3-1', '4-3-3']]) {
    for (let seed = 21; seed <= 32; seed++) {
      const r = varrer(criarEsquema(a), criarEsquema(b), seed, 300);
      assert.deepEqual(r.erros, [], `${a} x ${b} seed ${seed}`);
      saidas += r.saidas;
    }
  }
  assert.ok(saidas >= 24);
});

test('saida: determinismo com a regra de saida (mesma seed, mesmos eventos)', () => {
  const rodar = () => {
    const s = criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: criarEsquema('3-5-2'), cenario: 'partida', seed: 9, duracao: 120 });
    s.avancar(120);
    return JSON.stringify([s.eventos(), s.estado()]);
  };
  assert.equal(rodar(), rodar());
});

test('cenarios que nao sao saida de bola continuam sem recolocar ninguem: saida_goleiro mantem a foto de defesa do visitante', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-3-3'), cenario: 'saida_goleiro', seed: 1 });
  const e = sim.estado();
  assert.notEqual(e.fase, 'saida');
  sim.passo();
  assert.ok(sim.estado().jogadores.some((j) => j.time === 'visitante' && j.x > METADE));
});
