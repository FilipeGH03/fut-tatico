import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { lancar, passoBola } from '../../src/sim/bola.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';
import { detectarSaida, oposto } from '../../src/sim/regras.js';
import { LIMIAR_PASSE, decidirComBola, escolherToque, parametrosAereos, pontuarPasses } from '../../src/sim/ia/com-bola.js';
import {
  ABERTURA_SOLTA,
  MAX_NA_AREA,
  PONTOS_ATAQUE_AREA,
  atacarAreaPeloLado,
} from '../../src/sim/ia/ataque-area.js';
import {
  ALCANCE_CORTE,
  ALTURA_CORTE,
  CORTE_MAX,
  CORTE_MIN,
  cortarCruzamento,
  ehCruzamento,
  podeCortar,
  probabilidadeCorte,
} from '../../src/sim/ia/corte.js';
import { VELOCIDADE_ESPALMADA, espalmarChute, naPropriaArea } from '../../src/sim/ia/goleiro.js';

/**
 * B39 (D35): as três fontes de escanteio, uma por uma: o goleiro espalma chute forte, o ataque cruza na área quando
 * chega pelo lado e o defensor corta o cruzamento. A soma delas na partida corrida fica em escanteio-testador.test.js.
 */

const L = CAMPO.comprimento;
const W = CAMPO.largura;
const MEIO = W / 2;

/** Roda a bola solta (passos de 1/60 s) até ela sair do campo ou parar; devolve a saída (ou null se parou dentro). */
function rolarAteSair(bola, maxPassos = 60 * 12) {
  const b = { ...bola };
  let ant = { x: b.x, y: b.y, z: b.z };
  for (let i = 0; i < maxPassos; i++) {
    passoBola(b);
    const s = detectarSaida(ant, b);
    if (s) return s;
    ant = { x: b.x, y: b.y, z: b.z };
    if (Math.hypot(b.vx, b.vy) < 0.05 && b.z <= 0.12) break;
  }
  return null;
}

/** Bola no chão em (x, y) com a velocidade dada. */
const bolaEm = (x, y, vx = 0, vy = 0) => ({ x, y, z: 0.11, vx, vy, vz: 0, quiques: 0, vzImpacto: 0 });

// ---- fonte 1: o goleiro espalma o chute forte ----

test('espalmarChute: abaixo da velocidade minima nunca espalma; acima, espalma de 50% a 70% das vezes e consome sempre quatro sorteios', () => {
  const alea = criarAleatorio(7);
  let espalmou = 0;
  for (let i = 0; i < 400; i++) {
    assert.equal(espalmarChute({ time: 'visitante', bola: bolaEm(103, 36), velocidadeRelativa: VELOCIDADE_ESPALMADA - 0.1 }, alea), null);
    if (espalmarChute({ time: 'visitante', bola: bolaEm(103, 36), velocidadeRelativa: 25 }, alea)) espalmou += 1;
  }
  assert.ok(espalmou >= 200 && espalmou <= 280, `espalmou ${espalmou} de 400`);
  const a = criarAleatorio(11);
  const b = criarAleatorio(11);
  espalmarChute({ time: 'casa', bola: bolaEm(2, 34), velocidadeRelativa: 25 }, a);
  for (let i = 0; i < 4; i++) b.proximo();
  assert.equal(a.proximo(), b.proximo(), 'quatro numeros do gerador por chamada');
});

test('espalmarChute: para o fundo a bola cruza a linha de fundo fora das traves (nunca vira gol); para o lado fica no campo (os dois gols, os dois lados)', () => {
  for (const time of ['casa', 'visitante']) {
    const alea = criarAleatorio(3);
    let fundos = 0;
    let lados = 0;
    for (let i = 0; i < 600; i++) {
      // Bola entre 0,5 e 4 m da linha, do poste esquerdo ao direito e um pouco além.
      const x = 0.5 + 3.5 * alea.proximo();
      const y = MEIO + (alea.proximo() * 2 - 1) * 5;
      const bola = time === 'casa' ? bolaEm(x, y) : bolaEm(L - x, W - y);
      const e = espalmarChute({ time, bola, velocidadeRelativa: 26 }, alea);
      if (!e) continue;
      const saida = rolarAteSair({ ...bola, vx: e.vx, vy: e.vy, vz: e.vz });
      if (e.fundo) {
        fundos += 1;
        assert.ok(saida, `${time}: a bola espalmada para o fundo saiu`);
        assert.equal(saida.tipo, 'fundo', `${time}: sai pela linha de fundo, nao no gol (${saida.tipo} y ${saida.y.toFixed(2)})`);
        assert.ok(Math.abs(saida.y - MEIO) >= CAMPO.golLargura / 2, `${time}: fora das traves (y ${saida.y.toFixed(2)})`);
        assert.equal(saida.x, time === 'casa' ? 0 : L, `${time}: a linha do proprio gol`);
      } else {
        lados += 1;
        assert.equal(saida, null, `${time}: a bola espalmada para o lado fica no campo`);
      }
    }
    assert.ok(fundos >= 100 && lados >= 60, `${time}: fundo ${fundos}, lado ${lados}`);
  }
});

/** Um chute igual a cada vez: casa-9 a 20 m do gol visitante, `v` m/s, mirando y = `yAlvo`, contra um goleiro de atributo `goleiro`. */
function chuteForte({ seed, goleiro = 0, v = 28, yAlvo = 36 }) {
  const visitante = criarEsquema('4-4-2');
  visitante.jogadores.find((j) => j.funcao === 'goleiro').atributos.goleiro = goleiro;
  const { sim, interno } = criarNucleoSimulacao({ casa: criarEsquema('4-3-3'), visitante, seed, duracao: 20 });
  const c = interno.corpo('casa-9');
  c.x = 85;
  c.y = 34;
  interno.bola.x = 85;
  interno.bola.y = 34;
  lancar(interno.bola, v, 5, Math.atan2(yAlvo - 34, L - 85));
  interno.registrarChute({ de: 'casa-9', xDest: L, yDest: yAlvo });
  sim.avancar(8);
  return sim;
}

test('chute forte que o goleiro nao segura: sai espalmado, o chute fecha como defesa e a bola pode sair pela linha de fundo (escanteio de quem chutou), sem gol contra (seeds 1-60)', () => {
  let escanteios = 0;
  let espalmadasEmJogo = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const sim = chuteForte({ seed });
    const ev = sim.eventos();
    const chute = ev.find((e) => e.tipo === 'chute');
    const esc = ev.find((e) => e.tipo === 'escanteio');
    if (esc) {
      assert.equal(esc.time, 'casa', `seed ${seed}: escanteio de quem chutou`);
      assert.equal(chute.resultado, 'defesa', `seed ${seed}: chute fechou como defesa (o goleiro tocou)`);
      escanteios += 1;
    }
    assert.ok(!ev.some((e) => e.tipo === 'gol' && e.time === 'visitante'), `seed ${seed}: sem gol contra do goleiro`);
    if (chute.resultado === 'defesa' && !esc) espalmadasEmJogo += 1;
    // Contrato 1.3: a espalmada tira a bola do ataque, entao o time do goleiro recupera a posse (como na defesa segurada).
    if (chute.resultado === 'defesa') {
      const rec = ev.find((e) => e.tipo === 'recuperacao' && e.time === 'visitante' && e.t >= chute.t);
      assert.ok(rec && rec.de === 'visitante-1', `seed ${seed}: espalmada sem recuperacao do goleiro`);
    }
  }
  assert.ok(escanteios >= 8, `escanteios por espalmada: ${escanteios} de 60`);
  assert.ok(espalmadasEmJogo >= 1, 'parte das espalmadas fica em jogo');
});

test('chute fraco (abaixo da velocidade minima) nao e espalmado: nenhum escanteio sai dele (seeds 1-30)', () => {
  for (let seed = 1; seed <= 30; seed++) {
    // 10 m/s a 20 m: a bola chega ao goleiro a pouco mais de 5 m/s, bem abaixo do minimo da espalmada.
    const ev = chuteForte({ seed, v: 10 }).eventos();
    assert.ok(!ev.some((e) => e.tipo === 'escanteio'), `seed ${seed}: sem escanteio`);
  }
});

// ---- fonte 2: o ataque cruza mais na área quando chega pelo lado ----

function J(num, x, y, funcao = 'meia', time = 'casa') {
  return { id: `${time}-${num}`, num, funcao, x, y, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5 };
}

const espelho = (p, time) => (time === 'casa' ? p : { x: L - p.x, y: W - p.y });

test('atacarAreaPeloLado: portador aberto no ultimo terco leva ate 2 companheiros de ataque (nao a linha defensiva, nem o goleiro) para a grande area; fora do lado, ninguem (casa e visitante)', () => {
  for (const time of ['casa', 'visitante']) {
    const m = (x, y) => espelho({ x, y }, time);
    const comp = [
      { num: 1, funcao: 'goleiro', ...m(3, 34) },
      { num: 4, funcao: 'zagueiro', ...m(50, 30) },
      { num: 6, funcao: 'volante', ...m(65, 34) },
      { num: 8, funcao: 'meia', ...m(78, 40) },
      { num: 9, funcao: 'atacante', ...m(84, 30) },
      { num: 11, funcao: 'ponta', ...m(80, 58) },
    ];
    const linhaDefensiva = new Set([4]);
    const base = { time, companheiros: comp, linhaDefensiva };
    const lado = atacarAreaPeloLado({ ...base, portador: m(88, 8) });
    assert.equal(lado.size, MAX_NA_AREA);
    for (const [num, p] of lado) {
      assert.ok(['atacante', 'ponta', 'meia'].includes(comp.find((c) => c.num === num).funcao), `${time}: ${num} e de ataque`);
      assert.ok(naPropriaArea(oposto(time), p), `${time}: ${num} vai para a grande area adversaria (${p.x}, ${p.y})`);
    }
    assert.ok(lado.has(9) && lado.has(8), `${time}: os dois mais perto dos pontos (${[...lado.keys()]})`);
    // No meio do campo (aberto de menos) e no meio-campo (x de menos): ninguem entra na area.
    assert.equal(atacarAreaPeloLado({ ...base, portador: m(88, 30) }).size, 0);
    assert.equal(atacarAreaPeloLado({ ...base, portador: m(60, 8) }).size, 0);
    // Histerese: aberto 13 m (entre ABERTURA_SOLTA e o minimo de 14) so continua se ja estava indo.
    const quase = m(88, MEIO - 13);
    assert.equal(atacarAreaPeloLado({ ...base, portador: quase }).size, 0);
    assert.equal(atacarAreaPeloLado({ ...base, portador: quase, ativo: true }).size, MAX_NA_AREA);
    assert.equal(atacarAreaPeloLado({ ...base, portador: m(88, MEIO - (ABERTURA_SOLTA - 1)), ativo: true }).size, 0);
  }
  assert.ok(PONTOS_ATAQUE_AREA.length >= MAX_NA_AREA);
});

for (const time of ['casa', 'visitante']) {
  test(`portador no lado do ultimo terco com companheiro na area cruza (${time}): passe de cruzamento acima do limiar`, () => {
    const m = (x, y) => espelho({ x, y }, time);
    const q = (num, x, y, f) => {
      const p = m(x, y);
      return J(num, p.x, p.y, f, time);
    };
    const outro = oposto(time);
    const a = (num, x, y, f) => {
      const p = m(x, y);
      return J(num, p.x, p.y, f, outro);
    };
    const portador = q(7, 90, 8, 'ponta');
    const esquema = structuredClone(criarEsquema('4-3-3').jogadores.find((j) => j.id === 7));
    esquema.passes = [];
    const entrada = {
      time,
      portador,
      esquema,
      // O atacante ja esta na marca do penalti, o segundo atacante entra pelo segundo pau; os defensores guardam a area.
      companheiros: [q(9, 94, 34, 'atacante'), q(10, 93, 40, 'ponta'), q(8, 70, 34, 'meia'), q(5, 55, 30, 'zagueiro')],
      adversarios: [a(1, 104, 34, 'goleiro'), a(2, 96, 30, 'zagueiro'), a(3, 96, 38, 'zagueiro'), a(4, 92, 26, 'lateral'), a(6, 80, 34, 'volante')],
    };
    const ops = pontuarPasses(entrada);
    const cruz = ops.filter((o) => o.toque === 'cruzamento');
    assert.ok(cruz.length >= 1, 'ha cruzamento entre as opcoes');
    assert.ok(cruz[0].pontuacao >= LIMIAR_PASSE, `cruzamento ${cruz[0].pontuacao.toFixed(2)} acima do limiar`);
    const d = decidirComBola(entrada);
    assert.equal(d.tipo, 'passe');
    assert.equal(d.opcao.toque, 'cruzamento', `cruza em vez de ${d.opcao.toque}`);
    assert.ok(naPropriaArea(outro, d.opcao.alvo), 'a mira cai na grande area');
  });
}

// ---- fonte 3: o defensor corta o cruzamento ----

test('probabilidadeCorte: sobe com o desarme e fica entre o minimo e o maximo', () => {
  let anterior = -Infinity;
  for (let d = 0; d <= 1.0001; d += 0.1) {
    const p = probabilidadeCorte(d);
    assert.ok(p >= anterior - 1e-12, `desarme ${d}: ${p}`);
    assert.ok(p >= CORTE_MIN && p <= CORTE_MAX);
    anterior = p;
  }
  assert.ok(probabilidadeCorte(1) > probabilidadeCorte(0));
});

test('podeCortar: so dentro da propria grande area, a ate ALCANCE_CORTE m e ate ALTURA_CORTE m de altura', () => {
  const bola = { x: 8, y: 34, z: 1.5 };
  assert.equal(podeCortar('casa', { x: 8 + ALCANCE_CORTE - 0.1, y: 34 }, bola), true);
  assert.equal(podeCortar('casa', { x: 8 + ALCANCE_CORTE + 0.1, y: 34 }, bola), false);
  assert.equal(podeCortar('casa', { x: 8, y: 34 }, { ...bola, z: ALTURA_CORTE + 0.1 }), false);
  assert.equal(podeCortar('casa', { x: 8, y: 34 }, { ...bola, z: ALTURA_CORTE }), true);
  // Fora da area dele (a bola esta na area adversaria) ele nao corta.
  assert.equal(podeCortar('visitante', { x: 8, y: 34 }, bola), false);
  assert.equal(podeCortar('visitante', { x: L - 8, y: 34 }, { ...bola, x: L - 8 }), true);
});

test('ehCruzamento: passe do lado do ultimo terco para a grande area e cruzamento; passe curto, lancamento e passe sem mira nao', () => {
  assert.equal(ehCruzamento({ time: 'casa', x: 90, y: 8, xDest: 96, yDest: 34 }), true);
  assert.equal(ehCruzamento({ time: 'visitante', x: 15, y: 60, xDest: 9, yDest: 34 }), true);
  assert.equal(ehCruzamento({ time: 'casa', x: 60, y: 30, xDest: 70, yDest: 30 }), false);
  assert.equal(ehCruzamento({ time: 'casa', x: 40, y: 30, xDest: 90, yDest: 34 }), false);
  assert.equal(ehCruzamento({ time: 'casa', x: 90, y: 8, xDest: null, yDest: null }), false);
  assert.equal(escolherToque('casa', { x: 90, y: 8 }, { x: 96, y: 34 }), 'cruzamento');
});

test('cortarCruzamento: para o fundo a bola cruza a linha fora das traves (nunca gol contra); afastada, fica no campo e vai para a frente (os dois gols)', () => {
  for (const time of ['casa', 'visitante']) {
    const alea = criarAleatorio(5);
    let fundos = 0;
    let afastadas = 0;
    for (let i = 0; i < 600; i++) {
      // Bola na grande area (ate 16 m da linha, +-18 m do centro), onde o defensor a corta.
      const x = 2 + 14 * alea.proximo();
      const y = MEIO + (alea.proximo() * 2 - 1) * 18;
      const bola = time === 'casa' ? bolaEm(x, y) : bolaEm(L - x, W - y);
      const c = cortarCruzamento({ time, bola }, alea);
      const saida = rolarAteSair({ ...bola, vx: c.vx, vy: c.vy, vz: c.vz });
      if (c.fundo) {
        fundos += 1;
        assert.ok(saida, `${time}: a bola cortada para o fundo saiu`);
        assert.equal(saida.tipo, 'fundo', `${time}: ${saida.tipo} em y ${saida.y.toFixed(2)}`);
        assert.ok(Math.abs(saida.y - MEIO) >= CAMPO.golLargura / 2);
        assert.equal(saida.x, time === 'casa' ? 0 : L);
      } else {
        afastadas += 1;
        assert.equal(saida, null, `${time}: a bola afastada fica no campo`);
        const frente = time === 'casa' ? c.vx : -c.vx;
        assert.ok(frente > 0, `${time}: afastada para a frente (${c.vx})`);
      }
    }
    assert.ok(fundos >= 200 && afastadas >= 200, `${time}: fundo ${fundos}, afastada ${afastadas}`);
  }
});

/** Cruzamento do lado direito do ataque da casa para a marca do penalti, com os defensores onde o jogo os pos. */
function cruzar({ seed }) {
  const { sim, interno } = criarNucleoSimulacao({
    casa: criarEsquema('4-3-3'),
    visitante: criarEsquema('4-4-2'),
    cenario: 'ataque_posicional',
    seed,
    duracao: 30,
  });
  sim.avancar(0.3);
  const origem = { x: 92, y: 6 };
  const alvo = { x: L - 11, y: MEIO };
  const c = interno.corpo('casa-7');
  c.x = origem.x;
  c.y = origem.y;
  // Os dois atacantes e a defesa visitante guardam a grande area.
  Object.assign(interno.corpo('casa-9'), { x: L - 11, y: MEIO });
  interno.bola.x = origem.x;
  interno.bola.y = origem.y;
  const p = parametrosAereos('cruzamento', Math.hypot(alvo.x - origem.x, alvo.y - origem.y), 25);
  lancar(interno.bola, p.velocidade, p.angulo, Math.atan2(alvo.y - origem.y, alvo.x - origem.x));
  // A defesa visitante guarda a grande area (o recebedor nao esta impedido).
  for (const [num, x, y] of [[2, 97, 30], [3, 97, 38], [4, 95, 24], [5, 95, 44]]) Object.assign(interno.corpo(`visitante-${num}`), { x, y, vx: 0, vy: 0 });
  const n0 = sim.eventos().length;
  interno.registrarPasse({ de: 'casa-7', para: 'casa-9', xDest: alvo.x, yDest: alvo.y });
  sim.avancar(6);
  return { sim, novos: sim.eventos().slice(n0) };
}

test('cruzamento cortado pelo defensor: o passe fecha como interceptado e a bola pode sair pela linha de fundo (escanteio de quem cruzou) ou ser afastada (seeds 1-60)', () => {
  let cortados = 0;
  let escanteios = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const { novos } = cruzar({ seed });
    const passe = novos.find((e) => e.tipo === 'passe');
    const esc = novos.find((e) => e.tipo === 'escanteio');
    if (passe.resultado === 'interceptado') {
      cortados += 1;
      // Contrato 1.3: o corte tira a bola do ataque, entao o time que defendeu recupera a posse.
      assert.ok(novos.some((e) => e.tipo === 'recuperacao' && e.time === 'visitante' && e.t >= passe.t), `seed ${seed}: corte sem recuperacao`);
    }
    // Escanteio sem chute no meio: so pode ter vindo do corte (com chute, a espalmada do goleiro tambem gera escanteio).
    if (esc && !novos.some((e) => e.tipo === 'chute')) {
      assert.equal(esc.time, 'casa', `seed ${seed}: escanteio de quem cruzou`);
      assert.equal(passe.resultado, 'interceptado', `seed ${seed}: o cruzamento foi cortado (${passe.resultado})`);
      escanteios += 1;
    }
    assert.ok(!novos.some((e) => e.tipo === 'gol' && e.de === null), `seed ${seed}: sem gol sem autor`);
  }
  assert.ok(cortados >= 12, `cruzamentos cortados: ${cortados} de 60`);
  assert.ok(escanteios >= 3, `escanteios por corte: ${escanteios} de 60`);
});

test('portador no lado do ultimo terco sem companheiro na area nao cruza: o passe escolhido nao e cruzamento (casa e visitante)', () => {
  for (const time of ['casa', 'visitante']) {
    const m = (x, y) => espelho({ x, y }, time);
    const q = (num, x, y, f) => {
      const p = m(x, y);
      return J(num, p.x, p.y, f, time);
    };
    const a = (num, x, y, f) => {
      const p = m(x, y);
      return J(num, p.x, p.y, f, oposto(time));
    };
    const portador = q(7, 90, 8, 'ponta');
    const esquema = structuredClone(criarEsquema('4-3-3').jogadores.find((j) => j.id === 7));
    esquema.passes = [];
    // Todos os companheiros longe da grande area adversaria (x <= 60 m do proprio campo).
    const entrada = {
      time,
      portador,
      esquema,
      companheiros: [q(9, 50, 34, 'atacante'), q(10, 40, 40, 'ponta'), q(8, 60, 34, 'meia'), q(5, 30, 30, 'zagueiro')],
      adversarios: [a(1, 104, 34, 'goleiro'), a(2, 96, 30, 'zagueiro'), a(3, 96, 38, 'zagueiro'), a(4, 92, 26, 'lateral'), a(6, 80, 34, 'volante')],
    };
    const d = decidirComBola(entrada);
    assert.notEqual(d.opcao?.toque, 'cruzamento', `${time}: sem ninguem na area nao cruza (${d.tipo}, ${d.opcao?.toque})`);
  }
});
