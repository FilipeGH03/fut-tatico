import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarNucleoSimulacao, criarSimulacao } from '../../src/sim/simulacao.js';
import { MARGEM_COM_BOLA, conterComBola } from '../../src/sim/ia/goleiro.js';

const COMPRIMENTO = CAMPO.comprimento;

function nucleo(duracao = 20) {
  return criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 7, duracao });
}

/** Goleiro `id` dono da bola, parado no ponto, com a velocidade pedida. */
function goleiroComBola(interno, id, { x, y, vx, vy }) {
  const c = interno.corpo(id);
  c.x = x;
  c.y = y;
  c.vx = vx;
  c.vy = vy;
  interno.bola.x = x;
  interno.bola.y = y;
  interno.dominar(id);
}

test('conterComBola: corpo dentro do campo nao e mexido; fora, volta para a margem e perde a velocidade que empurra para fora', () => {
  const dentro = { x: 50, y: 30, vx: 3, vy: -2 };
  assert.equal(conterComBola(dentro), false);
  assert.deepEqual(dentro, { x: 50, y: 30, vx: 3, vy: -2 });
  const fundo = { x: 105.6, y: 30, vx: 4, vy: 1 };
  assert.equal(conterComBola(fundo), true);
  assert.deepEqual(fundo, { x: COMPRIMENTO - MARGEM_COM_BOLA, y: 30, vx: 0, vy: 1 });
  const proprio = { x: -2, y: 70, vx: -3, vy: 5 };
  conterComBola(proprio);
  assert.deepEqual(proprio, { x: MARGEM_COM_BOLA, y: CAMPO.largura - MARGEM_COM_BOLA, vx: 0, vy: 0 });
  // Velocidade que ja volta para dentro e preservada.
  const voltando = { x: 106, y: 30, vx: -2, vy: 0 };
  conterComBola(voltando);
  assert.equal(voltando.vx, -2);
});

test('goleiro visitante com a bola, correndo para alem da linha de fundo: a bola fica no campo e nao ha gol (nem gol sem autor)', () => {
  const { sim, interno } = nucleo();
  goleiroComBola(interno, 'visitante-1', { x: 104.4, y: 34, vx: 6, vy: 0 });
  for (let i = 0; i < 60 * 1; i++) {
    sim.passo();
    const e = sim.estado();
    if (e.bola.dono !== 'visitante-1') break;
    assert.ok(e.bola.x <= COMPRIMENTO, `bola cruzou a linha de fundo: x=${e.bola.x}`);
  }
  assert.deepEqual(sim.estado().placar, { casa: 0, visitante: 0 });
  assert.equal(sim.eventos().filter((e) => e.tipo === 'gol').length, 0);
});

test('goleiro da casa com a bola, empurrado para o proprio gol: a bola nao cruza a linha de fundo', () => {
  const { sim, interno } = nucleo();
  goleiroComBola(interno, 'casa-1', { x: 0.6, y: 34, vx: -6, vy: 1 });
  for (let i = 0; i < 60; i++) {
    sim.passo();
    const e = sim.estado();
    if (e.bola.dono !== 'casa-1') break;
    assert.ok(e.bola.x >= 0, `bola cruzou a linha de fundo: x=${e.bola.x}`);
  }
  assert.equal(sim.eventos().filter((e) => e.tipo === 'gol').length, 0);
  assert.deepEqual(sim.estado().placar, { casa: 0, visitante: 0 });
});

test('seed 5 (4-3-3 x 4-4-2): o goleiro visitante segura o chute em t=235 s e a bola nao entra, sem gol sem autor', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 5, duracao: 300 });
  sim.avancar(300);
  const semAutor = sim.eventos().filter((e) => e.tipo === 'gol' && e.de === null);
  assert.deepEqual(semAutor, []);
  assert.ok(!sim.eventos().some((e) => e.tipo === 'gol' && e.t > 235 && e.t < 236));
});

test('B22: adversario colado atras do goleiro na linha de fundo fica a >= 0,8 m dele e a bola nao sai', () => {
  const { sim, interno } = nucleo();
  goleiroComBola(interno, 'casa-1', { x: 0.5, y: 34, vx: -3, vy: 0 });
  const adv = interno.corpo('visitante-9');
  adv.x = 0.9;
  adv.y = 34;
  adv.vx = 0;
  adv.vy = 0;
  const g = interno.corpo('casa-1');
  for (let i = 0; i < 30; i++) {
    sim.passo();
    const e = sim.estado();
    if (e.bola.dono !== 'casa-1') break;
    assert.ok(Math.hypot(g.x - adv.x, g.y - adv.y) >= 0.8 - 1e-3, `colado: ${Math.hypot(g.x - adv.x, g.y - adv.y)}`);
    assert.ok(e.bola.x >= 0, `bola cruzou a linha de fundo: x=${e.bola.x}`);
  }
});
