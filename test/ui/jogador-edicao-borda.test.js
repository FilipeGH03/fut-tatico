import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPOS_ATRIBUTO,
  CAMPOS_ESTILO,
  comAtributo,
  comCobre,
  comEstilo,
  comFuncao,
  comMarcacaoIndividual,
  comMarcacaoZona,
  funcoesPermitidas,
} from '../../src/ui/jogador-edicao.js';
import { criarEsquema, validarEsquema, FORMACOES } from '../../src/nucleo/esquema.js';
import { pressaoAlta442 } from '../../src/nucleo/esquemas-prontos.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test('C3 borda: 300 edições aleatórias em sequência mantêm o esquema válido e o estilo somando 1', () => {
  for (const formacao of FORMACOES) {
    const r = rng(7);
    let e = criarEsquema(formacao);
    for (let i = 0; i < 300; i++) {
      const id = 1 + Math.floor(r() * 11);
      const k = Math.floor(r() * 6);
      if (k === 0) {
        const f = funcoesPermitidas(e, id);
        e = comFuncao(e, id, f[Math.floor(r() * f.length)]);
      } else if (k === 1) e = comMarcacaoZona(e, id, r() * 50 - 10);
      else if (k === 2) e = comMarcacaoIndividual(e, id, 1 + Math.floor(r() * 11));
      else if (k === 3) e = comCobre(e, id, r() < 0.3 ? null : ((id + Math.floor(r() * 10)) % 11) + 1);
      else if (k === 4) e = comEstilo(e, id, CAMPOS_ESTILO[Math.floor(r() * 4)], r() * 1.4 - 0.2);
      else e = comAtributo(e, id, CAMPOS_ATRIBUTO[Math.floor(r() * 7)], r() * 14 - 2);
      const v = validarEsquema(e);
      assert.ok(v.ok, `${formacao} passo ${i}: ${v.erros.join(' | ')}`);
    }
  }
});

test('C3 borda: esquema editado pelo painel roda na simulação', () => {
  let e = criarEsquema('4-3-3');
  e = comMarcacaoZona(e, 6, 30);
  e = comMarcacaoIndividual(e, 5, 9);
  e = comEstilo(e, 9, 'chute', 1);
  e = comAtributo(e, 7, 'velMax', 10);
  const sim = criarSimulacao({ casa: e, visitante: pressaoAlta442(), seed: 1, duracao: 5 });
  sim.avancar(5);
  assert.ok(sim.terminou());
});
