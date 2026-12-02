import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PASSOS_QUADRO,
  MAX_QUADRO_S,
  SEED_PADRAO,
  VELOCIDADES,
  criarControleSim,
  formatarRelogio,
  rotuloFase,
  rotuloVelocidade,
} from '../../src/ui/controle-sim.js';
import { criarSimulacao, DT } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';

/** Controle com a simulação real (4-3-3 contra 4-4-2), seed da prancheta. */
function controle(duracao = 300) {
  const casa = criarEsquema('4-3-3');
  const visitante = criarEsquema('4-4-2');
  let criadas = 0;
  const c = criarControleSim({
    criar: () => {
      criadas++;
      return criarSimulacao({ casa, visitante, cenario: 'partida', seed: SEED_PADRAO, duracao });
    },
  });
  return { c, criadas: () => criadas };
}

/** Controle com simulação falsa que só conta passos. */
function controleFalso(duracaoPassos = Infinity) {
  const sim = {
    passos: 0,
    passo() {
      this.passos++;
    },
    terminou() {
      return this.passos >= duracaoPassos;
    },
    estado() {
      return { t: this.passos * DT };
    },
  };
  return { c: criarControleSim({ criar: () => sim }), sim };
}

test('velocidades oferecidas: 0,5x, 1x, 2x e 4x', () => {
  assert.deepEqual([...VELOCIDADES], [0.5, 1, 2, 4]);
  assert.deepEqual(VELOCIDADES.map(rotuloVelocidade), ['0,5×', '1×', '2×', '4×']);
});

test('começa sem simulação, parado em 1x', () => {
  const { c } = controle();
  assert.equal(c.sim(), null);
  assert.equal(c.estado(), null);
  assert.equal(c.rodando(), false);
  assert.equal(c.velocidade(), 1);
  assert.equal(c.quadro(0.016), 0);
});

test('play cria a simulação e roda; pausa para o relógio; play continua do mesmo ponto', () => {
  const { c, criadas } = controle();
  c.play();
  assert.equal(c.rodando(), true);
  assert.equal(criadas(), 1);
  c.quadro(0.05);
  const t1 = c.estado().t;
  assert.ok(t1 > 0.04 && t1 < 0.06, `t = ${t1}`);
  c.pausa();
  assert.equal(c.rodando(), false);
  assert.equal(c.quadro(0.05), 0);
  assert.equal(c.estado().t, t1);
  c.play();
  assert.equal(criadas(), 1, 'play depois de pausa não recria');
  c.quadro(0.05);
  assert.ok(c.estado().t > t1);
});

test('cada velocidade dá o múltiplo de passos por tempo real (0,5x, 1x, 2x, 4x)', () => {
  for (const v of VELOCIDADES) {
    const { c, sim } = controleFalso();
    c.definirVelocidade(v);
    c.play();
    // 60 quadros de 1/60 s = 1 s real.
    for (let i = 0; i < 60; i++) c.quadro(1 / 60);
    assert.ok(Math.abs(sim.passos - 60 * v) <= 1, `${v}x: ${sim.passos} passos`);
  }
});

test('o tempo que sobra do quadro fica no acumulador (quadros curtos não perdem tempo)', () => {
  const { c, sim } = controleFalso();
  c.play();
  for (let i = 0; i < 100; i++) c.quadro(DT / 4);
  assert.ok(Math.abs(sim.passos - 25) <= 1, `${sim.passos} passos`);
});

test('quadro grande (aba em segundo plano) é limitado, e o excesso não vira salto', () => {
  const { c, sim } = controleFalso();
  c.definirVelocidade(4);
  c.play();
  const n = c.quadro(30);
  assert.ok(n <= Math.ceil((MAX_QUADRO_S * 4) / DT) && n <= MAX_PASSOS_QUADRO);
  assert.equal(sim.passos, n);
  // o quadro seguinte é normal
  assert.ok(c.quadro(1 / 60) <= 5);
});

test('tempo real inválido (NaN, negativo) não avança nada', () => {
  const { c, sim } = controleFalso();
  c.play();
  for (const dt of [NaN, -1, Infinity * 0]) assert.equal(c.quadro(dt), 0);
  assert.equal(sim.passos, 0);
});

test('velocidade inválida lança RangeError e mantém a anterior', () => {
  const { c } = controle();
  c.definirVelocidade(2);
  assert.throws(() => c.definirVelocidade(3), RangeError);
  assert.throws(() => c.definirVelocidade(NaN), RangeError);
  assert.equal(c.velocidade(), 2);
});

test('a velocidade vale para a partida em andamento, sem reiniciar', () => {
  const { c, sim } = controleFalso();
  c.play();
  c.quadro(0.05);
  const antes = sim.passos;
  c.definirVelocidade(4);
  c.quadro(0.05);
  assert.ok(sim.passos - antes >= 3 * antes - 1);
});

test('reiniciar volta a t = 0, parado, com a mesma seed: repete a jogada passo a passo', () => {
  const { c } = controle();
  c.play();
  while (c.estado().t < 20) c.quadro(0.1);
  const primeira = c.sim().historico().length;
  assert.ok(primeira > 100);
  const eventos1 = JSON.stringify(c.sim().eventos());
  const estado1 = JSON.stringify(c.estado());

  c.reiniciar();
  assert.equal(c.rodando(), false);
  assert.equal(c.estado().t, 0);
  assert.equal(c.estado().placar.casa + c.estado().placar.visitante, 0);

  c.play();
  while (c.estado().t < 20) c.quadro(0.1);
  assert.equal(JSON.stringify(c.estado()), estado1, 'mesmo estado no mesmo instante');
  assert.equal(JSON.stringify(c.sim().eventos()), eventos1, 'mesmos eventos');
});

test('a jogada não depende do ritmo dos quadros nem da velocidade', () => {
  const rodar = (velocidade, dtQuadro) => {
    const { c } = controle();
    c.definirVelocidade(velocidade);
    c.play();
    while (c.sim().estado().t < 10 - 1e-9) c.quadro(dtQuadro);
    // Chega exatamente em 10 s com o passo da física, qualquer que seja o ritmo.
    c.pausa();
    const sim = c.sim();
    while (sim.estado().t < 10 - 1e-9) sim.passo();
    return JSON.stringify(sim.estado());
  };
  const a = rodar(1, 1 / 60);
  assert.equal(rodar(4, 1 / 30), a);
  assert.equal(rodar(0.5, 1 / 144), a);
});

test('chegando ao fim a simulação para; play recomeça do zero', () => {
  const { c, criadas } = controle(2);
  c.play();
  for (let i = 0; i < 50 && c.rodando(); i++) c.quadro(0.1);
  assert.equal(c.rodando(), false);
  assert.equal(c.sim().terminou(), true);
  assert.equal(c.estado().fase, 'fim');
  assert.equal(c.estado().t, 2);
  c.play();
  assert.equal(criadas(), 2);
  assert.equal(c.estado().t, 0);
  assert.equal(c.rodando(), true);
});

test('parar descarta a simulação (volta à prancheta); reiniciar sem simulação cria uma parada', () => {
  const { c } = controle();
  c.play();
  c.quadro(0.05);
  c.parar();
  assert.equal(c.sim(), null);
  assert.equal(c.rodando(), false);
  c.reiniciar();
  assert.equal(c.estado().t, 0);
  assert.equal(c.rodando(), false);
});

test('se o simulador recusa os esquemas, play lança e nada fica rodando', () => {
  const c = criarControleSim({
    criar: () => criarSimulacao({ casa: { nome: 'x' }, visitante: criarEsquema('4-4-2') }),
  });
  assert.throws(() => c.play(), /inválido/);
  assert.equal(c.rodando(), false);
  assert.equal(c.sim(), null);
});

test('relógio mm:ss: arredonda para baixo e aguenta valores estranhos', () => {
  assert.equal(formatarRelogio(0), '00:00');
  assert.equal(formatarRelogio(0.99), '00:00');
  assert.equal(formatarRelogio(1), '00:01');
  assert.equal(formatarRelogio(59.9), '00:59');
  assert.equal(formatarRelogio(60), '01:00');
  assert.equal(formatarRelogio(300), '05:00');
  assert.equal(formatarRelogio(5400), '90:00');
  // 0,1 * 10 acumulado em ponto flutuante não pode pular um segundo
  let t = 0;
  for (let i = 0; i < 30; i++) t += 0.1;
  assert.equal(formatarRelogio(t), '00:03');
  for (const ruim of [-5, NaN, Infinity, undefined]) assert.equal(formatarRelogio(ruim), '00:00');
});

test('rótulos de fase: avisos curtos, vazio para o jogo normal e fases desconhecidas', () => {
  assert.equal(rotuloFase('gol'), 'Gol!');
  assert.equal(rotuloFase('fim'), 'Fim de jogo');
  assert.equal(rotuloFase('escanteio'), 'Escanteio');
  for (const f of ['jogo', 'saida', 'toString', '', 'xyz']) assert.equal(rotuloFase(f), '');
});
