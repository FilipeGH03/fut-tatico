import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema, validarEsquema, normalizarEsquema } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import {
  salvarEsquema, carregarEsquema, exportarTexto, importarTexto,
} from '../../src/nucleo/persistencia.js';

function storageFalso() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, v); } };
}

/** Esquema como era antes da D40: sem o campo progressao. */
function esquemaAntigo() {
  const e = criarEsquema('4-4-2', 'Antigo');
  delete e.time.progressao;
  return e;
}

test('criarEsquema traz time.progressao = 0 (D40)', () => {
  assert.equal(criarEsquema('4-3-3').time.progressao, 0);
  for (const f of ['4-4-2', '4-3-3', '3-5-2', '4-2-3-1', '5-4-1']) {
    assert.equal(criarEsquema(f).time.progressao, 0, f);
  }
});

test('esquemas prontos têm progressao 0', () => {
  for (const [chave, fabrica] of Object.entries(ESQUEMAS_PRONTOS)) {
    assert.equal(fabrica().time.progressao, 0, chave);
  }
});

test('validarEsquema aceita progressao de 0 a 1, inclusive os limites', () => {
  for (const v of [0, 0.37, 1]) {
    const e = criarEsquema('4-4-2');
    e.time.progressao = v;
    assert.deepEqual(validarEsquema(e), { ok: true, erros: [] }, String(v));
  }
});

test('validarEsquema recusa progressao fora da faixa com mensagem como as outras', () => {
  for (const v of [-0.1, 1.01, 2, NaN, '0.5', null]) {
    const e = criarEsquema('4-4-2');
    e.time.progressao = v;
    const r = validarEsquema(e);
    assert.equal(r.ok, false, String(v));
    assert.ok(r.erros.includes('Time: "progressao" deve estar entre 0 e 1.'), `${String(v)}: ${r.erros.join('|')}`);
  }
});

test('esquema sem progressao (salvo antes da D40) valida', () => {
  assert.deepEqual(validarEsquema(esquemaAntigo()), { ok: true, erros: [] });
});

test('normalizarEsquema põe progressao 0 no esquema antigo sem mexer no recebido', () => {
  const antigo = esquemaAntigo();
  const n = normalizarEsquema(antigo);
  assert.equal(n.time.progressao, 0);
  assert.equal('progressao' in antigo.time, false);
  assert.equal(n.jogadores.length, 11);
  assert.equal(validarEsquema(n).ok, true);
});

test('normalizarEsquema não muda esquema que já tem progressao', () => {
  const e = criarEsquema('4-4-2');
  e.time.progressao = 0.6;
  assert.equal(normalizarEsquema(e), e);
});

test('carregarEsquema de esquema antigo devolve progressao 0', () => {
  const s = storageFalso();
  s.setItem('futebol-tatico:esquemas', JSON.stringify({ Antigo: esquemaAntigo() }));
  assert.equal(carregarEsquema(s, 'Antigo').time.progressao, 0);
});

test('salvar e carregar preserva progressao diferente de 0', () => {
  const s = storageFalso();
  const e = criarEsquema('4-3-3', 'Pressa');
  e.time.progressao = 0.75;
  assert.equal(salvarEsquema(s, e).ok, true);
  assert.equal(carregarEsquema(s, 'Pressa').time.progressao, 0.75);
});

test('exportar e importar texto preserva progressao', () => {
  const e = criarEsquema('3-5-2', 'Ida');
  e.time.progressao = 0.42;
  const r = importarTexto(exportarTexto(e));
  assert.equal(r.ok, true);
  assert.equal(r.esquema.time.progressao, 0.42);
  assert.deepEqual(r.esquema, e);
});

test('importar esquema antigo sem progressao sai com 0', () => {
  const r = importarTexto(JSON.stringify(esquemaAntigo()));
  assert.equal(r.ok, true);
  assert.equal(r.esquema.time.progressao, 0);
});

test('importar com progressao fora da faixa é recusado', () => {
  const e = criarEsquema('4-4-2');
  e.time.progressao = 1.5;
  const r = importarTexto(JSON.stringify(e));
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes('progressao')));
});
