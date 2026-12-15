// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarNucleoSimulacao, criarSimulacao } from '../../src/sim/simulacao.js';
import { medirConducao } from '../fixtures/conducao-medida.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { estatisticas } from '../../src/analise/estatisticas.js';
import { redePasses } from '../../src/analise/rede-passes.js';
import { TEMPO_MIN_POSSE } from '../../src/sim/ia/com-bola.js';
import {
  MARGEM_TOQUE,
  RAIO_CAMINHO_LIVRE,
  TOQUE_MAX,
  TOQUE_MIN,
  ensaiarToque,
  planejarToque,
  velocidadeDoToque,
} from '../../src/sim/ia/conducao-rapida.js';

/** B43 (D41, D44): condução em velocidade: toque curto rasteiro à frente, corrida até a bola e domínio de novo. */

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** @param {number} x @param {number} y @param {number} [vx] @param {number} [vy] */
const J = (x, y, vx = 0, vy = 0) => ({ id: 'casa-8', num: 8, funcao: 'meia', x, y, vx, vy, velMax: 8.5, aceleracao: 3.5 });
const adv = (x, y) => ({ id: 'visitante-5', num: 5, funcao: 'volante', x, y, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5 });

// ------------------------------------------------------------------ funções puras (ia/conducao-rapida.js)

test('ensaio: a bola do toque sai a mais que a do jogador, ele a alcança, e o afastamento cresce com a velocidade', () => {
  const dir = { x: 1, y: 0 };
  const a = ensaiarToque(J(30, 34, 6, 0), dir, 8);
  const b = ensaiarToque(J(30, 34, 6, 0), dir, 10);
  assert.ok(a.retomou && b.retomou);
  assert.ok(b.afastamento > a.afastamento, `${a.afastamento} < ${b.afastamento}`);
  // Mesma entrada, mesmo resultado (sem aleatoriedade).
  assert.deepEqual(ensaiarToque(J(30, 34, 6, 0), dir, 10), b);
});

test('velocidade do toque: o ensaio dela dá o afastamento pedido (2 a 4 m), com o jogador parado ou correndo', () => {
  for (const [vx, afastamento] of [[0, 2], [0, 3], [4, 2.5], [8, 3], [8.5, 4]]) {
    const dir = { x: 1, y: 0 };
    const v = velocidadeDoToque(J(30, 34, vx, 0), dir, afastamento);
    assert.notEqual(v, null);
    const e = ensaiarToque(J(30, 34, vx, 0), dir, /** @type {number} */ (v));
    assert.ok(e.retomou, `vx ${vx}: nao retomou`);
    assert.ok(Math.abs(e.afastamento - afastamento) < 0.05, `vx ${vx}: afastamento ${e.afastamento} (pedido ${afastamento})`);
  }
});

test('planejarToque: campo livre da o toque; adversario a menos de 5 m do caminho nao; atras de quem corre contra o alvo nao', () => {
  const livre = planejarToque({ portador: J(30, 34, 5, 0), alvo: { x: 35, y: 34 }, adversarios: [adv(80, 10)], afastamento: 3 });
  assert.ok(livre);
  assert.ok(Math.abs(livre.afastamento - 3) < 0.1, `afastamento ${livre.afastamento}`);
  assert.ok(livre.direcao.x > 0.99);
  assert.ok(livre.retomada.x > 30 + 5, `retomada em ${livre.retomada.x}`);
  // Adversario a 4,5 m do trecho portador -> alvo.
  assert.equal(planejarToque({ portador: J(30, 34, 5, 0), alvo: { x: 35, y: 34 }, adversarios: [adv(33, 34 + RAIO_CAMINHO_LIVRE - 0.5)], afastamento: 3 }), null);
  // Adversario na reta, depois do alvo, ainda no caminho da retomada (a 12 m).
  assert.equal(planejarToque({ portador: J(30, 34, 5, 0), alvo: { x: 35, y: 34 }, adversarios: [adv(42, 34)], afastamento: 3 }), null);
  // Correndo para tras (-x) com o alvo a frente (+x): a bola ficaria atras dele.
  assert.equal(planejarToque({ portador: J(30, 34, -6, 0), alvo: { x: 35, y: 34 }, adversarios: [], afastamento: 3 }), null);
});

test('planejarToque: a retomada fica a pelo menos MARGEM_TOQUE m das linhas (a bola nao sai por causa do toque)', () => {
  // Rumo a linha de fundo (x = 105) a 12 m dela: com o toque longo a retomada passaria da linha; o plano nunca passa.
  for (const x of [80, 86, 90, 93, 96]) {
    const p = planejarToque({ portador: J(x, 34, 8, 0), alvo: { x: x + 5, y: 34 }, adversarios: [], afastamento: 3.5 });
    if (!p) continue;
    assert.ok(p.retomada.x <= CAMPO.comprimento - MARGEM_TOQUE + 1e-9, `x ${x}: retomada em ${p.retomada.x}`);
  }
  // Rumo a lateral.
  for (const y of [50, 56, 60, 63]) {
    const p = planejarToque({ portador: J(40, y, 0, 6), alvo: { x: 40, y: y + 5 }, adversarios: [], afastamento: 3.5 });
    if (!p) continue;
    assert.ok(p.retomada.y <= CAMPO.largura - MARGEM_TOQUE + 1e-9, `y ${y}: retomada em ${p.retomada.y}`);
  }
  // Colado na linha: sem toque.
  assert.equal(planejarToque({ portador: J(104, 34, 5, 0), alvo: { x: 104, y: 34 }, adversarios: [], afastamento: 3 }), null);
});

test('planejarToque: sem espaco para o afastamento sorteado usa o minimo (TOQUE_MIN)', () => {
  const p = planejarToque({ portador: J(70, 34, 8, 0), alvo: { x: 75, y: 34 }, adversarios: [], afastamento: TOQUE_MAX });
  const q = planejarToque({ portador: J(70, 34, 8, 0), alvo: { x: 75, y: 34 }, adversarios: [], afastamento: TOQUE_MIN });
  assert.ok(q);
  if (p) assert.ok(p.retomada.x <= CAMPO.comprimento - MARGEM_TOQUE);
  assert.ok(Math.abs(q.afastamento - TOQUE_MIN) < 0.1);
});

// ------------------------------------------------------------------ na simulacao

/** Todos longe da jogada e parados no lugar (refeitos a cada passo, como em avanco-portador); o portador com a bola no ponto. */
function montar({ portador = 'casa-8', onde = [30, 34], extras = {}, seed = 4, duracao = 60, passes = true, fundo = false } = {}) {
  const casa = criarEsquema('4-3-3');
  if (!passes) for (const j of casa.jogadores) j.passes = [];
  const { sim, interno } = criarNucleoSimulacao({ casa, visitante: criarEsquema('4-4-2'), seed, duracao });
  /** @type {Record<string, [number, number]>} */
  const lugares = { [portador]: onde, ...extras };
  let ic = 0;
  let iv = 0;
  for (const j of sim.estado().jogadores) {
    if (lugares[j.id]) continue;
    if (fundo) {
      // Todos no fundo do campo adversario (companheiros a 100 m, adversarios atras deles): nenhum passe vale a pena e ninguem fica impedido.
      lugares[j.id] = j.time === 'casa' ? [100, 4 + 6 * ic++] : [104, 4 + 6 * iv++];
      continue;
    }
    lugares[j.id] = j.time === 'casa' ? [4 + 2 * ic++, 2] : [96 + (iv % 4) * 2, 66 - Math.floor(iv / 4) * 2];
    if (j.time === 'visitante') iv++;
  }
  /** Repõe quem não é o portador no lugar (parados, sem IA). */
  const congelar = () => {
    for (const [id, p] of Object.entries(lugares)) {
      if (id === portador) continue;
      Object.assign(interno.corpo(id), { x: p[0], y: p[1], vx: 0, vy: 0 });
    }
  };
  congelar();
  const c = interno.corpo(portador);
  Object.assign(c, { x: onde[0], y: onde[1], vx: 0, vy: 0 });
  Object.assign(interno.bola, { x: c.x, y: c.y });
  interno.dominar(portador);
  return { sim, interno, congelar };
}

/**
 * Roda até `limite` s, um passo de física por vez, e chama `aoPasso(estado, toqueNovo)`. `toqueNovo` é true no passo em que a bola
 * ganha mais de 3 m/s com o dono null e a posse com o time (o toque curto): a retomada e o toque seguinte podem cair no mesmo
 * passo de IA, então "dono voltou a ser o jogador" não basta para contá-los.
 */
function rodar(m, limite, aoPasso) {
  let vAntes = 0;
  while (m.sim.estado().t < limite && !m.sim.terminou()) {
    m.congelar();
    m.sim.passo();
    const e = m.sim.estado();
    const v = Math.hypot(e.bola.vx, e.bola.vy);
    aoPasso(e, e.bola.dono === null && e.posse !== null && v - vAntes > 3);
    vAntes = v;
  }
}

test('campo livre: o portador da o toque (bola sem dono, posse do time, nenhum passe nem recuperacao) e retoma a propria bola', () => {
  const m = montar();
  let toques = 0;
  let retomou = false;
  let maisLonge = 0;
  /** @type {number | null} */
  let t1 = null;
  rodar(m, 2.5, (e, novo) => {
    if (novo) {
      toques++;
      t1 ??= e.t;
    }
    if (e.bola.dono === null) {
      assert.equal(e.posse, 'casa', `t=${e.t}: a posse segue com o time`);
      const j = e.jogadores.find((p) => p.id === 'casa-8');
      assert.equal(j.estado, 'com_bola', `t=${e.t}: o jogador segue com_bola`);
      assert.ok(e.bola.z <= 0.11 + 1e-9, 'rasteira');
      maisLonge = Math.max(maisLonge, dist(e.bola, j));
    } else if (toques > 0) retomou = true;
  });
  assert.ok(toques >= 1, 'nao deu o toque');
  assert.ok(t1 !== null && t1 >= TEMPO_MIN_POSSE - 0.01 && t1 <= TEMPO_MIN_POSSE + 0.2, `primeiro toque em t=${t1}`);
  // Afastamento entre a bola e o jogador: de 2 a 4 m (com folga do ensaio contra o jogo de 10 Hz).
  assert.ok(maisLonge >= TOQUE_MIN - 0.3 && maisLonge <= TOQUE_MAX + 0.7, `afastamento maximo ${maisLonge}`);
  // Mais adiante ele retoma a propria bola (dono de novo) sem nenhum evento: nem passe, nem chute, nem recuperacao, nem desarme.
  // (a retomada pode cair no mesmo passo de IA do toque seguinte: conta como retomada o dono de volta ou um toque novo)
  rodar(m, 4, (e, novo) => {
    if (e.bola.dono === 'casa-8' || novo) retomou = true;
  });
  assert.ok(retomou, 'nao retomou a bola');
  assert.ok(m.interno.corpo('casa-8').x > 30 + 5, 'nao avancou');
  assert.deepEqual(m.sim.eventos().filter((ev) => ev.t <= 2.6), [], 'o toque curto nao gera evento');
});

test('varios toques seguidos nao geram nenhum evento de passe, chute, recuperacao ou desarme (so o passe de decisao, depois)', () => {
  const m = montar({ onde: [8, 34], fundo: true });
  let toques = 0;
  let ate = Infinity;
  rodar(m, 12, (e, novo) => {
    if (novo) toques++;
    const evs = m.sim.eventos();
    if (evs.length > 0 && ate === Infinity) ate = e.t;
    if (evs.length === 0) assert.equal(e.posse, 'casa');
  });
  assert.ok(toques >= 3, `so ${toques} toque(s)`);
  const primeiro = m.sim.eventos()[0];
  assert.ok(primeiro, 'nao decidiu');
  assert.ok(primeiro.tipo === 'passe' || primeiro.tipo === 'chute', primeiro.tipo);
  assert.ok(m.sim.eventos().every((ev) => ev.tipo !== 'recuperacao' && ev.tipo !== 'desarme'));
});

test('adversario perto do portador: ele conduz colada (sem toque), como hoje', () => {
  // A 3,5 m na frente do portador: dentro dos 5 m de qualquer direcao da conducao. Fica parado no lugar (refeito a cada passo).
  const m = montar({ extras: { 'visitante-5': [33.5, 34] } });
  let amostras = 0;
  rodar(m, 1.2, (e, novo) => {
    assert.equal(novo, false, `t=${e.t}: deu o toque com adversario a 3,5 m`);
    if (e.t >= TEMPO_MIN_POSSE) {
      assert.equal(e.bola.dono, 'casa-8', `t=${e.t}`);
      amostras++;
    }
  });
  assert.ok(amostras > 20);
});

test('toque na bola: o goleiro nao da toque (segura a bola como antes)', () => {
  const gk = criarEsquema('4-3-3').jogadores.find((j) => j.funcao === 'goleiro').id;
  const m = montar({ portador: `casa-${gk}`, onde: [5, 34] });
  rodar(m, 1.4, (e) => assert.equal(e.bola.dono, `casa-${gk}`));
});

// ------------------------------------------------------------------ D44: o relogio da posse segue contando

test('D44: retomar a propria bola depois do toque curto nao zera o relogio da posse nem o criterio de avanco (B38)', () => {
  const m = montar({ onde: [8, 34], duracao: 30, fundo: true });
  const inicio = m.interno.inicioPosse();
  assert.equal(inicio, 0);
  let toques = 0;
  let janelas = 0;
  /** @type {{ dist: number, t: number } | null} */
  let progressoNoToque = null;
  rodar(m, 9, (e, novo) => {
    if (novo) toques++;
    // O dono muda so se alguem domina: com todos parados longe, o relogio e o do primeiro dominio ate a decisao.
    if (m.sim.eventos().length === 0) assert.equal(m.interno.inicioPosse(), inicio, `t=${e.t}: o relogio da posse foi zerado`);
    if (e.bola.dono === null && e.posse === 'casa' && m.sim.eventos().length === 0) {
      janelas++;
      // O avanco (B38) tambem segue: o registro do ultimo ganho de 1 m nao some enquanto a bola rola.
      const p = m.interno.progresso();
      if (e.t > 0.5) {
        assert.notEqual(p, null, `t=${e.t}: o criterio de avanco foi zerado no toque`);
        if (progressoNoToque && p) assert.ok(p.t >= progressoNoToque.t - 1e-9, `t=${e.t}: o avanco voltou no tempo`);
        progressoNoToque = p;
      }
    }
  });
  assert.ok(toques >= 2, `so ${toques} toque(s)`);
  assert.ok(janelas > 60, `so ${janelas} passos com a bola solta do toque`);
});

// ------------------------------------------------------------------ prova: partida (seeds 1 a 12, 300 s)

/**
 * Base medida no HEAD sem a B43 (commit a606447, 4-3-3 posse x 4-4-2 pressao alta, seeds 1 a 12, 300 s, `medirConducao`):
 * 540 amostras de condução livre (jogador de linha com a bola, depois de 0,3 s de posse, nenhum adversario a menos de 5 m do trecho
 * até o alvo), velocidade media de 50,4% da velMax (4,37 m/s), 59 perdas de posse durante a condução, 1985 passes e 379 recuperações.
 */
const BASE = { amostras: 540, fracaoVelMax: 0.5038, perdas: 59, passes: 1985, recuperacoes: 379 };

test('prova (seeds 1 a 12, 300 s): a velocidade do portador com campo livre sobe a 70% da velMax, perdas na conducao ate 1,5 x a base', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
  const m = medirConducao(seeds, 300);
  assert.ok(m.amostras >= BASE.amostras, `so ${m.amostras} amostras de conducao livre (base ${BASE.amostras})`);
  assert.ok(m.fracaoVelMax >= 0.7, `velocidade media ${(100 * m.fracaoVelMax).toFixed(1)}% da velMax (base ${(100 * BASE.fracaoVelMax).toFixed(1)}%)`);
  assert.ok(m.perdas <= 1.5 * BASE.perdas, `${m.perdas} perdas na conducao (base ${BASE.perdas}, teto ${1.5 * BASE.perdas})`);
  // O toque curto aconteceu de fato e nao e evento nenhum (nem passe, nem chute, nem recuperacao, nem desarme).
  assert.ok(m.janelas >= 20, `so ${m.janelas} toques curtos nas 12 partidas`);
  assert.equal(m.eventosNoToque, 0, 'evento durante o toque curto');
  // B23: nenhuma bola saiu de jogo no meio de um toque (a bola do toque freia na linha).
  assert.equal(m.saidasNoToque, 0, 'bola saiu durante o toque curto');
});

test('E2 e E3: com a bola sem dono no toque, as estatisticas e a rede de passes contam so os eventos (passes certos e recuperacoes reais)', () => {
  for (const seed of [1, 2, 3]) {
    const sim = criarSimulacao({ casa: ESQUEMAS_PRONTOS.posse433(), visitante: ESQUEMAS_PRONTOS.pressaoAlta442(), seed, duracao: 300 });
    while (!sim.terminou()) sim.passo();
    const eventos = sim.eventos();
    const h = sim.historico();
    assert.ok(h.some((s) => s.fase === 'jogo' && s.bola.dono === null && s.posse !== null), `seed ${seed}: sem toque curto`);
    const est = estatisticas(eventos, h);
    for (const time of ['casa', 'visitante']) {
      const passes = eventos.filter((e) => e.tipo === 'passe' && e.time === time);
      assert.equal(est[time].passesCertos, passes.filter((e) => e.resultado === 'certo').length, `${time} passes certos`);
      assert.equal(est[time].recuperacoes, eventos.filter((e) => e.tipo === 'recuperacao' && e.time === time).length, `${time} recuperacoes`);
      const rede = redePasses(eventos, h, time);
      assert.equal(rede.arestas.reduce((a, r) => a + r.n, 0), passes.filter((e) => e.resultado === 'certo').length, `${time} rede de passes`);
    }
    // Todo passe tem passador e destinatario diferentes: nenhum toque de conducao virou passe para si mesmo.
    assert.ok(eventos.filter((e) => e.tipo === 'passe').every((e) => e.de !== e.para));
    // O historico segue so de leitura e a posse do snapshot e a do toque (nunca null no meio dele, com o dono null e o jogador com_bola).
    for (const s of h) {
      if (s.fase !== 'jogo' || s.bola.dono !== null) continue;
      const comBola = s.jogadores.filter((j) => j.estado === 'com_bola');
      if (s.posse !== null) assert.ok(comBola.some((j) => j.time === s.posse), `t=${s.t}: posse ${s.posse} sem jogador com_bola`);
    }
  }
});
