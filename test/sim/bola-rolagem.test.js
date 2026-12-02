import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarBola, lancar, passoBola, energia, noChao, DT } from '../../src/sim/bola.js';
import { tempoBola, distanciaParadaBola } from '../../src/nucleo/cinematica.js';

test('rolagem: velocidade nunca cresce e a energia nunca cresce a cada passo (D10)', () => {
  for (const v of [0.5, 3, 10, 22, 30]) {
    const b = criarBola({ x: 0, y: 0 });
    lancar(b, v, 0, 0.7);
    let e = energia(b);
    let vel = Math.hypot(b.vx, b.vy);
    for (let i = 0; i < 60 * 60 && !(b.vx === 0 && b.vy === 0); i++) {
      passoBola(b);
      const e2 = energia(b);
      const v2 = Math.hypot(b.vx, b.vy);
      assert.ok(e2 <= e + 1e-12, `energia cresceu em v=${v}`);
      assert.ok(v2 <= vel + 1e-12, `velocidade cresceu em v=${v}`);
      e = e2;
      vel = v2;
    }
    assert.equal(b.vx, 0);
    assert.equal(b.vy, 0);
  }
});

test('rolagem: tempo até a bola passar por um ponto confere com tempoBola (±10%)', () => {
  for (const v of [10, 14, 22]) {
    const d = distanciaParadaBola(v) * 0.5;
    const b = criarBola();
    lancar(b, v, 0, 0);
    let t = 0;
    while (b.x < d && t < 60) {
      passoBola(b);
      t += DT;
    }
    const prev = tempoBola({ x: 0, y: 0 }, { x: d, y: 0 }, v);
    assert.ok(Math.abs(t - prev) / prev < 0.1, `v=${v}: sim ${t} vs ${prev}`);
  }
});

test('rolagem: bola parada no chão continua noChao e sem deslocamento', () => {
  const b = criarBola({ x: 5, y: 5 });
  for (let i = 0; i < 100; i++) passoBola(b);
  assert.ok(noChao(b));
  assert.equal(b.x, 5);
  assert.equal(b.y, 5);
});
