import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { desenharZona } from '../../src/ui/desenho-jogadores.js';
import { criarVista, paraPixels, metrosParaPx } from '../../src/ui/escala.js';

const raiz = new URL('../../', import.meta.url);
const ler = (p) => readFileSync(new URL(p, raiz), 'utf8');
const css = ler('estilo.css');
const html = ler('index.html');

test('desenharZona: círculo no centro do jogador com o raio em metros convertido para pixels', () => {
  const vista = criarVista({ largura: 1110, altura: 740, dpr: 2 });
  const chamadas = [];
  const ctx = new Proxy(
    {},
    {
      get: (_, nome) => (...args) => chamadas.push([String(nome), ...args]),
      set: (_, nome, valor) => {
        chamadas.push(['set', String(nome), valor]);
        return true;
      },
    },
  );
  desenharZona(ctx, vista, { x: 30, y: 20, raio: 12 }, { preenchimento: 'rgba(1,2,3,0.2)', borda: '#abc' });
  const arco = chamadas.find((c) => c[0] === 'arc');
  const centro = paraPixels(vista, { x: 30, y: 20 });
  assert.ok(Math.abs(arco[1] - centro.x) < 1e-9 && Math.abs(arco[2] - centro.y) < 1e-9);
  assert.ok(Math.abs(arco[3] - metrosParaPx(vista, 12)) < 1e-9);
  assert.ok(chamadas.some((c) => c[0] === 'fill'));
  assert.ok(chamadas.some((c) => c[0] === 'stroke'));
  // O tracejado não vaza para o desenho seguinte.
  const tracos = chamadas.filter((c) => c[0] === 'setLineDash');
  assert.deepEqual(tracos[tracos.length - 1][1], []);
});

test('as cores da zona existem no tema claro, no escuro por preferência e no escuro por atributo', () => {
  for (const nome of ['--zona-preenchimento', '--zona-borda']) {
    const n = css.split(`${nome}:`).length - 1;
    assert.equal(n, 3, `${nome} deve estar nos 3 blocos de tema (achou ${n})`);
  }
});

test('o painel tem o contêiner do formulário e o aviso de vazio no HTML', () => {
  assert.match(html, /id="painel-form"/);
  assert.match(html, /id="painel-vazio"/);
});
