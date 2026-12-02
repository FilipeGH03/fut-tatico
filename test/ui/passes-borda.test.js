import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarEsquema, validarEsquema } from '../../src/nucleo/esquema.js';
import { listarSetas, criarPasse, alternarPeso, removerPasse } from '../../src/ui/passes.js';

const FORMACOES = ['4-4-2', '4-3-3', '3-5-2', '4-2-3-1', '5-4-1'];

test('C4 borda: em toda formacao, criar/alternar/remover todas as setas possiveis mantem o esquema valido', () => {
  for (const f of FORMACOES) {
    let e = criarEsquema(f);
    for (let de = 1; de <= 11; de++) for (let para = 1; para <= 11; para++) if (de !== para) e = criarPasse(e, de, para);
    assert.equal(listarSetas(e).length, 110, f);
    assert.deepEqual(validarEsquema(e).erros, [], f);
    const antes = JSON.stringify(listarSetas(e));
    for (let k = 0; k < 3; k++) {
      for (let de = 1; de <= 11; de++) for (let para = 1; para <= 11; para++) if (de !== para) e = alternarPeso(e, de, para);
      assert.deepEqual(validarEsquema(e).erros, [], `${f} ciclo ${k}`);
    }
    assert.equal(JSON.stringify(listarSetas(e)), antes, 'tres ciclos de 3 voltam aos pesos de antes');
    for (let de = 1; de <= 11; de++) for (let para = 1; para <= 11; para++) if (de !== para) e = removerPasse(e, de, para);
    assert.equal(listarSetas(e).length, 0);
    assert.deepEqual(validarEsquema(e).erros, [], f);
  }
});

test('C4 borda: o esquema original nao e mutado pelas operacoes', () => {
  const e = criarEsquema('4-3-3');
  const antes = JSON.stringify(e);
  criarPasse(e, 1, 11);
  const s = listarSetas(e)[0];
  alternarPeso(e, s.de, s.para);
  removerPasse(e, s.de, s.para);
  assert.equal(JSON.stringify(e), antes);
});

test('C4 borda: atalhos de teclado ignoram campos de texto', () => {
  const src = readFileSync(new URL('../../src/ui/principal.js', import.meta.url), 'utf8');
  assert.match(src, /\['INPUT', 'SELECT', 'TEXTAREA'\]\.includes\(alvo\.tagName\)/);
});
