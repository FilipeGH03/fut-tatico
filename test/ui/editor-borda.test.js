import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarEditor,
  trocarFormacao,
  trocarFase,
  apertar,
  mover,
  soltar,
  acharJogador,
  jogadoresNaFase,
} from '../../src/ui/editor.js';
import { criarVista, paraPixels } from '../../src/ui/escala.js';
import { criarEsquema, validarEsquema, FORMACOES } from '../../src/nucleo/esquema.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';

const copia = (o) => JSON.parse(JSON.stringify(o));

test('formação ou fase inválida lança erro e não altera o editor', () => {
  const e = criarEditor();
  const antes = copia(e);
  assert.throws(() => trocarFormacao(e, '9-9-9'));
  assert.throws(() => trocarFase(e, 'meio'), /Fase inválida/);
  assert.throws(() => trocarFase(e, undefined), /Fase inválida/);
  assert.deepEqual(copia(e), antes);
});

test('vista pequena (celular) e hiDPI: arrastar um jogador de cada fase mantém o esquema válido', () => {
  for (const v of [criarVista({ largura: 360, altura: 240 }), criarVista({ largura: 900, altura: 700, dpr: 3 })]) {
    for (const fase of ['ataque', 'defesa', 'transicao']) {
      let e = trocarFase(criarEditor('5-4-1'), fase);
      const j = jogadoresNaFase(e.esquema, fase)[5];
      e = apertar(e, v, paraPixels(v, j));
      assert.equal(e.selecionado, j.id, `${fase}: pegou o jogador`);
      e = mover(e, v, { x: -500, y: 5000 });
      e = soltar(e);
      assert.deepEqual(validarEsquema(e.esquema), { ok: true, erros: [] });
      const p = e.esquema.jogadores.find((x) => x.id === j.id).posicoes[fase];
      assert.deepEqual(p, { x: 0, y: 0 });
    }
  }
});

test('esquema editado de cada formação é aceito pela simulação', () => {
  const v = criarVista({ largura: 1110, altura: 740 });
  for (const f of FORMACOES) {
    let e = criarEditor(f);
    for (const fase of ['ataque', 'defesa', 'transicao']) {
      e = trocarFase(e, fase);
      const j = jogadoresNaFase(e.esquema, fase)[3];
      e = apertar(e, v, paraPixels(v, j));
      e = soltar(mover(e, v, { x: 600, y: 300 }));
    }
    const sim = criarSimulacao({ casa: e.esquema, visitante: criarEsquema('4-4-2'), seed: 1, duracao: 5 });
    sim.avancar(2);
    assert.equal(sim.estado().jogadores.length, 22);
  }
});

test('ponteiro com coordenada inválida não corrompe o esquema nem pega ninguém', () => {
  const v = criarVista({ largura: 1110, altura: 740 });
  const e = criarEditor();
  assert.equal(acharJogador(e.esquema, 'ataque', v, { x: NaN, y: NaN }), null);
  const j = jogadoresNaFase(e.esquema, 'ataque')[0];
  const preso = apertar(e, v, paraPixels(v, j));
  const movido = mover(preso, v, { x: NaN, y: 10 });
  assert.deepEqual(validarEsquema(movido.esquema), { ok: true, erros: [] });
});
