import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raiz = new URL('../../', import.meta.url);
const ler = (p) => readFileSync(new URL(p, raiz), 'utf8');
const html = ler('index.html');
const css = ler('estilo.css');
const principal = ler('src/ui/principal.js');

const tag = (id) => html.match(new RegExp(`<[^>]*id="${id}"[^>]*>`))?.[0];

test('a página tem os controles do time, dos esquemas e da persistência, todos habilitados', () => {
  const ids = [
    'esquema-escolha', 'adversario-escolha', 'time-form', 'esquema-nome', 'esquema-salvar',
    'salvos-escolha', 'salvo-carregar', 'esquema-exportar', 'esquema-importar', 'esquema-texto', 'esquema-mensagem',
  ];
  for (const id of ids) {
    const t = tag(id);
    assert.ok(t, `#${id} no HTML`);
    assert.equal(html.split(`id="${id}"`).length, 2, `#${id} repetido`);
    // `hidden` da mensagem é proposital (começa vazia); desabilitado não pode.
    assert.ok(!/\sdisabled(\s|>|=)/.test(t), `#${id} deve estar habilitado`);
  }
  // C9: o seletor de cenário, duração e seed está ligado (travado só com a simulação existindo, por código).
  for (const id of ['cenario-escolha', 'duracao-escolha', 'seed-escolha', 'seed-sortear']) {
    assert.ok(tag(id), `#${id} no HTML`);
    assert.ok(!/\sdisabled(\s|>|=)/.test(/** @type {string} */ (tag(id))), `#${id} deve começar habilitado`);
  }
});

test('o resultado das ações aparece numa região anunciada por leitor de tela', () => {
  assert.match(tag('esquema-mensagem'), /role="status"/);
  assert.match(css, /\.mensagem\[data-tipo="erro"\]/);
  assert.equal(css.split('--erro:').length - 1, 3, '--erro deve estar nos 3 blocos de tema');
});

test('todo controle de formulário novo tem rótulo', () => {
  for (const id of ['esquema-nome', 'salvos-escolha', 'esquema-texto']) {
    assert.match(html, new RegExp(`<label for="${id}">`), `rótulo de #${id}`);
  }
  assert.match(html, /<h2 id="time-titulo">/);
  assert.match(html, /<h2 id="esquemas-titulo">/);
});

test('principal.js liga os seletores, o painel do time e a persistência com storage protegido', () => {
  for (const nome of ['criarPainelTime', 'criarPainelEsquemas', 'esquemaDaOpcao', 'opcoesEsquemas', 'trocarEsquema', 'obterStorage']) {
    assert.ok(principal.includes(nome), `principal.js usa ${nome}`);
  }
  // Pegar window.localStorage pode lançar: só dentro de try.
  const i = principal.indexOf('window.localStorage');
  assert.ok(i > 0);
  assert.match(principal.slice(i - 30, i), /return\s+$/);
  assert.match(principal.slice(principal.lastIndexOf('try', i), i), /^try\s*\{/);
  assert.ok(!/Math\.random|Date\.now/.test(principal));
});

test('regra de jogo não entra em src/ui: os módulos novos só usam o núcleo', () => {
  for (const arq of ['time-esquemas.js', 'painel-time.js', 'painel-esquemas.js']) {
    const src = ler(`src/ui/${arq}`);
    assert.ok(src.startsWith('// @ts-check'), `${arq} começa com @ts-check`);
    assert.ok(!/from\s+['"]\.\.\/(sim|analise)\//.test(src), `${arq} não importa sim nem análise`);
    assert.ok(!/localStorage|Math\.random|Date\.now/.test(src), `${arq} não toca em localStorage`);
  }
});

test('no celular o painel (gaveta) continua com rolagem própria e rótulo do time', () => {
  assert.match(html, /Time e jogador/);
  const celular = css.slice(css.indexOf('@media (max-width: 699.98px)'));
  assert.match(celular, /\.painel-conteudo\s*\{[^}]*max-height:\s*50dvh[^}]*overflow-y:\s*auto/);
});
