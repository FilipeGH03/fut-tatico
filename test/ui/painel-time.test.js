import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarPainelTime } from '../../src/ui/painel-time.js';
import { criarEditor } from '../../src/ui/editor.js';
import { editarEsquema } from '../../src/ui/jogador-edicao.js';
import { validarEsquema } from '../../src/nucleo/esquema.js';
import { PARAMETROS_TIME } from '../../src/ui/time-esquemas.js';

/** DOM mínimo: o bastante para o painel montar, sincronizar e receber eventos. */
class Elemento {
  constructor(tag, doc) {
    this.tagName = tag;
    this.ownerDocument = doc;
    this.attrs = {};
    this.children = [];
    this.listeners = {};
    this.textContent = '';
    this.value = '';
  }
  setAttribute(k, v) {
    this.attrs[k] = v;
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
}
const doc = { createElement: (tag) => new Elemento(tag, doc) };
const controle = (raiz, campo) => [...raiz.todos()].find((e) => e.attrs['data-campo'] === campo);
const saida = (raiz, campo) => {
  const linha = [...raiz.todos()].find((e) => e.attrs.class === 'pj-linha' && e.children.some((c) => c.attrs['data-campo'] === campo));
  return linha.children.find((c) => c.tagName === 'output');
};

function montar() {
  const raiz = new Elemento('div', doc);
  let editor = criarEditor('4-3-3');
  const painel = criarPainelTime(raiz, {
    aoEditar: (edicao) => {
      editor = editarEsquema(editor, edicao);
      painel.atualizar(editor.esquema);
    },
  });
  painel.atualizar(editor.esquema);
  return { raiz, painel, estado: () => editor, trocar: (e) => { editor = { ...editor, esquema: e }; painel.atualizar(e); } };
}

test('o painel tem um slider de 0 a 1 para altura, compactação, largura e pressão, rotulado', () => {
  const { raiz } = montar();
  const rotulos = [...raiz.todos()].filter((e) => e.tagName === 'label').map((l) => l.textContent);
  assert.deepEqual(rotulos, ['Altura da linha', 'Compactação', 'Largura', 'Pressão', 'Progressão']);
  for (const { campo } of PARAMETROS_TIME) {
    const c = controle(raiz, campo);
    assert.ok(c, campo);
    assert.equal(c.attrs.type, 'range');
    assert.equal(c.attrs.min, '0');
    assert.equal(c.attrs.max, '1');
    assert.equal(c.attrs.step, '0.01');
    assert.ok(c.attrs.id && c.attrs.title);
    const rot = [...raiz.todos()].find((e) => e.tagName === 'label' && e.attrs.for === c.attrs.id);
    assert.ok(rot, `rótulo ligado a ${campo}`);
  }
});

test('os sliders mostram os valores do esquema atual, também depois de trocá-lo', () => {
  const { raiz, estado, trocar } = montar();
  for (const { campo } of PARAMETROS_TIME) {
    assert.equal(controle(raiz, campo).value, String(estado().esquema.time[campo]));
  }
  assert.equal(saida(raiz, 'pressao').textContent, '50%');
  trocar({ ...estado().esquema, time: { alturaLinha: 0.72, compactacao: 0.8, largura: 0.6, pressao: 0.9 } });
  assert.equal(controle(raiz, 'alturaLinha').value, '0.72');
  assert.equal(saida(raiz, 'pressao').textContent, '90%');
});

test('mexer num slider muda só aquele parâmetro e o esquema continua válido', () => {
  const { raiz, estado } = montar();
  const antes = { ...estado().esquema.time };
  controle(raiz, 'compactacao').value = '0.85';
  controle(raiz, 'compactacao').disparar('input');
  assert.deepEqual(estado().esquema.time, { ...antes, compactacao: 0.85 });
  assert.equal(saida(raiz, 'compactacao').textContent, '85%');
  for (const [campo, v] of [['alturaLinha', '0.3'], ['largura', '1'], ['pressao', '0']]) {
    controle(raiz, campo).value = v;
    controle(raiz, campo).disparar('input');
  }
  assert.deepEqual(estado().esquema.time, { alturaLinha: 0.3, compactacao: 0.85, largura: 1, pressao: 0, progressao: 0 });
  assert.deepEqual(validarEsquema(estado().esquema), { ok: true, erros: [] });
});

test('valor fora da faixa chega limitado a 0-1', () => {
  const { raiz, estado } = montar();
  controle(raiz, 'largura').value = '3';
  controle(raiz, 'largura').disparar('input');
  assert.equal(estado().esquema.time.largura, 1);
});

test('progressão (D40): slider de 0 a 100% que começa em 0% num esquema novo e abre em 0% num esquema antigo', () => {
  const { raiz, estado, trocar } = montar();
  const c = controle(raiz, 'progressao');
  assert.ok(c, 'controle progressao');
  assert.equal(c.attrs.min, '0');
  assert.equal(c.attrs.max, '1');
  assert.equal(c.value, '0');
  assert.equal(saida(raiz, 'progressao').textContent, '0%');
  c.value = '0.75';
  c.disparar('input');
  assert.equal(estado().esquema.time.progressao, 0.75);
  assert.equal(saida(raiz, 'progressao').textContent, '75%');
  const { progressao, ...semCampo } = estado().esquema.time;
  trocar({ ...estado().esquema, time: semCampo });
  assert.equal(controle(raiz, 'progressao').value, '0');
  assert.equal(saida(raiz, 'progressao').textContent, '0%');
});
