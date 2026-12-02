import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { DESLOC_MIN_CONDUCAO, VELOCIDADE_PARADO, alvoDeConducao } from '../../src/sim/ia/com-bola.js';

/** B20 (testador): outras seeds, outras quinas e determinismo. */

function maiorParado(historico) {
  let maior = 0, ini = null, dono = null;
  for (const e of historico) {
    const j = e.bola.dono ? e.jogadores.find((x) => x.id === e.bola.dono) : null;
    // B27: só com a bola em jogo; a pausa de reposição (o escanteio espera o posicionamento, até 25 s) não conta.
    const parado = e.fase === 'jogo' && j !== null && Math.hypot(j.vx, j.vy) < VELOCIDADE_PARADO;
    if (parado && e.bola.dono === dono && ini !== null) maior = Math.max(maior, e.t - ini);
    else ini = parado ? e.t : null;
    dono = e.bola.dono;
  }
  return maior;
}

function rodar(seed, pressao) {
  const visitante = ESQUEMAS_PRONTOS.pressaoAlta442();
  visitante.time.pressao = pressao;
  const sim = criarSimulacao({ casa: ESQUEMAS_PRONTOS.posse433(), visitante, seed, duracao: 300 });
  while (!sim.terminou()) sim.passo();
  return sim;
}

test('prova (seeds 2, 5, 6 e 8, pressao 0,8): ninguem passa de 3 s parado com a bola', () => {
  for (const seed of [2, 5, 6, 8]) {
    const p = maiorParado(rodar(seed, 0.8).historico());
    assert.ok(p <= 3, `seed ${seed}: ${p} s parado`);
  }
});

test('alvoDeConducao sai de qualquer quina do campo (4 quinas, os dois times)', () => {
  for (const time of ['casa', 'visitante']) {
    for (const [x, y] of [[104.5, 0.5], [104.5, 67.5], [0.5, 0.5], [0.5, 67.5]]) {
      const portador = { id: `${time}-9`, x, y, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5 };
      const alvo = alvoDeConducao(time, portador, []);
      assert.ok(Number.isFinite(alvo.x) && Number.isFinite(alvo.y));
      const d = Math.hypot(alvo.x - x, alvo.y - y);
      assert.ok(d >= DESLOC_MIN_CONDUCAO * 0.5, `${time} (${x},${y}): alvo a ${d} m`);
    }
  }
});

test('determinismo: mesma seed gera o mesmo historico (seed 4, 300 s)', () => {
  const a = rodar(4, 0.8), b = rodar(4, 0.8);
  assert.deepEqual(a.estado(), b.estado());
  assert.deepEqual(a.eventos(), b.eventos());
});
