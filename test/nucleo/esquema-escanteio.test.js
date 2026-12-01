import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema, validarEsquema, funcaoEscanteio } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { exportarTexto, importarTexto } from '../../src/nucleo/persistencia.js';

test('ausente e valores válidos passam', () => {
  const e = criarEsquema('4-4-2');
  assert.equal(validarEsquema(e).ok, true);
  for (const v of ['area', 'entrada', 'fica']) {
    e.jogadores[5].escanteio = v;
    assert.deepEqual(validarEsquema(e).erros, []);
  }
});

test('valor inválido é recusado citando o jogador', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores[5].escanteio = 'longe';
  const r = validarEsquema(e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes('Jogador 6') && m.includes('longe')));
});

test('goleiro só aceita fica', () => {
  const e = criarEsquema('4-4-2');
  const g = e.jogadores.find((j) => j.funcao === 'goleiro');
  g.escanteio = 'fica';
  assert.equal(validarEsquema(e).ok, true);
  g.escanteio = 'area';
  const r = validarEsquema(e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes(`Jogador ${g.id}`) && m.includes('goleiro')));
});

test('funcaoEscanteio: padrão por função e valor explícito', () => {
  const esperado = { atacante: 'area', ponta: 'area', zagueiro: 'area', meia: 'entrada', goleiro: 'fica', lateral: 'fica', volante: 'fica' };
  for (const [funcao, v] of Object.entries(esperado)) assert.equal(funcaoEscanteio({ funcao }), v);
  assert.equal(funcaoEscanteio({ funcao: 'meia', escanteio: 'area' }), 'area');
  assert.equal(funcaoEscanteio({ funcao: 'atacante', escanteio: 'fica' }), 'fica');
});

test('prontos continuam válidos e exportar/importar preserva o campo', () => {
  const lista = Array.isArray(ESQUEMAS_PRONTOS) ? ESQUEMAS_PRONTOS : Object.values(ESQUEMAS_PRONTOS).map((f) => f());
  assert.ok(lista.length > 0);
  for (const e of lista) assert.deepEqual(validarEsquema(e).erros, []);
  const e = criarEsquema('4-3-3');
  e.jogadores[6].escanteio = 'fica';
  const r = importarTexto(exportarTexto(e));
  assert.equal(r.ok, true);
  assert.equal(r.esquema.jogadores[6].escanteio, 'fica');
  assert.equal(r.esquema.jogadores[0].escanteio, undefined);
});
