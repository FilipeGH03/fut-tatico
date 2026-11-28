import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { BOLA, CAMPO, JOGADOR } from '../../src/nucleo/campo.js';
import { criarJogador, passoJogador, passoJogadores, limitarAoCampoComMargem } from '../../src/sim/jogador.js';
import { pontoDeInterceptacao } from '../../src/sim/ia/disputa.js';
import { criarBola } from '../../src/sim/bola.js';

const M = JOGADOR.margemCampo;
const X_MAX = CAMPO.comprimento + M;
const Y_MAX = CAMPO.largura + M;
const EPS = 1e-9;

function dentro(p) {
  return p.x >= -M - EPS && p.x <= X_MAX + EPS && p.y >= -M - EPS && p.y <= Y_MAX + EPS;
}

test('a margem do campo para jogadores e de 3 m', () => {
  assert.equal(JOGADOR.margemCampo, 3);
});

test('limitarAoCampoComMargem prende cada eixo em -3 e 108 / 71 e deixa o que esta dentro', () => {
  assert.deepEqual(limitarAoCampoComMargem({ x: -50, y: 500 }), { x: -M, y: Y_MAX });
  assert.deepEqual(limitarAoCampoComMargem({ x: 500, y: -50 }), { x: X_MAX, y: -M });
  assert.deepEqual(limitarAoCampoComMargem({ x: 10, y: 20 }), { x: 10, y: 20 });
  assert.deepEqual(limitarAoCampoComMargem({ x: -3, y: 71 }), { x: -3, y: 71 });
});

test('passoJogador com alvo muito fora: o corpo para na margem e perde a velocidade para fora', () => {
  for (const passagem of [false, true]) {
    const j = criarJogador({ x: 100, y: 34, velMax: 9, aceleracao: 4 });
    for (let i = 0; i < 60 * 20; i++) {
      passoJogador(j, { x: 500, y: 34 }, { passagem });
      assert.ok(dentro(j), `passagem=${passagem}: saiu em x=${j.x}`);
    }
    assert.ok(Math.abs(j.x - X_MAX) < 1e-6, `passagem=${passagem}: ficou em x=${j.x}`);
    assert.ok(j.vx <= 1e-6, `passagem=${passagem}: ainda empurra para fora, vx=${j.vx}`);
  }
});

test('passagem (D12) em alta velocidade rumo a um alvo fora nao passa da margem em nenhum lado', () => {
  const lados = [
    { x: 2, y: 34, alvo: { x: -40, y: 34 } },
    { x: 103, y: 34, alvo: { x: 150, y: 34 } },
    { x: 50, y: 2, alvo: { x: 50, y: -40 } },
    { x: 50, y: 66, alvo: { x: 50, y: 120 } },
    { x: 1, y: 1, alvo: { x: -30, y: -30 } },
  ];
  for (const l of lados) {
    const j = criarJogador({ x: l.x, y: l.y, vx: 0, vy: 0, velMax: 9, aceleracao: 4 });
    for (let i = 0; i < 60 * 15; i++) {
      passoJogador(j, l.alvo, { passagem: true });
      assert.ok(dentro(j), `saiu em (${j.x}, ${j.y})`);
    }
  }
});

test('passoJogadores: a separacao de colisao na margem nao empurra ninguem para fora', () => {
  const jogadores = [
    criarJogador({ x: X_MAX, y: 34, velMax: 9, aceleracao: 4 }),
    criarJogador({ x: X_MAX - 0.1, y: 34, velMax: 9, aceleracao: 4 }),
    criarJogador({ x: X_MAX - 0.2, y: 34.1, velMax: 9, aceleracao: 4 }),
  ];
  for (let i = 0; i < 120; i++) {
    passoJogadores(jogadores, [{ x: 200, y: 34 }, { x: 200, y: 34 }, { x: 200, y: 34 }], undefined, [true, true, true]);
    for (const j of jogadores) assert.ok(dentro(j), `saiu em (${j.x}, ${j.y})`);
  }
});

test('pontoDeInterceptacao: bola que ja saiu do campo devolve ponto dentro da margem', () => {
  const bola = criarBola({ x: 130, y: -20 });
  const p = pontoDeInterceptacao({ x: 100, y: 5, vx: 0, vy: 0, velMax: 9, aceleracao: 4 }, bola);
  assert.deepEqual(p, { x: X_MAX, y: -M });
});

test('40 seeds, bola parada a 0,4 m da lateral: nenhum jogador (nem alvo) a mais de 3 m fora do campo', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { sim, interno } = criarNucleoSimulacao({
      casa: criarEsquema('4-3-3'),
      visitante: seed % 2 ? retranca541() : criarEsquema('4-4-2'),
      cenario: 'partida',
      seed,
      duracao: 60,
    });
    // Lateral de baixo nas seeds pares e de cima nas ímpares; x espalhado pelo campo.
    const xBola = 10 + ((seed * 7) % 85);
    const yBola = seed % 2 === 0 ? 0.4 : CAMPO.largura - 0.4;
    Object.assign(interno.bola, { x: xBola, y: yBola, z: BOLA.raio, vx: 0, vy: 0, vz: 0 });
    for (let i = 0; i < 60 * 20; i++) {
      sim.passo();
      if (i % 3 !== 0) continue;
      const est = sim.estado();
      for (const j of est.jogadores) {
        assert.ok(dentro(j), `seed ${seed}: ${j.id} em (${j.x}, ${j.y}) t=${est.t}`);
        if (j.alvo) assert.ok(dentro(j.alvo), `seed ${seed}: alvo de ${j.id} em (${j.alvo.x}, ${j.alvo.y})`);
      }
    }
  }
});

test('partida corrida com varias seeds: ninguem passa da margem', () => {
  for (const seed of [3, 8, 21]) {
    const { sim } = criarNucleoSimulacao({
      casa: criarEsquema('4-4-2'),
      visitante: criarEsquema('3-5-2'),
      cenario: 'partida',
      seed,
      duracao: 90,
    });
    while (!sim.terminou()) {
      sim.avancar(0.5);
      for (const j of sim.estado().jogadores) assert.ok(dentro(j), `seed ${seed}: ${j.id} em (${j.x}, ${j.y})`);
    }
  }
});
