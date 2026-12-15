import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alcancePressao, aoAlcance, ordensDefensivas, quantosPressionam } from '../../src/sim/ia/marcacao.js';
import {  } from '../../src/sim/ia/posicionamento.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema, paraMetros } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { alvosComSaida } from '../fixtures/alvos.js';

/** D18: bordas do alcance da pressao (testador). */

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pressionando = (ordens) => [...ordens].filter(([, o]) => o.estado === 'pressionando').map(([n]) => n);

function entrada(lado, pressao, ajuste = () => {}) {
  const esquema = criarEsquema('4-4-2');
  esquema.time.pressao = pressao;
  ajuste(esquema);
  const jogadores = esquema.jogadores.map((j) => ({ num: j.id, ...paraMetros(j.posicoes.defesa, lado) }));
  const base = new Map(jogadores.map((j) => [j.num, { x: j.x, y: j.y }]));
  return { esquema, time: lado, jogadores, adversarios: [], base, portador: null };
}

test('visitante defendendo: o alcance usa os alvos em metros do visitante (espelho da casa)', () => {
  for (const pressao of [0, 0.4, 1]) {
    const c = entrada('casa', pressao);
    const v = entrada('visitante', pressao);
    // Mesmo portador espelhado: mesmas ordens de pressão para os mesmos ids.
    const pc = { num: 9, x: 30, y: 20 };
    const pv = { num: 9, x: 105 - 30, y: 68 - 20 };
    const oc = ordensDefensivas({ ...c, adversarios: [pc], portador: pc });
    const ov = ordensDefensivas({ ...v, adversarios: [pv], portador: pv });
    assert.deepEqual(pressionando(ov).sort(), pressionando(oc).sort(), `pressao ${pressao}`);
  }
});

test('pressao 0,69 -> 1 pressionador; 0,7 -> 2 (quando 2 alcancam)', () => {
  assert.equal(quantosPressionam(0.69), 1);
  assert.equal(quantosPressionam(0.7), 2);
  const portador = { num: 9, x: 52, y: 34 };
  for (const [pressao, esperado] of [[0.69, 1], [0.7, 2]]) {
    const e = entrada('casa', pressao);
    const o = ordensDefensivas({ ...e, adversarios: [portador], portador });
    assert.equal(pressionando(o).length, esperado, `pressao ${pressao}`);
  }
});

test('marcador individual do portador fora do alcance segue marcacao; ao alcance pressiona (e deixa de marcar)', () => {
  const portador = { num: 9, x: 60, y: 34 };
  const fora = entrada('casa', 0, (s) => {
    for (const j of s.jogadores) j.marcacao = { tipo: 'zona', raio: 3 };
    s.jogadores.find((j) => j.id === 5).marcacao = { tipo: 'individual', alvo: 9 };
  });
  assert.ok(dist(fora.base.get(5), portador) > 8);
  const o = ordensDefensivas({ ...fora, adversarios: [portador], portador });
  assert.ok(!pressionando(o).includes(5));
  assert.equal(o.get(5)?.estado, 'marcando');

  const perto = entrada('casa', 1, (s) => {
    for (const j of s.jogadores) j.marcacao = { tipo: 'zona', raio: 3 };
    s.jogadores.find((j) => j.id === 5).marcacao = { tipo: 'individual', alvo: 9 };
  });
  const o2 = ordensDefensivas({ ...perto, adversarios: [portador], portador });
  assert.ok(pressionando(o2).length >= 1);
  for (const n of pressionando(o2)) assert.ok(dist(perto.base.get(n), portador) <= alcancePressao(1) + 1e-9);
});

test('alcance: entrada nao e mutada e a resposta e repetivel', () => {
  const e = entrada('casa', 0.5);
  const portador = { num: 9, x: 40, y: 30 };
  const antes = JSON.stringify({ ...e, base: [...e.base] });
  const a = ordensDefensivas({ ...e, adversarios: [portador], portador });
  const b = ordensDefensivas({ ...e, adversarios: [portador], portador });
  assert.equal(JSON.stringify({ ...e, base: [...e.base] }), antes);
  assert.deepEqual([...a], [...b]);
  const base = e.base;
  assert.deepEqual(aoAlcance(e.jogadores, base, portador, 0.5), aoAlcance(e.jogadores, base, portador, 0.5));
});

test('partida com cada formacao pronta de visitante e pressao 0..1: pressao so ao alcance e nunca mais que o permitido', () => {
  const prontos = Object.values(ESQUEMAS_PRONTOS);
  for (const [k, fab] of prontos.entries()) {
    const pressao = [0, 0.5, 1][k % 3];
    const casa = ESQUEMAS_PRONTOS.posse433();
    const visitante = fab();
    visitante.time.pressao = pressao;
    const sim = criarSimulacao({ casa, visitante, seed: 11 + k, duracao: 60 });
    sim.avancar(60);
    const alcance = alcancePressao(pressao);
    for (const s of sim.historico()) {
      const p = s.jogadores.filter((j) => j.estado === 'pressionando' && j.time === 'visitante');
      if (p.length === 0) continue;
      const port = s.jogadores.find((j) => j.id === s.bola.dono);
      assert.ok(port && port.time === 'casa', `t=${s.t}`);
      assert.ok(p.length <= quantosPressionam(pressao), `t=${s.t}`);
      for (const j of p) {
        const d = Math.min(
          ...['defesa', 'transicao'].map((f) => dist(alvosComSaida(visitante, 'visitante', f, s.bola).get(j.num), port)),
        );
        assert.ok(d <= alcance + 1e-9, `forma ${k} pressao ${pressao} t=${s.t} ${j.id}: ${d.toFixed(2)} m`);
      }
    }
  }
});
