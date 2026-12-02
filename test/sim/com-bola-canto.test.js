import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import {
  DESLOC_MIN_CONDUCAO,
  LIMIAR_PASSE,
  VELOCIDADE_PARADO,
  alvoDeConducao,
  decidirComBola,
  pontuarPasses,
} from '../../src/sim/ia/com-bola.js';

/** B20: portador não trava no canto nem parado com a bola. */

function J(id, x, y, funcao = 'meia') {
  return { id, num: Number(id.split('-')[1]), funcao, x, y, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5 };
}

function entrada({ time, portador, companheiros, adversarios, ...resto }) {
  const esquema = structuredClone(criarEsquema('4-3-3').jogadores.find((j) => j.id === portador.num));
  esquema.passes = [];
  // Sem seta do técnico: só o risco, a progressão e a distância pontuam.
  return { time, portador, esquema, companheiros, adversarios, ...resto };
}

/** Casa na quina do campo adversário (104, 67): companheiros longe e marcados, nenhum passe acima do limiar. */
function cantoSemOpcaoBoa(time = 'casa') {
  const pos = (x, y) => (time === 'casa' ? { x, y } : { x: 105 - x, y: 68 - y });
  const p = pos(104, 67);
  const portador = J(`${time}-9`, p.x, p.y, 'atacante');
  const q = (id, x, y, f) => {
    const o = pos(x, y);
    return J(`${time}-${id}`, o.x, o.y, f);
  };
  const companheiros = [q(7, 70, 50), q(8, 60, 30), q(10, 80, 20), q(5, 40, 34, 'zagueiro')];
  const outro = time === 'casa' ? 'visitante' : 'casa';
  const a = (id, x, y, f) => {
    const o = pos(x, y);
    return J(`${outro}-${id}`, o.x, o.y, f);
  };
  // Marcadores colados nos companheiros: todo passe tem risco alto.
  const adversarios = [
    a(1, 104, 34, 'goleiro'),
    a(2, 70, 51, 'zagueiro'),
    a(3, 61, 31, 'zagueiro'),
    a(4, 79, 21, 'zagueiro'),
    a(6, 41, 35, 'volante'),
  ];
  return { entrada: entrada({ time, portador, companheiros, adversarios }) };
}

for (const time of ['casa', 'visitante']) {
  test(`canto sem opcao boa (${time}): nenhum passe passa do limiar, mas o portador passa em vez de conduzir para o canto`, () => {
    const { entrada: ent } = cantoSemOpcaoBoa(time);
    const ops = pontuarPasses(ent);
    assert.ok(ops.length > 0, 'ha companheiros para passar');
    assert.ok(ops[0].pontuacao < LIMIAR_PASSE, `melhor pontuacao ${ops[0].pontuacao} deveria estar abaixo do limiar`);
    const d = decidirComBola(ent);
    assert.equal(d.tipo, 'passe');
    assert.equal(d.opcao.para, ops[0].para, 'passa para o melhor');
  });

  test(`alvoDeConducao (${time}): na quina do campo o alvo sai do canto (deslocamento minimo)`, () => {
    const { entrada: ent } = cantoSemOpcaoBoa(time);
    const alvo = alvoDeConducao(time, ent.portador, ent.adversarios);
    const d = Math.hypot(alvo.x - ent.portador.x, alvo.y - ent.portador.y);
    assert.ok(d >= DESLOC_MIN_CONDUCAO, `alvo a ${d} m do portador`);
  });
}

test('canto sem ninguem para passar (todos impedidos ou sem companheiros): conduz para fora do canto, nao fica parado', () => {
  const { entrada: ent } = cantoSemOpcaoBoa('casa');
  const sozinho = { ...ent, companheiros: [] };
  const d = decidirComBola(sozinho);
  assert.equal(d.tipo, 'conduzir');
  assert.ok(Math.hypot(d.alvo.x - ent.portador.x, d.alvo.y - ent.portador.y) >= DESLOC_MIN_CONDUCAO);
});

/** Portador no meio-campo com espaco para conduzir; os companheiros estao atras e marcados (nenhum passe acima do limiar). */
function meioCampoSemOpcaoBoa() {
  const portador = J('casa-8', 60, 34);
  const companheiros = [J('casa-5', 40, 34, 'zagueiro'), J('casa-4', 42, 12, 'zagueiro'), J('casa-3', 42, 56, 'zagueiro')];
  const adversarios = [
    J('visitante-1', 104, 34, 'goleiro'),
    J('visitante-2', 41, 35, 'volante'),
    J('visitante-3', 43, 13, 'volante'),
    J('visitante-4', 43, 57, 'volante'),
  ];
  return entrada({ time: 'casa', portador, companheiros, adversarios });
}

test('fora do canto, com espaco para conduzir, o portador continua conduzindo (sem passe acima do limiar)', () => {
  const ent = meioCampoSemOpcaoBoa();
  assert.ok(pontuarPasses(ent)[0].pontuacao < LIMIAR_PASSE);
  assert.equal(decidirComBola(ent).tipo, 'conduzir');
});

test('semProgresso: portador parado passa para o melhor mesmo abaixo do limiar; sem o aviso, conduz', () => {
  const ent = meioCampoSemOpcaoBoa();
  const ops = pontuarPasses(ent);
  assert.ok(ops[0].pontuacao < LIMIAR_PASSE, `melhor pontuacao ${ops[0].pontuacao}`);
  assert.equal(decidirComBola(ent).tipo, 'conduzir');
  const d = decidirComBola({ ...ent, semProgresso: true });
  assert.equal(d.tipo, 'passe');
  assert.equal(d.opcao.para, ops[0].para);
  // Sem companheiros não há o que passar: segue conduzindo.
  assert.equal(decidirComBola({ ...ent, companheiros: [], semProgresso: true }).tipo, 'conduzir');
});

/** Maior tempo (s) seguido em que o mesmo portador fica com a bola abaixo de VELOCIDADE_PARADO. */
function maiorTempoParado(historico) {
  let maior = 0;
  let ini = null;
  let dono = null;
  for (const e of historico) {
    const j = e.bola.dono ? e.jogadores.find((x) => x.id === e.bola.dono) : null;
    // B27: só com a bola em jogo; a pausa de reposição (o escanteio espera o posicionamento, até 12 s) não conta.
    const parado = e.fase === 'jogo' && j !== null && Math.hypot(j.vx, j.vy) < VELOCIDADE_PARADO;
    if (parado && e.bola.dono === dono && ini !== null) maior = Math.max(maior, e.t - ini);
    else ini = parado ? e.t : null;
    dono = e.bola.dono;
  }
  return maior;
}

test('prova (seed 4): posse 4-3-3 x pressao alta 4-4-2 com pressao 0,8, 300 s: nenhum portador fica mais de 3 s parado com a bola', () => {
  const visitante = ESQUEMAS_PRONTOS.pressaoAlta442();
  visitante.time.pressao = 0.8;
  const sim = criarSimulacao({ casa: ESQUEMAS_PRONTOS.posse433(), visitante, seed: 4, duracao: 300 });
  while (!sim.terminou()) sim.passo();
  const parado = maiorTempoParado(sim.historico());
  assert.ok(parado <= 3, `portador ficou ${parado} s parado com a bola`);
});

test('prova (seeds 1, 3 e 7, mesmo confronto): ninguem passa de 3 s parado com a bola (canto e companheiro na frente)', () => {
  for (const seed of [1, 3, 7]) {
    const visitante = ESQUEMAS_PRONTOS.pressaoAlta442();
    visitante.time.pressao = 0.8;
    const sim = criarSimulacao({ casa: ESQUEMAS_PRONTOS.posse433(), visitante, seed, duracao: 300 });
    while (!sim.terminou()) sim.passo();
    const parado = maiorTempoParado(sim.historico());
    assert.ok(parado <= 3, `seed ${seed}: portador ficou ${parado} s parado com a bola`);
  }
});
