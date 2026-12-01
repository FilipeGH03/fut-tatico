import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { CAMPO, JOGADOR } from '../../src/nucleo/campo.js';

const SEED = 42;
const DURACAO = 300;

function rodar() {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: 'partida', seed: SEED, duracao: DURACAO });
  const t0 = performance.now();
  const estados = [];
  let passos = 0;
  while (!sim.terminou()) {
    sim.passo();
    passos++;
    if (passos % 30 === 0) estados.push(sim.estado());
  }
  const segundos = (performance.now() - t0) / 1000;
  return { sim, estados, segundos };
}

function numerosInvalidos(valor, caminho = '') {
  if (typeof valor === 'number') return Number.isFinite(valor) ? [] : [`${caminho}=${valor}`];
  if (valor && typeof valor === 'object') {
    return Object.entries(valor).flatMap(([k, v]) => numerosInvalidos(v, `${caminho}.${k}`));
  }
  return [];
}

test('partida de 300 s com seed 42: duas rodadas dao eventos identicos, sem NaN, todos no campo, passes e finalizacao, em menos de 10 s', () => {
  const a = rodar();
  const b = rodar();

  assert.deepEqual(a.sim.eventos(), b.sim.eventos(), 'eventos identicos nas duas rodadas');
  assert.deepEqual(a.sim.estado(), b.sim.estado());

  assert.ok(a.sim.terminou());
  assert.equal(a.sim.estado().fase, 'fim');

  const invalidos = [...a.estados.flatMap((e) => numerosInvalidos(e)), ...numerosInvalidos(a.sim.eventos())];
  assert.deepEqual(invalidos.slice(0, 5), [], 'nenhum NaN nem infinito');

  const m = JOGADOR.margemCampo + 1e-9;
  for (const e of a.estados) {
    for (const j of e.jogadores) {
      assert.ok(j.x >= -m && j.x <= CAMPO.comprimento + m && j.y >= -m && j.y <= CAMPO.largura + m, `${j.id} em (${j.x}, ${j.y}) no t=${e.t}`);
    }
  }

  const eventos = a.sim.eventos();
  const passes = eventos.filter((e) => e.tipo === 'passe').length;
  const chutes = eventos.filter((e) => e.tipo === 'chute').length;
  assert.ok(passes >= 20, `passes: ${passes}`);
  assert.ok(chutes >= 1, `finalizacoes: ${chutes}`);

  assert.ok(a.segundos < 10, `a partida levou ${a.segundos.toFixed(1)} s`);
  assert.ok(b.segundos < 10, `a partida levou ${b.segundos.toFixed(1)} s`);
});

test('tools/simular.js --seed 42 imprime placar e estatisticas', () => {
  const saida = execFileSync(process.execPath, ['tools/simular.js', '--seed', '42', '--duracao', '30'], { encoding: 'utf8' });
  assert.match(saida, /Placar: casa \d+ x \d+ visitante/);
  for (const rotulo of ['Posse', 'Passes certos', 'Passes errados', 'Finalizações', 'Gols', 'Recuperações', 'Distância']) {
    assert.ok(saida.includes(rotulo), `falta ${rotulo}`);
  }
});

test('tools/simular.js recusa argumento invalido com codigo de saida 1', () => {
  assert.throws(() => execFileSync(process.execPath, ['tools/simular.js', '--seed', 'x'], { encoding: 'utf8', stdio: 'pipe' }), (e) => e.status === 1);
});
