import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarJogador, passoJogador, passoJogadores, velocidade, DT, DIST_MIN,
} from '../../src/sim/jogador.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';

const EPS = 1e-9;

test('alvo muito perto (0,05 m e 5 m): chega e para sem oscilar', () => {
  for (const d of [0.05, 0.3, 5]) {
    const j = criarJogador({ x: 10, y: 10, velMax: 9, aceleracao: 4 });
    let dAnt = d;
    let freando = false;
    for (let i = 0; i < 600; i++) {
      passoJogador(j, { x: 10 + d, y: 10 });
      const dist = Math.hypot(10 + d - j.x, j.y - 10);
      if (freando) assert.ok(dist <= dAnt + EPS, `oscilou d=${d}`);
      if (velocidade(j) > 0 && dist < dAnt && i > 0) freando = true;
      dAnt = dist;
    }
    assert.ok(Math.hypot(10 + d - j.x, j.y - 10) < 0.2 && velocidade(j) < 0.2);
  }
});

test('começando em movimento para longe do alvo: respeita aceleração e velMax e chega', () => {
  const j = criarJogador({ x: 50, y: 34, vx: -8, vy: 0, velMax: 8, aceleracao: 3 });
  let vx = j.vx;
  let vy = j.vy;
  for (let i = 0; i < 3000; i++) {
    passoJogador(j, { x: 70, y: 34 });
    assert.ok(Math.hypot(j.vx - vx, j.vy - vy) <= 3 * DT + EPS);
    assert.ok(velocidade(j) <= 8 + EPS);
    vx = j.vx;
    vy = j.vy;
  }
  assert.ok(Math.hypot(70 - j.x, 34 - j.y) < 0.2 && velocidade(j) < 0.2);
});

test('alvo que se move: velMax e aceleração respeitados em todo passo', () => {
  const j = criarJogador({ x: 0, y: 0, velMax: 8.5, aceleracao: 3.5 });
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < 1800; i++) {
    const t = i * DT;
    passoJogador(j, { x: 50 + 30 * Math.cos(t), y: 34 + 20 * Math.sin(1.7 * t) });
    assert.ok(Math.hypot(j.vx - vx, j.vy - vy) <= 3.5 * DT + EPS);
    assert.ok(velocidade(j) <= 8.5 + EPS);
    vx = j.vx;
    vy = j.vy;
  }
});

test('passoJogadores com desvio: sem NaN e velMax respeitado em aglomeração de 22 (seed fixa)', () => {
  const rnd = criarAleatorio(99);
  const js = [];
  const alvos = [];
  for (let i = 0; i < 22; i++) {
    js.push(criarJogador({ x: 52 + rnd.entre(-3, 3), y: 34 + rnd.entre(-3, 3), velMax: rnd.entre(6, 10), aceleracao: rnd.entre(2, 5) }));
    alvos.push({ x: rnd.entre(0, 105), y: rnd.entre(0, 68) });
  }
  for (let i = 0; i < 900; i++) {
    passoJogadores(js, alvos);
    for (const j of js) {
      assert.ok(Number.isFinite(j.x) && Number.isFinite(j.y) && Number.isFinite(j.vx) && Number.isFinite(j.vy));
      assert.ok(velocidade(j) <= j.velMax + 1e-6, `v ${velocidade(j)} > ${j.velMax}`);
    }
  }
});

test('três jogadores convergindo para o mesmo ponto: mínimo 0,8 m', () => {
  const js = [
    criarJogador({ x: 40, y: 34, velMax: 8.5, aceleracao: 3.5 }),
    criarJogador({ x: 60, y: 34, velMax: 8.5, aceleracao: 3.5 }),
    criarJogador({ x: 50, y: 50, velMax: 8.5, aceleracao: 3.5 }),
  ];
  const alvos = js.map(() => ({ x: 50, y: 34 }));
  for (let i = 0; i < 1200; i++) {
    passoJogadores(js, alvos);
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 3; q++) {
        assert.ok(Math.hypot(js[p].x - js[q].x, js[p].y - js[q].y) >= DIST_MIN - 1e-6);
      }
    }
  }
});

test('alvos nulos para todos: freiam sem colisão nem NaN', () => {
  const a = criarJogador({ x: 0, y: 0, vx: 5, velMax: 8, aceleracao: 3 });
  const b = criarJogador({ x: 2, y: 0, vx: -5, velMax: 8, aceleracao: 3 });
  for (let i = 0; i < 300; i++) passoJogadores([a, b], [null, null]);
  assert.equal(velocidade(a), 0);
  assert.equal(velocidade(b), 0);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= DIST_MIN);
});

test('desvio: quem esta mais longe que o alvo nao e desviado (para a 1,5 m de um jogador parado, de frente e de lado)', () => {
  for (const [sx, sy] of [[20, 34], [25, 20], [30, 45]]) {
    const parado = criarJogador({ x: 30, y: 34, velMax: 8.5, aceleracao: 3.5 });
    const j = criarJogador({ x: sx, y: sy, velMax: 8.5, aceleracao: 3.5 });
    const alvo = { x: 28.5, y: 34 };
    for (let i = 0; i < 600; i++) passoJogadores([parado, j], [{ x: 30, y: 34 }, alvo]);
    assert.ok(Math.hypot(j.x - alvo.x, j.y - alvo.y) < 0.05, `de ${sx},${sy}: parou em ${j.x},${j.y}`);
    assert.ok(Math.hypot(parado.x - 30, parado.y - 34) < 0.05, 'o parado nao foi empurrado');
  }
});

test('desvio: quem esta entre o jogador e o alvo continua sendo desviado (passa sem encostar abaixo de 0,8 m)', () => {
  const parado = criarJogador({ x: 30, y: 34, velMax: 8.5, aceleracao: 3.5 });
  const j = criarJogador({ x: 20, y: 34.1, velMax: 8.5, aceleracao: 3.5 });
  const alvo = { x: 40, y: 34 };
  let dMin = Infinity;
  for (let i = 0; i < 600; i++) {
    passoJogadores([parado, j], [{ x: 30, y: 34 }, alvo]);
    dMin = Math.min(dMin, Math.hypot(j.x - parado.x, j.y - parado.y));
  }
  assert.ok(Math.hypot(j.x - alvo.x, j.y - alvo.y) < 0.2, `parou em ${j.x},${j.y}`);
  assert.ok(dMin >= DIST_MIN - 1e-3);
});
