import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { geometriaCampo } from '../../src/ui/geometria-campo.js';
import { CAMPO } from '../../src/nucleo/campo.js';

const raiz = new URL('../../', import.meta.url);
const ler = (p) => readFileSync(new URL(p, raiz), 'utf8');
const html = ler('index.html');
const css = ler('estilo.css');
const principal = ler('src/ui/principal.js');

test('todo id pedido por porId() em principal.js existe em index.html', () => {
  const usados = [...principal.matchAll(/porId(?:<[^>]*>)?\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.ok(usados.length > 0);
  for (const id of usados) assert.ok(html.includes(`id="${id}"`), `#${id} ausente do HTML`);
});

test('sem biblioteca de UI nem CDN: nenhum recurso externo', () => {
  for (const [nome, txt] of [['index.html', html], ['estilo.css', css]]) {
    assert.ok(!/(src|href)\s*=\s*["']https?:/i.test(txt), `${nome} referencia recurso externo`);
    assert.ok(!/@import\s+url\(\s*["']?https?:/i.test(txt), `${nome} importa CSS externo`);
  }
});

test('gaveta abaixo de 700 px e tema escuro por preferência e por atributo', () => {
  assert.match(css, /@media\s*\(max-width:\s*699\.98px\)/);
  assert.match(css, /prefers-color-scheme:\s*dark/);
  assert.match(css, /data-tema/);
});

test('meias-luas terminam exatamente na linha da área grande', () => {
  const g = geometriaCampo();
  const [esq, dir] = g.arcos;
  for (const p of [esq[0], esq[esq.length - 1]]) assert.ok(Math.abs(p.x - CAMPO.areaGrandeProfundidade) < 1e-9);
  for (const p of [dir[0], dir[dir.length - 1]]) {
    assert.ok(Math.abs(p.x - (CAMPO.comprimento - CAMPO.areaGrandeProfundidade)) < 1e-9);
  }
  assert.equal(g.faixas.length, 15);
});

/** Corpo da regra CSS cujo seletor é exatamente `seletor` (primeira ocorrência). */
function regra(seletor) {
  const esc = seletor.replaceAll('.', '\\.');
  const m = css.match(new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`, 'm'));
  assert.ok(m, `regra ${seletor} ausente`);
  return m[1];
}

test('celular: barra, grupos, overlays e estatísticas quebram linha em vez de cortar', () => {
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  for (const sel of ['.barra', '.barra-grupo', '.rodape', '.rodape-grupo,\n.estatisticas']) {
    const corpo = sel.includes('\n') ? css.match(/\.rodape-grupo,\s*\.estatisticas\s*\{([^}]*)\}/)[1] : regra(sel);
    assert.match(corpo, /flex-wrap:\s*wrap/, `${sel} sem flex-wrap: wrap`);
  }
});

test('celular: campo ocupa a largura inteira, sem largura fixa que force rolagem horizontal', () => {
  assert.match(regra('.campo-area canvas'), /width:\s*100%/);
  assert.match(regra('.corpo'), /minmax\(0,\s*1fr\)/);
  assert.match(regra('.campo-area'), /min-width:\s*0/);
  const celular = css.slice(css.indexOf('@media (max-width: 699.98px)'));
  assert.match(celular, /aspect-ratio:\s*111\s*\/\s*74/);
  assert.ok(!/(?<![-\w])width:\s*\d+(\.\d+)?px/.test(css), 'largura fixa em px no CSS');
});
