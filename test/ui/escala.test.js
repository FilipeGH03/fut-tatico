import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarVista,
  paraPixels,
  dePixels,
  paraPixelsDispositivo,
  dePixelsDispositivo,
  metrosParaPx,
  pxParaMetros,
  dentroDoCampo,
  MARGEM_METROS,
} from '../../src/ui/escala.js';
import { CAMPO } from '../../src/nucleo/campo.js';

const perto = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

const DPRS = [1, 1.25, 1.5, 2, 3];
const TAMANHOS = [
  [1000, 600],
  [390, 260],
  [1920, 900],
  [700, 700],
];
const PONTOS = [
  { x: 0, y: 0 },
  { x: 105, y: 68 },
  { x: 52.5, y: 34 },
  { x: 11, y: 34 },
  { x: 88.5, y: 13.84 },
  { x: -2, y: 70 },
];

test('o campo cabe inteiro na área, com a margem, e fica centrado', () => {
  for (const [w, h] of TAMANHOS) {
    const v = criarVista({ largura: w, altura: h });
    const a = paraPixels(v, { x: 0, y: 0 });
    const b = paraPixels(v, { x: CAMPO.comprimento, y: CAMPO.largura });
    assert.ok(a.x >= -1e-9 && a.y <= h + 1e-9, 'canto inferior esquerdo dentro da área');
    assert.ok(b.x <= w + 1e-9 && b.y >= -1e-9, 'canto superior direito dentro da área');
    perto(a.x, w - b.x); // folga igual nos dois lados
    perto(h - a.y, b.y);
    // A folga é pelo menos MARGEM_METROS no eixo que sobra justo.
    const folgaMin = Math.min(a.x, h - a.y);
    assert.ok(folgaMin >= MARGEM_METROS * v.escala - 1e-6);
  }
});

test('proporção 105 x 68 preservada (mesma escala nos dois eixos)', () => {
  const v = criarVista({ largura: 1234, altura: 567 });
  const a = paraPixels(v, { x: 0, y: 0 });
  const b = paraPixels(v, { x: 105, y: 68 });
  perto((b.x - a.x) / (a.y - b.y), 105 / 68, 1e-9);
});

test('y é invertido: y maior em metros fica mais acima na tela', () => {
  const v = criarVista({ largura: 1000, altura: 600 });
  const baixo = paraPixels(v, { x: 50, y: 10 });
  const alto = paraPixels(v, { x: 50, y: 60 });
  assert.ok(alto.y < baixo.y);
  assert.equal(alto.x, baixo.x);
  // x cresce para a direita.
  assert.ok(paraPixels(v, { x: 80, y: 10 }).x > paraPixels(v, { x: 20, y: 10 }).x);
});

test('lateral direita de quem ataca (y = 0) fica embaixo; gol adversário (x = 105) à direita', () => {
  const v = criarVista({ largura: 1000, altura: 600 });
  const campoCentro = paraPixels(v, { x: 52.5, y: 34 });
  assert.ok(paraPixels(v, { x: 52.5, y: 0 }).y > campoCentro.y);
  assert.ok(paraPixels(v, { x: 105, y: 34 }).x > campoCentro.x);
});

test('o centro do campo cai no centro da área', () => {
  const v = criarVista({ largura: 800, altura: 700 });
  const c = paraPixels(v, { x: 52.5, y: 34 });
  perto(c.x, 400);
  perto(c.y, 350);
});

test('ida e volta em pixels CSS devolve o ponto original', () => {
  for (const [w, h] of TAMANHOS) {
    const v = criarVista({ largura: w, altura: h });
    for (const p of PONTOS) {
      const r = dePixels(v, paraPixels(v, p));
      perto(r.x, p.x, 1e-9);
      perto(r.y, p.y, 1e-9);
    }
  }
});

test('ida e volta em pixels do dispositivo (hiDPI) devolve o ponto original', () => {
  for (const dpr of DPRS) {
    for (const [w, h] of TAMANHOS) {
      const v = criarVista({ largura: w, altura: h, dpr });
      for (const p of PONTOS) {
        const r = dePixelsDispositivo(v, paraPixelsDispositivo(v, p));
        perto(r.x, p.x, 1e-9);
        perto(r.y, p.y, 1e-9);
      }
    }
  }
});

test('ida e volta começando em pixels (tela -> metros -> tela)', () => {
  for (const dpr of DPRS) {
    const v = criarVista({ largura: 900, altura: 640, dpr });
    for (const px of [{ x: 0, y: 0 }, { x: 450, y: 320 }, { x: 899, y: 639 }, { x: 123.5, y: 47.25 }]) {
      const m = dePixels(v, px);
      const volta = paraPixels(v, m);
      perto(volta.x, px.x, 1e-9);
      perto(volta.y, px.y, 1e-9);
      const d = { x: px.x * dpr, y: px.y * dpr };
      const mDisp = dePixelsDispositivo(v, d);
      perto(mDisp.x, m.x, 1e-9);
      perto(mDisp.y, m.y, 1e-9);
      const voltaDisp = paraPixelsDispositivo(v, mDisp);
      perto(voltaDisp.x, d.x, 1e-9);
      perto(voltaDisp.y, d.y, 1e-9);
    }
  }
});

test('hiDPI: pixels do dispositivo = pixels CSS x dpr, e o canvas tem o tamanho real', () => {
  const v = criarVista({ largura: 1000, altura: 600, dpr: 2 });
  const css = paraPixels(v, { x: 30, y: 20 });
  const disp = paraPixelsDispositivo(v, { x: 30, y: 20 });
  perto(disp.x, css.x * 2);
  perto(disp.y, css.y * 2);
  assert.equal(v.larguraDispositivo, 2000);
  assert.equal(v.alturaDispositivo, 1200);

  const frac = criarVista({ largura: 333, altura: 201, dpr: 1.25 });
  assert.equal(frac.larguraDispositivo, Math.round(333 * 1.25));
  assert.equal(frac.alturaDispositivo, Math.round(201 * 1.25));
});

test('o dpr não muda a posição em pixels CSS', () => {
  const a = criarVista({ largura: 1000, altura: 600, dpr: 1 });
  const b = criarVista({ largura: 1000, altura: 600, dpr: 3 });
  const p = { x: 33, y: 21 };
  assert.deepEqual(paraPixels(a, p), paraPixels(b, p));
});

test('distâncias: metros <-> pixels são inversas e usam a escala', () => {
  const v = criarVista({ largura: 1000, altura: 600 });
  perto(metrosParaPx(v, 10), 10 * v.escala);
  perto(pxParaMetros(v, metrosParaPx(v, 9.15)), 9.15);
});

test('dentroDoCampo respeita as linhas (bordas incluídas)', () => {
  assert.equal(dentroDoCampo({ x: 0, y: 0 }), true);
  assert.equal(dentroDoCampo({ x: 105, y: 68 }), true);
  assert.equal(dentroDoCampo({ x: 52.5, y: 34 }), true);
  assert.equal(dentroDoCampo({ x: -0.01, y: 10 }), false);
  assert.equal(dentroDoCampo({ x: 50, y: 68.01 }), false);
});

test('área inválida ou dpr inválido lançam RangeError', () => {
  assert.throws(() => criarVista({ largura: 0, altura: 100 }), RangeError);
  assert.throws(() => criarVista({ largura: 100, altura: -1 }), RangeError);
  assert.throws(() => criarVista({ largura: NaN, altura: 100 }), RangeError);
  assert.throws(() => criarVista({ largura: 100, altura: 100, dpr: 0 }), RangeError);
  assert.throws(() => criarVista({ largura: 100, altura: 100, margem: -1 }), RangeError);
});
