import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempoChegada, tempoBola } from '../../src/nucleo/cinematica.js';
import { BOLA } from '../../src/nucleo/campo.js';

const parado = { x: 0, y: 0, vx: 0, vy: 0, velMax: 8, aceleracao: 4 };

test('parado a 10 m chega em 2,95 s (+-0,05)', () => {
  assert.ok(Math.abs(tempoChegada(parado, { x: 10, y: 0 }) - 2.95) < 0.05);
});

test('correndo na direcao do ponto chega antes do parado; para longe, depois', () => {
  const p = { x: 10, y: 0 };
  const base = tempoChegada(parado, p);
  assert.ok(tempoChegada({ ...parado, vx: 5 }, p) < base);
  assert.ok(tempoChegada({ ...parado, vx: -5 }, p) > base);
});

test('tempoChegada cresce com a distancia e e finito e nao negativo', () => {
  let ant = -1;
  for (const d of [0, 1, 3, 8, 20, 50]) {
    const t = tempoChegada(parado, { x: d, y: 0 });
    assert.ok(Number.isFinite(t) && t >= 0 && t >= ant);
    ant = t;
  }
});

test('velocidade acima de velMax na direcao do ponto nao chega antes do limite fisico', () => {
  const t = tempoChegada({ ...parado, vx: 20 }, { x: 100, y: 0 });
  assert.ok(t >= 0.7 + (100 - 20 * 0.7) / 8 - 1e-9);
});

test('reacao 0 e simetria por rotacao', () => {
  const a = tempoChegada(parado, { x: 10, y: 0 }, 0);
  const b = tempoChegada(parado, { x: 0, y: 10 }, 0);
  assert.ok(Math.abs(a - 2.25) < 0.01);
  assert.ok(Math.abs(a - b) < 1e-9);
});

test('tempoBola cresce com a distancia e e Infinity alem da distancia de parada', () => {
  const o = { x: 0, y: 0 };
  const v = 10;
  const K = (0.5 * BOLA.densidadeAr * BOLA.arrasto * BOLA.area) / BOLA.massa;
  const dMax = Math.log(1 + (K * v * v) / BOLA.rolagem) / (2 * K);
  let ant = 0;
  for (const d of [1, 5, 10, 20, dMax - 0.5]) {
    const t = tempoBola(o, { x: d, y: 0 }, v);
    assert.ok(t > ant && Number.isFinite(t));
    ant = t;
  }
  // na parada: t = atan(v0·√(K/c)) / √(cK)
  const tParada = Math.atan(v * Math.sqrt(K / BOLA.rolagem)) / Math.sqrt(BOLA.rolagem * K);
  assert.ok(Math.abs(tempoBola(o, { x: dMax - 1e-9, y: 0 }, v) - tParada) < 1e-3);
  assert.equal(tempoBola(o, { x: dMax + 0.01, y: 0 }, v), Infinity);
});

test('tempoBola: distancia zero, velocidade zero/negativa/NaN', () => {
  const o = { x: 3, y: 3 };
  assert.equal(tempoBola(o, o, 0), 0);
  assert.equal(tempoBola(o, { x: 4, y: 3 }, 0), Infinity);
  assert.equal(tempoBola(o, { x: 4, y: 3 }, -5), Infinity);
  assert.equal(tempoBola(o, { x: 4, y: 3 }, NaN), Infinity);
});

test('tempoBola confere com integracao numerica de a = -c - K v^2', () => {
  const K = (0.5 * BOLA.densidadeAr * BOLA.arrasto * BOLA.area) / BOLA.massa;
  for (const [v0, d] of [[10, 15], [20, 40], [30, 60]]) {
    let v = v0, x = 0, t = 0;
    const dt = 1e-5;
    while (x < d && v > 0) {
      v -= (BOLA.rolagem + K * v * v) * dt;
      x += v * dt;
      t += dt;
    }
    assert.ok(x >= d, `integracao nao chegou v0=${v0}`);
    const r = tempoBola({ x: 0, y: 0 }, { x: d, y: 0 }, v0);
    assert.ok(Math.abs(r - t) < 0.01, `v0=${v0} d=${d} fechada=${r} num=${t}`);
  }
});
