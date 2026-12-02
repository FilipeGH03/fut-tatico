import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED_PADRAO, criarControleSim, formatarRelogio, rotuloVelocidade } from '../../src/ui/controle-sim.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';

function controle(duracao) {
  const casa = criarEsquema('4-3-3');
  const visitante = criarEsquema('5-4-1');
  return criarControleSim({
    criar: () => criarSimulacao({ casa, visitante, cenario: 'partida', seed: SEED_PADRAO, duracao }),
  });
}

test('C6 borda: reiniciar depois de rodar a 4x repete estado e eventos da jogada', () => {
  const c = controle(20);
  c.definirVelocidade(4);
  c.play();
  for (let i = 0; i < 60; i++) c.quadro(1 / 60);
  const estadoA = JSON.stringify(c.estado());
  const eventosA = JSON.stringify(c.sim().eventos());
  c.reiniciar();
  assert.equal(c.estado().t, 0);
  c.play();
  for (let i = 0; i < 60; i++) c.quadro(1 / 60);
  assert.equal(JSON.stringify(c.estado()), estadoA);
  assert.equal(JSON.stringify(c.sim().eventos()), eventosA);
});

test('C6 borda: tempo real Infinity ou 0 não explode nem salta a simulação', () => {
  const c = controle(20);
  c.play();
  assert.equal(c.quadro(0), 0);
  assert.equal(c.quadro(Infinity), 0);
  assert.equal(c.quadro(undefined), 0);
  assert.equal(c.estado().t, 0);
});

test('C6 borda: velocidade como texto é recusada (só números da lista)', () => {
  const c = controle(20);
  assert.throws(() => c.definirVelocidade('2'), RangeError);
  assert.equal(c.velocidade(), 1);
});

test('C6 borda: pausa e play dentro da mesma partida não perdem nem repetem tempo', () => {
  const c = controle(20);
  c.play();
  c.quadro(0.05);
  const t = c.estado().t;
  c.pausa();
  assert.equal(c.quadro(0.05), 0);
  assert.equal(c.estado().t, t);
  c.play();
  assert.ok(c.quadro(0.05) > 0);
});

test('C6 borda: relógio e rótulos no fim de uma partida de 20 s', () => {
  const c = controle(20);
  c.definirVelocidade(4);
  c.play();
  for (let i = 0; i < 200 && c.rodando(); i++) c.quadro(0.1);
  assert.equal(c.rodando(), false);
  assert.equal(c.estado().fase, 'fim');
  assert.equal(formatarRelogio(c.estado().t), '00:20');
  assert.equal(rotuloVelocidade(0.5), '0,5×');
});
