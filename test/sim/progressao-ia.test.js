import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { alvoDeConducao, pontuarPasses } from '../../src/sim/ia/com-bola.js';
import {
  AVANCO_POSICAO,
  POSSE_MAX_POR_PROGRESSAO,
  POSSE_MIN,
  alvoAdiantado,
  bonusConducao,
  bonusPasse,
  progressaoDoTime,
  tetoDePosse,
} from '../../src/sim/ia/progressao.js';
import { alvoAteALinha } from '../../src/sim/ia/posicionamento.js';
import { DIST_LINHA_EXTRA, DIST_LINHA_MAX, FOLGA_PORTADOR, FOLGA_PORTADOR_MENOS, escolherCorredor } from '../../src/sim/ia/quebra-linha.js';
import { xAtaque } from '../../src/sim/regras.js';
import { somarProgressao } from '../fixtures/progressao.js';

/** B42 (D40, D44): progressão do time na IA. */

/** Hash (SHA-256) do histórico e dos eventos da seed 42 (4-3-3 x 4-4-2, 300 s) medido no commit anterior à B42. */
const HASH_SEED_42 = '1781931e349deb718f423f22f3dec98df40c2b0b4c1027a71a0a2c36fa5b56c6';

function hashPartida(casa) {
  const sim = criarSimulacao({ casa, visitante: criarEsquema('4-4-2'), cenario: 'partida', seed: 42, duracao: 300 });
  while (!sim.terminou()) sim.passo();
  return createHash('sha256').update(JSON.stringify(sim.historico())).update(JSON.stringify(sim.eventos())).digest('hex');
}

const J = (id, x, y, funcao = 'meia') => ({ id, num: Number(id.split('-')[1]), funcao, x, y, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5 });

// ------------------------------------------------------------ determinismo

test('progressao 0: o histórico e os eventos da seed 42 são idênticos aos de antes da tarefa', () => {
  const casa = criarEsquema('4-3-3');
  assert.equal(casa.time.progressao, 0);
  assert.equal(hashPartida(casa), HASH_SEED_42);
});

test('esquema sem time.progressao (antigo) joga igual a progressao 0', () => {
  const casa = criarEsquema('4-3-3');
  delete casa.time.progressao;
  assert.equal(hashPartida(casa), HASH_SEED_42);
});

test('progressaoDoTime: ausente, inválida ou fora da faixa vale 0 ou o limite', () => {
  assert.equal(progressaoDoTime({ time: {} }), 0);
  assert.equal(progressaoDoTime({ time: { progressao: NaN } }), 0);
  assert.equal(progressaoDoTime({ time: { progressao: 0.4 } }), 0.4);
  assert.equal(progressaoDoTime({ time: { progressao: 7 } }), 1);
  assert.equal(progressaoDoTime({ time: { progressao: -1 } }), 0);
});

// ------------------------------------------------------------ passe

/** Portador em (40, 34); o 7 está 12 m à frente, o 9 está 12 m ao lado e tem seta peso 2. */
function entradaPasse(progressao) {
  const portador = J('casa-8', 40, 34);
  const esquema = structuredClone(criarEsquema('4-3-3').jogadores.find((j) => j.id === 8));
  esquema.passes = [{ para: 9, peso: 2 }];
  const longe = [J('visitante-1', 104, 34, 'goleiro'), J('visitante-2', 100, 2, 'zagueiro'), J('visitante-3', 100, 66, 'zagueiro')];
  return { time: 'casa', portador, esquema, companheiros: [J('casa-7', 52, 34), J('casa-9', 40, 46)], adversarios: longe, progressao };
}

test('passe: com progressao 1 o passe para frente vence o lateral de pontuação um pouco maior que com 0 perderia', () => {
  const sem = pontuarPasses(entradaPasse(0));
  assert.equal(sem[0].para, 'casa-9', 'com 0 o lateral (seta peso 2) vence');
  const margem = sem[0].pontuacao - sem[1].pontuacao;
  assert.ok(margem > 0 && margem < 0.5, `margem de ${margem} com 0`);
  const com = pontuarPasses(entradaPasse(1));
  assert.equal(com[0].para, 'casa-7', 'com 1 o passe que ganha terreno vence');
  // O lateral não ganha nada: o bônus é só do passe para frente.
  assert.ok(Math.abs(com.find((o) => o.para === 'casa-9').pontuacao - sem.find((o) => o.para === 'casa-9').pontuacao) < 1e-12);
});

test('passe: o bônus cresce com a progressão e a entrada sem progressao vale 0', () => {
  const nota = (e) => pontuarPasses(e).find((o) => o.para === 'casa-7').pontuacao;
  const semCampo = entradaPasse(0);
  delete semCampo.progressao;
  assert.equal(nota(semCampo), nota(entradaPasse(0)));
  assert.ok(nota(entradaPasse(0.5)) > nota(entradaPasse(0)));
  assert.ok(nota(entradaPasse(1)) > nota(entradaPasse(0.5)));
});

test('bonusPasse: zero com progressao 0, sem avanço ou para trás; cresce com o avanço até o máximo', () => {
  assert.equal(bonusPasse(0, 20), 0);
  assert.equal(bonusPasse(1, 0), 0);
  assert.equal(bonusPasse(1, -10), 0);
  assert.ok(bonusPasse(1, 10) < bonusPasse(1, 20));
  assert.equal(bonusPasse(1, 30), bonusPasse(1, 60));
  assert.ok(Math.abs(bonusPasse(0.5, 15) - bonusPasse(1, 15) / 2) < 1e-12);
});

// ------------------------------------------------------------ condução

test('condução: com progressao 1 prefere avançar onde com 0 saía de lado', () => {
  const portador = J('casa-8', 40, 34);
  const adversarios = [J('visitante-1', 104, 34, 'goleiro'), J('visitante-2', 100, 2, 'zagueiro'), J('visitante-3', 100, 66, 'zagueiro'), J('visitante-4', 46, 34)];
  const avanco = (p) => alvoDeConducao('casa', portador, adversarios, p).x - portador.x;
  assert.ok(Math.abs(avanco(0)) < 1e-9, `com 0 saía de lado (avanço ${avanco(0)})`);
  assert.ok(avanco(1) > 2, `com 1 avança ${avanco(1)} m`);
  assert.equal(alvoDeConducao('casa', portador, adversarios).x, alvoDeConducao('casa', portador, adversarios, 0).x);
});

test('bonusConducao: zero com 0; passo para frente ganha, para trás perde, lateral não muda', () => {
  assert.equal(bonusConducao(0, 5), 0);
  assert.ok(bonusConducao(1, 5) > 0);
  assert.ok(bonusConducao(1, -5) < 0);
  assert.equal(bonusConducao(1, 0), 0);
  assert.ok(bonusConducao(1, 5) > bonusConducao(0.5, 5));
});

// ------------------------------------------------------------ posicionamento

test('alvoAdiantado: anda AVANCO_POSICAO·p rumo ao gol, nos dois times; com 0 devolve o mesmo alvo', () => {
  const casa = { x: 60, y: 20 };
  assert.equal(alvoAdiantado(casa, 'casa', 0), casa);
  assert.deepEqual(alvoAdiantado(casa, 'casa', 1), { x: 60 + AVANCO_POSICAO, y: 20 });
  assert.deepEqual(alvoAdiantado(casa, 'casa', 0.5), { x: 60 + AVANCO_POSICAO / 2, y: 20 });
  const visitante = { x: 45, y: 20 };
  assert.deepEqual(alvoAdiantado(visitante, 'visitante', 1), { x: 45 - AVANCO_POSICAO, y: 20 });
  assert.deepEqual(alvoAdiantado({ x: 103, y: 5 }, 'casa', 1), { x: CAMPO.comprimento, y: 5 });
});

test('alvoAdiantado + linha de impedimento (D38): o alvo adiantado nunca passa de 0,5 m antes da linha', () => {
  for (const time of ['casa', 'visitante']) {
    for (const linha of [55, 70, 90]) {
      for (const r of [40, 60, 69, 80, 95]) {
        const x = time === 'casa' ? r : CAMPO.comprimento - r;
        const alvo = alvoAteALinha(alvoAdiantado({ x, y: 30 }, time, 1), time, linha);
        // Fica atrás da linha, salvo o próprio campo (até o meio-campo), onde a D38 não limita.
        assert.ok(xAtaque(time, alvo.x) <= Math.max(linha - 0.5, CAMPO.comprimento / 2) + 1e-9, `${time} linha ${linha} r ${r}: ${xAtaque(time, alvo.x)}`);
      }
    }
  }
});

// ------------------------------------------------------------ corrida (D39, B41)

/** Portador livre em (60, 34); linha de impedimento em 75 (penúltimo adversário); atacante a `falta` m da linha. */
function cenaCorrida(falta, adversarioPerto = null) {
  const portador = J('casa-8', 60, 34);
  const atacante = J('casa-9', 75 - falta, 20, 'atacante');
  const adversarios = [J('visitante-1', 100, 34, 'goleiro'), J('visitante-2', 75, 34), J('visitante-3', 75, 10), J('visitante-4', 74, 60), ...Array.from({ length: 7 }, (_, i) => J(`visitante-${5 + i}`, 50 - 3 * i, 4 + 9 * i))];
  if (adversarioPerto) adversarios.push(adversarioPerto);
  return { time: 'casa', portador, companheiros: [atacante], adversarios, linha: 75 };
}

test('corrida: com progressao 1 o atacante parte de mais longe da linha (até DIST_LINHA_MAX + EXTRA); com 0 não', () => {
  const falta = DIST_LINHA_MAX + 2;
  assert.ok(falta <= DIST_LINHA_MAX + DIST_LINHA_EXTRA);
  assert.equal(escolherCorredor(cenaCorrida(falta)), null);
  assert.equal(escolherCorredor({ ...cenaCorrida(falta), progressao: 0 }), null);
  const r = escolherCorredor({ ...cenaCorrida(falta), progressao: 1 });
  assert.ok(r && r.id === 'casa-9', 'com 1 ele corre');
  // Meio do caminho: a distância máxima cresce linear com a progressão.
  assert.equal(escolherCorredor({ ...cenaCorrida(DIST_LINHA_MAX + DIST_LINHA_EXTRA / 2 + 0.2), progressao: 0.5 }), null);
  assert.ok(escolherCorredor({ ...cenaCorrida(DIST_LINHA_MAX + DIST_LINHA_EXTRA / 2 - 0.2), progressao: 0.5 }));
  // Além do máximo, mesmo com 1, não.
  assert.equal(escolherCorredor({ ...cenaCorrida(DIST_LINHA_MAX + DIST_LINHA_EXTRA + 0.2), progressao: 1 }), null);
});

test('corrida: com progressao 1 o portador aceita adversário a partir de FOLGA_PORTADOR − MENOS; com 0 não', () => {
  const perto = J('visitante-20', 60 - (FOLGA_PORTADOR - FOLGA_PORTADOR_MENOS / 2), 34);
  assert.equal(escolherCorredor(cenaCorrida(1, perto)), null);
  assert.ok(escolherCorredor({ ...cenaCorrida(1, perto), progressao: 1 }));
  // Mais perto que o mínimo com 1: não corre.
  const colado = J('visitante-21', 60 - (FOLGA_PORTADOR - FOLGA_PORTADOR_MENOS) + 0.2, 34);
  assert.equal(escolherCorredor({ ...cenaCorrida(1, colado), progressao: 1 }), null);
});

test('corrida: sem progressao a escolha é a de antes (mesmo corredor e destino)', () => {
  const a = escolherCorredor(cenaCorrida(1));
  const b = escolherCorredor({ ...cenaCorrida(1), progressao: 0 });
  assert.ok(a);
  assert.deepEqual(a, b);
});

// ------------------------------------------------------------ D44: teto de posse

test('teto de posse (D44): 6 s com progressao 0, 12 s com 1, linear no meio', () => {
  assert.equal(POSSE_MIN, 6);
  assert.equal(POSSE_MAX_POR_PROGRESSAO, 12);
  assert.equal(tetoDePosse(0), 6);
  assert.equal(tetoDePosse(1), 12);
  assert.equal(tetoDePosse(0.5), 9);
  assert.equal(tetoDePosse(0.25), 7.5);
  assert.equal(tetoDePosse(-3), 6, 'abaixo de 0 vale 0');
  assert.equal(tetoDePosse(5), 12, 'acima de 1 vale 1');
});

// ------------------------------------------------------------ partida

test('partida (seeds 1 a 12, 300 s): progressao 1 contra 0 no time da casa sobe a fração de passes para frente e o ganho médio de x em pelo menos 30%', () => {
  const sem = somarProgressao(0);
  const com = somarProgressao(1);
  assert.ok(sem.passes > 100 && com.passes > 100, `passes ${sem.passes} e ${com.passes}`);
  const fracSem = sem.frente / sem.passes;
  const fracCom = com.frente / com.passes;
  const ganhoSem = sem.ganho / sem.passes;
  const ganhoCom = com.ganho / com.passes;
  assert.ok(fracCom >= 1.3 * fracSem, `fração para frente ${fracSem.toFixed(3)} -> ${fracCom.toFixed(3)}`);
  assert.ok(ganhoCom >= 1.3 * ganhoSem, `ganho médio de x ${ganhoSem.toFixed(2)} -> ${ganhoCom.toFixed(2)} m`);
  // D38: o avanço sem a bola respeita a linha de impedimento: os impedimentos apitados não passam do dobro.
  assert.ok(com.impedimentos <= 2 * sem.impedimentos, `impedimentos apitados ${sem.impedimentos} -> ${com.impedimentos}`);
});
