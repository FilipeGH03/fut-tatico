import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { CAMPO, JOGADOR, TOQUES } from '../../src/nucleo/campo.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import {
  alvoDeConducao,
  anguloDoGol,
  decidirComBola,
  executarToque,
  pontuarPasses,
  pressaoSobre,
} from '../../src/sim/ia/com-bola.js';

/** Testes de borda da IA com a bola (B8): invariantes da simulacao inteira e entradas limite. */

function J(id, x, y, funcao = 'meia') {
  return { id, num: Number(id.split('-')[1]), funcao, x, y, vx: 0, vy: 0, velMax: 8.5, aceleracao: 3.5 };
}

function entrada({ time = 'casa', portador, companheiros, adversarios }) {
  const esquema = structuredClone(criarEsquema('4-3-3').jogadores.find((j) => j.id === portador.num));
  esquema.passes = [];
  return { time, portador, esquema, companheiros, adversarios };
}

const LONGE = [J('visitante-1', 104, 34, 'goleiro'), J('visitante-2', 100, 2, 'zagueiro'), J('visitante-3', 100, 66, 'zagueiro')];

test('portador sem companheiros conduz (nao passa, nao quebra), inclusive o goleiro', () => {
  const d1 = decidirComBola(entrada({ portador: J('casa-8', 40, 34), companheiros: [], adversarios: LONGE }));
  assert.equal(d1.tipo, 'conduzir');
  const d2 = decidirComBola(entrada({ portador: J('casa-1', 5, 34, 'goleiro'), companheiros: [], adversarios: LONGE }));
  assert.equal(d2.tipo, 'conduzir');
  assert.ok(Number.isFinite(d2.alvo.x) && Number.isFinite(d2.alvo.y));
});

test('goleiro passa sempre para a melhor opcao, mesmo abaixo do limiar, e nunca chuta', () => {
  // Adversario colado no unico companheiro: pontuacao bem abaixo do limiar.
  const adv = [J('visitante-9', 30.5, 34, 'atacante'), ...LONGE];
  const comp = [J('casa-8', 30, 34)];
  const opcoes = pontuarPasses(entrada({ portador: J('casa-1', 5, 34, 'goleiro'), companheiros: comp, adversarios: adv }));
  assert.ok(opcoes[0].pontuacao < 0.4, `pontuacao ${opcoes[0].pontuacao}`);
  const d = decidirComBola(entrada({ portador: J('casa-1', 5, 34, 'goleiro'), companheiros: comp, adversarios: adv }));
  assert.equal(d.tipo, 'passe');
  const d3 = decidirComBola(entrada({ portador: J('casa-1', 95, 34, 'goleiro'), companheiros: [], adversarios: LONGE }));
  assert.notEqual(d3.tipo, 'chute');
});

test('decidirComBola e pontuarPasses nao mutam a entrada', () => {
  const e = entrada({
    portador: J('casa-8', 40, 34),
    companheiros: [J('casa-7', 50, 24), J('casa-9', 55, 44)],
    adversarios: [J('visitante-4', 45, 30), ...LONGE],
  });
  const copia = structuredClone(e);
  decidirComBola(e);
  pontuarPasses(e);
  assert.deepEqual(e, copia);
});

test('pressaoSobre: adversario exatamente em cima ou dentro do corpo vale 1 (sem NaN)', () => {
  const p = { x: 30, y: 30 };
  assert.equal(pressaoSobre(p, [{ x: 30, y: 30 }]), 1);
  assert.equal(pressaoSobre(p, [{ x: 30.1, y: 30 }]), 1);
});

test('chute da pequena area (portador no meio do gol, a 1 m da linha) mira dentro do gol', () => {
  const portador = J('casa-9', 104, 34, 'atacante');
  const d = decidirComBola(entrada({ portador, companheiros: [], adversarios: LONGE }));
  assert.equal(d.tipo, 'chute');
  assert.equal(d.alvo.x, CAMPO.comprimento);
  assert.ok(Math.abs(d.alvo.y - 34) < CAMPO.golLargura / 2);
  assert.ok(anguloDoGol('casa', portador) >= 0.25);
});

test('visitante ataca para x=0: chute e conducao espelhados', () => {
  const portador = J('visitante-9', 8, 34, 'atacante');
  const advCasa = [J('casa-1', 1, 34, 'goleiro'), J('casa-2', 5, 2, 'zagueiro'), J('casa-3', 5, 66, 'zagueiro')];
  const d = decidirComBola(entrada({ time: 'visitante', portador, companheiros: [], adversarios: advCasa }));
  assert.equal(d.tipo, 'chute');
  assert.equal(d.alvo.x, 0);
  const alvo = alvoDeConducao('visitante', J('visitante-8', 60, 34), []);
  assert.ok(alvo.x < 60, `conducao do visitante foi para x=${alvo.x}`);
});

test('executarToque: repete com a mesma seed e consome o mesmo numero de sorteios em qualquer toque', () => {
  const origem = { x: 20, y: 34 };
  const alvo = { x: 45, y: 40 };
  const a = criarAleatorio(77);
  const b = criarAleatorio(77);
  const e1 = executarToque({ toque: 'passeCurto', origem, alvo, atributo: 0.5, pressao: 0.3 }, a);
  const e2 = executarToque({ toque: 'passeCurto', origem, alvo, atributo: 0.5, pressao: 0.3 }, b);
  assert.deepEqual(e1, e2);
  const c = criarAleatorio(5);
  const d = criarAleatorio(5);
  executarToque({ toque: 'chute', origem, alvo, atributo: 0, pressao: 0 }, c);
  executarToque({ toque: 'lancamento', origem, alvo, atributo: 1, pressao: 1 }, d);
  assert.equal(c.normal(), d.normal());
});

test('executarToque: atributo e pressao fora de 0-1 nao produzem NaN nem saem da tabela', () => {
  const rnd = criarAleatorio(9);
  for (const atributo of [-1, 0, 1, 3]) {
    for (const pressao of [-1, 0, 1, 4]) {
      const ex = executarToque({ toque: 'chute', origem: { x: 90, y: 30 }, alvo: { x: 105, y: 34 }, atributo, pressao }, rnd);
      assert.ok(Number.isFinite(ex.direcao) && Number.isFinite(ex.velocidade) && Number.isFinite(ex.angulo));
      assert.ok(ex.velocidade >= TOQUES.chute.velocidade[0] && ex.velocidade <= TOQUES.chute.velocidade[1]);
    }
  }
});

test('erro de direcao: desvio amostral (seed fixa) segue pressao 0 < 1 e atributo 1 < 0', () => {
  const dp = (atributo, pressao) => {
    const rnd = criarAleatorio(2024);
    const xs = [];
    for (let i = 0; i < 3000; i++) {
      const ex = executarToque({ toque: 'passeCurto', origem: { x: 10, y: 34 }, alvo: { x: 40, y: 34 }, atributo, pressao }, rnd);
      xs.push(ex.direcao);
    }
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
  };
  assert.ok(dp(0.5, 1) > 1.4 * dp(0.5, 0), 'pressao 1 deveria dar pelo menos 1,4x o erro da pressao 0');
  assert.ok(dp(1, 0.5) < 0.5 * dp(0, 0.5), 'atributo 1 deveria cortar o erro a menos da metade');
});

test('partidas (6 seeds, 4-3-3 x 4-4-2, 200 s): toda bola lancada sai na faixa da tabela e no sentido certo', () => {
  const faixas = Object.values(TOQUES);
  let toques = 0;
  let chutes = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed, duracao: 200 });
    let vistos = 0;
    while (!sim.terminou()) {
      sim.passo();
      const eventos = sim.eventos();
      for (; vistos < eventos.length; vistos++) {
        const e = eventos[vistos];
        if (e.tipo !== 'passe' && e.tipo !== 'chute') continue;
        toques++;
        const b = sim.estado().bola;
        for (const k of ['vx', 'vy', 'vz', 'x', 'y']) assert.ok(Number.isFinite(b[k]), `seed ${seed}: ${k} nao finito`);
        const v = Math.hypot(b.vx, b.vy, b.vz);
        const ang = (Math.atan2(b.vz, Math.hypot(b.vx, b.vy)) * 180) / Math.PI;
        const dentro = faixas.some(
          (t) =>
            v >= t.velocidade[0] - 0.3 && v <= t.velocidade[1] + 0.3 && ang >= t.angulo[0] - 0.3 && ang <= t.angulo[1] + 0.3,
        );
        assert.ok(dentro, `seed ${seed} t=${e.t} ${e.tipo}: v=${v.toFixed(2)} angulo=${ang.toFixed(1)} fora da tabela`);
        if (e.tipo === 'chute') {
          chutes++;
          assert.ok(!e.de.endsWith('-1'), `goleiro chutou (${e.de})`);
          const sentido = e.time === 'casa' ? 1 : -1;
          assert.ok(b.vx * sentido > 0, `seed ${seed}: chute de ${e.time} foi para o gol errado`);
        } else {
          assert.equal(e.de.split('-')[0], e.para.split('-')[0], 'passe para adversario');
          assert.notEqual(e.de, e.para, 'passe para si mesmo');
        }
      }
    }
  }
  assert.ok(toques > 100, `poucos toques: ${toques}`);
  assert.ok(chutes > 0, 'nenhum chute em 6 partidas');
});

test('time sem setas e com estilo so de conducao joga 120 s sem NaN e dentro do campo', () => {
  const casa = criarEsquema('4-4-2');
  for (const j of casa.jogadores) {
    j.passes = [];
    j.estilo = { passeCurto: 0, lancamento: 0, conducao: 1, chute: 0 };
  }
  const sim = criarSimulacao({ casa, visitante: criarEsquema('4-4-2'), seed: 3, duracao: 120 });
  sim.avancar(120);
  for (const j of sim.estado().jogadores) {
    assert.ok(Number.isFinite(j.x) && Number.isFinite(j.y), `${j.id} com posicao invalida`);
    // D15: o corpo de todo jogador fica no campo com a margem de 3 m (JOGADOR.margemCampo); B39 deixou casa-10 a 2,08 m da lateral, dentro dela.
    const m = JOGADOR.margemCampo + 1e-9;
    assert.ok(j.x >= -m && j.x <= CAMPO.comprimento + m && j.y >= -m && j.y <= CAMPO.largura + m, `${j.id} fora do campo`);
  }
});
