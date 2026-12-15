import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import {  } from '../../src/sim/ia/posicionamento.js';
import {
  FOLGA_LINHA,
  MAX_ABRIDORES,
  RAIO_BUSCA,
  abrirLinhasDePasse,
  folgaDaLinha,
  linhaLivre,
  pontoDeLinhaLivre,
} from '../../src/sim/ia/linha-passe.js';
import { alvosComSaida } from '../fixtures/alvos.js';

/** B30 (testador): casos de borda de linha de passe, sem mexer no código de produção. */

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const dentroDoCampo = (p) => p.x >= 0 && p.x <= 105 && p.y >= 0 && p.y <= 68;

function J(num, funcao, x, y) {
  return { num, funcao, x, y };
}

// ------------------------------------------------------------------ geometria: bordas

test('folgaDaLinha: adversario colado no portador (ponta do segmento) zera a folga e fecha a linha', () => {
  const o = { x: 0, y: 0 };
  const p = { x: 10, y: 0 };
  assert.equal(folgaDaLinha(o, p, [{ x: 0, y: 0 }]), 0);
  assert.ok(!linhaLivre(o, p, [{ x: 0, y: 0 }]));
});

test('folgaDaLinha: adversario alem do ponto final (projecao cortada em 1) conta a distancia ate o ponto, nao a reta', () => {
  const o = { x: 0, y: 0 };
  const p = { x: 10, y: 0 };
  // Reta infinita daria 0 (x=15 esta sobre ela), mas o segmento acaba em x=10: a distancia e 5.
  assert.equal(folgaDaLinha(o, p, [{ x: 15, y: 0 }]), 5);
});

test('linhaLivre: segmento degenerado (origem igual ao ponto) usa a distancia dos adversarios a origem', () => {
  const o = { x: 30, y: 30 };
  assert.ok(linhaLivre(o, o, [{ x: 40, y: 30 }]));
  assert.ok(!linhaLivre(o, o, [{ x: 31, y: 30 }]));
});

// ------------------------------------------------------------------ pontoDeLinhaLivre: bordas

test('pontoDeLinhaLivre: alvo no canto do campo e linha cortada: ponto livre dentro do campo, a ate 10 m', () => {
  const portador = { x: 90, y: 60 };
  const alvo = { x: 104, y: 67 };
  const adversarios = [{ x: 97, y: 63.5 }];
  assert.ok(!linhaLivre(portador, alvo, adversarios));
  const p = pontoDeLinhaLivre(portador, alvo, adversarios);
  assert.ok(p, 'achou ponto');
  assert.ok(dentroDoCampo(p), `fora do campo: ${JSON.stringify(p)}`);
  assert.ok(folgaDaLinha(portador, p, adversarios) >= FOLGA_LINHA);
  assert.ok(dist(p, alvo) <= RAIO_BUSCA + 1e-9);
});

test('pontoDeLinhaLivre: portador ja em cima do alvo com adversario colado nele devolve null (nada livre)', () => {
  const alvo = { x: 70, y: 34 };
  assert.equal(pontoDeLinhaLivre(alvo, alvo, [{ x: 70.2, y: 34 }]), null);
});

test('pontoDeLinhaLivre: sem adversarios a linha ja e livre e o alvo volta igual', () => {
  const alvo = { x: 70, y: 34 };
  assert.deepEqual(pontoDeLinhaLivre({ x: 50, y: 34 }, alvo, []), alvo);
});

test('pontoDeLinhaLivre: a entrada nao e alterada (alvo, atual e anterior)', () => {
  const portador = { x: 50, y: 34 };
  const alvo = { x: 70, y: 34 };
  const atual = { x: 62, y: 40 };
  const anterior = { x: 68, y: 28 };
  const adv = [{ x: 60, y: 34 }];
  const antes = JSON.stringify([portador, alvo, atual, anterior, adv]);
  pontoDeLinhaLivre(portador, alvo, adv, atual, anterior);
  assert.equal(JSON.stringify([portador, alvo, atual, anterior, adv]), antes);
});

// ------------------------------------------------------------------ abrirLinhasDePasse: bordas

test('abrirLinhasDePasse: sem companheiros devolve mapa vazio, sem erro', () => {
  const r = abrirLinhasDePasse({
    portador: { x: 50, y: 34 },
    companheiros: [],
    adversarios: [{ x: 60, y: 34 }],
    linhaDefensiva: new Set(),
    alvos: new Map(),
  });
  assert.equal(r.size, 0);
});

test('abrirLinhasDePasse: sem adversarios nenhuma linha esta cortada, mapa vazio', () => {
  const r = abrirLinhasDePasse({
    portador: { x: 50, y: 34 },
    companheiros: [J(6, 'volante', 52, 26), J(7, 'meia', 48, 44)],
    adversarios: [],
    linhaDefensiva: new Set(),
    alvos: new Map([
      [6, { x: 72, y: 26 }],
      [7, { x: 68, y: 44 }],
    ]),
  });
  assert.equal(r.size, 0);
});

test('abrirLinhasDePasse: goleiro fica fora mesmo quando nao esta no conjunto da linha defensiva', () => {
  const ent = {
    portador: { x: 50, y: 34 },
    companheiros: [J(1, 'goleiro', 50, 36)],
    adversarios: [{ x: 50, y: 36.5 }], // corta a "linha" do goleiro ate o alvo
    linhaDefensiva: new Set(),
    alvos: new Map([[1, { x: 70, y: 36 }]]),
  };
  assert.equal(abrirLinhasDePasse(ent).size, 0);
});

test('abrirLinhasDePasse: linha cortada sem ponto livre possivel (adversario colado no portador) nao entra no mapa', () => {
  const ent = {
    portador: { x: 50, y: 34 },
    companheiros: [J(10, 'atacante', 60, 34)],
    adversarios: [{ x: 50.3, y: 34 }],
    linhaDefensiva: new Set(),
    alvos: new Map([[10, { x: 80, y: 34 }]]),
  };
  const r = abrirLinhasDePasse(ent);
  assert.ok(!r.has(10), 'sem ponto livre, o alvo de posicionamento continua');
});

test('abrirLinhasDePasse: histerese, repetir a decisao com o resultado anterior devolve os mesmos pontos', () => {
  const portador = { x: 50, y: 34 };
  const companheiros = [J(6, 'volante', 52, 26), J(7, 'meia', 48, 44), J(8, 'meia', 45, 20)];
  const alvos = new Map(companheiros.map((c) => [c.num, { x: c.x + 20, y: c.y }]));
  const adversarios = companheiros.map((c) => ({ x: (50 + c.x + 20) / 2, y: (34 + c.y) / 2 }));
  const base = { portador, companheiros, adversarios, linhaDefensiva: new Set(), alvos };
  const primeira = abrirLinhasDePasse(base);
  assert.ok(primeira.size > 0);
  const segunda = abrirLinhasDePasse({ ...base, anteriores: primeira });
  assert.deepEqual([...segunda], [...primeira]);
});

test('abrirLinhasDePasse: pontos devolvidos ficam no campo e a ate 10 m do alvo, mesmo com alvos nos cantos', () => {
  const portador = { x: 90, y: 34 };
  const companheiros = [J(9, 'ponta', 92, 64), J(11, 'ponta', 92, 4), J(10, 'atacante', 95, 34)];
  const alvos = new Map([
    [9, { x: 104, y: 66 }],
    [11, { x: 104, y: 2 }],
    [10, { x: 104, y: 34 }],
  ]);
  const adversarios = [{ x: 98, y: 65 }, { x: 98, y: 3 }, { x: 98, y: 34 }];
  const r = abrirLinhasDePasse({ portador, companheiros, adversarios, linhaDefensiva: new Set(), alvos });
  for (const [num, p] of r) {
    assert.ok(dentroDoCampo(p), `${num} fora do campo: ${JSON.stringify(p)}`);
    assert.ok(dist(p, alvos.get(num)) <= RAIO_BUSCA + 1e-9, `${num} longe do alvo`);
  }
  assert.ok(r.size <= MAX_ABRIDORES);
});

// ------------------------------------------------------------------ simulacao: bordas

/** Montagem igual a de linha-passe.test.js: casa 4-3-3 com a bola no 8 (55, 34), visitantes longe. */
function montar(colocar) {
  const casa = criarEsquema('4-3-3');
  const visitante = criarEsquema('4-4-2');
  const { sim, interno } = criarNucleoSimulacao({ casa, visitante, seed: 4, duracao: 60 });
  let ic = 0;
  let iv = 0;
  for (const j of sim.estado().jogadores) {
    let p = colocar[j.id];
    if (!p) {
      if (j.time === 'casa') p = [4 + 2 * ic++, 2];
      else {
        p = [96 + (iv % 4) * 2, 66 - Math.floor(iv / 4) * 2];
        iv++;
      }
    }
    Object.assign(interno.corpo(j.id), { x: p[0], y: p[1], vx: 0, vy: 0 });
  }
  const c = interno.corpo('casa-8');
  Object.assign(interno.bola, { x: c.x, y: c.y });
  interno.dominar('casa-8');
  return { sim, interno, casa };
}

test('simulacao: sem nenhuma linha cortada, nenhum companheiro muda de alvo (alvo = posicionamento)', () => {
  const casa = criarEsquema('4-3-3');
  const lugares = { 'casa-8': [55, 34], 'casa-10': [66, 34], 'casa-7': [52, 24], 'casa-9': [60, 28] };
  const { sim } = montar(lugares);
  sim.avancar(0.1);
  const e = sim.estado();
  assert.equal(e.fase, 'jogo');
  assert.equal(e.bola.dono, 'casa-8');
  const b = { x: e.bola.x, y: e.bola.y };
  const adversarios = e.jogadores.filter((j) => j.time === 'visitante');
  const portador = e.jogadores.find((j) => j.id === 'casa-8');
  const base = alvosComSaida(casa, 'casa', 'ataque', b, true);
  for (const num of [10, 7, 9]) {
    const j = e.jogadores.find((x) => x.id === `casa-${num}`);
    const alvo = base.get(num);
    if (linhaLivre(portador, alvo, adversarios)) {
      assert.ok(dist(j.alvo, alvo) < 1e-6, `casa-${num} mudou sem linha cortada`);
    }
  }
});

test('simulacao: estado() e uma copia, mexer nele nao muda a simulacao', () => {
  const { sim } = montar({ 'casa-8': [55, 34], 'casa-10': [66, 34] });
  sim.avancar(0.1);
  const antes = JSON.stringify(sim.estado());
  const copia = sim.estado();
  copia.jogadores[0].x = 999;
  copia.bola.x = -5;
  copia.jogadores[0].alvo && (copia.jogadores[0].alvo.x = 999);
  assert.equal(JSON.stringify(sim.estado()), antes);
});

test('simulacao: o historico de uma partida com linhas abertas nao tem NaN nem posicao fora do campo', () => {
  const sim = criarNucleoSimulacao({
    casa: criarEsquema('4-3-3'),
    visitante: criarEsquema('4-4-2'),
    // B34 mudou a trajetória: o corpo passa até 3 m da linha (margem D15) na maioria das seeds; entre as seeds 1 a 30 só 13, 15, 18, 19, 21 e 22 ficam a até 0,5 m dela.
    // B37 (D43) mudou a trajetória de novo: entre as seeds 1 a 40 só 2, 3, 5, 9, 15, 16, 17, 18, 23, 27, 31, 33 e 40 ficam dentro de 0,5 m da linha.
    // B40 (D38) mudou a trajetória de novo: entre as seeds 1 a 40 só 3, 4, 5, 7, 8, 10, 11, 12, 13, 18, 19, 20, 22, 27, 31, 32, 37 e 38 ficam dentro de 0,5 m da linha.
    seed: 3,
    duracao: 60,
  }).sim;
  while (!sim.terminou()) sim.passo();
  for (const e of sim.historico()) {
    for (const j of e.jogadores) {
      assert.ok(Number.isFinite(j.x) && Number.isFinite(j.y), `${j.id} com NaN`);
      assert.ok(j.alvo === undefined || (Number.isFinite(j.alvo.x) && Number.isFinite(j.alvo.y)), `${j.id} alvo com NaN`);
      assert.ok(j.x >= -0.5 && j.x <= 105.5 && j.y >= -0.5 && j.y <= 68.5, `${j.id} fora do campo: ${j.x}, ${j.y}`);
    }
  }
});
