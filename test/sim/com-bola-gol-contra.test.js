import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import {
  FOLGA_PERSEGUIDOR,
  PESO_SEM_PERSEGUIDOR,
  faltaPerseguidor,
  pontuarPasses,
  riscoGolContra,
} from '../../src/sim/ia/com-bola.js';

/** Jogador parado (ou em movimento) para as funções puras. */
function J(id, x, y, funcao = 'meia', vx = 0, vy = 0) {
  return { id, num: Number(id.split('-')[1]), funcao, x, y, vx, vy, velMax: 8.5, aceleracao: 3.5 };
}

function entrada({ time = 'casa', portador, companheiros, adversarios }) {
  const esquema = structuredClone(criarEsquema('4-3-3').jogadores.find((j) => j.id === portador.num));
  esquema.passes = [];
  return { time, portador, esquema, companheiros, adversarios };
}

const LONGE_CASA = [J('visitante-1', 104, 34, 'goleiro'), J('visitante-2', 100, 2, 'zagueiro')];
const LONGE_VISITANTE = [J('casa-1', 1, 34, 'goleiro'), J('casa-2', 5, 2, 'zagueiro')];

// ------------------------------------------------------------------ gol contra

test('riscoGolContra: passe cuja linha entra no proprio gol tem risco; passe lateral ou para frente, nao (casa e visitante)', () => {
  // Caso da seed 3: (16,49) -> (7,39) segue para a boca do gol de casa.
  assert.ok(riscoGolContra('casa', { x: 16, y: 49 }, { x: 7, y: 39 }) > 0);
  assert.ok(riscoGolContra('casa', { x: 20, y: 34 }, { x: 8, y: 34 }) >= 0.8);
  assert.equal(riscoGolContra('casa', { x: 20, y: 34 }, { x: 40, y: 34 }), 0);
  assert.equal(riscoGolContra('casa', { x: 20, y: 10 }, { x: 20, y: 25 }), 0);
  // Espelhado: o visitante defende o gol em x = 105.
  assert.ok(riscoGolContra('visitante', { x: 89, y: 19 }, { x: 98, y: 29 }) > 0);
  assert.ok(riscoGolContra('visitante', { x: 85, y: 34 }, { x: 97, y: 34 }) >= 0.8);
  assert.equal(riscoGolContra('visitante', { x: 85, y: 34 }, { x: 65, y: 34 }), 0);
});

test('riscoGolContra: bola que ja esta na linha do gol conta se estiver na boca (caso da seed 12)', () => {
  assert.ok(riscoGolContra('visitante', { x: 99, y: 47 }, { x: 105, y: 37 }) > 0);
  assert.equal(riscoGolContra('visitante', { x: 100, y: 60 }, { x: 105, y: 62 }), 0);
});

test('pontuarPasses pune o passe recuado para a boca do gol: o companheiro a frente passa a ser o melhor', () => {
  const portador = J('casa-5', 16, 40, 'zagueiro');
  const atras = J('casa-4', 8, 36, 'zagueiro');
  const frente = J('casa-8', 26, 52);
  const ops = pontuarPasses(entrada({ portador, companheiros: [atras, frente], adversarios: LONGE_CASA }));
  assert.equal(ops[0].para, 'casa-8');
  const a = ops.find((o) => o.para === 'casa-4');
  assert.ok(ops[0].pontuacao - a.pontuacao > 1, `diferenca ${ops[0].pontuacao - a.pontuacao}`);
});

test('pontuarPasses: passe recuado para o lado do gol pontua menos que o mesmo passe lateral (visitante, espelhado)', () => {
  const portador = J('visitante-5', 85, 40, 'zagueiro');
  const recuado = J('visitante-4', 97, 36, 'zagueiro');
  const lateral = J('visitante-3', 85, 60, 'zagueiro');
  const ops = pontuarPasses(entrada({ time: 'visitante', portador, companheiros: [recuado, lateral], adversarios: LONGE_VISITANTE }));
  assert.equal(ops[0].para, 'visitante-3');
  assert.ok(ops.find((o) => o.para === 'visitante-4').pontuacao < ops[0].pontuacao - 1);
});

// ------------------------------------------------------------------ sem perseguidor

test('faltaPerseguidor: 0 quando o destinatario chega antes da bola, cresce quando chega tarde e satura em 1', () => {
  const origem = { x: 40, y: 34 };
  const alvo = { x: 55, y: 34 };
  assert.equal(faltaPerseguidor('passeCurto', origem, alvo, J('casa-8', 55, 34)), 0);
  const longe = faltaPerseguidor('passeCurto', origem, alvo, J('casa-8', 55, 50));
  const muitoLonge = faltaPerseguidor('passeCurto', origem, alvo, J('casa-8', 55, 66));
  assert.ok(longe > 0 && longe < 1, `longe ${longe}`);
  assert.equal(muitoLonge, 1);
  assert.ok(FOLGA_PERSEGUIDOR > 0);
});

test('faltaPerseguidor: destinatario correndo para longe da mira nao alcanca o lancamento', () => {
  const origem = { x: 30, y: 34 };
  const alvo = { x: 68, y: 34 };
  const parado = faltaPerseguidor('lancamento', origem, alvo, J('casa-9', 68, 34));
  const fugindo = faltaPerseguidor('lancamento', origem, alvo, J('casa-9', 68, 60, 'atacante', 0, 8));
  assert.equal(parado, 0);
  assert.ok(fugindo > 0.5, `fugindo ${fugindo}`);
});

test('pontuarPasses: passe curto que o destinatario so alcanca tarde perde PESO_SEM_PERSEGUIDOR vezes a falta, contra o mesmo passe com ele na mira', () => {
  const portador = J('casa-8', 30, 34);
  // Passa por perto, ele vem correndo em diagonal, depois da mira, e chega depois da bola.
  const correndo = J('casa-9', 40, 43, 'atacante', -8.5, -8.5);
  const tarde = pontuarPasses(entrada({ portador, companheiros: [correndo], adversarios: LONGE_CASA }))[0];
  const falta = faltaPerseguidor(tarde.toque, { x: 30, y: 34 }, tarde.alvo, correndo);
  assert.ok(falta > 0.3, `falta ${falta}`);
  // Mesma mira, mas com o destinatario ja nela e parado: sem penalidade.
  const nela = pontuarPasses(
    entrada({ portador, companheiros: [J('casa-9', tarde.alvo.x, tarde.alvo.y, 'atacante')], adversarios: LONGE_CASA }),
  )[0];
  assert.deepEqual(nela.alvo, tarde.alvo);
  assert.ok(Math.abs(nela.pontuacao - tarde.pontuacao - PESO_SEM_PERSEGUIDOR * falta) < 1e-9);
});

// ------------------------------------------------------------------ partidas

test('partidas (12 seeds, 300 s, 4-3-3 x 4-4-2): soma de no maximo 1 gol logo depois de passe errado do proprio time (gol sofrido) e nenhum gol sem autor (D22)', () => {
  const semAutor = [];
  const aposPasseErrado = [];
  for (let seed = 1; seed <= 12; seed++) {
    const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed, duracao: 300 });
    sim.avancar(300);
    const ev = sim.eventos();
    ev.forEach((e, i) => {
      if (e.tipo !== 'gol') return;
      if (e.de === null) semAutor.push(`seed ${seed} t=${e.t}`);
      for (let j = i - 1; j >= 0; j--) {
        if (['passe', 'chute', 'recuperacao', 'desarme'].includes(ev[j].tipo)) {
          if (ev[j].tipo === 'passe' && ev[j].resultado === 'errado' && ev[j].time !== e.time) {
            aposPasseErrado.push(`seed ${seed} t=${e.t} (passe errado de t=${ev[j].t})`);
          }
          break;
        }
      }
    });
  }
  assert.deepEqual(semAutor, [], `gols sem autor (gol contra): ${semAutor.join('; ')}`);
  assert.ok(
    aposPasseErrado.length <= 1,
    `${aposPasseErrado.length} gols logo depois de passe errado (maximo 1): ${aposPasseErrado.join('; ')}`,
  );
});
