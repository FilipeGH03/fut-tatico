// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { criarNucleoSimulacao, criarSimulacao } from '../../src/sim/simulacao.js';
import { RAIO_CAMINHO_LIVRE, planejarToque } from '../../src/sim/ia/conducao-rapida.js';

/** B43 (testador, D41, D44): casos de borda da condução em velocidade que o teste do executor não cobre. */

/** @param {number} x @param {number} y @param {number} [vx] @param {number} [vy] */
const J = (x, y, vx = 0, vy = 0) => ({ id: 'casa-8', num: 8, funcao: 'meia', x, y, vx, vy, velMax: 8.5, aceleracao: 3.5 });
/** @param {number} x @param {number} y */
const adv = (x, y) => ({ id: 'visitante-5', num: 5, funcao: 'volante', x, y, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5 });

// ------------------------------------------------------------------ limites da regra "a menos de 5 m" (funções puras)

test('limite do campo livre: adversario a exatos 5 m do caminho nao ocupa (a regra e "a menos de 5 m"); a 4,9 m ocupa', () => {
  // Caminho do portador (30,34) ao alvo (35,34) e dali a retomada, todo sobre y = 34. Adversario em x = 32,5:
  // a distancia ao trecho e exatamente a componente em y.
  assert.equal(RAIO_CAMINHO_LIVRE, 5);
  const livre = planejarToque({ portador: J(30, 34, 5, 0), alvo: { x: 35, y: 34 }, adversarios: [adv(32.5, 39)], afastamento: 3 });
  assert.notEqual(livre, null, 'a 5 m exatos o toque deveria sair');
  const ocupado = planejarToque({ portador: J(30, 34, 5, 0), alvo: { x: 35, y: 34 }, adversarios: [adv(32.5, 38.9)], afastamento: 3 });
  assert.equal(ocupado, null, 'a 4,9 m o toque nao deveria sair');
});

test('alvo colado no portador (menos de 1 m) nao da toque: ele conduz colada', () => {
  // Deslocamento de 0,9 m: abaixo de DESLOC_MIN_TOQUE, sem direcao de toque.
  assert.equal(planejarToque({ portador: J(30, 34, 5, 0), alvo: { x: 30.9, y: 34 }, adversarios: [], afastamento: 3 }), null);
  // Logo acima do minimo (1,2 m) a direcao existe e o toque sai com campo livre.
  assert.notEqual(planejarToque({ portador: J(30, 34, 5, 0), alvo: { x: 31.2, y: 34 }, adversarios: [], afastamento: 2 }), null);
});

// ------------------------------------------------------------------ na simulacao

/**
 * Partida com o portador `casa-8` no ponto e o resto parado no lugar (refeito a cada passo). `interceptador` (opcional) é
 * um adversário que não é congelado: quem chamar o move (teleporte) no passo que quiser.
 */
function cena({ onde = [30, 34], seed = 4, duracao = 60 } = {}) {
  const casa = criarEsquema('4-3-3');
  const { sim, interno } = criarNucleoSimulacao({ casa, visitante: criarEsquema('4-4-2'), seed, duracao });
  /** @type {Record<string, [number, number]>} */
  const lugares = { 'casa-8': onde };
  let ic = 0;
  let iv = 0;
  for (const j of sim.estado().jogadores) {
    if (lugares[j.id]) continue;
    lugares[j.id] = j.time === 'casa' ? [4 + 2 * ic++, 2] : [96 + (iv % 4) * 2, 66 - Math.floor(iv / 4) * 2];
    if (j.time === 'visitante') iv++;
  }
  const congelar = () => {
    for (const [id, p] of Object.entries(lugares)) {
      if (id === 'casa-8') continue;
      Object.assign(interno.corpo(id), { x: p[0], y: p[1], vx: 0, vy: 0 });
    }
  };
  congelar();
  const c = interno.corpo('casa-8');
  Object.assign(c, { x: onde[0], y: onde[1], vx: 0, vy: 0 });
  Object.assign(interno.bola, { x: c.x, y: c.y });
  interno.dominar('casa-8');
  return { sim, interno, congelar };
}

test('interceptacao do toque: visitante que chega na bola antes da retomada ganha a posse com um evento recuperacao, sem passe', () => {
  const m = cena();
  let tocou = false;
  /** @type {{ t: number } | null} */
  let roubo = null;
  for (let i = 0; i < 60 * 3 && !roubo; i++) {
    m.congelar();
    const e = m.sim.estado();
    if (!tocou && e.bola.dono === null && e.posse === 'casa' && Math.hypot(e.bola.vx, e.bola.vy) > 3) tocou = true;
    if (tocou) {
      // O visitante-5 aparece na bola com a mesma velocidade dela (dentro do raio de controle): ele domina.
      const b = e.bola;
      Object.assign(m.interno.corpo('visitante-5'), { x: b.x, y: b.y, vx: b.vx, vy: b.vy });
    }
    m.sim.passo();
    const f = m.sim.estado();
    if (tocou && f.bola.dono === 'visitante-5') roubo = { t: f.t };
  }
  assert.ok(tocou, 'o toque nao aconteceu');
  assert.ok(roubo, 'o visitante nao dominou a bola do toque');
  const e = m.sim.estado();
  assert.equal(e.posse, 'visitante', 'a posse deveria ser do visitante');
  const evs = m.sim.eventos();
  const recs = evs.filter((ev) => ev.tipo === 'recuperacao');
  assert.equal(recs.length, 1, `recuperacoes: ${recs.length}`);
  assert.equal(recs[0].time, 'visitante');
  assert.equal(recs[0].de, 'visitante-5');
  assert.ok(evs.every((ev) => !(ev.tipo === 'passe' && ev.time === 'casa')), 'o toque nao pode virar passe do casa');
  // O casa nao ganhou recuperacao nem desarme no toque (a bola era dele).
  assert.ok(evs.every((ev) => ev.tipo !== 'desarme'), 'nao deve haver desarme');
});

test('toque perto das linhas: a bola nao sai de jogo (nenhuma reposicao) e fica dentro do campo durante a condução', () => {
  /** @type {[number, number][]} */
  // Pontos colados nas laterais (y perto de 0 ou de 68) e na linha de fundo com o toque de fato (seed 7, medido antes).
  const pontos = [
    [60, 3],
    [90, 64],
    [40, 64.5],
    [8, 60],
  ];
  for (const onde of pontos) {
    const m = cena({ onde, seed: 7, duracao: 30 });
    let dentro = true;
    let toques = 0;
    let anterior = false;
    for (let i = 0; i < 60 * 3; i++) {
      m.congelar();
      m.sim.passo();
      const e = m.sim.estado();
      const b = e.bola;
      if (b.x < -1e-9 || b.x > CAMPO.comprimento + 1e-9 || b.y < -1e-9 || b.y > CAMPO.largura + 1e-9) dentro = false;
      const emToque = b.dono === null && e.posse === 'casa';
      if (emToque && !anterior) toques++;
      anterior = emToque;
    }
    assert.ok(toques >= 1, `${onde}: nenhum toque curto (o teste ficaria vazio)`);
    // Reposição (lateral, escanteio, tiro de meta, tiro livre) nos primeiros 3 s: a bola do toque não pode ter saído.
    // (gol não conta aqui: é finalização legítima perto do gol, não saída de bola.)
    const reposicoes = m.sim.eventos().filter((ev) => ['lateral', 'escanteio', 'tiro_meta', 'tiro_livre'].includes(ev.tipo) && ev.t < 3);
    assert.ok(dentro, `${onde}: a bola saiu do campo`);
    assert.deepEqual(
      reposicoes.map((ev) => ev.tipo),
      [],
      `${onde}: reposicao nos primeiros 3 s`,
    );
  }
});

test('contrato 1.4: mesma entrada (esquemas, seed, duracao) gera a mesma sequencia de estados e eventos, bit a bit, com a condução em velocidade', () => {
  const entrada = () => ({
    casa: ESQUEMAS_PRONTOS.posse433(),
    visitante: ESQUEMAS_PRONTOS.pressaoAlta442(),
    seed: 5,
    duracao: 30,
  });
  const a = criarSimulacao(entrada());
  const b = criarSimulacao(entrada());
  while (!a.terminou()) {
    a.passo();
    b.passo();
  }
  assert.equal(JSON.stringify(a.historico()), JSON.stringify(b.historico()));
  assert.equal(JSON.stringify(a.eventos()), JSON.stringify(b.eventos()));
  // Esta partida tem toque curto de fato (senão a prova não serve).
  assert.ok(a.historico().some((s) => s.fase === 'jogo' && s.bola.dono === null && s.posse !== null), 'sem toque curto');
});

test('contrato 1.2: a bola do snapshot tem so os sete campos durante o toque curto (dono null, posse do time)', () => {
  const m = cena();
  let vistos = 0;
  for (let i = 0; i < 60 * 2; i++) {
    m.congelar();
    m.sim.passo();
    const e = m.sim.estado();
    if (e.bola.dono === null && e.posse !== null) {
      vistos++;
      assert.deepEqual(Object.keys(e.bola).sort(), ['dono', 'vx', 'vy', 'vz', 'x', 'y', 'z'], 'campos extras na bola');
    }
  }
  assert.ok(vistos > 0, 'nenhum toque no trecho');
});
