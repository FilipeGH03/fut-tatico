import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pitchControl } from '../../src/analise/pitch-control.js';
import { criarEsquema, paraMetros } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

/** Jogador só com os campos que a análise usa. */
function jogador(time, x, y, vx = 0, vy = 0) {
  return { id: `${time}-${x}-${y}`, time, x, y, vx, vy };
}

/** Estado espelhado em x: o visitante é a casa refletida em torno de x = 52,5. */
function estadoEspelhado() {
  const esquema = criarEsquema('4-3-3');
  const casa = esquema.jogadores.map((j) => {
    const p = paraMetros(j.posicoes.ataque, 'casa');
    return jogador('casa', p.x, p.y, 1.5, 0.5);
  });
  const visitante = casa.map((j) => jogador('visitante', 105 - j.x, j.y, -j.vx, j.vy));
  return { jogadores: [...casa, ...visitante] };
}

const celula = (g, c, l) => g.casa[l * g.colunas + c];

test('dimensoes da grade e probabilidades entre 0 e 1', () => {
  const g = pitchControl(estadoEspelhado(), { passo: 2 });
  assert.equal(g.passo, 2);
  assert.equal(g.colunas, 53);
  assert.equal(g.linhas, 34);
  assert.ok(g.casa instanceof Float32Array);
  assert.equal(g.casa.length, g.colunas * g.linhas);
  for (const p of g.casa) assert.ok(p >= 0 && p <= 1);
  assert.equal(pitchControl(estadoEspelhado()).passo, 2);
});

test('estado espelhado: celulas da linha do meio valem ~0,5', () => {
  const g = pitchControl(estadoEspelhado(), { passo: 2 });
  // A grade é centrada no campo: a coluna 26 tem centro em x = 52,5.
  for (let l = 0; l < g.linhas; l++) {
    assert.ok(Math.abs(celula(g, 26, l) - 0.5) < 1e-5, `linha ${l}: ${celula(g, 26, l)}`);
  }
});

test('estado espelhado: P(casa) em x e em 105-x somam 1', () => {
  const g = pitchControl(estadoEspelhado(), { passo: 2 });
  // Grade simétrica: a coluna c espelha a colunas - 1 - c.
  for (let l = 0; l < g.linhas; l++) {
    for (let c = 0; c < 26; c++) {
      assert.ok(Math.abs(celula(g, c, l) + celula(g, g.colunas - 1 - c, l) - 1) < 1e-5);
    }
  }
});

test('celula colada a um jogador da casa, sem adversario perto, vale > 0,9', () => {
  const estado = { jogadores: [
    jogador('casa', 30.2, 20.3), jogador('casa', 20, 50),
    jogador('visitante', 80, 34), jogador('visitante', 70, 10),
  ] };
  const g = pitchControl(estado, { passo: 2 });
  // Célula com centro em (30,5; 21): coluna 15, linha 10 (centros em 2c + 0,5 e 2l + 1).
  assert.ok(celula(g, 15, 10) > 0.9, String(celula(g, 15, 10)));
  // Colada a um visitante: a célula (81, 35) vale < 0,1 para a casa.
  assert.ok(celula(g, 40, 17) < 0.1, String(celula(g, 40, 17)));
});

test('time sem jogadores: o outro leva o campo todo', () => {
  const g = pitchControl({ jogadores: [jogador('casa', 50, 30)] }, { passo: 10 });
  for (const p of g.casa) assert.equal(p, 1);
  const v = pitchControl({ jogadores: [jogador('visitante', 50, 30)] }, { passo: 10 });
  for (const p of v.casa) assert.equal(p, 0);
  const nenhum = pitchControl({ jogadores: [] }, { passo: 10 });
  for (const p of nenhum.casa) assert.equal(p, 0.5);
});

test('velocidade e atributos do jogador mudam o resultado', () => {
  const base = [jogador('visitante', 60, 34)];
  const parado = pitchControl({ jogadores: [...base, jogador('casa', 40, 34)] }, { passo: 5 });
  const correndo = pitchControl({ jogadores: [...base, jogador('casa', 40, 34, 8, 0)] }, { passo: 5 });
  // Célula em x = 52,5 (coluna 10), y = 32,5 (linha 6): quem já corre para lá chega antes.
  assert.ok(celula(correndo, 10, 6) > celula(parado, 10, 6));
  const rapido = pitchControl({ jogadores: [...base, { ...jogador('casa', 40, 34), velMax: 10, aceleracao: 5 }] }, { passo: 5 });
  assert.ok(celula(rapido, 10, 6) > celula(parado, 10, 6));
});

test('passo invalido lanca erro', () => {
  assert.throws(() => pitchControl({ jogadores: [] }, { passo: 0 }), RangeError);
  assert.throws(() => pitchControl({ jogadores: [] }, { passo: -2 }), RangeError);
});

test('funciona sobre o snapshot real da simulacao e nao muta o estado', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 1 });
  sim.avancar(2);
  const estado = sim.estado();
  const copia = JSON.stringify(estado);
  const g = pitchControl(estado);
  assert.equal(JSON.stringify(estado), copia);
  assert.equal(g.casa.length, g.colunas * g.linhas);
  assert.ok(g.casa.every((p) => p >= 0 && p <= 1));
});

test('grade de 2 m calcula em menos de 50 ms na media de 50 execucoes', () => {
  const estado = estadoEspelhado();
  pitchControl(estado, { passo: 2 }); // aquecimento
  // Três rodadas de 50 execuções, vale a melhor: a suíte roda arquivos em
  // paralelo e uma rodada isolada pode pegar a máquina ocupada.
  let melhor = Infinity;
  for (let r = 0; r < 3; r++) {
    const inicio = process.hrtime.bigint();
    for (let i = 0; i < 50; i++) pitchControl(estado, { passo: 2 });
    melhor = Math.min(melhor, Number(process.hrtime.bigint() - inicio) / 1e6 / 50);
  }
  assert.ok(melhor < 50, // 50 ms: folga para a suíte em paralelo; o overlay só recalcula na pausa ou a cada snapshot (10 Hz)
    `media de ${melhor.toFixed(2)} ms`);
});

test('D13: usa velMax e aceleracao individuais do snapshot real', () => {
  const lento = criarEsquema('4-3-3');
  for (const j of lento.jogadores) { j.atributos.velMax = 6; j.atributos.aceleracao = 2; }
  const rapido = criarEsquema('4-3-3');
  for (const j of rapido.jogadores) { j.atributos.velMax = 10; j.atributos.aceleracao = 5; }
  const monta = (casa) => criarSimulacao({ casa, visitante: criarEsquema('4-4-2'), seed: 3 }).estado();
  const eLento = monta(lento);
  const eRapido = monta(rapido);
  for (const j of eRapido.jogadores.filter((x) => x.time === 'casa')) {
    assert.equal(j.velMax, 10);
    assert.equal(j.aceleracao, 5);
  }
  const gLento = pitchControl(eLento);
  const gRapido = pitchControl(eRapido);
  const soma = (g) => g.casa.reduce((a, b) => a + b, 0);
  assert.ok(soma(gRapido) > soma(gLento));
  // Sem os atributos (estado à mão) vale o padrão: difere do snapshot com atributos extremos.
  const semAtributos = { ...eRapido, jogadores: eRapido.jogadores.map(({ velMax, aceleracao, ...resto }) => resto) };
  assert.notDeepEqual(Array.from(pitchControl(semAtributos).casa), Array.from(gRapido.casa));
});
