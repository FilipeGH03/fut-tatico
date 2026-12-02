import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema, validarEsquema, paraMetros, deMetros, FORMACOES } from '../../src/nucleo/esquema.js';

test('esquema sobrevive a ida e volta por JSON e continua válido', () => {
  for (const f of FORMACOES) {
    const e = JSON.parse(JSON.stringify(criarEsquema(f)));
    assert.deepEqual(validarEsquema(e), { ok: true, erros: [] });
  }
});

test('criarEsquema usa atributos padrão do contrato e ids 1-11 com 1 goleiro', () => {
  for (const f of FORMACOES) {
    const e = criarEsquema(f);
    assert.deepEqual(e.jogadores.map((j) => j.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.equal(e.jogadores.filter((j) => j.funcao === 'goleiro').length, 1);
    for (const j of e.jogadores) {
      assert.equal(j.atributos.velMax, 8.5);
      assert.equal(j.atributos.aceleracao, 3.5);
      assert.equal(j.atributos.passe, 0.5);
    }
  }
});

test('limites exatos são aceitos e logo além são recusados', () => {
  const ok = (mut) => {
    const e = criarEsquema('4-4-2');
    mut(e.jogadores[3]);
    return validarEsquema(e).ok;
  };
  assert.equal(ok((j) => { j.atributos.velMax = 6; j.atributos.aceleracao = 2; }), true);
  assert.equal(ok((j) => { j.atributos.velMax = 10; j.atributos.aceleracao = 5; }), true);
  assert.equal(ok((j) => { j.atributos.velMax = 10.1; }), false);
  assert.equal(ok((j) => { j.atributos.aceleracao = 1.9; }), false);
  assert.equal(ok((j) => { j.marcacao = { tipo: 'zona', raio: 3 }; }), true);
  assert.equal(ok((j) => { j.marcacao = { tipo: 'zona', raio: 30 }; }), true);
  assert.equal(ok((j) => { j.marcacao = { tipo: 'zona', raio: 2.9 }; }), false);
  assert.equal(ok((j) => { j.marcacao = { tipo: 'zona', raio: 31 }; }), false);
  assert.equal(ok((j) => { j.marcacao = { tipo: 'individual', alvo: 11 }; }), true);
  assert.equal(ok((j) => { j.marcacao = { tipo: 'individual', alvo: 12 }; }), false);
  assert.equal(ok((j) => { j.posicoes.ataque.x = 0; j.posicoes.ataque.y = 1; }), true);
  assert.equal(ok((j) => { j.posicoes.ataque.y = -0.01; }), false);
  assert.equal(ok((j) => { j.passes = [{ para: 1, peso: 3 }, { para: 2, peso: 1 }]; }), true);
  assert.equal(ok((j) => { j.passes = [{ para: 1, peso: 0 }]; }), false);
  assert.equal(ok((j) => { j.cobre = 2; }), true);
  assert.equal(ok((j) => { j.cobre = j.id; }), false);
});

test('validar não altera o esquema recebido e as mensagens citam o jogador', () => {
  const e = criarEsquema('4-3-3');
  e.jogadores[6].passes = [{ para: 99, peso: 4 }];
  const antes = JSON.stringify(e);
  const r = validarEsquema(e);
  assert.equal(JSON.stringify(e), antes);
  assert.equal(r.ok, false);
  assert.ok(r.erros.every((m) => m.includes('Jogador 7')));
});

test('paraMetros no visitante inverte x e y; lado inválido lança', () => {
  assert.deepEqual(paraMetros({ x: 0, y: 0 }, 'visitante'), { x: 105, y: 68 });
  assert.deepEqual(deMetros({ x: 105, y: 68 }, 'visitante'), { x: 0, y: 0 });
  assert.throws(() => paraMetros({ x: 0, y: 0 }, 'x'));
  assert.throws(() => deMetros({ x: 0, y: 0 }, undefined));
});
