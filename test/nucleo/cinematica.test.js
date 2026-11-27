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

test('tempoBola cresce com a distância', () => {
  const o = { x: 0, y: 0 };
  const t5 = tempoBola(o, { x: 5, y: 0 }, 10);
  const t20 = tempoBola(o, { x: 20, y: 0 }, 10);
  assert.ok(t5 > 0 && t20 > t5);
});

test('tempoBola: sem atrito seria d/v; confere à mão', () => {
  // v=10, a=1, d=20: t = 10 - sqrt(100-40)
  const t = tempoBola({ x: 0, y: 0 }, { x: 20, y: 0 }, 10);
  assert.ok(Math.abs(t - (10 - Math.sqrt(60))) < 1e-9);
});

test('tempoBola é Infinity além da distância de parada', () => {
  const parada = (10 * 10) / (2 * BOLA.rolagem);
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
  // continua contínuo: pequena mudança de ângulo não muda o resultado de forma brusca
  const t2 = tempoChegada({ ...parado, vx: 7, vy: 0.5 }, ponto);
  const t3 = tempoChegada({ ...parado, vx: 7, vy: 1.5 }, ponto);
  assert.ok(Math.abs(t2 - t3) < 1, `t2=${t2} t3=${t3}`);
});
