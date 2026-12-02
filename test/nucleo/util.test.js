import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limitar, limitar01 } from '../../src/nucleo/util.js';

test('limitar prende o valor ao intervalo e deixa passar o que esta dentro', () => {
  assert.equal(limitar(5, 0, 10), 5);
  assert.equal(limitar(-1, 0, 10), 0);
  assert.equal(limitar(11, 0, 10), 10);
  assert.equal(limitar(0, 0, 10), 0);
  assert.equal(limitar(10, 0, 10), 10);
  assert.equal(limitar(-5, -3, 108), -3);
});

test('limitar01 e limitar entre 0 e 1', () => {
  assert.equal(limitar01(-0.2), 0);
  assert.equal(limitar01(1.7), 1);
  assert.equal(limitar01(0.37), 0.37);
});
