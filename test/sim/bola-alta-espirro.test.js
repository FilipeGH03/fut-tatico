import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { BOLA } from '../../src/nucleo/campo.js';
import { noChao } from '../../src/sim/bola.js';

/** Esquema da casa com o controle trocado no camisa 9 (destinatario). */
function esquemaCasa(controle) {
  const e = criarEsquema('4-3-3');
  e.jogadores.find((j) => j.id === 9).atributos.controle = controle;
  return e;
}

/**
 * Cruzamento: casa-8 manda a bola a 1,5 m de altura, rumo ao casa-9 a `distancia` m, sem dono.
 * Todos os outros jogadores ficam longe da bola.
 */
function cruzamento({ seed, controle = 0, distancia = 6 }) {
  const nucleo = criarNucleoBolaSolta({ casa: esquemaCasa(controle), visitante: retranca541(), seed, duracao: 60 });
  const { interno, sim } = nucleo;
  const ids = sim.estado().jogadores.map((j) => j.id);
  ids.forEach((id, i) => {
    Object.assign(interno.corpo(id), { x: 5 + (i % 11) * 2, y: 3 + Math.floor(i / 11) * 4, vx: 0, vy: 0 });
  });
  Object.assign(interno.corpo('casa-8'), { x: 40, y: 34 });
  Object.assign(interno.corpo('casa-9'), { x: 40 + distancia, y: 34 });
  Object.assign(interno.bola, { x: 40, y: 34, z: 1.5, vx: 12, vy: 0, vz: 0, dono: null });
  interno.registrarPasse({ de: 'casa-8', para: 'casa-9', xDest: 40 + distancia, yDest: 34 });
  return nucleo;
}

test('B32: cruzamento a 1,5 m que o destinatario nao domina segue a fisica (sem salto de altura nem espirro)', () => {
  let eraAlta = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const { sim, interno } = cruzamento({ seed });
    const passeEv = () => sim.eventos().find((e) => e.tipo === 'passe');
    const espirrosAntes = interno.espirros.length;
    let n = 0;
    while (n < 240 && passeEv().resultado === null) {
      const antes = { ...interno.bola };
      sim.passo();
      n += 1;
      const depois = interno.bola;
      if (passeEv().resultado !== 'errado' || interno.espirros.length !== espirrosAntes) continue;
      // Erro de domínio com a bola alta: a altura não foi zerada no passo do erro.
      assert.ok(Math.abs(depois.z - antes.z) < 0.2, `seed ${seed}: salto de altura ${antes.z} -> ${depois.z}`);
      assert.ok(Math.abs(depois.vz - antes.vz) < 1, `seed ${seed}: velocidade vertical trocada ${antes.vz} -> ${depois.vz}`);
      assert.equal(sim.estado().bola.dono, null, `seed ${seed}`);
      if (antes.z > BOLA.raio + 0.2) eraAlta += 1;
      break;
    }
  }
  assert.ok(eraAlta >= 10, `so ${eraAlta} erros com a bola alta em 200 sorteios`);
});

test('B32: bola alta que escapa do domínio fecha o passe como errado, sem espirro, e continua no ar ate cair', () => {
  let conferidos = 0;
  for (let seed = 1; seed <= 200 && conferidos < 10; seed++) {
    const { sim, interno } = cruzamento({ seed });
    const passeEv = () => sim.eventos().find((e) => e.tipo === 'passe');
    const espirrosAntes = interno.espirros.length;
    let n = 0;
    while (n < 240 && passeEv().resultado === null) {
      sim.passo();
      n += 1;
    }
    if (passeEv().resultado !== 'errado' || interno.espirros.length !== espirrosAntes) continue;
    if (noChao(interno.bola)) continue;
    conferidos += 1;
    // Segue a física: a bola continua com altura e velocidade vertical não nulas, e cai com o tempo.
    assert.ok(interno.bola.z > BOLA.raio || interno.bola.vz !== 0, `seed ${seed}: bola alta perdeu a altura`);
    const zAntes = interno.bola.z;
    sim.avancar(1);
    assert.ok(interno.bola.z !== zAntes || interno.bola.vz === 0, `seed ${seed}: bola alta parada no ar`);
  }
  assert.ok(conferidos >= 10, `so ${conferidos} erros com a bola alta em 200 sorteios`);
});
