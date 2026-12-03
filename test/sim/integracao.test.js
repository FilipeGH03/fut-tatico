import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { CAMPO, JOGADOR } from '../../src/nucleo/campo.js';

const SEED = 42;
const DURACAO = 300;

// Tempo de CPU do processo (nao relogio de parede): a suite roda varios arquivos em paralelo
// e o relogio oscilava com a carga da maquina, nao com o custo da simulacao.
function cpuSegundos() {
  const u = process.cpuUsage();
  return (u.user + u.system) / 1e6;
}

function rodar(seed = SEED) {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: 'partida', seed, duracao: DURACAO });
  const t0 = cpuSegundos();
  while (!sim.terminou()) sim.passo();
  const segundos = cpuSegundos() - t0;
  return { sim, segundos };
}

function numerosInvalidos(valor, caminho = '') {
  if (typeof valor === 'number') return Number.isFinite(valor) ? [] : [`${caminho}=${valor}`];
  if (valor && typeof valor === 'object') {
    return Object.entries(valor).flatMap(([k, v]) => numerosInvalidos(v, `${caminho}.${k}`));
  }
  return [];
}

test('partida de 300 s com seed 42: duas rodadas dao eventos identicos, sem NaN em todo o historico, todos no campo, passes, em menos de 10 s de CPU', () => {
  const a = rodar();
  const b = rodar();

  assert.deepEqual(a.sim.eventos(), b.sim.eventos(), 'eventos identicos nas duas rodadas');
  assert.deepEqual(a.sim.estado(), b.sim.estado());

  assert.ok(a.sim.terminou());
  assert.equal(a.sim.estado().fase, 'fim');

  const historico = a.sim.historico();
  assert.ok(historico.length >= 3000, `historico: ${historico.length}`);
  const invalidos = [...historico.flatMap((e) => numerosInvalidos(e)), ...numerosInvalidos(a.sim.eventos())];
  assert.deepEqual(invalidos.slice(0, 5), [], 'nenhum NaN nem infinito');

  const m = JOGADOR.margemCampo + 1e-9;
  for (const e of historico) {
    for (const j of e.jogadores) {
      assert.ok(j.x >= -m && j.x <= CAMPO.comprimento + m && j.y >= -m && j.y <= CAMPO.largura + m, `${j.id} em (${j.x}, ${j.y}) no t=${e.t}`);
    }
  }

  const passes = a.sim.eventos().filter((e) => e.tipo === 'passe').length;
  assert.ok(passes >= 20, `passes: ${passes}`);

  assert.ok(a.segundos < 10, `a partida levou ${a.segundos.toFixed(1)} s de CPU`);
  assert.ok(b.segundos < 10, `a partida levou ${b.segundos.toFixed(1)} s de CPU`);
});

// D33: soma as seeds 1 a 12 (mesmo criterio somado da D22), em vez de exigir um minimo em poucas seeds.
const SEEDS_FINALIZACOES = Array.from({ length: 12 }, (_, i) => i + 1);

test('finalizacoes somadas nas seeds 1 a 12 (4-3-3 x 4-4-2, 300 s) somam pelo menos 12, sem depender de uma seed so (D33)', () => {
  const porSeed = SEEDS_FINALIZACOES.map((seed) => rodar(seed).sim.eventos().filter((e) => e.tipo === 'chute').length);
  const total = porSeed.reduce((x, y) => x + y, 0);
  assert.ok(total >= 12, `finalizacoes por seed: ${porSeed.join(', ')} (total ${total})`);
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
