import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { lancar } from '../../src/sim/bola.js';
import {
  ALCANCE_DEFESA,
  ALTURA_DEFESA,
  PROFUNDIDADE_MAX,
  PROFUNDIDADE_MIN,
  TEMPO_SEGURAR_GOLEIRO,
  espelhar,
  momentoDeDefender,
  naPropriaArea,
  pontoDeDefesa,
  posicaoGoleiro,
  probabilidadeDefesa,
  profundidadeGoleiro,
} from '../../src/sim/ia/goleiro.js';

const GY = CAMPO.largura / 2;
const goleiroDe = (e, time) => e.jogadores.find((j) => j.time === time && j.funcao === 'goleiro');

/** Esquema do visitante com o atributo `goleiro` pedido. */
function visitanteComGoleiro(valor) {
  const e = criarEsquema('4-4-2');
  e.jogadores.find((j) => j.funcao === 'goleiro').atributos.goleiro = valor;
  return e;
}

/** Um chute igual a cada vez: casa-9 a 20 m do gol visitante, 24 m/s, rasteiro, mirando y = `yAlvo`. */
function chute({ goleiro, seed, yAlvo = 36, v = 24, duracao = 20 }) {
  const { sim, interno } = criarNucleoSimulacao({
    casa: criarEsquema('4-3-3'),
    visitante: visitanteComGoleiro(goleiro),
    seed,
    duracao,
  });
  const c = interno.corpo('casa-9');
  c.x = 85;
  c.y = 34;
  interno.bola.x = 85;
  interno.bola.y = 34;
  lancar(interno.bola, v, 5, Math.atan2(yAlvo - 34, 105 - 85));
  interno.registrarChute({ de: 'casa-9', xDest: 105, yDest: yAlvo });
  return { sim, interno };
}

const resultadoDoChute = (sim) => sim.eventos().find((e) => e.tipo === 'chute').resultado;

// ---- posição ----

test('posicaoGoleiro: dentro da grande area e entre o gol e a bola (casa e visitante, bola em grade)', () => {
  for (const time of ['casa', 'visitante']) {
    for (let bx = 1; bx <= 104; bx += 7) {
      for (let by = 1; by <= 67; by += 6) {
        const bola = { x: bx, y: by };
        const p = posicaoGoleiro(time, bola);
        const q = espelhar(time, p);
        const b = espelhar(time, bola);
        assert.ok(naPropriaArea(time, p), `${time} bola ${bx},${by} fora da area: ${p.x},${p.y}`);
        assert.ok(Math.hypot(q.x, q.y - GY) <= Math.hypot(b.x, b.y - GY) + 1e-9);
      }
    }
  }
});

test('posicaoGoleiro: bola na frente do gol fica exatamente na linha bola-centro do gol, mais adiantado quanto mais longe a bola', () => {
  const perto = posicaoGoleiro('casa', { x: 10, y: 34 });
  const meio = posicaoGoleiro('casa', { x: 40, y: 34 });
  const longe = posicaoGoleiro('casa', { x: 100, y: 34 });
  assert.ok(perto.x < meio.x && meio.x <= longe.x + 1e-9);
  assert.ok(Math.abs(perto.y - 34) < 1e-9 && Math.abs(longe.y - 34) < 1e-9);
  assert.ok(Math.abs(longe.x - PROFUNDIDADE_MAX) < 1e-9);
  // bola em diagonal: o goleiro fica do mesmo lado da bola, sobre a reta
  const d = posicaoGoleiro('casa', { x: 30, y: 54 });
  assert.ok(d.y > 34);
  assert.ok(Math.abs((d.y - 34) / d.x - 20 / 30) < 1e-9);
  // colinear em toda a grade onde a area nao corta a posicao
  for (let bx = 20; bx <= 100; bx += 10) {
    for (let by = 14; by <= 54; by += 10) {
      const p = posicaoGoleiro('casa', { x: bx, y: by });
      const cruz = p.x * (by - GY) - (p.y - GY) * bx;
      assert.ok(Math.abs(cruz) < 1e-6, `bola ${bx},${by}`);
    }
  }
});

test('posicaoGoleiro: visitante e o espelho da casa; casos de borda continuam dentro da area', () => {
  const a = posicaoGoleiro('casa', { x: 30, y: 10 });
  const b = posicaoGoleiro('visitante', { x: 105 - 30, y: 68 - 10 });
  assert.ok(Math.abs(a.x - (105 - b.x)) < 1e-9 && Math.abs(a.y - (68 - b.y)) < 1e-9);
  for (const bola of [{ x: 0, y: 34 }, { x: -2, y: 34 }, { x: -3, y: 70 }, { x: 0.2, y: 0 }, { x: 200, y: -50 }, { x: 5, y: 34.0000001 }]) {
    for (const time of ['casa', 'visitante']) {
      const p = posicaoGoleiro(time, bola);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert.ok(naPropriaArea(time, p), `${time} ${JSON.stringify(bola)} -> ${p.x},${p.y}`);
    }
  }
  assert.equal(profundidadeGoleiro(0), 0);
  assert.ok(profundidadeGoleiro(1000) <= PROFUNDIDADE_MAX && profundidadeGoleiro(20) >= PROFUNDIDADE_MIN);
});

test('simulacao: com a bola parada no centro o goleiro de cada time se posiciona na linha bola-gol, e o corpo converge', () => {
  const { sim } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 3, duracao: 30 });
  sim.avancar(2);
  const e = sim.estado();
  assert.equal(e.bola.dono, null);
  for (const time of ['casa', 'visitante']) {
    const g = goleiroDe(e, time);
    const alvo = posicaoGoleiro(time, e.bola);
    assert.ok(Math.hypot(g.x - alvo.x, g.y - alvo.y) < 0.5, `${time} em ${g.x},${g.y}, alvo ${alvo.x},${alvo.y}`);
    assert.equal(g.estado, 'posicionando');
    assert.ok(naPropriaArea(time, g, 0.5));
  }
});

test('simulacao: bola em outros pontos (parada, ninguem por perto): o goleiro acompanha a linha bola-gol', () => {
  for (const [x, y] of [[40, 10], [25, 58], [60, 34]]) {
    const { sim, interno } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 3, duracao: 30 });
    const parados = sim.estado().jogadores.filter((j) => j.funcao !== 'goleiro').map((j) => ({ id: j.id, x: j.x, y: j.y }));
    // Segura a bola e os jogadores de linha parados (so o goleiro se mexe).
    for (let i = 0; i < 180; i++) {
      Object.assign(interno.bola, { x, y, vx: 0, vy: 0 });
      for (const p of parados) Object.assign(interno.corpo(p.id), { x: p.x, y: p.y, vx: 0, vy: 0 });
      sim.passo();
    }
    const e = sim.estado();
    for (const time of ['casa', 'visitante']) {
      const g = goleiroDe(e, time);
      const alvo = posicaoGoleiro(time, { x, y });
      assert.ok(Math.hypot(g.x - alvo.x, g.y - alvo.y) < 0.6, `${time} bola ${x},${y}: goleiro em ${g.x},${g.y}, alvo ${alvo.x},${alvo.y}`);
    }
  }
});

test('simulacao: em partidas de 120 s o goleiro nunca sai da propria grande area (2 m de folga: o mergulho sem frenagem passa um pouco da linha)', () => {
  for (const seed of [1, 2, 3, 4]) {
    const { sim } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('5-4-1'), seed, duracao: 120 });
    sim.avancar(120);
    for (const s of sim.historico()) {
      for (const time of ['casa', 'visitante']) {
        const g = goleiroDe(s, time);
        assert.ok(naPropriaArea(time, g, 2), `seed ${seed} t=${s.t} ${time} em ${g.x},${g.y}`);
      }
    }
  }
});

// ---- chute a gol ----

test('pontoDeDefesa: chute rasteiro no meio do gol devolve o ponto no plano de defesa; chute longe do gol, bola parada ou se afastando, nao', () => {
  const bolaV = { x: 85, y: 34, z: 0.11, vx: 24, vy: 0, vz: 0, quiques: 0, vzImpacto: 0 };
  const p = pontoDeDefesa('visitante', bolaV);
  assert.ok(p && Math.abs(p.x - 104) < 1e-9 && Math.abs(p.y - 34) < 0.01);
  const bolaC = { ...bolaV, x: 20, vx: -24 };
  const q = pontoDeDefesa('casa', bolaC);
  assert.ok(q && Math.abs(q.x - 1) < 1e-9 && Math.abs(q.y - 34) < 0.01);
  assert.equal(pontoDeDefesa('visitante', { ...bolaV, vy: 8 }), null, 'indo para fora do poste');
  assert.equal(pontoDeDefesa('visitante', { ...bolaV, vx: 0 }), null, 'parada');
  assert.equal(pontoDeDefesa('visitante', { ...bolaV, vx: -24 }), null, 'se afastando do gol');
  assert.equal(pontoDeDefesa('visitante', { ...bolaV, z: 6, vz: 5 }), null, 'por cima');
  assert.equal(bolaV.x, 85, 'nao altera a bola');
});

test('chute no meio do gol: o goleiro corre ao ponto de defesa (disputando) enquanto a bola vem', () => {
  const { sim } = chute({ goleiro: 0.9, seed: 1, yAlvo: 36 });
  sim.avancar(0.3);
  const g = goleiroDe(sim.estado(), 'visitante');
  assert.equal(g.estado, 'disputando');
  assert.ok(Math.abs(g.alvo.y - 36) < 0.5, `alvo y ${g.alvo.y}`);
  assert.ok(g.alvo.x > 100);
});

test('probabilidadeDefesa: sobe com goleiro, cai com a velocidade e a distancia, zero fora do alcance ou da altura', () => {
  const base = { velocidadeRelativa: 24, distancia: 0.5, altura: 0.11 };
  assert.ok(probabilidadeDefesa({ ...base, goleiro: 0.9 }) > probabilidadeDefesa({ ...base, goleiro: 0.2 }));
  assert.ok(probabilidadeDefesa({ ...base, goleiro: 0.5 }) > probabilidadeDefesa({ ...base, goleiro: 0.5, velocidadeRelativa: 32 }));
  assert.ok(probabilidadeDefesa({ ...base, goleiro: 0.5 }) > probabilidadeDefesa({ ...base, goleiro: 0.5, distancia: 1.5 }));
  assert.equal(probabilidadeDefesa({ ...base, goleiro: 1, distancia: ALCANCE_DEFESA + 0.01 }), 0);
  assert.equal(probabilidadeDefesa({ ...base, goleiro: 1, altura: ALTURA_DEFESA + 0.01 }), 0);
  for (const goleiro of [-1, 0, 0.5, 1, 2]) {
    const p = probabilidadeDefesa({ ...base, goleiro });
    assert.ok(p >= 0 && p <= 1);
  }
});

test('momentoDeDefender: colada no goleiro ou no ponto de maior aproximacao; longe ou alta demais, nao', () => {
  const g = { x: 100, y: 34, vx: 0, vy: 0 };
  const bola = (o) => ({ x: 100, y: 34, z: 0.11, vx: 0, vy: 0, vz: 0, quiques: 0, vzImpacto: 0, ...o });
  assert.equal(momentoDeDefender(g, bola({ x: 100.5 })), true, 'colada');
  assert.equal(momentoDeDefender(g, bola({ x: 98.5, y: 35, vx: 24 })), false, 'ainda chegando');
  assert.equal(momentoDeDefender(g, bola({ x: 101.2, y: 35, vx: 24 })), true, 'passando e se afastando');
  assert.equal(momentoDeDefender(g, bola({ x: 103.5 })), false, 'longe');
  assert.equal(momentoDeDefender(g, bola({ x: 100.3, z: 3 })), false, 'alto');
});

test('1000 chutes iguais com seed fixa: goleiro 0,9 defende mais que 0,2 (e ambos defendem alguns e sofrem gols)', () => {
  const N = 1000;
  const conta = (goleiro) => {
    let defesas = 0;
    let gols = 0;
    for (let seed = 1; seed <= N; seed++) {
      const { sim } = chute({ goleiro, seed, duracao: 4 });
      sim.avancar(3.5);
      const r = resultadoDoChute(sim);
      if (r === 'defesa') defesas++;
      if (r === 'gol') gols++;
    }
    return { defesas, gols };
  };
  const forte = conta(0.9);
  const fraco = conta(0.2);
  assert.ok(forte.defesas > fraco.defesas + 100, `0,9: ${forte.defesas} defesas; 0,2: ${fraco.defesas}`);
  assert.ok(fraco.defesas > 0 && fraco.gols > 0 && forte.gols > 0);
  // Mesma entrada, mesmo resultado.
  assert.deepEqual(conta(0.9), forte);
});

test('defesa: segura a bola (dono, recuperacao, chute vira defesa), segura TEMPO_SEGURAR_GOLEIRO s e repoe com um passe do goleiro', () => {
  let achou = false;
  for (let seed = 1; seed <= 40 && !achou; seed++) {
    const { sim } = chute({ goleiro: 1, seed, yAlvo: 34, duracao: 30 });
    let tDefesa = null;
    for (let i = 0; i < 3 * 60; i++) {
      sim.passo();
      const e = sim.estado();
      if (e.bola.dono === 'visitante-1') {
        tDefesa = e.t;
        break;
      }
    }
    if (tDefesa === null) continue;
    achou = true;
    const e = sim.estado();
    assert.equal(e.posse, 'visitante');
    assert.equal(e.fase, 'jogo');
    assert.equal(e.placar.casa, 0);
    assert.equal(resultadoDoChute(sim), 'defesa');
    assert.ok(sim.eventos().some((x) => x.tipo === 'recuperacao' && x.time === 'visitante' && x.de === 'visitante-1'));
    assert.ok(naPropriaArea('visitante', goleiroDe(e, 'visitante'), 0.5));
    // Segura: durante a espera segue dono, e a bola vai com ele.
    const passesDoGoleiro = () => sim.eventos().filter((x) => x.tipo === 'passe' && x.de === 'visitante-1');
    const antes = passesDoGoleiro().length;
    sim.avancar(TEMPO_SEGURAR_GOLEIRO - 0.3);
    const meio = sim.estado();
    const gk = goleiroDe(meio, 'visitante');
    assert.equal(meio.bola.dono, 'visitante-1');
    assert.equal(gk.estado, 'com_bola');
    assert.ok(Math.hypot(meio.bola.x - gk.x, meio.bola.y - gk.y) < 1e-6);
    assert.equal(passesDoGoleiro().length, antes);
    // Depois: repoe.
    sim.avancar(1);
    const passes = passesDoGoleiro();
    assert.equal(passes.length, antes + 1);
    assert.ok(passes[passes.length - 1].t >= tDefesa + TEMPO_SEGURAR_GOLEIRO - 0.11);
    assert.notEqual(sim.estado().bola.dono, 'visitante-1');
  }
  assert.ok(achou, 'nenhuma defesa em 40 seeds com goleiro 1');
});

test('goleiro com a bola na propria area nao e desarmado, mesmo com adversario colado e desarme 1', () => {
  const casa = criarEsquema('4-3-3');
  for (const j of casa.jogadores) {
    j.atributos.desarme = 1;
    j.atributos.controle = 1;
  }
  const visitante = criarEsquema('4-4-2');
  visitante.jogadores.find((j) => j.funcao === 'goleiro').atributos.controle = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { sim, interno } = criarNucleoSimulacao({ casa, visitante, seed, duracao: 30 });
    interno.dominar('visitante-1');
    const g = interno.corpo('visitante-1');
    const a = interno.corpo('casa-9');
    a.x = g.x - 1;
    a.y = g.y;
    sim.avancar(1);
    assert.equal(sim.estado().bola.dono, 'visitante-1', `seed ${seed}`);
    assert.equal(sim.eventos().filter((x) => x.tipo === 'desarme').length, 0);
  }
});

test('naPropriaArea: so vale dentro da grande area do proprio time (com folga opcional)', () => {
  assert.equal(naPropriaArea('visitante', { x: 100, y: 34 }), true);
  assert.equal(naPropriaArea('visitante', { x: 80, y: 34 }), false);
  assert.equal(naPropriaArea('casa', { x: 10, y: 34 }), true);
  assert.equal(naPropriaArea('casa', { x: 10, y: 60 }), false);
  assert.equal(naPropriaArea('casa', { x: 17, y: 34 }, 1), true);
});

test('bola lenta rolando para o goleiro: ele a domina e a segura', () => {
  let dominou = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { sim, interno } = criarNucleoBolaSolta({ casa: criarEsquema('4-3-3'), visitante: visitanteComGoleiro(1), seed, duracao: 30 });
    interno.registrarToque('visitante-4');
    interno.bola.x = 99;
    interno.bola.y = 34;
    interno.bola.vx = 2;
    for (let i = 0; i < 6 * 60; i++) {
      sim.passo();
      if (sim.estado().bola.dono === 'visitante-1') {
        dominou++;
        break;
      }
    }
  }
  assert.ok(dominou >= 15, `so ${dominou} de 20`);
});
