import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { JOGADOR } from '../../src/nucleo/campo.js';
import { criarBola, lancar } from '../../src/sim/bola.js';
import {
  ALTURA_DOMINIO,
  HISTERESE_PERSEGUIDOR,
  escolherPerseguidores,
  pontoDeInterceptacao,
  probabilidadeDesarme,
  probabilidadeDominio,
  tentarDesarme,
  tentarDominio,
} from '../../src/sim/ia/disputa.js';

/** Esquema com atributos trocados num jogador. */
function esquemaCom(formacao, id, atributos) {
  const e = criarEsquema(formacao);
  Object.assign(e.jogadores.find((j) => j.id === id).atributos, atributos);
  return e;
}

function nova({ casa = criarEsquema('4-3-3'), visitante = retranca541(), seed = 42, duracao = 300 } = {}) {
  return criarNucleoSimulacao({ casa, visitante, cenario: 'partida', seed, duracao });
}

/** Põe o jogador em (x, y), parado. */
function posicionar(interno, id, x, y) {
  Object.assign(interno.corpo(id), { x, y, vx: 0, vy: 0 });
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('so o jogador de linha mais proximo de cada time vai na bola solta (estado disputando), em varias posicoes', () => {
  // B15: a bola muda de lugar de uma vez; quem ia na bola antes (a da saida, parada) so
  // passa a vez a quem esta pelo menos HISTERESE_PERSEGUIDOR mais perto, entao vale o mais perto
  // dentro dessa folga.
  for (const [x, y] of [[52.5, 34], [20, 10], [85, 55], [60, 5], [30, 60]]) {
    const { sim, interno } = nova();
    Object.assign(interno.bola, { x, y });
    sim.avancar(0.1);
    const e = sim.estado();
    assert.equal(e.bola.dono, null);
    for (const time of ['casa', 'visitante']) {
      const linha = e.jogadores.filter((j) => j.time === time && j.funcao !== 'goleiro');
      const maisPerto = linha.reduce((m, j) => (dist(j, e.bola) < dist(m, e.bola) ? j : m));
      const disputando = e.jogadores.filter((j) => j.time === time && j.estado === 'disputando');
      assert.equal(disputando.length, 1, `${time} com a bola em ${x},${y}`);
      assert.ok(
        dist(disputando[0], e.bola) <= dist(maisPerto, e.bola) * (1 + HISTERESE_PERSEGUIDOR) + 1e-9,
        `${time} com a bola em ${x},${y}: ${disputando[0].id} em vez de ${maisPerto.id}`,
      );
    }
  }
});

test('goleiro nao vai na bola solta, nem quando e o mais proximo', () => {
  const { sim, interno } = nova();
  const goleiro = sim.estado().jogadores.find((j) => j.id.startsWith('casa') && j.funcao === 'goleiro');
  Object.assign(interno.bola, { x: goleiro.x + 1, y: goleiro.y });
  sim.avancar(0.1);
  const e = sim.estado();
  assert.notEqual(e.jogadores.find((j) => j.id === goleiro.id).estado, 'disputando');
  assert.equal(e.jogadores.filter((j) => j.time === 'casa' && j.estado === 'disputando').length, 1);
});

test('escolherPerseguidores: mais proximo por time, goleiro de fora, time sem candidato vira null', () => {
  const cands = [
    { id: 'casa-1', time: 'casa', funcao: 'goleiro', x: 10, y: 10 },
    { id: 'casa-2', time: 'casa', funcao: 'zagueiro', x: 20, y: 10 },
    { id: 'casa-3', time: 'casa', funcao: 'zagueiro', x: 12, y: 10 },
    { id: 'visitante-2', time: 'visitante', funcao: 'zagueiro', x: 9, y: 10 },
  ];
  assert.deepEqual(escolherPerseguidores(cands, { x: 10, y: 10 }), { casa: 'casa-3', visitante: 'visitante-2' });
  assert.deepEqual(escolherPerseguidores(cands.slice(0, 1), { x: 10, y: 10 }), { casa: null, visitante: null });
});

test('escolherPerseguidores (B15): quem ja perseguia so passa a vez a quem esta mais perto por mais que HISTERESE_PERSEGUIDOR', () => {
  const bola = { x: 0, y: 0 };
  const cands = (dA, dB) => [
    { id: 'casa-2', time: 'casa', funcao: 'zagueiro', x: dA, y: 0 },
    { id: 'casa-3', time: 'casa', funcao: 'zagueiro', x: dB, y: 0 },
  ];
  const anteriores = { casa: 'casa-2', visitante: null };
  // casa-3 e mais perto, mas por menos que a histerese: casa-2 continua.
  const quase = 10 / (1 + HISTERESE_PERSEGUIDOR) + 0.1;
  assert.equal(escolherPerseguidores(cands(10, quase), bola, anteriores).casa, 'casa-2');
  // Bem mais perto: passa a vez.
  assert.equal(escolherPerseguidores(cands(10, 5), bola, anteriores).casa, 'casa-3');
  // Sem memoria vale o mais perto.
  assert.equal(escolherPerseguidores(cands(10, quase), bola).casa, 'casa-3');
  // Perseguidor anterior que nao e mais candidato nao volta; time sem candidato continua null.
  assert.equal(escolherPerseguidores(cands(10, 9).slice(1), bola, anteriores).casa, 'casa-3');
  assert.deepEqual(escolherPerseguidores([], bola, anteriores), { casa: null, visitante: null });
});

test('quem vai na bola corre sem frenagem (D12): passa perto da bola em velocidade perto do maximo', () => {
  const { sim, interno } = nova();
  // Bola longe de todos, parada; o mais proximo da casa corre ate ela.
  Object.assign(interno.bola, { x: 70, y: 60 });
  sim.avancar(0.1);
  const id = sim.estado().jogadores.find((j) => j.time === 'casa' && j.estado === 'disputando').id;
  const corpo = interno.corpo(id);
  let vAoChegar = 0;
  for (let i = 0; i < 60 * 12; i++) {
    sim.passo();
    if (dist(corpo, interno.bola) < 4) {
      vAoChegar = Math.hypot(corpo.vx, corpo.vy);
      break;
    }
  }
  // Chegando com freio (posicionamento) ele estaria abaixo de sqrt(2 · a/2 · 4 m) ≈ 3,7 m/s a 4 m do alvo.
  assert.ok(vAoChegar > 5, `velocidade ao chegar ${vAoChegar} (velMax ${corpo.velMax})`);
});

test('pontoDeInterceptacao: bola parada = onde ela esta; bola rolando = adiante dela; nao altera a bola', () => {
  const jogador = { x: 40, y: 34, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5 };
  const parada = criarBola({ x: 30, y: 30 });
  assert.deepEqual(pontoDeInterceptacao(jogador, parada), { x: 30, y: 30 });
  const rolando = criarBola({ x: 20, y: 34 });
  lancar(rolando, 10, 0, 0);
  const antes = JSON.stringify(rolando);
  const p = pontoDeInterceptacao(jogador, rolando);
  assert.equal(JSON.stringify(rolando), antes);
  assert.ok(p.x > 20 && p.x < 40, `ponto ${p.x}`);
  assert.ok(Math.abs(p.y - 34) < 1e-9);
});

test('probabilidadeDominio: bola acima de 2 m nao e dominada, qualquer controle', () => {
  for (const controle of [0, 0.5, 1]) {
    for (const altura of [2.01, 2.5, 4]) assert.equal(probabilidadeDominio({ controle, altura }), 0);
    assert.ok(probabilidadeDominio({ controle, altura: ALTURA_DOMINIO }) > 0);
  }
  const rnd = criarAleatorio(7);
  for (let i = 0; i < 1000; i++) assert.equal(tentarDominio({ controle: 1, altura: 2.2 }, rnd), false);
});

test('probabilidadeDominio: sobe com controle, cai com velocidade da bola e com altura; fica em 0-1', () => {
  const p = (o) => probabilidadeDominio({ controle: 0.5, ...o });
  assert.ok(p({ controle: 0.9 }) > p({ controle: 0.1 }));
  assert.ok(p({ velocidadeRelativa: 5 }) > p({ velocidadeRelativa: 15 }));
  assert.ok(p({ velocidadeRelativa: 15 }) > p({ velocidadeRelativa: 30 }));
  assert.ok(p({ altura: 0.11 }) > p({ altura: 1.2 }));
  assert.ok(p({ altura: 1.2 }) > p({ altura: 1.9 }));
  for (const controle of [-1, 0, 1, 2]) {
    for (const v of [0, 10, 100]) {
      const x = probabilidadeDominio({ controle, velocidadeRelativa: v, altura: 0.11 });
      assert.ok(x >= 0 && x <= 1);
    }
  }
});

/** Passe rasteiro a 10 m/s passando a 0,3 m do jogador `casa-8`, que tem `controle`. Devolve se ele dominou. */
function passePorDentroDoRaio(controle, seed) {
  const { sim, interno } = nova({ casa: esquemaCom('4-3-3', 8, { controle }), seed });
  posicionar(interno, 'casa-8', 30, 20);
  Object.assign(interno.bola, { x: 22, y: 20.3, vx: 10, vy: 0 });
  sim.avancar(1);
  return sim.estado().bola.dono === 'casa-8';
}

test('passe rasteiro dentro do raio de 0,8 m e dominado com mais frequencia por quem tem controle alto (seed fixa)', () => {
  const n = 300;
  let alto = 0;
  let baixo = 0;
  for (let seed = 1; seed <= n; seed++) {
    if (passePorDentroDoRaio(0.9, seed)) alto++;
    if (passePorDentroDoRaio(0.1, seed)) baixo++;
  }
  assert.ok(alto / n > baixo / n + 0.25, `alto ${alto / n}, baixo ${baixo / n}`);
  assert.ok(alto / n > 0.5, `alto ${alto / n}`);
  // Seed fixa: repetir da o mesmo resultado.
  assert.equal(passePorDentroDoRaio(0.9, 5), passePorDentroDoRaio(0.9, 5));
});

test('bola a mais de 2 m nao e dominada, mesmo parada sobre a cabeca do jogador', () => {
  const { sim, interno } = nova({ casa: esquemaCom('4-3-3', 8, { controle: 1 }) });
  posicionar(interno, 'casa-8', 30, 20);
  Object.assign(interno.bola, { x: 30, y: 20, z: 2.5, vx: 0, vy: 0, vz: 0 });
  for (let i = 0; i < 12; i++) {
    sim.passo();
    assert.ok(interno.bola.z > ALTURA_DOMINIO);
    assert.equal(sim.estado().bola.dono, null);
  }
});

test('bola parada no pe de quem tem controle maximo e dominada em poucos segundos', () => {
  const { sim, interno } = nova({ casa: esquemaCom('4-3-3', 8, { controle: 1 }) });
  posicionar(interno, 'casa-8', 30, 20);
  Object.assign(interno.bola, { x: 30.3, y: 20 });
  // Com a bola dominada ele joga (B8: passa, conduz ou chuta): basta ter dominado em algum momento.
  let dominou = false;
  for (let i = 0; i < 3 * 60 && !dominou; i++) {
    sim.passo();
    const e = sim.estado();
    dominou = e.bola.dono === 'casa-8' && e.posse === 'casa';
  }
  assert.ok(dominou);
});

test('probabilidadeDesarme: sobe com desarme, cai com controle do portador, fica nos limites', () => {
  assert.ok(probabilidadeDesarme(0.9, 0.5) > probabilidadeDesarme(0.1, 0.5));
  assert.ok(probabilidadeDesarme(0.5, 0.1) > probabilidadeDesarme(0.5, 0.9));
  for (const d of [0, 0.5, 1]) {
    for (const c of [0, 0.5, 1]) {
      const p = probabilidadeDesarme(d, c);
      assert.ok(p > 0 && p < 1);
    }
  }
});

function taxaDesarme(desarme, controle, n, seed) {
  const rnd = criarAleatorio(seed);
  let ok = 0;
  for (let i = 0; i < n; i++) if (tentarDesarme(desarme, controle, rnd)) ok++;
  return ok / n;
}

test('em 1000 tentativas de desarme a taxa sobe com desarme e cai com controle do portador (seed fixa)', () => {
  const n = 1000;
  const d = [0.1, 0.3, 0.5, 0.7, 0.9].map((v) => taxaDesarme(v, 0.5, n, 11));
  for (let i = 1; i < d.length; i++) assert.ok(d[i] > d[i - 1], `desarme: ${d}`);
  const c = [0.1, 0.3, 0.5, 0.7, 0.9].map((v) => taxaDesarme(0.5, v, n, 12));
  for (let i = 1; i < c.length; i++) assert.ok(c[i] < c[i - 1], `controle: ${c}`);
  // A taxa observada acompanha a probabilidade.
  assert.ok(Math.abs(taxaDesarme(0.8, 0.2, n, 3) - probabilidadeDesarme(0.8, 0.2)) < 0.05);
  assert.equal(taxaDesarme(0.8, 0.2, n, 3), taxaDesarme(0.8, 0.2, n, 3));
});

/** Portador `casa-9` com um adversario `visitante-5` a 0,9 m: quantos desarmes saem em 1 s de jogo, em `n` partidas. */
function desarmesEmPartidas(desarme, controle, n) {
  let desarmes = 0;
  for (let seed = 1; seed <= n; seed++) {
    const casa = esquemaCom('4-3-3', 9, { controle });
    const visitante = retranca541();
    Object.assign(visitante.jogadores.find((j) => j.id === 5).atributos, { desarme });
    const { sim, interno } = nova({ casa, visitante, seed });
    posicionar(interno, 'casa-9', 52.5, 34);
    posicionar(interno, 'visitante-5', 53.4, 34);
    interno.dominar('casa-9');
    sim.passo();
    if (sim.eventos().some((e) => e.tipo === 'desarme' && e.de === 'visitante-5')) desarmes++;
  }
  return desarmes / n;
}

test('na simulacao, a taxa de desarme sobe com desarme e cai com controle do portador (1000 tentativas, seed fixa)', () => {
  const n = 1000;
  const forte = desarmesEmPartidas(0.9, 0.5, n);
  const fraco = desarmesEmPartidas(0.1, 0.5, n);
  assert.ok(forte > fraco + 0.2, `desarme alto ${forte}, baixo ${fraco}`);
  const bolaColada = desarmesEmPartidas(0.5, 0.9, 300);
  const bolaSolta = desarmesEmPartidas(0.5, 0.1, 300);
  assert.ok(bolaSolta > bolaColada + 0.2, `controle baixo ${bolaSolta}, alto ${bolaColada}`);
});

test('desarme fora do raio de 1,2 m nao acontece', () => {
  const { sim, interno } = nova({ visitante: esquemaCom('4-4-2', 5, { desarme: 1 }) });
  posicionar(interno, 'casa-9', 52.5, 34);
  posicionar(interno, 'visitante-5', 54.0, 34);
  interno.dominar('casa-9');
  sim.passo();
  assert.equal(sim.eventos().filter((e) => e.tipo === 'desarme').length, 0);
  assert.equal(sim.estado().bola.dono, 'casa-9');
});

test('desarme: eventos desarme e recuperacao, bola passa ao desarmador, intervalo entre tentativas', () => {
  const visitante = retranca541();
  Object.assign(visitante.jogadores.find((j) => j.id === 5).atributos, { desarme: 1 });
  const casa = esquemaCom('4-3-3', 9, { controle: 0 });
  // Primeira seed em que a tentativa do primeiro passo (chance 0,8) dá certo.
  let sim;
  let interno;
  for (let seed = 1; seed <= 20; seed++) {
    ({ sim, interno } = nova({ casa, visitante, seed }));
    posicionar(interno, 'casa-9', 52.5, 34);
    posicionar(interno, 'visitante-5', 53.4, 34);
    interno.dominar('casa-9');
    sim.passo();
    if (sim.eventos().some((e) => e.tipo === 'desarme')) break;
  }
  sim.avancar(0.5);
  const eventos = sim.eventos();
  const i = eventos.findIndex((e) => e.tipo === 'desarme');
  assert.ok(i >= 0, 'desarme esperado com desarme 1 e controle 0');
  const d = eventos[i];
  assert.equal(d.de, 'visitante-5');
  assert.equal(d.para, 'casa-9');
  assert.equal(d.time, 'visitante');
  assert.equal(d.resultado, null);
  assert.ok(Number.isFinite(d.x) && Number.isFinite(d.y));
  const r = eventos[i + 1];
  assert.equal(r.tipo, 'recuperacao');
  assert.equal(r.time, 'visitante');
  assert.equal(r.de, 'visitante-5');
  assert.equal(r.t, d.t);
  const e = sim.estado();
  assert.equal(e.bola.dono, 'visitante-5');
  assert.equal(e.posse, 'visitante');
  assert.equal(e.jogadores.find((j) => j.id === 'visitante-5').estado, 'com_bola');
  // Quem perdeu a bola nao desarma de volta na hora (intervalo de 1 s).
  assert.equal(eventos.filter((x) => x.tipo === 'desarme').length, 1);
});

test('passe interceptado: adversario domina a bola solta, passe vira interceptado e o time recupera', () => {
  const { sim, interno } = nova();
  posicionar(interno, 'casa-8', 30, 20);
  interno.dominar('casa-8');
  Object.assign(interno.bola, { x: 31, y: 20 });
  interno.registrarPasse({ de: 'casa-8', para: 'casa-10', xDest: 45, yDest: 20 });
  assert.equal(sim.estado().bola.dono, null);
  posicionar(interno, 'visitante-4', 36, 20);
  interno.dominar('visitante-4');
  const eventos = sim.eventos();
  assert.equal(eventos.find((e) => e.tipo === 'passe').resultado, 'interceptado');
  const rec = eventos.filter((e) => e.tipo === 'recuperacao');
  assert.equal(rec.length, 1);
  assert.equal(rec[0].time, 'visitante');
  assert.equal(rec[0].de, 'visitante-4');
});

test('passe completado: companheiro domina, resultado certo e nenhuma recuperacao', () => {
  const { sim, interno } = nova();
  posicionar(interno, 'casa-8', 30, 20);
  interno.dominar('casa-8');
  interno.registrarPasse({ de: 'casa-8', para: 'casa-10', xDest: 45, yDest: 20 });
  interno.dominar('casa-10');
  const eventos = sim.eventos();
  assert.equal(eventos.find((e) => e.tipo === 'passe').resultado, 'certo');
  assert.equal(eventos.filter((e) => e.tipo === 'recuperacao').length, 0);
  assert.equal(sim.estado().posse, 'casa');
});

test('quem deu o toque nao domina nem persegue a propria bola logo em seguida', () => {
  const { sim, interno } = nova({ casa: esquemaCom('4-3-3', 8, { controle: 1 }) });
  posicionar(interno, 'casa-8', 30, 20);
  interno.dominar('casa-8');
  Object.assign(interno.bola, { x: 30.2, y: 20, vx: 8, vy: 0 });
  interno.registrarPasse({ de: 'casa-8', para: 'casa-10', xDest: 45, yDest: 20 });
  for (let i = 0; i < 24; i++) {
    sim.passo();
    const e = sim.estado();
    assert.notEqual(e.bola.dono, 'casa-8');
    assert.notEqual(e.jogadores.find((j) => j.id === 'casa-8').estado, 'disputando');
  }
});

test('reposicao: ninguem disputa nem domina a bola parada durante a pausa; so o cobrador a tem', () => {
  const { sim, interno } = nova();
  interno.registrarToque('visitante-6');
  Object.assign(interno.bola, { x: 40, y: 67.5, vx: 0, vy: 5 });
  for (let i = 0; i < 120 && sim.estado().fase !== 'lateral'; i++) sim.passo();
  assert.equal(sim.estado().fase, 'lateral');
  const cobrador = sim.estado().bola.dono;
  assert.equal(sim.estado().jogadores.find((j) => j.id === cobrador).estado, 'reposicao');
  sim.avancar(0.5);
  const e = sim.estado();
  assert.equal(e.bola.dono, cobrador);
  assert.equal(e.jogadores.filter((j) => j.estado === 'disputando').length, 0);
});

test('partida corrida: com seed fixa e deterministica, so ha um dono por vez e ele fica colado na bola', () => {
  const rodar = (seed) => {
    const { sim } = nova({ seed, duracao: 60 });
    sim.avancar(60);
    return sim;
  };
  const a = rodar(8);
  assert.equal(JSON.stringify([a.historico(), a.eventos()]), JSON.stringify([rodar(8).historico(), rodar(8).eventos()]));
  const tipos = new Set(a.eventos().map((e) => e.tipo));
  assert.ok(tipos.has('recuperacao') || tipos.has('desarme') || a.historico().some((s) => s.bola.dono !== null));
  for (const s of a.historico()) {
    if (s.bola.dono === null) continue;
    const dono = s.jogadores.find((j) => j.id === s.bola.dono);
    assert.ok(dist(dono, s.bola) < JOGADOR.raioControle + 1e-6, `${s.t}: dono longe da bola`);
    assert.equal(s.posse, dono.time);
  }
});
