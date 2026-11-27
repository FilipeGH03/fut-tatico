import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desenharCampo, espessuraLinha } from '../../src/ui/desenho-campo.js';
import { criarVista } from '../../src/ui/escala.js';
import { FAIXAS } from '../../src/ui/geometria-campo.js';

const CORES = { fundo: '#000', grama1: '#0a0', grama2: '#090', linha: '#fff', rede: 'rgba(255,255,255,.3)' };

/** Contexto falso: registra as chamadas, sem DOM. */
function ctxFalso() {
  const chamadas = [];
  const ctx = new Proxy(
    { chamadas },
    {
      get(alvo, nome) {
        if (nome === 'chamadas') return chamadas;
        return (...args) => chamadas.push({ nome, args, fillStyle: alvo.fillStyle });
      },
      set(alvo, nome, valor) {
        alvo[nome] = valor;
        chamadas.push({ nome: `set:${String(nome)}`, args: [valor] });
        return true;
      },
    },
  );
  return ctx;
}

test('desenharCampo aplica a escala hiDPI e pinta o fundo e uma faixa por fatia', () => {
  const ctx = ctxFalso();
  const vista = criarVista({ largura: 800, altura: 500, dpr: 2 });
  desenharCampo(ctx, vista, CORES);
  const c = ctx.chamadas;
  const t = c.find((x) => x.nome === 'setTransform');
  assert.deepEqual(t.args, [2, 0, 0, 2, 0, 0]);
  const fundo = c.find((x) => x.nome === 'fillRect');
  assert.deepEqual(fundo.args, [0, 0, 800, 500]);
  const faixas = c.filter((x) => x.nome === 'fillRect' && (x.fillStyle === CORES.grama1 || x.fillStyle === CORES.grama2));
  assert.equal(faixas.length, FAIXAS);
  assert.equal(faixas.filter((x) => x.fillStyle === CORES.grama1).length, Math.ceil(FAIXAS / 2));
  assert.equal(faixas.filter((x) => x.fillStyle === CORES.grama2).length, Math.floor(FAIXAS / 2));
});

test('desenharCampo traça contorno, áreas, gols (7 retângulos), círculo, arcos e marcas, sem lançar erro', () => {
  const ctx = ctxFalso();
  desenharCampo(ctx, criarVista({ largura: 390, altura: 260 }), CORES);
  const c = ctx.chamadas;
  assert.equal(c.filter((x) => x.nome === 'strokeRect').length, 7);
  assert.ok(c.filter((x) => x.nome === 'arc').length >= 4); // círculo central + 3 marcas
  assert.ok(c.filter((x) => x.nome === 'stroke').length >= 8); // meio, círculo, 6 arcos
});

test('espessura da linha tem mínimo legível em telas pequenas e cresce com a escala', () => {
  const pequena = espessuraLinha(criarVista({ largura: 300, altura: 200 }));
  const grande = espessuraLinha(criarVista({ largura: 3000, altura: 2000 }));
  assert.equal(pequena, 1.5);
  assert.ok(grande > pequena);
});
