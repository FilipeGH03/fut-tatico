import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEED_PADRAO, criarControleSim, rotuloReplay } from '../../src/ui/controle-sim.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';

function controle(duracao = 300) {
  const casa = criarEsquema('4-3-3');
  const visitante = criarEsquema('4-4-2');
  return criarControleSim({
    criar: () => criarSimulacao({ casa, visitante, cenario: 'partida', seed: SEED_PADRAO, duracao }),
  });
}

/** Roda `s` segundos de tempo real a 60 fps e pausa. */
function rodarEPausar(c, s) {
  c.play();
  for (let i = 0; i < Math.round(s * 60); i++) c.quadro(1 / 60);
  c.pausa();
}

test('sem simulação ou rodando: não revisa e o histórico é vazio', () => {
  const c = controle();
  assert.equal(c.podeRevisar(), false);
  assert.deepEqual([...c.historico()], []);
  assert.throws(() => c.revisar(0), /pausada ou terminada/);
  c.play();
  assert.equal(c.podeRevisar(), false);
  assert.throws(() => c.revisar(0));
  assert.equal(c.indiceRevisao(), null);
});

test('pausado: arrastar a linha mostra o snapshot do histórico daquele instante', () => {
  const c = controle();
  rodarEPausar(c, 3);
  assert.equal(c.podeRevisar(), true);
  const h = c.historico();
  assert.ok(h.length >= 30, `histórico com ${h.length} snapshots`);
  const vivo = c.estado();
  const snap = c.revisar(10);
  assert.equal(snap, h[10]);
  assert.equal(c.estado(), h[10]);
  assert.ok(Math.abs(c.estado().t - 1) < 1e-6, `t = ${c.estado().t}`);
  assert.equal(c.indiceRevisao(), 10);
  assert.ok(c.estado().t < vivo.t);
  // Arrastar de novo troca o instante.
  c.revisar(0);
  assert.equal(c.estado().t, 0);
  c.revisar(25);
  assert.ok(Math.abs(c.estado().t - 2.5) < 1e-6);
});

test('índice fora da faixa ou inválido é limitado ao histórico', () => {
  const c = controle();
  rodarEPausar(c, 1);
  const n = c.historico().length;
  c.revisar(-5);
  assert.equal(c.indiceRevisao(), 0);
  c.revisar(n + 100);
  assert.equal(c.indiceRevisao(), n - 1);
  c.revisar(Number.NaN);
  assert.equal(c.indiceRevisao(), 0);
  c.revisar(3.4);
  assert.equal(c.indiceRevisao(), 3);
});

test('revisar não mexe na simulação: Play retoma ao vivo de onde parou', () => {
  const c = controle();
  rodarEPausar(c, 2);
  const tParou = c.sim().estado().t;
  const jogadoresParou = JSON.stringify(c.sim().estado());
  c.revisar(5);
  assert.equal(JSON.stringify(c.sim().estado()), jogadoresParou, 'simulação intacta pelo replay');
  assert.equal(c.quadro(0.05), 0, 'parado: o quadro não anda');
  c.play();
  assert.equal(c.indiceRevisao(), null, 'Play sai do replay');
  assert.equal(c.estado().t, tParou, 'retoma exatamente do instante em que parou');
  c.quadro(0.05);
  assert.ok(c.estado().t > tParou, 'e continua ao vivo');
});

test('retomar depois do replay dá a mesma partida que não ter revisado (determinismo)', () => {
  const a = controle();
  const b = controle();
  rodarEPausar(a, 2);
  rodarEPausar(b, 2);
  b.revisar(7);
  b.revisar(15);
  a.play();
  b.play();
  for (let i = 0; i < 120; i++) {
    a.quadro(1 / 60);
    b.quadro(1 / 60);
  }
  assert.deepEqual(a.estado(), b.estado());
});

test('o histórico cresce ao retomar e a linha alcança o instante novo', () => {
  const c = controle();
  rodarEPausar(c, 1);
  const antes = c.historico().length;
  c.play();
  for (let i = 0; i < 60; i++) c.quadro(1 / 60);
  c.pausa();
  assert.ok(c.historico().length > antes);
  c.revisar(c.historico().length - 1);
  assert.ok(c.estado().t > 1.5);
});

test('terminada: dá para revisar e o último snapshot é o fim de jogo; Play recomeça outra partida', () => {
  const c = controle(5);
  c.play();
  for (let i = 0; i < 600 && c.rodando(); i++) c.quadro(0.1);
  assert.equal(c.rodando(), false);
  assert.equal(c.sim().terminou(), true);
  assert.equal(c.podeRevisar(), true);
  const n = c.historico().length;
  c.revisar(n - 1);
  assert.equal(c.estado().fase, 'fim');
  c.revisar(20);
  assert.notEqual(c.estado().fase, 'fim');
  assert.ok(Math.abs(c.estado().t - 2) < 1e-6);
  const antiga = c.sim();
  c.play();
  assert.notEqual(c.sim(), antiga);
  assert.equal(c.indiceRevisao(), null);
  assert.equal(c.estado().t, 0);
});

test('reiniciar e parar saem do replay', () => {
  const c = controle();
  rodarEPausar(c, 1);
  c.revisar(4);
  c.reiniciar();
  assert.equal(c.indiceRevisao(), null);
  assert.equal(c.estado().t, 0);
  rodarEPausar(c, 1);
  c.revisar(4);
  c.parar();
  assert.equal(c.indiceRevisao(), null);
  assert.equal(c.estado(), null);
  assert.equal(c.podeRevisar(), false);
});

test('Pausa durante o replay não destrói nada e rotulo do replay mostra o instante', () => {
  const c = controle();
  rodarEPausar(c, 2);
  c.revisar(12);
  c.pausa();
  assert.equal(c.indiceRevisao(), 12);
  assert.equal(rotuloReplay(null, 125), 'Ao vivo 02:05');
  assert.equal(rotuloReplay(12, 125), 'Replay 00:12 de 02:05');
  assert.equal(rotuloReplay(0, 0), 'Replay 00:00 de 00:00');
});

test('página: linha do tempo oculta por padrão, com rótulo e entrada de faixa', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.match(html, /<section id="replay"[^>]*\bhidden\b/);
  assert.match(html, /<label for="replay-linha"/);
  assert.match(html, /<input type="range" id="replay-linha"/);
  assert.match(html, /id="replay-tempo"[^>]*role="status"/);
});
