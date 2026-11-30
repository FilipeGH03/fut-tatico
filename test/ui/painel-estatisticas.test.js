import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTO_SEM_PARTIDA, criarPainelEstatisticas } from '../../src/ui/painel-estatisticas.js';
import { COLUNAS_ESTATISTICAS, OVERLAYS } from '../../src/ui/overlays.js';

/** DOM mínimo: o bastante para o painel montar a tabela. */
class Elemento {
  constructor(tag, doc) {
    this.tagName = tag;
    this.ownerDocument = doc;
    this.attrs = {};
    this.children = [];
    this.textContent = '';
    this.montagens = 0;
  }
  setAttribute(k, v) {
    this.attrs[k] = v;
  }
  append(...filhos) {
    for (const f of filhos) this.children.push(f);
  }
  replaceChildren(...filhos) {
    this.montagens += 1;
    this.children = [];
    this.append(...filhos);
  }
  *todos() {
    yield this;
    for (const c of this.children) yield* c.todos();
  }
}
const doc = { createElement: (tag) => new Elemento(tag, doc) };
const textos = (raiz, tag) => [...raiz.todos()].filter((e) => e.tagName === tag).map((e) => e.textContent);

const ZERO = { posse: 0, passesCertos: 0, passesErrados: 0, finalizacoes: 0, gols: 0, recuperacoes: 0, distancia: {} };
const est = (casa = {}, visitante = {}) => ({ casa: { ...ZERO, ...casa }, visitante: { ...ZERO, ...visitante } });

test('sem partida: mostra o aviso', () => {
  const raiz = doc.createElement('div');
  criarPainelEstatisticas(raiz).atualizar(null);
  assert.deepEqual(textos(raiz, 'span'), [TEXTO_SEM_PARTIDA]);
  assert.equal(raiz.children[0].attrs.class, 'vazio');
});

test('com partida: cabeçalho com as colunas e uma linha por time', () => {
  const raiz = doc.createElement('div');
  const painel = criarPainelEstatisticas(raiz);
  painel.atualizar(est({ posse: 0.6, passesCertos: 9, passesErrados: 1, gols: 1, finalizacoes: 3, recuperacoes: 2, distancia: { 'casa-1': 2000 } }, { posse: 0.4 }));
  assert.equal(raiz.children.length, 1);
  assert.equal(raiz.children[0].tagName, 'table');
  const ths = textos(raiz, 'th');
  assert.deepEqual(ths.slice(0, COLUNAS_ESTATISTICAS.length), [...COLUNAS_ESTATISTICAS]);
  assert.deepEqual(ths.slice(COLUNAS_ESTATISTICAS.length), ['Casa', 'Visitante']);
  assert.deepEqual(textos(raiz, 'td').slice(0, 6), ['60%', '9/10', '3', '1', '2', '2,0 km']);
  assert.deepEqual(textos(raiz, 'td').slice(6, 8), ['40%', '0/0']);
  // Cabeçalhos de coluna e de linha com escopo para leitor de tela.
  const escopos = [...raiz.todos()].filter((e) => e.tagName === 'th').map((e) => e.attrs.scope);
  assert.equal(escopos.filter((e) => e === 'col').length, COLUNAS_ESTATISTICAS.length);
  assert.equal(escopos.filter((e) => e === 'row').length, 2);
});

test('mesmos números: não reescreve o DOM; número novo reescreve; voltar a sem partida troca pelo aviso', () => {
  const raiz = doc.createElement('div');
  const painel = criarPainelEstatisticas(raiz);
  painel.atualizar(est({ gols: 1 }));
  painel.atualizar(est({ gols: 1 }));
  assert.equal(raiz.montagens, 1);
  painel.atualizar(est({ gols: 2 }));
  assert.equal(raiz.montagens, 2);
  assert.ok(textos(raiz, 'td').includes('2'));
  painel.atualizar(null);
  assert.equal(raiz.montagens, 3);
  assert.deepEqual(textos(raiz, 'span'), [TEXTO_SEM_PARTIDA]);
  painel.atualizar(null);
  assert.equal(raiz.montagens, 3);
});

test('página: botões, legenda e estatísticas existem no HTML, com tokens de cor nos três temas', () => {
  const raiz = new URL('../../', import.meta.url);
  const html = readFileSync(new URL('index.html', raiz), 'utf8');
  const css = readFileSync(new URL('estilo.css', raiz), 'utf8');
  for (const o of OVERLAYS) {
    assert.ok(html.includes(`id="${o.botao}"`), `#${o.botao} ausente`);
    assert.ok(new RegExp(`id="${o.botao}"[^>]*disabled[^>]*aria-pressed="false"`).test(html), `#${o.botao} deve começar desligado e desabilitado`);
  }
  for (const id of ['overlay-legenda', 'estatisticas-corpo']) assert.ok(html.includes(`id="${id}"`), `#${id} ausente`);
  // Claro, escuro por preferência do sistema e escuro por atributo: cada token três vezes.
  for (const token of ['--linha-livre', '--linha-bloqueada', '--buraco-cor']) {
    const n = css.split(`${token}:`).length - 1;
    assert.equal(n, 3, `${token} definido ${n} vez(es), esperado 3`);
  }
  assert.match(css, /\.estatisticas-corpo\s*\{[^}]*overflow-x:\s*auto/);
});
