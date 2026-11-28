import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarBola, lancar, passoBola, energia, noChao, DT } from '../../src/sim/bola.js';
import { BOLA, TOQUES } from '../../src/nucleo/campo.js';
import { distanciaParadaBola } from '../../src/nucleo/cinematica.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';

/** Roda até a bola parar (ou `maxPassos`); chama `aoPassar` depois de cada passo. */
function rodar(bola, maxPassos, aoPassar) {
  for (let i = 0; i < maxPassos; i++) {
    passoBola(bola);
    if (aoPassar) aoPassar(bola, i);
    if (noChao(bola) && bola.vx === 0 && bola.vy === 0) return i + 1;
  }
  return maxPassos;
}

/** Roda até o primeiro quique. */
function ateQuique(bola) {
  let n = 0;
  while (bola.quiques === 0 && n++ < 1200) passoBola(bola);
}

test('passe rasteiro para na distância prevista ln(1 + K·v0²/c)/(2K) (D10), ±10%', () => {
  for (const v of [8, 10, 12, 14, 22, 30]) {
    const bola = criarBola({ x: 10, y: 20 });
    lancar(bola, v, 0, 0);
    rodar(bola, 60 * 60);
    const esperado = distanciaParadaBola(v);
    const andou = bola.x - 10;
    assert.ok(Math.abs(andou - esperado) <= 0.1 * esperado, `v=${v} andou=${andou} esperado=${esperado}`);
    assert.equal(bola.y, 20);
    assert.equal(bola.z, BOLA.raio);
  }
});

test('passe rasteiro na diagonal para na mesma distância', () => {
  const bola = criarBola({ x: 50, y: 30 });
  lancar(bola, 10, 0, Math.PI / 4);
  rodar(bola, 60 * 60);
  const d = Math.hypot(bola.x - 50, bola.y - 30);
  const esperado = distanciaParadaBola(10);
  assert.ok(Math.abs(d - esperado) <= 0.1 * esperado, `d=${d} esperado=${esperado}`);
});

test('chute rasteiro de 30 m/s não rola 450 m: para em menos de 100 m (D10)', () => {
  const bola = criarBola({ x: 0, y: 20 });
  lancar(bola, 30, 0, 0);
  rodar(bola, 60 * 120);
  assert.ok(bola.x < 100, `x=${bola.x}`);
  assert.ok(bola.x < 450 / 4);
});

test('lançamento a 22 m/s e 30° quica pela primeira vez entre 30 e 43 m', () => {
  const bola = criarBola({ x: 0, y: 0 });
  lancar(bola, 22, 30, 0);
  ateQuique(bola);
  assert.equal(bola.quiques, 1);
  assert.ok(bola.x >= 30 && bola.x <= 43, `x=${bola.x}`);
});

test('após o quique vz = −0,6·vz do impacto', () => {
  const bola = criarBola({ x: 0, y: 0 });
  lancar(bola, 22, 30, 0);
  ateQuique(bola);
  assert.ok(bola.vzImpacto < 0);
  assert.ok(bola.vz > 0);
  assert.ok(Math.abs(bola.vz - -BOLA.restituicao * bola.vzImpacto) < 1e-12);
});

test('queda livre de 2 m: impacto ≈ √(2g·h) e sobe a ~0,36 da altura', () => {
  const bola = criarBola({ x: 0, y: 0, z: 2 });
  ateQuique(bola);
  const vImpacto = Math.sqrt(2 * BOLA.gravidade * (2 - BOLA.raio));
  assert.ok(Math.abs(-bola.vzImpacto - vImpacto) < 0.1 * vImpacto);
  let topo = bola.z;
  while (bola.vz > 0) {
    passoBola(bola);
    topo = Math.max(topo, bola.z);
  }
  const subiu = topo - BOLA.raio;
  const esperado = 0.36 * (2 - BOLA.raio);
  assert.ok(Math.abs(subiu - esperado) < 0.1 * esperado, `subiu=${subiu}`);
});

test('z nunca fica abaixo do raio, mesmo com muitos quiques', () => {
  const bola = criarBola({ x: 0, y: 0, z: 5, vx: 3, vy: 1 });
  rodar(bola, 60 * 120, (b) => {
    assert.ok(b.z >= BOLA.raio, `z=${b.z}`);
  });
  assert.equal(bola.z, BOLA.raio);
  assert.equal(bola.vz, 0);
});

test('os quiques terminam: a bola vira rolagem em tempo finito', () => {
  const bola = criarBola({ z: 3 });
  for (let i = 0; i < 60 * 30; i++) passoBola(bola);
  assert.ok(noChao(bola));
});

test('a energia nunca cresce de um passo para o outro (toques variados, seed fixa)', () => {
  const rnd = criarAleatorio(2024);
  const toques = Object.values(TOQUES);
  for (let caso = 0; caso < 200; caso++) {
    const toque = toques[caso % 4];
    const bola = criarBola({ x: rnd.entre(0, 105), y: rnd.entre(0, 68), z: rnd.entre(BOLA.raio, 2) });
    lancar(
      bola,
      rnd.entre(toque.velocidade[0], toque.velocidade[1]),
      rnd.entre(toque.angulo[0], toque.angulo[1]) + (caso % 7 === 0 ? 60 : 0),
      rnd.entre(0, 2 * Math.PI),
    );
    let e = energia(bola);
    for (let i = 0; i < 60 * 40; i++) {
      passoBola(bola);
      const e2 = energia(bola);
      assert.ok(e2 <= e + 1e-9, `caso ${caso} passo ${i}: ${e} -> ${e2}`);
      e = e2;
    }
  }
});

test('bola parada no chão fica parada', () => {
  const bola = criarBola({ x: 5, y: 5 });
  for (let i = 0; i < 600; i++) passoBola(bola);
  assert.deepEqual([bola.x, bola.y, bola.z, bola.vx, bola.vy, bola.vz], [5, 5, BOLA.raio, 0, 0, 0]);
});

test('arrasto no ar encurta o alcance em relação ao vácuo', () => {
  const bola = criarBola({ z: BOLA.raio });
  lancar(bola, 22, 30, 0);
  ateQuique(bola);
  const vacuo = (22 * 22 * Math.sin(Math.PI / 3)) / BOLA.gravidade;
  assert.ok(bola.x < vacuo, `x=${bola.x} vacuo=${vacuo}`);
});

test('determinístico: mesma entrada, mesmo resultado, bit a bit', () => {
  const rodarUma = () => {
    const b = criarBola({ x: 1, y: 2 });
    lancar(b, 19.3, 27, 0.4);
    for (let i = 0; i < 1000; i++) passoBola(b);
    return { ...b };
  };
  assert.deepEqual(rodarUma(), rodarUma());
});

test('DT é 1/60 s', () => {
  assert.equal(DT, 1 / 60);
});
