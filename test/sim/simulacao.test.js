import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarSimulacao, DT, IA_HZ, HIST_HZ } from '../../src/sim/simulacao.js';
import { criarNucleoBolaSolta, criarSimulacaoBolaSolta } from '../fixtures/bola-solta.js';
import { criarEsquema, paraMetros } from '../../src/nucleo/esquema.js';
import { retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import {  } from '../../src/sim/ia/posicionamento.js';
import { alvosComSaida } from '../fixtures/alvos.js';

const FASES = ['saida', 'jogo', 'lateral', 'escanteio', 'tiro_meta', 'tiro_livre', 'gol', 'fim'];
const ESTADOS = ['posicionando', 'marcando', 'cobrindo', 'pressionando', 'disputando', 'com_bola', 'transicao', 'reposicao'];

/** Partida com a bola solta no centro (fixture explícita: a partida de verdade começa em `saida`, B16). */
function nova(extra = {}) {
  return criarSimulacaoBolaSolta({
    casa: criarEsquema('4-3-3'),
    visitante: retranca541(),
    seed: 42,
    duracao: 300,
    ...extra,
  });
}

function rodar(sim, passos) {
  for (let i = 0; i < passos; i++) sim.passo();
  return sim;
}

test('constantes exportadas', () => {
  assert.equal(DT, 1 / 60);
  assert.equal(IA_HZ, 10);
  assert.equal(HIST_HZ, 10);
});

test('mesma seed e esquemas: estados e historico identicos apos 600 passos', () => {
  const a = rodar(nova(), 600);
  const b = rodar(nova(), 600);
  assert.deepEqual(a.estado(), b.estado());
  assert.deepEqual(a.historico(), b.historico());
  assert.deepEqual(a.eventos(), b.eventos());
  assert.equal(a.estado().t, 10);
});

test('identicos em todos os checkpoints, bit a bit', () => {
  const a = nova();
  const b = nova();
  for (let i = 0; i < 600; i++) {
    a.passo();
    b.passo();
    if (i % 50 === 0) assert.deepEqual(a.estado(), b.estado());
  }
  const sa = JSON.stringify(a.estado());
  const sb = JSON.stringify(b.estado());
  assert.equal(sa, sb);
});

test('seeds diferentes rodam sem erro (podem divergir)', () => {
  const a = rodar(nova({ seed: 1 }), 600);
  const b = rodar(nova({ seed: 2 }), 600);
  assert.equal(a.estado().jogadores.length, 22);
  assert.equal(b.estado().jogadores.length, 22);
});

test('esquemas diferentes divergem', () => {
  const a = rodar(nova(), 600);
  const b = rodar(nova({ visitante: criarEsquema('4-4-2') }), 600);
  assert.notDeepEqual(a.estado(), b.estado());
});

test('avancar(s) equivale a passo() repetido', () => {
  const a = nova();
  a.avancar(5);
  const b = rodar(nova(), 300);
  assert.deepEqual(a.estado(), b.estado());
  assert.equal(a.estado().t, 5);
});

test('historico: um snapshot a cada 0,1 s, a partir de t = 0', () => {
  const sim = nova();
  assert.equal(sim.historico().length, 1);
  assert.equal(sim.historico()[0].t, 0);
  rodar(sim, 600);
  const h = sim.historico();
  assert.equal(h.length, 101);
  for (let i = 0; i < h.length; i++) assert.equal(h[i].t, i / 10);
  assert.deepEqual(h[100], sim.estado());
});

test('historico entre dois snapshots nao tem snapshot extra', () => {
  const sim = rodar(nova(), 5);
  assert.equal(sim.historico().length, 1);
  sim.passo();
  assert.equal(sim.historico().length, 2);
  assert.equal(sim.historico()[1].t, 0.1);
});

test('estado() e uma copia: mexer nela nao muda a simulacao', () => {
  const sim = rodar(nova(), 120);
  const antes = JSON.stringify(sim.estado());
  const e = sim.estado();
  e.t = 999;
  e.fase = 'fim';
  e.placar.casa = 7;
  e.bola.x = -50;
  e.jogadores[0].x = -50;
  e.jogadores[0].alvo.x = -50;
  e.jogadores.pop();
  assert.equal(JSON.stringify(sim.estado()), antes);
  assert.notEqual(sim.estado(), sim.estado());
  rodar(sim, 60);
  assert.ok(sim.estado().t > 2);
});

test('historico() e eventos() nao deixam mexer na simulacao', () => {
  const sim = rodar(nova(), 60);
  const h = sim.historico();
  const n = h.length;
  const t = h[1].t;
  try { h.push(null); } catch { /* ignora */ }
  assert.equal(sim.historico().length, n);
  assert.throws(() => { h[1].t = 123; }, TypeError);
  assert.throws(() => { h[1].jogadores[0].x = 123; }, TypeError);
  assert.equal(sim.historico()[1].t, t);
  const ev = sim.eventos();
  ev.push({ t: 0 });
  assert.equal(sim.eventos().length, 0);
});

test('mudar o esquema depois de criar nao altera a simulacao', () => {
  const casa = criarEsquema('4-3-3');
  const ref = nova({ casa: criarEsquema('4-3-3') });
  const sim = nova({ casa });
  for (const j of casa.jogadores) {
    j.posicoes.transicao = { x: 0.1, y: 0.1 };
    j.atributos.velMax = 6;
  }
  rodar(ref, 300);
  rodar(sim, 300);
  assert.deepEqual(sim.estado(), ref.estado());
});

test('snapshot no formato do contrato 1.2', () => {
  const sim = rodar(nova(), 60);
  const e = sim.estado();
  assert.deepEqual(Object.keys(e).sort(), ['bola', 'fase', 'jogadores', 'placar', 'posse', 't']);
  assert.ok(FASES.includes(e.fase));
  assert.equal(e.fase, 'jogo');
  assert.deepEqual(e.placar, { casa: 0, visitante: 0 });
  assert.ok(e.posse === null || e.posse === 'casa' || e.posse === 'visitante');
  assert.deepEqual(Object.keys(e.bola).sort(), ['dono', 'vx', 'vy', 'vz', 'x', 'y', 'z']);
  assert.equal(e.bola.dono, null);
  assert.equal(e.bola.z, 0.11);
  assert.equal(e.jogadores.length, 22);
  const ids = e.jogadores.map((j) => j.id);
  const esperado = [];
  for (const time of ['casa', 'visitante']) for (let n = 1; n <= 11; n++) esperado.push(`${time}-${n}`);
  assert.deepEqual(ids, esperado);
  for (const j of e.jogadores) {
    assert.deepEqual(Object.keys(j).sort(), ['aceleracao', 'alvo', 'estado', 'funcao', 'id', 'num', 'time', 'velMax', 'vx', 'vy', 'x', 'y']);
    assert.equal(j.id, `${j.time}-${j.num}`);
    assert.ok(ESTADOS.includes(j.estado));
    assert.ok(Number.isFinite(j.x) && Number.isFinite(j.y));
    assert.deepEqual(Object.keys(j.alvo).sort(), ['x', 'y']);
  }
  assert.equal(e.jogadores.filter((j) => j.funcao === 'goleiro').length, 2);
});

test('snapshot traz velMax e aceleracao dos atributos do esquema (D13)', () => {
  const casa = criarEsquema('4-3-3');
  casa.jogadores[6].atributos.velMax = 9.1;
  casa.jogadores[6].atributos.aceleracao = 4.2;
  const visitante = retranca541();
  const sim = nova({ casa, visitante });
  rodar(sim, 30);
  const e = sim.estado();
  for (const [time, esq] of [['casa', casa], ['visitante', visitante]]) {
    for (const j of esq.jogadores) {
      const s = e.jogadores.find((x) => x.id === `${time}-${j.id}`);
      assert.equal(s.velMax, j.atributos.velMax);
      assert.equal(s.aceleracao, j.atributos.aceleracao);
    }
  }
  assert.equal(e.jogadores[6].velMax, 9.1);
  assert.equal(e.jogadores[6].aceleracao, 4.2);
  assert.deepEqual(sim.historico().at(-1).jogadores.map((j) => j.velMax), e.jogadores.map((j) => j.velMax));
});

test('historico() e somente leitura: lista e snapshots congelados; eventos() devolve copias (D13)', () => {
  const sim = rodar(nova(), 60);
  const h = sim.historico();
  assert.ok(Object.isFrozen(h));
  assert.throws(() => h.push(null), TypeError);
  assert.ok(Object.isFrozen(h[1]) && Object.isFrozen(h[1].bola) && Object.isFrozen(h[1].jogadores[0].alvo));
  assert.throws(() => { h[1].jogadores[0].velMax = 1; }, TypeError);
  assert.throws(() => { h[1].placar.casa = 9; }, TypeError);
  const antes = JSON.stringify(sim.historico());
  rodar(sim, 60);
  assert.equal(JSON.stringify(sim.historico().slice(0, h.length)), antes);
});

test('snapshot final entra no historico fora da grade de 0,1 s, sem duplicar (D13)', () => {
  const sim = nova({ duracao: 2.05 });
  sim.avancar(10);
  const h = sim.historico();
  assert.equal(sim.terminou(), true);
  assert.equal(h.length, 22); // t = 0 ... 2.0 (21) + final
  assert.equal(h.at(-1).fase, 'fim');
  assert.deepEqual(h.at(-1), sim.estado());
  assert.ok(h.at(-1).t >= 2.05 && h.at(-1).t < 2.05 + DT);
  assert.equal(h.filter((s) => s.fase === 'fim').length, 1);
  assert.ok(h.slice(0, -1).every((s) => s.fase === 'jogo'));
  const antes = JSON.stringify(sim.historico());
  sim.passo();
  sim.avancar(5);
  assert.equal(JSON.stringify(sim.historico()), antes);
});

test('jogadores vem em ordem de id mesmo com o esquema embaralhado', () => {
  const casa = criarEsquema('4-4-2');
  casa.jogadores.reverse();
  const e = nova({ casa }).estado();
  assert.deepEqual(e.jogadores.slice(0, 11).map((j) => j.num), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test('posicao inicial: foto de defesa, visitante espelhado; alvo: posicionamento da fase de transicao (B5)', () => {
  const casa = criarEsquema('4-3-3');
  const visitante = retranca541();
  const e = criarSimulacaoBolaSolta({ casa, visitante, seed: 1 }).estado();
  const alvos = alvosComSaida(casa, 'casa', 'transicao', e.bola);
  for (const j of casa.jogadores) {
    const s = e.jogadores.find((x) => x.id === `casa-${j.id}`);
    const p = paraMetros(j.posicoes.defesa, 'casa');
    assert.ok(Math.hypot(s.x - p.x, s.y - p.y) < 1e-9);
    // Só o mais próximo da bola solta vai nela (B7): os demais seguem a transição.
    // O goleiro tem a posição própria da B9 (ia/goleiro.js).
    if (s.estado === 'disputando' || j.funcao === 'goleiro') continue;
    assert.deepEqual(s.alvo, alvos.get(j.id));
    assert.equal(s.estado, 'transicao');
  }
  for (const j of visitante.jogadores) {
    const s = e.jogadores.find((x) => x.id === `visitante-${j.id}`);
    const p = paraMetros(j.posicoes.defesa, 'visitante');
    assert.ok(Math.hypot(s.x - p.x, s.y - p.y) < 1e-9);
  }
  // Goleiro da casa fica perto da propria linha de gol (x pequeno), o do visitante perto de x = 105.
  assert.ok(e.jogadores.find((j) => j.id.startsWith('casa') && j.funcao === 'goleiro').x < 15);
  assert.ok(e.jogadores.find((j) => j.id.startsWith('visitante') && j.funcao === 'goleiro').x > 90);
});

test('IA de posicionamento: jogadores convergem para o alvo dentro do campo', () => {
  // Com marcação e pressão (B6) a partida não para: depois de 100 s de jogo a bola fica parada no alto (ninguém domina)
  // por 15 s e todos os alvos se assentam. O instante muda quando a trajetória muda: B24 (D24) tirou de 60 s para 70 s
  // (dois jogadores se empurravam); B33 (D31/D32) de 70 s para 100 s (aos 70 s visitante-10 fica preso a 2,7 m do alvo),
  // B34 (desvio de companheiro parado no jogo todo) deixou 60, 65, 70, 75, 80 e 90 s convergindo; B29 (D28, condução para o espaço) de 100 s para 50 s (aos 60, 70, 80, 90 e 100 s algum jogador fica a mais de 0,5 m do alvo; aos 50 s não);
  // B30 (D28, companheiros abrem linha de passe) de 50 s para 70 s (aos 50 s visitante-9 fica a mais de 0,5 m do alvo; aos 70 s ninguém);
  // B38 (portador sem avanço decide) de 70 s para 75 s (aos 70 s casa-10 fica a 20 m do alvo; aos 75 s ninguém).
  // B39 (D35, escanteio sai do jogo) de 75 s para 95 s (aos 75 s casa-10 fica a 1,5 m do alvo; aos 95 s ninguém).
  // B43 (D41, toque curto da condução em velocidade) de 95 s para 85 s (aos 70, 75 e 80 s algum jogador fica a mais de 0,5 m do alvo; aos 85 s ninguém).
  const { sim, interno } = criarNucleoBolaSolta({
    casa: criarEsquema('4-3-3'),
    visitante: retranca541(),
    seed: 42,
    duracao: 300,
  });
  sim.avancar(85);
  for (let i = 0; i < 15 * 60; i++) {
    const dono = sim.estado().bola.dono;
    if (dono) interno.registrarChute({ de: dono, xDest: 60, yDest: 30 });
    Object.assign(interno.bola, { x: 60, y: 30, z: 3, vx: 0, vy: 0, vz: 0 });
    sim.passo();
  }
  const e = sim.estado();
  assert.equal(e.fase, 'jogo');
  let conferidos = 0;
  for (const j of e.jogadores) {
    // Quem vai na bola (B7) fica embaixo dela, disputando o lugar com o adversário;
    // quem tem o alvo a menos de 3 m da bola marca ou espera no meio dessa disputa,
    // e quem está a menos de 3 m dela reveza a disputa com o companheiro (B7).
    const perto = (/** @type {{ x: number, y: number }} */ p) => Math.hypot(p.x - e.bola.x, p.y - e.bola.y) < 3;
    if (j.estado === 'disputando' || perto(j.alvo) || perto(j)) continue;
    assert.ok(Math.hypot(j.x - j.alvo.x, j.y - j.alvo.y) < 0.5, `${j.id} (${j.estado}) longe do alvo`);
    assert.ok(j.x >= 0 && j.x <= CAMPO.comprimento && j.y >= 0 && j.y <= CAMPO.largura);
    conferidos++;
  }
  assert.ok(conferidos >= 18);
  assert.ok(e.jogadores.some((j) => j.estado === 'marcando'), 'alguem marcando');
});

test('zonas sem oscilacao (B15): seed 42, 4-3-3 x 5-4-1, bola parada no alto: depois de 5 s ninguem fora da disputa alterna marcando/posicionando', () => {
  const { sim, interno } = criarNucleoBolaSolta({
    casa: criarEsquema('4-3-3'),
    visitante: retranca541(),
    seed: 42,
    duracao: 300,
  });
  // B29: aos 60, 70, 80 e 100 s a nova trajetória tinha uma troca depois dos 5 s; aos 50 s não. B30: agora aos 50, 60, 80 e 110 s há troca; aos 70 s não.
  // B31: agora aos 50, 60, 70, 110 e 120 s há troca; aos 80, 90 e 100 s não.
  // B40 (D38): agora aos 65, 70, 80 e 90 s há troca; aos 50, 55, 60, 75, 85, 95, 100, 105, 110 e 120 s não.
  sim.avancar(85);
  const inicio = sim.estado().t;
  /** @type {Map<string, string>} */
  const ultimo = new Map();
  /** @type {string[]} */
  const trocas = [];
  for (let i = 0; i < 15 * 60; i++) {
    const dono = sim.estado().bola.dono;
    if (dono) interno.registrarChute({ de: dono, xDest: 60, yDest: 30 });
    Object.assign(interno.bola, { x: 60, y: 30, z: 3, vx: 0, vy: 0, vz: 0 });
    sim.passo();
    const e = sim.estado();
    for (const j of e.jogadores) {
      const antes = ultimo.get(j.id);
      ultimo.set(j.id, j.estado);
      const alterna = (antes === 'marcando' && j.estado === 'posicionando') || (antes === 'posicionando' && j.estado === 'marcando');
      if (alterna && e.t - inicio > 5) trocas.push(`${j.id} ${antes}>${j.estado} em ${(e.t - inicio).toFixed(1)} s`);
    }
  }
  assert.deepEqual(trocas, []);
});

test('invariantes do movimento: velMax e distancia minima entre jogadores', () => {
  const casa = criarEsquema('4-3-3');
  const sim = nova({ casa });
  const velMax = new Map(casa.jogadores.map((j) => [`casa-${j.id}`, j.atributos.velMax]));
  for (let i = 0; i < 600; i++) {
    sim.passo();
    const e = sim.estado();
    for (const j of e.jogadores) {
      const lim = (velMax.get(j.id) ?? 8.5) + 1e-6;
      assert.ok(Math.hypot(j.vx, j.vy) <= lim + 1e-6, `${j.id} acima de velMax`);
    }
    for (let a = 0; a < 22; a++) {
      for (let b = a + 1; b < 22; b++) {
        const d = Math.hypot(e.jogadores[a].x - e.jogadores[b].x, e.jogadores[a].y - e.jogadores[b].y);
        assert.ok(d >= 0.8 - 1e-3);
      }
    }
  }
});

test('terminou(): fase fim quando t >= duracao; depois disso passo() nao avanca', () => {
  const sim = nova({ duracao: 2 });
  assert.equal(sim.terminou(), false);
  sim.avancar(1.99);
  assert.equal(sim.terminou(), false);
  assert.equal(sim.estado().fase, 'jogo');
  sim.avancar(0.5);
  assert.equal(sim.terminou(), true);
  const e = sim.estado();
  assert.equal(e.fase, 'fim');
  assert.ok(Math.abs(e.t - 2) < 1e-9);
  sim.passo();
  sim.avancar(10);
  assert.deepEqual(sim.estado(), e);
  assert.equal(sim.historico().length, 21);
  assert.equal(sim.historico()[20].fase, 'fim');
});

test('duracao padrao da partida e 300 s', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: criarEsquema('4-4-2') });
  sim.avancar(299);
  assert.equal(sim.terminou(), false);
  sim.avancar(1);
  assert.equal(sim.terminou(), true);
});

test('esquema invalido lanca Error citando o time e o problema', () => {
  const ruim = criarEsquema('4-4-2');
  ruim.jogadores[3].atributos.velMax = 50;
  assert.throws(
    () => criarSimulacao({ casa: ruim, visitante: criarEsquema('4-4-2') }),
    (err) => err instanceof Error && /casa/.test(err.message) && /velMax/.test(err.message),
  );
  assert.throws(
    () => criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: ruim }),
    (err) => err instanceof Error && /visitante/.test(err.message),
  );
  assert.throws(() => criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: null }), Error);
  assert.throws(() => criarSimulacao({ casa: criarEsquema('4-4-2') }), Error);
  const semGoleiro = criarEsquema('4-4-2');
  semGoleiro.jogadores[0].funcao = 'zagueiro';
  assert.throws(() => criarSimulacao({ casa: semGoleiro, visitante: criarEsquema('4-4-2') }), Error);
});

test('opcoes invalidas lancam Error', () => {
  const base = { casa: criarEsquema('4-4-2'), visitante: criarEsquema('4-4-2') };
  assert.throws(() => criarSimulacao({ ...base, cenario: 'inexistente' }), /Cenário/);
  assert.throws(() => criarSimulacao({ ...base, duracao: 0 }), Error);
  assert.throws(() => criarSimulacao({ ...base, duracao: -5 }), Error);
  assert.throws(() => criarSimulacao({ ...base, duracao: NaN }), Error);
  assert.throws(() => criarSimulacao({ ...base, seed: NaN }), Error);
  const sim = criarSimulacao(base);
  assert.throws(() => sim.avancar(-1), Error);
  assert.throws(() => sim.avancar(NaN), Error);
});

test('src/sim/simulacao.js nao usa DOM, relogio, Math.random nem src/ui', () => {
  const src = readFileSync(new URL('../../src/sim/simulacao.js', import.meta.url), 'utf8');
  for (const proibido of ['Math.random', 'Date.now', 'performance.now', 'document', 'window', 'localStorage', 'canvas', 'src/ui', '/ui/']) {
    assert.ok(!src.includes(proibido), `usa ${proibido}`);
  }
  assert.ok(src.startsWith('// @ts-check'));
});
