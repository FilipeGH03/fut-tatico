import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { CAMPO, TOQUES } from '../../src/nucleo/campo.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import {
  LIMIAR_PASSE,
  PASSO_CONDUCAO,
  TEMPO_MIN_POSSE,
  decidirComBola,
  desvioExecucao,
  escolherToque,
  executarToque,
  parametrosAereos,
  pontuarPasses,
  pressaoSobre,
} from '../../src/sim/ia/com-bola.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Jogador parado para as funções puras. */
function J(id, x, y, funcao = 'meia') {
  return { id, num: Number(id.split('-')[1]), funcao, x, y, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5 };
}

/** Entrada de `decidirComBola` com o portador `casa-8` do 4-3-3 padrão. */
function entrada({ portador = J('casa-8', 40, 34), companheiros, adversarios, passes = [], estilo }) {
  const esquema = structuredClone(criarEsquema('4-3-3').jogadores.find((j) => j.id === portador.num));
  esquema.passes = passes;
  if (estilo) esquema.estilo = estilo;
  return { time: 'casa', portador, esquema, companheiros, adversarios };
}

/** Adversários longe da jogada (goleiro no gol, dois zagueiros nos cantos do campo de ataque). */
const LONGE = [J('visitante-1', 104, 34, 'goleiro'), J('visitante-2', 100, 2, 'zagueiro'), J('visitante-3', 100, 66, 'zagueiro')];

// ------------------------------------------------------------------ passe

test('com seta peso 3 e linha livre escolhe esse companheiro (dos dois lados, simetricos)', () => {
  const companheiros = [J('casa-7', 50, 24), J('casa-9', 50, 44)];
  for (const alvo of [7, 9]) {
    const d = decidirComBola(entrada({ companheiros, adversarios: LONGE, passes: [{ para: alvo, peso: 3 }] }));
    assert.equal(d.tipo, 'passe');
    assert.equal(d.opcao.para, `casa-${alvo}`);
    assert.equal(d.opcao.toque, 'passeCurto');
    assert.ok(d.opcao.risco < 0.05, `risco ${d.opcao.risco}`);
  }
});

test('seta pesa: peso 3 vence peso 1 na mesma geometria; sem seta empata', () => {
  const companheiros = [J('casa-7', 50, 24), J('casa-9', 50, 44)];
  const [a, b] = pontuarPasses(entrada({ companheiros, adversarios: LONGE }));
  assert.ok(Math.abs(a.pontuacao - b.pontuacao) < 1e-9);
  const ops = pontuarPasses(
    entrada({ companheiros, adversarios: LONGE, passes: [{ para: 7, peso: 1 }, { para: 9, peso: 3 }] }),
  );
  assert.equal(ops[0].para, 'casa-9');
  assert.ok(ops[0].pontuacao > ops[1].pontuacao);
});

test('com adversario na linha do passe escolhe outro companheiro, mesmo com a seta peso 3', () => {
  const companheiros = [J('casa-7', 50, 24), J('casa-9', 50, 44)];
  const adversarios = [...LONGE, J('visitante-6', 45, 39, 'volante')];
  const e = entrada({ companheiros, adversarios, passes: [{ para: 9, peso: 3 }] });
  const d = decidirComBola(e);
  assert.equal(d.tipo, 'passe');
  assert.equal(d.opcao.para, 'casa-7');
  const ops = pontuarPasses(e);
  const bloqueado = ops.find((o) => o.para === 'casa-9');
  assert.ok(bloqueado.risco > 0.9, `risco ${bloqueado.risco}`);
});

test('companheiro impedido fica de fora das opcoes', () => {
  // casa-10 alem do penultimo adversario (x 90) e da bola, no campo de ataque.
  const companheiros = [J('casa-7', 50, 24), J('casa-10', 95, 34, 'atacante')];
  const adversarios = [J('visitante-1', 104, 34, 'goleiro'), J('visitante-2', 90, 10), J('visitante-3', 80, 60)];
  const ops = pontuarPasses(entrada({ companheiros, adversarios, passes: [{ para: 10, peso: 3 }] }));
  assert.deepEqual(ops.map((o) => o.para), ['casa-7']);
});

test('progressao: com tudo igual, o passe para frente pontua mais que o passe para tras', () => {
  const companheiros = [J('casa-6', 30, 34), J('casa-10', 50, 34)];
  const ops = pontuarPasses(entrada({ companheiros, adversarios: LONGE }));
  assert.equal(ops[0].para, 'casa-10');
});

// ------------------------------------------------------------------ condução

test('sem opcao acima do limiar conduz para o espaco livre', () => {
  const portador = J('casa-8', 40, 34);
  const companheiros = [J('casa-7', 50, 24), J('casa-9', 50, 44)];
  // Linhas de passe fechadas, um adversário à frente e um chegando pela direita (y menor).
  const adversarios = [
    ...LONGE,
    J('visitante-6', 45, 29),
    J('visitante-7', 45, 39),
    J('visitante-8', 46, 34),
    J('visitante-9', 43, 31),
  ];
  const e = entrada({ portador, companheiros, adversarios });
  const ops = pontuarPasses(e);
  assert.ok(ops.every((o) => o.pontuacao < LIMIAR_PASSE), ops.map((o) => o.pontuacao).join(' '));
  const d = decidirComBola(e);
  assert.equal(d.tipo, 'conduzir');
  assert.ok(Math.abs(dist(d.alvo, portador) - PASSO_CONDUCAO) < 1e-9);
  // Vai para o lado livre (esquerda, y maior), longe de quem chega.
  assert.ok(d.alvo.y > portador.y, `alvo ${JSON.stringify(d.alvo)}`);
  const maisPerto = (p) => Math.min(...adversarios.map((a) => dist(a, p)));
  assert.ok(maisPerto(d.alvo) > maisPerto({ x: 45, y: 34 }));
});

test('conducao sem ninguem por perto vai reto para o gol adversario (casa e visitante)', () => {
  const casa = decidirComBola(entrada({ portador: J('casa-8', 40, 34), companheiros: [], adversarios: LONGE }));
  assert.equal(casa.tipo, 'conduzir');
  assert.deepEqual(casa.alvo, { x: 40 + PASSO_CONDUCAO, y: 34 });
  const vis = decidirComBola({
    ...entrada({ portador: J('visitante-8', 60, 34), companheiros: [], adversarios: [J('casa-1', 1, 34, 'goleiro')] }),
    time: 'visitante',
  });
  assert.equal(vis.tipo, 'conduzir');
  assert.deepEqual(vis.alvo, { x: 60 - PASSO_CONDUCAO, y: 34 });
});

test('alvo da conducao fica dentro das linhas (portador no canto)', () => {
  const d = decidirComBola(entrada({ portador: J('casa-8', 104.5, 0.5), companheiros: [], adversarios: [J('visitante-2', 100, 5)] }));
  assert.equal(d.tipo, 'conduzir');
  assert.ok(d.alvo.x >= 1 && d.alvo.x <= CAMPO.comprimento - 1 && d.alvo.y >= 1 && d.alvo.y <= CAMPO.largura - 1);
});

// ------------------------------------------------------------------ chute

test('perto da area com angulo chuta, mirando dentro do gol do lado oposto ao goleiro', () => {
  const companheiros = [J('casa-9', 85, 20)];
  for (const [gy, lado] of [[35, -1], [33, 1]]) {
    const adversarios = [J('visitante-1', 104, gy, 'goleiro'), J('visitante-3', 100, 66)];
    const d = decidirComBola(entrada({ portador: J('casa-8', 90, 34), companheiros, adversarios }));
    assert.equal(d.tipo, 'chute');
    assert.equal(d.alvo.x, CAMPO.comprimento);
    assert.ok(Math.abs(d.alvo.y - 34) < CAMPO.golLargura / 2);
    assert.equal(Math.sign(d.alvo.y - 34), lado);
  }
});

test('sem angulo (junto a linha de fundo), longe do gol ou sendo goleiro nao chuta', () => {
  const companheiros = [J('casa-9', 85, 20)];
  const adversarios = [J('visitante-1', 104, 34, 'goleiro'), J('visitante-3', 100, 66)];
  assert.notEqual(decidirComBola(entrada({ portador: J('casa-8', 103, 12), companheiros, adversarios })).tipo, 'chute');
  assert.notEqual(decidirComBola(entrada({ portador: J('casa-8', 70, 34), companheiros, adversarios })).tipo, 'chute');
  const goleiro = J('casa-1', 90, 34, 'goleiro');
  const e = entrada({ portador: goleiro, companheiros, adversarios });
  assert.notEqual(decidirComBola(e).tipo, 'chute');
});

test('estilo chute alto chuta de mais longe', () => {
  const companheiros = [J('casa-9', 70, 20)];
  const portador = J('casa-8', 79, 34);
  const pouco = { passeCurto: 0.5, lancamento: 0.2, conducao: 0.3, chute: 0 };
  const muito = { passeCurto: 0.1, lancamento: 0.1, conducao: 0, chute: 0.8 };
  assert.notEqual(decidirComBola(entrada({ portador, companheiros, adversarios: LONGE, estilo: pouco })).tipo, 'chute');
  assert.equal(decidirComBola(entrada({ portador, companheiros, adversarios: LONGE, estilo: muito })).tipo, 'chute');
});

// ------------------------------------------------------------------ erro de execução

/** Desvio médio (rad) da direção em n toques com a seed dada. */
function desvioMedio({ atributo, pressao, toque = 'passeCurto', n = 2000, seed = 11 }) {
  const rnd = criarAleatorio(seed);
  const origem = { x: 30, y: 34 };
  const alvo = { x: 50, y: 34 };
  let soma = 0;
  for (let i = 0; i < n; i++) soma += Math.abs(executarToque({ toque, origem, alvo, atributo, pressao }, rnd).direcao);
  return soma / n;
}

test('com seed fixa o erro de execucao cresce com a pressao e cai com o atributo', () => {
  const p0 = desvioMedio({ atributo: 0.5, pressao: 0 });
  const p5 = desvioMedio({ atributo: 0.5, pressao: 0.5 });
  const p1 = desvioMedio({ atributo: 0.5, pressao: 1 });
  assert.ok(p0 < p5 && p5 < p1, `${p0} ${p5} ${p1}`);
  const a2 = desvioMedio({ atributo: 0.2, pressao: 0.5 });
  const a9 = desvioMedio({ atributo: 0.9, pressao: 0.5 });
  assert.ok(a9 < a2, `${a9} ${a2}`);
  // Chute com finalização: mesma regra.
  assert.ok(desvioMedio({ toque: 'chute', atributo: 0.5, pressao: 1 }) > desvioMedio({ toque: 'chute', atributo: 0.5, pressao: 0 }));
  assert.ok(desvioMedio({ toque: 'chute', atributo: 0.9, pressao: 0.5 }) < desvioMedio({ toque: 'chute', atributo: 0.1, pressao: 0.5 }));
  // Mesma seed, mesmos toques.
  assert.equal(desvioMedio({ atributo: 0.5, pressao: 0.5 }), p5);
});

test('desvioExecucao: monotono na pressao, no atributo e na distancia', () => {
  const s = (o) => desvioExecucao({ atributo: 0.5, pressao: 0.5, distancia: 20, ...o });
  for (const k of ['direcao', 'velocidade', 'angulo']) {
    assert.ok(s({ pressao: 1 })[k] > s({ pressao: 0 })[k]);
    assert.ok(s({ atributo: 1 })[k] < s({ atributo: 0 })[k]);
    assert.ok(s({ distancia: 40 })[k] > s({ distancia: 10 })[k]);
    assert.ok(s({ atributo: 1, pressao: 0, distancia: 0 })[k] > 0);
  }
});

test('pressaoSobre: 1 com o adversario encostado, 0 a partir de 5 m, cai no meio', () => {
  const p = { x: 50, y: 34 };
  assert.equal(pressaoSobre(p, [{ x: 50.8, y: 34 }]), 1);
  assert.equal(pressaoSobre(p, [{ x: 55, y: 34 }]), 0);
  assert.equal(pressaoSobre(p, []), 0);
  const meio = pressaoSobre(p, [{ x: 53, y: 34 }, { x: 70, y: 34 }]);
  assert.ok(meio > 0 && meio < 1);
});

// ------------------------------------------------------------------ toques da tabela

test('lancamento e cruzamento saem com velocidade e angulo da tabela do IDEIA.md, com qualquer erro', () => {
  const rnd = criarAleatorio(5);
  const origem = { x: 20, y: 34 };
  for (const toque of ['lancamento', 'cruzamento', 'chute', 'passeCurto']) {
    const [vMin, vMax] = TOQUES[toque].velocidade;
    const [aMin, aMax] = TOQUES[toque].angulo;
    for (const distancia of [5, 15, 30, 45, 70]) {
      for (const pressao of [0, 1]) {
        for (const atributo of [0, 1]) {
          for (let i = 0; i < 30; i++) {
            const ex = executarToque({ toque, origem, alvo: { x: 20 + distancia, y: 34 }, atributo, pressao }, rnd);
            assert.ok(ex.velocidade >= vMin && ex.velocidade <= vMax, `${toque} v ${ex.velocidade}`);
            assert.ok(ex.angulo >= aMin && ex.angulo <= aMax, `${toque} angulo ${ex.angulo}`);
          }
        }
      }
    }
  }
});

test('passe pelo alto cai perto da mira dentro do alcance da tabela', () => {
  for (const toque of ['lancamento', 'cruzamento']) {
    for (const d of toque === 'lancamento' ? [25, 30, 35] : [20, 25, 30]) {
      const p = parametrosAereos(toque, d);
      assert.ok(Math.abs(p.alcance - d) < 1.5, `${toque} ${d} m cai em ${p.alcance}`);
      assert.ok(p.tempo > 0.5 && p.tempo < 4);
    }
  }
});

test('escolherToque: cruzamento da ponta para a area, lancamento de longe, passe curto perto (casa e visitante)', () => {
  assert.equal(escolherToque('casa', { x: 90, y: 6 }, { x: 96, y: 34 }), 'cruzamento');
  assert.equal(escolherToque('visitante', { x: 15, y: 62 }, { x: 9, y: 34 }), 'cruzamento');
  assert.equal(escolherToque('casa', { x: 90, y: 30 }, { x: 96, y: 34 }), 'passeCurto');
  assert.equal(escolherToque('casa', { x: 30, y: 34 }, { x: 65, y: 34 }), 'lancamento');
  assert.equal(escolherToque('casa', { x: 30, y: 34 }, { x: 45, y: 34 }), 'passeCurto');
});

// ------------------------------------------------------------------ na simulação

/**
 * Simulação com os jogadores de `colocar` nas posições dadas e os demais longe
 * (casa no canto do próprio campo, visitante no canto do campo de ataque da casa,
 * o que mantém a linha de impedimento lá atrás). `portador` fica com a bola.
 */
function montar({ casa = criarEsquema('4-3-3'), visitante = criarEsquema('4-4-2'), seed = 4, colocar, portador }) {
  const { sim, interno } = criarNucleoSimulacao({ casa, visitante, seed, duracao: 60 });
  let ic = 0;
  let iv = 0;
  for (const j of sim.estado().jogadores) {
    let p = colocar[j.id];
    if (!p) {
      if (j.time === 'casa') p = [4 + 2 * ic++, 2];
      else {
        p = [96 + (iv % 4) * 2, 66 - Math.floor(iv / 4) * 2];
        iv++;
      }
    }
    Object.assign(interno.corpo(j.id), { x: p[0], y: p[1], vx: 0, vy: 0 });
  }
  const c = interno.corpo(portador);
  Object.assign(interno.bola, { x: c.x, y: c.y });
  interno.dominar(portador);
  return { sim, interno };
}

/** Passos até o primeiro evento do tipo; devolve o evento (ou undefined). */
function ate(sim, tipo, segundos = 2) {
  for (let i = 0; i < segundos * 60; i++) {
    sim.passo();
    const ev = sim.eventos().find((e) => e.tipo === tipo);
    if (ev) return ev;
  }
  return undefined;
}

test('simulacao: o portador passa para a seta peso 3 depois de TEMPO_MIN_POSSE e o destinatario vai na bola sem freio', () => {
  const casa = criarEsquema('4-3-3');
  casa.jogadores.find((j) => j.id === 8).passes = [{ para: 9, peso: 3 }];
  const { sim, interno } = montar({
    casa,
    portador: 'casa-8',
    colocar: { 'casa-8': [40, 34], 'casa-7': [50, 24], 'casa-9': [50, 44] },
  });
  const ev = ate(sim, 'passe');
  assert.ok(ev, 'sem passe');
  assert.equal(ev.de, 'casa-8');
  assert.equal(ev.para, 'casa-9');
  assert.ok(ev.t >= TEMPO_MIN_POSSE - 1e-9, `passou em ${ev.t}`);
  // Passe curto rasteiro: sai a 0° com velocidade da tabela.
  assert.equal(interno.bola.vz, 0);
  const v = Math.hypot(interno.bola.vx, interno.bola.vy);
  assert.ok(v >= TOQUES.passeCurto.velocidade[0] && v <= TOQUES.passeCurto.velocidade[1]);
  // No próximo passo de IA, pela casa só o destinatário disputa a bola.
  sim.avancar(0.1);
  const e = sim.estado();
  assert.deepEqual(
    e.jogadores.filter((j) => j.time === 'casa' && j.estado === 'disputando').map((j) => j.id),
    ['casa-9'],
  );
});

/** Ângulo (graus) de saída da bola agora. */
const anguloSaida = (b) => (Math.atan2(b.vz, Math.hypot(b.vx, b.vy)) * 180) / Math.PI;
const velocidadeSaida = (b) => Math.hypot(b.vx, b.vy, b.vz);

test('simulacao: lancamento sai com angulo e velocidade da tabela', () => {
  for (const seed of [1, 2, 3]) {
    const { sim, interno } = montar({
      seed,
      portador: 'casa-6',
      colocar: { 'casa-6': [30, 34], 'casa-10': [70, 34] },
    });
    const ev = ate(sim, 'passe');
    assert.ok(ev, 'sem passe');
    assert.equal(ev.para, 'casa-10');
    const a = anguloSaida(interno.bola);
    const v = velocidadeSaida(interno.bola);
    assert.ok(a >= 20 - 1e-9 && a <= 35 + 1e-9, `angulo ${a}`);
    assert.ok(v >= 18 - 1e-9 && v <= 25 + 1e-9, `velocidade ${v}`);
  }
});

test('simulacao: cruzamento da ponta para a area sai com angulo e velocidade da tabela', () => {
  for (const seed of [1, 2, 3]) {
    const casa = criarEsquema('4-3-3');
    casa.jogadores.find((j) => j.id === 11).estilo = { passeCurto: 0.2, lancamento: 0.6, conducao: 0.1, chute: 0.1 };
    const { sim, interno } = montar({
      casa,
      seed,
      portador: 'casa-11',
      colocar: { 'casa-11': [95, 8], 'casa-10': [97, 34] },
    });
    const ev = ate(sim, 'passe');
    assert.ok(ev, 'sem passe');
    assert.equal(ev.para, 'casa-10');
    const a = anguloSaida(interno.bola);
    const v = velocidadeSaida(interno.bola);
    assert.ok(a >= 15 - 1e-9 && a <= 25 + 1e-9, `angulo ${a}`);
    assert.ok(v >= 18 - 1e-9 && v <= 24 + 1e-9, `velocidade ${v}`);
  }
});

test('simulacao: perto da area com angulo chuta (evento chute com mira no gol)', () => {
  const { sim } = montar({ portador: 'casa-10', colocar: { 'casa-10': [90, 30] } });
  const ev = ate(sim, 'chute');
  assert.ok(ev, 'sem chute');
  assert.equal(ev.de, 'casa-10');
  assert.equal(ev.xDest, CAMPO.comprimento);
  assert.ok(Math.abs(ev.yDest - 34) < CAMPO.golLargura / 2);
});

test('simulacao: sem opcao o portador conduz (com_bola, alvo a 5 m) e a bola vai com ele', () => {
  // Ninguém da casa por perto e as opções para trás são ruins: conduz rumo ao gol. B43 (D41): com um adversário a 4,5 m ao lado (sem campo
  // livre à frente) ele conduz colada; com o campo livre daria o toque curto (conducao-velocidade.test.js).
  const { sim, interno } = montar({ portador: 'casa-8', colocar: { 'casa-8': [60, 34], 'visitante-5': [60, 38.5] } });
  const x0 = interno.corpo('casa-8').x;
  sim.avancar(0.5);
  const e = sim.estado();
  assert.equal(e.bola.dono, 'casa-8');
  const j = e.jogadores.find((p) => p.id === 'casa-8');
  assert.equal(j.estado, 'com_bola');
  assert.ok(Math.abs(dist(j.alvo, j) - PASSO_CONDUCAO) < 1, `alvo a ${dist(j.alvo, j)} m`);
  assert.ok(j.alvo.x > x0);
  assert.ok(sim.eventos().every((ev) => ev.tipo !== 'passe' && ev.tipo !== 'chute'));
  sim.avancar(1);
  assert.ok(interno.corpo('casa-8').x > x0 + 1, 'nao avancou');
});

test('simulacao: partida de 120 s tem passes, sem NaN, e repete bit a bit com a mesma seed', () => {
  const rodar = () => {
    const { sim } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 42, duracao: 120 });
    sim.avancar(120);
    return sim;
  };
  const a = rodar();
  const b = rodar();
  assert.deepEqual(a.eventos(), b.eventos());
  assert.deepEqual(a.estado(), b.estado());
  const passes = a.eventos().filter((e) => e.tipo === 'passe');
  assert.ok(passes.length >= 10, `${passes.length} passes`);
  for (const s of a.historico()) {
    for (const v of [s.bola.x, s.bola.y, s.bola.z, ...s.jogadores.flatMap((j) => [j.x, j.y, j.vx, j.vy])]) {
      assert.ok(Number.isFinite(v));
    }
  }
});

test('simulacao: passe so fica sem resultado se for o ultimo (o passador que retoma a bola fecha o passe como errado), 12 seeds', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { sim } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed, duracao: 300 });
    sim.avancar(300);
    const passes = sim.eventos().filter((e) => e.tipo === 'passe');
    const calados = passes.slice(0, -1).filter((e) => e.resultado === null);
    assert.deepEqual(calados.map((e) => e.t), [], `seed ${seed}: passes sem resultado antes do ultimo`);
  }
});

// ------------------------------------------------------------------ B21: passe garantido na saida

test('passeObrigatorio sem nenhum passe pontuado: passa ao companheiro mais proximo atras da bola', () => {
  // Todos impedidos (adiante da bola e do penultimo adversario): nenhuma opcao pontuada.
  const companheiros = [J('casa-9', 102, 30), J('casa-10', 103, 40)];
  const e = entrada({ portador: J('casa-8', 60, 34), companheiros, adversarios: LONGE });
  assert.equal(pontuarPasses(e).length, 0);
  assert.equal(decidirComBola(e).tipo, 'conduzir');
  const d = decidirComBola({ ...e, passeObrigatorio: true });
  assert.equal(d.tipo, 'passe');
  assert.equal(d.opcao.para, 'casa-9');
});
