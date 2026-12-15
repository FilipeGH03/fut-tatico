import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordensDefensivas, golProprio, escolherPressionadores, atribuirZonas } from '../../src/sim/ia/marcacao.js';
import {  } from '../../src/sim/ia/posicionamento.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema, paraMetros } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { alvosComSaida } from '../fixtures/alvos.js';

const DEFENSIVOS = new Set(['marcando', 'pressionando', 'cobrindo']);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function posicionados(esquema, lado) {
  return esquema.jogadores.map((j) => ({ num: j.id, ...paraMetros(j.posicoes.defesa, lado) }));
}

test('partida inteira (todas as formacoes prontas): goleiro e time com a bola nunca ficam em estado defensivo; alvos dentro do campo', () => {
  const nomes = Object.keys(ESQUEMAS_PRONTOS);
  assert.ok(nomes.length >= 2);
  for (let k = 0; k < nomes.length; k++) {
    const casa = ESQUEMAS_PRONTOS[nomes[k]]();
    const visitante = ESQUEMAS_PRONTOS[nomes[(k + 1) % nomes.length]]();
    const sim = criarSimulacao({ casa, visitante, seed: 100 + k, duracao: 90 });
    let defensivos = 0;
    // A IA decide a 10 Hz: depois que a bola muda de time o estado velho dura no maximo um ciclo (7 passos).
    const comBolaDoProprio = new Map();
    for (let i = 0; i < 90 * 60; i++) {
      sim.passo();
      const e = sim.estado();
      for (const j of e.jogadores) {
        if (j.alvo) {
          assert.ok(j.alvo.x >= -3.0001 && j.alvo.x <= CAMPO.comprimento + 3.0001, `alvo x ${j.alvo.x}`);
          assert.ok(j.alvo.y >= -3.0001 && j.alvo.y <= CAMPO.largura + 3.0001, `alvo y ${j.alvo.y}`);
        }
        if (!DEFENSIVOS.has(j.estado)) continue;
        defensivos++;
        assert.notEqual(j.funcao, 'goleiro', `goleiro ${j.id} em ${j.estado} t=${e.t}`);
      }
      for (const j of e.jogadores) {
        const donoTime = e.bola.dono ? e.bola.dono.split('-')[0] : null;
        if (DEFENSIVOS.has(j.estado) && donoTime === j.time) {
          const n = (comBolaDoProprio.get(j.id) ?? 0) + 1;
          comBolaDoProprio.set(j.id, n);
          assert.ok(n <= 7, `${j.id} em ${j.estado} com a bola do proprio time por ${n} passos, t=${e.t}`);
        } else comBolaDoProprio.delete(j.id);
      }
      for (const t of ['casa', 'visitante']) {
        const n = e.jogadores.filter((j) => j.time === t && j.estado === 'pressionando').length;
        assert.ok(n <= 2, `${n} pressionando em ${t} t=${e.t}`);
      }
    }
    assert.ok(defensivos > 0, `${nomes[k]}: ninguem marcou/pressionou em 90 s`);
  }
});

test('visitante defendendo: o mais proximo do portador da casa pressiona; marcador fica do lado do gol em x = 105', () => {
  const visitante = criarEsquema('4-4-2');
  visitante.time.pressao = 0.5;
  const casa = criarEsquema('4-4-2');
  const sim = criarSimulacao({ casa, visitante, seed: 8, duracao: 60 });
  let viu = false;
  for (let i = 0; i < 60 * 60 && !viu; i++) {
    sim.passo();
    if (i % 6 !== 0) continue;
    const e = sim.estado();
    if (e.fase !== 'jogo' || e.posse !== 'casa' || !e.bola.dono) continue;
    const port = e.jogadores.find((j) => j.id === e.bola.dono);
    const press = e.jogadores.filter((j) => j.time === 'visitante' && j.estado === 'pressionando');
    if (press.length !== 1) continue;
    viu = true;
    const mais = e.jogadores
      .filter((j) => j.time === 'visitante' && j.funcao !== 'goleiro')
      .sort((a, b) => dist(a, port) - dist(b, port))[0];
    assert.ok(dist(press[0], port) <= dist(mais, port) + 0.01);
  }
  assert.ok(viu, 'nunca houve portador da casa pressionado por exatamente um visitante');

  const gol = golProprio('visitante');
  assert.deepEqual(gol, { x: 105, y: 34 });
  const e = criarEsquema('4-4-2');
  e.jogadores.find((j) => j.id === 3).marcacao = { tipo: 'individual', alvo: 9 };
  const jogadores = posicionados(e, 'visitante');
  const adv = { num: 9, x: 60, y: 30 };
  const base = new Map(alvosComSaida(e, 'visitante', 'defesa', { x: 60, y: 34 }));
  const ordens = ordensDefensivas({ esquema: e, time: 'visitante', jogadores, adversarios: [adv], base, portador: null });
  const o = ordens.get(3);
  assert.equal(o.estado, 'marcando');
  assert.ok(o.alvo.x > adv.x, 'alvo do lado do gol de x = 105');
});

test('ordensDefensivas: sem portador ninguem pressiona; sem adversario ninguem marca; entrada nao e mutada', () => {
  const e = criarEsquema('4-3-3');
  e.jogadores.forEach((j) => { j.marcacao = { tipo: 'zona', raio: 30 }; });
  const jogadores = posicionados(e, 'casa');
  const base = new Map(alvosComSaida(e, 'casa', 'defesa', { x: 50, y: 34 }));
  const entrada = { esquema: e, time: 'casa', jogadores, adversarios: [], base, portador: null };
  const antes = JSON.stringify([e, jogadores, [...base]]);
  const ordens = ordensDefensivas(entrada);
  assert.equal(ordens.size, 0);
  assert.equal(JSON.stringify([e, jogadores, [...base]]), antes);
  assert.deepEqual([...ordensDefensivas(entrada)], [...ordens]);
});

test('ordensDefensivas: todos ocupados -> sem ordens; goleiro nunca recebe ordem mesmo sendo o mais perto', () => {
  const e = criarEsquema('4-4-2');
  const jogadores = posicionados(e, 'casa');
  const base = new Map(alvosComSaida(e, 'casa', 'defesa', { x: 10, y: 34 }));
  const goleiro = e.jogadores.find((j) => j.funcao === 'goleiro').id;
  const gp = jogadores.find((j) => j.num === goleiro);
  const portador = { num: 9, x: gp.x + 1, y: gp.y };
  const todos = new Set(e.jogadores.map((j) => j.id));
  assert.equal(
    ordensDefensivas({ esquema: e, time: 'casa', jogadores, adversarios: [portador], base, portador, ocupados: todos }).size,
    0,
  );
  const ordens = ordensDefensivas({ esquema: e, time: 'casa', jogadores, adversarios: [portador], base, portador });
  assert.equal(ordens.has(goleiro), false);
  assert.equal([...ordens.values()].filter((o) => o.estado === 'pressionando').length, 1);
});

test('escolherPressionadores e atribuirZonas: listas vazias e menos candidatos que vagas', () => {
  assert.deepEqual(escolherPressionadores([], { x: 0, y: 0 }, 1), []);
  assert.deepEqual(escolherPressionadores([{ num: 4, x: 1, y: 1 }], { x: 0, y: 0 }, 1), [4]);
  assert.equal(atribuirZonas([], [{ num: 1, x: 0, y: 0 }]).size, 0);
  assert.equal(atribuirZonas([{ num: 2, centro: { x: 0, y: 0 }, raio: 5 }], []).size, 0);
  assert.equal(atribuirZonas([{ num: 2, centro: { x: 0, y: 0 }, raio: 5 }], [{ num: 1, x: 5, y: 0 }]).size, 1);
});

test('cobertura: coberto que nao pressiona nao libera a vaga; base sem a vaga nao quebra', () => {
  const e = criarEsquema('4-4-2');
  e.time.pressao = 0.5;
  e.jogadores.find((j) => j.id === 7).cobre = 6;
  const jogadores = posicionados(e, 'casa');
  const base = new Map(alvosComSaida(e, 'casa', 'defesa', { x: 50, y: 34 }));
  const p6 = jogadores.find((j) => j.num === 6);
  const portador = { num: 10, x: p6.x + 40, y: p6.y };
  const o = ordensDefensivas({ esquema: e, time: 'casa', jogadores, adversarios: [portador], base, portador });
  const pressionador = [...o].find(([, v]) => v.estado === 'pressionando')?.[0];
  if (pressionador !== 6) assert.notEqual(o.get(7)?.estado, 'cobrindo');
  const semVaga = new Map(base);
  semVaga.delete(6);
  const portador6 = { num: 10, x: p6.x + 1, y: p6.y };
  const o2 = ordensDefensivas({ esquema: e, time: 'casa', jogadores, adversarios: [portador6], base: semVaga, portador: portador6 });
  assert.notEqual(o2.get(7)?.estado, 'cobrindo');
});
