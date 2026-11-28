// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema, validarEsquema } from '../../src/nucleo/esquema.js';
import { salvarEsquema } from '../../src/nucleo/persistencia.js';
import { comParametroTime, esquemaDaOpcao, opcoesEsquemas, salvarComNome } from '../../src/ui/time-esquemas.js';

function memoria() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, v) };
}

test('salvo com ":" no nome volta pela opção da lista', () => {
  const s = memoria();
  assert.ok(salvarComNome(s, criarEsquema('4-4-2'), 'Jogo 1: ida').ok);
  const valor = opcoesEsquemas(s).find((g) => g.rotulo === 'Salvos').opcoes[0].valor;
  assert.equal(esquemaDaOpcao(valor, s).nome, 'Jogo 1: ida');
});

test('nome só com espaços e esquema sem nome: erro, nada gravado', () => {
  const s = memoria();
  const e = { ...criarEsquema('4-4-2'), nome: '' };
  const r = salvarComNome(s, e, '   ');
  assert.equal(r.ok, false);
  assert.equal(opcoesEsquemas(s).length, 2);
});

test('nomes que existem em Object.prototype não aparecem como salvos nem quebram', () => {
  const s = memoria();
  assert.equal(esquemaDaOpcao('salvo:constructor', s), null);
  assert.equal(esquemaDaOpcao('pronto:toString'), null);
  assert.equal(esquemaDaOpcao('formacao:'), null);
});

test('slider nos extremos 0 e 1 mantém o esquema válido', () => {
  let e = criarEsquema('5-4-1');
  for (const c of ['alturaLinha', 'compactacao', 'largura', 'pressao']) {
    e = comParametroTime(e, c, 0);
    e = comParametroTime(e, c, 1);
    assert.ok(validarEsquema(e).ok);
  }
});

test('salvar esquema editado não altera o objeto original nem o salvo anterior', () => {
  const s = memoria();
  const e = criarEsquema('4-3-3', 'A');
  salvarEsquema(s, e);
  const e2 = comParametroTime(e, 'pressao', 0.9);
  assert.equal(esquemaDaOpcao('salvo:A', s).time.pressao, e.time.pressao);
  assert.notEqual(e2.time.pressao, e.time.pressao);
});
