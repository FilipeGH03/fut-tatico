import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarAnalise, criarOverlays, alternarOverlay, recorteAte, linhasEstatisticas, legendaOverlays, timeQueAtaca } from '../../src/ui/overlays.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';

const sim = () => criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: criarEsquema('4-3-3'), seed: 7, duracao: 20 });

test('recorteAte: listas vazias e instante negativo devolvem vazio', () => {
  assert.deepEqual(recorteAte([], [], 5), { eventos: [], historico: [] });
  const s = sim();
  s.avancar(2);
  assert.equal(recorteAte(s.eventos(), s.historico(), -1).historico.length, 0);
});

test('replay: estatísticas nunca diminuem ao andar a linha do tempo para frente', () => {
  const s = sim();
  s.avancar(20);
  const a = criarAnalise();
  const h = s.historico();
  let anterior = 0;
  for (const i of [0, 10, 50, 100, h.length - 1]) {
    const e = a.estatisticas(s, h[i]);
    const total = e.casa.recuperacoes + e.visitante.recuperacoes;
    assert.ok(total >= anterior);
    anterior = total;
  }
});

test('overlays ligados com a partida terminada no último snapshot não lançam', () => {
  const s = sim();
  s.avancar(20);
  const h = s.historico();
  let ativos = criarOverlays();
  for (const id of ['rede', 'cobertura', 'linhas', 'buracos']) ativos = alternarOverlay(ativos, id);
  const d = criarAnalise().overlays(s, h[h.length - 1], ativos);
  assert.ok(d.cobertura && d.rede);
  assert.ok(legendaOverlays(ativos, d, true).length >= 1);
});

test('linhasEstatisticas(null) é vazio; timeQueAtaca sem posse nem dono é null', () => {
  assert.deepEqual(linhasEstatisticas(null), []);
  const e = sim().estado();
  assert.equal(timeQueAtaca({ ...e, posse: null, bola: { ...e.bola, dono: null } }), null);
});
