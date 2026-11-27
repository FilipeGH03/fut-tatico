import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geometriaCampo, FAIXAS, GOL_PROFUNDIDADE } from '../../src/ui/geometria-campo.js';
import { CAMPO } from '../../src/nucleo/campo.js';

const perto = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const g = geometriaCampo();

test('faixas cobrem o campo todo, sem lacuna, alternando', () => {
  assert.equal(g.faixas.length, FAIXAS);
  assert.equal(g.faixas[0].x0, 0);
  perto(g.faixas[FAIXAS - 1].x1, CAMPO.comprimento);
  for (let i = 1; i < g.faixas.length; i += 1) perto(g.faixas[i].x0, g.faixas[i - 1].x1);
  assert.equal(FAIXAS % 2, 1);
});

test('contorno é 105 x 68 e há 7 retângulos (contorno, 2 áreas grandes, 2 pequenas, 2 gols)', () => {
  assert.equal(g.retangulos.length, 7);
  assert.deepEqual(g.retangulos[0], { x: 0, y: 0, largura: 105, altura: 68 });
});

test('áreas são simétricas e centradas na largura', () => {
  const grandes = g.retangulos.filter((r) => r.largura === CAMPO.areaGrandeProfundidade);
  const pequenas = g.retangulos.filter((r) => r.largura === CAMPO.areaPequenaProfundidade);
  assert.equal(grandes.length, 2);
  assert.equal(pequenas.length, 2);
  for (const r of [...grandes, ...pequenas]) perto(r.y + r.altura / 2, 34);
  assert.equal(grandes[0].x, 0);
  perto(grandes[1].x + grandes[1].largura, 105);
  perto(grandes[0].altura, 40.32);
  perto(pequenas[0].altura, 18.32);
});

test('gols ficam fora das linhas de fundo, com 7,32 m de boca, centrados', () => {
  const gols = g.retangulos.filter((r) => r.largura === GOL_PROFUNDIDADE);
  assert.equal(gols.length, 2);
  assert.equal(gols[0].x, -GOL_PROFUNDIDADE);
  assert.equal(gols[1].x, 105);
  for (const r of gols) {
    perto(r.altura, CAMPO.golLargura);
    perto(r.y + r.altura / 2, 34);
  }
});

test('linha do meio e círculo central no centro; marcas do pênalti a 11 m dos fundos', () => {
  assert.equal(g.linhas.length, 1);
  assert.equal(g.linhas[0].de.x, 52.5);
  assert.equal(g.linhas[0].ate.x, 52.5);
  assert.deepEqual(g.circulos, [{ x: 52.5, y: 34, raio: 9.15 }]);
  const xs = g.pontos.map((p) => p.x).sort((a, b) => a - b);
  assert.deepEqual(xs, [11, 52.5, 94]);
});

test('meias-luas ficam fora da área grande e sobre o círculo de 9,15 m da marca', () => {
  const [esq, dir] = g.arcos;
  for (const p of esq) {
    assert.ok(p.x >= CAMPO.areaGrandeProfundidade - 1e-9, 'fora da área (esquerda)');
    perto(Math.hypot(p.x - 11, p.y - 34), 9.15);
  }
  for (const p of dir) {
    assert.ok(p.x <= 105 - CAMPO.areaGrandeProfundidade + 1e-9, 'fora da área (direita)');
    perto(Math.hypot(p.x - 94, p.y - 34), 9.15);
  }
  // As pontas do arco tocam a linha da área grande.
  perto(esq[0].x, 16.5);
  perto(esq[esq.length - 1].x, 16.5);
});

test('quatro arcos de escanteio de 1 m, cada um em torno do seu canto, para dentro do campo', () => {
  const cantos = g.arcos.slice(2);
  assert.equal(cantos.length, 4);
  const esperados = [[0, 0], [0, 68], [105, 0], [105, 68]];
  cantos.forEach((pts, i) => {
    const [cx, cy] = esperados[i];
    for (const p of pts) {
      perto(Math.hypot(p.x - cx, p.y - cy), 1);
      assert.ok(p.x >= -1e-9 && p.x <= 105 + 1e-9 && p.y >= -1e-9 && p.y <= 68 + 1e-9);
    }
  });
});
