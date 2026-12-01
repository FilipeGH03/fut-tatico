import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { simular } from '../../tools/simular.js';

function cli(args) {
  return execFileSync(process.execPath, ['tools/simular.js', ...args], { encoding: 'utf8', stdio: 'pipe' });
}

test('CLI com --seed 42 padrao imprime placar e estatisticas e o placar bate com a API', () => {
  const saida = cli(['--seed', '42']);
  const { sim } = simular({ seed: 42 });
  const p = sim.estado().placar;
  assert.ok(saida.includes(`Placar: casa ${p.casa} x ${p.visitante} visitante`));
  assert.match(saida, /Posse\s+\d+%\s+\d+%/);
});

test('CLI --json devolve JSON valido com placar e estatisticas', () => {
  const j = JSON.parse(cli(['--seed', '42', '--duracao', '20', '--json']));
  assert.equal(j.seed, 42);
  assert.ok(j.placar && j.estatisticas && j.eventos >= 0);
});

test('CLI recusa cenario, formacao e argumento sem valor invalidos com saida 1', () => {
  for (const args of [['--cenario', 'nao_existe', '--duracao', '5'], ['--casa', '9-9-9', '--duracao', '5'], ['--seed']]) {
    assert.throws(() => cli(args), (e) => e.status === 1, args.join(' '));
  }
});

test('mesma seed repete eventos e seeds diferentes divergem (cenario 3v2, 20 s)', () => {
  const a = simular({ seed: 7, duracao: 20, cenario: 'contra_ataque_3v2' }).eventos;
  const b = simular({ seed: 7, duracao: 20, cenario: 'contra_ataque_3v2' }).eventos;
  const c = simular({ seed: 8, duracao: 20, cenario: 'contra_ataque_3v2' }).eventos;
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});
