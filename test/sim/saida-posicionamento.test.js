import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarEsquema, FORMACOES } from '../../src/nucleo/esquema.js';
import { DIST_MIN } from '../../src/sim/jogador.js';
import { CENTRO, MARGEM_SAIDA, restringirNaSaida } from '../../src/sim/regras.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

const METADE = CAMPO.comprimento / 2;
const RAIO = CAMPO.circuloCentralRaio;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** Quem cobra a saída: o jogador do snapshot com a bola (dono). */
function conferir(estado, cobradorTime, bola, rotulo) {
  const erros = [];
  for (const j of estado.jogadores) {
    const noCampoAdversario = j.time === 'casa' ? j.x > METADE + 1e-9 : j.x < METADE - 1e-9;
    if (noCampoAdversario) erros.push(`${rotulo}: ${j.id} no campo adversario (x=${j.x.toFixed(2)})`);
    if (j.time !== cobradorTime) {
      const d = Math.hypot(j.x - bola.x, j.y - bola.y);
      if (d < RAIO) erros.push(`${rotulo}: ${j.id} a ${d.toFixed(2)} m da bola`);
    }
  }
  return erros;
}

/** D11: distância mínima entre corpos (0,8 m, tolerância de 1 mm). */
function distanciasMinimas(estado, rotulo) {
  const erros = [];
  const js = estado.jogadores;
  for (let i = 0; i < js.length; i++) {
    for (let k = i + 1; k < js.length; k++) {
      const d = Math.hypot(js[i].x - js[k].x, js[i].y - js[k].y);
      if (d < DIST_MIN - 1e-3) erros.push(`${rotulo}: ${js[i].id} e ${js[k].id} a ${d.toFixed(3)} m`);
    }
  }
  return erros;
}

/**
 * Roda a partida passo a passo e confere, no instante de cada primeiro toque de saída
 * (o primeiro passe depois do início e o primeiro depois de cada gol), os dois requisitos.
 * Devolve quantas saídas conferiu, quantos gols saíram e os erros.
 */
function varrer({ casa, visitante, seed, duracao }) {
  const sim = criarSimulacao({ casa, visitante, cenario: 'partida', seed, duracao });
  let esperando = true;
  let cobradorTime = 'casa';
  let vistos = 0;
  let saidas = 0;
  let gols = 0;
  const erros = [];
  while (!sim.terminou()) {
    sim.passo();
    if (esperando) erros.push(...distanciasMinimas(sim.estado(), `seed ${seed} t=${sim.estado().t.toFixed(2)}`));
    const ev = sim.eventos();
    for (; vistos < ev.length; vistos++) {
      const e = ev[vistos];
      if (e.tipo === 'gol') {
        gols += 1;
        esperando = true;
        cobradorTime = e.time === 'casa' ? 'visitante' : 'casa';
      } else if (esperando && e.tipo !== 'recuperacao' && e.tipo !== 'desarme') {
        // Primeiro toque da saída: os eventos do mesmo passo ainda veem as posições do instante do toque.
        assert.equal(e.tipo, 'passe', `seed ${seed}: o primeiro toque da saida e um passe`);
        assert.equal(e.time, cobradorTime, `seed ${seed}: quem cobra a saida e quem sofreu o gol`);
        erros.push(...conferir(sim.estado(), cobradorTime, { x: e.x, y: e.y }, `seed ${seed} t=${e.t.toFixed(2)}`));
        saidas += 1;
        esperando = false;
      }
    }
  }
  return { saidas, gols, erros };
}

test('restringirNaSaida: quem esta num lugar permitido nao se move; o resto vai para o campo e para fora do circulo', () => {
  const ok = { x: 30, y: 10 };
  assert.deepEqual(restringirNaSaida(ok, 'casa', true), ok);
  assert.deepEqual(restringirNaSaida({ x: 80, y: 10 }, 'visitante', true), { x: 80, y: 10 });
  // Campo adversario: volta para a metade propria, com a folga da linha do meio.
  assert.equal(restringirNaSaida({ x: 70, y: 5 }, 'casa', false).x, METADE - MARGEM_SAIDA);
  assert.equal(restringirNaSaida({ x: 30, y: 5 }, 'visitante', false).x, METADE + MARGEM_SAIDA);
  // Adversario dentro do circulo: sai para a borda, ainda no proprio campo, em qualquer lado.
  for (const time of ['casa', 'visitante']) {
    for (const dy of [-8, -3, 0, 3, 8]) {
      for (const dx of [-8, -1, 0, 1, 8]) {
        const p = restringirNaSaida({ x: CENTRO.x + dx, y: CENTRO.y + dy }, time, true);
        assert.ok(Math.hypot(p.x - CENTRO.x, p.y - CENTRO.y) >= RAIO, `${time} ${dx},${dy}`);
        assert.ok(time === 'casa' ? p.x < METADE : p.x > METADE, `${time} ${dx},${dy}`);
        assert.equal(p.y, CENTRO.y + dy);
      }
    }
  }
  // Quem cobra (ou um companheiro dele) so tem a regra do campo, nao a do circulo.
  assert.deepEqual(restringirNaSaida({ x: CENTRO.x - 1, y: CENTRO.y }, 'casa', false), { x: CENTRO.x - 1, y: CENTRO.y });
});

test('saida inicial: no primeiro toque ninguem esta no campo adversario e nenhum adversario esta a menos de 9,15 m da bola (todas as formacoes)', () => {
  for (const f of FORMACOES) {
    for (const g of FORMACOES) {
      const { saidas, erros } = varrer({ casa: criarEsquema(f), visitante: criarEsquema(g), seed: 7, duracao: 5 });
      assert.equal(saidas, 1, `${f} x ${g}`);
      assert.deepEqual(erros, [], `${f} x ${g}`);
    }
  }
});

test('saida inicial: tambem vale na pausa da saida (jogadores de fora do circulo e no proprio campo em todo passo ate o toque)', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('5-4-1'), cenario: 'partida', seed: 3, duracao: 5 });
  let passos = 0;
  while (sim.eventos().length === 0 && !sim.terminou()) {
    const e = sim.estado();
    const erros = conferir(e, 'casa', e.bola, `passo ${passos}`);
    assert.deepEqual([...erros, ...distanciasMinimas(e, `passo ${passos}`)], []);
    sim.passo();
    passos += 1;
  }
  assert.ok(sim.eventos().length > 0, 'o passe da saida saiu');
});

test('saida depois de gol e inicial: 12 seeds x 300 s conferem todas as saidas (campo proprio e fora do circulo)', () => {
  let saidas = 0;
  let gols = 0;
  const erros = [];
  for (const seed of SEEDS) {
    const r = varrer({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed, duracao: 300 });
    saidas += r.saidas;
    gols += r.gols;
    erros.push(...r.erros);
  }
  assert.deepEqual(erros, []);
  // Uma saida inicial por seed mais uma por gol (a saida do ultimo gol pode nao ter chegado ao toque antes do fim: no maximo uma por seed).
  assert.ok(saidas >= SEEDS.length, `saidas conferidas: ${saidas}`);
  assert.ok(saidas >= gols, `saidas ${saidas} gols ${gols}`);
});
