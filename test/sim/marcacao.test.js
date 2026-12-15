import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTORNO_LADO,
  DISTANCIA_MARCACAO,
  HISTERESE_ZONA,
  LIMIAR_PRESSAO_DUPLA,
  alcancePressao,
  alvoDeMarcacao,
  atribuirZonas,
  escolherPressionadores,
  golProprio,
  ordensDefensivas,
  pontoLadoDoGol,
  quantosPressionam,
} from '../../src/sim/ia/marcacao.js';
import {  } from '../../src/sim/ia/posicionamento.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';
import { criarEsquema, paraMetros } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { criarJogador, passoJogadores } from '../../src/sim/jogador.js';
import { alvosComSaida } from '../fixtures/alvos.js';

const EPS = 1e-9;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Distância de `p` ao segmento `a`-`b`. */
function aoSegmento(p, a, b) {
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * sx + (p.y - a.y) * sy) / (sx * sx + sy * sy)));
  return Math.hypot(a.x + t * sx - p.x, a.y + t * sy - p.y);
}

// ---------------------------------------------------------------- funções puras

test('pontoLadoDoGol: sobre o segmento adversario-gol, a 1,5 m do adversario (casa e visitante)', () => {
  const rnd = criarAleatorio(3);
  for (const time of ['casa', 'visitante']) {
    const gol = golProprio(time);
    for (let i = 0; i < 200; i++) {
      const adv = { x: rnd.entre(0, 105), y: rnd.entre(0, 68) };
      const p = pontoLadoDoGol(adv, gol);
      if (dist(adv, gol) <= DISTANCIA_MARCACAO) {
        assert.deepEqual(p, gol);
        continue;
      }
      assert.ok(Math.abs(dist(p, adv) - DISTANCIA_MARCACAO) < 1e-9);
      assert.ok(aoSegmento(p, adv, gol) < 1e-9);
      assert.ok(dist(p, gol) < dist(adv, gol));
    }
  }
  assert.deepEqual(golProprio('casa'), { x: 0, y: 34 });
  assert.deepEqual(golProprio('visitante'), { x: 105, y: 34 });
});

test('alvoDeMarcacao: do lado do gol vai direto ao ponto; de tras contorna pelo lado em que esta', () => {
  const gol = golProprio('casa');
  const adv = { x: 30, y: 34 };
  const p = pontoLadoDoGol(adv, gol);
  // Já à frente do adversário (rumo ao gol): direto.
  assert.deepEqual(alvoDeMarcacao({ x: 20, y: 30 }, adv, gol), p);
  assert.deepEqual(alvoDeMarcacao({ x: 28.9, y: 40 }, adv, gol), p);
  // Atrás, acima e abaixo do eixo: ponto de contorno do mesmo lado, à frente dele.
  const acima = alvoDeMarcacao({ x: 34, y: 36 }, adv, gol);
  const abaixo = alvoDeMarcacao({ x: 34, y: 32 }, adv, gol);
  assert.ok(Math.abs(acima.y - (34 + CONTORNO_LADO)) < EPS && acima.x < adv.x, JSON.stringify(acima));
  assert.ok(Math.abs(abaixo.y - (34 - CONTORNO_LADO)) < EPS && abaixo.x < adv.x, JSON.stringify(abaixo));
});

test('alvoDeMarcacao + passoJogador: de qualquer lado o marcador chega entre o adversario e o gol', () => {
  const gol = golProprio('casa');
  const rnd = criarAleatorio(1);
  const fixo = { x: 30, y: 34 };
  const p = pontoLadoDoGol(fixo, gol);
  let chegaram = 0;
  let casos = 0;
  for (let k = 0; k < 120; k++) {
    const ini = { x: rnd.entre(18, 42), y: rnd.entre(22, 46) };
    if (dist(ini, fixo) < 2.5) continue;
    casos++;
    const adv = criarJogador({ ...fixo, velMax: 8.5, aceleracao: 3.5 });
    const m = criarJogador({ ...ini, velMax: 8.5, aceleracao: 3.5 });
    let alvo = null;
    for (let i = 0; i < 600; i++) {
      if (i % 6 === 0) alvo = alvoDeMarcacao(m, adv, gol);
      passoJogadores([adv, m], [fixo, alvo]);
    }
    if (dist(m, p) < 0.3) chegaram++;
  }
  // Partindo a mais de 2,5 m do adversário todos chegam em 10 s.
  assert.equal(chegaram, casos);
});

test('atribuirZonas: so quem esta no raio; cada adversario com um marcador; o mais perto do centro primeiro', () => {
  const zonas = [
    { num: 3, centro: { x: 10, y: 30 }, raio: 5 },
    { num: 4, centro: { x: 12, y: 30 }, raio: 5 },
  ];
  // Ninguém no raio.
  assert.equal(atribuirZonas(zonas, [{ num: 9, x: 30, y: 30 }]).size, 0);
  // Um adversário nas duas zonas: fica com a zona de centro mais perto (4).
  let r = atribuirZonas(zonas, [{ num: 9, x: 13, y: 31 }]);
  assert.deepEqual([...r.keys()], [4]);
  // Dois adversários: cada zona pega um.
  r = atribuirZonas(zonas, [{ num: 9, x: 13, y: 31 }, { num: 10, x: 9, y: 29 }]);
  assert.equal(r.get(4).num, 9);
  assert.equal(r.get(3).num, 10);
  // Na borda do raio ainda conta.
  assert.equal(atribuirZonas([zonas[0]], [{ num: 9, x: 15, y: 30 }]).size, 1);
});

test('atribuirZonas (B15): quem ja marca o adversario o mantem ate raio*(1+HISTERESE_ZONA); entrar exige estar no raio', () => {
  const zonas = [{ num: 3, centro: { x: 10, y: 30 }, raio: 5 }];
  const fora = 5 * (1 + HISTERESE_ZONA) + 0.1;
  const entre = 5 * (1 + HISTERESE_ZONA) - 0.1;
  const anteriores = new Map([[3, 9]]);
  // Sem memoria, entre o raio e o limite da histerese o adversario ainda nao entra.
  assert.equal(atribuirZonas(zonas, [{ num: 9, x: 10 + 5.5, y: 30 }]).size, 0);
  // Com memoria, quem ja era marcado continua ate o limite; depois dele sai.
  assert.equal(atribuirZonas(zonas, [{ num: 9, x: 10 + entre, y: 30 }], anteriores).get(3)?.num, 9);
  assert.equal(atribuirZonas(zonas, [{ num: 9, x: 10 + fora, y: 30 }], anteriores).size, 0);
  // A memoria vale so para o par marcador-adversario: outro adversario fora do raio nao entra.
  assert.equal(atribuirZonas(zonas, [{ num: 10, x: 10 + entre, y: 30 }], anteriores).size, 0);
  // O marcado anterior vence um adversario novo mais perto do centro (so o raio vale para novos).
  const r = atribuirZonas(zonas, [{ num: 10, x: 11, y: 30 }, { num: 9, x: 10 + entre, y: 30 }], anteriores);
  assert.equal(r.get(3)?.num, 9);
  // Um adversario nao tem dois marcadores: a zona de outro marcador nao o leva do que ja o marca.
  const duas = [zonas[0], { num: 4, centro: { x: 12, y: 30 }, raio: 5 }];
  const r2 = atribuirZonas(duas, [{ num: 9, x: 13, y: 30 }], new Map([[3, 9]]));
  assert.deepEqual([...r2.keys()], [3]);
});

test('ordensDefensivas (B15): zonasAnteriores mantem a marcacao por zona e a ordem devolve o adversario marcado em `zona`', () => {
  const esquema = criarEsquema('4-4-2');
  const marcador = esquema.jogadores.find((j) => j.funcao === 'zagueiro');
  esquema.jogadores.forEach((j) => { j.marcacao = { tipo: 'zona', raio: 10 }; });
  const base = new Map(esquema.jogadores.map((j) => [j.id, { x: 60, y: 30 }]));
  const jogadores = esquema.jogadores.map((j) => ({ num: j.id, x: 80, y: 60 }));
  const marcadorPos = jogadores.find((j) => j.num === marcador.id);
  Object.assign(marcadorPos, { x: 60, y: 30 });
  const adversarios = [{ num: 9, x: 60 + 12, y: 30 }];
  const entrada = { esquema, time: 'casa', jogadores, adversarios, base, portador: null, comBola: null };
  const sem = ordensDefensivas(entrada).get(marcador.id);
  assert.equal(sem, undefined);
  const com = ordensDefensivas({ ...entrada, zonasAnteriores: new Map([[marcador.id, 9]]) }).get(marcador.id);
  assert.equal(com?.estado, 'marcando');
  assert.equal(com?.zona, 9);
});

test('escolherPressionadores: so o mais proximo com pressao < 0,7; os dois mais proximos com >= 0,7', () => {
  assert.equal(LIMIAR_PRESSAO_DUPLA, 0.7);
  assert.equal(quantosPressionam(0), 1);
  assert.equal(quantosPressionam(0.69), 1);
  assert.equal(quantosPressionam(0.7), 2);
  assert.equal(quantosPressionam(1), 2);
  const cand = [
    { num: 2, x: 10, y: 0 },
    { num: 5, x: 3, y: 0 },
    { num: 7, x: 5, y: 0 },
    { num: 8, x: 20, y: 0 },
  ];
  const portador = { x: 0, y: 0 };
  assert.deepEqual(escolherPressionadores(cand, portador, 0.69), [5]);
  assert.deepEqual(escolherPressionadores(cand, portador, 0.7), [5, 7]);
  assert.deepEqual(escolherPressionadores([], portador, 1), []);
});

/** Entrada de `ordensDefensivas` com a casa 4-4-2 defendendo; base = posição atual. */
function entradaCasa(ajuste = () => {}) {
  const esquema = criarEsquema('4-4-2');
  ajuste(esquema);
  const jogadores = esquema.jogadores.map((j) => ({ num: j.id, ...paraMetros(j.posicoes.defesa, 'casa') }));
  const base = new Map(jogadores.map((j) => [j.num, { x: j.x, y: j.y }]));
  return { esquema, time: 'casa', jogadores, adversarios: [], base, portador: null };
}

test('ordensDefensivas: pressao, cobertura do pressionador, goleiro e ocupados de fora', () => {
  const e = entradaCasa((s) => {
    s.time.pressao = 0.5;
    s.jogadores.find((j) => j.id === 7).cobre = 6;
    for (const j of s.jogadores) j.marcacao = { tipo: 'zona', raio: 3 };
  });
  const p6 = e.jogadores.find((j) => j.num === 6);
  const portador = { num: 9, x: p6.x + 2, y: p6.y };
  let o = ordensDefensivas({ ...e, adversarios: [portador], portador });
  assert.deepEqual(
    [...o].filter(([, v]) => v.estado === 'pressionando').map(([k]) => k),
    [6],
  );
  assert.equal(o.get(6).passagem, true);
  assert.deepEqual(o.get(6).alvo, { x: portador.x, y: portador.y });
  assert.equal(o.get(7).estado, 'cobrindo');
  assert.deepEqual(o.get(7).alvo, e.base.get(6));
  assert.equal(o.get(7).passagem, false);
  assert.equal(o.has(1), false, 'goleiro sem ordem');

  // O pressionador ocupado (disputa, reposição): o próximo mais perto pressiona e ninguém cobre o 6.
  o = ordensDefensivas({ ...e, adversarios: [portador], portador, ocupados: new Set([6]) });
  assert.equal(o.has(6), false);
  assert.notEqual(o.get(7)?.estado, 'cobrindo');
  assert.equal([...o.values()].filter((v) => v.estado === 'pressionando').length, 1);

  // Goleiro mais perto do portador que todos: não pressiona.
  const g = e.jogadores.find((j) => j.num === 1);
  const junto = { num: 9, x: g.x + 0.5, y: g.y };
  o = ordensDefensivas({ ...e, adversarios: [junto], portador: junto });
  assert.equal(o.has(1), false);
  assert.equal([...o.values()].filter((v) => v.estado === 'pressionando').length, 1);
});

test('ordensDefensivas: individual segue o alvo onde estiver; zona ignora quem tem marcador individual e o portador', () => {
  const e = entradaCasa((s) => {
    s.jogadores.find((j) => j.id === 3).marcacao = { tipo: 'individual', alvo: 9 };
  });
  const c4 = e.base.get(4);
  // O 9 longe de todos, o 10 na zona do 4.
  const advs = [{ num: 9, x: 80, y: 60 }, { num: 10, x: c4.x + 4, y: c4.y }];
  const o = ordensDefensivas({ ...e, adversarios: advs });
  assert.equal(o.get(3).estado, 'marcando');
  assert.deepEqual(o.get(3).alvo, alvoDeMarcacao(e.jogadores.find((j) => j.num === 3), advs[0], golProprio('casa')));
  assert.equal(o.get(4).estado, 'marcando');
  // Só um marcador por zona no 10.
  const noDez = [...o].filter(([k, v]) => k !== 3 && v.estado === 'marcando');
  assert.equal(noDez.length, 1);
  // O 9 dentro da zona do 4, mas já marcado individualmente pelo 3: o 4 não o pega.
  const o2 = ordensDefensivas({ ...e, adversarios: [{ num: 9, x: c4.x + 2, y: c4.y }] });
  assert.equal(o2.get(3).estado, 'marcando');
  assert.equal(o2.has(4), false);
  // O portador dentro da zona do 4 é pressionado, não marcado por zona.
  const port = { num: 10, x: c4.x + 2, y: c4.y };
  const o3 = ordensDefensivas({ ...e, adversarios: [port], portador: port });
  const marcandoPorZona = [...o3].filter(([k, v]) => k !== 3 && v.estado === 'marcando');
  assert.equal(marcandoPorZona.length, 0);
});

// ---------------------------------------------------------------- na simulação

/** Põe o jogador parado em (x, y). */
function fixar(interno, id, x, y) {
  Object.assign(interno.corpo(id), { x, y, vx: 0, vy: 0 });
}

/** Bola parada no alto (ninguém domina) em (x, y). */
function segurarBola(interno, x, y) {
  Object.assign(interno.bola, { x, y, z: 3, vx: 0, vy: 0, vz: 0 });
}

/**
 * Simulação com o visitante tendo tido a bola por último (a casa defende),
 * bola solta no alto num canto. `ajustarCasa` mexe no esquema da casa.
 */
function casaDefendendo(ajustarCasa, seed = 5) {
  const casa = criarEsquema('4-4-2');
  casa.time.compactacao = 0; // alvos de posicionamento fixos: a zona não anda com a bola
  ajustarCasa(casa);
  const visitante = criarEsquema('4-4-2');
  const { sim, interno } = criarNucleoSimulacao({ casa, visitante, seed, duracao: 300 });
  interno.dominar('visitante-2');
  sim.passo(); // a posse do visitante entra na memória das fases
  interno.registrarChute({ de: 'visitante-2', xDest: 100, yDest: 64 });
  return { sim, interno, casa };
}

/** Avança `segundos` com a bola no alto e os visitantes de `fixos` presos nas posições dadas. */
function avancarPreso(sim, interno, segundos, fixos) {
  for (let i = 0; i < Math.round(segundos * 60); i++) {
    for (const [id, p] of fixos) fixar(interno, id, p.x, p.y);
    segurarBola(interno, 100, 64);
    sim.passo();
  }
}

/** Todos os visitantes presos longe (x = 95), menos os de `exceto`. */
function visitantesLonge(exceto) {
  const fixos = new Map();
  for (let n = 1; n <= 11; n++) {
    const id = `visitante-${n}`;
    if (!exceto.includes(id)) fixos.set(id, { x: 95, y: 4 + n * 5 });
  }
  return fixos;
}

test('zona (simulacao): fora do raio o marcador posiciona; o adversario entra no raio e ele fica entre o adversario e o gol', () => {
  const { sim, interno, casa } = casaDefendendo((e) => {
    for (const j of e.jogadores) j.marcacao = { tipo: 'zona', raio: 3 };
    e.jogadores.find((j) => j.id === 3).marcacao = { tipo: 'zona', raio: 10 };
  });
  // Depois da transição (3 s) a casa está na defesa; o centro da zona do 3 é a foto de defesa.
  const centro = alvosComSaida(casa, 'casa', 'defesa', { x: 100, y: 64 }).get(3);
  const fixos = visitantesLonge(['visitante-10']);
  const fora = { x: centro.x + 14, y: centro.y + 2 };
  fixos.set('visitante-10', fora);
  avancarPreso(sim, interno, 5, fixos);
  let e = sim.estado();
  const m0 = e.jogadores.find((j) => j.id === 'casa-3');
  assert.equal(m0.estado, 'posicionando');
  assert.ok(dist(m0.alvo, centro) < 1e-9);

  // Entra no raio (6 m do centro, ao lado do gol adversário).
  const dentro = { x: centro.x + 5, y: centro.y + 3 };
  fixos.set('visitante-10', dentro);
  avancarPreso(sim, interno, 4, fixos);
  e = sim.estado();
  const m = e.jogadores.find((j) => j.id === 'casa-3');
  const adv = e.jogadores.find((j) => j.id === 'visitante-10');
  const gol = golProprio('casa');
  assert.equal(m.estado, 'marcando');
  assert.ok(aoSegmento(m, adv, gol) < 0.3, `fora da linha adversario-gol: ${aoSegmento(m, adv, gol)}`);
  assert.ok(Math.abs(dist(m, adv) - DISTANCIA_MARCACAO) < 0.3, `distancia ${dist(m, adv)}`);
  assert.ok(dist(m, gol) < dist(adv, gol));
  // Só ele marca o 10.
  assert.equal(e.jogadores.filter((j) => j.time === 'casa' && j.estado === 'marcando').length, 1);

  // Sai do raio: volta a posicionar.
  fixos.set('visitante-10', fora);
  avancarPreso(sim, interno, 1, fixos);
  assert.equal(sim.estado().jogadores.find((j) => j.id === 'casa-3').estado, 'posicionando');
});

test('individual (simulacao): segue o alvo a ~1,5 m pelo lado do gol enquanto ele anda pelo campo', () => {
  for (const time of ['casa', 'visitante']) {
    const casa = criarEsquema('4-3-3');
    const visitante = criarEsquema('4-3-3');
    const defende = time === 'casa' ? casa : visitante;
    defende.time.compactacao = 0;
    for (const j of defende.jogadores) j.marcacao = { tipo: 'zona', raio: 3 };
    defende.jogadores.find((j) => j.id === 6).marcacao = { tipo: 'individual', alvo: 9 };
    const outro = time === 'casa' ? 'visitante' : 'casa';
    const { sim, interno } = criarNucleoSimulacao({ casa, visitante, seed: 11, duracao: 300 });
    interno.dominar(`${outro}-2`);
    sim.passo(); // a posse entra na memória das fases
    interno.registrarChute({ de: `${outro}-2`, xDest: 52, yDest: 66 });
    const gol = golProprio(time);
    const alvoId = `${outro}-9`;
    const marcadorId = `${time}-6`;
    // O 9 fica 4 s parado no campo de defesa do time e depois anda devagar (1,5 m/s) pela largura.
    const perto = (x) => (time === 'casa' ? x : 105 - x);
    const caminho = [];
    for (let i = 0; i <= 14 * 60; i++) {
      const t = i / 60;
      caminho.push({ x: perto(38), y: t < 4 ? 15 : 15 + 1.5 * (t - 4) });
    }
    const amostras = [];
    for (let i = 0; i < caminho.length; i++) {
      const p = caminho[i];
      Object.assign(interno.corpo(alvoId), { x: p.x, y: p.y, vx: 0, vy: 0 });
      segurarBola(interno, 52, 66);
      sim.passo();
      if (i > 5 * 60 && i % 30 === 0) {
        const e = sim.estado();
        const m = e.jogadores.find((j) => j.id === marcadorId);
        const a = e.jogadores.find((j) => j.id === alvoId);
        assert.equal(m.estado, 'marcando');
        amostras.push({ d: dist(m, a), lado: dist(m, gol) < dist(a, gol), seg: aoSegmento(m, a, gol) });
      }
    }
    assert.ok(amostras.length > 10);
    for (const s of amostras) {
      assert.ok(s.d > 0.8 && s.d < 2.5, `${time}: distancia ${s.d}`);
      assert.ok(s.lado, `${time}: marcador do lado errado`);
    }
    const media = amostras.reduce((acc, s) => acc + s.d, 0) / amostras.length;
    assert.ok(Math.abs(media - DISTANCIA_MARCACAO) < 0.5, `${time}: media ${media}`);
  }
});

/**
 * A casa defende com o visitante-10 dominando a bola preso em `ondePortador`.
 * Devolve o snapshot do primeiro passo de IA (decisão a 10 Hz) depois do domínio
 * e os alvos de posicionamento da casa nessa decisão (fase de defesa: a casa
 * ainda não teve a bola).
 */
function primeiraDecisao(pressao, seed, ondePortador) {
  const casa = criarEsquema('4-4-2');
  casa.time.pressao = pressao;
  const { sim, interno } = criarNucleoBolaSolta({ casa, visitante: criarEsquema('4-4-2'), seed, duracao: 300 });
  sim.avancar(0.2);
  fixar(interno, 'visitante-10', ondePortador.x, ondePortador.y);
  interno.dominar('visitante-10');
  sim.passo();
  while (Math.round(sim.estado().t * 60) % 6 !== 0) sim.passo();
  assert.ok(sim.historico().every((s) => s.posse !== 'casa'), 'a casa nao teve a bola');
  const e = sim.estado();
  return { e, base: alvosComSaida(casa, 'casa', 'defesa', e.bola) };
}

test('pressao (simulacao): entre os que tem o portador ao alcance (D18), so o mais proximo pressiona com pressao < 0,7; os dois mais proximos com >= 0,7', () => {
  const rnd = criarAleatorio(21);
  let limitados = 0;
  let cheios = 0;
  for (let k = 0; k < 12; k++) {
    const onde = { x: rnd.entre(15, 90), y: rnd.entre(5, 63) };
    for (const [pressao, n] of [[0, 1], [0.5, 1], [0.69, 1], [0.7, 2], [1, 2]]) {
      const { e, base } = primeiraDecisao(pressao, k, onde);
      assert.equal(e.posse, 'visitante');
      const port = e.jogadores.find((j) => j.id === e.bola.dono);
      const linha = e.jogadores
        .filter((j) => j.time === 'casa' && j.funcao !== 'goleiro')
        .filter((j) => dist(base.get(j.num), port) <= alcancePressao(pressao))
        .sort((a, b) => dist(a, port) - dist(b, port));
      const pressionando = e.jogadores.filter((j) => j.estado === 'pressionando');
      if (pressionando.length === n) cheios++;
      else limitados++;
      assert.deepEqual(
        pressionando.map((j) => j.id).sort(),
        linha.slice(0, n).map((j) => j.id).sort(),
        `pressao ${pressao} portador em ${onde.x.toFixed(1)},${onde.y.toFixed(1)}`,
      );
      for (const j of pressionando) assert.ok(dist(j.alvo, port) < 1e-9, 'alvo de quem pressiona = portador');
      // O time com a bola não pressiona.
      assert.equal(pressionando.filter((j) => j.time === 'visitante').length, 0);
    }
  }
  // Os dois casos aparecem: o alcance cortou pressionadores e houve pressão completa.
  assert.ok(limitados > 3 && cheios > 10, `${limitados} limitados pelo alcance, ${cheios} completos`);
});

test('pressao (simulacao): na partida corrida, com portador em jogo, no maximo 1 (pressao 0,6) ou 2 (pressao 0,8) pressionando, nunca o time com a bola', () => {
  for (const [pressao, n] of [[0.6, 1], [0.8, 2]]) {
    const casa = ESQUEMAS_PRONTOS.posse433();
    const visitante = ESQUEMAS_PRONTOS.pressaoAlta442();
    casa.time.pressao = pressao;
    visitante.time.pressao = pressao;
    const { sim } = criarNucleoSimulacao({ casa, visitante, seed: 4, duracao: 90 });
    sim.avancar(90);
    let conferidos = 0;
    let completos = 0;
    for (const s of sim.historico()) {
      const pressionando = s.jogadores.filter((j) => j.estado === 'pressionando');
      if (s.fase !== 'jogo' || s.bola.dono === null) {
        assert.equal(pressionando.length, 0, `t=${s.t} ${s.fase}`);
        continue;
      }
      const port = s.jogadores.find((j) => j.id === s.bola.dono);
      assert.ok(pressionando.length <= n, `t=${s.t}`);
      for (const j of pressionando) assert.notEqual(j.time, port.time);
      conferidos++;
      if (pressionando.length === n) completos++;
    }
    // O goleiro segura a bola por 1,5 s (B9): menos snapshots com portador que antes.
    assert.ok(conferidos > 50, `so ${conferidos} snapshots com portador`);
    // Fora do alcance (D18) ninguém pressiona, mas na maior parte do tempo o portador é pressionado.
    assert.ok(completos > conferidos / 2, `${completos} de ${conferidos} com ${n} pressionando`);
  }
});

test('cobertura (simulacao): o coberto sai para pressionar e quem cobre ocupa a vaga dele', () => {
  const casa = criarEsquema('4-4-2');
  casa.time.compactacao = 0;
  casa.time.pressao = 0.5;
  for (const j of casa.jogadores) j.marcacao = { tipo: 'zona', raio: 3 };
  casa.jogadores.find((j) => j.id === 7).cobre = 6;
  const visitante = criarEsquema('4-4-2');
  // O portador não perde a bola no teste (chance mínima de desarme).
  for (const j of casa.jogadores) j.atributos.desarme = 0;
  for (const j of visitante.jogadores) j.atributos.controle = 1;
  const { sim, interno } = criarNucleoBolaSolta({ casa, visitante, seed: 2, duracao: 300 });
  // Casa na defesa (posse do visitante há mais de 3 s), visitantes longe.
  interno.dominar('visitante-2');
  sim.passo(); // a posse do visitante entra na memória das fases
  interno.registrarChute({ de: 'visitante-2', xDest: 100, yDest: 64 });
  avancarPreso(sim, interno, 4, visitantesLonge([]));
  // Compactação 0: sem deslize, o alvo é a foto; a bola presa em (100, 64) fica à frente de todos (D31 não recua ninguém).
  const vaga = alvosComSaida(casa, 'casa', 'defesa', { x: 100, y: 64 }).get(6);
  let e = sim.estado();
  assert.ok(dist(e.jogadores.find((j) => j.id === 'casa-6'), vaga) < 0.5, 'o 6 na vaga dele');
  assert.notEqual(e.jogadores.find((j) => j.id === 'casa-7').estado, 'cobrindo');

  // O visitante-10 domina a bola a 3 m do 6: o 6 pressiona, o 7 vai para a vaga do 6.
  const onde = { x: vaga.x + 3, y: vaga.y };
  const fixos = visitantesLonge(['visitante-10']);
  fixos.set('visitante-10', onde);
  fixar(interno, 'visitante-10', onde.x, onde.y);
  interno.dominar('visitante-10');
  const sete0 = dist(e.jogadores.find((j) => j.id === 'casa-7'), vaga);
  for (let i = 0; i < 6; i++) {
    for (const [id, p] of fixos) fixar(interno, id, p.x, p.y);
    sim.passo();
  }
  e = sim.estado();
  assert.equal(e.posse, 'visitante');
  assert.equal(e.jogadores.find((j) => j.id === 'casa-6').estado, 'pressionando');
  const sete = e.jogadores.find((j) => j.id === 'casa-7');
  assert.equal(sete.estado, 'cobrindo');
  assert.ok(dist(sete.alvo, vaga) < 1e-9, 'alvo do 7 = vaga do 6');
  assert.ok(sete0 > 5, `o 7 comecou longe da vaga (${sete0})`);

  for (let i = 0; i < 6 * 60; i++) {
    for (const [id, p] of fixos) fixar(interno, id, p.x, p.y);
    // B20: o portador fixado ficaria parado e passaria a bola; o teste o faz segurá-la renovando o domínio.
    interno.dominar('visitante-10');
    sim.passo();
  }
  e = sim.estado();
  assert.equal(e.posse, 'visitante', 'o portador nao perdeu a bola');
  assert.equal(e.jogadores.find((j) => j.id === 'casa-7').estado, 'cobrindo');
  assert.ok(dist(e.jogadores.find((j) => j.id === 'casa-7'), vaga) < 0.5, 'o 7 ocupou a vaga do 6');

  // Ninguém cobre quem não pressiona: o portador vai para perto do 2 e o 7 deixa de cobrir.
  const doDois = alvosComSaida(casa, 'casa', 'defesa', onde).get(2);
  fixos.set('visitante-10', { x: doDois.x + 2, y: doDois.y });
  for (let i = 0; i < 12; i++) {
    for (const [id, p] of fixos) fixar(interno, id, p.x, p.y);
    sim.passo();
  }
  e = sim.estado();
  assert.equal(e.jogadores.find((j) => j.id === 'casa-2').estado, 'pressionando');
  assert.notEqual(e.jogadores.find((j) => j.id === 'casa-7').estado, 'cobrindo');
});

test('determinismo: mesma entrada, mesma partida com marcacao, pressao e cobertura', () => {
  const montar = () => {
    const casa = ESQUEMAS_PRONTOS.pressaoAlta442();
    casa.jogadores.find((j) => j.id === 7).cobre = 6;
    casa.jogadores.find((j) => j.id === 3).marcacao = { tipo: 'individual', alvo: 9 };
    const { sim } = criarNucleoSimulacao({ casa, visitante: ESQUEMAS_PRONTOS.posse433(), seed: 13, duracao: 40 });
    sim.avancar(40);
    return JSON.stringify([sim.historico(), sim.eventos()]);
  };
  const a = montar();
  assert.equal(a, montar());
  for (const estado of ['marcando', 'pressionando']) assert.ok(a.includes(`"${estado}"`), estado);
});
