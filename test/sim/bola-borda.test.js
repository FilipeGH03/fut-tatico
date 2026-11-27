import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarBola, lancar, passoBola, noChao } from '../../src/sim/bola.js';
import { BOLA } from '../../src/nucleo/campo.js';

test('bola lançada do chão com vz>0 sai do chão e não afunda', () => {
  const b = criarBola({ x: 3, y: 3 });
  lancar(b, 20, 45, 1);
  passoBola(b);
  assert.ok(b.z > BOLA.raio);
  assert.ok(!noChao(b));
});

test('criarBola com z abaixo do raio é corrigido para o raio', () => {
  assert.equal(criarBola({ z: -1 }).z, BOLA.raio);
});

test('relançar zera quiques e vzImpacto', () => {
  const b = criarBola({ z: 2 });
  for (let i = 0; i < 200; i++) passoBola(b);
  assert.ok(b.quiques > 0);
  lancar(b, 10, 10, 0);
  assert.equal(b.quiques, 0);
  assert.equal(b.vzImpacto, 0);
});

test('src/sim/bola.js respeita as restrições (sem DOM, Math.random, Date.now, src/ui)', () => {
  const src = readFileSync(new URL('../../src/sim/bola.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Math\.random|Date\.now|performance\.now|document\.|window\.|canvas|src\/ui|\.\.\/ui/i);
});
