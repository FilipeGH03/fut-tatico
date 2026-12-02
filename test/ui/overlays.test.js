import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLUNAS_ESTATISTICAS,
  OVERLAYS,
  PASSO_COBERTURA,
  RAIO_BURACO,
  algumOverlay,
  alternarOverlay,
  criarAnalise,
  criarOverlays,
  legendaOverlays,
  linhasEstatisticas,
  recorteAte,
  timeQueAtaca,
} from '../../src/ui/overlays.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { pitchControl } from '../../src/analise/pitch-control.js';
import { linhasPasse, buracos } from '../../src/analise/buracos-passes.js';
import { estatisticas } from '../../src/analise/estatisticas.js';

function partida(segundos = 20, seed = 42) {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed, duracao: 120 });
  sim.avancar(segundos);
  // B24: com o domínio do passe (D24) a bola pode estar solta (passe rolando) nesse instante; os testes querem um dono.
  for (let i = 0; i < 600 && sim.estado().bola.dono === null; i++) sim.passo();
  return sim;
}

const TODOS = OVERLAYS.reduce((a, o) => alternarOverlay(a, o.id), criarOverlays());

test('overlays começam desligados e alternam sem mudar o estado anterior', () => {
  const zero = criarOverlays();
  assert.equal(algumOverlay(zero), false);
  assert.deepEqual(Object.keys(zero).sort(), ['buracos', 'cobertura', 'linhas', 'rede']);
  const ligado = alternarOverlay(zero, 'rede');
  assert.equal(ligado.rede, true);
  assert.equal(zero.rede, false);
  assert.equal(algumOverlay(ligado), true);
  assert.equal(alternarOverlay(ligado, 'rede').rede, false);
  // Id desconhecido não muda nada (nem cria chave).
  assert.equal(alternarOverlay(ligado, 'xyz'), ligado);
  assert.equal(Object.isFrozen(ligado), true);
  assert.deepEqual(
    OVERLAYS.map((o) => o.botao),
    ['overlay-rede', 'overlay-cobertura', 'overlay-linhas', 'overlay-buracos'],
  );
});

test('recorteAte: só eventos e snapshots até o instante (inclusive)', () => {
  const eventos = [{ t: 1 }, { t: 2 }, { t: 3.5 }];
  const historico = [{ t: 0 }, { t: 1 }, { t: 2 }, { t: 3 }];
  const r = recorteAte(eventos, historico, 2);
  assert.deepEqual(r.eventos.map((e) => e.t), [1, 2]);
  assert.deepEqual(r.historico.map((s) => s.t), [0, 1, 2]);
  assert.deepEqual(recorteAte([], [], 5), { eventos: [], historico: [] });
  assert.equal(recorteAte(eventos, historico, -1).eventos.length, 0);
});

test('timeQueAtaca: posse, senão o dono da bola, senão ninguém', () => {
  const jogadores = [{ id: 'visitante-3', time: 'visitante' }];
  assert.equal(timeQueAtaca({ posse: 'casa', bola: { dono: null }, jogadores }), 'casa');
  assert.equal(timeQueAtaca({ posse: null, bola: { dono: 'visitante-3' }, jogadores }), 'visitante');
  assert.equal(timeQueAtaca({ posse: null, bola: { dono: null }, jogadores }), null);
  assert.equal(timeQueAtaca({ posse: null, bola: { dono: 'casa-99' }, jogadores }), null);
});

test('análise: cada overlay devolve exatamente o que src/analise calcula para o snapshot', () => {
  const sim = partida();
  const e = sim.estado();
  const d = criarAnalise().overlays(sim, e, TODOS);
  const grade = pitchControl(e, { passo: PASSO_COBERTURA });
  assert.equal(d.cobertura.colunas, grade.colunas);
  assert.equal(d.cobertura.linhas, grade.linhas);
  assert.deepEqual([...d.cobertura.casa], [...grade.casa]);
  assert.ok(d.rede.casa.nos.length > 0 && d.rede.visitante.nos.length > 0);
  if (e.bola.dono) assert.deepEqual(d.linhas, { de: e.bola.dono, itens: linhasPasse(e, e.bola.dono) });
  const ataca = timeQueAtaca(e);
  if (ataca) {
    const defende = ataca === 'casa' ? 'visitante' : 'casa';
    assert.deepEqual(d.buracos, { defende, raio: RAIO_BURACO, lista: buracos(e, defende, RAIO_BURACO) });
  } else {
    assert.equal(d.buracos, null);
  }
});

test('análise: só calcula o que está ligado', () => {
  const sim = partida();
  const e = sim.estado();
  const a = criarAnalise();
  assert.deepEqual(a.overlays(sim, e, criarOverlays()), { cobertura: null, rede: null, linhas: null, buracos: null });
  const so = a.overlays(sim, e, alternarOverlay(criarOverlays(), 'cobertura'));
  assert.ok(so.cobertura);
  assert.equal(so.rede, null);
  assert.equal(so.linhas, null);
  assert.equal(so.buracos, null);
});

test('análise: sem dono da bola não há linhas de passe, e sem posse não há buracos', () => {
  const sim = partida();
  const base = sim.estado();
  const e = { ...base, posse: null, bola: { ...base.bola, dono: null } };
  const d = criarAnalise().overlays(sim, e, TODOS);
  assert.equal(d.linhas, null);
  assert.equal(d.buracos, null);
});

test('análise: mesmo instante da mesma simulação reaproveita o resultado; outro instante ou outra simulação refaz', () => {
  const sim = partida(10);
  const a = criarAnalise();
  const d1 = a.overlays(sim, sim.estado(), TODOS);
  const d1b = a.overlays(sim, sim.estado(), TODOS);
  assert.equal(d1b.cobertura, d1.cobertura);
  assert.equal(d1b.rede, d1.rede);
  sim.avancar(1);
  const d2 = a.overlays(sim, sim.estado(), TODOS);
  assert.notEqual(d2.cobertura, d1.cobertura);
  // Outra simulação no mesmo t não herda a memória da anterior.
  const outra = partida(11, 7);
  const d3 = a.overlays(outra, outra.estado(), TODOS);
  assert.notEqual(d3.cobertura, d2.cobertura);
  assert.deepEqual([...d3.cobertura.casa], [...pitchControl(outra.estado(), { passo: PASSO_COBERTURA }).casa]);
});

test('replay: estatísticas de um instante antigo só contam o que já tinha acontecido', () => {
  const sim = partida(40);
  const h = sim.historico();
  const antigo = h[100]; // t = 10 s
  const a = criarAnalise();
  const est = a.estatisticas(sim, antigo);
  const esperado = estatisticas(
    sim.eventos().filter((e) => e.t <= antigo.t + 1e-9),
    h.filter((s) => s.t <= antigo.t + 1e-9),
  );
  assert.deepEqual(est, esperado);
  const agora = a.estatisticas(sim, sim.estado());
  assert.ok(agora.casa.distancia['casa-8'] > est.casa.distancia['casa-8']);
});

test('estatísticas: no t zero tudo é zero', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 1 });
  const est = criarAnalise().estatisticas(sim, sim.estado());
  for (const lado of ['casa', 'visitante']) {
    assert.equal(est[lado].gols, 0);
    assert.equal(est[lado].passesCertos, 0);
  }
});

test('estatísticas rodando: o resultado é reaproveitado dentro do mesmo segundo simulado', () => {
  const sim = partida(5);
  // partida() anda até alguém dominar a bola, então o t é qualquer; com o bloco de
  // ataque seguindo a bola (D26, B26) ele parou a 0,17 s da virada do segundo.
  // Começa logo depois de um segundo inteiro para os 0,3 s caberem no mesmo segundo.
  const t0 = sim.estado().t;
  sim.avancar(Math.floor(t0) + 1.05 - t0);
  const a = criarAnalise();
  const r1 = a.estatisticas(sim, sim.estado(), true);
  sim.avancar(0.3);
  assert.equal(a.estatisticas(sim, sim.estado(), true), r1);
  sim.avancar(1);
  assert.notEqual(a.estatisticas(sim, sim.estado(), true), r1);
});

test('linhasEstatisticas: texto do contrato 1.7 para os dois times', () => {
  assert.deepEqual(linhasEstatisticas(null), []);
  const zero = { posse: 0, passesCertos: 0, passesErrados: 0, finalizacoes: 0, gols: 0, recuperacoes: 0, distancia: {} };
  const l = linhasEstatisticas({
    casa: { posse: 0.625, passesCertos: 12, passesErrados: 3, finalizacoes: 4, gols: 2, recuperacoes: 7, distancia: { 'casa-1': 1500, 'casa-2': 2250 } },
    visitante: zero,
  });
  assert.deepEqual(l, [
    { time: 'Casa', celulas: ['63%', '12/15', '4', '2', '7', '3,8 km'] },
    { time: 'Visitante', celulas: ['0%', '0/0', '0', '0', '0', '0,0 km'] },
  ]);
  const vazio = linhasEstatisticas({ casa: zero, visitante: zero });
  assert.equal(vazio[0].celulas[0], '—');
  assert.equal(vazio[1].celulas[0], '—');
  assert.equal(COLUNAS_ESTATISTICAS.length, l[0].celulas.length + 1);
});

test('linhasEstatisticas: de uma partida de verdade, números inteiros e distância positiva', () => {
  const sim = partida(30);
  const l = linhasEstatisticas(criarAnalise().estatisticas(sim, sim.estado()));
  assert.equal(l.length, 2);
  for (const linha of l) {
    assert.match(linha.celulas[0], /^\d+%$/);
    assert.match(linha.celulas[1], /^\d+\/\d+$/);
    assert.match(linha.celulas[5], /^\d+,\d km$/);
    assert.notEqual(linha.celulas[5], '0,0 km');
  }
});

test('legenda: nada ligado não tem texto; rodando pede a pausa; parada explica cada overlay', () => {
  const sim = partida();
  const d = criarAnalise().overlays(sim, sim.estado(), TODOS);
  assert.deepEqual(legendaOverlays(criarOverlays(), d, true), []);
  assert.deepEqual(legendaOverlays(TODOS, null, false), ['Pause ou termine a partida para ver os overlays.']);
  const textos = legendaOverlays(TODOS, d, true);
  assert.equal(textos.length, 4);
  assert.match(textos[0], /^Rede de passes/);
  assert.match(textos[1], /^Cobertura/);
  assert.match(textos[2], /contínua.*livre.*tracejada.*bloqueada/);
  assert.match(textos[3], /tracejado.*5 m/);
});

test('legenda: conta linhas livres e bloqueadas e avisa quando falta dono da bola ou posse', () => {
  const dados = {
    cobertura: null,
    rede: null,
    linhas: {
      de: 'casa-8',
      itens: [
        { para: 'casa-9', livre: true, risco: 0.1 },
        { para: 'casa-10', livre: false, risco: 0.9 },
        { para: 'casa-7', livre: false, risco: 0.8 },
      ],
    },
    buracos: { defende: 'visitante', raio: 5, lista: [{ id: 'casa-9', x: 1, y: 1, distanciaMarcador: 9 }] },
  };
  const ativos = { rede: false, cobertura: false, linhas: true, buracos: true };
  const t = legendaOverlays(ativos, dados, true);
  assert.match(t[0], /livre \(1\).*bloqueada \(2\)/);
  assert.match(t[1], /\(1\)/);
  const vazio = legendaOverlays(ativos, { ...dados, linhas: null, buracos: null }, true);
  assert.match(vazio[0], /ninguém controla a bola/);
  assert.match(vazio[1], /nenhum time com a posse/);
});

test('--linha-bloqueada do tema claro tem contraste >= 3:1 contra a grama do campo', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../estilo.css', import.meta.url), 'utf8');
  const claro = css.slice(0, css.indexOf('@media (prefers-color-scheme: dark)'));
  const cor = (n) => claro.match(new RegExp(`--${n}: *(#[0-9a-f]{6})`, 'i'))[1];
  const lum = (h) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const contraste = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  for (const g of ['campo-grama-1', 'campo-grama-2']) assert.ok(contraste(cor('linha-bloqueada'), cor(g)) >= 3, g);
});
