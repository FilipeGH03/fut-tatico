import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';

const FASES = ['saida', 'jogo', 'lateral', 'escanteio', 'tiro_meta', 'tiro_livre', 'gol', 'fim'];
const CHAVES_EVENTO = ['t', 'tipo', 'time', 'de', 'para', 'x', 'y', 'xDest', 'yDest', 'resultado'];

function nova(extra = {}) {
  return criarNucleoBolaSolta({
    casa: criarEsquema('4-3-3'),
    visitante: retranca541(),
    seed: 42,
    duracao: 300,
    ...extra,
  });
}

/** Põe a bola em movimento (a bola nasce sem dono). */
function lancarBola(interno, { x, y, z = 0.11, vx = 0, vy = 0, vz = 0 }) {
  Object.assign(interno.bola, { x, y, z, vx, vy, vz });
}

/** Roda até a fase mudar para `fase` (no máximo `max` passos). */
function ate(sim, fase, max = 600) {
  for (let i = 0; i < max && sim.estado().fase !== fase; i++) sim.passo();
  return sim.estado();
}

function rodarSegundos(sim, s) {
  sim.avancar(s);
}

const porTipo = (sim, tipo) => sim.eventos().filter((e) => e.tipo === tipo);

test('criarSimulacao continua devolvendo só a API do contrato 1.4', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2') });
  assert.deepEqual(Object.keys(sim).sort(), ['avancar', 'estado', 'eventos', 'historico', 'passo', 'terminou']);
});

test('gol: bola cruza a linha entre os postes abaixo de 2,44 m → evento gol, placar e fase gol', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-9');
  lancarBola(interno, { x: 102, y: 34, z: 1, vx: 25 });
  const e = ate(sim, 'gol');
  assert.equal(e.fase, 'gol');
  assert.deepEqual(e.placar, { casa: 1, visitante: 0 });
  const gols = porTipo(sim, 'gol');
  assert.equal(gols.length, 1);
  assert.equal(gols[0].time, 'casa');
  assert.equal(gols[0].de, 'casa-9');
  assert.equal(gols[0].x, CAMPO.comprimento);
  assert.ok(Math.abs(gols[0].y - 34) < 0.01);
  assert.equal(gols[0].resultado, null);
  assert.equal(e.bola.dono, null);
  assert.equal(e.posse, null);
  assert.equal(e.bola.vx, 0);
  assert.ok(e.bola.x <= CAMPO.comprimento + 1e-9);
});

test('gol: depois da pausa o outro time faz a saída de bola no centro, e o jogo volta', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-9');
  lancarBola(interno, { x: 102, y: 34, z: 1, vx: 25 });
  ate(sim, 'gol');
  const tGol = sim.estado().t;
  ate(sim, 'saida', 400);
  const s = sim.estado();
  assert.equal(s.fase, 'saida');
  // B31: a pausa dura no mínimo 3 s e segue até todos chegarem ao próprio campo (limite de 30 s).
  assert.ok(s.t - tGol >= 2.9 && s.t - tGol <= 30.1, `pausa do gol: ${s.t - tGol}`);
  assert.equal(s.bola.x, 52.5);
  assert.equal(s.bola.y, 34);
  assert.equal(s.posse, 'visitante');
  const dono = s.jogadores.find((j) => j.id === s.bola.dono);
  assert.equal(dono.time, 'visitante');
  assert.notEqual(dono.funcao, 'goleiro');
  assert.equal(dono.estado, 'reposicao');
  assert.deepEqual(s.placar, { casa: 1, visitante: 0 });
  rodarSegundos(sim, 1.1);
  assert.equal(sim.estado().fase, 'jogo');
  // B16: o primeiro toque da saida de bola e um passe do cobrador (a bola pode estar a caminho do companheiro).
  const passe = porTipo(sim, 'passe').find((e) => e.t > tGol);
  assert.ok(passe, 'o cobrador passa');
  assert.equal(passe.de, dono.id);
  assert.equal(passe.time, 'visitante', 'o passe da saída é de quem sofreu o gol');
});

test('gol do visitante (para x < 0) e gol contra contam para quem ataca o gol', () => {
  const { sim, interno } = nova();
  interno.registrarToque('visitante-9');
  lancarBola(interno, { x: 3, y: 36, z: 1, vx: -25 });
  ate(sim, 'gol');
  assert.deepEqual(sim.estado().placar, { casa: 0, visitante: 1 });
  assert.equal(porTipo(sim, 'gol')[0].de, 'visitante-9');

  const { sim: s2, interno: i2 } = nova();
  i2.registrarToque('casa-3'); // defensor da casa põe contra o próprio gol
  lancarBola(i2, { x: 3, y: 34, z: 1, vx: -25 });
  ate(s2, 'gol');
  assert.deepEqual(s2.estado().placar, { casa: 0, visitante: 1 });
  assert.equal(porTipo(s2, 'gol')[0].time, 'visitante');
  assert.equal(porTipo(s2, 'gol')[0].de, null, 'gol contra: sem autor do time que marcou');
});

test('por cima do travessão → tiro de meta do defensor (goleiro cobra, 5,5 m da linha)', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-9');
  lancarBola(interno, { x: 102, y: 34, z: 3, vx: 25 });
  const e = ate(sim, 'tiro_meta');
  assert.equal(e.fase, 'tiro_meta');
  assert.deepEqual(e.placar, { casa: 0, visitante: 0 });
  assert.equal(porTipo(sim, 'gol').length, 0);
  const ev = porTipo(sim, 'tiro_meta');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].time, 'visitante');
  assert.equal(ev[0].x, CAMPO.comprimento - 5.5);
  assert.equal(ev[0].y, 34);
  const gk = e.jogadores.find((j) => j.time === 'visitante' && j.funcao === 'goleiro');
  assert.equal(ev[0].de, gk.id);
  assert.equal(e.bola.dono, gk.id);
  assert.equal(e.posse, 'visitante');
  assert.equal(e.bola.x, CAMPO.comprimento - 5.5);
  assert.ok(Math.hypot(gk.x - e.bola.x, gk.y - e.bola.y) < 0.5, 'o goleiro está na bola');
});

test('bola para fora ao lado do poste após toque do atacante → tiro de meta', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-9');
  lancarBola(interno, { x: 102, y: 45, z: 0.11, vx: 25 });
  assert.equal(ate(sim, 'tiro_meta').fase, 'tiro_meta');
  assert.equal(porTipo(sim, 'tiro_meta')[0].time, 'visitante');
});

test('linha de fundo após toque do defensor → escanteio do atacante, no canto mais próximo', () => {
  const { sim, interno } = nova();
  interno.registrarToque('visitante-4');
  lancarBola(interno, { x: 102, y: 20, z: 0.11, vx: 25 });
  const e = ate(sim, 'escanteio');
  assert.equal(e.fase, 'escanteio');
  const ev = porTipo(sim, 'escanteio');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].time, 'casa');
  assert.equal(ev[0].x, CAMPO.comprimento);
  assert.equal(ev[0].y, 0);
  assert.equal(e.posse, 'casa');
  const cobrador = e.jogadores.find((j) => j.id === e.bola.dono);
  assert.equal(cobrador.time, 'casa');
  assert.notEqual(cobrador.funcao, 'goleiro');
  assert.equal(ev[0].de, cobrador.id);
});

test('escanteio do visitante: toque do defensor da casa na linha de fundo x = 0, canto de cima', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-4');
  lancarBola(interno, { x: 3, y: 50, vx: -25 });
  ate(sim, 'escanteio');
  const ev = porTipo(sim, 'escanteio')[0];
  assert.equal(ev.time, 'visitante');
  assert.equal(ev.x, 0);
  assert.equal(ev.y, CAMPO.largura);
});

test('lateral: bola sai pela lateral → lateral para o time que não tocou por último', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-8');
  lancarBola(interno, { x: 50, y: 66, vy: 12 });
  const e = ate(sim, 'lateral');
  assert.equal(e.fase, 'lateral');
  const ev = porTipo(sim, 'lateral');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].time, 'visitante');
  assert.equal(ev[0].y, CAMPO.largura);
  assert.ok(Math.abs(ev[0].x - 50) < 0.01);
  assert.equal(e.posse, 'visitante');
  assert.equal(e.bola.y, CAMPO.largura);

  const { sim: s2, interno: i2 } = nova();
  i2.registrarToque('visitante-8');
  lancarBola(i2, { x: 30, y: 2, vy: -12 });
  ate(s2, 'lateral');
  const ev2 = porTipo(s2, 'lateral')[0];
  assert.equal(ev2.time, 'casa');
  assert.equal(ev2.y, 0);
});

test('depois da pausa de reposição a fase volta a jogo e o cobrador continua com a bola', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-8');
  lancarBola(interno, { x: 50, y: 66, vy: 12 });
  const e = ate(sim, 'lateral');
  const dono = e.bola.dono;
  rodarSegundos(sim, 0.5);
  assert.equal(sim.estado().fase, 'lateral');
  rodarSegundos(sim, 0.6);
  const s = sim.estado();
  assert.equal(s.fase, 'jogo');
  assert.equal(s.bola.dono, dono);
  // Com dono, a bola acompanha o jogador.
  const j = s.jogadores.find((x) => x.id === dono);
  assert.ok(Math.hypot(j.x - s.bola.x, j.y - s.bola.y) < 1e-9);
});

test('toque do cobrador devolve a bola ao jogo antes do fim da pausa', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-8');
  lancarBola(interno, { x: 50, y: 66, vy: 12 });
  const e = ate(sim, 'lateral');
  interno.registrarToque(e.bola.dono);
  assert.equal(sim.estado().fase, 'jogo');
});

test('sem ninguém tocar, a lateral é do outro time do mais próximo da saída', () => {
  const { sim, interno } = nova();
  // Posta os jogadores longe do ponto de saída, só casa-8 perto.
  for (const j of sim.estado().jogadores) {
    const c = interno.corpo(j.id);
    c.x = 10;
    c.y = 30;
  }
  const c8 = interno.corpo('casa-8');
  c8.x = 60;
  c8.y = 66;
  lancarBola(interno, { x: 60, y: 67.9, vy: 30 });
  ate(sim, 'lateral');
  assert.equal(porTipo(sim, 'lateral')[0].time, 'visitante');
});

test('bola que ainda não saiu não muda a fase', () => {
  const { sim, interno } = nova();
  lancarBola(interno, { x: 50, y: 30, vx: 3 });
  rodarSegundos(sim, 2);
  assert.equal(sim.estado().fase, 'jogo');
  assert.equal(sim.eventos().length, 0);
});

/** Prepara um lance de impedimento: casa-8 com a bola em x = 70; visitante recuado, goleiro em 104 e penúltimo em 90. */
function lanceImpedimento({ xReceptor }) {
  const nucleo = nova();
  const { sim, interno } = nucleo;
  for (const j of sim.estado().jogadores) {
    const c = interno.corpo(j.id);
    if (j.time === 'visitante') {
      c.x = j.funcao === 'goleiro' ? 104 : j.num === 2 ? 90 : 85 - j.num;
      c.y = 10 + 5 * j.num;
    } else {
      c.x = 40 + j.num;
      c.y = 5 + 5 * j.num;
    }
  }
  const passador = interno.corpo('casa-8');
  passador.x = 70;
  passador.y = 34;
  const receptor = interno.corpo('casa-9');
  receptor.x = xReceptor;
  receptor.y = 40;
  Object.assign(interno.bola, { x: 70, y: 34, z: 0.11, vx: 0, vy: 0, vz: 0 });
  return nucleo;
}

test('passe para jogador impedido → passe impedimento e tiro livre do outro time', () => {
  const { sim, interno } = lanceImpedimento({ xReceptor: 97 });
  const impedido = interno.registrarPasse({ de: 'casa-8', para: 'casa-9', xDest: 97, yDest: 40 });
  assert.equal(impedido, true);
  const passes = porTipo(sim, 'passe');
  assert.equal(passes.length, 1);
  assert.equal(passes[0].resultado, 'impedimento');
  assert.equal(passes[0].time, 'casa');
  assert.equal(passes[0].de, 'casa-8');
  assert.equal(passes[0].para, 'casa-9');
  assert.equal(passes[0].xDest, 97);
  const livres = porTipo(sim, 'tiro_livre');
  assert.equal(livres.length, 1);
  assert.equal(livres[0].time, 'visitante');
  assert.equal(livres[0].x, 97);
  assert.equal(livres[0].y, 40);
  const e = sim.estado();
  assert.equal(e.fase, 'tiro_livre');
  assert.equal(e.posse, 'visitante');
  assert.equal(e.bola.x, 97);
  assert.equal(e.bola.y, 40);
  const cobrador = e.jogadores.find((j) => j.id === e.bola.dono);
  assert.equal(cobrador.time, 'visitante');
  assert.equal(ev(sim, 'passe', 'impedimento'), 1);
});

function ev(sim, tipo, resultado) {
  return sim.eventos().filter((e) => e.tipo === tipo && e.resultado === resultado).length;
}

test('passe para jogador em posição legal (atrás do penúltimo adversário) não é impedimento', () => {
  const { sim, interno } = lanceImpedimento({ xReceptor: 88 });
  const impedido = interno.registrarPasse({ de: 'casa-8', para: 'casa-9', xDest: 88, yDest: 40 });
  assert.equal(impedido, false);
  assert.equal(porTipo(sim, 'passe')[0].resultado, null);
  assert.equal(porTipo(sim, 'tiro_livre').length, 0);
  assert.equal(sim.estado().fase, 'jogo');
});

test('o impedimento vale na posição do momento do passe, não onde o recebedor chega', () => {
  const { sim, interno } = lanceImpedimento({ xReceptor: 80 });
  const impedido = interno.registrarPasse({ de: 'casa-8', para: 'casa-9', xDest: 100, yDest: 40 });
  assert.equal(impedido, false);
  interno.corpo('casa-9').x = 99; // depois do passe, já além da linha: não muda nada
  sim.avancar(0.2);
  assert.equal(porTipo(sim, 'tiro_livre').length, 0);
});

test('primeiro toque depois de lateral, escanteio ou tiro de meta nunca é impedimento', () => {
  const { sim, interno } = lanceImpedimento({ xReceptor: 97 });
  // A bola sai pela lateral; o time da casa repõe (visitante tocou por último).
  interno.registrarToque('visitante-5');
  lancarBola(interno, { x: 70, y: 66, vy: 12 });
  ate(sim, 'lateral');
  assert.equal(porTipo(sim, 'lateral')[0].time, 'casa');
  const cobrador = sim.estado().bola.dono;
  // A reposição move o cobrador; refaz a posição do recebedor impedido.
  interno.corpo('casa-9').x = 97;
  interno.corpo('casa-9').y = 40;
  const impedido = interno.registrarPasse({ de: cobrador, para: 'casa-9', xDest: 97, yDest: 40 });
  assert.equal(impedido, false);
  assert.equal(porTipo(sim, 'tiro_livre').length, 0);
  // O próximo passe já vale impedimento.
  interno.corpo('casa-8').x = 70;
  Object.assign(interno.bola, { x: 70, y: 34 });
  assert.equal(interno.registrarPasse({ de: 'casa-8', para: 'casa-9', xDest: 97, yDest: 40 }), true);
});

test('passe: resultado certo, interceptado e errado quando a bola é tocada de novo ou sai', () => {
  const certo = lanceImpedimento({ xReceptor: 85 });
  certo.interno.registrarPasse({ de: 'casa-8', para: 'casa-9', xDest: 85, yDest: 40 });
  assert.equal(porTipo(certo.sim, 'passe')[0].resultado, null, 'enquanto rola');
  certo.interno.registrarToque('casa-9');
  assert.equal(porTipo(certo.sim, 'passe')[0].resultado, 'certo');

  const interc = lanceImpedimento({ xReceptor: 85 });
  interc.interno.registrarPasse({ de: 'casa-8', para: 'casa-9', xDest: 85, yDest: 40 });
  interc.interno.registrarToque('visitante-6');
  assert.equal(porTipo(interc.sim, 'passe')[0].resultado, 'interceptado');

  const errado = lanceImpedimento({ xReceptor: 85 });
  errado.interno.registrarPasse({ de: 'casa-8', para: 'casa-9', xDest: 85, yDest: 40 });
  lancarBola(errado.interno, { x: 70, y: 66, vy: 12 });
  ate(errado.sim, 'lateral');
  assert.equal(porTipo(errado.sim, 'passe')[0].resultado, 'errado');
});

test('chute: gol, fora, bloqueado e defesa', () => {
  // gol
  const a = nova();
  // B39 (D35): chute forte no goleiro, que o alcança mas não segura, sai espalmado; o gol aqui vai no canto, longe do alcance dele.
  a.interno.registrarChute({ de: 'casa-9', xDest: 105, yDest: 31 });
  lancarBola(a.interno, { x: 100, y: 31, z: 1, vx: 25 });
  ate(a.sim, 'gol');
  assert.equal(porTipo(a.sim, 'chute')[0].resultado, 'gol');
  assert.equal(porTipo(a.sim, 'chute')[0].time, 'casa');

  // fora (por cima)
  const b = nova();
  b.interno.registrarChute({ de: 'casa-9', xDest: 105, yDest: 34 });
  lancarBola(b.interno, { x: 100, y: 34, z: 3, vx: 25 });
  ate(b.sim, 'tiro_meta');
  assert.equal(porTipo(b.sim, 'chute')[0].resultado, 'fora');

  // bloqueado por jogador de linha
  const c = nova();
  c.interno.registrarChute({ de: 'casa-9', xDest: 105, yDest: 34 });
  assert.equal(porTipo(c.sim, 'chute')[0].resultado, null);
  c.interno.registrarToque('visitante-4');
  assert.equal(porTipo(c.sim, 'chute')[0].resultado, 'bloqueado');

  // defesa do goleiro
  const d = nova();
  d.interno.registrarChute({ de: 'casa-9', xDest: 105, yDest: 34 });
  const gk = d.sim.estado().jogadores.find((j) => j.time === 'visitante' && j.funcao === 'goleiro');
  d.interno.registrarToque(gk.id);
  assert.equal(porTipo(d.sim, 'chute')[0].resultado, 'defesa');
});

test('registrar com id inexistente lança Error', () => {
  const { interno } = nova();
  assert.throws(() => interno.registrarToque('casa-99'), /desconhecido/);
  assert.throws(() => interno.registrarPasse({ de: 'casa-8', para: 'x-1', xDest: 0, yDest: 0 }), /desconhecido/);
});

test('eventos de regras seguem o contrato 1.3 (todas as chaves, ordenados por t)', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-9');
  lancarBola(interno, { x: 102, y: 34, z: 1, vx: 25 });
  ate(sim, 'gol');
  sim.avancar(4.5);
  const es = sim.eventos();
  assert.ok(es.length >= 1);
  for (const e of es) assert.deepEqual(Object.keys(e), CHAVES_EVENTO);
  for (let i = 1; i < es.length; i++) assert.ok(es[i].t >= es[i - 1].t);
});

test('fase sempre dentro do contrato 1.2 e estado dos jogadores válido durante gol e saída', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-9');
  lancarBola(interno, { x: 102, y: 34, z: 1, vx: 25 });
  const estados = ['posicionando', 'marcando', 'cobrindo', 'pressionando', 'disputando', 'com_bola', 'transicao', 'reposicao'];
  for (let i = 0; i < 600; i++) {
    sim.passo();
    const s = sim.estado();
    assert.ok(FASES.includes(s.fase), s.fase);
    for (const j of s.jogadores) assert.ok(estados.includes(j.estado), j.estado);
    assert.ok(Number.isFinite(s.bola.x) && Number.isFinite(s.bola.y) && Number.isFinite(s.bola.z));
  }
});

test('determinismo: mesma sequência de lances dá o mesmo estado, eventos e histórico', () => {
  const roda = () => {
    const { sim, interno } = nova();
    interno.registrarToque('casa-9');
    lancarBola(interno, { x: 102, y: 34, z: 1, vx: 25 });
    sim.avancar(6);
    interno.registrarToque('visitante-4');
    lancarBola(interno, { x: 50, y: 66, vy: 12 });
    sim.avancar(5);
    return sim;
  };
  const a = roda();
  const b = roda();
  assert.deepEqual(a.estado(), b.estado());
  assert.deepEqual(a.eventos(), b.eventos());
  assert.deepEqual(a.historico(), b.historico());
});

test('estado() continua cópia e a bola do snapshot só tem os sete campos', () => {
  const { sim, interno } = nova();
  interno.registrarToque('casa-9');
  lancarBola(interno, { x: 102, y: 34, z: 1, vx: 25 });
  ate(sim, 'gol');
  const e = sim.estado();
  assert.deepEqual(Object.keys(e.bola), ['x', 'y', 'z', 'vx', 'vy', 'vz', 'dono']);
  e.placar.casa = 99;
  assert.equal(sim.estado().placar.casa, 1);
});

test('gol perto do fim: o jogo termina em fim sem erro mesmo durante a pausa', () => {
  const { sim, interno } = nova({ duracao: 2 });
  interno.registrarToque('casa-9');
  lancarBola(interno, { x: 102, y: 34, z: 1, vx: 25 });
  sim.avancar(5);
  assert.equal(sim.terminou(), true);
  assert.equal(sim.estado().fase, 'fim');
  assert.deepEqual(sim.estado().placar, { casa: 1, visitante: 0 });
});

test('B21: o README descreve a saída de bola e não fala em bola solta no início', async () => {
  const { readFileSync } = await import('node:fs');
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  assert.match(readme, /Saída de bola/);
  assert.doesNotMatch(readme, /bola solta/i);
});
