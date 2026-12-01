import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { distanciaParadaBola } from '../../src/nucleo/cinematica.js';
import { lancar } from '../../src/sim/bola.js';
import {
  ESPIRRO_MAX,
  ESPIRRO_MIN,
  FATOR_VELOCIDADE_DESTINATARIO,
  probabilidadeDominio,
  sortearEspirro,
  velocidadeParaParar,
} from '../../src/sim/ia/disputa.js';

/** Esquema da casa com o controle trocado no camisa 9 (destinatario). */
function esquemaCasa(controle) {
  const e = criarEsquema('4-3-3');
  e.jogadores.find((j) => j.id === 9).atributos.controle = controle;
  return e;
}

/**
 * Passe rasteiro de casa-8 para casa-9, que espera a `distancia` m, com todos os outros longe da bola.
 * Devolve a simulacao logo depois do toque.
 */
function passe({ seed, velocidade = 15, controle = 0.5, distancia = 12 }) {
  const nucleo = criarNucleoBolaSolta({ casa: esquemaCasa(controle), visitante: retranca541(), seed, duracao: 60 });
  const { interno, sim } = nucleo;
  const ids = sim.estado().jogadores.map((j) => j.id);
  ids.forEach((id, i) => {
    Object.assign(interno.corpo(id), { x: 5 + (i % 11) * 2, y: 3 + Math.floor(i / 11) * 4, vx: 0, vy: 0 });
  });
  Object.assign(interno.corpo('casa-8'), { x: 40, y: 34 });
  Object.assign(interno.corpo('casa-9'), { x: 40 + distancia, y: 34 });
  Object.assign(interno.bola, { x: 40, y: 34, z: 0.11, vx: 0, vy: 0, vz: 0 });
  lancar(interno.bola, velocidade, 0, 0);
  interno.registrarPasse({ de: 'casa-8', para: 'casa-9', xDest: 40 + distancia, yDest: 34 });
  return nucleo;
}

/** Avanca ate o passe ter resultado (ou 4 s); devolve o resultado e, se errou, a posicao do jogador e a bola no instante do erro. */
function resolver(nucleo) {
  const { sim, interno } = nucleo;
  let t = 0;
  const passeEv = () => sim.eventos().find((e) => e.tipo === 'passe');
  let erro = null;
  while (t < 4 && passeEv().resultado === null) {
    sim.passo();
    t += 1 / 60;
  }
  if (passeEv().resultado === 'errado') {
    const c = interno.corpo('casa-9');
    erro = { jogador: { x: c.x, y: c.y }, bola: { ...interno.bola } };
  }
  return { resultado: passeEv().resultado, erro, nucleo };
}

test('D24: passe rasteiro de 15 m/s para controle 0,5 e dominado em >= 85% de 200 sorteios', () => {
  let certos = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const { resultado } = resolver(passe({ seed }));
    if (resultado === 'certo') certos += 1;
  }
  assert.ok(certos >= 170, `dominados: ${certos} de 200`);
});

test('D24: o destinatario tenta a cada passo, sem esperar INTERVALO_TENTATIVA: domina logo que a bola chega', () => {
  const nucleo = passe({ seed: 3, velocidade: 8, controle: 1, distancia: 6 });
  const { resultado } = resolver(nucleo);
  assert.equal(resultado, 'certo');
  assert.equal(nucleo.sim.estado().bola.dono, 'casa-9');
  // A bola de 8 m/s leva ~0,8 s para os 6 m: o domínio sai logo na chegada, bem antes de 0,5 s a mais.
  assert.ok(nucleo.sim.estado().t < 1.3, `domínio em ${nucleo.sim.estado().t} s`);
});

test('D24: a velocidade da bola pesa menos para o destinatario', () => {
  const base = { controle: 0.5, velocidadeRelativa: 15 };
  const comum = probabilidadeDominio(base);
  const destinatario = probabilidadeDominio({ ...base, destinatario: true });
  assert.ok(destinatario > comum);
  assert.equal(destinatario, probabilidadeDominio({ controle: 0.5, velocidadeRelativa: 15 * FATOR_VELOCIDADE_DESTINATARIO }));
  // Bola parada: igual.
  assert.equal(probabilidadeDominio({ controle: 0.5, destinatario: true }), probabilidadeDominio({ controle: 0.5 }));
});

test('D24: erro deixa a bola a 1-3 m do jogador, devagar, sem dono, e vira disputa (controle 0, varios sorteios)', () => {
  let erros = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const nucleo = passe({ seed, controle: 0, velocidade: 18 });
    const { erro } = resolver(nucleo);
    if (!erro) continue;
    erros += 1;
    const { sim, interno } = nucleo;
    // No instante do erro: a bola espirrou rente ao chao e devagar, sem dono (disputa).
    assert.equal(erro.bola.z, 0.11);
    const v = Math.hypot(erro.bola.vx, erro.bola.vy);
    assert.ok(v < 3.5, `velocidade ${v}`);
    assert.equal(sim.estado().bola.dono, null);
    // Ela para a 1-3 m de onde o jogador estava (todos os outros estao longe, ninguem a toca).
    let n = 0;
    while (Math.hypot(interno.bola.vx, interno.bola.vy) > 0 && n < 600 && sim.estado().bola.dono === null) {
      sim.passo();
      n += 1;
    }
    if (sim.estado().bola.dono !== null) continue; // o proprio destinatario a pegou de volta antes de parar
    const d = Math.hypot(interno.bola.x - erro.jogador.x, interno.bola.y - erro.jogador.y);
    assert.ok(d >= ESPIRRO_MIN - 0.02 && d <= ESPIRRO_MAX + 0.02, `seed ${seed}: parou a ${d} m`);
  }
  assert.ok(erros >= 20, `so ${erros} erros em 200 sorteios`);
});

test('D24: o passe que o destinatario erra fecha como errado e a bola nao segue o caminho original', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const nucleo = passe({ seed, controle: 0, velocidade: 18 });
    const { erro } = resolver(nucleo);
    if (!erro) continue;
    const ev = nucleo.sim.eventos().find((e) => e.tipo === 'passe');
    assert.equal(ev.resultado, 'errado');
    assert.ok(Math.hypot(erro.bola.vx, erro.bola.vy) < 18 / 2);
    return;
  }
  assert.fail('nenhum erro em 60 sorteios');
});

test('D24: determinismo: mesma seed, mesmo desfecho (bola e eventos)', () => {
  const rodar = (seed) => {
    const n = passe({ seed, controle: 0.2, velocidade: 16 });
    n.sim.avancar(3);
    return JSON.stringify([n.sim.estado().bola, n.sim.eventos()]);
  };
  for (const seed of [1, 7, 42]) assert.equal(rodar(seed), rodar(seed));
  const todos = new Set([1, 2, 3, 4, 5, 6].map(rodar));
  assert.ok(todos.size > 1, 'seeds diferentes dao desfechos diferentes');
});

test('D24: sortearEspirro: 1-3 m do jogador, velocidade baixa, pelo gerador com seed', () => {
  const jogador = { x: 50, y: 30 };
  const bola = { x: 50.7, y: 30.3 };
  const a = criarAleatorio(5);
  const b = criarAleatorio(5);
  const sorteios = [];
  for (let i = 0; i < 300; i++) {
    const r = sortearEspirro(jogador, bola, a);
    const d = Math.hypot(r.destino.x - jogador.x, r.destino.y - jogador.y);
    assert.ok(d >= ESPIRRO_MIN && d <= ESPIRRO_MAX);
    const v = Math.hypot(r.vx, r.vy);
    assert.ok(v < 3.2, `v=${v}`);
    // A bola, saindo do chao com essa velocidade, para exatamente no destino.
    const alvo = Math.hypot(r.destino.x - bola.x, r.destino.y - bola.y);
    assert.ok(Math.abs(distanciaParadaBola(v) - alvo) < 1e-9);
    sorteios.push(r);
  }
  for (const r of sorteios) assert.deepEqual(sortearEspirro(jogador, bola, b), r);
  // Direcoes variadas.
  assert.ok(sorteios.some((r) => r.vx > 0) && sorteios.some((r) => r.vx < 0));
  assert.ok(sorteios.some((r) => r.vy > 0) && sorteios.some((r) => r.vy < 0));
});

test('D24: velocidadeParaParar e a inversa de distanciaParadaBola; distancia zero ou negativa, velocidade zero', () => {
  for (const d of [0.1, 1, 3, 10, 40]) assert.ok(Math.abs(distanciaParadaBola(velocidadeParaParar(d)) - d) < 1e-9);
  assert.equal(velocidadeParaParar(0), 0);
  assert.equal(velocidadeParaParar(-1), 0);
});

test('D24: a marca de tentativa nao vaza para o passe seguinte: sem tentativa nao ha espirro (dois passes seguidos)', () => {
  let comTentativaAntes = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const nucleo = passe({ seed, controle: 0.5, velocidade: 15 });
    const { interno, sim } = nucleo;
    const { resultado } = resolver(nucleo);
    if (resultado !== 'certo') continue;
    comTentativaAntes += 1;
    // Segundo passe: casa-9 (dono) para casa-10, que espera longe e atras da bola (sem impedimento).
    Object.assign(interno.corpo('casa-10'), { x: 20, y: 34, vx: 0, vy: 0 });
    const c9 = interno.corpo('casa-9');
    Object.assign(c9, { vx: 0, vy: 0 });
    Object.assign(interno.bola, { x: c9.x, y: c9.y, z: 0.11, vx: 0, vy: 0, vz: 0, dono: null });
    lancar(interno.bola, 15, Math.PI, 0);
    interno.registrarPasse({ de: 'casa-9', para: 'casa-10', xDest: 20, yDest: 34 });
    const antes = interno.espirros.length;
    // Bola a ~28 m do destinatario, longe do raio de controle dele: nada de espirro nos primeiros 0,5 s.
    for (let i = 0; i < 30; i++) sim.passo();
    assert.equal(interno.espirros.length, antes, `seed ${seed}: espirro sem tentativa no passe seguinte`);
  }
  assert.ok(comTentativaAntes >= 100, `so ${comTentativaAntes} passes certos para encadear`);
});

test('D24: toque de outro jogador encerra a marca de tentativa do passe anterior', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const nucleo = passe({ seed, controle: 0, velocidade: 8, distancia: 6 });
    const { interno, sim } = nucleo;
    // Roda ate o destinatario ter tentado (a bola chega ao raio dele) e entao outro jogador toca antes do desfecho.
    let n = 0;
    while (n < 400 && Math.hypot(interno.corpo('casa-9').x - interno.bola.x, interno.corpo('casa-9').y - interno.bola.y) > 0.7) {
      sim.passo();
      n += 1;
    }
    sim.passo();
    interno.registrarToque('casa-8');
    // Novo passe para outro destinatario longe: sem espirro nos primeiros passos.
    Object.assign(interno.corpo('casa-10'), { x: 20, y: 20, vx: 0, vy: 0 });
    Object.assign(interno.bola, { x: 50, y: 34, z: 0.11, vx: 0, vy: 0, vz: 0, dono: null });
    lancar(interno.bola, 15, Math.PI, 0);
    interno.registrarPasse({ de: 'casa-8', para: 'casa-10', xDest: 20, yDest: 20 });
    const antes = interno.espirros.length;
    for (let i = 0; i < 20; i++) sim.passo();
    assert.equal(interno.espirros.length, antes, `seed ${seed}`);
  }
});

test('D24: partidas (12 seeds, 300 s): todo espirro tem tentativa e acontece a no maximo 1,5 m do destinatario', () => {
  let total = 0;
  let passes = 0;
  let maior = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { sim, interno } = criarNucleoSimulacao({
      casa: criarEsquema('4-3-3'),
      visitante: criarEsquema('4-4-2'),
      seed,
      duracao: 300,
      cenario: 'partida',
    });
    sim.avancar(300);
    passes += sim.eventos().filter((e) => e.tipo === 'passe').length;
    for (const e of interno.espirros) {
      total += 1;
      maior = Math.max(maior, e.distancia);
      assert.ok(e.tentativas >= 1, `seed ${seed} t=${e.t}: espirro sem tentativa`);
      assert.ok(e.distancia <= 1.5, `seed ${seed} t=${e.t}: espirro com a bola a ${e.distancia} m de ${e.id}`);
    }
  }
  assert.ok(passes > 100, `so ${passes} passes`);
  // Sanidade: o mecanismo atua, mas nao e a maioria dos passes.
  assert.ok(total <= passes * 0.4, `${total} espirros em ${passes} passes (maior distancia ${maior})`);
});

test('D24 (testador): goleiro destinatario nao espirra (regra da B9 segue valendo) e passe nao pontuado nunca espirra', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const nucleo = criarNucleoBolaSolta({ casa: criarEsquema('4-3-3'), visitante: retranca541(), seed, duracao: 60 });
    const { interno, sim } = nucleo;
    const ids = sim.estado().jogadores.map((j) => j.id);
    ids.forEach((id, i) => {
      Object.assign(interno.corpo(id), { x: 60 + (i % 11) * 3, y: 3 + Math.floor(i / 11) * 4, vx: 0, vy: 0 });
    });
    const gol = sim.estado().jogadores.find((j) => j.time === 'casa' && j.funcao === 'goleiro').id;
    Object.assign(interno.corpo('casa-8'), { x: 20, y: 34 });
    Object.assign(interno.corpo(gol), { x: 4, y: 34 });
    Object.assign(interno.bola, { x: 20, y: 34, z: 0.11, vx: 0, vy: 0, vz: 0 });
    lancar(interno.bola, 12, Math.PI, 0);
    interno.registrarPasse({ de: 'casa-8', para: gol, xDest: 4, yDest: 34 });
    for (let i = 0; i < 60 * 4; i++) sim.passo();
    assert.equal(interno.espirros.length, 0, `seed ${seed}: goleiro destinatario espirrou`);
  }
});
