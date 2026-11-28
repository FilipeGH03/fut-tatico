import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPOS_ATRIBUTO,
  CAMPOS_ESTILO,
  LIMITES_ATRIBUTOS,
  alvoPadrao,
  comAtributo,
  comCobre,
  comEstilo,
  comFuncao,
  comMarcacaoIndividual,
  comMarcacaoZona,
  editarEsquema,
  funcoesPermitidas,
  jogadorPorId,
  renormalizarEstilo,
  zonaDoJogador,
} from '../../src/ui/jogador-edicao.js';
import { criarEditor, apertar } from '../../src/ui/editor.js';
import { criarVista, paraPixels } from '../../src/ui/escala.js';
import { criarEsquema, validarEsquema, paraMetros, FORMACOES } from '../../src/nucleo/esquema.js';
import { pressaoAlta442 } from '../../src/nucleo/esquemas-prontos.js';

const soma = (e) => CAMPOS_ESTILO.reduce((s, c) => s + e[c], 0);
const valido = (esq) => {
  const r = validarEsquema(esq);
  assert.ok(r.ok, r.erros.join(' | '));
};
const copia = (o) => JSON.parse(JSON.stringify(o));

test('editar cada campo muda o esquema e ele continua válido', () => {
  for (const formacao of FORMACOES) {
    const base = criarEsquema(formacao);
    const original = copia(base);
    const id = 6;
    const casos = [
      comFuncao(base, id, 'meia'),
      comMarcacaoZona(base, id, 20),
      comMarcacaoIndividual(base, id, 9),
      comCobre(base, id, 7),
      comEstilo(base, id, 'chute', 0.4),
      comAtributo(base, id, 'velMax', 9.5),
      comAtributo(base, id, 'goleiro', 0.9),
    ];
    for (const novo of casos) {
      assert.notEqual(novo, base);
      valido(novo);
    }
    assert.deepEqual(base, original, 'o esquema recebido não é mutado');
  }
});

test('só o jogador editado muda; os demais são os mesmos objetos', () => {
  const base = criarEsquema('4-3-3');
  const novo = comAtributo(base, 5, 'passe', 0.9);
  for (const j of base.jogadores) {
    if (j.id === 5) assert.notEqual(novo.jogadores.find((o) => o.id === 5), j);
    else assert.equal(novo.jogadores.find((o) => o.id === j.id), j);
  }
  assert.equal(novo.time, base.time);
});

test('função: o goleiro continua goleiro e ninguém mais vira goleiro', () => {
  const e = criarEsquema('4-4-2');
  assert.deepEqual(funcoesPermitidas(e, 1), ['goleiro']);
  assert.ok(!funcoesPermitidas(e, 2).includes('goleiro'));
  assert.ok(funcoesPermitidas(e, 2).includes('volante'));
  assert.throws(() => comFuncao(e, 2, 'goleiro'), /não permitida/);
  assert.throws(() => comFuncao(e, 1, 'meia'), /não permitida/);
  assert.throws(() => comFuncao(e, 2, 'bruxo'), /não permitida/);
  assert.deepEqual(funcoesPermitidas(e, 99), []);
});

test('função: o nome gerado acompanha a função, o nome escolhido fica', () => {
  const e = criarEsquema('4-3-3');
  assert.equal(jogadorPorId(e, 7).nome, 'Meia 7');
  assert.equal(jogadorPorId(comFuncao(e, 7, 'volante'), 7).nome, 'Volante 7');
  const nomeado = { ...e, jogadores: e.jogadores.map((j) => (j.id === 7 ? { ...j, nome: 'Craque' } : j)) };
  assert.equal(jogadorPorId(comFuncao(nomeado, 7, 'volante'), 7).nome, 'Craque');
});

test('marcação: zona com raio limitado a 3-30 m; individual com alvo 1-11', () => {
  const e = criarEsquema('4-3-3');
  assert.deepEqual(jogadorPorId(comMarcacaoZona(e, 3, 18), 3).marcacao, { tipo: 'zona', raio: 18 });
  assert.equal(jogadorPorId(comMarcacaoZona(e, 3, 1), 3).marcacao.raio, 3);
  assert.equal(jogadorPorId(comMarcacaoZona(e, 3, 99), 3).marcacao.raio, 30);
  assert.throws(() => comMarcacaoZona(e, 3, NaN), RangeError);
  assert.throws(() => comMarcacaoZona(e, 3, '12'), RangeError);

  const ind = comMarcacaoIndividual(e, 3, 10);
  assert.deepEqual(jogadorPorId(ind, 3).marcacao, { tipo: 'individual', alvo: 10 });
  // Voltar para zona descarta o alvo.
  assert.deepEqual(jogadorPorId(comMarcacaoZona(ind, 3, 12), 3).marcacao, { tipo: 'zona', raio: 12 });
  for (const ruim of [0, 12, 2.5, '3', null]) {
    assert.throws(() => comMarcacaoIndividual(e, 3, ruim), /Alvo inválido/);
  }
});

test('marcação individual escolhe um adversário: alvo padrão é o primeiro que não é goleiro', () => {
  const adv = pressaoAlta442();
  const alvo = alvoPadrao(adv);
  assert.notEqual(adv.jogadores.find((j) => j.id === alvo).funcao, 'goleiro');
  assert.equal(alvoPadrao(null), 2);
  assert.equal(alvoPadrao(undefined), 2);
  valido(comMarcacaoIndividual(criarEsquema('4-3-3'), 4, alvo));
});

test('cobre: companheiro ou ninguém, nunca o próprio jogador', () => {
  const e = criarEsquema('4-3-3');
  const c = comCobre(e, 2, 3);
  assert.equal(jogadorPorId(c, 2).cobre, 3);
  assert.equal(jogadorPorId(comCobre(c, 2, null), 2).cobre, null);
  assert.throws(() => comCobre(e, 2, 2), /só pode cobrir/);
  assert.throws(() => comCobre(e, 2, 12), /só pode cobrir/);
  assert.throws(() => comCobre(e, 99, 1), /não existe/);
});

test('estilo: editar um campo renormaliza os outros para somar 1', () => {
  const base = criarEsquema('4-3-3').jogadores[5].estilo;
  for (const campo of CAMPOS_ESTILO) {
    for (const v of [0, 0.01, 0.123, 0.25, 0.5, 0.777, 0.99, 1]) {
      const novo = renormalizarEstilo(base, campo, v);
      assert.ok(Math.abs(soma(novo) - 1) < 1e-9, `${campo}=${v}: soma ${soma(novo)}`);
      assert.equal(novo[campo], v);
      for (const c of CAMPOS_ESTILO) assert.ok(novo[c] >= 0 && novo[c] <= 1, `${c} fora de 0-1`);
    }
  }
});

test('estilo: os outros mantêm a proporção entre si', () => {
  const base = { passeCurto: 0.5, lancamento: 0.3, conducao: 0.1, chute: 0.1 };
  const novo = renormalizarEstilo(base, 'passeCurto', 0.1);
  // outros somavam 0,5 e passam a somar 0,9: fator 1,8
  assert.deepEqual(novo, { passeCurto: 0.1, lancamento: 0.54, conducao: 0.18, chute: 0.18 });
});

test('estilo: se os outros eram zero, o resto se divide igual; com 1 os outros zeram', () => {
  const zerado = { passeCurto: 1, lancamento: 0, conducao: 0, chute: 0 };
  const a = renormalizarEstilo(zerado, 'passeCurto', 0.4);
  assert.deepEqual(a, { passeCurto: 0.4, lancamento: 0.2, conducao: 0.2, chute: 0.2 });
  const b = renormalizarEstilo(a, 'chute', 1);
  assert.deepEqual(b, { passeCurto: 0, lancamento: 0, conducao: 0, chute: 1 });
});

test('estilo: fora de 0-1 é limitado, não numérico lança erro e a soma fecha em 1 em sequência de edições', () => {
  const base = criarEsquema('4-4-2').jogadores[8].estilo;
  assert.equal(renormalizarEstilo(base, 'chute', 7).chute, 1);
  assert.equal(renormalizarEstilo(base, 'chute', -3).chute, 0);
  assert.throws(() => renormalizarEstilo(base, 'chute', NaN), RangeError);
  assert.throws(() => renormalizarEstilo(base, 'drible', 0.1), /desconhecido/);

  let e = criarEsquema('4-4-2');
  const passos = [
    ['chute', 0.33],
    ['conducao', 0.71],
    ['lancamento', 0.05],
    ['passeCurto', 0.9],
    ['chute', 0.001],
    ['conducao', 0.999],
  ];
  for (const [campo, v] of passos) {
    e = comEstilo(e, 9, campo, v);
    valido(e);
    assert.ok(Math.abs(soma(jogadorPorId(e, 9).estilo) - 1) < 1e-9);
  }
});

test('atributos: limitados à faixa do contrato; campo desconhecido lança erro', () => {
  const e = criarEsquema('4-3-3');
  for (const campo of CAMPOS_ATRIBUTO) {
    const { min, max } = LIMITES_ATRIBUTOS[campo];
    const meio = (min + max) / 2;
    assert.equal(jogadorPorId(comAtributo(e, 8, campo, meio), 8).atributos[campo], meio);
    assert.equal(jogadorPorId(comAtributo(e, 8, campo, min - 5), 8).atributos[campo], min);
    assert.equal(jogadorPorId(comAtributo(e, 8, campo, max + 5), 8).atributos[campo], max);
    valido(comAtributo(e, 8, campo, max + 5));
    valido(comAtributo(e, 8, campo, min - 5));
  }
  assert.throws(() => comAtributo(e, 8, 'forca', 1), /desconhecido/);
  assert.throws(() => comAtributo(e, 8, 'passe', NaN), RangeError);
  assert.deepEqual(CAMPOS_ATRIBUTO, [
    'velMax',
    'aceleracao',
    'passe',
    'finalizacao',
    'desarme',
    'controle',
    'goleiro',
  ]);
});

test('zona desenhada: centro na foto da fase ativa, raio da marcação; individual não tem zona', () => {
  const e = comMarcacaoZona(criarEsquema('4-3-3'), 6, 17);
  for (const fase of ['ataque', 'defesa', 'transicao']) {
    const z = zonaDoJogador(e, fase, 6);
    const c = paraMetros(jogadorPorId(e, 6).posicoes[fase], 'casa');
    assert.deepEqual(z, { x: c.x, y: c.y, raio: 17 });
  }
  assert.equal(zonaDoJogador(comMarcacaoIndividual(e, 6, 3), 'ataque', 6), null);
  assert.equal(zonaDoJogador(e, 'ataque', null), null);
  assert.equal(zonaDoJogador(e, 'ataque', 99), null);
});

test('editarEsquema troca só o esquema do editor, mantendo seleção e fase', () => {
  const vista = criarVista({ largura: 1110, altura: 740 });
  let ed = criarEditor('4-3-3');
  const j = jogadorPorId(ed.esquema, 6);
  ed = apertar(ed, vista, paraPixels(vista, paraMetros(j.posicoes.ataque, 'casa')));
  assert.equal(ed.selecionado, 6);
  const novo = editarEsquema(ed, (e) => comMarcacaoZona(e, 6, 25));
  assert.notEqual(novo, ed);
  assert.equal(novo.selecionado, 6);
  assert.equal(novo.fase, ed.fase);
  assert.equal(jogadorPorId(novo.esquema, 6).marcacao.raio, 25);
  assert.equal(editarEsquema(ed, (e) => e), ed);
});
