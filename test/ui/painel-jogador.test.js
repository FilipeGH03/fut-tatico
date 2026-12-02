import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarPainel } from '../../src/ui/painel-jogador.js';
import { criarEditor } from '../../src/ui/editor.js';
import { editarEsquema, jogadorPorId, CAMPOS_ESTILO } from '../../src/ui/jogador-edicao.js';
import { validarEsquema } from '../../src/nucleo/esquema.js';
import { pressaoAlta442 } from '../../src/nucleo/esquemas-prontos.js';

/** DOM mínimo: o bastante para o painel montar, sincronizar e receber eventos. */
class Elemento {
  constructor(tag, doc) {
    this.tagName = tag;
    this.ownerDocument = doc;
    this.attrs = {};
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.classes = new Set();
    this.classList = {
      toggle: (c, on) => (on ? this.classes.add(c) : this.classes.delete(c)),
    };
  }
  setAttribute(k, v) {
    this.attrs[k] = v;
    if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-./g, (m) => m[1].toUpperCase())] = v;
    if (k === 'value') this.attrValue = v;
  }
  append(...filhos) {
    for (const f of filhos) {
      if (typeof f === 'string') this.textContent += f;
      else this.children.push(f);
    }
  }
  replaceChildren(...filhos) {
    this.children = [];
    this.append(...filhos);
  }
  addEventListener(tipo, fn) {
    (this.listeners[tipo] ??= []).push(fn);
  }
  disparar(tipo) {
    for (const fn of this.listeners[tipo] ?? []) fn({ target: this });
  }
  *todos() {
    yield this;
    for (const c of this.children) yield* c.todos();
  }
  achar(pred) {
    for (const e of this.todos()) if (pred(e)) return e;
    return null;
  }
}
const doc = { createElement: (tag) => new Elemento(tag, doc) };
const campo = (raiz, nome) => raiz.achar((e) => e.dataset.campo === nome);
const linha = (raiz, nome) => raiz.achar((e) => e.dataset.linha === nome);
const tipo = (raiz, nome) => raiz.achar((e) => e.dataset.tipo === nome);

function montar() {
  const raiz = new Elemento('div', doc);
  const adversario = pressaoAlta442();
  let editor = { ...criarEditor('4-3-3'), selecionado: 6 };
  const painel = criarPainel(raiz, {
    aoEditar: (edicao) => {
      editor = editarEsquema(editor, edicao);
      painel.atualizar(editor);
    },
    adversario,
  });
  painel.atualizar(editor);
  return { raiz, painel, estado: () => editor };
}

test('sem jogador selecionado o formulário fica vazio; com seleção aparecem todos os campos', () => {
  const { raiz, painel, estado } = montar();
  for (const n of ['funcao', 'cobre', 'raio', 'alvo', 'velMax', 'aceleracao', 'passe', 'finalizacao', 'desarme', 'controle', 'goleiro', 'passes', ...CAMPOS_ESTILO]) {
    assert.ok(campo(raiz, n), `campo ${n} ausente`);
  }
  painel.atualizar({ ...estado(), selecionado: null });
  assert.equal(raiz.children.length, 0);
});

test('o painel mostra os valores do jogador e alterna zona/individual', () => {
  const { raiz, estado } = montar();
  const j = jogadorPorId(estado().esquema, 6);
  assert.equal(campo(raiz, 'funcao').value, j.funcao);
  assert.equal(campo(raiz, 'raio').value, String(j.marcacao.raio));
  assert.equal(linha(raiz, 'zona').hidden, false);
  assert.equal(linha(raiz, 'individual').hidden, true);
  assert.equal(campo(raiz, 'cobre').value, '');
});

test('editar pelo painel muda o esquema e ele continua válido', () => {
  const { raiz, estado } = montar();
  const mexer = (nome, valor, evento = 'input') => {
    campo(raiz, nome).value = valor;
    campo(raiz, nome).disparar(evento);
    const r = validarEsquema(estado().esquema);
    assert.ok(r.ok, r.erros.join(' | '));
  };
  const j = () => jogadorPorId(estado().esquema, 6);

  mexer('raio', '25');
  assert.deepEqual(j().marcacao, { tipo: 'zona', raio: 25 });
  assert.equal(linha(raiz, 'zona').children.at(-1).textContent, '25 m');

  mexer('funcao', 'meia', 'change');
  assert.equal(j().funcao, 'meia');

  mexer('cobre', '3', 'change');
  assert.equal(j().cobre, 3);
  mexer('cobre', '', 'change');
  assert.equal(j().cobre, null);

  tipo(raiz, 'individual').disparar('click');
  assert.equal(j().marcacao.tipo, 'individual');
  assert.equal(linha(raiz, 'individual').hidden, false);
  assert.equal(linha(raiz, 'zona').hidden, true);
  mexer('alvo', '9', 'change');
  assert.deepEqual(j().marcacao, { tipo: 'individual', alvo: 9 });
  assert.equal(campo(raiz, 'alvo').value, '9');

  tipo(raiz, 'zona').disparar('click');
  assert.deepEqual(j().marcacao, { tipo: 'zona', raio: 12 });

  mexer('velMax', '9.5');
  assert.equal(j().atributos.velMax, 9.5);
  mexer('goleiro', '0.8');
  assert.equal(j().atributos.goleiro, 0.8);
});

test('estilo: ao mexer num controle os outros se atualizam na tela e a soma é 1', () => {
  const { raiz, estado } = montar();
  campo(raiz, 'chute').value = '0.5';
  campo(raiz, 'chute').disparar('input');
  const s = CAMPOS_ESTILO.reduce((t, c) => t + Number(campo(raiz, c).value), 0);
  assert.ok(Math.abs(s - 1) < 1e-9);
  assert.equal(campo(raiz, 'chute').value, '0.5');
  assert.ok(Math.abs(jogadorPorId(estado().esquema, 6).estilo.chute - 0.5) < 1e-9);
});

test('o goleiro não troca de função e as opções excluem goleiro para os demais', () => {
  const raiz = new Elemento('div', doc);
  const editor = { ...criarEditor('4-3-3'), selecionado: 1 };
  const painel = criarPainel(raiz, { aoEditar: () => {} });
  painel.atualizar(editor);
  assert.equal(campo(raiz, 'funcao').disabled, true);
  assert.equal(campo(raiz, 'funcao').children.length, 1);
  painel.atualizar({ ...editor, selecionado: 3 });
  assert.equal(campo(raiz, 'funcao').disabled, false);
  assert.ok(!campo(raiz, 'funcao').children.some((o) => o.attrs.value === 'goleiro'));
  assert.ok(!campo(raiz, 'cobre').children.some((o) => o.attrs.value === '3'), 'não oferece cobrir a si mesmo');
});
