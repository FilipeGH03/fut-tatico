import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alcancePressao, alvoDeMarcacao, golProprio, ordensDefensivas } from '../../src/sim/ia/marcacao.js';
import {  } from '../../src/sim/ia/posicionamento.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema, paraMetros } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { limitarAoCampoMetros } from '../../src/nucleo/util.js';
import { alvosComSaida } from '../fixtures/alvos.js';

/** D20: ir no portador é pressão, por qualquer motivo (pressão ou marcação por zona). */

const EPS = 1e-9;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Casa 4-4-2 defendendo, todos de zona com `raio`; corpos e alvos na foto de defesa. */
function entradaCasa(pressao, raio) {
  const esquema = criarEsquema('4-4-2');
  esquema.time.pressao = pressao;
  for (const j of esquema.jogadores) j.marcacao = { tipo: 'zona', raio };
  const jogadores = esquema.jogadores.map((j) => ({ num: j.id, ...paraMetros(j.posicoes.defesa, 'casa') }));
  const base = new Map(jogadores.map((j) => [j.num, { x: j.x, y: j.y }]));
  return { esquema, time: 'casa', jogadores, adversarios: [], base, portador: null };
}

test('ordensDefensivas: portador fora do alcance de todos fica fora das zonas, mesmo dentro de uma zona de raio 30', () => {
  const e = entradaCasa(0, 30);
  const b6 = e.base.get(6);
  // A 10 m do alvo do 6 (dentro da zona dele, fora do alcance de 8 m) e a mais de 8 m de todos os alvos.
  const portador = { num: 9, x: b6.x + 10, y: b6.y };
  for (const [num, b] of e.base) if (num !== 1) assert.ok(dist(b, portador) > 8, `alvo do ${num}`);
  const o = ordensDefensivas({ ...e, adversarios: [portador], portador });
  assert.equal(o.size, 0, JSON.stringify([...o]));
});

test('ordensDefensivas: o portador fora das zonas nao tira a zona dos outros adversarios', () => {
  const e = entradaCasa(0, 30);
  const b6 = e.base.get(6);
  const portador = { num: 9, x: b6.x + 10, y: b6.y };
  const outro = { num: 10, x: b6.x + 12, y: b6.y + 1 };
  const o = ordensDefensivas({ ...e, adversarios: [portador, outro], portador });
  const marcando = [...o].filter(([, v]) => v.estado === 'marcando');
  assert.equal(marcando.length, 1, 'so o outro adversario e marcado');
  const [, ordem] = marcando[0];
  // Marcado pelo lado do gol: o alvo fica mais perto do outro que do portador.
  assert.ok(dist(ordem.alvo, outro) < dist(ordem.alvo, portador));
});

test('ordensDefensivas (fuzz): quem vai no portador (pressao ou marcacao) tem o portador ao alcance do seu alvo', () => {
  const rnd = criarAleatorio(20);
  for (let k = 0; k < 400; k++) {
    const pressao = [0, 0.3, 0.5, 0.7, 1][k % 5];
    const e = entradaCasa(pressao, 30);
    const jogadores = e.jogadores.map((j) => ({ num: j.num, x: rnd.entre(0, 105), y: rnd.entre(0, 68) }));
    const base = new Map(e.jogadores.map((j) => [j.num, { x: rnd.entre(0, 105), y: rnd.entre(0, 68) }]));
    const adversarios = Array.from({ length: 11 }, (_, i) => ({ num: i + 1, x: rnd.entre(0, 105), y: rnd.entre(0, 68) }));
    const portador = adversarios[8];
    const o = ordensDefensivas({ ...e, jogadores, base, adversarios, portador });
    for (const [num, ordem] of o) {
      if (ordem.estado === 'cobrindo') continue;
      // Pressão: alvo = portador. Marcação: alvo a 1,5 m do marcado (ou no ponto de contorno, a ~3,4 m).
      const vaiNoPortador =
        ordem.estado === 'pressionando' ||
        adversarios.every((a) => a === portador || dist(ordem.alvo, portador) < dist(ordem.alvo, a));
      if (!vaiNoPortador) continue;
      assert.ok(
        dist(base.get(num), portador) <= alcancePressao(pressao) + EPS,
        `k=${k} pressao ${pressao}: ${num} (${ordem.estado}) vai no portador a ${dist(base.get(num), portador).toFixed(1)} m do alvo`,
      );
    }
  }
});

/** Distância do portador ao alvo de posicionamento do jogador (o menor entre as fases em que o time pode defender). */
function distanciaAoAlvo(esquema, time, num, bola, portador) {
  return Math.min(
    ...['defesa', 'transicao'].map((fase) => dist(alvosComSaida(esquema, time, fase, bola).get(num), portador)),
  );
}

/** O jogador do snapshot vai no portador: pressiona, ou o alvo dele é o ponto de marcação do portador. */
function vaiNoPortador(j, port) {
  if (j.estado === 'pressionando') return true;
  if (j.estado !== 'marcando') return false;
  return dist(j.alvo, limitarAoCampoMetros(alvoDeMarcacao(j, port, golProprio(j.time)))) < 1e-6;
}

/**
 * Prova da D20 numa partida corrida com pressão 0 e zonas de raio 30: quem está
 * a menos de 2,5 m do portador e o tem a mais de 8 m do seu alvo não está indo
 * nele (nem pressionando, nem marcando o portador). Passar perto do portador a
 * caminho de outro alvo (marcando outro homem, posicionando, logo depois de
 * perder a bola) é cruzamento de corpos e não conta.
 */
test('partida corrida (prova D20): com pressao 0 e zonas de raio 30, ninguem a menos de 2,5 m do portador com o portador a mais de 8 m do seu alvo vai nele', () => {
  let perto = 0;
  for (const seed of [4, 5, 6]) {
    const casa = ESQUEMAS_PRONTOS.posse433();
    const visitante = ESQUEMAS_PRONTOS.pressaoAlta442();
    const esquemas = { casa, visitante };
    for (const e of [casa, visitante]) {
      e.time.pressao = 0;
      for (const j of e.jogadores) if (j.funcao !== 'goleiro') j.marcacao = { tipo: 'zona', raio: 30 };
    }
    const { sim } = criarNucleoSimulacao({ casa, visitante, seed, duracao: 120 });
    sim.avancar(120);
    let conferidos = 0;
    for (const s of sim.historico()) {
      if (s.fase === 'fim' || s.bola.dono === null) continue;
      const port = s.jogadores.find((j) => j.id === s.bola.dono);
      conferidos++;
      for (const j of s.jogadores) {
        if (j.time === port.time || j.funcao === 'goleiro') continue;
        const d = distanciaAoAlvo(esquemas[j.time], j.time, j.num, s.bola, port);
        if (vaiNoPortador(j, port)) {
          assert.ok(d <= alcancePressao(0) + EPS, `seed ${seed} t=${s.t} ${j.id} (${j.estado}) vai no portador, que esta a ${d.toFixed(2)} m do seu alvo`);
        }
        if (dist(j, port) < 2.5) perto++;
      }
    }
    assert.ok(conferidos > 100, `seed ${seed}: so ${conferidos} instantes com portador`);
  }
  assert.ok(perto > 50, `so ${perto} defensores a menos de 2,5 m do portador: a prova nao exercitou o caso`);
});

test('partida corrida (D20): na reposicao (lateral, tiro de meta, saida) ninguem marca quem tem a bola', () => {
  let reposicoes = 0;
  for (const seed of [4, 5, 6]) {
    const casa = ESQUEMAS_PRONTOS.posse433();
    const visitante = ESQUEMAS_PRONTOS.pressaoAlta442();
    for (const e of [casa, visitante]) {
      for (const j of e.jogadores) if (j.funcao !== 'goleiro') j.marcacao = { tipo: 'zona', raio: 30 };
    }
    const { sim } = criarNucleoSimulacao({ casa, visitante, seed, duracao: 120 });
    sim.avancar(120);
    for (const s of sim.historico()) {
      if (s.fase === 'jogo' || s.fase === 'fim' || s.bola.dono === null) continue;
      reposicoes++;
      const port = s.jogadores.find((j) => j.id === s.bola.dono);
      for (const j of s.jogadores) {
        if (j.time === port.time) continue;
        assert.ok(!vaiNoPortador(j, port), `seed ${seed} t=${s.t} fase ${s.fase}: ${j.id} (${j.estado}) vai em ${port.id}`);
      }
    }
  }
  assert.ok(reposicoes > 30, `so ${reposicoes} instantes de reposicao com dono`);
});
