import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { DURACAO_TRANSICAO, PISO_RECUO, limiteAtrasDaBola, quantosDeSaida } from '../../src/sim/ia/posicionamento.js';

/** B33 (testador): D31 e D32 numa partida corrida (bola rolando, sem prender o portador). */

const L = CAMPO.comprimento;
const doGol = (x, time) => (time === 'casa' ? x : L - x);
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/**
 * Roda 300 s com o time `defende` com o esquema `defensor` contra um 4-3-3 e devolve os
 * snapshots (a cada passo de IA) em que ele defende de verdade: a bola e do adversario,
 * ha mais de DURACAO_TRANSICAO + 0,5 s desde que ele a perdeu, e a bola esta no campo dele.
 */
function defesasDaPartida(defensor, defende, seed) {
  const outro = criarEsquema('4-3-3');
  const esquemas = defende === 'casa' ? { casa: defensor, visitante: outro } : { casa: outro, visitante: defensor };
  const sim = criarSimulacao({ ...esquemas, cenario: 'partida', seed, duracao: 300 });
  const ataca = defende === 'casa' ? 'visitante' : 'casa';
  const snaps = [];
  let desde = null; // t em que o adversario passou a ter a bola
  for (let i = 0; i < 300 * 60; i++) {
    sim.passo();
    if (i % 6 !== 5) continue;
    const e = sim.estado();
    // B43 (D41): no toque curto da condução em velocidade a bola está sem dono, mas a posse segue com o time que ataca.
    const adversarioComBola = e.fase === 'jogo' && e.posse === ataca;
    if (!adversarioComBola) {
      desde = null;
      continue;
    }
    if (desde === null) desde = e.t;
    if (e.t - desde >= DURACAO_TRANSICAO + 0.5 && doGol(e.bola.x, defende) < L / 2) snaps.push(e);
  }
  return snaps;
}

function aFrente(e, time) {
  const bx = doGol(e.bola.x, time);
  return e.jogadores.filter((j) => j.time === time && j.funcao !== 'goleiro' && doGol(j.alvo.x, time) > limiteAtrasDaBola(bx) + 1e-6);
}

test('Retranca 5-4-1 em partida corrida (seeds 1 a 12, 300 s): bola no campo dela e na defesa, no maximo 1 de linha a frente da bola fora quem pressiona (ou vai na bola solta do toque, D36)', () => {
  let conferidos = 0;
  for (const defende of ['casa', 'visitante']) {
    for (const seed of SEEDS) {
      for (const e of defesasDaPartida(ESQUEMAS_PRONTOS.retranca541(), defende, seed)) {
        conferidos++;
        const frente = aFrente(e, defende).filter((j) => j.estado !== 'pressionando' && j.estado !== 'disputando');
        assert.ok(frente.length <= 1, `${defende} seed ${seed} t=${e.t}: ${frente.map((j) => `${j.id} ${j.estado}`).join(', ')}`);
      }
    }
  }
  assert.ok(conferidos > 100, `so ${conferidos} decisoes conferidas`);
});

test('Pressao alta 4-4-2 em partida corrida (seeds 1 a 12): fora quem pressiona, no maximo N = 1 de linha a frente da bola', () => {
  const defensor = ESQUEMAS_PRONTOS.pressaoAlta442();
  const atacantes = defensor.jogadores.filter((j) => ['atacante', 'ponta'].includes(j.funcao)).length;
  const n = quantosDeSaida(defensor.time.compactacao, defensor.time.alturaLinha, atacantes);
  assert.equal(n, 1);
  let conferidos = 0;
  for (const defende of ['casa', 'visitante']) {
    for (const seed of SEEDS) {
      for (const e of defesasDaPartida(ESQUEMAS_PRONTOS.pressaoAlta442(), defende, seed)) {
        conferidos++;
        const frente = aFrente(e, defende).filter((j) => j.estado !== 'pressionando' && j.estado !== 'disputando');
        assert.ok(frente.length <= n, `${defende} seed ${seed} t=${e.t}: ${frente.map((j) => `${j.id} ${j.estado}`).join(', ')}`);
      }
    }
  }
  assert.ok(conferidos > 100, `so ${conferidos} decisoes conferidas`);
});

test('D32 em partida corrida: nenhum alvo de jogador de linha da Retranca fica a menos de PISO_RECUO da propria linha de fundo quando defende', () => {
  let conferidos = 0;
  // B43 (D41): só com o portador na bola (a posse do toque curto tem a bola solta; com ela solta perto da linha de fundo a zona de
  // marcação segue a bola e o piso da D32 só limita o recuo, não levanta o alvo) e nas 12 seeds, para manter o número de alvos.
  for (const seed of SEEDS) {
    for (const e of defesasDaPartida(ESQUEMAS_PRONTOS.retranca541(), 'casa', seed).filter((s) => s.bola.dono !== null)) {
      for (const j of e.jogadores.filter((p) => p.time === 'casa' && p.funcao !== 'goleiro')) {
        conferidos++;
        assert.ok(j.alvo.x >= PISO_RECUO - 1e-6 || j.estado === 'pressionando' || j.estado === 'disputando', `seed ${seed} t=${e.t} ${j.id} alvo x ${j.alvo.x}`);
      }
    }
  }
  assert.ok(conferidos > 500, `so ${conferidos} alvos`);
});

test('partida corrida com D31 e deterministica: mesma seed, mesmos snapshots de defesa', () => {
  const a = defesasDaPartida(ESQUEMAS_PRONTOS.retranca541(), 'casa', 5);
  const b = defesasDaPartida(ESQUEMAS_PRONTOS.retranca541(), 'casa', 5);
  assert.deepEqual(a, b);
});
