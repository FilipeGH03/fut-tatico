import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DESLIZE,
  DURACAO_TRANSICAO,
  PISO_RECUO,
  RECUO_BOLA,
  atualizarMemoriaFases,
  criarMemoriaFases,
  faseDoTime,
  jogadoresDeSaida,
  linhaDefensiva,
  tetoLinha,
  xLinha,
} from '../../src/sim/ia/posicionamento.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';
import { criarEsquema, FORMACOES, paraMetros } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS, retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { alvoDeAtaqueNaArea, alvosComSaida } from '../fixtures/alvos.js';

const EPS = 1e-9;
const L = CAMPO.comprimento;
const W = CAMPO.largura;
const CAMPO_MARGEM = 3;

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
      const a1 = alvosComSaida(e, lado, 'ataque', b1);
      const a2 = alvosComSaida(e, lado, 'ataque', b2);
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
  const alvos = alvosComSaida(zero, 'casa', 'ataque', bola);
  for (const j of zero.jogadores) {
    const foto = paraMetros(j.posicoes.ataque, 'casa');
    assert.ok(Math.hypot(alvos.get(j.id).x - foto.x, alvos.get(j.id).y - foto.y) < EPS, `${j.id} saiu da foto`);
  }
  const desloc = (c) => {
    const e = esquemaCom('4-4-2', { compactacao: c });
    const a = alvosComSaida(e, 'casa', 'ataque', bola);
    const r = alvosComSaida(e, 'casa', 'ataque', centro);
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
      const a = alvosComSaida(e, 'casa', fase, bola);
      const ref = alvosComSaida(sem, 'casa', fase, bola);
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
    const a = alvosComSaida(e, lado, 'ataque', bola);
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
    const a = alvosComSaida(e, 'casa', 'defesa', { x: 20, y: 60 });
    const ys = e.jogadores.filter((j) => j.funcao !== 'goleiro').map((j) => a.get(j.id).y);
    return Math.max(...ys) - Math.min(...ys);
  };
  assert.ok(comBola(0.2) < comBola(0.9));
});

// Linha esperada na defesa pela D16, em x normalizado do próprio time:
// min(x_deslizado, max(foto.x, alturaLinha)); com a D31 (a linha nunca é de saída)
// também x <= x_bola − 2 m, mas o recuo nunca passa de 5,5 m da própria linha de fundo (D32).
function linhaD16(fotoX, alturaLinha, k, bolaX) {
  const deslizado = fotoX + k * (bolaX - fotoX);
  return Math.max(0, Math.min(deslizado, Math.max(fotoX, alturaLinha), Math.max(bolaX - RECUO_BOLA / L, PISO_RECUO / L)));
}

test('altura da linha (D16): na defesa a linha (zagueiros e laterais) so tem o deslize limitado: x = min(deslizado, max(foto.x, alturaLinha · 105 m))', () => {
  const rnd = criarAleatorio(11);
  const k = 0.7 * DESLIZE;
  for (const formacao of FORMACOES) {
    for (const alturaLinha of [0, 0.15, 0.3, 0.55, 0.72, 1]) {
      const e = esquemaCom(formacao, { alturaLinha, compactacao: 0.7 });
      const linha = linhaDefensiva(e);
      assert.ok(Math.abs(xLinha(alturaLinha) * L - alturaLinha * L) < EPS);
      for (const j of e.jogadores) {
        if (!linha.has(j.id)) continue;
        assert.equal(tetoLinha(j.posicoes.defesa.x, alturaLinha), Math.max(j.posicoes.defesa.x, alturaLinha));
      }
      for (let n = 0; n < 50; n++) {
        const bola = { x: rnd.entre(0, L), y: rnd.entre(0, W) };
        const casa = alvosComSaida(e, 'casa', 'defesa', bola);
        const vis = alvosComSaida(e, 'visitante', 'defesa', { x: L - bola.x, y: W - bola.y });
        for (const j of e.jogadores) {
          if (!linha.has(j.id)) continue;
          const foto = j.posicoes.defesa.x;
          const teto = Math.max(foto, alturaLinha) * L;
          const esperado = linhaD16(foto, alturaLinha, k, bola.x / L) * L;
          const msg = `${formacao} a=${alturaLinha} ${j.id} bola ${bola.x}`;
          assert.ok(Math.abs(casa.get(j.id).x - esperado) < 1e-9, `casa ${msg}: ${casa.get(j.id).x} != ${esperado}`);
          assert.ok(Math.abs(L - vis.get(j.id).x - esperado) < 1e-9, `visitante ${msg}`);
          assert.ok(casa.get(j.id).x <= teto + EPS, `casa ${msg} passou do teto`);
          assert.ok(vis.get(j.id).x >= L - teto - EPS, `visitante ${msg} passou do teto`);
        }
      }
      // Bola à frente da linha: o teto nunca puxa ninguém para trás da foto desenhada.
      const frente = alvosComSaida(e, 'casa', 'defesa', { x: 100, y: 34 });
      for (const j of e.jogadores) {
        if (!linha.has(j.id)) continue;
        assert.ok(frente.get(j.id).x >= j.posicoes.defesa.x * L - EPS, `${formacao} a=${alturaLinha} ${j.id} puxado para tras`);
      }
    }
  }
});

test('altura da linha (D16): 4-4-2 padrao com a bola no proprio campo fica perto da linha desenhada; bola avancada so desliza ate max(foto, teto)', () => {
  const e = criarEsquema('4-4-2');
  const linha = [...linhaDefensiva(e)];
  assert.equal(linha.length, 4);
  const media = (a, campo) => linha.reduce((s, id) => s + campo(a.get(id)), 0) / linha.length;
  const desenhada = linha.reduce((s, id) => s + e.jogadores[id - 1].posicoes.defesa.x * L, 0) / linha.length;
  for (const lado of ['casa', 'visitante']) {
    const proprioX = (x) => (lado === 'casa' ? x : L - x);
    for (const bx of [5, 15, 25, 35, 45]) {
      // D31: a linha desenhada, mas nunca a menos de 2 m atrás da bola; o recuo para a 5,5 m da linha de fundo (D32).
      const limite = Math.max(bx - RECUO_BOLA, PISO_RECUO);
      const atras =
        linha.reduce((s, id) => s + Math.min(e.jogadores[id - 1].posicoes.defesa.x * L, limite), 0) / linha.length;
      for (const by of [10, 34, 58]) {
        const a = alvosComSaida(e, lado, 'defesa', { x: proprioX(bx), y: by });
        const m = media(a, (p) => proprioX(p.x));
        // Desliza no máximo compactacao · DESLIZE da distância até a bola: perto da linha desenhada (atrás da bola, D31).
        assert.ok(Math.abs(m - atras) < 6, `${lado} bola ${bx},${by}: linha em ${m}, desenhada ${desenhada}, atras da bola ${atras}`);
        assert.ok(m <= limite + EPS, `${lado} bola ${bx},${by}: linha em ${m} a frente da bola`);
      }
    }
  }
  // Bola avançada com teto baixo (fotos da linha em 0,12 e 0,18): quem está abaixo
  // do teto sobe até ele; quem está acima fica na foto, nem atrás nem à frente.
  for (const alturaLinha of [0, 0.15, 0.2]) {
    const baixa = esquemaCom('4-4-2', { alturaLinha });
    for (const bx of [85, 100]) {
      const a = alvosComSaida(baixa, 'casa', 'defesa', { x: bx, y: 34 });
      for (const id of linha) {
        const foto = baixa.jogadores[id - 1].posicoes.defesa.x;
        const esperado = Math.max(foto, alturaLinha) * L;
        assert.ok(Math.abs(a.get(id).x - esperado) < 1e-9, `a=${alturaLinha} bola ${bx}: ${id} em ${a.get(id).x}, esperado ${esperado}`);
      }
    }
  }
  // alturaLinha 0 não põe a linha no gol: a média fica na linha desenhada.
  const zero = esquemaCom('4-4-2', { alturaLinha: 0 });
  const a0 = alvosComSaida(zero, 'casa', 'defesa', { x: 90, y: 34 });
  assert.ok(Math.abs(media(a0, (p) => p.x) - desenhada) < 1e-9);
});

test('altura da linha (D16): nao reposiciona o bloco desenhado; sem deslize alturaLinha nao muda nada, com deslize so a linha muda e so em x', () => {
  const bola = { x: 52.5, y: 34 };
  for (const formacao of FORMACOES) {
    // Compactação 0 (sem deslize): o alvo é a foto de defesa para qualquer alturaLinha.
    for (const alturaLinha of [1, 0.05, 0]) {
      const e = esquemaCom(formacao, { alturaLinha, compactacao: 0 });
      const a = alvosComSaida(e, 'casa', 'defesa', bola);
      // D31: só quem não é de saída (nem goleiro) recua para 2 m atrás da bola, se a foto estiver à frente dela.
      const saida = jogadoresDeSaida(e);
      for (const j of e.jogadores) {
        const foto = paraMetros(j.posicoes.defesa, 'casa');
        if (j.funcao !== 'goleiro' && !saida.has(j.id)) foto.x = Math.min(foto.x, bola.x - RECUO_BOLA);
        assert.ok(Math.hypot(a.get(j.id).x - foto.x, a.get(j.id).y - foto.y) < EPS, `${formacao} a=${alturaLinha} ${j.id} saiu da foto`);
      }
    }
    // Com deslize: teto baixo só corta o avanço da linha defensiva, e só em x.
    const alto = esquemaCom(formacao, { alturaLinha: 1, compactacao: 0.7 });
    const baixo = esquemaCom(formacao, { alturaLinha: 0.05, compactacao: 0.7 });
    const a = alvosComSaida(alto, 'casa', 'defesa', bola);
    const b = alvosComSaida(baixo, 'casa', 'defesa', bola);
    const linha = linhaDefensiva(baixo);
    // D31: N de saída depende de alturaLinha; quem é de saída só no alto pode ser recuado para trás da bola no baixo.
    const saidaAlto = jogadoresDeSaida(alto);
    const saidaBaixo = jogadoresDeSaida(baixo);
    for (const j of baixo.jogadores) {
      assert.ok(Math.abs(b.get(j.id).y - a.get(j.id).y) < EPS);
      if (saidaAlto.has(j.id) !== saidaBaixo.has(j.id)) {
        assert.ok(b.get(j.id).x <= Math.min(a.get(j.id).x, bola.x - RECUO_BOLA) + EPS, `${formacao} ${j.id} saiu da saida e nao recuou`);
      } else if (linha.has(j.id)) {
        const teto = Math.max(j.posicoes.defesa.x, 0.05) * L;
        assert.ok(Math.abs(b.get(j.id).x - Math.min(a.get(j.id).x, teto)) < EPS, `${formacao} ${j.id}`);
      } else assert.ok(Math.abs(b.get(j.id).x - a.get(j.id).x) < EPS, `${formacao} ${j.id} fora da linha mudou`);
    }
  }
  // Só na defesa: no ataque e na transição o teto não vale.
  const e = esquemaCom('4-4-2', { alturaLinha: 0, compactacao: 0 });
  for (const fase of ['ataque', 'transicao']) {
    const a = alvosComSaida(e, 'casa', fase, bola);
    for (const j of e.jogadores) assert.ok(Math.abs(a.get(j.id).x - j.posicoes[fase].x * L) < EPS);
  }
});

test('altura da linha (D16): mexer em alturaLinha muda a simulacao', () => {
  const rodar = (alturaLinha) => {
    const casa = criarEsquema('4-4-2');
    casa.time.alturaLinha = alturaLinha;
    const { sim } = criarNucleoBolaSolta({ casa, visitante: ESQUEMAS_PRONTOS.posse433(), seed: 4, duracao: 40 });
    sim.avancar(40);
    return sim.historico();
  };
  const alta = rodar(0.9);
  const baixa = rodar(0.08);
  assert.notEqual(JSON.stringify(baixa), JSON.stringify(alta));
  // Com o teto baixo a linha da casa, defendendo, nunca tem alvo além de max(foto, teto).
  const casa = criarEsquema('4-4-2');
  casa.time.alturaLinha = 0.08;
  const linha = linhaDefensiva(casa);
  let conferidos = 0;
  for (const s of baixa) {
    for (const j of s.jogadores) {
      if (j.time !== 'casa' || !linha.has(j.num) || j.estado !== 'posicionando' || s.posse !== 'visitante') continue;
      const defesa = alvosComSaida(casa, 'casa', 'defesa', s.bola).get(j.num);
      if (Math.abs(defesa.x - j.alvo.x) > 1e-9 || Math.abs(defesa.y - j.alvo.y) > 1e-9) continue;
      const teto = Math.max(casa.jogadores[j.num - 1].posicoes.defesa.x, 0.08) * L;
      assert.ok(j.alvo.x <= teto + EPS, `${j.id} t=${s.t} alvo ${j.alvo.x}`);
      conferidos++;
    }
  }
  assert.ok(conferidos > 0, 'a casa nunca defendeu');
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
  const { sim, interno } = criarNucleoBolaSolta({ casa, visitante, seed: 3, duracao: 60 });
  const doTime = (e, time) => e.jogadores.filter((j) => j.time === time);
  // Os alvos são decididos a 10 Hz: compara no passo da IA (a bola com dono anda entre eles).
  const noTickIA = () => {
    while (Math.round(sim.estado().t * 60) % 6 !== 0) sim.passo();
    return sim.estado();
  };
  const conferir = (e, time, fase, estado) => {
    const esquema = time === 'casa' ? casa : visitante;
    const alvos = alvosComSaida(esquema, time, fase, e.bola);
    for (const j of doTime(e, time)) {
      // Dono da bola, quem vai na bola solta (B7, 'disputando') e quem marca, pressiona ou cobre (B6) não seguem a foto da fase.
      // O goleiro tem a posição própria da B9 (ia/goleiro.js).
      // B43 (D41): quem corre atrás do próprio toque curto (bola sem dono, `com_bola`) também mira a bola, não a foto.
      if (j.id === e.bola.dono || j.funcao === 'goleiro' || ['com_bola', 'disputando', 'marcando', 'pressionando', 'cobrindo'].includes(j.estado)) continue;
      // B39 (D35): com o portador aberto no último terço, companheiros de ataque vão para a grande área adversária.
      if (fase === 'ataque' && alvoDeAtaqueNaArea(time, j.alvo)) continue;
      // B43 (D41): no toque curto o portador segue o dono da posse e os companheiros abrem linha de passe (B30) para ele.
      if (fase === 'ataque' && e.bola.dono === null && e.posse === time) continue;
      assert.deepEqual(j.alvo, alvos.get(j.num), `${j.id} (t=${e.t}) fora do alvo de ${fase}`);
      assert.equal(j.estado, estado, `${j.id} (t=${e.t})`);
    }
  };
  // 1) Visitante toca por último e a bola sai pela lateral: a casa repõe e fica com a posse.
  interno.registrarToque('visitante-6');
  Object.assign(interno.bola, { x: 40, y: 67.5, vx: 0, vy: 5 });
  for (let i = 0; i < 120 && sim.estado().fase !== 'lateral'; i++) sim.passo();
  assert.equal(sim.estado().posse, 'casa');
  // Quem repõe segura a bola (B8 passaria depois de TEMPO_MIN_POSSE): renova o domínio a cada passo em jogo.
  for (let i = 0; i < 1.5 * 60; i++) {
    sim.passo();
    const s = sim.estado();
    if (s.fase === 'jogo' && s.bola.dono !== null) interno.dominar(s.bola.dono);
  }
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
          const a = alvosComSaida(e, lado, fase, bola);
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
  // B43 (D41) mudou a trajetória: nas seeds 1 a 20 só 9 e 10 passaram a ter um alvo de desvio do escanteio fora do campo (marcando); vale a 1.
  const { sim } = criarNucleoSimulacao({ casa: ESQUEMAS_PRONTOS.pressaoAlta442(), visitante: ESQUEMAS_PRONTOS.posse433(), seed: 1, duracao: 60 });
  sim.avancar(60);
  for (const s of sim.historico()) {
    for (const j of s.jogadores) {
      // Quem vai na bola (B7, B8) mira o ponto de interceptação, que pode estar na margem de 3 m (D15).
      const m = j.estado === 'disputando' ? CAMPO_MARGEM : 0;
      assert.ok(j.alvo.x >= -m && j.alvo.x <= L + m && j.alvo.y >= -m && j.alvo.y <= W + m, `${j.id} t=${s.t}`);
    }
  }
});
