import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CENARIO_PADRAO,
  DURACAO_MAX,
  DURACAO_MIN,
  SEED_MAX,
  duracaoEditavel,
  duracaoPadraoDoCenario,
  lerDuracao,
  lerSeed,
  montarConfig,
  opcoesCenarios,
} from '../../src/ui/cenario-partida.js';
import { criarControleSim, SEED_PADRAO } from '../../src/ui/controle-sim.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';

test('os 5 cenários do contrato 1.5, na ordem', () => {
  assert.deepEqual(
    opcoesCenarios().map((o) => o.valor),
    ['saida_goleiro', 'ataque_posicional', 'contra_ataque_3v2', 'pressao_alta', 'partida'],
  );
  assert.equal(CENARIO_PADRAO, 'partida');
  assert.equal(duracaoPadraoDoCenario('contra_ataque_3v2'), 20);
  assert.equal(duracaoPadraoDoCenario('partida'), 300);
  assert.equal(duracaoPadraoDoCenario('nao_existe'), null);
});

test('lerSeed aceita inteiro sem sinal e recusa o resto', () => {
  assert.deepEqual(lerSeed(' 42 '), { ok: true, valor: 42 });
  assert.deepEqual(lerSeed('0'), { ok: true, valor: 0 });
  assert.equal(lerSeed(String(SEED_MAX)).ok, true);
  for (const ruim of ['', 'abc', '-1', '1.5', '1e3', String(SEED_MAX + 1)]) assert.equal(lerSeed(ruim).ok, false, ruim);
});

test('lerDuracao respeita os limites', () => {
  assert.equal(lerDuracao(String(DURACAO_MIN)).ok, true);
  assert.equal(lerDuracao(String(DURACAO_MAX)).ok, true);
  for (const ruim of ['', '9', String(DURACAO_MAX + 1), '12,5', 'x']) assert.equal(lerDuracao(ruim).ok, false, ruim);
});

test('montarConfig: duração livre só na partida corrida', () => {
  assert.deepEqual(montarConfig({ cenario: 'partida', seed: '7', duracao: '90' }), {
    ok: true,
    config: { cenario: 'partida', seed: 7, duracao: 90 },
  });
  assert.equal(duracaoEditavel('saida_goleiro'), false);
  // Fora da partida a duração digitada é ignorada, até se for inválida.
  assert.deepEqual(montarConfig({ cenario: 'contra_ataque_3v2', seed: '7', duracao: 'lixo' }), {
    ok: true,
    config: { cenario: 'contra_ataque_3v2', seed: 7, duracao: 20 },
  });
  const ruim = montarConfig({ cenario: 'partida', seed: 'x', duracao: '1' });
  assert.equal(ruim.ok, false);
  assert.equal(ruim.erros.length, 2);
  assert.equal(montarConfig({ cenario: 'nada', seed: '1', duracao: '60' }).ok, false);
});

/** Roda a configuração pelo controle e devolve o estado final e os eventos serializados. */
function jogar(config, s = 20) {
  const casa = criarEsquema('4-3-3');
  const visitante = criarEsquema('4-4-2');
  const c = criarControleSim({ criar: () => criarSimulacao({ casa, visitante, ...config }) });
  c.play();
  for (let i = 0; i < s * 60; i++) c.quadro(1 / 60);
  return JSON.stringify([c.estado(), c.sim().eventos()]);
}

test('cada um dos 5 cenários roda e termina na duração configurada', () => {
  for (const o of opcoesCenarios()) {
    const r = montarConfig({ cenario: o.valor, seed: '42', duracao: '60' });
    assert.ok(r.ok, o.valor);
    const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), ...r.config });
    sim.avancar(r.config.duracao + 1);
    assert.ok(sim.terminou(), o.valor);
    assert.equal(r.config.duracao, o.valor === 'partida' ? 60 : duracaoPadraoDoCenario(o.valor));
  }
});

test('mesma seed repete a jogada e outra seed muda', () => {
  const a = jogar({ cenario: 'partida', seed: 42, duracao: 60 });
  const b = jogar({ cenario: 'partida', seed: 42, duracao: 60 });
  const c = jogar({ cenario: 'partida', seed: 43, duracao: 60 });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(SEED_PADRAO, 42);
});
