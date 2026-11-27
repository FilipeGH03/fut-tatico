import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redePasses } from '../../src/analise/rede-passes.js';

const passe = (de, para, resultado, time = 'casa') => ({
  t: 0, tipo: 'passe', time, de, para, x: 0, y: 0, xDest: 0, yDest: 0, resultado,
});
const snap = (t, pos) => ({
  t,
  jogadores: pos.map(([id, x, y]) => ({ id, time: id.split('-')[0], x, y })),
});

const historico = [
  snap(0, [['casa-1', 10, 30], ['casa-2', 20, 10], ['visitante-1', 90, 30]]),
  snap(1, [['casa-1', 12, 34], ['casa-2', 30, 20], ['visitante-1', 80, 30]]),
];

test('so passes certos contam; arestas A->B e B->A separadas', () => {
  const eventos = [
    passe('casa-1', 'casa-2', 'certo'),
    passe('casa-1', 'casa-2', 'certo'),
    passe('casa-2', 'casa-1', 'certo'),
    passe('casa-1', 'casa-2', 'errado'),
    passe('casa-1', 'casa-2', 'interceptado'),
    passe('casa-1', 'casa-2', 'impedimento'),
    passe('casa-1', 'casa-2', null),
    passe('visitante-1', 'visitante-2', 'certo', 'visitante'),
    { t: 0, tipo: 'chute', time: 'casa', de: 'casa-1', para: null, resultado: 'gol' },
  ];
  const r = redePasses(eventos, historico, 'casa');
  const ab = r.arestas.find((a) => a.de === 'casa-1' && a.para === 'casa-2');
  const ba = r.arestas.find((a) => a.de === 'casa-2' && a.para === 'casa-1');
  assert.equal(ab.n, 2);
  assert.equal(ba.n, 1);
  assert.equal(r.arestas.length, 2);
  assert.equal(r.nos.find((n) => n.id === 'casa-1').passes, 2);
  assert.equal(r.nos.find((n) => n.id === 'casa-2').passes, 1);
});

test('posicao media dos nos bate com o historico e ignora o outro time', () => {
  const r = redePasses([], historico, 'casa');
  assert.deepEqual(r.nos.map((n) => n.id), ['casa-1', 'casa-2']);
  assert.deepEqual(r.nos[0], { id: 'casa-1', x: 11, y: 32, passes: 0 });
  assert.deepEqual(r.nos[1], { id: 'casa-2', x: 25, y: 15, passes: 0 });
  assert.equal(redePasses([], historico, 'visitante').nos[0].x, 85);
});

test('entradas vazias', () => {
  assert.deepEqual(redePasses([], [], 'casa'), { nos: [], arestas: [] });
});
