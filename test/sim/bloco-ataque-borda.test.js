import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOLA_MIN_BLOCO,
  FUNDO_BLOCO,
  TOPO_BLOCO,
  alvosDoTime,
  ancoraAtaque,
  fotoAtaqueNaBola,
} from '../../src/sim/ia/posicionamento.js';
import { criarEsquema, validarEsquema } from '../../src/nucleo/esquema.js';
import { posse433 } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

// Testador B26 (D26): bordas do bloco de ataque e a prova de ponta a ponta na simulacao.

const EPS = 1e-9;
const L = CAMPO.comprimento;
const W = CAMPO.largura;

/** Esquema valido com a foto de ataque (x) de cada jogador de linha sorteada em 0-1. */
function esquemaSorteado(rnd, formacao = '4-4-2') {
  const e = criarEsquema(formacao);
  for (const j of e.jogadores) {
    if (j.funcao === 'goleiro') continue;
    j.posicoes.ataque.x = rnd.proximo();
    j.posicoes.ataque.y = rnd.proximo();
  }
  return e;
}

test('borda D26: esquemas com fotos de ataque sorteadas (editor livre): ancora na bola, ordem mantida, limites, tudo finito', () => {
  const rnd = criarAleatorio(2626);
  for (let n = 0; n < 150; n++) {
    const e = esquemaSorteado(rnd, ['4-4-2', '4-3-3', '3-5-2', '4-2-3-1', '5-4-1'][n % 5]);
    assert.equal(validarEsquema(e).ok, true);
    const a = ancoraAtaque(e);
    const deLinha = e.jogadores.filter((j) => j.funcao !== 'goleiro');
    for (const bx of [0, 0.1, BOLA_MIN_BLOCO, 0.5, 0.9, TOPO_BLOCO, 0.97, 1, rnd.proximo(), rnd.proximo()]) {
      const ref = Math.max(bx, BOLA_MIN_BLOCO);
      const xs = fotoAtaqueNaBola(e, bx);
      assert.equal(xs.size, 10);
      assert.ok(Math.abs(xs.get(a.id) - ref) < EPS);
      for (const j of deLinha) {
        const x = xs.get(j.id);
        assert.ok(Number.isFinite(x), `${j.id} bola ${bx}`);
        assert.ok(x >= Math.min(FUNDO_BLOCO, ref) - EPS && x <= Math.max(TOPO_BLOCO, ref) + EPS, `${j.id} em ${x} (bola ${bx})`);
        assert.ok(x >= 0 && x <= 1 + EPS, `${j.id} fora de 0-1: ${x}`);
        for (const o of deLinha) {
          if (j.posicoes.ataque.x < o.posicoes.ataque.x) assert.ok(x <= xs.get(o.id) + EPS, `ordem ${j.id}/${o.id} bola ${bx}`);
        }
      }
    }
  }
});

test('borda D26: todos os jogadores de linha na mesma altura (distancia zero): nenhum NaN, todos na bola', () => {
  const e = criarEsquema('4-4-2');
  for (const j of e.jogadores) if (j.funcao !== 'goleiro') j.posicoes.ataque.x = 0.4;
  for (const bx of [0, 0.3, 0.7, 1]) {
    const xs = fotoAtaqueNaBola(e, bx);
    for (const x of xs.values()) assert.ok(Math.abs(x - Math.max(bx, BOLA_MIN_BLOCO)) < EPS);
  }
});

test('borda D26: bola fora do campo ou na linha de fundo: alvos finitos e dentro do campo (ataque, os dois lados)', () => {
  const e = posse433();
  const bolas = [
    { x: -10, y: -5 }, { x: 0, y: 0 }, { x: L, y: W }, { x: L + 20, y: W + 20 }, { x: 0, y: W / 2 }, { x: L, y: W / 2 },
    { x: 0.0001, y: 34 }, { x: L - 0.0001, y: 34 },
  ];
  for (const lado of ['casa', 'visitante']) {
    for (const bola of bolas) {
      const alvos = alvosDoTime(e, lado, 'ataque', bola);
      assert.equal(alvos.size, 11);
      for (const [id, p] of alvos) {
        assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${lado} ${id} bola ${bola.x},${bola.y}`);
        assert.ok(p.x >= 0 && p.x <= L && p.y >= 0 && p.y <= W, `${lado} ${id} fora do campo: ${p.x},${p.y}`);
      }
    }
  }
});

test('borda D26: alvosDoTime e fotoAtaqueNaBola nao mudam o esquema recebido', () => {
  const e = posse433();
  const antes = JSON.stringify(e);
  for (const fase of ['ataque', 'transicao', 'defesa']) {
    for (const lado of ['casa', 'visitante']) alvosDoTime(e, lado, fase, { x: 80, y: 20 });
  }
  fotoAtaqueNaBola(e, 0.8);
  ancoraAtaque(e);
  assert.equal(JSON.stringify(e), antes);
});

test('borda D26: o goleiro nao entra no deslocamento: o alvo dele no ataque nao depende da foto dos jogadores de linha', () => {
  const base = posse433();
  const outro = structuredClone(base);
  for (const j of outro.jogadores) {
    if (j.funcao === 'goleiro') continue;
    j.posicoes.ataque.x = Math.min(1, j.posicoes.ataque.x + 0.2);
  }
  for (const lado of ['casa', 'visitante']) {
    for (const bola of [{ x: 5, y: 34 }, { x: 40, y: 10 }, { x: 90, y: 60 }]) {
      const g = base.jogadores.find((j) => j.funcao === 'goleiro').id;
      assert.deepEqual(alvosDoTime(base, lado, 'ataque', bola).get(g), alvosDoTime(outro, lado, 'ataque', bola).get(g));
    }
  }
});

test('borda D26: deterministico — mesma entrada, mesmo alvo (sem estado escondido entre chamadas)', () => {
  const e = posse433();
  const a = alvosDoTime(e, 'casa', 'ataque', { x: 70, y: 30 });
  alvosDoTime(e, 'casa', 'ataque', { x: 10, y: 5 });
  const b = alvosDoTime(e, 'casa', 'ataque', { x: 70, y: 30 });
  assert.deepEqual([...a], [...b]);
});

test('ponta a ponta D26: partida 4-3-3 posse com a bola a 27-52 m do proprio gol, posse firme por 0,5 s: no maximo 4 alvos a frente da bola (casa e visitante, 4 seeds x 180 s)', () => {
  const TOL = 1.5; // m: a bola anda entre duas decisoes da IA (10 Hz) enquanto o portador conduz
  let amostras = 0;
  for (const [casa, visitante] of [
    [posse433(), criarEsquema('4-4-2')],
    [criarEsquema('4-4-2'), posse433()],
  ]) {
    const lado = casa.nome === posse433().nome ? 'casa' : 'visitante';
    for (let seed = 1; seed <= 4; seed++) {
      const sim = criarSimulacao({ casa, visitante, cenario: 'partida', seed, duracao: 180 });
      let dono = null;
      let firme = 0;
      while (!sim.terminou()) {
        sim.passo();
        const est = sim.estado();
        if (est.bola.dono !== dono) {
          dono = est.bola.dono;
          firme = 0;
        }
        firme++;
        if (est.fase !== 'jogo' || dono === null || !dono.startsWith(lado) || firme < 30) continue;
        const proprio = lado === 'casa' ? est.bola.x : L - est.bola.x;
        if (proprio < 27 || proprio > 52.5) continue;
        const aFrente = est.jogadores.filter(
          (j) =>
            j.time === lado && j.funcao !== 'goleiro' && j.id !== dono &&
            (lado === 'casa' ? j.alvo.x > est.bola.x + TOL : j.alvo.x < est.bola.x - TOL),
        ).length;
        assert.ok(aFrente <= 4, `${lado} seed ${seed} t=${est.t}: ${aFrente} alvos a frente da bola`);
        amostras++;
      }
    }
  }
  assert.ok(amostras > 200, `poucas amostras: ${amostras}`);
});
