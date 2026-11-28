import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alvosDoTime, atualizarMemoriaFases, criarMemoriaFases, faseDoTime } from '../../src/sim/ia/posicionamento.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';

const L = CAMPO.comprimento;
const W = CAMPO.largura;
const FASES = ['ataque', 'defesa', 'transicao'];

test('alvosDoTime e funcao pura: nao muta o esquema e repete o resultado', () => {
  const e = criarEsquema('4-3-3');
  const antes = JSON.stringify(e);
  const bola = { x: 33, y: 12 };
  const a = alvosDoTime(e, 'casa', 'defesa', bola);
  const b = alvosDoTime(e, 'casa', 'defesa', bola);
  assert.equal(JSON.stringify(e), antes);
  assert.deepEqual([...a], [...b]);
  assert.deepEqual(bola, { x: 33, y: 12 });
});

test('simetria: o visitante e o espelho (180 graus) da casa para a bola espelhada, nas tres fases', () => {
  const e = criarEsquema('4-2-3-1');
  Object.assign(e.time, { compactacao: 0.6, largura: 0.3, alturaLinha: 0.7 });
  const bola = { x: 21, y: 50 };
  for (const fase of FASES) {
    const c = alvosDoTime(e, 'casa', fase, bola);
    const v = alvosDoTime(e, 'visitante', fase, { x: L - bola.x, y: W - bola.y });
    for (const j of e.jogadores) {
      assert.ok(Math.abs(c.get(j.id).x - (L - v.get(j.id).x)) < 1e-9, `${fase} x ${j.id}`);
      assert.ok(Math.abs(c.get(j.id).y - (W - v.get(j.id).y)) < 1e-9, `${fase} y ${j.id}`);
    }
  }
});

test('memoria de fases: bola solta no inicio nao inventa posse; time sem perda nunca volta para transicao sozinho', () => {
  const m = criarMemoriaFases();
  atualizarMemoriaFases(m, null, 5);
  assert.equal(faseDoTime(m, 'casa', 5), 'transicao');
  atualizarMemoriaFases(m, 'visitante', 6);
  assert.equal(faseDoTime(m, 'visitante', 1000), 'ataque');
  assert.equal(faseDoTime(m, 'casa', 1000), 'defesa');
});

test('simulacao com a IA nova e deterministica bit a bit (mesma seed) e muda com outra entrada de esquema', () => {
  const rodar = (casa) => {
    const sim = criarSimulacao({ casa, visitante: ESQUEMAS_PRONTOS.retranca541(), seed: 7, duracao: 40 });
    sim.avancar(40);
    return JSON.stringify([sim.historico(), sim.eventos()]);
  };
  const a = rodar(ESQUEMAS_PRONTOS.posse433());
  assert.equal(rodar(ESQUEMAS_PRONTOS.posse433()), a);
  assert.notEqual(rodar(ESQUEMAS_PRONTOS.pressaoAlta442()), a);
});

test('simulacao: nos passos de IA cada nao-dono tem o alvo de uma das tres fases (partida de 120 s, formacoes diferentes)', () => {
  const casa = criarEsquema('3-5-2');
  const visitante = criarEsquema('5-4-1');
  const sim = criarSimulacao({ casa, visitante, seed: 2, duracao: 120 });
  sim.avancar(120);
  const esquemas = { casa, visitante };
  let conferidos = 0;
  for (const s of sim.historico()) {
    // Snapshots a 10 Hz coincidem com os passos de IA (a cada 6 passos).
    if (s.fase === 'fim') continue;
    for (const lado of ['casa', 'visitante']) {
      const opcoes = FASES.map((f) => alvosDoTime(esquemas[lado], lado, f, s.bola));
      for (const j of s.jogadores) {
        if (j.time !== lado || ['reposicao', 'com_bola', 'disputando'].includes(j.estado)) continue;
        // O alvo foi decidido com a bola de até 0,1 s atrás: tolera o deslize de 1 tick.
        const perto = opcoes.some((o) => Math.hypot(o.get(j.num).x - j.alvo.x, o.get(j.num).y - j.alvo.y) < 3);
        assert.ok(perto, `${j.id} t=${s.t} alvo ${j.alvo.x},${j.alvo.y} nao bate com nenhuma fase`);
        conferidos++;
      }
    }
  }
  assert.ok(conferidos > 1000);
});

test('simulacao: sem ninguem com a bola (ainda sem IA com bola) todos ficam em transicao, nao em posicionando', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: criarEsquema('4-4-2'), seed: 1, duracao: 10 });
  sim.avancar(10);
  for (const s of sim.historico()) {
    // Depois do primeiro domínio (B7) alguém já teve a bola e as fases de ataque e defesa entram.
    if (s.bola.dono !== null) break;
    for (const j of s.jogadores) assert.ok(['transicao', 'reposicao', 'com_bola', 'disputando'].includes(j.estado), `${j.id} t=${s.t} ${j.estado}`);
  }
});
