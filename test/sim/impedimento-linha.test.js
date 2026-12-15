import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLGA_IMPEDIMENTO,
  RECUO_VOLTA,
  alvoAteALinha,
  alvoDeVolta,
  alvosDoTime,
  jogadoresDeSaida,
  linhaDeImpedimento,
} from '../../src/sim/ia/posicionamento.js';
import { estaImpedido, xAtaque } from '../../src/sim/regras.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';
import { somarImpedimento } from '../fixtures/impedimento.js';

/** B40 (D38): atacantes seguram a linha de impedimento. */

const L = CAMPO.comprimento;

/** Onze adversários (no eixo da casa atacando para +x): o último a 100 m, o penúltimo em `penultimo`, o resto atrás dele. */
const defesa = (penultimo) => [{ x: 100 }, { x: penultimo }, ...Array.from({ length: 9 }, (_, i) => ({ x: penultimo - 5 - i }))];
const espelhar = (adversarios) => adversarios.map((j) => ({ x: L - j.x }));

// ---------------------------------------------------------------- linha

test('linhaDeImpedimento: a mais adiantada entre o penúltimo adversário, a bola e o meio-campo', () => {
  assert.equal(linhaDeImpedimento('casa', { x: 40 }, defesa(75)), 75);
  assert.equal(linhaDeImpedimento('casa', { x: 80 }, defesa(75)), 80, 'a bola passou do penúltimo');
  assert.equal(linhaDeImpedimento('casa', { x: 20 }, defesa(40)), L / 2, 'nunca antes do meio-campo');
  assert.equal(linhaDeImpedimento('casa', { x: 40 }, defesa(75).reverse()), 75, 'a ordem da lista não importa');
  assert.equal(linhaDeImpedimento('visitante', { x: L - 40 }, espelhar(defesa(75))), 75, 'o visitante ataca para x menor');
  assert.equal(linhaDeImpedimento('casa', { x: 40 }, [{ x: 90 }]), Infinity, 'sem dois adversários ninguém fica impedido');
});

test('linhaDeImpedimento: é o limite de estaImpedido (regras.js)', () => {
  const adv = defesa(75);
  for (const bolaX of [30, 60, 78]) {
    const linha = linhaDeImpedimento('casa', { x: bolaX }, adv);
    assert.equal(estaImpedido('casa', { x: bolaX }, { x: linha + 0.01 }, adv), linha > L / 2 && linha + 0.01 > bolaX);
    assert.equal(estaImpedido('casa', { x: bolaX }, { x: linha }, adv), false);
  }
});

// ---------------------------------------------------------------- alvo

test('alvoAteALinha: alvo além da linha vai para 0,5 m antes dela (só o x muda), nos dois times', () => {
  assert.equal(FOLGA_IMPEDIMENTO, 0.5);
  assert.deepEqual(alvoAteALinha({ x: 90, y: 20 }, 'casa', 75), { x: 74.5, y: 20 });
  assert.deepEqual(alvoAteALinha({ x: L - 90, y: 20 }, 'visitante', 75), { x: L - 74.5, y: 20 });
});

test('alvoAteALinha: alvo antes da folga, atrás da bola ou no próprio campo não muda', () => {
  const alvo = { x: 70, y: 10 };
  assert.equal(alvoAteALinha(alvo, 'casa', 75), alvo, 'antes da linha');
  assert.equal(alvoAteALinha({ x: 74.5, y: 10 }, 'casa', 75).x, 74.5, 'exatamente na folga');
  const proprio = { x: 40, y: 10 };
  assert.equal(alvoAteALinha(proprio, 'casa', L / 2), proprio, 'no próprio campo');
  assert.equal(alvoAteALinha({ x: 52, y: 5 }, 'casa', L / 2).x, 52, 'antes da folga com a linha no meio-campo');
  assert.equal(alvoAteALinha({ x: 10, y: 5 }, 'casa', L / 2).x, 10);
  // Linha em Infinity (menos de 2 adversários): nada limita.
  assert.equal(alvoAteALinha({ x: 100, y: 5 }, 'casa', Infinity).x, 100);
});

test('alvoAteALinha: a bola à frente do penúltimo adversário puxa a linha (o alvo vai para 0,5 m antes da bola)', () => {
  const linha = linhaDeImpedimento('casa', { x: 70 }, defesa(60));
  assert.equal(linha, 70);
  assert.equal(alvoAteALinha({ x: 72, y: 30 }, 'casa', linha).x, 69.5);
  assert.equal(alvoAteALinha({ x: 65, y: 30 }, 'casa', linha).x, 65, 'atrás da bola não muda');
});

test('alvoAteALinha: com a linha no meio-campo, o alvo no campo adversário vai para 0,5 m antes do meio', () => {
  assert.equal(alvoAteALinha({ x: 80, y: 5 }, 'casa', L / 2).x, L / 2 - 0.5);
});

test('alvoDeVolta: só quem está além do limite corre para trás dele, sem passar do próprio campo', () => {
  const alvo = alvoAteALinha({ x: 90, y: 20 }, 'casa', 75);
  const volta = alvoDeVolta({ x: 80, y: 20 }, alvo, 'casa', 75);
  assert.deepEqual(volta, { x: 74.5 - RECUO_VOLTA, y: 20 });
  assert.equal(alvoDeVolta({ x: 74.5, y: 20 }, alvo, 'casa', 75), null, 'no limite não volta');
  assert.equal(alvoDeVolta({ x: 60, y: 20 }, alvo, 'casa', 75), null, 'antes do limite segue o alvo');
  assert.equal(alvoDeVolta({ x: 50, y: 20 }, alvo, 'casa', 40), null, 'no próprio campo não volta');
  const v = alvoDeVolta({ x: L - 80, y: 20 }, alvoAteALinha({ x: L - 90, y: 20 }, 'visitante', 75), 'visitante', 75);
  assert.deepEqual(v, { x: L - (74.5 - RECUO_VOLTA), y: 20 });
});

// ---------------------------------------------------------------- na simulação

/** O time `lado` ataca com um meia seguro em `ponto` (m); o outro defende em linha alta. */
function ataqueComBolaPresa(lado, ponto, seed) {
  const atacante = criarEsquema('4-3-3');
  for (const j of atacante.jogadores) j.atributos.controle = 1;
  const defensor = ESQUEMAS_PRONTOS.pressaoAlta442();
  for (const j of defensor.jogadores) j.atributos.desarme = 0;
  const outro = lado === 'casa' ? 'visitante' : 'casa';
  const { sim, interno } = criarNucleoBolaSolta({ [lado]: atacante, [outro]: defensor, seed, duracao: 60 });
  const id = `${lado}-${atacante.jogadores.find((j) => j.funcao === 'meia').id}`;
  const prender = () => Object.assign(interno.corpo(id), { x: ponto.x, y: ponto.y, vx: 0, vy: 0 });
  prender();
  interno.dominar(id);
  const ticks = [];
  for (let i = 0; i < 20 * 60; i++) {
    prender();
    if (sim.estado().bola.dono === id) interno.dominar(id);
    sim.passo();
    const e = sim.estado();
    // O alvo é decidido a cada 6 passos (10 Hz); depois de 5 s de posse assentada.
    if (i % 6 === 5 && e.t > 5 && e.bola.dono === id) ticks.push(e);
  }
  return { id, atacante, outro, ticks };
}

for (const [lado, ponto] of [['casa', { x: 55, y: 34 }], ['visitante', { x: 50, y: 34 }]]) {
  test(`${lado} com a bola rolando e a posse: sem a bola, o alvo fica a 0,5 m antes da linha; o portador e a foto de ataque não`, () => {
    const { id, atacante, outro, ticks } = ataqueComBolaPresa(lado, ponto, 5);
    const r = (x) => xAtaque(lado, x);
    let conferidos = 0;
    let alemSemLimite = 0;
    let portadorAlemDaLinha = 0;
    for (const e of ticks) {
      const linha = linhaDeImpedimento(lado, e.bola, e.jogadores.filter((j) => j.time === outro));
      const livre = alvosDoTime(atacante, lado, 'ataque', e.bola, true, jogadoresDeSaida(atacante));
      for (const j of e.jogadores.filter((o) => o.time === lado && o.funcao !== 'goleiro')) {
        if (j.id === id) {
          if (r(j.alvo.x) > linha - FOLGA_IMPEDIMENTO + 1e-6) portadorAlemDaLinha++;
          continue;
        }
        if (j.estado !== 'posicionando') continue;
        conferidos++;
        assert.ok(r(j.alvo.x) <= linha - FOLGA_IMPEDIMENTO + 1e-6 || r(j.alvo.x) <= L / 2, `${j.id} t=${e.t}: alvo ${r(j.alvo.x)} além da linha ${linha}`);
        if (r(livre.get(j.num).x) > linha) alemSemLimite++;
      }
    }
    assert.ok(conferidos > 500, `so ${conferidos} alvos conferidos`);
    assert.ok(alemSemLimite > 100, `a foto de ataque só passou da linha ${alemSemLimite} vezes: a prova seria vazia`);
    assert.ok(portadorAlemDaLinha > 0, 'o portador não foi limitado: em algum instante o alvo dele passou da linha');
  });
}

test('bola parada (lateral): o alvo de quem ataca não é puxado para a linha de impedimento', () => {
  const casa = criarEsquema('4-3-3');
  const visitante = ESQUEMAS_PRONTOS.pressaoAlta442();
  const { sim, interno } = criarNucleoBolaSolta({ casa, visitante, seed: 3, duracao: 60 });
  interno.registrarToque('visitante-6');
  Object.assign(interno.bola, { x: 40, y: 67.5, vx: 0, vy: 5 });
  for (let i = 0; i < 120 && sim.estado().fase !== 'lateral'; i++) sim.passo();
  assert.equal(sim.estado().fase, 'lateral');
  sim.avancar(0.3);
  const e = sim.estado();
  assert.equal(e.fase, 'lateral');
  const linha = linhaDeImpedimento('casa', e.bola, e.jogadores.filter((j) => j.time === 'visitante'));
  const alem = e.jogadores.filter((j) => j.time === 'casa' && j.funcao !== 'goleiro' && j.alvo.x > linha - FOLGA_IMPEDIMENTO + 1);
  assert.ok(alem.length >= 2, `só ${alem.length} alvos além da linha ${linha}: com a bola parada ninguém é puxado`);
});

// ---------------------------------------------------------------- partida

// Base medida no HEAD sem a B40 (4-3-3 x 4-4-2, seeds 1 a 12, 300 s, fora das cobranças de lateral, escanteio e tiro de meta):
// 6347 amostras de 0,1 s com a bola no pé de alguém, 309 com um companheiro do portador impedido (4,87%), 0 passes
// com resultado 'impedimento' e 19 finalizações.
const BASE = { amostras: 6347, impedidas: 309, passesImpedidos: 0, chutes: 19 };

test('partida (seeds 1 a 12, 300 s): companheiros impedidos e passes em impedimento caem pelo menos pela metade; finalizações somadas >= 12 (D33)', () => {
  const m = somarImpedimento(1, 12);
  assert.ok(m.amostras > 5000, `so ${m.amostras} amostras`);
  assert.ok(m.impedidas <= BASE.impedidas / 2, `amostras com impedido ${m.impedidas} (base ${BASE.impedidas})`);
  assert.ok(m.impedidas / m.amostras <= BASE.impedidas / BASE.amostras / 2, `fração ${m.impedidas / m.amostras} (base ${BASE.impedidas / BASE.amostras})`);
  assert.ok(m.passesImpedidos <= BASE.passesImpedidos / 2, `passes em impedimento ${m.passesImpedidos} (base ${BASE.passesImpedidos})`);
  assert.ok(m.chutes >= 12, `finalizações ${m.chutes}`);
});
