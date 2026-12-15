import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALCANCE_PRESSAO_GANHO,
  ALCANCE_PRESSAO_MIN,
  alcancePressao,
  aoAlcance,
  escolherPressionadores,
  ordensDefensivas,
  quantosPressionam,
} from '../../src/sim/ia/marcacao.js';
import {  } from '../../src/sim/ia/posicionamento.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';
import { criarEsquema, paraMetros } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { alvosComSaida } from '../fixtures/alvos.js';

/** D18: alcance da pressão. */

const EPS = 1e-9;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pressionando = (ordens) => [...ordens].filter(([, o]) => o.estado === 'pressionando').map(([n]) => n);

/** Casa 4-4-2 defendendo; corpos e alvos de posicionamento na foto de defesa. */
function entradaCasa(ajuste = () => {}) {
  const esquema = criarEsquema('4-4-2');
  ajuste(esquema);
  const jogadores = esquema.jogadores.map((j) => ({ num: j.id, ...paraMetros(j.posicoes.defesa, 'casa') }));
  const base = new Map(jogadores.map((j) => [j.num, { x: j.x, y: j.y }]));
  return { esquema, time: 'casa', jogadores, adversarios: [], base, portador: null };
}

// ---------------------------------------------------------------- funções puras

test('alcancePressao: R = 8 + 32 * pressao (0 -> 8 m, 0,3 -> ~18 m, 0,5 -> 24 m, 1 -> 40 m)', () => {
  assert.equal(ALCANCE_PRESSAO_MIN, 8);
  assert.equal(ALCANCE_PRESSAO_GANHO, 32);
  assert.equal(alcancePressao(0), 8);
  assert.ok(Math.abs(alcancePressao(0.3) - 17.6) < EPS);
  assert.equal(alcancePressao(0.5), 24);
  assert.equal(alcancePressao(1), 40);
});

test('aoAlcance: na borda do alcance ainda conta; alem dele ou sem alvo de posicionamento fica de fora; ordem mantida', () => {
  const portador = { x: 50, y: 34 };
  const base = new Map([
    [2, { x: 42, y: 34 }], // 8 m
    [3, { x: 42 - 1e-6, y: 34 }], // pouco além de 8 m
    [4, { x: 50, y: 30 }], // 4 m
  ]);
  // Os corpos não importam: vale o alvo de posicionamento.
  const cand = [
    { num: 4, x: 0, y: 0 },
    { num: 3, x: 50, y: 34 },
    { num: 2, x: 100, y: 60 },
    { num: 5, x: 50, y: 34 }, // sem alvo
  ];
  assert.deepEqual(aoAlcance(cand, base, portador, 0).map((c) => c.num), [4, 2]);
  assert.deepEqual(aoAlcance(cand, base, portador, 0.01).map((c) => c.num), [4, 3, 2]);
  assert.deepEqual(aoAlcance([], base, portador, 1), []);
});

test('ordensDefensivas: o mais proximo fora do alcance nao pressiona; pressiona o mais proximo entre os que alcancam', () => {
  const e = entradaCasa((s) => {
    s.time.pressao = 0; // alcance 8 m
    for (const j of s.jogadores) j.marcacao = { tipo: 'zona', raio: 3 };
  });
  const b6 = e.base.get(6);
  const portador = { num: 9, x: b6.x + 6, y: b6.y };
  // O 2 está colado no portador, mas o alvo dele fica a mais de 8 m: quem pressiona é o 6.
  const jogadores = e.jogadores.map((j) => (j.num === 2 ? { num: 2, x: portador.x + 1, y: portador.y } : j));
  assert.ok(dist(e.base.get(2), portador) > 8);
  const o = ordensDefensivas({ ...e, jogadores, adversarios: [portador], portador });
  assert.deepEqual(pressionando(o), [6]);
  assert.notEqual(o.get(2)?.estado, 'pressionando');
});

test('ordensDefensivas: ninguem ao alcance -> ninguem pressiona, ninguem cobre, e o portador nao e marcado por zona (D20)', () => {
  const e = entradaCasa((s) => {
    s.time.pressao = 0;
    s.jogadores.find((j) => j.id === 7).cobre = 6;
    for (const j of s.jogadores) j.marcacao = { tipo: 'zona', raio: 12 };
  });
  const b6 = e.base.get(6);
  // A 10 m do alvo do 6 (dentro da zona dele, fora do alcance de 8 m) e longe dos outros alvos.
  const portador = { num: 9, x: b6.x + 10, y: b6.y };
  for (const [num, b] of e.base) if (num !== 1) assert.ok(dist(b, portador) > 8, `alvo do ${num}`);
  const o = ordensDefensivas({ ...e, adversarios: [portador], portador });
  assert.deepEqual(pressionando(o), []);
  assert.equal([...o.values()].filter((v) => v.estado === 'cobrindo').length, 0);
  assert.equal(o.size, 0, 'D20: o portador fora do alcance fica fora das zonas');

  // Com alcance (pressão 0,3: ~17,6 m) o mesmo portador é pressionado e sai das zonas.
  e.esquema.time.pressao = 0.3;
  const o2 = ordensDefensivas({ ...e, adversarios: [portador], portador });
  assert.equal(pressionando(o2).length, 1);
  assert.equal([...o2.values()].filter((v) => v.estado === 'marcando').length, 0);
});

test('ordensDefensivas: com pressao >= 0,7 e um so ao alcance, so ele pressiona', () => {
  const e = entradaCasa((s) => {
    s.time.pressao = 0.7; // alcance 30,4 m
  });
  // Portador no campo adversário: só o alvo de um dos atacantes alcança.
  const portador = { num: 2, x: 85, y: 50 };
  const alcancam = [...e.base].filter(([num, b]) => num !== 1 && dist(b, portador) <= alcancePressao(0.7));
  assert.equal(alcancam.length, 1, JSON.stringify(alcancam));
  const o = ordensDefensivas({ ...e, adversarios: [portador], portador });
  assert.deepEqual(pressionando(o), [alcancam[0][0]]);
});

test('ordensDefensivas (fuzz): quem pressiona tem o portador ao alcance do seu alvo e e o mais proximo entre os que alcancam', () => {
  const rnd = criarAleatorio(18);
  let semNinguem = 0;
  let algum = 0;
  for (let k = 0; k < 400; k++) {
    const pressao = [0, 0.3, 0.5, 0.69, 0.7, 1][k % 6];
    const e = entradaCasa((s) => {
      s.time.pressao = pressao;
    });
    const jogadores = e.jogadores.map((j) => ({ num: j.num, x: rnd.entre(0, 105), y: rnd.entre(0, 68) }));
    const base = new Map(e.jogadores.map((j) => [j.num, { x: rnd.entre(0, 105), y: rnd.entre(0, 68) }]));
    const portador = { num: 9, x: rnd.entre(0, 105), y: rnd.entre(0, 68) };
    const o = ordensDefensivas({ ...e, jogadores, base, adversarios: [portador], portador });
    const linha = jogadores.filter((j) => j.num !== 1);
    const esperado = escolherPressionadores(aoAlcance(linha, base, portador, pressao), portador, pressao);
    const p = pressionando(o);
    assert.deepEqual(p.sort(), [...esperado].sort());
    assert.ok(p.length <= quantosPressionam(pressao));
    for (const n of p) assert.ok(dist(base.get(n), portador) <= alcancePressao(pressao) + EPS);
    if (p.length === 0) semNinguem++;
    else algum++;
  }
  assert.ok(semNinguem > 20 && algum > 20, `${semNinguem} sem pressao, ${algum} com`);
});

// ---------------------------------------------------------------- na simulação

/**
 * A casa sai jogando: o zagueiro da casa com a bola preso em (12, 24); o
 * visitante (`visitante`) defende. Devolve os snapshots de cada passo de IA.
 */
function saidaDeBola(visitante, seed, segundos) {
  const casa = criarEsquema('4-4-2');
  for (const j of casa.jogadores) j.atributos.controle = 1;
  for (const j of visitante.jogadores) j.atributos.desarme = 0;
  // Sem saída de bola (D25 recolocaria o visitante no próprio campo): o início supõe os dois times na foto de defesa.
  const { sim, interno } = criarNucleoBolaSolta({ casa, visitante, seed, duracao: 300 });
  const id = `casa-${casa.jogadores.find((j) => j.funcao === 'zagueiro').id}`;
  const prender = () => Object.assign(interno.corpo(id), { x: 12, y: 24, vx: 0, vy: 0 });
  prender();
  interno.dominar(id);
  const snaps = [];
  for (let i = 0; i < segundos * 60; i++) {
    prender();
    // O zagueiro segura a bola (B8 passaria depois de TEMPO_MIN_POSSE): renova o domínio enquanto ela é dele.
    if (sim.estado().bola.dono === id) interno.dominar(id);
    sim.passo();
    const e = sim.estado();
    if (Math.round(e.t * 60) % 6 === 0) snaps.push(e);
  }
  return { id, snaps };
}

test('Retranca 5-4-1: nao manda defensor ao campo adversario atras do zagueiro com a bola', () => {
  for (const seed of [1, 2, 3]) {
    const { id, snaps } = saidaDeBola(ESQUEMAS_PRONTOS.retranca541(), seed, 8);
    let conferidos = 0;
    for (const e of snaps) {
      if (e.bola.dono !== id) continue;
      conferidos++;
      const visitantes = e.jogadores.filter((j) => j.time === 'visitante');
      assert.equal(visitantes.filter((j) => j.estado === 'pressionando').length, 0, `t=${e.t}`);
      for (const j of visitantes) {
        assert.ok(dist(j, { x: 12, y: 24 }) > 25, `t=${e.t} ${j.id} a ${dist(j, { x: 12, y: 24 }).toFixed(1)} m do zagueiro`);
        assert.ok(j.x > 40, `t=${e.t} ${j.id} em x=${j.x.toFixed(1)}`);
      }
    }
    assert.ok(conferidos > 60, `so ${conferidos} decisoes com o zagueiro na bola`);
  }
});

test('Pressao alta 4-4-2: pressiona a saida de bola (dois pressionadores que chegam no zagueiro)', () => {
  for (const seed of [1, 2, 3]) {
    const { id, snaps } = saidaDeBola(ESQUEMAS_PRONTOS.pressaoAlta442(), seed, 3);
    const primeira = snaps[0];
    assert.equal(primeira.bola.dono, id);
    const p = primeira.jogadores.filter((j) => j.estado === 'pressionando');
    assert.equal(p.length, 2, `seed ${seed}`);
    for (const j of p) {
      assert.equal(j.time, 'visitante');
      assert.ok(dist(j.alvo, primeira.bola) < EPS, 'alvo de quem pressiona = portador');
    }
    const perto = snaps.some((e) => e.jogadores.some((j) => j.estado === 'pressionando' && dist(j, { x: 12, y: 24 }) < 3));
    assert.ok(perto, `seed ${seed}: ninguem chegou a 3 m do zagueiro em 3 s`);
  }
});

/** Distância do portador ao alvo de posicionamento do jogador (o menor entre as fases em que o time pode defender). */
function distanciaAoAlvo(esquema, time, num, bola, portador) {
  return Math.min(
    ...['defesa', 'transicao'].map((fase) => dist(alvosComSaida(esquema, time, fase, bola).get(num), portador)),
  );
}

test('partida corrida: quem pressiona tem o portador a ate 8 + 32*pressao m do alvo; com pressao 0 ninguem sai mais de 8 m', () => {
  for (const pressao of [0, 0.3, 0.8]) {
    const casa = ESQUEMAS_PRONTOS.posse433();
    const visitante = ESQUEMAS_PRONTOS.pressaoAlta442();
    casa.time.pressao = pressao;
    visitante.time.pressao = pressao;
    const esquemas = { casa, visitante };
    const { sim } = criarNucleoSimulacao({ casa, visitante, seed: 4, duracao: 120 });
    sim.avancar(120);
    const alcance = alcancePressao(pressao);
    let pressoes = 0;
    for (const s of sim.historico()) {
      const p = s.jogadores.filter((j) => j.estado === 'pressionando');
      if (p.length === 0) continue;
      const port = s.jogadores.find((j) => j.id === s.bola.dono);
      assert.ok(p.length <= quantosPressionam(pressao), `t=${s.t}`);
      for (const j of p) {
        assert.notEqual(j.time, port.time);
        const d = distanciaAoAlvo(esquemas[j.time], j.time, j.num, s.bola, port);
        assert.ok(d <= alcance + EPS, `pressao ${pressao} t=${s.t} ${j.id}: portador a ${d.toFixed(2)} m do alvo`);
        pressoes++;
      }
    }
    assert.ok(pressoes > (pressao === 0 ? 0 : 20), `pressao ${pressao}: so ${pressoes} pressoes`);
  }
});
