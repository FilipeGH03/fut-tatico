import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANTECIPACAO_PROFUNDIDADE,
  DESVIO_DIAGONAL,
  DIST_LINHA_MAX,
  DURACAO_CORRIDA,
  ESPACO_MIN,
  FOLGA_PORTADOR,
  FUNDO_MAX,
  PROFUNDIDADE_CORRIDA,
  corridaAcabou,
  deFrente,
  destinoDaCorrida,
  escolherCorredor,
  pontoAdiantado,
} from '../../src/sim/ia/quebra-linha.js';
import { ANTECIPACAO_MAX, miraEmProfundidade, pontuarPasses } from '../../src/sim/ia/com-bola.js';
import { estaImpedido, xAtaque } from '../../src/sim/regras.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { somarQuebraLinha } from '../fixtures/quebra-linha.js';
import { criarNucleoBolaSolta } from '../fixtures/bola-solta.js';

/** B41 (D39): corrida para quebrar a linha de impedimento. */

const L = CAMPO.comprimento;

/** Jogador no eixo da casa (ataca para +x). `espelhar` o põe no lado do visitante. */
let contador = 0;
function jog(x, y, extra = {}) {
  contador++;
  return { id: `casa-${contador}`, num: contador, funcao: 'meia', x, y, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5, ...extra };
}
const espelhar = (j) => ({ ...j, id: j.id.replace('casa', 'visitante'), x: L - j.x, y: CAMPO.largura - j.y, vx: -j.vx, vy: -j.vy });

/**
 * Cena: a casa ataca; o portador em (60, 34) livre e parado; defesa adversária com o penúltimo em x = 75 (linha 75).
 * Atacante A a 1 m da linha (74, y 20), atacante B a 2 m (73, y 50). Adversários longe do portador e da linha de passe.
 */
function cena(lado = 'casa') {
  contador = 0;
  const portador = jog(60, 34, { funcao: 'meia' });
  const a = jog(74, 20, { funcao: 'atacante' });
  const b = jog(73, 50, { funcao: 'ponta' });
  const adversarios = [jog(100, 34, { funcao: 'goleiro' }), jog(75, 34), jog(75, 10), jog(74, 60), ...Array.from({ length: 7 }, (_, i) => jog(60 - 3 * i, 5 + 9 * i))];
  const linha = 75;
  const f = lado === 'casa' ? (j) => j : espelhar;
  return {
    time: lado,
    portador: f(portador),
    a: f(a),
    b: f(b),
    companheiros: [f(a), f(b)],
    adversarios: adversarios.map(f),
    linha,
  };
}

const entrada = (c, mudar = {}) => ({ time: c.time, portador: c.portador, companheiros: c.companheiros, adversarios: c.adversarios, linha: c.linha, ...mudar });

// ---------------------------------------------------------------- quem inicia

for (const lado of ['casa', 'visitante']) {
  test(`${lado}: portador livre e de frente no campo de ataque, só um atacante perto da linha inicia a corrida (o mais perto dela)`, () => {
    const c = cena(lado);
    const r = escolherCorredor(entrada(c));
    assert.ok(r, 'ninguém correu');
    assert.equal(r.id, c.a.id, 'o atacante a 1 m da linha vence o de 2 m');
    // O destino fica atrás da linha (mais perto do gol adversário), não só alguns metros: PROFUNDIDADE_CORRIDA.
    assert.ok(xAtaque(lado, r.destino.x) >= c.linha + ESPACO_MIN - 1e-9, `destino em ${xAtaque(lado, r.destino.x)}`);
    assert.ok(xAtaque(lado, r.destino.x) <= L - FUNDO_MAX + 1e-9, 'o destino fica fora da área');
  });
}

test('só um corre: com dois atacantes a até 3 m da linha, um só inicia; com um a mais de 3 m, ele não', () => {
  const c = cena();
  const r = escolherCorredor(entrada(c));
  assert.equal(r.id, c.a.id);
  assert.equal(typeof r.destino.x, 'number');
  // Empate de distância: vale o menor número do esquema.
  const dois = [{ ...c.a, num: 9, id: 'casa-9', x: 73.5 }, { ...c.b, num: 4, id: 'casa-4', x: 73.5 }];
  assert.equal(escolherCorredor(entrada(c, { companheiros: dois })).id, 'casa-4');
  // A 3,5 m da linha: longe demais.
  const longe = [{ ...c.a, x: c.linha - DIST_LINHA_MAX - 0.5 }, { ...c.b, x: 60 }];
  assert.equal(escolherCorredor(entrada(c, { companheiros: longe })), null);
  // A exatos 3 m: parte.
  const limite = [{ ...c.a, x: c.linha - DIST_LINHA_MAX }];
  assert.equal(escolherCorredor(entrada(c, { companheiros: limite })).id, c.a.id);
});

test('quem já está impedido, ou não é atacante nem ponta, não corre', () => {
  const c = cena();
  const impedido = { ...c.a, x: 77 };
  assert.ok(estaImpedido('casa', c.portador, impedido, c.adversarios));
  assert.equal(escolherCorredor(entrada(c, { companheiros: [impedido] })), null, 'impedido não corre');
  for (const funcao of ['meia', 'volante', 'lateral', 'zagueiro']) {
    assert.equal(escolherCorredor(entrada(c, { companheiros: [{ ...c.a, funcao }] })), null, funcao);
  }
  for (const funcao of ['atacante', 'ponta']) {
    assert.ok(escolherCorredor(entrada(c, { companheiros: [{ ...c.a, funcao }] })), funcao);
  }
});

test('o portador precisa estar no campo de ataque, de frente e sem adversário a menos de 3 m', () => {
  const c = cena();
  assert.ok(escolherCorredor(entrada(c)));
  // Campo de ataque: no meio-campo ou antes, não.
  assert.equal(escolherCorredor(entrada(c, { portador: { ...c.portador, x: L / 2 - 1 } })), null);
  assert.equal(escolherCorredor(entrada(c, { portador: { ...c.portador, x: L / 2 } })), null);
  assert.ok(escolherCorredor(entrada(c, { portador: { ...c.portador, x: L / 2 + 1 } })));
  // De frente: andando para trás (rumo ao próprio gol) não; parado ou andando para frente sim.
  assert.equal(escolherCorredor(entrada(c, { portador: { ...c.portador, vx: -2 } })), null);
  assert.ok(escolherCorredor(entrada(c, { portador: { ...c.portador, vx: 0 } })));
  assert.ok(escolherCorredor(entrada(c, { portador: { ...c.portador, vx: 4 } })));
  assert.equal(deFrente('visitante', { vx: 2 }), false, 'o visitante ataca para x menor');
  assert.equal(deFrente('visitante', { vx: -2 }), true);
  // Marcado: adversário a 2,9 m não; a 3 m sim.
  const perto = (d) => [...c.adversarios.filter((j) => j.funcao !== 'x'), jog(c.portador.x - d, c.portador.y + 0)];
  assert.equal(escolherCorredor(entrada(c, { adversarios: perto(FOLGA_PORTADOR - 0.1) })), null);
  assert.ok(escolherCorredor(entrada(c, { adversarios: perto(FOLGA_PORTADOR) })));
});

test('sem linha de passe livre para o espaço à frente do corredor, ninguém corre', () => {
  const c = cena();
  const r = escolherCorredor(entrada(c));
  const adiante = pontoAdiantado(c.a, r.destino, ANTECIPACAO_PROFUNDIDADE);
  // Um adversário em cima da reta portador -> ponto adiante fecha a linha.
  const meio = { x: (c.portador.x + adiante.x) / 2, y: (c.portador.y + adiante.y) / 2 };
  assert.equal(escolherCorredor(entrada(c, { adversarios: [...c.adversarios, jog(meio.x, meio.y)] })), null);
});

test('sem espaço atrás da linha (linha dentro da faixa da área) ou sem linha (menos de 2 adversários), ninguém corre', () => {
  const c = cena();
  const funda = L - FUNDO_MAX - ESPACO_MIN + 0.5;
  assert.equal(escolherCorredor(entrada(c, { linha: funda, companheiros: [{ ...c.a, x: funda - 1 }] })), null);
  assert.equal(escolherCorredor(entrada(c, { linha: Infinity })), null);
});

// ---------------------------------------------------------------- destino e fim

test('destino: PROFUNDIDADE_CORRIDA m atrás da linha, em diagonal rumo ao centro (no máximo DESVIO_DIAGONAL m), nos dois times', () => {
  const casa = destinoDaCorrida('casa', { x: 70, y: 10 }, { x: 55, y: 34 }, 70);
  assert.equal(casa.x, 70 + PROFUNDIDADE_CORRIDA);
  assert.equal(casa.y, 10 + DESVIO_DIAGONAL, 'sai da lateral rumo ao centro');
  const alta = destinoDaCorrida('casa', { x: 70, y: 60 }, { x: 55, y: 34 }, 70);
  assert.equal(alta.y, 60 - DESVIO_DIAGONAL);
  const vis = destinoDaCorrida('visitante', { x: L - 70, y: 10 }, { x: L - 55, y: 34 }, 70);
  assert.equal(vis.x, L - (70 + PROFUNDIDADE_CORRIDA));
  assert.equal(vis.y, 10 + DESVIO_DIAGONAL, 'o y já vem no referencial do campo: rumo ao centro');
  // Perto da área, o destino para na faixa fora da área.
  assert.equal(destinoDaCorrida('casa', { x: 80, y: 20 }, { x: 55, y: 34 }, 80).x, L - FUNDO_MAX);
  // No centro do campo: vai para o lado oposto ao do portador.
  assert.ok(destinoDaCorrida('casa', { x: 70, y: 34 }, { x: 55, y: 20 }, 70).y > 34);
  assert.ok(destinoDaCorrida('casa', { x: 70, y: 34 }, { x: 55, y: 50 }, 70).y < 34);
});

test('a corrida acaba em 1,5 s sem passe ou quando o corredor fica impedido', () => {
  const c = cena();
  const base = { time: 'casa', corredor: c.a, bola: c.portador, adversarios: c.adversarios };
  assert.equal(DURACAO_CORRIDA, 1.5);
  assert.equal(corridaAcabou({ ...base, decorrido: 0 }), false);
  assert.equal(corridaAcabou({ ...base, decorrido: 1.4 }), false);
  assert.equal(corridaAcabou({ ...base, decorrido: 1.5 }), true);
  assert.equal(corridaAcabou({ ...base, decorrido: 2 }), true);
  // Passou da linha: impedido, acaba antes de 1,5 s.
  assert.equal(corridaAcabou({ ...base, decorrido: 0.5, corredor: { ...c.a, x: 76 } }), true);
  assert.equal(corridaAcabou({ ...base, decorrido: 0.5, corredor: { ...c.a, x: 75 } }), false, 'na linha ainda está em condição');
  // A bola adiantada do portador (ele passou da linha) não deixa ninguém impedido atrás dela.
  assert.equal(corridaAcabou({ ...base, decorrido: 0.5, bola: { x: 80, y: 34 }, corredor: { ...c.a, x: 76 } }), false);
});

// ---------------------------------------------------------------- mira do passe em profundidade

test('pontoAdiantado: arranca da velocidade atual rumo ao destino, acelera até velMax e para no destino', () => {
  const corpo = { x: 70, y: 20, vx: 0, vy: 0, velMax: 8, aceleracao: 4 };
  const dest = { x: 90, y: 20 };
  assert.deepEqual(pontoAdiantado(corpo, dest, 0), { x: 70, y: 20 });
  // 1 s a 4 m/s²: 2 m. 2 s: 8 m (chega a 8 m/s). 3 s: 8 + 8 = 16 m.
  assert.ok(Math.abs(pontoAdiantado(corpo, dest, 1).x - 72) < 1e-9);
  assert.ok(Math.abs(pontoAdiantado(corpo, dest, 2).x - 78) < 1e-9);
  assert.ok(Math.abs(pontoAdiantado(corpo, dest, 3).x - 86) < 1e-9);
  assert.equal(pontoAdiantado(corpo, dest, 30).x, 90, 'não passa do destino');
  // Já correndo para o destino a 6 m/s: anda mais no mesmo tempo.
  assert.ok(pontoAdiantado({ ...corpo, vx: 6 }, dest, 1).x > pontoAdiantado(corpo, dest, 1).x);
  // Correndo para longe do destino: a velocidade que se afasta não conta.
  assert.ok(Math.abs(pontoAdiantado({ ...corpo, vx: -5 }, dest, 1).x - 72) < 1e-9);
});

/** Esquema de passes do portador: nenhuma seta, para a pontuação depender só da geometria. */
function entradaDePasse(c, corrida) {
  const esquema = criarEsquema('4-3-3');
  const jogadorEsquema = esquema.jogadores[8];
  return { time: c.time, portador: c.portador, esquema: jogadorEsquema, companheiros: c.companheiros, adversarios: c.adversarios, corrida };
}

for (const lado of ['casa', 'visitante']) {
  test(`${lado}: o passe em profundidade mira o ponto adiante do corredor, com antecipação própria maior que a do passe comum`, () => {
    const c = cena(lado);
    const r = escolherCorredor(entrada(c));
    const corrida = { id: r.id, destino: r.destino };
    const sem = pontuarPasses(entradaDePasse(c)).find((o) => o.para === c.a.id);
    const com = pontuarPasses(entradaDePasse(c, corrida)).find((o) => o.para === c.a.id);
    // Sem corrida, o corredor está parado: a mira é a própria posição dele.
    assert.ok(Math.abs(sem.alvo.x - c.a.x) < 1e-9 && Math.abs(sem.alvo.y - c.a.y) < 1e-9);
    // Com corrida, mira à frente dele, no sentido do destino.
    const ganho = xAtaque(lado, com.alvo.x) - xAtaque(lado, c.a.x);
    assert.ok(ganho > 3, `a mira só ficou ${ganho} m adiante dele`);
    assert.ok(xAtaque(lado, com.alvo.x) > c.linha, 'a mira fica atrás da linha defensiva');
    assert.ok(xAtaque(lado, com.alvo.x) <= xAtaque(lado, r.destino.x) + 1e-9, 'a mira não passa do destino da corrida');
    // Não muda os outros: o companheiro sem corrida segue com a mira antiga.
    const outroSem = pontuarPasses(entradaDePasse(c)).find((o) => o.para === c.b.id);
    const outroCom = pontuarPasses(entradaDePasse(c, corrida)).find((o) => o.para === c.b.id);
    assert.deepEqual(outroCom, outroSem);
  });
}

test('a antecipação do passe em profundidade é maior que a geral (ANTECIPACAO_MAX) e usa o tempo da bola', () => {
  assert.ok(ANTECIPACAO_PROFUNDIDADE > ANTECIPACAO_MAX);
  const c = cena();
  // Corredor já correndo a 8 m/s para o destino: com antecipação de 1 s ele estaria a ~8 m; com a própria, mais longe.
  const correndo = { ...c.a, vx: 8, vy: 0 };
  const destino = { x: 86, y: 20 };
  const mira = miraEmProfundidade('casa', { x: c.portador.x, y: c.portador.y }, correndo, destino);
  const comum = { x: correndo.x + correndo.vx * ANTECIPACAO_MAX, y: correndo.y };
  assert.ok(mira.x > comum.x, `mira ${mira.x} não passou da mira comum ${comum.x}`);
  assert.ok(mira.x <= destino.x + 1e-9);
});

// ---------------------------------------------------------------- na simulação

/**
 * Cena na simulação: o time `lado` ataca; o portador (meia) fica preso em (55, 34) com a bola e os adversários ficam
 * parados em linha com o penúltimo em x = 75 (no eixo de quem ataca), o goleiro na linha de fundo. O atacante A
 * parte de x = 74 (1 m da linha), a bola rola a partir do passo 0.
 */
function cenaNaSimulacao(lado, seed = 7) {
  const atacante = criarEsquema('4-3-3');
  for (const j of atacante.jogadores) j.atributos.controle = 1;
  const defensor = criarEsquema('4-4-2');
  for (const j of defensor.jogadores) j.atributos.desarme = 0;
  const outro = lado === 'casa' ? 'visitante' : 'casa';
  const { sim, interno } = criarNucleoBolaSolta({ [lado]: atacante, [outro]: defensor, seed, duracao: 20 });
  const meia = `${lado}-${atacante.jogadores.find((j) => j.funcao === 'meia').id}`;
  const ata = atacante.jogadores.filter((j) => j.funcao === 'atacante').map((j) => `${lado}-${j.id}`);
  const sinal = lado === 'casa' ? 1 : -1;
  const pos = (r, y) => ({ x: lado === 'casa' ? r : L - r, y });
  const posicoes = new Map();
  posicoes.set(meia, pos(55, 34));
  posicoes.set(ata[0], pos(74, 24));
  // Os outros companheiros ficam no próprio campo, longe do portador: os passes para eles recuam e perdem para o passe em profundidade.
  let k = 0;
  for (const j of atacante.jogadores) {
    const id = `${lado}-${j.id}`;
    if (posicoes.has(id)) continue;
    posicoes.set(id, pos(6 + k, 6 + 5.6 * k));
    k++;
  }
  // Adversários: o goleiro no fundo, a defesa em x = 75, 76, 77 e 80 (penúltimo 77: a linha é 77 com o goleiro a 100),
  // o resto atrás da bola e longe da linha de passe.
  const adv = defensor.jogadores;
  const goleiro = adv.find((j) => j.funcao === 'goleiro');
  const demais = adv.filter((j) => j !== goleiro);
  posicoes.set(`${outro}-${goleiro.id}`, pos(103, 34));
  const defesa = [[75, 6], [75, 44], [75, 54], [75, 64]];
  demais.forEach((j, i) => {
    posicoes.set(`${outro}-${j.id}`, i < defesa.length ? pos(defesa[i][0], defesa[i][1]) : pos(65, 6 + 7 * (i - defesa.length)));
  });
  const fixar = () => {
    for (const [id, p] of posicoes) Object.assign(interno.corpo(id), { x: p.x, y: p.y, vx: 0, vy: 0 });
  };
  return { sim, interno, lado, meia, corredor: ata[0], posicoes, fixar, sinal, pos };
}

for (const lado of ['casa', 'visitante']) {
  test(`${lado}, na simulação: o atacante a 1 m da linha corre para trás dela (o limite da D38 não o puxa) e o portador lança em profundidade`, () => {
    const c = cenaNaSimulacao(lado);
    const { sim, interno, meia, corredor } = c;
    c.fixar();
    interno.dominar(meia);
    let correu = false;
    let alvoMaisFundo = -Infinity;
    for (let i = 0; i < 90 && !correu; i++) {
      // Só o portador e os adversários ficam presos; o corredor se move.
      for (const [id, p] of c.posicoes) {
        if (id === corredor) continue;
        Object.assign(interno.corpo(id), { x: p.x, y: p.y, vx: 0, vy: 0 });
      }
      sim.passo();
      const e = sim.estado();
      const j = e.jogadores.find((x) => x.id === corredor);
      alvoMaisFundo = Math.max(alvoMaisFundo, xAtaque(lado, j.alvo.x));
      if (sim.eventos().some((v) => v.tipo === 'passe')) correu = true;
    }
    const passes = sim.eventos().filter((v) => v.tipo === 'passe');
    assert.ok(passes.length >= 1, 'o portador não passou');
    assert.equal(passes[0].para, corredor, 'o passe foi para o corredor');
    assert.ok(alvoMaisFundo > 75 + 2, `alvo do corredor ${alvoMaisFundo}: a D38 o segurou antes da linha`);
    // A mira fica adiante do corredor e atrás da linha defensiva (75).
    assert.ok(xAtaque(lado, passes[0].xDest) > 75, `mira ${xAtaque(lado, passes[0].xDest)}`);
    assert.notEqual(passes[0].resultado, 'impedimento');
  });
}

for (const lado of ['casa', 'visitante']) {
  test(`${lado}, na simulação: sem passe a corrida acaba (impedido ou 1,5 s) e o corredor volta para a linha (D38)`, () => {
    const c = cenaNaSimulacao(lado);
    const { sim, interno, meia, corredor } = c;
    c.fixar();
    interno.dominar(meia);
    // Um adversário cai em cima da linha de passe logo depois da partida da corrida: o passe em profundidade deixa de valer a pena.
    const intruso = [...c.posicoes.keys()].find((id) => !id.startsWith(lado));
    let correndo = 0;
    let voltou = null;
    for (let i = 0; i < 150; i++) {
      if (i === 15) c.posicoes.set(intruso, c.pos(68, 31));
      for (const [id, p] of c.posicoes) {
        if (id === corredor) continue;
        Object.assign(interno.corpo(id), { x: p.x, y: p.y, vx: 0, vy: 0 });
      }
      sim.passo();
      const e = sim.estado();
      const j = e.jogadores.find((x) => x.id === corredor);
      if (xAtaque(lado, j.alvo.x) > 75 + 2) correndo = e.t;
      else if (correndo > 0 && voltou === null) voltou = e.t;
    }
    assert.ok(correndo > 0, 'a corrida não começou');
    assert.ok(voltou !== null, 'o corredor não voltou');
    // Com a linha fechada ninguém lança em profundidade para ele enquanto a corrida durou (depois, o portador parado passa por B20).
    assert.deepEqual(sim.eventos().filter((v) => v.tipo === 'passe' && v.t <= voltou).map((v) => v.para), []);
    assert.ok(voltou - 0.2 <= 1.5 + 0.2, `a corrida durou ${(voltou - 0.2).toFixed(2)} s`);
    const j = sim.estado().jogadores.find((x) => x.id === corredor);
    assert.ok(xAtaque(lado, j.alvo.x) <= 75 - 0.5 + 1e-6 || xAtaque(lado, j.alvo.x) < 75, `alvo final ${xAtaque(lado, j.alvo.x)}`);
  });
}

// ---------------------------------------------------------------- partida

// Base medida no HEAD sem a B41 (4-3-3 x 4-4-2, seeds 1 a 12, 300 s; test/fixtures/quebra-linha.js): 1 passe recebido atrás da
// linha defensiva adversária, 9 passes com a mira atrás dela, 0 impedimentos apitados e 17 finalizações. Nível da B40: 0 impedimentos.
const BASE = { atrasDaLinha: 1, miraAtrasDaLinha: 9, passesImpedidos: 0, chutes: 17 };

test('partida (seeds 1 a 12, 300 s): passes recebidos atrás da linha sobem pelo menos 50%, impedimentos não passam do dobro da B40 e finalizações somadas >= 12 (D33)', () => {
  const m = somarQuebraLinha(1, 12);
  assert.ok(m.atrasDaLinha >= BASE.atrasDaLinha * 1.5, `passes recebidos atrás da linha ${m.atrasDaLinha} (base ${BASE.atrasDaLinha})`);
  assert.ok(m.miraAtrasDaLinha >= BASE.miraAtrasDaLinha * 1.5, `passes com a mira atrás da linha ${m.miraAtrasDaLinha} (base ${BASE.miraAtrasDaLinha})`);
  assert.ok(m.passesImpedidos <= BASE.passesImpedidos * 2, `impedimentos apitados ${m.passesImpedidos} (nível da B40 ${BASE.passesImpedidos})`);
  assert.ok(m.chutes >= 12, `finalizações ${m.chutes}`);
});

test('mesma entrada, mesmo histórico (determinismo com a corrida ativa, contrato 1.4)', () => {
  const rodar = () => {
    const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: 'partida', seed: 4, duracao: 60 });
    while (!sim.terminou()) sim.passo();
    return JSON.stringify([sim.estado(), sim.eventos()]);
  };
  assert.equal(rodar(), rodar());
});
