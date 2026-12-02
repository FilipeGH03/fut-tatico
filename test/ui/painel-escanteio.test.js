import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comEscanteio, escanteiosPermitidos, comFuncao, jogadorPorId } from '../../src/ui/jogador-edicao.js';
import { criarPainel } from '../../src/ui/painel-jogador.js';
import { criarEditor } from '../../src/ui/editor.js';
import { editarEsquema } from '../../src/ui/jogador-edicao.js';
import { criarEsquema, validarEsquema, funcaoEscanteio } from '../../src/nucleo/esquema.js';
import { exportarTexto, importarTexto } from '../../src/nucleo/persistencia.js';

class El {
  constructor(tag, doc) { this.tagName = tag; this.ownerDocument = doc; this.children = []; this.listeners = {}; this.dataset = {}; this.value = ''; this.textContent = ''; this.disabled = false; this.hidden = false; this.classList = { toggle() {} }; }
  setAttribute(k, v) { if (k.startsWith('data-')) this.dataset[k.slice(5)] = v; if (k === 'value') this.attrValue = v; }
  append(...f) { for (const x of f) typeof x === 'string' ? (this.textContent += x) : this.children.push(x); }
  replaceChildren(...f) { this.children = []; this.textContent = ''; this.append(...f); }
  addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); }
  disparar(t) { for (const fn of this.listeners[t] ?? []) fn({ target: this }); }
  *todos() { yield this; for (const c of this.children) yield* c.todos(); }
  achar(p) { for (const e of this.todos()) if (p(e)) return e; return null; }
}
const doc = { createElement: (t) => new El(t, doc) };

function montar(sel) {
  const raiz = new El('div', doc);
  let ed = { ...criarEditor('4-3-3'), selecionado: sel };
  const painel = criarPainel(raiz, { aoEditar: (f) => { ed = editarEsquema(ed, f); painel.atualizar(ed); } });
  painel.atualizar(ed);
  const campo = () => raiz.achar((e) => e.dataset.campo === 'escanteio');
  return { raiz, campo, ed: () => ed, j: () => jogadorPorId(ed.esquema, sel) };
}

test('painel mostra o valor efetivo, com (padrão) na opção da função', () => {
  const e = criarEsquema('4-3-3');
  const meia = e.jogadores.find((j) => j.funcao === 'meia');
  const { campo } = montar(meia.id);
  assert.equal(campo().value, 'entrada');
  const textos = campo().children.map((o) => o.textContent);
  assert.deepEqual(textos, ['Área', 'Entrada da área (padrão)', 'Fica']);
});

test('mudar grava no esquema, continua válido e sobrevive a exportar/importar', () => {
  const e = criarEsquema('4-3-3');
  const meia = e.jogadores.find((j) => j.funcao === 'meia');
  const m = montar(meia.id);
  m.campo().value = 'area';
  m.campo().disparar('change');
  assert.equal(m.j().escanteio, 'area');
  assert.equal(validarEsquema(m.ed().esquema).ok, true);
  const volta = importarTexto(exportarTexto(m.ed().esquema));
  const r = volta.esquema ?? volta;
  assert.equal(funcaoEscanteio(jogadorPorId(r, meia.id)), 'area');
  // voltar ao padrão remove o campo
  m.campo().value = 'entrada';
  m.campo().disparar('change');
  assert.equal('escanteio' in m.j(), false);
});

test('goleiro só tem Fica e fica desabilitado', () => {
  const e = criarEsquema('4-3-3');
  const g = e.jogadores.find((j) => j.funcao === 'goleiro');
  const { campo } = montar(g.id);
  assert.equal(campo().children.length, 1);
  assert.equal(campo().value, 'fica');
  assert.equal(campo().disabled, true);
  assert.deepEqual(escanteiosPermitidos(e, g.id), ['fica']);
  assert.throws(() => comEscanteio(e, g.id, 'area'));
  assert.throws(() => comEscanteio(e, 2, 'longe'));
});

test('trocar a função muda o padrão mostrado', () => {
  const e = criarEsquema('4-3-3');
  const z = e.jogadores.find((j) => j.funcao === 'zagueiro');
  const e2 = comFuncao(e, z.id, 'volante');
  assert.equal(funcaoEscanteio(jogadorPorId(e2, z.id)), 'fica');
});
