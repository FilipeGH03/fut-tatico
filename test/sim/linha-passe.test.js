import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { criarNucleoSimulacao, criarSimulacao } from '../../src/sim/simulacao.js';
import { linhaDefensiva } from '../../src/sim/ia/posicionamento.js';
import {
  ANEIS,
  FOLGA_LINHA,
  MAX_ABRIDORES,
  RAIO_BUSCA,
  abrirLinhasDePasse,
  folgaDaLinha,
  linhaLivre,
  pontoDeLinhaLivre,
} from '../../src/sim/ia/linha-passe.js';
import { alvosComSaida } from '../fixtures/alvos.js';

/** B30 (D28): os companheiros mais perto do portador abrem linha de passe (ponto de linha livre a até 10 m do alvo). */

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ------------------------------------------------------------------ geometria

test('folgaDaLinha: distancia do adversario ao segmento (ponta do segmento conta)', () => {
  const o = { x: 0, y: 0 };
  const p = { x: 10, y: 0 };
  assert.equal(folgaDaLinha(o, p, [{ x: 5, y: 3 }]), 3);
  assert.equal(folgaDaLinha(o, p, [{ x: 13, y: 4 }]), 5);
  assert.equal(folgaDaLinha(o, p, [{ x: -3, y: 4 }]), 5);
  assert.equal(folgaDaLinha(o, p, [{ x: 5, y: 3 }, { x: 2, y: -1 }]), 1);
  assert.equal(folgaDaLinha(o, p, []), Infinity);
  assert.equal(folgaDaLinha(o, o, [{ x: 3, y: 4 }]), 5);
});

test('linhaLivre: livre com o adversario a 2 m ou mais, cortada com menos', () => {
  const o = { x: 0, y: 0 };
  const p = { x: 10, y: 0 };
  assert.equal(FOLGA_LINHA, 2);
  assert.ok(linhaLivre(o, p, [{ x: 5, y: 2 }]));
  assert.ok(!linhaLivre(o, p, [{ x: 5, y: 1.99 }]));
  assert.ok(linhaLivre(o, p, [{ x: 5, y: 1.5 }], 1));
});

// ------------------------------------------------------------------ pontoDeLinhaLivre

test('pontoDeLinhaLivre: linha ja livre, o alvo continua o mesmo', () => {
  const alvo = { x: 70, y: 34 };
  const p = pontoDeLinhaLivre({ x: 50, y: 34 }, alvo, [{ x: 60, y: 50 }]);
  assert.deepEqual(p, alvo);
});

test('pontoDeLinhaLivre: adversario cortando a linha, o ponto novo tem a linha livre (>= 2 m) e fica a ate 10 m do alvo', () => {
  const portador = { x: 50, y: 34 };
  const alvo = { x: 70, y: 34 };
  const adversarios = [{ x: 60, y: 34 }];
  assert.ok(!linhaLivre(portador, alvo, adversarios));
  const p = pontoDeLinhaLivre(portador, alvo, adversarios);
  assert.ok(p, 'achou um ponto');
  assert.ok(folgaDaLinha(portador, p, adversarios) >= 2, `folga ${folgaDaLinha(portador, p, adversarios)}`);
  assert.ok(dist(p, alvo) <= RAIO_BUSCA + 1e-9, `a ${dist(p, alvo)} m do alvo`);
  assert.ok(p.x >= 0 && p.x <= 105 && p.y >= 0 && p.y <= 68, 'dentro do campo');
});

test('pontoDeLinhaLivre: com a posicao atual ja em linha livre perto do alvo, fica onde esta (nao vai para o outro lado)', () => {
  const portador = { x: 50, y: 34 };
  const alvo = { x: 70, y: 34 };
  const adversarios = [{ x: 60, y: 34 }];
  const atual = { x: 68, y: 41 };
  assert.ok(linhaLivre(portador, atual, adversarios));
  const p = pontoDeLinhaLivre(portador, alvo, adversarios, atual);
  assert.ok(dist(p, atual) < 1e-9, `foi para ${JSON.stringify(p)}`);
});

test('pontoDeLinhaLivre: o ponto da decisao anterior vale enquanto serve (sem trocar de lado a cada decisao)', () => {
  const portador = { x: 50, y: 34 };
  const alvo = { x: 70, y: 34 };
  const adversarios = [{ x: 60, y: 34 }];
  // Parado no alvo (sobre a linha cortada), as duas pontas (cima e baixo) servem igual.
  const anterior = { x: 70, y: 41 };
  assert.ok(linhaLivre(portador, anterior, adversarios));
  const p = pontoDeLinhaLivre(portador, alvo, adversarios, alvo, anterior);
  assert.deepEqual(p, anterior);
});

test('pontoDeLinhaLivre: adversario colado no portador fecha todas as linhas (nada a fazer)', () => {
  const portador = { x: 50, y: 34 };
  const alvo = { x: 70, y: 34 };
  assert.equal(pontoDeLinhaLivre(portador, alvo, [{ x: 50.5, y: 34 }]), null);
});

test('pontoDeLinhaLivre: perto da lateral o ponto continua dentro do campo', () => {
  const portador = { x: 50, y: 5 };
  const alvo = { x: 70, y: 1 };
  const adversarios = [{ x: 60, y: 3 }];
  const p = pontoDeLinhaLivre(portador, alvo, adversarios);
  assert.ok(p);
  assert.ok(p.y >= 0 && p.y <= 68 && p.x >= 0 && p.x <= 105);
  assert.ok(folgaDaLinha(portador, p, adversarios) >= 2);
  assert.ok(dist(p, alvo) <= RAIO_BUSCA + 1e-9);
});

test('pontoDeLinhaLivre: os aneis ficam todos ate o raio de busca', () => {
  assert.ok(ANEIS.every((r) => r <= RAIO_BUSCA));
  assert.equal(Math.max(...ANEIS), RAIO_BUSCA);
});

// ------------------------------------------------------------------ abrirLinhasDePasse

function J(num, funcao, x, y) {
  return { num, funcao, x, y };
}

/** Portador em (50, 34); companheiros com o alvo 20 m a frente e um adversario no meio de cada linha. */
function montarEntrada(companheiros, linha = new Set([2, 3, 4, 5])) {
  const portador = { x: 50, y: 34 };
  const alvos = new Map(companheiros.map((c) => [c.num, { x: c.x + 20, y: c.y }]));
  const adversarios = companheiros.map((c) => ({ x: (50 + c.x + 20) / 2, y: (34 + c.y) / 2 }));
  return { portador, companheiros, adversarios, linhaDefensiva: linha, alvos };
}

test('abrirLinhasDePasse: so os 3 mais proximos do portador, fora da linha defensiva e sem o goleiro', () => {
  const c = [
    J(1, 'goleiro', 50, 36), // o mais perto, mas e o goleiro
    J(3, 'zagueiro', 50, 38), // linha defensiva
    J(6, 'volante', 52, 26),
    J(7, 'meia', 48, 44),
    J(8, 'meia', 45, 20),
    J(10, 'atacante', 60, 50),
    J(11, 'ponta', 55, 10),
  ];
  const ent = montarEntrada(c);
  const r = abrirLinhasDePasse(ent);
  assert.ok(r.size <= MAX_ABRIDORES);
  assert.ok(r.size > 0);
  assert.ok(!r.has(1), 'goleiro fica');
  assert.ok(!r.has(3), 'linha defensiva fica');
  assert.ok(!r.has(10) && !r.has(11), 'so os 3 mais proximos abrem linha');
  for (const [num, p] of r) {
    const alvo = ent.alvos.get(num);
    assert.ok(dist(p, alvo) <= RAIO_BUSCA + 1e-9, `${num}: a ${dist(p, alvo)} m do alvo`);
    assert.ok(folgaDaLinha(ent.portador, p, ent.adversarios) >= 2, `${num}: linha cortada`);
  }
});

test('abrirLinhasDePasse: quem ja tem a linha livre mantem o alvo (fora do resultado)', () => {
  const c = [J(6, 'volante', 52, 26), J(7, 'meia', 48, 44)];
  const ent = montarEntrada(c);
  ent.adversarios = [ent.adversarios[0]]; // so a linha do 6 esta cortada
  const r = abrirLinhasDePasse(ent);
  assert.ok(r.has(6));
  assert.ok(!r.has(7));
});

test('abrirLinhasDePasse: determinista e sem alterar a entrada', () => {
  const ent = montarEntrada([J(6, 'volante', 52, 26), J(7, 'meia', 48, 44), J(8, 'meia', 45, 20)]);
  const copia = structuredClone({ ...ent, linhaDefensiva: [...ent.linhaDefensiva], alvos: [...ent.alvos] });
  const a = abrirLinhasDePasse(ent);
  const b = abrirLinhasDePasse(ent);
  assert.deepEqual([...a], [...b]);
  assert.deepEqual(ent.companheiros, copia.companheiros);
  assert.deepEqual(ent.adversarios, copia.adversarios);
  assert.deepEqual([...ent.alvos], copia.alvos);
});

// ------------------------------------------------------------------ na simulacao

/**
 * Casa 4-3-3 com a bola no 8 em (55, 34); os outros da casa e do visitante espalhados longe; os dados em `colocar`
 * (id -> [x, y]) ficam onde se pede. Devolve a simulacao ja com o primeiro passo de IA decidido.
 */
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

/** Alvo de posicionamento (ataque) do jogador `num` da casa para a bola em `bola`. */
const alvoBase = (casa, num, bola) => alvosComSaida(casa, 'casa', 'ataque', bola, true).get(num);

test('simulacao: companheiro com a linha cortada vai para um ponto de linha livre a ate 10 m do alvo; a linha defensiva fica', () => {
  const casa = criarEsquema('4-3-3');
  // Atacante (10), meia (7) e ponta (9) perto do portador; o zagueiro 3 tambem, e e o mais perto.
  const lugares = { 'casa-8': [55, 34], 'casa-10': [66, 34], 'casa-7': [52, 24], 'casa-9': [60, 28], 'casa-3': [54, 36] };
  // Um adversario no meio da linha portador -> alvo de cada um dos tres (e do zagueiro).
  const bola = { x: 55, y: 34 };
  const cortes = {};
  for (const num of [10, 7, 9, 3]) {
    const alvo = alvoBase(casa, num, bola);
    cortes[num] = [(55 + alvo.x) / 2, (34 + alvo.y) / 2];
  }
  const colocar = { ...lugares, 'visitante-5': cortes[10], 'visitante-6': cortes[7], 'visitante-7': cortes[9], 'visitante-8': cortes[3] };
  const { sim } = montar(colocar);
  sim.avancar(0.1);
  const e = sim.estado();
  assert.equal(e.fase, 'jogo');
  assert.equal(e.bola.dono, 'casa-8');
  const adversarios = e.jogadores.filter((j) => j.time === 'visitante');
  const portador = e.jogadores.find((j) => j.id === 'casa-8');
  const b = { x: e.bola.x, y: e.bola.y };
  let abriram = 0;
  for (const num of [10, 7, 9]) {
    const j = e.jogadores.find((x) => x.id === `casa-${num}`);
    const base = alvoBase(casa, num, b);
    assert.ok(dist(j.alvo, base) <= RAIO_BUSCA + 1e-6, `casa-${num}: alvo a ${dist(j.alvo, base)} m do de posicionamento`);
    const folga = folgaDaLinha(portador, j.alvo, adversarios);
    if (!linhaLivre(portador, base, adversarios)) {
      assert.ok(folga >= FOLGA_LINHA, `casa-${num}: folga ${folga}`);
      assert.ok(dist(j.alvo, base) > 0, `casa-${num}: mudou de alvo`);
      abriram++;
    }
  }
  assert.equal(abriram, 3, `${abriram} companheiros abriram linha`);
  // A linha defensiva (zagueiro 3, o mais perto do portador) segue o alvo de posicionamento.
  const zagueiro = e.jogadores.find((x) => x.id === 'casa-3');
  const baseZ = alvoBase(casa, 3, b);
  assert.ok(dist(zagueiro.alvo, baseZ) < 1e-9, `zagueiro foi para ${JSON.stringify(zagueiro.alvo)}, base ${JSON.stringify(baseZ)}`);
  assert.ok(linhaDefensiva(casa).has(3));
});

test('simulacao: o quarto companheiro mais proximo nao abre linha (so ate 3)', () => {
  const casa = criarEsquema('4-3-3');
  const bola = { x: 55, y: 34 };
  // 9, 7 e 10 sao os tres mais perto (7,8 / 10,4 / 11 m); o ponta 11 (16 m) e o quarto.
  const lugares = { 'casa-8': [55, 34], 'casa-10': [66, 34], 'casa-7': [52, 24], 'casa-9': [60, 28], 'casa-11': [62, 48] };
  const colocar = { ...lugares };
  const adv = ['visitante-5', 'visitante-6', 'visitante-7', 'visitante-8'];
  [10, 7, 9, 11].forEach((num, i) => {
    const alvo = alvoBase(casa, num, bola);
    colocar[adv[i]] = [(55 + alvo.x) / 2, (34 + alvo.y) / 2];
  });
  const { sim } = montar(colocar);
  sim.avancar(0.1);
  const e = sim.estado();
  const b = { x: e.bola.x, y: e.bola.y };
  const portador = e.jogadores.find((j) => j.id === 'casa-8');
  const adversarios = e.jogadores.filter((j) => j.time === 'visitante');
  const mudaram = [10, 7, 9, 11].filter((num) => dist(e.jogadores.find((x) => x.id === `casa-${num}`).alvo, alvoBase(casa, num, b)) > 1e-9);
  assert.deepEqual(mudaram, [10, 7, 9], 'os tres mais perto abrem linha; o ponta 11 (quarto) nao');
  assert.ok(!linhaLivre(portador, alvoBase(casa, 11, b), adversarios), 'a linha do 11 estava cortada');
});

test('simulacao: sem a bola em jogo (defendendo) ninguem do time muda de alvo por linha de passe', () => {
  const casa = criarEsquema('4-3-3');
  const lugares = { 'visitante-8': [50, 34] };
  const { sim, interno } = montar(lugares);
  // O visitante domina a bola: a casa passa a defender (a transicao dura 3 s).
  Object.assign(interno.corpo('visitante-8'), { x: 50, y: 34 });
  Object.assign(interno.bola, { x: 50, y: 34 });
  interno.dominar('visitante-8');
  sim.avancar(0.2);
  const e = sim.estado();
  assert.equal(e.bola.dono, 'visitante-8');
  const b = { x: e.bola.x, y: e.bola.y };
  const transicao = alvosComSaida(casa, 'casa', 'transicao', b, true);
  for (const j of e.jogadores.filter((x) => x.time === 'casa' && x.estado === 'transicao')) {
    const base = transicao.get(Number(j.id.split('-')[1]));
    assert.ok(dist(j.alvo, base) < 1e-6, `${j.id}: alvo fora do de transicao`);
  }
});

// ------------------------------------------------------------------ prova: 12 seeds x 300 s

const LINHA_DEFENSIVA_FUNCOES = new Set(['zagueiro', 'lateral', 'goleiro']);

/**
 * Fracao dos instantes (histórico a 10 Hz, bola em jogo com portador, nenhum adversario a menos de
 * {@link FOLGA_LINHA} m dele) em que pelo menos um dos 3 companheiros mais perto do portador (fora da linha
 * defensiva e sem o goleiro, os que abrem linha) tem a linha livre. Com um adversario colado no portador
 * nenhuma linha pode ser livre (a regra da D28 conta a distancia ao segmento inteiro), por isso esses instantes
 * ficam fora: nao dependem de quem abre a linha.
 */
function medirLinhaLivre(seeds, duracao) {
  let instantes = 0;
  let comLinha = 0;
  for (const seed of seeds) {
    const sim = criarSimulacao({ casa: ESQUEMAS_PRONTOS.posse433(), visitante: ESQUEMAS_PRONTOS.pressaoAlta442(), seed, duracao });
    while (!sim.terminou()) sim.passo();
    for (const e of sim.historico()) {
      if (e.fase !== 'jogo' || !e.bola.dono) continue;
      const portador = e.jogadores.find((j) => j.id === e.bola.dono);
      const adversarios = e.jogadores.filter((j) => j.time !== portador.time);
      if (adversarios.some((a) => dist(a, portador) < FOLGA_LINHA)) continue;
      const abridores = e.jogadores
        .filter((j) => j.time === portador.time && j !== portador && !LINHA_DEFENSIVA_FUNCOES.has(j.funcao))
        .sort((p, q) => dist(p, portador) - dist(q, portador))
        .slice(0, MAX_ABRIDORES);
      instantes++;
      if (abridores.some((c) => linhaLivre(portador, c, adversarios))) comLinha++;
    }
  }
  return { instantes, fracao: comLinha / instantes };
}

/**
 * Base medida antes da B30 (commit 6a688ef, mesmo metodo, mesmas 12 seeds, 4-3-3 posse x 4-4-2 pressao alta, 300 s):
 * 6901 instantes sem adversario a menos de 2 m do portador, em 79,3% deles pelo menos um dos 3 mais perto tinha a linha livre.
 * (Contando todos os 10 companheiros a medida satura: o teto e a fracao sem adversario a menos de 2 m do portador, ~77%,
 * e a base ja estava em 74,5%.)
 */
const BASE_LINHA_LIVRE = 0.793;

test('prova (12 seeds x 300 s): a fracao de instantes com linha de passe livre entre os que abrem linha sobe em relacao a base', () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const { instantes, fracao } = medirLinhaLivre(seeds, 300);
  assert.ok(instantes > 3000, `${instantes} instantes medidos`);
  assert.ok(fracao > BASE_LINHA_LIVRE, `linha livre em ${(fracao * 100).toFixed(1)}% dos instantes, base ${(BASE_LINHA_LIVRE * 100).toFixed(1)}%`);
});

test('partida corrida: mesma seed repete a partida (a busca da linha de passe nao usa sorteio nem estado fora da simulacao)', () => {
  const faz = () => {
    const sim = criarSimulacao({ casa: ESQUEMAS_PRONTOS.posse433(), visitante: ESQUEMAS_PRONTOS.pressaoAlta442(), seed: 7, duracao: 30 });
    while (!sim.terminou()) sim.passo();
    return JSON.stringify(sim.historico());
  };
  assert.equal(faz(), faz());
});
