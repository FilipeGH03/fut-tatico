import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema, validarEsquema, paraMetros, deMetros, FORMACOES } from '../../src/nucleo/esquema.js';
import { CAMPO } from '../../src/nucleo/campo.js';

const perto = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('há as cinco formações do contrato', () => {
  assert.deepEqual([...FORMACOES].sort(), ['3-5-2', '4-2-3-1', '4-3-3', '4-4-2', '5-4-1']);
});

for (const f of ['4-4-2', '4-3-3', '3-5-2', '4-2-3-1', '5-4-1']) {
  test(`criarEsquema(${f}) passa em validarEsquema`, () => {
    const e = criarEsquema(f);
    const r = validarEsquema(e);
    assert.deepEqual(r.erros, []);
    assert.equal(r.ok, true);
    assert.equal(e.formacao, f);
    assert.equal(e.nome, f);
    assert.equal(e.jogadores.length, 11);
    assert.equal(e.jogadores.filter((j) => j.funcao === 'goleiro').length, 1);
    assert.equal(e.jogadores[0].atributos.velMax, 8.5);
    assert.equal(e.jogadores[0].atributos.aceleracao, 3.5);
    assert.equal(e.jogadores[3].atributos.passe, 0.5);
  });
}

test('formações têm a distribuição de linhas do nome', () => {
  const conta = (e, fs) => e.jogadores.filter((j) => fs.includes(j.funcao)).length;
  const e = criarEsquema('4-3-3');
  assert.equal(conta(e, ['zagueiro', 'lateral']), 4);
  assert.equal(conta(e, ['volante', 'meia']), 3);
  assert.equal(conta(e, ['ponta', 'atacante']), 3);
  const e2 = criarEsquema('3-5-2');
  assert.equal(conta(e2, ['zagueiro']), 3);
  assert.equal(conta(e2, ['atacante']), 2);
});

test('criarEsquema aceita nome e devolve objetos independentes', () => {
  const a = criarEsquema('4-4-2', 'Meu time');
  const b = criarEsquema('4-4-2');
  assert.equal(a.nome, 'Meu time');
  a.jogadores[1].atributos.passe = 0.9;
  assert.equal(b.jogadores[1].atributos.passe, 0.5);
});

test('criarEsquema recusa formação desconhecida', () => {
  assert.throws(() => criarEsquema('9-9-9'), /Formação desconhecida/);
  assert.throws(() => criarEsquema('toString'), /Formação desconhecida/);
});

test('validar acusa 10 jogadores', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores.pop();
  const r = validarEsquema(e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes('11 jogadores')), r.erros.join('|'));
});

test('validar acusa 2 goleiros', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores[1].funcao = 'goleiro';
  const r = validarEsquema(e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes('1 goleiro')), r.erros.join('|'));
});

test('validar acusa zero goleiros', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores[0].funcao = 'zagueiro';
  assert.ok(validarEsquema(e).erros.some((m) => m.includes('1 goleiro')));
});

test('validar acusa peso 4 citando o jogador', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores[6].passes = [{ para: 8, peso: 4 }];
  const r = validarEsquema(e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes('Jogador 7') && m.includes('peso')), r.erros.join('|'));
});

test('validar acusa passe para id inexistente', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores[6].passes = [{ para: 99, peso: 1 }];
  const r = validarEsquema(e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes('Jogador 7') && m.includes('99')), r.erros.join('|'));
});

test('validar acusa passe para si mesmo e passe repetido', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores[2].passes = [{ para: 3, peso: 1 }];
  assert.equal(validarEsquema(e).ok, false);
  e.jogadores[2].passes = [{ para: 4, peso: 1 }, { para: 4, peso: 2 }];
  assert.ok(validarEsquema(e).erros.some((m) => m.includes('repetido')));
});

test('validar acusa x fora de 0-1', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores[4].posicoes.ataque.x = 1.2;
  const r = validarEsquema(e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes('Jogador 5') && m.includes('x')), r.erros.join('|'));
  e.jogadores[4].posicoes.ataque.x = -0.1;
  assert.equal(validarEsquema(e).ok, false);
});

test('validar acusa estilo que não soma 1 e aceita a tolerância de 0,01', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores[8].estilo = { passeCurto: 0.5, lancamento: 0.5, conducao: 0.5, chute: 0.5 };
  const r = validarEsquema(e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes('Jogador 9') && m.includes('somar 1')), r.erros.join('|'));
  e.jogadores[8].estilo = { passeCurto: 0.505, lancamento: 0.1, conducao: 0.2, chute: 0.2 };
  assert.equal(validarEsquema(e).ok, true);
});

test('validar acusa ids repetidos, atributos, marcação, cobre e time', () => {
  const e = criarEsquema('4-3-3');
  e.jogadores[3].id = 2;
  assert.ok(validarEsquema(e).erros.some((m) => m.includes('repetido')));

  const a = criarEsquema('4-3-3');
  a.jogadores[2].atributos.velMax = 11;
  a.jogadores[2].atributos.aceleracao = 1;
  a.jogadores[2].atributos.passe = 1.5;
  assert.equal(validarEsquema(a).erros.filter((m) => m.includes('Jogador 3')).length, 3);

  const m = criarEsquema('4-3-3');
  m.jogadores[1].marcacao = { tipo: 'zona', raio: 2 };
  m.jogadores[2].marcacao = { tipo: 'individual', alvo: 12 };
  m.jogadores[3].marcacao = { tipo: 'individual', alvo: 5 };
  const rm = validarEsquema(m);
  assert.ok(rm.erros.some((x) => x.includes('Jogador 2')));
  assert.ok(rm.erros.some((x) => x.includes('Jogador 3')));
  assert.ok(!rm.erros.some((x) => x.includes('Jogador 4')));

  const c = criarEsquema('4-3-3');
  c.jogadores[1].cobre = 2;
  assert.ok(validarEsquema(c).erros.some((x) => x.includes('si mesmo')));
  c.jogadores[1].cobre = 3;
  assert.equal(validarEsquema(c).ok, true);

  const t = criarEsquema('4-3-3');
  t.time.pressao = 2;
  assert.ok(validarEsquema(t).erros.some((x) => x.includes('pressao')));
});

test('validar não quebra com lixo', () => {
  for (const v of [null, undefined, 3, 'x', [], {}, { versao: 1, jogadores: [null, 1, {}] }]) {
    const r = validarEsquema(v);
    assert.equal(r.ok, false);
    assert.ok(r.erros.length > 0);
  }
});

test('paraMetros casa e visitante', () => {
  const casa = paraMetros({ x: 0.5, y: 0.25 }, 'casa');
  perto(casa.x, 52.5);
  perto(casa.y, 17);
  const vis = paraMetros({ x: 0.2, y: 0.25 }, 'visitante');
  perto(vis.x, 105 * 0.8);
  perto(vis.y, 68 * 0.75);
  assert.throws(() => paraMetros({ x: 0, y: 0 }, 'outro'));
});

test('paraMetros/deMetros fazem ida e volta nos dois lados', () => {
  for (const lado of ['casa', 'visitante']) {
    for (const x of [0, 0.13, 0.5, 0.97, 1]) {
      for (const y of [0, 0.31, 0.5, 1]) {
        const volta = deMetros(paraMetros({ x, y }, lado), lado);
        perto(volta.x, x);
        perto(volta.y, y);
      }
    }
  }
});

test('casa e visitante ficam espelhados em torno do centro do campo', () => {
  const e = criarEsquema('4-3-3');
  for (const j of e.jogadores) {
    const p = j.posicoes.ataque;
    const c = paraMetros(p, 'casa');
    const v = paraMetros(p, 'visitante');
    perto(c.x + v.x, CAMPO.comprimento);
    perto(c.y + v.y, CAMPO.largura);
  }
  // O goleiro da casa fica perto do gol em x=0 e o do visitante perto de x=105.
  const gol = e.jogadores[0].posicoes.transicao;
  assert.ok(paraMetros(gol, 'casa').x < 10);
  assert.ok(paraMetros(gol, 'visitante').x > CAMPO.comprimento - 10);
});

test('validar acusa nome vazio, só espaços, ausente ou que não é texto (D17)', () => {
  for (const nome of ['', '   ', undefined, null, 5, {}]) {
    const e = criarEsquema('4-4-2');
    e.nome = nome;
    const r = validarEsquema(e);
    assert.equal(r.ok, false, String(nome));
    assert.ok(r.erros.some((m) => m.includes('nome')), String(nome));
  }
});

test('validar aceita nome de 60 caracteres após trim e recusa 61 (D17)', () => {
  const e = criarEsquema('4-4-2');
  e.nome = 'a'.repeat(60);
  assert.deepEqual(validarEsquema(e), { ok: true, erros: [] });
  e.nome = `  ${'a'.repeat(60)}  `;
  assert.equal(validarEsquema(e).ok, true);
  e.nome = 'a'.repeat(61);
  const r = validarEsquema(e);
  assert.equal(r.ok, false);
  assert.ok(r.erros.some((m) => m.includes('60')));
});

test('A2 borda: limites inclusivos aceitos e NaN/versão/lado inválidos recusados', () => {
  const e = criarEsquema('4-4-2');
  e.jogadores[1].atributos.velMax = 6;
  e.jogadores[2].atributos.velMax = 10;
  e.jogadores[1].atributos.aceleracao = 2;
  e.jogadores[2].atributos.aceleracao = 5;
  e.jogadores[3].marcacao = { tipo: 'zona', raio: 3 };
  e.jogadores[4].marcacao = { tipo: 'zona', raio: 30 };
  e.jogadores[5].posicoes.ataque = { x: 0, y: 1 };
  e.time.pressao = 0;
  e.time.largura = 1;
  assert.deepEqual(validarEsquema(e), { ok: true, erros: [] });

  const n = criarEsquema('4-4-2');
  n.jogadores[5].posicoes.ataque.x = NaN;
  assert.equal(validarEsquema(n).ok, false);
  const v = criarEsquema('4-4-2');
  v.versao = 2;
  assert.equal(validarEsquema(v).ok, false);
  assert.throws(() => paraMetros({ x: 0.5, y: 0.5 }, 'outro'));
  assert.throws(() => deMetros({ x: 1, y: 1 }, undefined));
});

test('A2 borda: criarEsquema tem atributos padrão 0,5, velMax 8,5, aceleração 3,5 e 1 goleiro', () => {
  for (const f of FORMACOES) {
    const e = criarEsquema(f);
    assert.equal(e.nome, f);
    assert.equal(e.jogadores.filter((j) => j.funcao === 'goleiro').length, 1);
    for (const j of e.jogadores) {
      assert.equal(j.atributos.velMax, 8.5);
      assert.equal(j.atributos.aceleracao, 3.5);
      assert.equal(j.atributos.passe, 0.5);
    }
  }
});
