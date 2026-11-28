import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempoChegada, tempoBola } from '../../src/nucleo/cinematica.js';
import { BOLA } from '../../src/nucleo/campo.js';

const parado = { x: 0, y: 0, vx: 0, vy: 0, velMax: 8, aceleracao: 4 };

test('parado a 10 m, velMax 8, aceleração 4: 0,7 + 2 + 0,25 s', () => {
  // acelera 2 s (8 m), os 2 m restantes a 8 m/s levam 0,25 s
  const t = tempoChegada(parado, { x: 10, y: 0 });
  assert.ok(Math.abs(t - 2.95) <= 0.05, `t=${t}`);
});

test('distância curta: ainda acelerando', () => {
  // 2 m: t = sqrt(2*2/4) = 1 s
  const t = tempoChegada(parado, { x: 0, y: 2 }, 0);
  assert.ok(Math.abs(t - 1) < 1e-9);
});

test('correndo na direção do ponto chega antes do parado', () => {
  const correndo = { ...parado, vx: 5 };
  assert.ok(tempoChegada(correndo, { x: 10, y: 0 }) < tempoChegada(parado, { x: 10, y: 0 }));
});

test('correndo para longe chega depois do parado', () => {
  const fugindo = { ...parado, vx: -5 };
  assert.ok(tempoChegada(fugindo, { x: 10, y: 0 }) > tempoChegada(parado, { x: 10, y: 0 }));
});

test('já no ponto: tempo zero; passando pelo ponto na reação', () => {
  assert.equal(tempoChegada(parado, { x: 0, y: 0 }), 0);
  const t = tempoChegada({ ...parado, vx: 5 }, { x: 2, y: 0 });
  assert.ok(Math.abs(t - 0.4) < 1e-9);
});

test('reação maior atrasa a chegada', () => {
  const p = { x: 10, y: 0 };
  assert.ok(tempoChegada(parado, p, 1) > tempoChegada(parado, p, 0.7));
});

const K = (0.5 * BOLA.densidadeAr * BOLA.arrasto * BOLA.area) / BOLA.massa;

test('tempoBola cresce com a distância', () => {
  const o = { x: 0, y: 0 };
  const t5 = tempoBola(o, { x: 5, y: 0 }, 10);
  const t20 = tempoBola(o, { x: 20, y: 0 }, 10);
  assert.ok(t5 > 0 && t20 > t5);
});

test('tempoBola: passe rasteiro confere com a fórmula fechada da D10', () => {
  // v0=10, d=20: v² = ((c+K·v0²)e^(−2Kd) − c)/K; t = [atan(v0 q) − atan(v q)]/√(cK)
  const c = BOLA.rolagem;
  const v0 = 10;
  const d = 20;
  const v = Math.sqrt(((c + K * v0 * v0) * Math.exp(-2 * K * d) - c) / K);
  const q = Math.sqrt(K / c);
  const esperado = (Math.atan(v0 * q) - Math.atan(v * q)) / Math.sqrt(c * K);
  const t = tempoBola({ x: 0, y: 0 }, { x: d, y: 0 }, v0);
  assert.ok(Math.abs(t - esperado) < 1e-9, `t=${t} esperado=${esperado}`);
  // o arrasto atrasa a bola em relação à rolagem pura (t = 10 − √60)
  assert.ok(t > 10 - Math.sqrt(60));
});

test('tempoBola: chute rasteiro de 30 m/s para em menos de 100 m, não 450 m', () => {
  const parada = Math.log(1 + (K * 900) / BOLA.rolagem) / (2 * K);
  assert.ok(parada < 100 && parada > 30, `parada=${parada}`);
  const o = { x: 0, y: 0 };
  assert.ok(Number.isFinite(tempoBola(o, { x: parada - 0.01, y: 0 }, 30)));
  assert.equal(tempoBola(o, { x: parada + 0.01, y: 0 }, 30), Infinity);
  assert.equal(tempoBola(o, { x: 450, y: 0 }, 30), Infinity);
});

test('tempoBola é Infinity além da distância de parada', () => {
  const parada = Math.log(1 + (K * 100) / BOLA.rolagem) / (2 * K);
  const o = { x: 0, y: 0 };
  assert.ok(Number.isFinite(tempoBola(o, { x: parada - 0.01, y: 0 }, 10)));
  assert.equal(tempoBola(o, { x: parada + 0.01, y: 0 }, 10), Infinity);
  assert.equal(tempoBola(o, { x: 1, y: 0 }, 0), Infinity);
});

test('velocidade lateral: não "passa" pelo ponto fora da trajetória', () => {
  const lateral = { ...parado, vx: 5, vy: 5 };
  const ponto = { x: 2, y: 0 };
  const t = tempoChegada(lateral, ponto);
  assert.ok(t >= 0.7, `t=${t}`);
  // desvio lateral pequeno (dentro do corpo): ainda conta como passar pelo ponto
  const quase = tempoChegada({ ...parado, vx: 7, vy: 0.5 }, ponto);
  assert.ok(Math.abs(quase - 2 / 7) < 0.01, `quase=${quase}`);
});
