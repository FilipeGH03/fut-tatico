import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DESLIZE,
  alvosDoTime,
  fatorLargura,
  jogadoresDeSaida,
  limiteAtrasDaBola,
  linhaDefensiva,
  recuaAtrasDaBola,
  tetoLinha,
} from '../../src/sim/ia/posicionamento.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema, FORMACOES, deMetros, paraMetros } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { CAMPO } from '../../src/nucleo/campo.js';

/** B37 (D43): o recuo atrás da bola num lugar só; alvos iguais ao cálculo antigo até 1e-9 m. */

const L = CAMPO.comprimento;
const W = CAMPO.largura;
const TOL = 1e-9;

/** Cálculo antigo (B36): o recuo era um limite em x normalizado dentro de alvosDoTime. */
function alvosAntigos(esquema, time, fase, bola, bolaRolando, deSaida) {
  const { compactacao, largura, alturaLinha } = esquema.time;
  const k = compactacao * DESLIZE;
  const fL = fatorLargura(largura);
  const cl = (v, a, b) => Math.min(b, Math.max(a, v));
  const b = deMetros({ x: cl(bola.x, 0, L), y: cl(bola.y, 0, W) }, time);
  const linha = linhaDefensiva(esquema);
  const atras = fase === 'defesa' && bolaRolando;
  const atrasDaBola = limiteAtrasDaBola(b.x * L) / L;
  const areaXMax = CAMPO.areaGrandeProfundidade / L;
  const yMin = (W - CAMPO.areaGrandeLargura) / 2 / W;
  const yMax = (W + CAMPO.areaGrandeLargura) / 2 / W;
  const alvos = new Map();
  for (const j of esquema.jogadores) {
    const foto = j.posicoes[fase];
    const goleiro = j.funcao === 'goleiro';
    let x = foto.x;
    let y = goleiro ? foto.y : 0.5 + (foto.y - 0.5) * fL;
    x += k * (b.x - x);
    y += k * (b.y - y);
    if (goleiro) {
      x = cl(x, 0, areaXMax);
      y = cl(y, yMin, yMax);
    } else {
      if (fase === 'defesa' && linha.has(j.id)) x = Math.min(x, tetoLinha(foto.x, alturaLinha));
      if (atras && !deSaida.has(j.id)) x = Math.min(x, atrasDaBola);
      x = cl(x, 0, 1);
      y = cl(y, 0, 1);
    }
    const m = paraMetros({ x, y }, time);
    alvos.set(j.id, { x: cl(m.x, 0, L), y: cl(m.y, 0, W) });
  }
  return alvos;
}

test('alvosDoTime coincide com o cálculo antigo até 1e-9 m em 6 seeds (esquemas, fases, bolas, rolando ou parada)', () => {
  let conferidos = 0;
  for (const seed of [1, 2, 3, 7, 42, 99]) {
    const rnd = criarAleatorio(seed);
    for (let n = 0; n < 60; n++) {
      const e = criarEsquema(FORMACOES[n % FORMACOES.length]);
      Object.assign(e.time, { compactacao: rnd.entre(0, 1), alturaLinha: rnd.entre(0, 1), largura: rnd.entre(0, 1) });
      const saida = jogadoresDeSaida(e);
      for (const time of ['casa', 'visitante']) {
        const bola = { x: rnd.entre(-5, L + 5), y: rnd.entre(-5, W + 5) };
        for (const fase of ['ataque', 'defesa', 'transicao']) {
          for (const rolando of [true, false]) {
            const novo = alvosDoTime(e, time, fase, bola, rolando, saida);
            const velho = alvosAntigos(e, time, fase, bola, rolando, saida);
            for (const j of e.jogadores) {
              const a = novo.get(j.id);
              const r = velho.get(j.id);
              assert.ok(Math.hypot(a.x - r.x, a.y - r.y) < TOL, `seed ${seed} ${e.formacao} ${time} ${fase} ${j.id}`);
              conferidos++;
            }
          }
        }
      }
    }
  }
  assert.ok(conferidos > 10000);
});

// Gravados com o código da B36 em t = 1, 3 e 6 s; regravados na B40, porque a linha de impedimento (D38) muda a trajetória
// desde 1 s (a prova de equivalência da refatoração foi a da B37). Mais tarde a IA amplifica o arredondamento da última
// casa e a trajetória diverge (D43): por isso só instantes iniciais. Regravados de novo na B43: o toque curto da condução em
// velocidade (D41) também muda a trajetória desde o primeiro segundo.
test('alvos da simulação coincidem com os gravados antes da refatoração (1e-9 m) em instantes fixos de 6 seeds', () => {
  const fixture = JSON.parse(readFileSync(new URL('../fixtures/alvos-recuo-antes.json', import.meta.url), 'utf8'));
  const prontos = Object.values(ESQUEMAS_PRONTOS);
  assert.equal(fixture.length, 6);
  for (const { seed, casa, visitante, casos } of fixture) {
    const sim = criarSimulacao({ casa: prontos[casa](), visitante: prontos[visitante](), seed, duracao: 60 });
    let t = 0;
    for (const caso of casos) {
      sim.avancar(caso.t - t);
      t = caso.t;
      const atuais = new Map(sim.estado().jogadores.map((j) => [j.id, j.alvo]));
      for (const esperado of caso.alvos) {
        const a = atuais.get(esperado.id);
        assert.ok(Math.hypot(a.x - esperado.x, a.y - esperado.y) < TOL, `seed ${seed} t=${caso.t} ${esperado.id}`);
      }
    }
  }
});

test('recuaAtrasDaBola: um predicado só (defesa, bola rolando, fora pressão, marcação individual e saída)', () => {
  const saida = new Set([9]);
  const base = { fase: 'defesa', bolaRolando: true, id: 5, deSaida: saida };
  assert.equal(recuaAtrasDaBola(base), true);
  assert.equal(recuaAtrasDaBola({ ...base, id: 9 }), false);
  assert.equal(recuaAtrasDaBola({ ...base, estado: 'pressionando' }), false);
  assert.equal(recuaAtrasDaBola({ ...base, estado: 'marcando' }), true);
  assert.equal(recuaAtrasDaBola({ ...base, estado: 'marcando', individual: true }), false);
  assert.equal(recuaAtrasDaBola({ ...base, bolaRolando: false }), false);
  assert.equal(recuaAtrasDaBola({ ...base, fase: 'ataque' }), false);
  assert.equal(recuaAtrasDaBola({ ...base, fase: 'transicao' }), false);
});
