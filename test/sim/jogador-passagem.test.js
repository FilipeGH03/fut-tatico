import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarJogador, passoJogador, passoJogadores, velocidade, DT, DIST_MIN,
} from '../../src/sim/jogador.js';
import { tempoChegada } from '../../src/nucleo/cinematica.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';

const EPS = 1e-9;

/** Corre em modo passagem até cruzar o alvo; devolve { t, v, vmax } ou null se não cruzou. */
function ate(j, alvo, maxPassos = 3600) {
  const x0 = j.x;
  const y0 = j.y;
  const total = Math.hypot(alvo.x - x0, alvo.y - y0);
  let vmax = 0;
  for (let i = 0; i < maxPassos; i++) {
    passoJogador(j, alvo, { passagem: true });
    vmax = Math.max(vmax, velocidade(j));
    const proj = ((j.x - x0) * (alvo.x - x0) + (j.y - y0) * (alvo.y - y0)) / total;
    if (proj >= total) return { t: (i + 1) * DT, v: velocidade(j), vmax };
  }
  return null;
}

test('passagem: do repouso cruza o alvo no tempo de tempoChegada sem reação (seed fixa)', () => {
  const rnd = criarAleatorio(31);
  for (let k = 0; k < 40; k++) {
    const j = criarJogador({ x: rnd.entre(0, 50), y: rnd.entre(0, 68), velMax: rnd.entre(6, 10), aceleracao: rnd.entre(2, 5) });
    const alvo = { x: rnd.entre(55, 105), y: rnd.entre(0, 68) };
    const esperado = tempoChegada(j, alvo, 0);
    const r = ate(j, alvo);
    assert.ok(r, `caso ${k} não chegou`);
    assert.ok(Math.abs(r.t - esperado) < 0.05, `caso ${k}: simulado ${r.t} vs tempoChegada ${esperado}`);
  }
});

test('passagem: não freia, cruza o alvo em velocidade e respeita velMax e aceleração', () => {
  const j = criarJogador({ x: 0, y: 0, velMax: 8, aceleracao: 4 });
  let vx = 0;
  let vy = 0;
  let vCruzou = null;
  for (let i = 0; i < 600 && vCruzou === null; i++) {
    passoJogador(j, { x: 40, y: 0 }, { passagem: true });
    assert.ok(Math.hypot(j.vx - vx, j.vy - vy) <= 4 * DT + EPS);
    assert.ok(velocidade(j) <= 8 + EPS);
    vx = j.vx;
    vy = j.vy;
    if (j.x >= 40) vCruzou = velocidade(j);
  }
  // Chegou ao alvo com a velocidade máxima, em vez de parar nele.
  assert.ok(vCruzou !== null && vCruzou > 7.9, `v ao cruzar ${vCruzou}`);
});

test('passagem: alvo curto cruza muito mais rápido que a chegada com freio', () => {
  const alvo = { x: 6, y: 0 };
  const p = criarJogador({ x: 0, y: 0, velMax: 9, aceleracao: 4 });
  const c = criarJogador({ x: 0, y: 0, velMax: 9, aceleracao: 4 });
  const rp = ate(p, alvo);
  let vc = 0;
  for (let i = 0; i < 200; i++) {
    passoJogador(c, alvo);
    vc = Math.max(vc, velocidade(c));
  }
  // v = sqrt(2·a·d) = sqrt(48) ≈ 6,9 ao chegar acelerando sem frear.
  assert.ok(rp && rp.v > 6.5, `passagem ${rp && rp.v}`);
  assert.ok(vc < rp.v - 1, `chegada ${vc} deveria ser bem menor que passagem ${rp.v}`);
});

test('passagem: opcoes.velMax limita, e sem alvo o jogador freia', () => {
  const j = criarJogador({ x: 0, y: 0, velMax: 8, aceleracao: 4 });
  for (let i = 0; i < 600; i++) {
    passoJogador(j, { x: 100, y: 0 }, { passagem: true, velMax: 4 });
    assert.ok(velocidade(j) <= 4 + EPS);
  }
  for (let i = 0; i < 600; i++) passoJogador(j, null, { passagem: true });
  assert.equal(velocidade(j), 0);
});

test('passagem: exatamente sobre o alvo segue em frente e nunca gera NaN', () => {
  const j = criarJogador({ x: 5, y: 5, vx: 6, vy: 0, velMax: 8, aceleracao: 4 });
  passoJogador(j, { x: 5, y: 5 }, { passagem: true });
  assert.ok(Number.isFinite(j.x) && Number.isFinite(j.vx));
  assert.ok(j.vx > 5.9 && j.x > 5);
  const parado = criarJogador({ x: 5, y: 5, velMax: 8, aceleracao: 4 });
  passoJogador(parado, { x: 5, y: 5 }, { passagem: true });
  assert.deepEqual([parado.x, parado.y, parado.vx, parado.vy], [5, 5, 0, 0]);
});

test('passagem: bola em movimento, perseguição respeita velMax e aceleração em todo passo', () => {
  const j = criarJogador({ x: 0, y: 0, velMax: 8.5, aceleracao: 3.5 });
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < 1800; i++) {
    const t = i * DT;
    passoJogador(j, { x: 50 + 30 * Math.cos(t), y: 34 + 20 * Math.sin(1.7 * t) }, { passagem: true });
    assert.ok(Math.hypot(j.vx - vx, j.vy - vy) <= 3.5 * DT + EPS);
    assert.ok(velocidade(j) <= 8.5 + EPS);
    vx = j.vx;
    vy = j.vy;
  }
});

test('passagem em rota de colisão frontal: nunca a menos de 0,8 m', () => {
  const a = criarJogador({ x: 40, y: 34, velMax: 8.5, aceleracao: 3.5 });
  const b = criarJogador({ x: 60, y: 34, velMax: 8.5, aceleracao: 3.5 });
  let minimo = Infinity;
  for (let i = 0; i < 1200; i++) {
    passoJogadores([a, b], [{ x: 60, y: 34 }, { x: 40, y: 34 }], DT, [true, true]);
    minimo = Math.min(minimo, Math.hypot(a.x - b.x, a.y - b.y));
  }
  assert.ok(minimo >= DIST_MIN - 1e-3, `mínimo ${minimo}`);
});

test('passoJogadores mistura passagem e chegada por jogador; omitido mantém a chegada', () => {
  const a = criarJogador({ x: 10, y: 10, velMax: 8, aceleracao: 4 });
  const b = criarJogador({ x: 10, y: 30, velMax: 8, aceleracao: 4 });
  const c = criarJogador({ x: 10, y: 50, velMax: 8, aceleracao: 4 });
  const alvos = [{ x: 40, y: 10 }, { x: 40, y: 30 }, { x: 40, y: 50 }];
  let vA = 0;
  let cruzouA = false;
  for (let i = 0; i < 1200; i++) {
    passoJogadores([a, b, c], alvos, DT, [true, false]);
    if (a.x >= 40) cruzouA = true;
    if (!cruzouA) vA = velocidade(a);
  }
  assert.ok(cruzouA);
  assert.ok(vA > 7.9, `a cruzou com ${vA}`);
  assert.ok(Math.hypot(b.x - 40, b.y - 30) < 0.2 && velocidade(b) < 0.2);
  assert.ok(Math.hypot(c.x - 40, c.y - 50) < 0.2 && velocidade(c) < 0.2);
});

test('passagem: determinístico bit a bit', () => {
  const rodar = () => {
    const a = criarJogador({ x: 40, y: 34, velMax: 8.5, aceleracao: 3.5 });
    const b = criarJogador({ x: 60, y: 34.3, velMax: 8.5, aceleracao: 3.5 });
    for (let i = 0; i < 600; i++) passoJogadores([a, b], [{ x: 60, y: 34 }, { x: 40, y: 34 }], DT, [true, true]);
    return JSON.stringify([a, b]);
  };
  assert.equal(rodar(), rodar());
});
