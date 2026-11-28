import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarPainelEsquemas, MAX_ERROS_NA_TELA } from '../../src/ui/painel-esquemas.js';
import { criarEsquema, validarEsquema } from '../../src/nucleo/esquema.js';
import { exportarTexto, listarEsquemas, carregarEsquema } from '../../src/nucleo/persistencia.js';

/** DOM mínimo: o bastante para o painel montar, mostrar mensagens e receber cliques. */
class Elemento {
  constructor(tag, doc) {
    this.tagName = tag;
    this.ownerDocument = doc;
    this.attrs = {};
    this.children = [];
    this.listeners = {};
    this.textContent = '';
    this.value = '';
    this.hidden = false;
    this.disabled = false;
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
    this.textContent = '';
    this.append(...filhos);
  }
  addEventListener(tipo, fn) {
    (this.listeners[tipo] ??= []).push(fn);
  }
  disparar(tipo) {
    for (const fn of this.listeners[tipo] ?? []) fn({ target: this });
  }
  select() {
    this.selecionado = true;
  }
}
const doc = { createElement: (tag) => new Elemento(tag, doc) };
/** Tudo o que está escrito na mensagem, uma linha por parágrafo. */
const linhas = (el) => el.children.map((p) => p.textContent);

function storageFalso() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, v); } };
}
const storageQuebrado = {
  getItem() { throw new Error('bloqueado'); },
  setItem() { throw new Error('cheio'); },
};

function montar(storage = storageFalso(), esquemaInicial = criarEsquema('4-3-3', 'Meu 433')) {
  const el = {
    nome: new Elemento('input', doc),
    salvar: new Elemento('button', doc),
    salvos: new Elemento('select', doc),
    carregar: new Elemento('button', doc),
    exportar: new Elemento('button', doc),
    importar: new Elemento('button', doc),
    texto: new Elemento('textarea', doc),
    mensagem: new Elemento('div', doc),
  };
  const reg = { carregados: [], salvos: [], mudouSalvos: 0 };
  let atual = esquemaInicial;
  const painel = criarPainelEsquemas(el, {
    storage,
    obterEsquema: () => atual,
    aoCarregar: (e, origem) => { reg.carregados.push({ e, origem }); atual = e; },
    aoSalvar: (e) => { reg.salvos.push(e); atual = e; },
    aoMudarSalvos: () => { reg.mudouSalvos++; },
  });
  el.nome.value = atual.nome;
  return { el, reg, painel, storage, esquema: () => atual };
}

test('começa sem mensagem e com "Nenhum esquema salvo" (carregar desabilitado)', () => {
  const { el } = montar();
  assert.equal(el.mensagem.hidden, true);
  assert.equal(el.salvos.disabled, true);
  assert.equal(el.carregar.disabled, true);
  assert.equal(el.salvos.children[0].textContent, 'Nenhum esquema salvo');
});

test('salvar grava com o nome do campo, avisa na tela e atualiza a lista', () => {
  const { el, reg, storage } = montar();
  el.nome.value = '  Meu jogo  ';
  el.salvar.disparar('click');
  assert.deepEqual(listarEsquemas(storage), ['Meu jogo']);
  assert.equal(reg.salvos.length, 1);
  assert.equal(reg.salvos[0].nome, 'Meu jogo');
  assert.equal(el.nome.value, 'Meu jogo');
  assert.equal(reg.mudouSalvos, 1);
  assert.deepEqual(linhas(el.mensagem), ['Esquema "Meu jogo" salvo.']);
  assert.equal(el.mensagem.attrs.role, 'status');
  assert.equal(el.mensagem.hidden, false);
  assert.equal(el.salvos.disabled, false);
  assert.equal(el.carregar.disabled, false);
  assert.equal(el.salvos.value, 'Meu jogo');
  assert.deepEqual(el.salvos.children.map((o) => o.attrs.value), ['Meu jogo']);
});

test('carregar devolve o esquema salvo, mesmo depois de o esquema atual mudar', () => {
  const { el, reg, esquema } = montar();
  el.salvar.disparar('click');
  const salvo = esquema();
  reg.carregados.length = 0;
  el.nome.value = 'Outro';
  el.salvar.disparar('click');
  el.salvos.value = 'Meu 433';
  el.carregar.disparar('click');
  assert.equal(reg.carregados.length, 1);
  assert.equal(reg.carregados[0].origem, 'salvo:Meu 433');
  assert.deepEqual(reg.carregados[0].e, salvo);
  assert.deepEqual(linhas(el.mensagem), ['Esquema "Meu 433" carregado.']);
});

test('salvar com nome em uso substitui, e os dois nomes aparecem em ordem alfabética', () => {
  const { el, storage } = montar();
  el.nome.value = 'Zeta';
  el.salvar.disparar('click');
  el.nome.value = 'Alfa';
  el.salvar.disparar('click');
  el.salvar.disparar('click');
  assert.deepEqual(el.salvos.children.map((o) => o.attrs.value), ['Alfa', 'Zeta']);
  assert.equal(listarEsquemas(storage).length, 2);
});

test('exportar põe o texto do esquema no campo e seleciona; o texto importa de volta igual', () => {
  const { el, reg, esquema } = montar();
  el.exportar.disparar('click');
  assert.equal(el.texto.value, exportarTexto(esquema()));
  assert.equal(el.texto.selecionado, true);
  assert.match(linhas(el.mensagem)[0], /exportado/);
  el.importar.disparar('click');
  assert.equal(reg.carregados.length, 1);
  assert.deepEqual(reg.carregados[0].e, esquema());
  assert.equal(reg.carregados[0].origem, 'importado');
  assert.deepEqual(linhas(el.mensagem), ['Esquema "Meu 433" importado.']);
});

test('importar texto vazio ou que não é JSON mostra o erro na tela e não mexe no esquema', () => {
  const { el, reg } = montar();
  el.texto.value = '';
  el.importar.disparar('click');
  assert.equal(reg.carregados.length, 0);
  assert.equal(el.mensagem.hidden, false);
  assert.equal(el.mensagem.attrs.role, 'alert');
  assert.equal(el.mensagem.attrs['data-tipo'], 'erro');
  assert.match(linhas(el.mensagem).join(' '), /vazio/);
  el.texto.value = '{ nao e json';
  el.importar.disparar('click');
  assert.equal(reg.carregados.length, 0);
  assert.match(linhas(el.mensagem).join(' '), /JSON/);
  assert.equal(linhas(el.mensagem)[0], 'Não foi possível importar:');
});

test('importar esquema inválido lista os erros do jogador na tela', () => {
  const { el, reg } = montar();
  const e = criarEsquema('4-4-2', 'Quebrado');
  e.jogadores[3].atributos.velMax = 99;
  e.time.pressao = 4;
  el.texto.value = JSON.stringify(e);
  el.importar.disparar('click');
  assert.equal(reg.carregados.length, 0);
  const esperados = validarEsquema(e).erros;
  assert.ok(esperados.length >= 2);
  const mostrado = linhas(el.mensagem);
  for (const erro of esperados) assert.ok(mostrado.includes(erro), erro);
  assert.equal(el.mensagem.attrs.role, 'alert');
});

test('muitos erros: mostra os primeiros e conta o resto', () => {
  const { el } = montar();
  const e = criarEsquema('4-4-2');
  e.jogadores = e.jogadores.slice(0, 2);
  e.versao = 9;
  for (const c of Object.keys(e.time)) e.time[c] = 7;
  el.texto.value = JSON.stringify(e);
  el.importar.disparar('click');
  const mostrado = linhas(el.mensagem);
  assert.ok(validarEsquema(e).erros.length + 1 > MAX_ERROS_NA_TELA);
  assert.equal(mostrado.length, MAX_ERROS_NA_TELA + 1);
  assert.match(mostrado.at(-1), /^\.\.\. e mais \d+ problema/);
});

test('uma ação bem-sucedida depois de um erro troca a mensagem e o papel', () => {
  const { el } = montar();
  el.texto.value = 'x';
  el.importar.disparar('click');
  assert.equal(el.mensagem.attrs.role, 'alert');
  el.exportar.disparar('click');
  assert.equal(el.mensagem.attrs.role, 'status');
  assert.equal(el.mensagem.attrs['data-tipo'], 'ok');
});

test('storage quebrado: salvar mostra o erro na tela, sem lançar nem avisar o editor', () => {
  const { el, reg } = montar(storageQuebrado);
  assert.doesNotThrow(() => el.salvar.disparar('click'));
  assert.equal(reg.salvos.length, 0);
  assert.equal(reg.mudouSalvos, 0);
  assert.equal(el.mensagem.attrs.role, 'alert');
  assert.match(linhas(el.mensagem).join(' '), /gravar/);
  assert.equal(el.carregar.disabled, true);
});

test('carregar sem salvo escolhido ou com salvo que sumiu mostra o erro', () => {
  const { el, reg, storage } = montar();
  el.carregar.disparar('click');
  assert.match(linhas(el.mensagem).join(' '), /Escolha/);
  el.salvar.disparar('click');
  // O salvo some do storage depois de listado.
  storage.setItem('futebol-tatico:esquemas', '{}');
  el.carregar.disparar('click');
  assert.equal(reg.carregados.length, 0);
  assert.match(linhas(el.mensagem).join(' '), /sumiu ou está inválido/);
  assert.equal(el.carregar.disabled, true);
});

test('salvar sem nome usa o do esquema; esquema salvo é válido e igual ao carregado', () => {
  const { el, storage } = montar();
  el.nome.value = '   ';
  el.salvar.disparar('click');
  assert.deepEqual(listarEsquemas(storage), ['Meu 433']);
  assert.deepEqual(validarEsquema(carregarEsquema(storage, 'Meu 433')), { ok: true, erros: [] });
});

test('definirNome e atualizarSalvos refletem mudanças de fora', () => {
  const { el, painel, storage } = montar();
  painel.definirNome('Novo nome');
  assert.equal(el.nome.value, 'Novo nome');
  storage.setItem('futebol-tatico:esquemas', JSON.stringify({ A: criarEsquema('4-4-2', 'A') }));
  painel.atualizarSalvos();
  assert.deepEqual(el.salvos.children.map((o) => o.attrs.value), ['A']);
  assert.equal(el.carregar.disabled, false);
});
