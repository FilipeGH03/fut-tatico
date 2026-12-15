import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DESLIZE,
  DURACAO_TRANSICAO,
  FUNCOES_SAIDA,
  PISO_RECUO,
  RECUO_BOLA,
  SAIDA_MAX,
  alvoAtrasDaBola,
  fatorLargura,
  jogadoresDeSaida,
  limiteAtrasDaBola,
  linhaDefensiva,
  quantosDeSaida,
  tetoLinha,
} from '../../src/sim/ia/posicionamento.js';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';
import { criarEsquema, FORMACOES, deMetros } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { alvosComSaida } from '../fixtures/alvos.js';


/** D31: defesa atrás da linha da bola. */

const EPS = 1e-9;
const L = CAMPO.comprimento;
const W = CAMPO.largura;

/** x (m) do ponto medido do próprio gol do time. */
const doGol = (x, time) => (time === 'casa' ? x : L - x);

// ---------------------------------------------------------------- N de saída

test('quantosDeSaida: N = min(round(3*s), atacantes), s = ((1 - compactacao) + alturaLinha) / 2', () => {
  assert.equal(RECUO_BOLA, 2);
  assert.equal(SAIDA_MAX, 3);
  /** [compactacao, alturaLinha, atacantes+pontas, N] */
  const casos = [
    [1, 0, 3, 0], // s 0
    [0.9, 0.1, 3, 0], // s 0,1 -> 0,3
    [0.85, 0.3, 1, 1], // Retranca 5-4-1: s 0,225 -> 0,675 -> 1
    [0.85, 0.3, 0, 0], // sem atacantes ninguém fica
    [0.7, 0.55, 3, 1], // s 0,425 -> 1,275
    [0.8, 0.72, 2, 1], // Pressão alta 4-4-2: s 0,46 -> 1,38
    [0.7, 0.6, 3, 1], // Posse 4-3-3: s 0,45 -> 1,35
    [0.5, 0.5, 3, 2], // s 0,5 -> 1,5 (arredonda para cima)
    [0.3, 0.8, 3, 2], // s 0,75 -> 2,25
    [0.2, 0.9, 3, 3], // s 0,85 -> 2,55
    [0, 1, 3, 3], // s 1
    [0, 1, 2, 2], // teto: o número de atacantes e pontas
    [0, 1, 1, 1],
    [0, 1, 5, 3], // nunca mais que 3
  ];
  for (const [c, a, n, esperado] of casos) {
    assert.equal(quantosDeSaida(c, a, n), esperado, `compactacao ${c} alturaLinha ${a} atacantes ${n}`);
  }
  // Compactação alta e linha baixa -> 0 ou 1; compactação baixa e linha alta -> 2 ou 3.
  for (const c of [0.8, 0.9, 1]) for (const a of [0, 0.1, 0.2]) assert.ok(quantosDeSaida(c, a, 3) <= 1, `${c} ${a}`);
  for (const c of [0, 0.1, 0.2]) for (const a of [0.8, 0.9, 1]) assert.ok(quantosDeSaida(c, a, 3) >= 2, `${c} ${a}`);
  // Monótona: mais compactação nunca aumenta N; linha mais alta nunca diminui.
  for (let i = 0; i <= 10; i++) {
    for (let k = 0; k < 10; k++) {
      assert.ok(quantosDeSaida((k + 1) / 10, i / 10, 3) <= quantosDeSaida(k / 10, i / 10, 3));
      assert.ok(quantosDeSaida(i / 10, (k + 1) / 10, 3) >= quantosDeSaida(i / 10, k / 10, 3));
    }
  }
});

test('jogadoresDeSaida: os mais adiantados na foto de defesa entre atacantes e pontas, atacantes primeiro (empate: menor id)', () => {
  const e = criarEsquema('4-3-3');
  Object.assign(e.time, { compactacao: 0, alturaLinha: 1 }); // N = 3 (todos)
  const atacantes = e.jogadores.filter((j) => FUNCOES_SAIDA.includes(j.funcao));
  assert.equal(atacantes.length, 3);
  assert.deepEqual([...jogadoresDeSaida(e)].sort((a, b) => a - b), atacantes.map((j) => j.id).sort((a, b) => a - b));

  const [p1, p2] = e.jogadores.filter((j) => j.funcao === 'ponta');
  const centro = e.jogadores.find((j) => j.funcao === 'atacante');
  // N = 1: o atacante, mesmo com uma ponta mais adiantada no desenho.
  Object.assign(e.time, { compactacao: 0.7, alturaLinha: 0.55 });
  p1.posicoes.defesa.x = 0.9;
  centro.posicoes.defesa.x = 0.4;
  assert.deepEqual([...jogadoresDeSaida(e)], [centro.id]);
  // N = 2: atacante + a ponta mais adiantada.
  Object.assign(e.time, { compactacao: 0.5, alturaLinha: 0.5 });
  assert.deepEqual([...jogadoresDeSaida(e)], [centro.id, p1.id]);
  p2.posicoes.defesa.x = 0.95;
  assert.deepEqual([...jogadoresDeSaida(e)], [centro.id, p2.id]);
  // Empate de altura: menor id.
  p1.posicoes.defesa.x = 0.95;
  assert.deepEqual([...jogadoresDeSaida(e)], [centro.id, Math.min(p1.id, p2.id)]);
  // N = 0: ninguém.
  Object.assign(e.time, { compactacao: 1, alturaLinha: 0 });
  assert.equal(jogadoresDeSaida(e).size, 0);
  // Esquemas prontos: Retranca 5-4-1 e Pressão alta 4-4-2 deixam 1 (o atacante mais adiantado).
  for (const nome of ['retranca541', 'pressaoAlta442', 'posse433']) {
    const p = ESQUEMAS_PRONTOS[nome]();
    const s = jogadoresDeSaida(p);
    assert.equal(s.size, 1, nome);
    assert.equal(p.jogadores.find((j) => j.id === [...s][0]).funcao, 'atacante', nome);
  }
});

// ---------------------------------------------------------------- alvos

test('limiteAtrasDaBola (D32): 2 m atras da bola, nunca a menos de 5,5 m da propria linha de fundo', () => {
  assert.equal(PISO_RECUO, 5.5);
  assert.equal(limiteAtrasDaBola(40), 38);
  assert.equal(limiteAtrasDaBola(7.5), 5.5);
  assert.equal(limiteAtrasDaBola(7), 5.5);
  assert.equal(limiteAtrasDaBola(0), 5.5);
  assert.equal(limiteAtrasDaBola(-3), 5.5);
});

test('alvoAtrasDaBola: so recua em x para 2 m atras da bola (rumo ao proprio gol), sem sair do campo', () => {
  assert.deepEqual(alvoAtrasDaBola({ x: 50, y: 20 }, { x: 40, y: 34 }, 'casa'), { x: 38, y: 20 });
  assert.deepEqual(alvoAtrasDaBola({ x: 30, y: 20 }, { x: 40, y: 34 }, 'casa'), { x: 30, y: 20 });
  assert.deepEqual(alvoAtrasDaBola({ x: 50, y: 20 }, { x: 60, y: 34 }, 'visitante'), { x: 62, y: 20 });
  assert.deepEqual(alvoAtrasDaBola({ x: 80, y: 20 }, { x: 60, y: 34 }, 'visitante'), { x: 80, y: 20 });
  // D32: bola perto do próprio gol (ou fora do campo): o recuo para na linha da pequena área (5,5 m).
  assert.deepEqual(alvoAtrasDaBola({ x: 30, y: 20 }, { x: 1, y: 34 }, 'casa'), { x: 5.5, y: 20 });
  assert.deepEqual(alvoAtrasDaBola({ x: 30, y: 20 }, { x: -3, y: 34 }, 'casa'), { x: 5.5, y: 20 });
  assert.deepEqual(alvoAtrasDaBola({ x: 30, y: 20 }, { x: 6, y: 34 }, 'casa'), { x: 5.5, y: 20 });
  assert.deepEqual(alvoAtrasDaBola({ x: 30, y: 20 }, { x: 104, y: 34 }, 'visitante'), { x: L - 5.5, y: 20 });
  assert.deepEqual(alvoAtrasDaBola({ x: 30, y: 20 }, { x: 110, y: 34 }, 'visitante'), { x: L - 5.5, y: 20 });
  // Um alvo que já estava mais perto do próprio gol que 5,5 m não muda (o piso só limita o recuo).
  assert.deepEqual(alvoAtrasDaBola({ x: 3, y: 20 }, { x: 1, y: 34 }, 'casa'), { x: 3, y: 20 });
  assert.deepEqual(alvoAtrasDaBola({ x: L - 2, y: 20 }, { x: 104, y: 34 }, 'visitante'), { x: L - 2, y: 20 });
});

/** Alvo esperado (normalizado) sem a D31: foto, largura, deslize e teto da linha (D16). */
function semD31(e, j, fase, b) {
  const k = e.time.compactacao * DESLIZE;
  const foto = j.posicoes[fase];
  let x = foto.x;
  let y = 0.5 + (foto.y - 0.5) * fatorLargura(e.time.largura);
  x += k * (b.x - x);
  y += k * (b.y - y);
  if (fase === 'defesa' && linhaDefensiva(e).has(j.id)) x = Math.min(x, tetoLinha(foto.x, e.time.alturaLinha));
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}

test('alvosDoTime (defesa): todo jogador de linha fora da saida fica a 2 m atras da bola; a saida, o goleiro, o ataque e a transicao nao mudam; o teto D16 continua', () => {
  const rnd = criarAleatorio(31);
  let recuados = 0;
  let saidaAFrente = 0;
  let transicaoAFrente = 0;
  let noPiso = 0;
  for (let n = 0; n < 300; n++) {
    const e = criarEsquema(FORMACOES[n % FORMACOES.length]);
    Object.assign(e.time, {
      compactacao: rnd.entre(0, 1),
      alturaLinha: rnd.entre(0, 1),
      largura: rnd.entre(0, 1),
    });
    const saida = jogadoresDeSaida(e);
    const nAtac = e.jogadores.filter((j) => FUNCOES_SAIDA.includes(j.funcao)).length;
    assert.equal(saida.size, quantosDeSaida(e.time.compactacao, e.time.alturaLinha, nAtac));
    const linha = linhaDefensiva(e);
    for (const time of ['casa', 'visitante']) {
      const bola = { x: rnd.entre(0, L), y: rnd.entre(0, W) };
      const b = deMetros(bola, time);
      const defesa = alvosComSaida(e, time, 'defesa', bola);
      for (const j of e.jogadores) {
        if (j.funcao === 'goleiro') continue;
        const p = defesa.get(j.id);
        const ref = semD31(e, j, 'defesa', b);
        const msg = `${e.formacao} ${time} ${j.id} bola ${bola.x.toFixed(1)}`;
        // y nunca muda; x é o mínimo entre o de sempre e 2 m atrás da bola.
        assert.ok(Math.abs(deMetros(p, time).y - ref.y) < 1e-9, msg);
        const limite = Math.max(b.x * L - RECUO_BOLA, PISO_RECUO);
        const esperado = saida.has(j.id) ? ref.x * L : Math.min(ref.x * L, limite);
        assert.ok(Math.abs(doGol(p.x, time) - esperado) < 1e-9, `${msg}: ${doGol(p.x, time)} != ${esperado}`);
        if (!saida.has(j.id)) {
          assert.ok(doGol(p.x, time) <= limite + EPS, `${msg} a frente da bola`);
          // D32: o recuo nunca leva o alvo para menos de 5,5 m da linha de fundo.
          if (ref.x * L > limite) {
            recuados++;
            assert.ok(doGol(p.x, time) >= PISO_RECUO - EPS, `${msg} recuou alem da pequena area`);
            if (b.x * L - RECUO_BOLA < PISO_RECUO) noPiso++;
          }
        } else if (doGol(p.x, time) > b.x * L - RECUO_BOLA) saidaAFrente++;
        // D16: a linha nunca passa do teto.
        if (linha.has(j.id)) {
          assert.ok(doGol(p.x, time) <= tetoLinha(j.posicoes.defesa.x, e.time.alturaLinha) * L + EPS, `${msg} passou do teto`);
        }
      }
      // D32: com a bola parada (bolaRolando false) a defesa também não muda.
      const parada = alvosComSaida(e, time, 'defesa', bola, false);
      for (const j of e.jogadores) {
        if (j.funcao === 'goleiro') continue;
        const ref = semD31(e, j, 'defesa', b);
        const p = deMetros(parada.get(j.id), time);
        assert.ok(Math.hypot(p.x - ref.x, p.y - ref.y) < 1e-9, `bola parada ${e.formacao} ${time} ${j.id}`);
      }
      // Transição e ataque: nada muda (D31 vale só na defesa).
      for (const fase of ['transicao', 'ataque']) {
        const a = alvosComSaida(e, time, fase, bola);
        for (const j of e.jogadores) {
          if (j.funcao === 'goleiro') continue;
          const ref = semD31(e, j, fase, b);
          const p = deMetros(a.get(j.id), time);
          assert.ok(Math.hypot(p.x - ref.x, p.y - ref.y) < 1e-9, `${fase} ${e.formacao} ${time} ${j.id}`);
          if (fase === 'transicao' && ref.x * L > b.x * L - RECUO_BOLA) transicaoAFrente++;
        }
      }
    }
  }
  // Os três casos aparecem de fato: recuo, saída à frente da bola e transição à frente da bola.
  assert.ok(recuados > 200 && saidaAFrente > 50 && transicaoAFrente > 200 && noPiso > 0, `${recuados} ${saidaAFrente} ${transicaoAFrente} ${noPiso}`);
});

test('alvosDoTime (defesa): o goleiro nao muda e fica na grande area', () => {
  const e = ESQUEMAS_PRONTOS.retranca541();
  const gol = e.jogadores.find((j) => j.funcao === 'goleiro');
  for (const time of ['casa', 'visitante']) {
    const bola = { x: time === 'casa' ? 3 : L - 3, y: 34 };
    const p = alvosComSaida(e, time, 'defesa', bola).get(gol.id);
    const t = alvosComSaida(e, time, 'transicao', bola).get(gol.id);
    assert.ok(doGol(p.x, time) > 0, time);
    assert.ok(doGol(p.x, time) <= CAMPO.areaGrandeProfundidade + EPS, time);
    // Mesma conta da transição (deslize e área), só com a foto da defesa.
    assert.ok(Math.abs(doGol(p.x, time) - doGol(t.x, time)) < 10, time);
  }
});

// ---------------------------------------------------------------- na simulação

/**
 * O time `defende` (esquema `defensor`) defende no próprio campo: um meia
 * adversário segura a bola parada em `onde` (m, x medido do gol de quem defende).
 * Devolve os snapshots de cada passo de IA em que quem defende está na fase
 * `defesa`: o meia com a bola, ao menos `assentar` s depois do início e da última
 * vez que o adversário recuperou a bola (a chance mínima de desarme às vezes a
 * tira dele; depois disso o time passa pela transição, D31 não vale).
 */
function defesaComBolaParada(defensor, defende, onde, seed, { segundos = 10, assentar = DURACAO_TRANSICAO + 0.5, ajusteAtaque = () => {} } = {}) {
  const atacante = criarEsquema('4-3-3');
  for (const j of atacante.jogadores) j.atributos.controle = 1;
  ajusteAtaque(atacante);
  for (const j of defensor.jogadores) j.atributos.desarme = 0;
  const esquemas = defende === 'casa' ? { casa: defensor, visitante: atacante } : { casa: atacante, visitante: defensor };
  const { sim, interno } = criarNucleoBolaSolta({ ...esquemas, seed, duracao: 300 });
  const ataca = defende === 'casa' ? 'visitante' : 'casa';
  const id = `${ataca}-${atacante.jogadores.find((j) => j.funcao === 'meia').id}`;
  const ponto = { x: doGol(onde.x, defende), y: onde.y };
  const prender = () => Object.assign(interno.corpo(id), { x: ponto.x, y: ponto.y, vx: 0, vy: 0 });
  prender();
  interno.dominar(id);
  const snaps = [];
  for (let i = 0; i < segundos * 60; i++) {
    prender();
    if (sim.estado().bola.dono === id) interno.dominar(id);
    sim.passo();
    const e = sim.estado();
    if (e.t >= assentar && Math.round(e.t * 60) % 6 === 0 && e.bola.dono === id) snaps.push(e);
  }
  const retomadas = sim.eventos().filter((ev) => ev.tipo === 'recuperacao' && ev.time === ataca).map((ev) => ev.t);
  /** Segundos desde que quem defende perdeu a bola pela última vez (o início conta como perda). */
  const desdePerda = (/** @type {{ t: number }} */ e) => e.t - Math.max(0, ...retomadas.filter((t) => t <= e.t));
  const emDefesa = snaps.filter((e) => desdePerda(e) >= assentar);
  return { id, snaps: emDefesa, desdePerda };
}

/** Jogadores de linha do time com o alvo (ou o corpo, com `campo` = 'corpo') à frente da linha da bola (x > bola − 2 m, no referencial do time). */
function aFrente(e, time, campo = 'alvo', folga = 0) {
  const bx = doGol(e.bola.x, time);
  return e.jogadores.filter((j) => {
    if (j.time !== time || j.funcao === 'goleiro') return false;
    const p = campo === 'alvo' ? j.alvo : j;
    return doGol(p.x, time) > bx - RECUO_BOLA + folga + 1e-6;
  });
}

// B40 (D38) mudou a trajetória: a seed 3 deixava dois corpos à frente da bola 10 s depois da perda (também as 6, 7 e 10); a 4 passa no lugar dela.
test('Retranca 5-4-1 com a bola parada no campo dela: no maximo 1 jogador de linha a frente da bola fora quem pressiona', () => {
  let conferidos = 0;
  let corposConferidos = 0;
  let comPressao = 0;
  for (const defende of ['casa', 'visitante']) {
    for (const [seed, onde] of [[1, { x: 30, y: 34 }], [2, { x: 40, y: 20 }], [4, { x: 25, y: 50 }]]) {
      const { snaps, desdePerda } = defesaComBolaParada(ESQUEMAS_PRONTOS.retranca541(), defende, onde, seed, { segundos: 16 });
      for (const e of snaps) {
        conferidos++;
        const frente = aFrente(e, defende).filter((j) => j.estado !== 'pressionando');
        assert.ok(frente.length <= 1, `${defende} seed ${seed} t=${e.t}: ${frente.map((j) => `${j.id} ${j.estado}`).join(', ')}`);
        // O de saída é o atacante.
        for (const j of frente) assert.equal(j.funcao, 'atacante', `${defende} seed ${seed} t=${e.t} ${j.id}`);
        // Os corpos também, depois de chegar (10 s depois de perder a bola: 3 s de transição e o caminho de volta, com freio na chegada; com 1 m de folga para colisão e chegada).
        if (desdePerda(e) >= 10) {
          // B29: quem está a menos de 3 m da bola (preso entre o portador, que o teste segura parado, e quem pressiona) não conta (B7).
          const corpos = aFrente(e, defende, 'corpo', 1).filter((j) => j.estado !== 'pressionando' && Math.hypot(j.x - e.bola.x, j.y - e.bola.y) >= 3);
          assert.ok(corpos.length <= 1, `${defende} seed ${seed} t=${e.t} corpos: ${corpos.map((j) => j.id).join(', ')}`);
          corposConferidos++;
        }
        if (e.jogadores.some((j) => j.estado === 'pressionando')) comPressao++;
      }
    }
  }
  // B29: o desarme sorteado nos primeiros segundos muda com a trajetória (seeds 1 e 3 perdiam a bola cedo); o piso era 300.
  assert.ok(conferidos > 200, `so ${conferidos} decisoes com a bola presa`);
  assert.ok(corposConferidos > 60, `so ${corposConferidos} decisoes com os corpos conferidos`);
  assert.ok(comPressao > 0, 'ninguem pressionou');
});

test('Pressao alta 4-4-2 com a bola parada no campo dela: 2 a 3 jogadores de linha a frente da bola (1 de saida + quem pressiona)', () => {
  let conferidos = 0;
  for (const defende of ['casa', 'visitante']) {
    for (const [seed, onde] of [[1, { x: 30, y: 34 }], [2, { x: 40, y: 20 }], [3, { x: 45, y: 50 }]]) {
      const { snaps } = defesaComBolaParada(ESQUEMAS_PRONTOS.pressaoAlta442(), defende, onde, seed);
      for (const e of snaps) {
        conferidos++;
        const frente = aFrente(e, defende);
        const msg = `${defende} seed ${seed} t=${e.t}: ${frente.map((j) => `${j.id} ${j.estado}`).join(', ')}`;
        assert.ok(frente.length >= 2 && frente.length <= 3, msg);
        // Fora quem pressiona, só o de saída (N = 1 para compactação 0,8 e linha 0,72).
        const semPressao = frente.filter((j) => j.estado !== 'pressionando');
        assert.equal(semPressao.length, 1, msg);
        assert.equal(semPressao[0].funcao, 'atacante', msg);
      }
    }
  }
  assert.ok(conferidos > 150, `so ${conferidos} decisoes com a bola presa`);
});

test('compactacao baixa e linha alta (4-3-3, N = 3): os tres atacantes e pontas ficam a frente da bola; compactacao alta e linha baixa (N = 0): ninguem fora quem pressiona', () => {
  for (const [time, n] of [[{ compactacao: 0.1, alturaLinha: 0.9 }, 3], [{ compactacao: 0.95, alturaLinha: 0.05 }, 0]]) {
    const defensor = criarEsquema('4-3-3');
    Object.assign(defensor.time, time, { pressao: 0.5 });
    assert.equal(jogadoresDeSaida(defensor).size, n);
    let conferidos = 0;
    for (const seed of [7, 8, 9]) {
      const { snaps } = defesaComBolaParada(defensor, 'casa', { x: 35, y: 34 }, seed);
      conferidos += snaps.length;
      for (const e of snaps) {
        const frente = aFrente(e, 'casa').filter((j) => j.estado !== 'pressionando');
        assert.equal(frente.length, n, `N ${n} seed ${seed} t=${e.t}: ${frente.map((j) => j.id).join(', ')}`);
        for (const j of frente) assert.ok(FUNCOES_SAIDA.includes(j.funcao), j.id);
      }
    }
    assert.ok(conferidos > 60, `N ${n}: so ${conferidos} decisoes com a bola presa`);
  }
});

test('marcador individual fica isento: segue o seu homem a frente da bola; a marcacao por zona recua para tras dela', () => {
  const defensor = ESQUEMAS_PRONTOS.retranca541();
  const volante = defensor.jogadores.find((j) => j.funcao === 'volante');
  // Marca o zagueiro adversário, que fica lá atrás (à frente da bola para quem defende).
  volante.marcacao = { tipo: 'individual', alvo: 3 };
  const { snaps } = defesaComBolaParada(defensor, 'casa', { x: 30, y: 34 }, 5, { segundos: 10, assentar: 4 });
  assert.ok(snaps.length > 40);
  let marcandoAFrente = 0;
  for (const e of snaps) {
    const v = e.jogadores.find((j) => j.id === `casa-${volante.id}`);
    assert.equal(v.estado, 'marcando', `t=${e.t}`);
    if (v.alvo.x > e.bola.x - RECUO_BOLA) marcandoAFrente++;
    // Fora ele (individual) e quem pressiona, no máximo o de saída.
    const frente = aFrente(e, 'casa').filter((j) => j.estado !== 'pressionando' && j.id !== v.id);
    assert.ok(frente.length <= 1, `t=${e.t}: ${frente.map((j) => j.id).join(', ')}`);
    // Quem marca por zona está atrás da linha da bola.
    for (const j of e.jogadores) {
      if (j.time !== 'casa' || j.estado !== 'marcando' || j.id === v.id || j.funcao === 'atacante') continue;
      assert.ok(j.alvo.x <= e.bola.x - RECUO_BOLA + 1e-6, `t=${e.t} ${j.id} marca por zona a frente da bola`);
    }
  }
  assert.ok(marcandoAFrente > 30, `o marcador individual so ficou a frente da bola ${marcandoAFrente} vezes`);
});

test('transicao sem mudanca: logo depois de perder a bola o time pode ter alvo a frente da bola', () => {
  // A casa tem a bola e a perde: nos 3 s de transição o alvo é a foto da transição (sem a D31).
  const casa = ESQUEMAS_PRONTOS.retranca541();
  const visitante = criarEsquema('4-3-3');
  for (const j of visitante.jogadores) j.atributos.controle = 1;
  for (const j of casa.jogadores) j.atributos.desarme = 0;
  const { sim, interno } = criarNucleoBolaSolta({ casa, visitante, seed: 9, duracao: 300 });
  interno.dominar('casa-6');
  sim.passo();
  const id = `visitante-${visitante.jogadores.find((j) => j.funcao === 'meia').id}`;
  const ponto = { x: 30, y: 34 };
  const prender = () => Object.assign(interno.corpo(id), { x: ponto.x, y: ponto.y, vx: 0, vy: 0 });
  prender();
  interno.dominar(id);
  let transicao = 0;
  let frenteNaTransicao = 0;
  for (let i = 0; i < 2.5 * 60; i++) {
    prender();
    if (sim.estado().bola.dono === id) interno.dominar(id);
    sim.passo();
    const e = sim.estado();
    if (Math.round(e.t * 60) % 6 !== 0) continue;
    const t = e.jogadores.filter((j) => j.time === 'casa' && j.estado === 'transicao');
    if (t.length === 0) continue;
    transicao++;
    const bolaT = { x: e.bola.x, y: e.bola.y };
    const esperado = alvosComSaida(casa, 'casa', 'transicao', bolaT);
    for (const j of t) assert.ok(Math.hypot(j.alvo.x - esperado.get(j.num).x, j.alvo.y - esperado.get(j.num).y) < 1e-6, `t=${e.t} ${j.id}`);
    frenteNaTransicao = Math.max(frenteNaTransicao, aFrente(e, 'casa').filter((j) => j.estado === 'transicao').length);
  }
  assert.ok(transicao > 10, `so ${transicao} decisoes em transicao`);
  assert.ok(frenteNaTransicao >= 2, `na transicao so ${frenteNaTransicao} a frente da bola`);
});

test('D32: com a bola parada (lateral) a D31 nao vale: quem defende vai para o alvo da bola parada, mesmo a frente da linha da bola', () => {
  // A casa (Retranca 5-4-1) defende no próprio campo; depois de 6 s a bola sai pela lateral a 15 m do gol dela
  // tocada por um zagueiro: lateral do visitante, com a casa na fase defesa.
  const defensor = ESQUEMAS_PRONTOS.retranca541();
  const atacante = criarEsquema('4-3-3');
  for (const j of atacante.jogadores) j.atributos.controle = 1;
  for (const j of defensor.jogadores) j.atributos.desarme = 0;
  const { sim, interno } = criarNucleoBolaSolta({ casa: defensor, visitante: atacante, seed: 2, duracao: 300 });
  const id = `visitante-${atacante.jogadores.find((j) => j.funcao === 'meia').id}`;
  const prender = () => Object.assign(interno.corpo(id), { x: 20, y: 34, vx: 0, vy: 0 });
  prender();
  interno.dominar(id);
  for (let i = 0; i < 6 * 60; i++) {
    prender();
    if (sim.estado().bola.dono === id) interno.dominar(id);
    sim.passo();
  }
  assert.equal(sim.estado().bola.dono, id, 'o visitante segurou a bola');
  interno.registrarChute({ de: id, xDest: 15, yDest: -5 });
  interno.registrarToque('casa-4');
  Object.assign(interno.bola, { x: 15, y: 0.3, z: 0.11, vx: 0, vy: -4, vz: 0 });
  for (let i = 0; i < 120 && sim.estado().fase !== 'lateral'; i++) sim.passo();
  assert.equal(sim.estado().fase, 'lateral');
  const saida = jogadoresDeSaida(defensor);
  let conferidos = 0;
  let aFrenteNaLateral = 0;
  for (let i = 0; i < 600 && sim.estado().fase === 'lateral'; i++) {
    sim.passo();
    const e = sim.estado();
    if (e.fase !== 'lateral' || Math.round(e.t * 60) % 6 !== 0) continue;
    const esperado = alvosComSaida(defensor, 'casa', 'defesa', e.bola, false);
    for (const j of e.jogadores) {
      if (j.time !== 'casa' || j.estado !== 'posicionando' || j.funcao === 'goleiro') continue;
      const p = esperado.get(j.num);
      assert.ok(Math.hypot(j.alvo.x - p.x, j.alvo.y - p.y) < 1e-6, `t=${e.t} ${j.id}`);
      conferidos++;
    }
    const frente = aFrente(e, 'casa').filter((j) => !saida.has(j.num));
    aFrenteNaLateral = Math.max(aFrenteNaLateral, frente.length);
  }
  assert.ok(conferidos > 20, `so ${conferidos} alvos conferidos na lateral`);
  assert.ok(aFrenteNaLateral >= 3, `na lateral so ${aFrenteNaLateral} a frente da bola`);
});
