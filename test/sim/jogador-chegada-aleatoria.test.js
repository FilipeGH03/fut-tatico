import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarJogador, passoJogador, velocidade, DT } from '../../src/sim/jogador.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';

const EPS = 1e-9;

test('chegada: 200 casos aleatórios do repouso (seed fixa) chegam, param e não oscilam', () => {
  const rnd = criarAleatorio(77);
  for (let k = 0; k < 200; k++) {
    const velMax = rnd.entre(6, 10);
    const ac = rnd.entre(2, 5);
    const j = criarJogador({ x: rnd.entre(0, 105), y: rnd.entre(0, 68), velMax, aceleracao: ac });
    const alvo = { x: rnd.entre(0, 105), y: rnd.entre(0, 68) };
    let vx = 0;
    let vy = 0;
    let chegou = false;
    for (let i = 0; i < 60 * 40; i++) {
      passoJogador(j, alvo);
      assert.ok(velocidade(j) <= velMax + EPS, `caso ${k}: velMax`);
      assert.ok(Math.hypot(j.vx - vx, j.vy - vy) <= ac * DT + EPS, `caso ${k}: aceleração`);
      vx = j.vx;
      vy = j.vy;
      const d = Math.hypot(alvo.x - j.x, alvo.y - j.y);
      if (chegou) assert.ok(d < 0.2, `caso ${k}: saiu do alvo (${d})`);
      else if (d < 0.2 && velocidade(j) < 0.2) chegou = true;
    }
    assert.ok(chegou, `caso ${k}: não chegou e parou`);
  }
});
