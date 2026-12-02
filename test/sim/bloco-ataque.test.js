import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOLA_MIN_BLOCO,
  DESLIZE,
  FUNDO_BLOCO,
  TOPO_BLOCO,
  alvosDoTime,
  ancoraAtaque,
  fatorLargura,
  fotoAtaqueNaBola,
  linhaDefensiva,
  tetoLinha,
} from '../../src/sim/ia/posicionamento.js';
import { criarEsquema, FORMACOES } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS, posse433 } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { limitar } from '../../src/nucleo/util.js';

// B26 (D26): na fase de ataque a foto é relativa à bola; transição e defesa não mudam.

const EPS = 1e-9;
const L = CAMPO.comprimento;
const W = CAMPO.largura;

const todos = () => [...FORMACOES.map((f) => criarEsquema(f)), ...Object.values(ESQUEMAS_PRONTOS).map((f) => f())];

/** x (m) no referencial do próprio time (atacando para a direita). */
const proprioX = (lado, x) => (lado === 'casa' ? x : L - x);
/** Bola a `x` m do próprio gol do `lado`, no meio da largura. */
const bolaDo = (lado, x, y = W / 2) => (lado === 'casa' ? { x, y } : { x: L - x, y: W - y });

/** Quantos jogadores do time ficam com o alvo à frente da bola (no sentido do ataque). */
function aFrente(esquema, lado, bola) {
  const alvos = alvosDoTime(esquema, lado, 'ataque', bola);
  const bx = proprioX(lado, bola.x);
  return esquema.jogadores.filter((j) => proprioX(lado, alvos.get(j.id).x) > bx + EPS).length;
}

/** Quantos o desenho põe à frente da âncora (foto de ataque). */
function desenhadosAFrente(esquema) {
  const a = ancoraAtaque(esquema);
  return esquema.jogadores.filter((j) => j.funcao !== 'goleiro' && j.posicoes.ataque.x > a.posicoes.ataque.x).length;
}

/** Alvo esperado pela D14/D16 e pela B5 (sem a D26), em metros, para a fase sem ajuste. */
function alvoSemD26(esquema, lado, fase, bola) {
  const { compactacao, largura, alturaLinha } = esquema.time;
  const k = compactacao * DESLIZE;
  const fL = fatorLargura(largura);
  const bm = { x: limitar(bola.x, 0, L), y: limitar(bola.y, 0, W) };
  const b = lado === 'casa' ? { x: bm.x / L, y: bm.y / W } : { x: 1 - bm.x / L, y: 1 - bm.y / W };
  const linha = linhaDefensiva(esquema);
  /** @type {Map<number, {x: number, y: number}>} */
  const alvos = new Map();
  for (const j of esquema.jogadores) {
    const foto = j.posicoes[fase];
    let x = foto.x;
    let y = j.funcao === 'goleiro' ? foto.y : 0.5 + (foto.y - 0.5) * fL;
    x += k * (b.x - x);
    y += k * (b.y - y);
    if (fase === 'defesa' && linha.has(j.id)) x = Math.min(x, tetoLinha(foto.x, alturaLinha));
    x = limitar(x, 0, 1);
    y = limitar(y, 0, 1);
    alvos.set(j.id, lado === 'casa' ? { x: x * L, y: y * W } : { x: (1 - x) * L, y: (1 - y) * W });
  }
  return alvos;
}

test('prova D26: 4-3-3 posse, fase ataque, bola parada a 30 m do proprio gol → no maximo 4 a frente da bola (casa e visitante)', () => {
  const e = posse433();
  assert.ok(desenhadosAFrente(e) <= 4, `desenho poe ${desenhadosAFrente(e)} a frente da ancora`);
  for (const lado of ['casa', 'visitante']) {
    for (const y of [10, 34, 58]) {
      const n = aFrente(e, lado, bolaDo(lado, 30, y));
      assert.ok(n <= 4, `${lado} y=${y}: ${n} a frente da bola`);
    }
  }
});

test('prova D26: com a bola no proprio campo so fica a frente dela quem o desenho poe a frente da ancora (todas as formacoes e prontos)', () => {
  for (const e of todos()) {
    const limite = desenhadosAFrente(e);
    for (const lado of ['casa', 'visitante']) {
      for (const bx of [BOLA_MIN_BLOCO * L + 0.5, 30, 35, 40, 45, 50, 52.5]) {
        for (const by of [5, 34, 63]) {
          const n = aFrente(e, lado, bolaDo(lado, bx, by));
          assert.ok(n <= limite, `${e.nome} ${lado} bola ${bx},${by}: ${n} a frente (desenho: ${limite})`);
        }
      }
    }
  }
});

test('prova D26: bola a 85 m (ultimo terco) → o bloco sobe; o time avanca e recua com a bola', () => {
  for (const e of todos()) {
    for (const lado of ['casa', 'visitante']) {
      const media = (bx, filtro = () => true) => {
        const a = alvosDoTime(e, lado, 'ataque', bolaDo(lado, bx));
        const js = e.jogadores.filter((j) => j.funcao !== 'goleiro' && filtro(j));
        return js.reduce((s, j) => s + proprioX(lado, a.get(j.id).x), 0) / js.length;
      };
      const linha = linhaDefensiva(e);
      const daLinha = (j) => linha.has(j.id);
      const m30 = media(30);
      const m52 = media(52.5);
      const m85 = media(85);
      assert.ok(m30 < m52 && m52 < m85, `${e.nome} ${lado}: ${m30} ${m52} ${m85}`);
      // Sobe bem mais do que o deslize sozinho levaria (a foto anda com a bola).
      const transicao = (bx) => {
        const a = alvosDoTime(e, lado, 'transicao', bolaDo(lado, bx));
        const js = e.jogadores.filter((j) => j.funcao !== 'goleiro');
        return js.reduce((s, j) => s + proprioX(lado, a.get(j.id).x), 0) / js.length;
      };
      assert.ok(m85 - m52 > transicao(85) - transicao(52.5) + 5, `${e.nome} ${lado}: bloco subiu so ${m85 - m52} m`);
      // A linha defensiva também sobe com a bola no último terço.
      assert.ok(media(85, daLinha) > media(52.5, daLinha) + 10, `${e.nome} ${lado}: linha nao subiu`);
      // E à frente da bola continua só quem o desenho põe à frente da âncora.
      assert.ok(aFrente(e, lado, bolaDo(lado, 85)) <= desenhadosAFrente(e), `${e.nome} ${lado}`);
    }
  }
});

test('D26: sem compressao a foto so desloca; a ancora fica na altura da bola e as distancias em x se mantem', () => {
  const e = posse433();
  const a = ancoraAtaque(e);
  assert.equal(a.funcao, 'meia');
  // Bola a 63 m: nem a parte de trás nem a da frente encostam nos limites.
  const bx = 0.6;
  const xs = fotoAtaqueNaBola(e, bx);
  assert.equal(xs.size, 10);
  assert.ok(!xs.has(1), 'goleiro nao entra');
  for (const j of e.jogadores) {
    if (j.funcao === 'goleiro') continue;
    assert.ok(Math.abs(xs.get(j.id) - (j.posicoes.ataque.x + bx - a.posicoes.ataque.x)) < EPS, `${j.id}`);
  }
  assert.ok(Math.abs(xs.get(a.id) - bx) < EPS);
  // O alvo da âncora (com deslize) cai na altura da bola, em qualquer compactação.
  for (const compactacao of [0, 0.5, 1]) {
    const c = structuredClone(e);
    c.time.compactacao = compactacao;
    for (const lado of ['casa', 'visitante']) {
      const bola = bolaDo(lado, bx * L, 20);
      const alvo = alvosDoTime(c, lado, 'ataque', bola).get(a.id);
      assert.ok(Math.abs(alvo.x - bola.x) < 1e-6, `${lado} c=${compactacao}: ${alvo.x} vs ${bola.x}`);
    }
  }
});

test('D26: limites do deslocamento: bola de referencia >= BOLA_MIN_BLOCO, tras >= FUNDO_BLOCO, frente <= TOPO_BLOCO, ordem mantida', () => {
  const rnd = criarAleatorio(26);
  for (const e of todos()) {
    const deLinha = e.jogadores.filter((j) => j.funcao !== 'goleiro');
    for (let n = 0; n < 60; n++) {
      const bx = n < 3 ? [0, 1, BOLA_MIN_BLOCO][n] : rnd.proximo();
      const ref = Math.max(bx, BOLA_MIN_BLOCO);
      const xs = fotoAtaqueNaBola(e, bx);
      const a = ancoraAtaque(e);
      assert.ok(Math.abs(xs.get(a.id) - ref) < EPS, `${e.nome} bola ${bx}: ancora fora da bola`);
      for (const j of deLinha) {
        const x = xs.get(j.id);
        assert.ok(x >= Math.min(FUNDO_BLOCO, ref) - EPS, `${e.nome} bola ${bx}: ${j.id} em ${x}`);
        assert.ok(x <= Math.max(TOPO_BLOCO, ref) + EPS, `${e.nome} bola ${bx}: ${j.id} em ${x}`);
        // Atrás da âncora no desenho → atrás da bola; à frente → à frente.
        const d = j.posicoes.ataque.x - a.posicoes.ataque.x;
        if (d < 0) assert.ok(x <= ref + EPS);
        if (d > 0) assert.ok(x >= ref - EPS);
        for (const o of deLinha) {
          if (j.posicoes.ataque.x < o.posicoes.ataque.x) assert.ok(x <= xs.get(o.id) + EPS, `${e.nome} ordem ${j.id} ${o.id}`);
        }
      }
    }
  }
  // Goleiro com a bola: o bloco fica como se ela estivesse a BOLA_MIN_BLOCO e ninguém entra no gol.
  const e = posse433();
  const lado = 'casa';
  const a5 = alvosDoTime(e, lado, 'ataque', { x: 5, y: 34 });
  for (const j of e.jogadores) {
    if (j.funcao === 'goleiro') continue;
    assert.ok(a5.get(j.id).x > 5, `${j.id} atras do goleiro com a bola (${a5.get(j.id).x})`);
  }
});

test('D26: ancora = meia desenhado mais recuado; sem meia, volante; sem os dois, o mais recuado fora da linha defensiva', () => {
  const e = criarEsquema('4-3-3');
  assert.equal(ancoraAtaque(e).id, 7); // meias 7 e 8 empatados em 0,6: menor id
  e.jogadores[7].posicoes.ataque.x = 0.55;
  assert.equal(ancoraAtaque(e).id, 8);
  for (const j of e.jogadores) if (j.funcao === 'meia') j.funcao = 'ponta';
  assert.equal(ancoraAtaque(e).funcao, 'volante');
  for (const j of e.jogadores) if (j.funcao === 'volante') j.funcao = 'atacante';
  const fora = ancoraAtaque(e);
  assert.ok(!linhaDefensiva(e).has(fora.id));
  const recuado = Math.min(
    ...e.jogadores.filter((j) => j.funcao !== 'goleiro' && !linhaDefensiva(e).has(j.id)).map((j) => j.posicoes.ataque.x),
  );
  assert.equal(fora.posicoes.ataque.x, recuado);
  // Só linha defensiva e goleiro: o jogador de linha mais recuado.
  for (const j of e.jogadores) if (j.funcao !== 'goleiro') j.funcao = 'zagueiro';
  const r = ancoraAtaque(e);
  assert.notEqual(r.funcao, 'goleiro');
});

test('D26: a transicao e a defesa (D14/D16) nao mudam: alvo identico a conta da B5 (todas as formacoes, bola em qualquer lugar)', () => {
  const rnd = criarAleatorio(126);
  for (const base of todos()) {
    for (let n = 0; n < 25; n++) {
      const e = structuredClone(base);
      e.time = { ...e.time, compactacao: rnd.proximo(), largura: rnd.proximo(), alturaLinha: rnd.proximo() };
      const bola = { x: rnd.entre(0, L), y: rnd.entre(0, W) };
      for (const lado of ['casa', 'visitante']) {
        for (const fase of ['transicao', 'defesa']) {
          const a = alvosDoTime(e, lado, fase, bola);
          const esperado = alvoSemD26(e, lado, fase, bola);
          for (const j of e.jogadores) {
            if (j.funcao === 'goleiro') continue; // goleiro também preso à área (igual nas duas contas fora dela)
            const p = a.get(j.id);
            const q = esperado.get(j.id);
            assert.ok(Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9, `${e.nome} ${lado} ${fase} ${j.id}`);
          }
        }
      }
    }
  }
});

test('D26: no ataque y nao muda (largura e deslize como antes); so x segue a bola', () => {
  const rnd = criarAleatorio(226);
  for (const e of todos()) {
    for (let n = 0; n < 20; n++) {
      const bola = { x: rnd.entre(0, L), y: rnd.entre(0, W) };
      for (const lado of ['casa', 'visitante']) {
        const a = alvosDoTime(e, lado, 'ataque', bola);
        const esperado = alvoSemD26(e, lado, 'ataque', bola);
        for (const j of e.jogadores) {
          if (j.funcao === 'goleiro') continue;
          assert.ok(Math.abs(a.get(j.id).y - esperado.get(j.id).y) < 1e-9, `${e.nome} ${lado} ${j.id}`);
        }
      }
    }
  }
});
