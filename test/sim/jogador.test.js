import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  criarJogador, passoJogador, passoJogadores, resolverColisoes, velocidade, DT, DIST_MIN,
} from '../../src/sim/jogador.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';

const EPS = 1e-9;

/** Roda `maxPassos` passos em direção ao alvo; devolve o histórico de { t, dist, v, a }. */
function correr(j, alvo, maxPassos = 3600) {
  const hist = [];
  let vxAnt = j.vx;
  let vyAnt = j.vy;
  for (let i = 0; i < maxPassos; i++) {
    passoJogador(j, alvo);
    const a = Math.hypot(j.vx - vxAnt, j.vy - vyAnt) / DT;
    vxAnt = j.vx;
    vyAnt = j.vy;
    hist.push({ t: (i + 1) * DT, dist: Math.hypot(alvo.x - j.x, alvo.y - j.y), v: velocidade(j), a });
  }
  return hist;
}

test('do repouso nunca passa velMax nem a aceleração do atributo (seed fixa)', () => {
  const rnd = criarAleatorio(7);
  for (let k = 0; k < 40; k++) {
    const velMax = rnd.entre(6, 10);
    const aceleracao = rnd.entre(2, 5);
    const j = criarJogador({ x: rnd.entre(0, 105), y: rnd.entre(0, 68), velMax, aceleracao });
    const alvo = { x: rnd.entre(0, 105), y: rnd.entre(0, 68) };
    for (const h of correr(j, alvo, 1800)) {
      assert.ok(h.v <= velMax + EPS, `v ${h.v} > velMax ${velMax}`);
      assert.ok(h.a <= aceleracao + 1e-6, `a ${h.a} > ${aceleracao}`);
    }
  }
});

test('chega ao alvo e para (< 0,2 m e < 0,2 m/s) sem oscilar', () => {
  const rnd = criarAleatorio(11);
  for (let k = 0; k < 40; k++) {
    const j = criarJogador({ x: rnd.entre(0, 105), y: rnd.entre(0, 68), velMax: rnd.entre(6, 10), aceleracao: rnd.entre(2, 5) });
    const alvo = { x: rnd.entre(0, 105), y: rnd.entre(0, 68) };
    const hist = correr(j, alvo, 3600);
    const fim = hist[hist.length - 1];
    assert.ok(fim.dist < 0.2 && fim.v < 0.2, `fim dist ${fim.dist} v ${fim.v}`);
    // Sem oscilar: depois de chegar, a distância nunca volta a passar de 0,2 m e,
    // depois que começa a frear, nunca se afasta do alvo.
    const iChegou = hist.findIndex((h) => h.dist < 0.2 && h.v < 0.2);
    assert.ok(iChegou >= 0);
    for (const h of hist.slice(iChegou)) assert.ok(h.dist < 0.2);
    let freando = false;
    for (let i = 1; i < hist.length; i++) {
      if (hist[i].v < hist[i - 1].v) freando = true;
      if (freando) assert.ok(hist[i].dist <= hist[i - 1].dist + EPS, 'afastou-se do alvo depois de frear');
    }
  }
});

test('chega em tempo razoável (trapézio de velocidade)', () => {
  const j = criarJogador({ x: 0, y: 0, velMax: 8, aceleracao: 4 });
  const hist = correr(j, { x: 60, y: 0 }, 3600);
  const t = hist.find((h) => h.dist < 0.2 && h.v < 0.2).t;
  assert.ok(t < 60 / 8 + 8 / 4 / 0.5 + 1.5, `demorou ${t}`);
});

test('já no alvo e sem velocidade: fica parado', () => {
  const j = criarJogador({ x: 5, y: 5, velMax: 8, aceleracao: 3 });
  for (let i = 0; i < 60; i++) passoJogador(j, { x: 5, y: 5 });
  assert.deepEqual([j.x, j.y, j.vx, j.vy], [5, 5, 0, 0]);
});

test('sem alvo, freia até parar sem passar da aceleração', () => {
  const j = criarJogador({ x: 0, y: 0, vx: 8, vy: 0, velMax: 8, aceleracao: 4 });
  let n = 0;
  while (velocidade(j) > 0 && n++ < 600) {
    const v0 = velocidade(j);
    passoJogador(j, null);
    assert.ok(v0 - velocidade(j) <= 4 * DT + EPS);
  }
  assert.equal(velocidade(j), 0);
  assert.ok(n >= 2 / DT - 2 && n <= 2 / DT + 2);
});

test('opcoes.velMax limita (trote) e nunca vai acima do atributo', () => {
  const alvo = { x: 100, y: 0 };
  const j = criarJogador({ x: 0, y: 0, velMax: 8, aceleracao: 4 });
  let vmax = 0;
  for (let i = 0; i < 600; i++) {
    passoJogador(j, alvo, { velMax: 4 });
    vmax = Math.max(vmax, velocidade(j));
  }
  assert.ok(vmax <= 4 + EPS && vmax > 3.9);
  const k = criarJogador({ x: 0, y: 0, velMax: 8, aceleracao: 4 });
  for (let i = 0; i < 600; i++) {
    passoJogador(k, alvo, { velMax: 20 });
    assert.ok(velocidade(k) <= 8 + EPS);
  }
});

test('mudança de alvo no meio da corrida respeita a aceleração', () => {
  const j = criarJogador({ x: 0, y: 0, velMax: 9, aceleracao: 3.5 });
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < 300; i++) {
    const alvo = i < 150 ? { x: 80, y: 0 } : { x: 0, y: 60 };
    passoJogador(j, alvo);
    assert.ok(Math.hypot(j.vx - vx, j.vy - vy) <= 3.5 * DT + EPS);
    assert.ok(velocidade(j) <= 9 + EPS);
    vx = j.vx;
    vy = j.vy;
  }
});

test('dois jogadores em rota de colisão frontal nunca ficam a menos de 0,8 m', () => {
  const a = criarJogador({ x: 40, y: 34, velMax: 8.5, aceleracao: 3.5 });
  const b = criarJogador({ x: 60, y: 34, velMax: 8.5, aceleracao: 3.5 });
  let minimo = Infinity;
  for (let i = 0; i < 1200; i++) {
    passoJogadores([a, b], [{ x: 60, y: 34 }, { x: 40, y: 34 }]);
    minimo = Math.min(minimo, Math.hypot(a.x - b.x, a.y - b.y));
  }
  assert.ok(minimo >= DIST_MIN, `mínimo ${minimo}`);
});

test('rota de colisão sem desvio (só resolverColisoes) também respeita 0,8 m', () => {
  const a = criarJogador({ x: 40, y: 34, velMax: 8.5, aceleracao: 3.5 });
  const b = criarJogador({ x: 60, y: 34, velMax: 8.5, aceleracao: 3.5 });
  let minimo = Infinity;
  for (let i = 0; i < 1200; i++) {
    passoJogador(a, { x: 60, y: 34 });
    passoJogador(b, { x: 40, y: 34 });
    resolverColisoes([a, b]);
    minimo = Math.min(minimo, Math.hypot(a.x - b.x, a.y - b.y));
  }
  assert.ok(minimo >= DIST_MIN, `mínimo ${minimo}`);
});

test('colisões em ângulos e velocidades aleatórios (seed fixa): mínimo 0,8 m', () => {
  const rnd = criarAleatorio(2024);
  for (let k = 0; k < 60; k++) {
    const cx = rnd.entre(20, 80);
    const cy = rnd.entre(20, 50);
    const ang = rnd.entre(0, 2 * Math.PI);
    const r = rnd.entre(8, 20);
    const a = criarJogador({ x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang), velMax: rnd.entre(6, 10), aceleracao: rnd.entre(2, 5) });
    const b = criarJogador({ x: cx - r * Math.cos(ang), y: cy - r * Math.sin(ang), velMax: rnd.entre(6, 10), aceleracao: rnd.entre(2, 5) });
    const alvos = [{ x: b.x, y: b.y }, { x: a.x, y: a.y }];
    for (let i = 0; i < 900; i++) {
      passoJogadores([a, b], alvos);
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= DIST_MIN, `caso ${k} passo ${i}`);
    }
  }
});

test('os dois jogadores se cruzam em vez de ficar presos (desvio)', () => {
  const a = criarJogador({ x: 40, y: 34, velMax: 8.5, aceleracao: 3.5 });
  const b = criarJogador({ x: 60, y: 34, velMax: 8.5, aceleracao: 3.5 });
  for (let i = 0; i < 1800; i++) passoJogadores([a, b], [{ x: 60, y: 34 }, { x: 40, y: 34 }]);
  assert.ok(Math.hypot(a.x - 60, a.y - 34) < 1.5, `a em ${a.x},${a.y}`);
  assert.ok(Math.hypot(b.x - 40, b.y - 34) < 1.5, `b em ${b.x},${b.y}`);
});

test('22 jogadores correndo para o centro: ninguém a menos de 0,8 m', () => {
  const rnd = criarAleatorio(5);
  const js = [];
  const alvos = [];
  for (let i = 0; i < 22; i++) {
    js.push(criarJogador({ x: rnd.entre(0, 105), y: rnd.entre(0, 68), velMax: rnd.entre(8, 9), aceleracao: rnd.entre(3, 4) }));
    alvos.push({ x: 52.5 + rnd.entre(-2, 2), y: 34 + rnd.entre(-2, 2) });
  }
  resolverColisoes(js, 50);
  for (let i = 0; i < 1200; i++) {
    passoJogadores(js, alvos);
    for (let p = 0; p < 22; p++) {
      for (let q = p + 1; q < 22; q++) {
        assert.ok(Math.hypot(js[p].x - js[q].x, js[p].y - js[q].y) >= DIST_MIN - 1e-3, `passo ${i} par ${p},${q}`);
      }
    }
  }
});

test('resolverColisoes: sobrepostos exatos e anula só a velocidade de aproximação', () => {
  const a = criarJogador({ x: 10, y: 10, velMax: 8, aceleracao: 3 });
  const b = criarJogador({ x: 10, y: 10, velMax: 8, aceleracao: 3 });
  resolverColisoes([a, b]);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= DIST_MIN);

  const c = criarJogador({ x: 0, y: 0, vx: 5, vy: 2, velMax: 8, aceleracao: 3 });
  const d = criarJogador({ x: 0.5, y: 0, vx: -5, vy: 0, velMax: 8, aceleracao: 3 });
  resolverColisoes([c, d]);
  assert.ok(c.vx - d.vx <= 1e-9);
  assert.ok(Math.abs(c.vy - 2) < 1e-9);
});

test('determinístico: mesma entrada, mesma saída bit a bit', () => {
  const rodar = () => {
    const a = criarJogador({ x: 40, y: 34, velMax: 8.5, aceleracao: 3.5 });
    const b = criarJogador({ x: 60, y: 34.3, velMax: 8.5, aceleracao: 3.5 });
    for (let i = 0; i < 600; i++) passoJogadores([a, b], [{ x: 60, y: 34 }, { x: 40, y: 34 }]);
    return JSON.stringify([a, b]);
  };
  assert.equal(rodar(), rodar());
});

test('src/sim/jogador.js respeita as restrições (sem DOM, Math.random, Date.now, src/ui)', () => {
  const src = readFileSync(new URL('../../src/sim/jogador.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Math\.random|Date\.now|performance\.now|document\.|window\.|canvas|src\/ui|\.\.\/ui/i);
});
