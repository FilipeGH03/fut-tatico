import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { listarCenarios } from '../../src/sim/cenarios.js';
import { CAMPO, JOGADOR } from '../../src/nucleo/campo.js';
import { GANHO_FRENTE } from '../fixtures/progressao.js';

/** B42 (testador, D40, D44): casos de borda da progressão que o teste do executor não cobre. */

/** Mede os passes de um lado (casa ou visitante) numa partida 4-3-3 x 4-4-2, com `progressao` só nesse lado. */
function medirLado(lado, progressao, seed, duracao) {
  const casa = criarEsquema('4-3-3');
  const visitante = criarEsquema('4-4-2');
  (lado === 'casa' ? casa : visitante).time.progressao = progressao;
  const sim = criarSimulacao({ casa, visitante, cenario: 'partida', seed, duracao });
  while (!sim.terminou()) sim.passo();
  const m = { passes: 0, frente: 0, ganho: 0, impedimentos: 0 };
  for (const e of sim.eventos()) {
    if (e.tipo !== 'passe' || e.time !== lado) continue;
    // Ganho de x rumo ao gol de quem passa: a casa ataca para a direita, o visitante para a esquerda.
    const ganho = lado === 'casa' ? e.xDest - e.x : e.x - e.xDest;
    m.passes++;
    m.ganho += ganho;
    if (ganho >= GANHO_FRENTE) m.frente++;
    if (e.resultado === 'impedimento') m.impedimentos++;
  }
  return m;
}

function somar(lado, progressao, seeds, duracao) {
  const soma = { passes: 0, frente: 0, ganho: 0, impedimentos: 0 };
  for (const seed of seeds) {
    const m = medirLado(lado, progressao, seed, duracao);
    for (const k of Object.keys(soma)) soma[k] += m[k];
  }
  return soma;
}

test('simetria: progressao 1 só no visitante também sobe a fração de passes para frente e o ganho médio de x em 30%', () => {
  const seeds = [1, 2, 3, 4, 5, 6];
  const sem = somar('visitante', 0, seeds, 120);
  const com = somar('visitante', 1, seeds, 120);
  assert.ok(sem.passes > 50 && com.passes > 30, `passes ${sem.passes} e ${com.passes}`);
  const fracSem = sem.frente / sem.passes;
  const fracCom = com.frente / com.passes;
  const ganhoSem = sem.ganho / sem.passes;
  const ganhoCom = com.ganho / com.passes;
  assert.ok(fracCom >= 1.3 * fracSem, `fração para frente do visitante ${fracSem.toFixed(3)} -> ${fracCom.toFixed(3)}`);
  assert.ok(ganhoCom >= 1.3 * ganhoSem, `ganho médio de x do visitante ${ganhoSem.toFixed(2)} -> ${ganhoCom.toFixed(2)} m`);
  // D38 também vale para o visitante: impedimentos apitados não passam do dobro.
  assert.ok(com.impedimentos <= 2 * sem.impedimentos, `impedimentos apitados do visitante ${sem.impedimentos} -> ${com.impedimentos}`);
});

test('determinismo com progressao 1: mesma entrada gera o mesmo histórico e os mesmos eventos, bit a bit', () => {
  const rodar = () => {
    const casa = criarEsquema('4-3-3');
    const visitante = criarEsquema('4-4-2');
    casa.time.progressao = 1;
    visitante.time.progressao = 1;
    const sim = criarSimulacao({ casa, visitante, cenario: 'partida', seed: 7, duracao: 60 });
    while (!sim.terminou()) sim.passo();
    return JSON.stringify([sim.historico(), sim.eventos()]);
  };
  assert.equal(rodar(), rodar());
});

test('todos os cenários com progressao 1 nos dois times: sem erro, sem NaN, eventos em ordem de t e jogadores dentro da margem de 3 m', () => {
  const M = JOGADOR.margemCampo;
  const EPS = 1e-9;
  for (const cenario of listarCenarios()) {
    for (const seed of [1, 2]) {
      const casa = criarEsquema('4-3-3');
      const visitante = criarEsquema('4-4-2');
      casa.time.progressao = 1;
      visitante.time.progressao = 1;
      const sim = criarSimulacao({ casa, visitante, cenario: cenario.id, seed, duracao: 60 });
      let passos = 0;
      while (!sim.terminou()) {
        sim.passo();
        passos++;
        if (passos % 6 !== 0) continue;
        const estado = sim.estado();
        assert.ok(Number.isFinite(estado.bola.x) && Number.isFinite(estado.bola.y), `${cenario.id} ${seed}: bola não finita`);
        for (const j of estado.jogadores) {
          assert.ok(Number.isFinite(j.x) && Number.isFinite(j.y), `${cenario.id} ${seed}: ${j.id} não finito`);
          assert.ok(j.x >= -M - EPS && j.x <= CAMPO.comprimento + M + EPS, `${cenario.id} ${seed}: ${j.id} x=${j.x} fora da margem`);
          assert.ok(j.y >= -M - EPS && j.y <= CAMPO.largura + M + EPS, `${cenario.id} ${seed}: ${j.id} y=${j.y} fora da margem`);
        }
      }
      const eventos = sim.eventos();
      for (let i = 1; i < eventos.length; i++) {
        assert.ok(eventos[i].t >= eventos[i - 1].t, `${cenario.id} ${seed}: evento ${i} fora de ordem`);
      }
    }
  }
});
