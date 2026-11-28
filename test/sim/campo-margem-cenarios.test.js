import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { listarCenarios } from '../../src/sim/cenarios.js';
import { CAMPO, JOGADOR } from '../../src/nucleo/campo.js';

const M = JOGADOR.margemCampo + 1e-9;

test('em todos os cenarios, nenhum jogador nem alvo sai da margem de 3 m e a corrida e deterministica', () => {
  for (const c of listarCenarios()) {
    for (const seed of [1, 7]) {
      const mk = () => criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: c.id, seed, duracao: 40 });
      const a = mk();
      const b = mk();
      for (let i = 0; i < 60 * 40; i++) {
        a.passo();
        b.passo();
        if (i % 30 !== 0) continue;
        for (const j of a.estado().jogadores) {
          assert.ok(j.x >= -M && j.x <= CAMPO.comprimento + M && j.y >= -M && j.y <= CAMPO.largura + M, `${c.id}/${seed} ${j.id} em (${j.x}, ${j.y})`);
          if (j.alvo) assert.ok(j.alvo.x >= -M && j.alvo.x <= CAMPO.comprimento + M && j.alvo.y >= -M && j.alvo.y <= CAMPO.largura + M, `${c.id}/${seed} alvo de ${j.id}`);
        }
      }
      assert.deepEqual(a.estado(), b.estado());
    }
  }
});
