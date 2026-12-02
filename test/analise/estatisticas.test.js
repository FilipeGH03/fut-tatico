import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estatisticas } from '../../src/analise/estatisticas.js';

const ev = (tipo, time, resultado = null, de = null) => ({
  t: 0, tipo, time, de, para: null, x: null, y: null, xDest: null, yDest: null, resultado,
});
const snap = (posse, pos) => ({
  posse,
  jogadores: pos.map(([id, x, y]) => ({ id, time: id.split('-')[0], x, y })),
});

// Conferido a mao: 5 snapshots, casa com posse em 3, visitante em 1, 1 disputado (null).
// casa-8: (0,0)->(3,4)->(3,10) = 5 + 6 = 11 m; casa-1 parado = 0; visitante-9: (100,0)->(100,2) = 2 m.
const historico = [
  snap('casa', [['casa-8', 0, 0], ['casa-1', 5, 5], ['visitante-9', 100, 0]]),
  snap('casa', [['casa-8', 3, 4], ['casa-1', 5, 5], ['visitante-9', 100, 0]]),
  snap(null, [['casa-8', 3, 10], ['casa-1', 5, 5], ['visitante-9', 100, 1]]),
  snap('visitante', [['casa-8', 3, 10], ['casa-1', 5, 5], ['visitante-9', 100, 2]]),
  snap('casa', [['casa-8', 3, 10], ['casa-1', 5, 5], ['visitante-9', 100, 2]]),
];
const eventos = [
  ev('passe', 'casa', 'certo'), ev('passe', 'casa', 'certo'), ev('passe', 'casa', 'certo'),
  ev('passe', 'casa', 'errado'), ev('passe', 'casa', 'interceptado'), ev('passe', 'casa', 'impedimento'),
  ev('passe', 'casa', null),
  ev('passe', 'visitante', 'certo'), ev('passe', 'visitante', 'errado'),
  ev('chute', 'casa', 'gol'), ev('chute', 'casa', 'defesa'), ev('chute', 'casa', null), ev('chute', 'visitante', 'fora'),
  ev('gol', 'casa'),
  ev('recuperacao', 'visitante'), ev('recuperacao', 'visitante'), ev('recuperacao', 'casa'),
  ev('desarme', 'casa', null, 'casa-8'), ev('lateral', 'casa'),
];

test('posse pelo tempo no historico, ignorando posse null', () => {
  const r = estatisticas(eventos, historico);
  assert.equal(r.casa.posse, 0.75);
  assert.equal(r.visitante.posse, 0.25);
});

test('passes certos e errados (errado, interceptado e impedimento; rolando nao conta)', () => {
  const r = estatisticas(eventos, historico);
  assert.equal(r.casa.passesCertos, 3);
  assert.equal(r.casa.passesErrados, 3);
  assert.equal(r.visitante.passesCertos, 1);
  assert.equal(r.visitante.passesErrados, 1);
});

test('finalizacoes, gols e recuperacoes por time', () => {
  const r = estatisticas(eventos, historico);
  assert.equal(r.casa.finalizacoes, 3);
  assert.equal(r.visitante.finalizacoes, 1);
  assert.equal(r.casa.gols, 1);
  assert.equal(r.visitante.gols, 0);
  assert.equal(r.casa.recuperacoes, 1);
  assert.equal(r.visitante.recuperacoes, 2);
});

test('distancia percorrida por jogador, separada por time', () => {
  const r = estatisticas(eventos, historico);
  assert.equal(r.casa.distancia['casa-8'], 11);
  assert.equal(r.casa.distancia['casa-1'], 0);
  assert.equal(r.visitante.distancia['visitante-9'], 2);
  assert.equal(r.casa.distancia['visitante-9'], undefined);
});

test('entradas vazias', () => {
  const vazio = { posse: 0, passesCertos: 0, passesErrados: 0, finalizacoes: 0, gols: 0, recuperacoes: 0, distancia: {} };
  assert.deepEqual(estatisticas([], []), { casa: vazio, visitante: vazio });
  assert.deepEqual(estatisticas(undefined, undefined), { casa: vazio, visitante: vazio });
});
