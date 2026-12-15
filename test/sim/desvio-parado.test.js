// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { criarJogador, passoJogadores } from '../../src/sim/jogador.js';
import { caminhoSemTravar } from '../../src/sim/ia/escanteio.js';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';

/** Longe do alvo (> 0,5 m) depois de 15 s de bola parada no alto, partindo de `inicio` s de jogo. */
function longeDoAlvo(inicio) {
  const { sim, interno } = criarNucleoBolaSolta({ casa: criarEsquema('4-3-3'), visitante: retranca541(), seed: 42, duracao: 300 });
  sim.avancar(inicio);
  for (let i = 0; i < 15 * 60; i++) {
    const dono = sim.estado().bola.dono;
    if (dono) interno.registrarChute({ de: dono, xDest: 60, yDest: 30 });
    Object.assign(interno.bola, { x: 60, y: 30, z: 3, vx: 0, vy: 0, vz: 0 });
    sim.passo();
  }
  const e = sim.estado();
  const perto = (p) => Math.hypot(p.x - e.bola.x, p.y - e.bola.y) < 3;
  return e.jogadores
    .filter((j) => !(j.estado === 'disputando' || perto(j.alvo) || perto(j)))
    .filter((j) => Math.hypot(j.x - j.alvo.x, j.y - j.alvo.y) >= 0.5)
    .map((j) => `${j.id} (${j.estado}) a ${Math.hypot(j.x - j.alvo.x, j.y - j.alvo.y).toFixed(2)} m`);
}

// B38: a condução sem avanço muda a trajetória: só 75, 95, 100 e 110 s convergem (antes 60 a 90 s).
// B39 (D35, escanteio sai do jogo) mudou a trajetória: de 55 a 140 s (de 5 em 5) convergem 65, 70, 80, 90, 95, 100, 105, 120 e 140 s; entram todos os de 60 a 110 s.
// B40 (D38) mudou a trajetória: entre 50 e 120 s (de 5 em 5 até 105, depois 110 e 120) só 70, 80, 85, 95, 105, 110 e 120 s convergem.
// B43 (D41, condução em velocidade) mudou a trajetória: entre 50 e 140 s (de 5 em 5) só 55, 60, 85, 115, 125, 130, 135 e 140 s convergem; ficam os sete primeiros.
for (const inicio of [55, 60, 85, 115, 125, 130, 135]) {
  test(`convergência da seed 42 saindo de ${inicio} s: ninguém longe do alvo`, () => {
    assert.deepEqual(longeDoAlvo(inicio), []);
  });
}

test('cenário: companheiro parado no alvo e outro atrás dele: quem vem de trás contorna e chega ao alvo', () => {
  // Parado em (40, 20) está no próprio alvo; o de trás vai para (44, 20), com o parado exatamente no caminho.
  const parado = criarJogador({ x: 40, y: 20, velMax: 8.5, aceleracao: 3.5 });
  const alvo = { x: 44, y: 20 };
  const outro = criarJogador({ x: 32, y: 20, velMax: 8.5, aceleracao: 3.5 });
  for (let i = 0; i < 20 * 60; i++) {
    const caminho = caminhoSemTravar({ x: outro.x, y: outro.y }, alvo, [{ x: parado.x, y: parado.y }]);
    passoJogadores([parado, outro], [{ x: 40, y: 20 }, { x: caminho.x, y: caminho.y }], 1 / 60, [false, caminho.desvio]);
  }
  assert.ok(Math.hypot(outro.x - alvo.x, outro.y - alvo.y) < 0.5, `parou em (${outro.x.toFixed(1)}; ${outro.y.toFixed(1)})`);
  assert.ok(Math.hypot(parado.x - 40, parado.y - 20) < 0.5, 'o parado não foi empurrado');
});

test('tiro de meta (12 seeds): o goleiro que cobra não sai da grande área empurrado por zagueiro antes do toque', () => {
  const L = CAMPO.comprimento;
  for (let seed = 1; seed <= 12; seed++) {
    const { sim, interno } = criarNucleoBolaSolta({ casa: criarEsquema('4-3-3'), visitante: retranca541(), seed, duracao: 300 });
    interno.registrarToque('casa-9');
    Object.assign(interno.bola, { x: 102, y: 34, z: 3, vx: 25, vy: 0, vz: 0 });
    for (let i = 0; i < 600 && sim.estado().fase !== 'tiro_meta'; i++) sim.passo();
    assert.equal(sim.estado().fase, 'tiro_meta', `seed ${seed}`);
    for (let i = 0; i < 120 && sim.estado().fase === 'tiro_meta'; i++) {
      sim.passo();
      const gk = sim.estado().jogadores.find((j) => j.time === 'visitante' && j.funcao === 'goleiro');
      assert.ok(gk.x >= L - CAMPO.areaGrandeProfundidade && gk.y >= 34 - CAMPO.areaGrandeLargura / 2 && gk.y <= 34 + CAMPO.areaGrandeLargura / 2, `seed ${seed}: goleiro fora da área em (${gk.x.toFixed(1)}; ${gk.y.toFixed(1)})`);
    }
  }
});
