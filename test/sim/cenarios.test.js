import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listarCenarios, montarCenario, obterCenario } from '../../src/sim/cenarios.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema, FORMACOES, paraMetros } from '../../src/nucleo/esquema.js';
import { CAMPO, JOGADOR } from '../../src/nucleo/campo.js';
import { restringirNaSaida } from '../../src/sim/regras.js';

const IDS = ['saida_goleiro', 'ataque_posicional', 'contra_ataque_3v2', 'pressao_alta', 'partida'];
const M = JOGADOR.margemCampo + 1e-9;

function criar(cenario, extra = {}) {
  return criarSimulacao({
    casa: criarEsquema('4-3-3'),
    visitante: criarEsquema('4-4-2'),
    cenario,
    seed: 5,
    ...extra,
  });
}

/** Posição (metros) de cada jogador do esquema numa foto. */
function foto(esquema, time, nome) {
  return Object.fromEntries(esquema.jogadores.map((j) => [`${time}-${j.id}`, paraMetros(j.posicoes[nome], time)]));
}

function porId(snap) {
  return Object.fromEntries(snap.jogadores.map((j) => [j.id, j]));
}

test('listarCenarios devolve os 5 ids do contrato, nomes e duracoes padrao', () => {
  const lista = listarCenarios();
  assert.deepEqual(lista.map((c) => c.id), IDS);
  assert.deepEqual(lista.map((c) => c.duracaoPadrao), [30, 30, 20, 30, 300]);
  assert.deepEqual(lista.map((c) => c.nome), [
    'Saída de bola do goleiro',
    'Ataque posicional',
    'Contra-ataque 3v2',
    'Defesa contra a pressão alta',
    'Partida corrida',
  ]);
  for (const c of lista) assert.deepEqual(Object.keys(c).sort(), ['duracaoPadrao', 'id', 'nome']);
});

test('listarCenarios devolve copias: mexer nelas nao muda a lista', () => {
  const a = listarCenarios();
  a[0].duracaoPadrao = 1;
  a.pop();
  assert.equal(listarCenarios().length, 5);
  assert.equal(listarCenarios()[0].duracaoPadrao, 30);
});

test('obterCenario e montarCenario: id desconhecido (inclusive nomes de Object) nao existe', () => {
  assert.equal(obterCenario('inexistente'), null);
  assert.equal(obterCenario('toString'), null);
  assert.equal(obterCenario('__proto__'), null);
  assert.throws(() => montarCenario('inexistente', {}), /Cenário/);
  assert.throws(() => criar('toString'), /Cenário/);
});

test('cada cenario cria simulacao valida e roda a duracao padrao sem erro', () => {
  for (const c of listarCenarios()) {
    // A partida corrida tem 300 s: aqui roda 20 s dela, o resto da prova e a duracao padrao dos demais.
    const duracao = c.id === 'partida' ? 20 : undefined;
    const sim = criar(c.id, duracao ? { duracao } : {});
    assert.equal(sim.estado().jogadores.length, 22, c.id);
    assert.equal(sim.terminou(), false, c.id);
    sim.avancar(duracao ?? c.duracaoPadrao);
    assert.equal(sim.terminou(), true, c.id);
    const fim = sim.estado();
    assert.equal(fim.fase, 'fim', c.id);
    assert.ok(Math.abs(fim.t - (duracao ?? c.duracaoPadrao)) < 1e-6, c.id);
    for (const j of fim.jogadores) {
      assert.ok(Number.isFinite(j.x) && Number.isFinite(j.y), `${c.id} ${j.id}`);
      assert.ok(j.x >= -M && j.x <= CAMPO.comprimento + M && j.y >= -M && j.y <= CAMPO.largura + M, `${c.id} ${j.id} fora da margem`);
    }
  }
});

test('a duracao padrao vem do cenario e a opcao duracao a sobrepoe', () => {
  const sim = criar('contra_ataque_3v2');
  sim.avancar(19.9);
  assert.equal(sim.terminou(), false);
  sim.avancar(0.2);
  assert.equal(sim.terminou(), true);
  const curta = criar('contra_ataque_3v2', { duracao: 2 });
  curta.avancar(2);
  assert.equal(curta.terminou(), true);
});

test('mesma entrada, mesmo cenario: estados e eventos identicos', () => {
  for (const id of IDS) {
    const a = criar(id, { duracao: 8 });
    const b = criar(id, { duracao: 8 });
    a.avancar(8);
    b.avancar(8);
    assert.deepEqual(a.estado(), b.estado(), id);
    assert.deepEqual(a.eventos(), b.eventos(), id);
  }
});

test('esquema invalido continua lancando em qualquer cenario', () => {
  const ruim = criarEsquema('4-4-2');
  ruim.jogadores[0].funcao = 'zagueiro';
  for (const id of IDS) {
    assert.throws(() => criarSimulacao({ casa: ruim, visitante: criarEsquema('4-4-2'), cenario: id }), Error, id);
  }
});

test('partida: comeca em saida, bola no centro com um cobrador da casa, os demais na foto de defesa (no proprio campo e os visitantes fora do circulo central, D25)', () => {
  for (const f of FORMACOES) {
    const casa = criarEsquema(f);
    const visitante = criarEsquema('4-4-2');
    const e = criarSimulacao({ casa, visitante, cenario: 'partida' }).estado();
    assert.equal(e.fase, 'saida', f);
    assert.deepEqual([e.bola.x, e.bola.y], [CAMPO.comprimento / 2, CAMPO.largura / 2], f);
    assert.equal(e.posse, 'casa', f);
    const dono = e.bola.dono;
    assert.match(dono, /^casa-\d+$/, f);
    const cobrador = porId(e)[dono];
    assert.notEqual(cobrador.funcao, 'goleiro', f);
    assert.equal(cobrador.estado, 'reposicao', f);
    assert.deepEqual([cobrador.x, cobrador.y], [CAMPO.comprimento / 2, CAMPO.largura / 2], f);
    const esperado = { ...foto(casa, 'casa', 'defesa'), ...foto(visitante, 'visitante', 'defesa') };
    for (const j of e.jogadores) {
      if (j.id === dono) continue;
      // D25: a foto de defesa vale onde já é permitida; quem a tem no campo adversário ou no círculo central é recolocado.
      const alvo = restringirNaSaida(esperado[j.id], j.time, j.time !== 'casa');
      // D11: quem ficaria a menos de 0,8 m de outro (ex.: ao lado do cobrador, na linha do meio) é separado dele.
      const apertado = e.jogadores.some((o) => {
        if (o.id === j.id) return false;
        const po = o.id === dono ? { x: cobrador.x, y: cobrador.y } : restringirNaSaida(esperado[o.id], o.time, o.time !== 'casa');
        return Math.hypot(po.x - alvo.x, po.y - alvo.y) < 0.8;
      });
      if (!apertado) assert.deepEqual({ x: j.x, y: j.y }, alvo, `${f} ${j.id}`);
      else assert.deepEqual(restringirNaSaida(j, j.time, j.time !== 'casa'), { x: j.x, y: j.y }, `${f} ${j.id} (separado, ainda na regiao permitida)`);
    }
  }
});

test('partida: o primeiro toque da saida de bola e um passe do cobrador (varias formacoes e seeds)', () => {
  for (const f of FORMACOES) {
    for (const seed of [1, 2, 3, 42]) {
      const sim = criar('partida', { casa: criarEsquema(f), seed, duracao: 20 });
      const dono = sim.estado().bola.dono;
      sim.avancar(6);
      const ev = sim.eventos();
      assert.ok(ev.length > 0, `${f} seed ${seed}: sem evento`);
      assert.equal(ev[0].tipo, 'passe', `${f} seed ${seed}`);
      assert.equal(ev[0].de, dono, `${f} seed ${seed}`);
      assert.equal(ev[0].time, 'casa', `${f} seed ${seed}`);
      assert.ok(ev[0].t >= 1 - 1e-9, `${f} seed ${seed}: o passe sai depois da pausa da saida`);
    }
  }
});

test('partida: a fase saida dura a pausa da reposicao e depois volta a jogo', () => {
  const sim = criar('partida', { duracao: 20 });
  assert.equal(sim.estado().fase, 'saida');
  sim.avancar(0.5);
  assert.equal(sim.estado().fase, 'saida');
  assert.equal(sim.eventos().length, 0);
  sim.avancar(1);
  assert.equal(sim.estado().fase, 'jogo');
});

test('saida_goleiro: bola com o goleiro da casa, visitante na foto de defesa', () => {
  for (const f of FORMACOES) {
    const casa = criarEsquema(f);
    const visitante = criarEsquema('4-3-3');
    const e = criarSimulacao({ casa, visitante, cenario: 'saida_goleiro' }).estado();
    const goleiro = casa.jogadores.find((j) => j.funcao === 'goleiro');
    assert.equal(e.bola.dono, `casa-${goleiro.id}`, f);
    assert.equal(e.posse, 'casa', f);
    assert.equal(e.fase, 'jogo', f);
    const g = porId(e)[`casa-${goleiro.id}`];
    assert.deepEqual([e.bola.x, e.bola.y], [g.x, g.y], f);
    const defesa = foto(visitante, 'visitante', 'defesa');
    for (const j of e.jogadores.filter((x) => x.time === 'visitante')) assert.deepEqual({ x: j.x, y: j.y }, defesa[j.id], `${f} ${j.id}`);
  }
});

test('saida_goleiro: o goleiro passa a bola adiante (evento de passe da casa) nos primeiros segundos', () => {
  const sim = criar('saida_goleiro');
  sim.avancar(6);
  const passe = sim.eventos().find((ev) => ev.tipo === 'passe' || ev.tipo === 'chute');
  assert.ok(passe, 'sem primeiro toque');
  assert.equal(passe.time, 'casa');
});

test('ataque_posicional: casa com a bola no meio-campo na foto de ataque, visitante em defesa', () => {
  for (const f of FORMACOES) {
    const casa = criarEsquema(f);
    const visitante = criarEsquema('5-4-1');
    const e = criarSimulacao({ casa, visitante, cenario: 'ataque_posicional' }).estado();
    assert.equal(e.posse, 'casa', f);
    assert.ok(e.bola.dono && e.bola.dono.startsWith('casa-'), f);
    assert.notEqual(porId(e)[e.bola.dono].funcao, 'goleiro', f);
    assert.ok(e.bola.x >= 0.35 * CAMPO.comprimento - 1e-9 && e.bola.x <= 0.65 * CAMPO.comprimento + 1e-9, `${f}: bola em x=${e.bola.x}`);
    const ataque = foto(casa, 'casa', 'ataque');
    const defesa = foto(visitante, 'visitante', 'defesa');
    for (const j of e.jogadores) {
      if (j.id === e.bola.dono) {
        assert.equal(j.y, ataque[j.id].y, `${f} ${j.id}`);
        continue;
      }
      const esperado = j.time === 'casa' ? ataque[j.id] : defesa[j.id];
      assert.deepEqual({ x: j.x, y: j.y }, esperado, `${f} ${j.id}`);
    }
  }
});

test('contra_ataque_3v2: 3 atacantes da casa com a bola e 2 defensores do visitante a frente dela', () => {
  for (const fc of FORMACOES) {
    for (const fv of FORMACOES) {
      const casa = criarEsquema(fc);
      const visitante = criarEsquema(fv);
      const e = criarSimulacao({ casa, visitante, cenario: 'contra_ataque_3v2' }).estado();
      const linha = (time) => e.jogadores.filter((j) => j.time === time && j.funcao !== 'goleiro');
      const bolaX = e.bola.x;
      const atacantes = linha('casa').filter((j) => j.x >= bolaX - 3);
      assert.equal(atacantes.length, 3, `${fc} x ${fv}: atacantes da casa`);
      assert.ok(atacantes.some((j) => j.id === e.bola.dono), `${fc} x ${fv}: dono entre os atacantes`);
      const defensores = linha('visitante').filter((j) => j.x > bolaX);
      assert.equal(defensores.length, 2, `${fc} x ${fv}: defensores a frente da bola`);
      // Os demais jogadores de linha ficam atras da jogada.
      for (const j of [...linha('casa'), ...linha('visitante')]) {
        if (atacantes.includes(j) || defensores.includes(j)) continue;
        assert.ok(j.x < bolaX - 3, `${fc} x ${fv}: ${j.id} em x=${j.x} nao esta atras da jogada`);
      }
      // Os defensores sao da defesa quando o esquema tem zagueiros/laterais.
      for (const d of defensores) assert.ok(['zagueiro', 'lateral'].includes(d.funcao), `${fc} x ${fv}: ${d.id} ${d.funcao}`);
      for (const a of atacantes) assert.ok(['atacante', 'ponta', 'meia'].includes(a.funcao) || fc === '5-4-1', `${fc} x ${fv}: ${a.id} ${a.funcao}`);
      assert.equal(e.posse, 'casa');
    }
  }
});

test('contra_ataque_3v2: o contra-ataque nao e uma partida parada, a bola avanca nos primeiros segundos', () => {
  const sim = criar('contra_ataque_3v2');
  const x0 = sim.estado().bola.x;
  sim.avancar(5);
  assert.ok(sim.eventos().length > 0, 'nenhum evento em 5 s');
  assert.ok(Math.abs(sim.estado().bola.x - x0) > 0.5 || sim.eventos().some((ev) => ev.tipo === 'passe' || ev.tipo === 'chute'));
});

test('pressao_alta: bola com o zagueiro da casa, visitante na foto de ataque (adiantada)', () => {
  for (const f of FORMACOES) {
    const casa = criarEsquema(f);
    const visitante = criarEsquema('4-4-2');
    const e = criarSimulacao({ casa, visitante, cenario: 'pressao_alta' }).estado();
    assert.equal(porId(e)[e.bola.dono].funcao, 'zagueiro', f);
    assert.equal(e.posse, 'casa', f);
    const defesa = foto(casa, 'casa', 'defesa');
    const ataque = foto(visitante, 'visitante', 'ataque');
    for (const j of e.jogadores) assert.deepEqual({ x: j.x, y: j.y }, j.time === 'casa' ? defesa[j.id] : ataque[j.id], `${f} ${j.id}`);
    assert.deepEqual([e.bola.x, e.bola.y], [porId(e)[e.bola.dono].x, porId(e)[e.bola.dono].y], f);
  }
});

test('o esquema passado nao e alterado pelos cenarios', () => {
  const casa = criarEsquema('4-3-3');
  const visitante = criarEsquema('4-4-2');
  const antes = JSON.stringify([casa, visitante]);
  for (const id of IDS) criarSimulacao({ casa, visitante, cenario: id, duracao: 3 }).avancar(3);
  assert.equal(JSON.stringify([casa, visitante]), antes);
});
