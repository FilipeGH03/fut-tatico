import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ALFA_SOMBRA_ALTA,
  ALFA_SOMBRA_CHAO,
  ALTURA_MAX_VISUAL_M,
  FATOR_TAMANHO_MAX,
  RAIO_BOLA_MIN_PX,
  corDoJogador,
  desenharSimulacao,
  geometriaBola,
} from '../../src/ui/desenho-simulacao.js';
import { criarVista, paraPixels } from '../../src/ui/escala.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { BOLA } from '../../src/nucleo/campo.js';
import { VELOCIDADES } from '../../src/ui/controle-sim.js';

const vista = criarVista({ largura: 1110, altura: 740, dpr: 2 });
const CORES = {
  casa: '#c1',
  casaGoleiro: '#cg',
  visitante: '#v1',
  visitanteGoleiro: '#vg',
  texto: '#t',
  borda: '#b',
  posse: '#p',
  bola: '#bola',
  bolaBorda: '#bb',
  sombra: '#s',
};

function ctxFalso() {
  const chamadas = [];
  const estado = {};
  const ctx = new Proxy(estado, {
    get(alvo, nome) {
      if (nome === 'chamadas') return chamadas;
      return (...args) => chamadas.push({ nome: String(nome), args, fillStyle: alvo.fillStyle, globalAlpha: alvo.globalAlpha });
    },
    set(alvo, nome, valor) {
      alvo[nome] = valor;
      return true;
    },
  });
  return ctx;
}

test('bola no chão: sem deslocamento, tamanho base e sombra sob o corpo', () => {
  const g = geometriaBola(vista, { x: 30, y: 20, z: BOLA.raio });
  const p = paraPixels(vista, { x: 30, y: 20 });
  assert.ok(Math.abs(g.corpo.x - p.x) < 1e-9 && Math.abs(g.corpo.y - p.y) < 1e-9);
  assert.ok(Math.abs(g.sombra.x - p.x) < 1e-9 && Math.abs(g.sombra.y - p.y) < 1e-9);
  assert.ok(Math.abs(g.corpo.raio - g.sombra.raio) < 1e-9);
  assert.ok(g.corpo.raio >= RAIO_BOLA_MIN_PX);
  assert.ok(Math.abs(g.sombra.alfa - ALFA_SOMBRA_CHAO) < 1e-9);
});

test('bola no ar: a sombra fica no chão, o corpo sobe, cresce e a sombra clareia', () => {
  const chao = geometriaBola(vista, { x: 30, y: 20, z: BOLA.raio });
  let anterior = chao;
  for (const z of [1, 2, 4, 6]) {
    const g = geometriaBola(vista, { x: 30, y: 20, z });
    assert.equal(g.sombra.x, chao.sombra.x);
    assert.equal(g.sombra.y, chao.sombra.y);
    assert.ok(g.corpo.y < anterior.corpo.y, `z=${z}: o corpo sobe na tela (y de pixel menor)`);
    assert.ok(g.corpo.raio > anterior.corpo.raio, `z=${z}: o corpo cresce`);
    assert.ok(g.sombra.alfa < anterior.sombra.alfa, `z=${z}: a sombra clareia`);
    anterior = g;
  }
});

test('altura acima do limite visual não cresce além do fator máximo nem apaga a sombra', () => {
  const alta = geometriaBola(vista, { x: 50, y: 30, z: ALTURA_MAX_VISUAL_M + BOLA.raio });
  const muitoAlta = geometriaBola(vista, { x: 50, y: 30, z: 40 });
  const chao = geometriaBola(vista, { x: 50, y: 30, z: BOLA.raio });
  assert.ok(Math.abs(alta.corpo.raio - chao.corpo.raio * FATOR_TAMANHO_MAX) < 1e-9);
  assert.equal(muitoAlta.corpo.raio, alta.corpo.raio);
  assert.ok(Math.abs(muitoAlta.sombra.alfa - ALFA_SOMBRA_ALTA) < 1e-9);
  assert.ok(ALFA_SOMBRA_ALTA > 0);
});

test('altura abaixo do raio, negativa ou inválida conta como no chão', () => {
  const chao = geometriaBola(vista, { x: 10, y: 10, z: BOLA.raio });
  for (const z of [0, -1, NaN]) {
    const g = geometriaBola(vista, { x: 10, y: 10, z });
    assert.deepEqual(g, chao);
  }
});

test('bola num campo pequeno ainda tem raio mínimo legível', () => {
  const pequena = criarVista({ largura: 200, altura: 140 });
  assert.ok(geometriaBola(pequena, { x: 5, y: 5, z: BOLA.raio }).corpo.raio >= RAIO_BOLA_MIN_PX);
});

test('cores: casa e visitante diferentes, goleiro de cada time à parte', () => {
  assert.equal(corDoJogador({ time: 'casa', funcao: 'meia' }, CORES), '#c1');
  assert.equal(corDoJogador({ time: 'casa', funcao: 'goleiro' }, CORES), '#cg');
  assert.equal(corDoJogador({ time: 'visitante', funcao: 'ponta' }, CORES), '#v1');
  assert.equal(corDoJogador({ time: 'visitante', funcao: 'goleiro' }, CORES), '#vg');
});

test('desenharSimulacao: 22 jogadores com número, a bola por cima e a sombra antes dos jogadores', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 42 });
  sim.avancar(5);
  const estado = sim.estado();
  const ctx = ctxFalso();
  desenharSimulacao(ctx, vista, estado, CORES);
  const c = ctx.chamadas;
  const textos = c.filter((x) => x.nome === 'fillText');
  assert.equal(textos.length, 22);
  assert.deepEqual(
    textos.map((t) => t.args[0]).sort(),
    estado.jogadores.map((j) => String(j.num)).sort(),
  );
  // preenchimentos de círculo: sombra, 22 jogadores, bola
  const preench = c.filter((x) => x.nome === 'fill');
  assert.equal(preench.length, 24);
  assert.equal(preench[0].fillStyle, '#s');
  assert.equal(preench[0].globalAlpha < 1, true);
  assert.equal(preench[preench.length - 1].fillStyle, '#bola');
  const cores = new Set(preench.slice(1, -1).map((x) => x.fillStyle));
  assert.deepEqual([...cores].sort(), ['#c1', '#cg', '#v1', '#vg']);
  // a sombra não deixa alfa reduzido para o desenho seguinte
  assert.equal(c.find((x) => x.nome === 'fillText').globalAlpha, 1);
});

test('desenharSimulacao: só quem controla a bola ganha o anel de posse', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 42 });
  const base = sim.estado();
  const ctx = ctxFalso();
  desenharSimulacao(ctx, vista, { ...base, bola: { ...base.bola, dono: null } }, CORES);
  const semAnel = ctx.chamadas.filter((x) => x.nome === 'stroke').length;
  const ctx2 = ctxFalso();
  desenharSimulacao(ctx2, vista, { ...base, bola: { ...base.bola, dono: base.jogadores[3].id } }, CORES);
  assert.equal(ctx2.chamadas.filter((x) => x.nome === 'stroke').length, semAnel + 1);
});

test('desenharSimulacao não muda o snapshot recebido', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 42 });
  sim.avancar(3);
  const estado = sim.estado();
  const antes = JSON.stringify(estado);
  desenharSimulacao(ctxFalso(), vista, estado, CORES);
  assert.equal(JSON.stringify(estado), antes);
});

// Página: controles, placar e cores de tema

const raiz = new URL('../../', import.meta.url);
const ler = (p) => readFileSync(new URL(p, raiz), 'utf8');
const html = ler('index.html');
const css = ler('estilo.css');
const principal = ler('src/ui/principal.js');

test('index.html: play, pausa, reiniciar, uma tecla por velocidade, placar e relógio', () => {
  for (const id of ['sim-play', 'sim-pausa', 'sim-reiniciar', 'sim-parar', 'placar', 'placar-casa', 'placar-visitante', 'placar-relogio', 'placar-fase']) {
    assert.ok(html.includes(`id="${id}"`), `#${id} ausente`);
  }
  const botoes = [...html.matchAll(/data-velocidade="([^"]+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(botoes, [...VELOCIDADES]);
  assert.ok(!html.includes('id="sim-velocidade"'), 'o botão único de velocidade foi trocado pelas quatro teclas');
  // exatamente uma velocidade começa marcada: 1x
  assert.match(html, /data-velocidade="1" aria-pressed="true"/);
  assert.equal((html.match(/data-velocidade="[^"]+" aria-pressed="true"/g) ?? []).length, 1);
});

test('as cores do desenho da simulação existem nos 3 blocos de tema', () => {
  for (const nome of ['--jogador-visitante', '--jogador-goleiro-visitante', '--bola-corpo', '--bola-borda', '--bola-sombra']) {
    assert.equal(css.split(`${nome}:`).length - 1, 3, `${nome} deve estar nos 3 blocos de tema`);
    assert.ok(principal.includes(`'${nome}'`), `${nome} não é lida por principal.js`);
  }
});

test('o placar não rouba o toque do campo e quebra linha em vez de cortar', () => {
  const m = css.match(/\.placar\s*\{([^}]*)\}/);
  assert.ok(m);
  assert.match(m[1], /pointer-events:\s*none/);
  assert.match(m[1], /flex-wrap:\s*wrap/);
});

test('principal.js: a UI só chama o simulador, sem física nem regra', () => {
  for (const f of ['src/ui/controle-sim.js', 'src/ui/desenho-simulacao.js']) {
    const txt = ler(f);
    assert.ok(!/Math\.random|Date\.now/.test(txt), `${f} usa aleatoriedade ou relógio`);
    assert.ok(!/from '\.\.\/sim\/(bola|jogador|regras)/.test(txt), `${f} importa física ou regra`);
  }
});
