import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEsquema, validarEsquema, FORMACOES } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { salvarEsquema, carregarEsquema } from '../../src/nucleo/persistencia.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { criarEditor, trocarEsquema } from '../../src/ui/editor.js';
import {
  PARAMETROS_TIME, comParametroTime, ehCampoTime, opcoesEsquemas, esquemaDaOpcao, salvarComNome,
} from '../../src/ui/time-esquemas.js';

function storageFalso() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, v); } };
}
const storageQuebrado = {
  getItem() { throw new Error('bloqueado'); },
  setItem() { throw new Error('cheio'); },
};

test('os quatro parâmetros do time são os do contrato, na ordem do painel', () => {
  assert.deepEqual(PARAMETROS_TIME.map((p) => p.campo), ['alturaLinha', 'compactacao', 'largura', 'pressao', 'progressao']);
  // D40: o painel traz os cinco campos de time do contrato, na ordem do esquema.
  assert.deepEqual(Object.keys(criarEsquema('4-3-3').time), PARAMETROS_TIME.map((p) => p.campo));
  assert.ok(PARAMETROS_TIME.every((p) => p.rotulo && p.dica));
  assert.ok(ehCampoTime('largura') && !ehCampoTime('velMax') && !ehCampoTime(undefined));
});

test('comParametroTime troca só o campo pedido, sem mutar o esquema', () => {
  const e = criarEsquema('4-4-2');
  const antes = JSON.stringify(e);
  const novo = comParametroTime(e, 'pressao', 0.83);
  assert.equal(JSON.stringify(e), antes);
  assert.equal(novo.time.pressao, 0.83);
  assert.deepEqual({ ...novo.time, pressao: 0.5 }, e.time);
  assert.equal(novo.jogadores, e.jogadores);
  assert.deepEqual(validarEsquema(novo), { ok: true, erros: [] });
});

test('comParametroTime limita a 0-1, arredonda em centésimos e devolve o mesmo esquema sem mudança', () => {
  const e = criarEsquema('4-4-2');
  assert.equal(comParametroTime(e, 'largura', 7).time.largura, 1);
  assert.equal(comParametroTime(e, 'largura', -3).time.largura, 0);
  assert.equal(comParametroTime(e, 'largura', 0.123456).time.largura, 0.12);
  assert.equal(comParametroTime(e, 'largura', 0.5), e);
  assert.equal(comParametroTime(e, 'largura', 0.501), e);
});

test('comParametroTime recusa campo desconhecido e valor que não é número finito', () => {
  const e = criarEsquema('4-4-2');
  assert.throws(() => comParametroTime(e, 'altura', 0.5), /desconhecido/);
  assert.throws(() => comParametroTime(e, '__proto__', 0.5), /desconhecido/);
  for (const v of [NaN, Infinity, '0.5', null, undefined]) {
    assert.throws(() => comParametroTime(e, 'pressao', v), /inválido/);
  }
});

test('comParametroTime: qualquer sequência de valores mantém o esquema válido', () => {
  const alea = criarAleatorio(7);
  let e = criarEsquema('3-5-2');
  for (let i = 0; i < 300; i++) {
    const campo = PARAMETROS_TIME[Math.floor(alea.proximo() * PARAMETROS_TIME.length)].campo;
    e = comParametroTime(e, campo, alea.entre(-1, 2));
    assert.ok(e.time[campo] >= 0 && e.time[campo] <= 1);
  }
  assert.deepEqual(validarEsquema(e), { ok: true, erros: [] });
});

test('opcoesEsquemas: formações e os 3 prontos; salvos só quando existem', () => {
  const grupos = opcoesEsquemas();
  assert.deepEqual(grupos.map((g) => g.rotulo), ['Formações', 'Prontos']);
  assert.deepEqual(grupos[0].opcoes.map((o) => o.rotulo), [...FORMACOES]);
  assert.equal(grupos[1].opcoes.length, 3);
  assert.equal(grupos[1].opcoes.length, Object.keys(ESQUEMAS_PRONTOS).length);
  const s = storageFalso();
  assert.equal(opcoesEsquemas(s).length, 2);
  salvarEsquema(s, criarEsquema('5-4-1', 'Zeta'));
  salvarEsquema(s, criarEsquema('4-4-2', 'Alfa'));
  const com = opcoesEsquemas(s);
  assert.deepEqual(com[2].opcoes, [
    { valor: 'salvo:Alfa', rotulo: 'Alfa' },
    { valor: 'salvo:Zeta', rotulo: 'Zeta' },
  ]);
  assert.equal(opcoesEsquemas(storageQuebrado).length, 2);
});

test('esquemaDaOpcao: toda opção listada vira um esquema válido e novo a cada chamada', () => {
  const s = storageFalso();
  salvarEsquema(s, criarEsquema('4-2-3-1', 'Meu'));
  for (const g of opcoesEsquemas(s)) {
    for (const o of g.opcoes) {
      const a = esquemaDaOpcao(o.valor, s);
      assert.ok(a, o.valor);
      assert.deepEqual(validarEsquema(a), { ok: true, erros: [] }, o.valor);
      assert.notEqual(esquemaDaOpcao(o.valor, s), a, `${o.valor} divide estado entre chamadas`);
    }
  }
  assert.equal(esquemaDaOpcao('pronto:posse433').formacao, '4-3-3');
  assert.equal(esquemaDaOpcao('salvo:Meu', s).formacao, '4-2-3-1');
});

test('esquemaDaOpcao: opção desconhecida, salvo ausente ou storage quebrado dão null', () => {
  const s = storageFalso();
  for (const v of ['', 'x', 'formacao:9-9-9', 'pronto:nada', 'pronto:constructor', 'pronto:__proto__', 'salvo:nada', 'outro:1', undefined, null]) {
    assert.equal(esquemaDaOpcao(v, s), null, String(v));
  }
  assert.equal(esquemaDaOpcao('salvo:Meu'), null);
  assert.equal(esquemaDaOpcao('salvo:Meu', storageQuebrado), null);
});

test('salvarComNome salva com o nome pedido (ou o do esquema, se vazio) e o esquema salvo leva o nome', () => {
  const s = storageFalso();
  const e = criarEsquema('4-3-3', 'Base');
  const r = salvarComNome(s, e, '  Jogo de sábado  ');
  assert.deepEqual({ ok: r.ok, erros: r.erros }, { ok: true, erros: [] });
  assert.equal(r.esquema.nome, 'Jogo de sábado');
  assert.equal(e.nome, 'Base');
  assert.deepEqual(carregarEsquema(s, 'Jogo de sábado'), r.esquema);
  const vazio = salvarComNome(s, e, '   ');
  assert.equal(vazio.esquema, e);
  assert.ok(carregarEsquema(s, 'Base'));
});

test('salvarComNome devolve os erros de storage quebrado e de esquema inválido, sem lançar', () => {
  const e = criarEsquema('4-3-3');
  const a = salvarComNome(storageQuebrado, e, 'X');
  assert.equal(a.ok, false);
  assert.match(a.erros.join(' '), /gravar/);
  const invalido = { ...e, jogadores: e.jogadores.slice(1) };
  const b = salvarComNome(storageFalso(), invalido, 'Y');
  assert.equal(b.ok, false);
  assert.ok(b.erros.length > 0);
});

test('trocarEsquema põe o esquema no editor, limpa seleção e arrasto e recusa esquema inválido', () => {
  let ed = criarEditor('4-3-3');
  ed = { ...ed, selecionado: 3, fase: 'defesa' };
  const novo = ESQUEMAS_PRONTOS.retranca541();
  const t = trocarEsquema(ed, novo);
  assert.equal(t.esquema, novo);
  assert.equal(t.selecionado, null);
  assert.equal(t.arrasto, null);
  assert.equal(t.fase, 'defesa');
  assert.equal(ed.esquema.formacao, '4-3-3');
  assert.throws(() => trocarEsquema(ed, { ...novo, versao: 2 }), /inválido/);
  assert.throws(() => trocarEsquema(ed, null), /inválido/);
});
