import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarEsquema } from '../../src/nucleo/esquema.js';
import { retranca541, posse433, pressaoAlta442, ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';

for (const [nome, fn] of Object.entries(ESQUEMAS_PRONTOS)) {
  test(`${nome} passa em validarEsquema`, () => {
    const r = validarEsquema(fn());
    assert.deepEqual(r.erros, []);
    assert.equal(r.ok, true);
  });
  test(`${nome} devolve esquemas independentes`, () => {
    const a = fn();
    a.time.pressao = 0;
    assert.notEqual(fn().time.pressao, 0);
  });
}

test('retranca 5-4-1 com linha baixa', () => {
  const e = retranca541();
  assert.equal(e.formacao, '5-4-1');
  assert.ok(e.time.alturaLinha <= 0.35);
});

test('posse 4-3-3 com passe curto nos meias', () => {
  const e = posse433();
  assert.equal(e.formacao, '4-3-3');
  const meias = e.jogadores.filter((j) => j.funcao === 'meia');
  assert.ok(meias.length >= 2);
  for (const m of meias) assert.ok(m.estilo.passeCurto >= 0.6, m.nome);
});

test('pressão alta 4-4-2', () => {
  const e = pressaoAlta442();
  assert.equal(e.formacao, '4-4-2');
  assert.ok(e.time.pressao >= 0.8);
  assert.ok(e.time.alturaLinha >= 0.65);
});

/** Altura média da foto de defesa da linha defensiva (zagueiros e laterais). */
function alturaMediaLinhaDefesa(e) {
  const l = e.jogadores.filter((j) => j.funcao === 'zagueiro' || j.funcao === 'lateral');
  return l.reduce((a, j) => a + j.posicoes.defesa.x, 0) / l.length;
}

test('D16: foto de defesa da linha acompanha a identidade de cada pronto', () => {
  assert.ok(alturaMediaLinhaDefesa(retranca541()) <= 0.35);
  const posse = posse433();
  assert.ok(alturaMediaLinhaDefesa(posse) >= posse.time.alturaLinha - 0.05);
  assert.ok(alturaMediaLinhaDefesa(posse) >= 0.5);
  const pressao = pressaoAlta442();
  assert.ok(alturaMediaLinhaDefesa(pressao) >= pressao.time.alturaLinha - 0.05);
  assert.ok(alturaMediaLinhaDefesa(pressao) >= 0.65);
});
