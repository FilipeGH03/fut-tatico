import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import {
  salvarEsquema, listarEsquemas, carregarEsquema, apagarEsquema, exportarTexto, importarTexto,
} from '../../src/nucleo/persistencia.js';

function storageFalso() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, v); } };
}
const storageQuebrado = {
  getItem() { throw new Error('bloqueado'); },
  setItem() { throw new Error('cheio'); },
};

test('salvar, listar e carregar devolvem o mesmo esquema', () => {
  const s = storageFalso();
  const a = criarEsquema('4-3-3', 'Meu 433');
  const b = criarEsquema('4-4-2', 'Alfa 442');
  assert.deepEqual(salvarEsquema(s, a), { ok: true, erros: [] });
  assert.equal(salvarEsquema(s, b).ok, true);
  assert.deepEqual(listarEsquemas(s), ['Alfa 442', 'Meu 433']);
  assert.deepEqual(carregarEsquema(s, 'Meu 433'), a);
  assert.deepEqual(carregarEsquema(s, 'Alfa 442'), b);
  assert.equal(carregarEsquema(s, 'nada'), null);
});

test('salvar com o mesmo nome substitui', () => {
  const s = storageFalso();
  salvarEsquema(s, criarEsquema('4-3-3', 'X'));
  salvarEsquema(s, criarEsquema('5-4-1', 'X'));
  assert.deepEqual(listarEsquemas(s), ['X']);
  assert.equal(carregarEsquema(s, 'X').formacao, '5-4-1');
});

test('apagar remove', () => {
  const s = storageFalso();
  salvarEsquema(s, criarEsquema('4-3-3', 'X'));
  assert.equal(apagarEsquema(s, 'X').ok, true);
  assert.deepEqual(listarEsquemas(s), []);
  assert.equal(carregarEsquema(s, 'X'), null);
  assert.equal(apagarEsquema(s, 'X').ok, true);
});

test('esquema inválido ou sem nome não é salvo', () => {
  const s = storageFalso();
  const e = criarEsquema('4-3-3', 'X');
  e.jogadores.pop();
  const r = salvarEsquema(s, e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.length > 0);
  assert.deepEqual(listarEsquemas(s), []);
  const sem = criarEsquema('4-3-3', 'x');
  sem.nome = '   ';
  assert.equal(salvarEsquema(s, sem).ok, false);
});

test('storage que lança não quebra', () => {
  assert.deepEqual(listarEsquemas(storageQuebrado), []);
  assert.equal(carregarEsquema(storageQuebrado, 'X'), null);
  const r = salvarEsquema(storageQuebrado, criarEsquema('4-3-3', 'X'));
  assert.equal(r.ok, false);
  assert.ok(r.erros.length > 0);
  assert.equal(apagarEsquema(storageQuebrado, 'X').ok, true);
});

test('apagar com storage que falha ao gravar devolve ok false', () => {
  const m = storageFalso();
  salvarEsquema(m, criarEsquema('4-3-3', 'X'));
  const ruim = { getItem: m.getItem, setItem() { throw new Error('cheio'); } };
  assert.equal(apagarEsquema(ruim, 'X').ok, false);
});

test('conteúdo corrompido no storage vira vazio', () => {
  for (const lixo of ['{nao json', '[1,2]', 'null', '42']) {
    const s = { getItem: () => lixo, setItem() {} };
    assert.deepEqual(listarEsquemas(s), []);
    assert.equal(carregarEsquema(s, 'X'), null);
  }
});

test('exportar e importar fazem ida e volta', () => {
  const e = criarEsquema('3-5-2', 'Ida');
  const r = importarTexto(exportarTexto(e));
  assert.equal(r.ok, true);
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.esquema, e);
});

test('importar texto inválido devolve erros', () => {
  for (const t of ['', '   ', '{quebrado', undefined]) {
    const r = importarTexto(t);
    assert.equal(r.ok, false);
    assert.ok(r.erros.length > 0);
    assert.equal(r.esquema, undefined);
  }
});

test('importar esquema inválido devolve os erros da validação', () => {
  const e = criarEsquema('4-3-3', 'Ruim');
  e.jogadores[0].atributos.velMax = 99;
  const r = importarTexto(JSON.stringify(e));
  assert.equal(r.ok, false);
  assert.ok(r.erros.length > 0);
  assert.equal(importarTexto('[]').ok, false);
  assert.equal(importarTexto('null').ok, false);
});
