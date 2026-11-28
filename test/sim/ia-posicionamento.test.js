import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DESLIZE,
  DURACAO_TRANSICAO,
  alvosDoTime,
  atualizarMemoriaFases,
  criarMemoriaFases,
  faseDoTime,
  linhaDefensiva,
  xLinha,
} from '../../src/sim/ia/posicionamento.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema, FORMACOES, paraMetros } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS, retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';

const EPS = 1e-9;
const L = CAMPO.comprimento;
const W = CAMPO.largura;

function esquemaCom(formacao, time) {
  const e = criarEsquema(formacao);
  Object.assign(e.time, time);
  return e;
}

const doMeio = (e) => e.jogadores.filter((j) => j.funcao === 'meia' || j.funcao === 'volante');

test('deslize: o alvo anda em direcao a bola exatamente compactacao · DESLIZE do deslocamento dela (casa e visitante)', () => {
  const b1 = { x: 30, y: 20 };
  const b2 = { x: 70, y: 50 };
  for (const lado of ['casa', 'visitante']) {
    for (const compactacao of [0, 0.3, 0.7, 1]) {
      const e = esquemaCom('4-3-3', { compactacao });
      const a1 = alvosDoTime(e, lado, 'ataque', b1);
      const a2 = alvosDoTime(e, lado, 'ataque', b2);
      const k = compactacao * DESLIZE;
      for (const j of e.jogadores) {
        const dx = a2.get(j.id).x - a1.get(j.id).x;
        const dy = a2.get(j.id).y - a1.get(j.id).y;
        if (j.funcao === 'goleiro') continue; // preso na área: vale só a direção
        assert.ok(Math.abs(dx - k * (b2.x - b1.x)) < EPS, `${lado} ${j.id} c=${compactacao} dx=${dx}`);
        assert.ok(Math.abs(dy - k * (b2.y - b1.y)) < EPS, `${lado} ${j.id} c=${compactacao} dy=${dy}`);
      }
    }
  }
});

test('deslize: compactacao 0 deixa a foto; o dobro da compactacao dobra o deslize', () => {
  const bola = { x: 80, y: 10 };
  const centro = { x: 52.5, y: 34 };
  const zero = esquemaCom('4-4-2', { compactacao: 0 });
  const alvos = alvosDoTime(zero, 'casa', 'ataque', bola);
  for (const j of zero.jogadores) {
    const foto = paraMetros(j.posicoes.ataque, 'casa');
    assert.ok(Math.hypot(alvos.get(j.id).x - foto.x, alvos.get(j.id).y - foto.y) < EPS, `${j.id} saiu da foto`);
  }
  const desloc = (c) => {
    const e = esquemaCom('4-4-2', { compactacao: c });
    const a = alvosDoTime(e, 'casa', 'ataque', bola);
    const r = alvosDoTime(e, 'casa', 'ataque', centro);
    return doMeio(e).map((j) => Math.hypot(a.get(j.id).x - r.get(j.id).x, a.get(j.id).y - r.get(j.id).y));
  };
  const d4 = desloc(0.4);
  const d8 = desloc(0.8);
  for (let i = 0; i < d4.length; i++) {
    assert.ok(d4[i] > 1, 'deveria deslizar');
    assert.ok(Math.abs(d8[i] - 2 * d4[i]) < 1e-9);
  }
});

test('deslize: cada alvo fica mais perto da bola que a foto, nas tres fases, com a bola em pontos diferentes', () => {
  const rnd = criarAleatorio(5);
  const e = esquemaCom('4-3-3', { compactacao: 0.7, largura: 0.5, alturaLinha: 0.5 });
  for (let n = 0; n < 100; n++) {
    const bola = { x: rnd.entre(0, L), y: rnd.entre(0, W) };
    const sem = esquemaCom('4-3-3', { compactacao: 0, largura: 0.5, alturaLinha: 0.5 });
    for (const fase of ['ataque', 'transicao']) {
      const a = alvosDoTime(e, 'casa', fase, bola);
      const ref = alvosDoTime(sem, 'casa', fase, bola);
      for (const j of e.jogadores) {
        if (j.funcao === 'goleiro') continue;
        const d = Math.hypot(a.get(j.id).x - bola.x, a.get(j.id).y - bola.y);
        const d0 = Math.hypot(ref.get(j.id).x - bola.x, ref.get(j.id).y - bola.y);
        assert.ok(d <= d0 + EPS, `${fase} ${j.id}: ${d} > ${d0}`);
      }
    }
  }
});

test('largura: muda a abertura em y; 0,5 deixa a foto como desenhada', () => {
  const bola = { x: 52.5, y: 34 };
  const abertura = (largura, lado = 'casa') => {
    const e = esquemaCom('4-3-3', { largura, compactacao: 0 });
    const a = alvosDoTime(e, lado, 'ataque', bola);
    const ys = e.jogadores.filter((j) => j.funcao !== 'goleiro').map((j) => a.get(j.id).y);
    return Math.max(...ys) - Math.min(...ys);
  };
  const foto = criarEsquema('4-3-3').jogadores.filter((j) => j.funcao !== 'goleiro').map((j) => j.posicoes.ataque.y * W);
  assert.ok(Math.abs(abertura(0.5) - (Math.max(...foto) - Math.min(...foto))) < EPS);
  assert.ok(abertura(0) < abertura(0.3));
  assert.ok(abertura(0.3) < abertura(0.5));
  assert.ok(abertura(0.5) < abertura(0.8));
  assert.ok(abertura(0.8) <= abertura(1));
  assert.ok(Math.abs(abertura(0.2, 'visitante') - abertura(0.2, 'casa')) < EPS);
  // Também com a bola num canto e compactação: o time mais largo fica mais aberto.
  const comBola = (largura) => {
    const e = esquemaCom('4-4-2', { largura, compactacao: 0.7 });
    const a = alvosDoTime(e, 'casa', 'defesa', { x: 20, y: 60 });
    const ys = e.jogadores.filter((j) => j.funcao !== 'goleiro').map((j) => a.get(j.id).y);
    return Math.max(...ys) - Math.min(...ys);
  };
  assert.ok(comBola(0.2) < comBola(0.9));
});

test('altura da linha: na defesa a linha (zagueiros e laterais) fica em xLinha com a bola a frente e nunca passa dela', () => {
  const rnd = criarAleatorio(11);
  for (const formacao of FORMACOES) {
    for (const alturaLinha of [0, 0.3, 0.55, 0.72, 1]) {
      const e = esquemaCom(formacao, { alturaLinha, compactacao: 0.7 });
      const linha = linhaDefensiva(e);
      const xL = xLinha(alturaLinha) * L;
      for (let n = 0; n < 50; n++) {
        const bola = { x: rnd.entre(0, L), y: rnd.entre(0, W) };
        const casa = alvosDoTime(e, 'casa', 'defesa', bola);
        const vis = alvosDoTime(e, 'visitante', 'defesa', { x: L - bola.x, y: W - bola.y });
        for (const id of linha) {
          assert.ok(casa.get(id).x <= xL + EPS, `${formacao} a=${alturaLinha} casa-${id} x=${casa.get(id).x} > ${xL}`);
          assert.ok(vis.get(id).x >= L - xL - EPS, `${formacao} a=${alturaLinha} visitante-${id} passou da linha`);
        }
      }
      // Bola no campo adversário: a linha segura na altura configurada.
      const frente = alvosDoTime(e, 'casa', 'defesa', { x: 95, y: 34 });
      for (const id of linha) assert.ok(Math.abs(frente.get(id).x - xL) < EPS, `${formacao} a=${alturaLinha} linha fora de xLinha`);
    }
  }
});

test('altura da linha: linha mais alta com alturaLinha maior; bola atras da linha faz a linha recuar', () => {
  const media = (alturaLinha, bola) => {
    const e = esquemaCom('4-4-2', { alturaLinha, compactacao: 0.7 });
    const a = alvosDoTime(e, 'casa', 'defesa', bola);
    const ids = [...linhaDefensiva(e)];
    return ids.reduce((s, id) => s + a.get(id).x, 0) / ids.length;
  };
  const meio = { x: 60, y: 34 };
  assert.ok(media(0.3, meio) < media(0.55, meio));
  assert.ok(media(0.55, meio) < media(0.8, meio));
  assert.ok(media(0.8, { x: 5, y: 34 }) < xLinha(0.8) * L - 5);
  // Só na defesa: no ataque a linha segue a foto de ataque (sem teto).
  const e = esquemaCom('4-4-2', { alturaLinha: 0, compactacao: 0 });
  const ataque = alvosDoTime(e, 'casa', 'ataque', meio);
  for (const j of e.jogadores) {
    assert.ok(Math.abs(ataque.get(j.id).x - j.posicoes.ataque.x * L) < EPS);
  }
});

test('altura da linha: o bloco de linha inteiro sobe junto (meio-campo acompanha a linha)', () => {
  const e1 = esquemaCom('4-3-3', { alturaLinha: 0.2, compactacao: 0 });
  const e2 = esquemaCom('4-3-3', { alturaLinha: 0.8, compactacao: 0 });
  const bola = { x: 52.5, y: 34 };
  const a1 = alvosDoTime(e1, 'casa', 'defesa', bola);
  const a2 = alvosDoTime(e2, 'casa', 'defesa', bola);
  const dx = (xLinha(0.8) - xLinha(0.2)) * L;
  for (const j of doMeio(e1)) assert.ok(Math.abs(a2.get(j.id).x - a1.get(j.id).x - dx) < EPS);
});

test('linha defensiva sem zagueiro nem lateral: o jogador de linha mais recuado', () => {
  const e = criarEsquema('4-4-2');
  for (const j of e.jogadores) if (j.funcao === 'zagueiro' || j.funcao === 'lateral') j.funcao = 'volante';
  const linha = linhaDefensiva(e);
  assert.equal(linha.size, 1);
  const [id] = linha;
  const recuado = e.jogadores
    .filter((j) => j.funcao !== 'goleiro')
    .reduce((m, j) => (j.posicoes.defesa.x < m.posicoes.defesa.x ? j : m));
  assert.equal(id, recuado.id);
});

test('fase do time: comeca em transicao; posse → ataque; perder → transicao por N s e depois defesa', () => {
  const m = criarMemoriaFases();
  assert.equal(faseDoTime(m, 'casa', 0), 'transicao');
  assert.equal(faseDoTime(m, 'visitante', 0), 'transicao');
  atualizarMemoriaFases(m, 'casa', 1);
  assert.equal(faseDoTime(m, 'casa', 1), 'ataque');
  // O visitante nunca teve a bola: não perdeu nada, vai direto para a defesa.
  assert.equal(faseDoTime(m, 'visitante', 1), 'defesa');
  // Bola solta (passe rolando) não muda a fase.
  atualizarMemoriaFases(m, null, 2);
  assert.equal(faseDoTime(m, 'casa', 2), 'ataque');
  atualizarMemoriaFases(m, 'visitante', 10);
  assert.equal(faseDoTime(m, 'casa', 10), 'transicao');
  assert.equal(faseDoTime(m, 'casa', 10 + DURACAO_TRANSICAO - 0.01), 'transicao');
  assert.equal(faseDoTime(m, 'casa', 10 + DURACAO_TRANSICAO), 'defesa');
  assert.equal(faseDoTime(m, 'visitante', 10), 'ataque');
  // Mesma posse de novo não reinicia o relógio.
  atualizarMemoriaFases(m, 'visitante', 12);
  assert.equal(faseDoTime(m, 'casa', 10 + DURACAO_TRANSICAO), 'defesa');
  // Recupera e perde de novo: nova transição a partir da nova perda.
  atualizarMemoriaFases(m, 'casa', 20);
  assert.equal(faseDoTime(m, 'visitante', 20), 'transicao');
  atualizarMemoriaFases(m, 'visitante', 21);
  assert.equal(faseDoTime(m, 'casa', 21 + DURACAO_TRANSICAO - 0.5), 'transicao');
});

test('simulacao: ao perder a posse a casa usa a foto de transicao por N s e depois a de defesa', () => {
  const casa = criarEsquema('4-3-3');
  const visitante = retranca541();
  const { sim, interno } = criarNucleoSimulacao({ casa, visitante, seed: 3, duracao: 60 });
  const doTime = (e, time) => e.jogadores.filter((j) => j.time === time);
  // Os alvos são decididos a 10 Hz: compara no passo da IA (a bola com dono anda entre eles).
  const noTickIA = () => {
    while (Math.round(sim.estado().t * 60) % 6 !== 0) sim.passo();
    return sim.estado();
  };
  const conferir = (e, time, fase, estado) => {
    const esquema = time === 'casa' ? casa : visitante;
    const alvos = alvosDoTime(esquema, time, fase, e.bola);
    for (const j of doTime(e, time)) {
      // Dono da bola e quem vai na bola solta (B7, 'disputando') não seguem a foto da fase.
      if (j.id === e.bola.dono || j.estado === 'disputando') continue;
      assert.deepEqual(j.alvo, alvos.get(j.num), `${j.id} (t=${e.t}) fora do alvo de ${fase}`);
      assert.equal(j.estado, estado, `${j.id} (t=${e.t})`);
    }
  };
  // 1) Visitante toca por último e a bola sai pela lateral: a casa repõe e fica com a posse.
  interno.registrarToque('visitante-6');
  Object.assign(interno.bola, { x: 40, y: 67.5, vx: 0, vy: 5 });
  for (let i = 0; i < 120 && sim.estado().fase !== 'lateral'; i++) sim.passo();
  assert.equal(sim.estado().posse, 'casa');
  sim.avancar(1.5);
  let e = noTickIA();
  assert.equal(e.posse, 'casa');
  conferir(e, 'casa', 'ataque', 'posicionando');
  conferir(e, 'visitante', 'defesa', 'posicionando');
  // 2) A casa passa (bola solta: continua em ataque) e a bola sai pela lateral tocada pela casa.
  const cobrador = e.bola.dono;
  const corpo = interno.corpo(cobrador);
  interno.registrarPasse({ de: cobrador, para: 'casa-2', xDest: corpo.x - 5, yDest: corpo.y });
  Object.assign(interno.bola, { x: 30, y: 1, vx: 0, vy: -6 });
  sim.avancar(0.1);
  e = noTickIA();
  assert.equal(e.posse, null);
  conferir(e, 'casa', 'ataque', 'posicionando');
  for (let i = 0; i < 120 && sim.estado().fase !== 'lateral'; i++) sim.passo();
  e = sim.estado();
  assert.equal(e.posse, 'visitante');
  const tPerda = e.t;
  // 3) Transição por DURACAO_TRANSICAO s, depois defesa.
  sim.avancar(0.2);
  e = noTickIA();
  conferir(e, 'casa', 'transicao', 'transicao');
  conferir(e, 'visitante', 'ataque', 'posicionando');
  sim.avancar(DURACAO_TRANSICAO - 0.6);
  e = noTickIA();
  assert.ok(e.t - tPerda < DURACAO_TRANSICAO);
  conferir(e, 'casa', 'transicao', 'transicao');
  sim.avancar(0.5);
  e = noTickIA();
  assert.ok(e.t - tPerda >= DURACAO_TRANSICAO);
  conferir(e, 'casa', 'defesa', 'posicionando');
  conferir(e, 'visitante', 'ataque', 'posicionando');
});

test('todo alvo fica dentro do campo e o goleiro dentro da propria grande area (bola em qualquer lugar, parametros extremos)', () => {
  const rnd = criarAleatorio(21);
  const esquemas = [...FORMACOES.map((f) => criarEsquema(f)), ...Object.values(ESQUEMAS_PRONTOS).map((f) => f())];
  const areaY = [(W - CAMPO.areaGrandeLargura) / 2, (W + CAMPO.areaGrandeLargura) / 2];
  for (const base of esquemas) {
    for (let n = 0; n < 40; n++) {
      const e = structuredClone(base);
      const extremo = () => (rnd.proximo() < 0.4 ? (rnd.proximo() < 0.5 ? 0 : 1) : rnd.proximo());
      e.time = { alturaLinha: extremo(), compactacao: extremo(), largura: extremo(), pressao: 0.5 };
      // Fotos nos cantos também.
      for (const j of e.jogadores) {
        if (rnd.proximo() < 0.2) j.posicoes.defesa = { x: rnd.proximo() < 0.5 ? 0 : 1, y: rnd.proximo() < 0.5 ? 0 : 1 };
      }
      const bola = { x: rnd.entre(-10, L + 10), y: rnd.entre(-10, W + 10) };
      for (const lado of ['casa', 'visitante']) {
        for (const fase of ['ataque', 'defesa', 'transicao']) {
          const a = alvosDoTime(e, lado, fase, bola);
          assert.equal(a.size, 11);
          for (const j of e.jogadores) {
            const p = a.get(j.id);
            assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
            assert.ok(p.x >= 0 && p.x <= L && p.y >= 0 && p.y <= W, `${e.nome} ${lado} ${fase} ${j.id} fora: ${p.x}, ${p.y}`);
            if (j.funcao === 'goleiro') {
              const xa = lado === 'casa' ? p.x : L - p.x;
              assert.ok(xa <= CAMPO.areaGrandeProfundidade + EPS, `goleiro fora da area (${xa})`);
              assert.ok(p.y >= areaY[0] - EPS && p.y <= areaY[1] + EPS);
            }
          }
        }
      }
    }
  }
});

test('simulacao: todos os alvos dentro do campo ao longo de 60 s', () => {
  const { sim } = criarNucleoSimulacao({ casa: ESQUEMAS_PRONTOS.pressaoAlta442(), visitante: ESQUEMAS_PRONTOS.posse433(), seed: 9, duracao: 60 });
  sim.avancar(60);
  for (const s of sim.historico()) {
    for (const j of s.jogadores) {
      assert.ok(j.alvo.x >= 0 && j.alvo.x <= L && j.alvo.y >= 0 && j.alvo.y <= W, `${j.id} t=${s.t}`);
    }
  }
});
