// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { TEMPO_PARADO_MAX } from '../../src/sim/ia/com-bola.js';

/** B38 / B44: regra de avanço. Portador que anda sem ganhar 1 m rumo ao gol em 1,5 s decide (passa). */

/**
 * B43 (D41): um adversário parado a 2 m da reta do portador (refeito a cada passo): sem campo livre à frente o portador conduz colada,
 * em vez de dar o toque curto (que o faria avançar e retomar a bola, e não é esta regra que o teste mede).
 */
const ADVERSARIO = [61.8, 36];

/**
 * Casa com a bola no meio-campo (60, 34), todos longe da jogada (como em com-bola-conducao). O portador tem a
 * velocidade fixada a cada passo: a IA não consegue mudar o movimento, só a decisão.
 * @param {number} vx
 * @param {number} vy
 */
function montar(vx, vy) {
  const { sim, interno } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 4, duracao: 60 });
  let ic = 0;
  let iv = 0;
  for (const j of sim.estado().jogadores) {
    let p;
    if (j.id === 'casa-8') p = [60, 34];
    else if (j.id === 'visitante-5') p = ADVERSARIO;
    else if (j.time === 'casa') p = [4 + 2 * ic++, 2];
    else {
      p = [96 + (iv % 4) * 2, 66 - Math.floor(iv / 4) * 2];
      iv++;
    }
    Object.assign(interno.corpo(j.id), { x: p[0], y: p[1], vx: 0, vy: 0 });
  }
  const corpo = interno.corpo('casa-8');
  Object.assign(interno.bola, { x: corpo.x, y: corpo.y });
  interno.dominar('casa-8');
  return { sim, interno, corpo, vx, vy };
}

/** Roda até o primeiro passe do portador ou até `limite` s; devolve o instante do passe (ou null). */
function primeiroPasse({ sim, corpo, vx, vy, interno }, limite) {
  while (!sim.terminou() && sim.estado().t < limite) {
    Object.assign(corpo, { vx, vy });
    Object.assign(interno.corpo('visitante-5'), { x: ADVERSARIO[0], y: ADVERSARIO[1], vx: 0, vy: 0 });
    sim.passo();
    const passe = sim.eventos().find((e) => e.tipo === 'passe' && e.de === 'casa-8');
    if (passe) return passe.t;
  }
  return null;
}

test('B44: portador andando de lado sem ganhar 1 m rumo ao gol decide (passa) só ao fim de 1,5 s', () => {
  const t = primeiroPasse(montar(0, 3), TEMPO_PARADO_MAX + 1);
  assert.notEqual(t, null, 'portador parado de lado nao passou');
  assert.ok(t >= TEMPO_PARADO_MAX - 0.05, `passou antes de 1,5 s, em t=${t}`);
  assert.ok(t <= TEMPO_PARADO_MAX + 0.5, `passou tarde demais, em t=${t}`);
});

test('B44: portador que avança rumo ao gol (mais de 1 m em 1,5 s) não passa na janela do aviso de sem progresso', () => {
  const t = primeiroPasse(montar(3, 0), 3);
  assert.equal(t, null, `passou em t=${t} apesar do avanço`);
});
