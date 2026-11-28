import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import {
  ALTURA_DOMINIO,
  probabilidadeDominio,
  tentarDominio,
  escolherPerseguidores,
} from '../../src/sim/ia/disputa.js';

test('bola exatamente em 2 m ainda tem chance; logo acima nao, e o sorteio nao consome numero do gerador', () => {
  assert.ok(probabilidadeDominio({ controle: 1, altura: ALTURA_DOMINIO }) > 0);
  assert.equal(probabilidadeDominio({ controle: 1, altura: ALTURA_DOMINIO + 0.01 }), 0);
  const a = criarAleatorio(7);
  const b = criarAleatorio(7);
  assert.equal(tentarDominio({ controle: 1, altura: 3 }, a), false);
  assert.equal(a.proximo(), b.proximo());
});

test('controle fora de 0-1 fica limitado e a chance continua entre 0 e 1', () => {
  for (const controle of [-5, 0, 1, 9]) {
    const p = probabilidadeDominio({ controle, velocidadeRelativa: 30, altura: 1 });
    assert.ok(p >= 0 && p <= 1);
  }
});

test('escolherPerseguidores: sem candidatos devolve null para os dois times', () => {
  assert.deepEqual(escolherPerseguidores([], { x: 0, y: 0 }), { casa: null, visitante: null });
});

test('simulacao completa com seed fixa repete eventos e estados bit a bit', () => {
  const rodar = () => {
    const s = criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: criarEsquema('4-3-3'), seed: 11, duracao: 60 });
    s.avancar(60);
    return JSON.stringify([s.eventos(), s.estado()]);
  };
  assert.equal(rodar(), rodar());
});
