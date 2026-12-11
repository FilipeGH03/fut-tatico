// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarNucleoSimulacao, criarSimulacao } from '../../src/sim/simulacao.js';

const FASES_SAIDA = ['lateral', 'escanteio', 'tiro_meta'];

test('B23: portador de linha conduzindo rumo a lateral para antes de a bola cruzar a linha', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: criarEsquema('4-4-2'), cenario: 'ataque_posicional', seed: 7, duracao: 60 });
  sim.avancar(0.1);
  let testou = false;
  for (let i = 0; i < 60 * 40 && !sim.terminou(); i++) {
    sim.passo();
    const e = sim.estado();
    if (e.fase !== 'jogo' && e.fase !== 'saida') break;
    if (e.bola.dono !== null) {
      assert.ok(e.bola.y > 0 && e.bola.y < CAMPO.largura, `t=${e.t}: bola cruzou a lateral com o dono ${e.bola.dono}`);
      testou = true;
    }
  }
  assert.ok(testou);
});

test('B23: 12 seeds x 300 s: nenhuma saida causada so pela conducao do portador, sem disputa', () => {
  let saidasPorConducao = 0;
  let partidas = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed, duracao: 300 });
    let faseAntes = sim.estado().fase;
    let donoAntes = sim.estado().bola.dono;
    while (!sim.terminou()) {
      sim.passo();
      const e = sim.estado();
      if (donoAntes !== null && faseAntes === 'jogo' && FASES_SAIDA.includes(e.fase)) {
        // O dono ainda tinha a bola no passo anterior e a bola saiu: so conta se ninguem a disputava de perto.
        const dono = e.jogadores.find((j) => j.id === donoAntes);
        const perto = e.jogadores.some((j) => j.time !== dono?.time && Math.hypot(j.x - (dono?.x ?? 0), j.y - (dono?.y ?? 0)) < 2);
        if (!perto && e.bola.dono === null && (e.bola.x <= 0.2 || e.bola.x >= CAMPO.comprimento - 0.2 || e.bola.y <= 0.2 || e.bola.y >= CAMPO.largura - 0.2)) {
          // Bola foi para fora com o dono do passo anterior: so e valido se ele nao a conduziu (chute/passe tem toque).
          const evs = sim.eventos();
          const ult = evs.filter((x) => x.tipo === 'passe' || x.tipo === 'chute').pop();
          if (!ult || ult.t < e.t - 0.1) saidasPorConducao += 1;
        }
      }
      faseAntes = e.fase;
      donoAntes = e.bola.dono;
    }
    partidas += 1;
  }
  assert.equal(partidas, 12);
  assert.equal(saidasPorConducao, 0);
});

test('B23: jogador de linha com a bola correndo para a lateral e contido antes da linha (nucleo)', () => {
  const { sim, interno } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: 'ataque_posicional', seed: 7, duracao: 20 });
  const id = 'casa-8';
  const c = interno.corpo(id);
  c.x = 52;
  c.y = CAMPO.largura - 1.5;
  c.vx = 0;
  c.vy = 8;
  interno.bola.x = c.x;
  interno.bola.y = c.y;
  interno.dominar(id);
  for (let i = 0; i < 30; i++) {
    sim.passo();
    const b = sim.estado().bola;
    if (b.dono !== id) break;
    assert.ok(b.y < CAMPO.largura, `passo ${i}: bola cruzou a lateral conduzida (y=${b.y})`);
  }
  assert.ok(sim.estado().fase !== 'lateral', 'nao deve virar lateral por conducao');
});
