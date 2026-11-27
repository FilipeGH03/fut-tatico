import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { CAMPO, BOLA } from '../../src/nucleo/campo.js';

function sequencia(seed, n) {
  const r = criarAleatorio(seed);
  return Array.from({ length: n }, () => r.proximo());
}

test('mesma seed gera a mesma sequência de 1000 números', () => {
  assert.deepEqual(sequencia(42, 1000), sequencia(42, 1000));
});

test('proximo fica em [0, 1)', () => {
  for (const x of sequencia(7, 5000)) assert.ok(x >= 0 && x < 1);
});

test('seeds diferentes divergem', () => {
  assert.notDeepEqual(sequencia(42, 1000), sequencia(43, 1000));
});

test('entre(a, b) fica no intervalo', () => {
  const r = criarAleatorio(1);
  for (let i = 0; i < 10000; i++) {
    const x = r.entre(-3, 5);
    assert.ok(x >= -3 && x < 5);
  }
});

test('normal() tem média ~0 e desvio ~1 em 10 mil amostras', () => {
  const r = criarAleatorio(2024);
  const n = 10000;
  const xs = Array.from({ length: n }, () => r.normal());
  const media = xs.reduce((s, x) => s + x, 0) / n;
  const dp = Math.sqrt(xs.reduce((s, x) => s + (x - media) ** 2, 0) / n);
  assert.ok(Math.abs(media) < 0.05, `média ${media}`);
  assert.ok(Math.abs(dp - 1) < 0.05, `desvio ${dp}`);
});

test('campo.js exporta as constantes do campo e da bola', () => {
  assert.equal(CAMPO.comprimento, 105);
  assert.equal(CAMPO.largura, 68);
  assert.equal(BOLA.gravidade, 9.81);
});
