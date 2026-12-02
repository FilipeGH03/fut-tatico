import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PESOS,
  proximoPeso,
  acharPasse,
  listarSetas,
  criarPasse,
  alternarPeso,
  removerPasse,
  larguraSeta,
  segmentoDaSeta,
  distanciaAoSegmento,
  setasNaTela,
  acharSeta,
  criarSetas,
  definirModo,
  sincronizar,
  apertarSeta,
  moverSeta,
  soltarSeta,
  cancelarSeta,
  removerSelecionada,
  removerNoPonto,
  setaEmArrasto,
} from '../../src/ui/passes.js';
import { desenharSetas, desenharSetaEmArrasto } from '../../src/ui/desenho-setas.js';
import { criarEditor, apertar, jogadoresNaFase } from '../../src/ui/editor.js';
import { criarVista, paraPixels } from '../../src/ui/escala.js';
import { criarEsquema, validarEsquema, FORMACOES } from '../../src/nucleo/esquema.js';

const vista = criarVista({ largura: 1110, altura: 740 });
const px = (editor, id) => paraPixels(vista, jogadoresNaFase(editor.esquema, editor.fase).find((j) => j.id === id));
const copia = (o) => JSON.parse(JSON.stringify(o));
const meioDe = (s) => ({ x: (s.seg.x1 + s.seg.x2) / 2, y: (s.seg.y1 + s.seg.y2) / 2 });
const valido = (e) => assert.deepEqual(validarEsquema(e), { ok: true, erros: [] });

/** Esquema limpo: ninguém passa para ninguém. */
function semPasses(formacao = '4-3-3') {
  const e = criarEsquema(formacao);
  return { ...e, jogadores: e.jogadores.map((j) => ({ ...j, passes: [] })) };
}
const editorCom = (...pares) => {
  let esquema = semPasses();
  for (const [de, para] of pares) esquema = criarPasse(esquema, de, para);
  return { ...criarEditor(), esquema };
};

test('o peso alterna 1 -> 2 -> 3 -> 1 e recusa outro valor', () => {
  assert.deepEqual(PESOS, [1, 2, 3]);
  assert.equal(proximoPeso(1), 2);
  assert.equal(proximoPeso(2), 3);
  assert.equal(proximoPeso(3), 1);
  for (const ruim of [0, 4, 1.5, NaN, '1', null, undefined]) assert.throws(() => proximoPeso(ruim), /Peso inválido/);
});

test('criar passe: acrescenta de -> para com peso 1, esquema continua válido, original intacto', () => {
  const e = semPasses();
  const antes = copia(e);
  const n = criarPasse(e, 4, 9);
  assert.deepEqual(acharPasse(n, 4, 9), { para: 9, peso: 1 });
  assert.equal(acharPasse(n, 9, 4), null, 'a seta tem sentido');
  valido(n);
  assert.deepEqual(e, antes, 'o esquema recebido não muda');
  assert.equal(n.jogadores.find((j) => j.id === 5), e.jogadores.find((j) => j.id === 5), 'o resto é compartilhado');
});

test('criar passe repetido devolve o mesmo esquema; para si mesmo e jogador inexistente lançam erro', () => {
  const n = criarPasse(semPasses(), 4, 9);
  assert.equal(criarPasse(n, 4, 9), n);
  assert.throws(() => criarPasse(n, 4, 4), /si mesmo/);
  assert.throws(() => criarPasse(n, 4, 12), /não existe/);
  assert.throws(() => criarPasse(n, 0, 4), /não existe/);
});

test('as duas direções são setas diferentes', () => {
  const e = criarPasse(criarPasse(semPasses(), 4, 9), 9, 4);
  assert.deepEqual(listarSetas(e), [
    { de: 4, para: 9, peso: 1 },
    { de: 9, para: 4, peso: 1 },
  ]);
  valido(e);
});

test('alternar peso percorre 1, 2, 3 e volta ao 1 sem mexer nas outras setas', () => {
  let e = criarPasse(criarPasse(semPasses(), 4, 9), 4, 7);
  const pesos = [];
  for (let i = 0; i < 4; i++) {
    e = alternarPeso(e, 4, 9);
    pesos.push(acharPasse(e, 4, 9).peso);
    assert.equal(acharPasse(e, 4, 7).peso, 1);
    valido(e);
  }
  assert.deepEqual(pesos, [2, 3, 1, 2]);
  assert.deepEqual(e.jogadores.find((j) => j.id === 4).passes.map((p) => p.para), [9, 7], 'a ordem se mantém');
  assert.throws(() => alternarPeso(e, 4, 11), /Não há passe/);
});

test('remover passe tira só a seta pedida; remover o que não existe não muda nada', () => {
  const e = criarPasse(criarPasse(semPasses(), 4, 9), 4, 7);
  const r = removerPasse(e, 4, 9);
  assert.equal(acharPasse(r, 4, 9), null);
  assert.deepEqual(acharPasse(r, 4, 7), { para: 7, peso: 1 });
  assert.equal(removerPasse(r, 4, 9), r);
  assert.throws(() => removerPasse(e, 12, 1), /não existe/);
  assert.equal(listarSetas(e).length, 2, 'o esquema recebido não muda');
  valido(r);
});

test('o esquema inicial de toda formação já traz passes que viram setas', () => {
  for (const f of FORMACOES) assert.equal(listarSetas(criarEsquema(f)).length, 22, f);
});

test('a espessura cresce com o peso', () => {
  const [a, b, c] = PESOS.map(larguraSeta);
  assert.ok(a > 0 && a < b && b < c, `${a} ${b} ${c}`);
});

test('segmentoDaSeta: recua da borda dos jogadores e mantém a direção', () => {
  assert.deepEqual(segmentoDaSeta({ x: 0, y: 0 }, { x: 100, y: 0 }, 10, false), { x1: 10, y1: 0, x2: 90, y2: 0 });
  assert.equal(segmentoDaSeta({ x: 5, y: 5 }, { x: 5, y: 5 }, 10, false), null);
});

test('segmentoDaSeta: o recuo nunca passa de um quarto da distância (jogadores colados)', () => {
  assert.deepEqual(segmentoDaSeta({ x: 0, y: 0 }, { x: 8, y: 0 }, 10, false), { x1: 2, y1: 0, x2: 6, y2: 0 });
});

test('setas opostas ficam em lados diferentes, sem se sobrepor', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 0 };
  const ida = segmentoDaSeta(a, b, 10, true);
  const volta = segmentoDaSeta(b, a, 10, true);
  assert.ok(Math.abs(ida.y1 - volta.y1) >= 9, `${ida.y1} ${volta.y1}`);
  assert.equal(Math.sign(ida.y1), -Math.sign(volta.y1));
});

test('distanciaAoSegmento: perto do meio, da ponta e além da ponta', () => {
  const s = { x1: 0, y1: 0, x2: 10, y2: 0 };
  assert.equal(distanciaAoSegmento({ x: 5, y: 3 }, s), 3);
  assert.equal(distanciaAoSegmento({ x: 14, y: 3 }, s), 5);
  assert.equal(distanciaAoSegmento({ x: -3, y: 4 }, s), 5);
  assert.equal(distanciaAoSegmento({ x: 1, y: 1 }, { x1: 2, y1: 2, x2: 2, y2: 2 }), Math.SQRT2);
});

test('acharSeta: acha pelo meio da seta, ignora o longe e o vazio', () => {
  const ed = editorCom([4, 9]);
  const [s] = setasNaTela(ed.esquema, 'ataque', vista);
  const meio = meioDe(s);
  assert.deepEqual(acharSeta(ed.esquema, 'ataque', vista, meio), { de: 4, para: 9 });
  assert.deepEqual(acharSeta(ed.esquema, 'ataque', vista, { x: meio.x + 3, y: meio.y + 3 }), { de: 4, para: 9 });
  assert.equal(acharSeta(ed.esquema, 'ataque', vista, { x: meio.x + 200, y: meio.y + 200 }), null);
  assert.equal(acharSeta(semPasses(), 'ataque', vista, meio), null);
});

test('acharSeta usa a posição da fase: a seta acompanha os jogadores', () => {
  const { esquema } = editorCom([2, 9]);
  for (const fase of ['ataque', 'defesa', 'transicao']) {
    const [s] = setasNaTela(esquema, fase, vista);
    const a = paraPixels(vista, jogadoresNaFase(esquema, fase).find((j) => j.id === 2));
    const b = paraPixels(vista, jogadoresNaFase(esquema, fase).find((j) => j.id === 9));
    const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    assert.ok(distanciaAoSegmento(meio, s.seg) < 1e-6, fase);
    assert.deepEqual(acharSeta(esquema, fase, vista, meio), { de: 2, para: 9 }, fase);
  }
});

test('acharSeta: setas opostas são escolhidas pelo lado do clique', () => {
  const { esquema } = editorCom([4, 9], [9, 4]);
  const [ida, volta] = setasNaTela(esquema, 'ataque', vista);
  assert.deepEqual(acharSeta(esquema, 'ataque', vista, meioDe(ida)), { de: ida.de, para: ida.para });
  assert.deepEqual(acharSeta(esquema, 'ataque', vista, meioDe(volta)), { de: volta.de, para: volta.para });
});

test('gesto: arrastar de um jogador a outro cria a seta (peso 1) e a seleciona', () => {
  const ed = editorCom();
  let r = apertarSeta(definirModo(criarSetas(), true), ed, vista, px(ed, 4));
  assert.equal(r.setas.origem, 4);
  assert.equal(r.editor.selecionado, 4);
  assert.equal(r.editor.arrasto, null, 'não arrasta o jogador no modo setas');
  const meio = moverSeta(r.setas, { x: 300, y: 300 });
  assert.deepEqual(meio.cursor, { x: 300, y: 300 });
  r = soltarSeta(meio, r.editor, vista, px(ed, 9));
  assert.deepEqual(acharPasse(r.editor.esquema, 4, 9), { para: 9, peso: 1 });
  assert.deepEqual(r.setas.selecionada, { de: 4, para: 9 });
  assert.equal(r.setas.origem, null);
  assert.equal(r.setas.cursor, null);
  valido(r.editor.esquema);
});

test('gesto: o jogador não sai do lugar ao criar a seta', () => {
  const ed = editorCom();
  const antes = copia(ed.esquema.jogadores.map((j) => j.posicoes));
  let r = apertarSeta(definirModo(criarSetas(), true), ed, vista, px(ed, 4));
  r = soltarSeta(moverSeta(r.setas, px(ed, 9)), r.editor, vista, px(ed, 9));
  assert.deepEqual(copia(r.editor.esquema.jogadores.map((j) => j.posicoes)), antes);
});

test('gesto: soltar no vazio ou no próprio jogador cancela sem mudar o esquema', () => {
  const ed = editorCom();
  const ligado = definirModo(criarSetas(), true);
  for (const alvo of [{ x: 5, y: 5 }, px(ed, 4)]) {
    const r1 = apertarSeta(ligado, ed, vista, px(ed, 4));
    const r2 = soltarSeta(r1.setas, r1.editor, vista, alvo);
    assert.equal(r2.editor.esquema, ed.esquema);
    assert.equal(r2.setas.origem, null);
    assert.equal(r2.setas.selecionada, null);
  }
});

test('gesto: arrastar para quem já tem seta não duplica nem muda o peso, só seleciona', () => {
  const base = editorCom([4, 9]);
  const ed = { ...base, esquema: alternarPeso(base.esquema, 4, 9) };
  const r1 = apertarSeta(definirModo(criarSetas(), true), ed, vista, px(ed, 4));
  const r2 = soltarSeta(r1.setas, r1.editor, vista, px(ed, 9));
  assert.equal(r2.editor.esquema, ed.esquema);
  assert.equal(acharPasse(r2.editor.esquema, 4, 9).peso, 2);
  assert.deepEqual(r2.setas.selecionada, { de: 4, para: 9 });
});

test('gesto: clicar na seta alterna o peso 1 -> 2 -> 3 e volta ao 1', () => {
  let ed = editorCom([4, 9]);
  const meio = meioDe(setasNaTela(ed.esquema, 'ataque', vista)[0]);
  let setas = definirModo(criarSetas(), true);
  const pesos = [];
  for (let i = 0; i < 4; i++) {
    const r = apertarSeta(setas, ed, vista, meio);
    ed = r.editor;
    setas = r.setas;
    pesos.push(acharPasse(ed.esquema, 4, 9).peso);
    assert.deepEqual(setas.selecionada, { de: 4, para: 9 });
    assert.equal(setas.origem, null);
    valido(ed.esquema);
  }
  assert.deepEqual(pesos, [2, 3, 1, 2]);
});

test('gesto: apertar no vazio limpa a seleção da seta e do jogador', () => {
  const ed = editorCom([4, 9]);
  const meio = meioDe(setasNaTela(ed.esquema, 'ataque', vista)[0]);
  let r = apertarSeta(definirModo(criarSetas(), true), ed, vista, meio);
  r = apertarSeta(r.setas, r.editor, vista, { x: 3, y: 3 });
  assert.equal(r.setas.selecionada, null);
  assert.equal(r.editor.selecionado, null);
});

test('gesto: o jogador tem prioridade sobre a seta que passa por baixo dele', () => {
  const ed = editorCom([4, 9]);
  const r = apertarSeta(definirModo(criarSetas(), true), ed, vista, px(ed, 4));
  assert.equal(r.setas.origem, 4);
  assert.equal(r.editor.esquema, ed.esquema, 'não alternou o peso');
});

test('remover: seleção + remover, e botão direito sobre a seta', () => {
  const ed = editorCom([4, 9], [4, 7]);
  const ligado = definirModo(criarSetas(), true);

  assert.equal(removerSelecionada(ligado, ed).editor, ed, 'sem seleção não faz nada');

  const a = removerSelecionada({ ...ligado, selecionada: { de: 4, para: 9 } }, ed);
  assert.equal(acharPasse(a.editor.esquema, 4, 9), null);
  assert.deepEqual(acharPasse(a.editor.esquema, 4, 7), { para: 7, peso: 1 });
  assert.equal(a.setas.selecionada, null);
  valido(a.editor.esquema);

  const seta = setasNaTela(ed.esquema, 'ataque', vista).find((s) => s.para === 7);
  const meio = meioDe(seta);
  const b = removerNoPonto(ligado, ed, vista, meio);
  assert.equal(acharPasse(b.editor.esquema, 4, 7), null);
  assert.deepEqual(acharPasse(b.editor.esquema, 4, 9), { para: 9, peso: 1 });
  assert.equal(removerNoPonto(ligado, ed, vista, { x: 2, y: 2 }).editor, ed);
  assert.equal(removerNoPonto(criarSetas(), ed, vista, meio).editor, ed, 'modo desligado não remove');
});

test('modo desligado: apertarSeta não faz nada; desligar limpa o arrasto e a seleção', () => {
  const ed = editorCom();
  const off = criarSetas();
  const r = apertarSeta(off, ed, vista, px(ed, 4));
  assert.equal(r.setas, off);
  assert.equal(r.editor, ed);
  const on = { ...definirModo(off, true), origem: 4, selecionada: { de: 4, para: 9 } };
  assert.deepEqual(definirModo(on, false), criarSetas());
  assert.equal(definirModo(on, true), on);
});

test('sincronizar: solta a seleção que deixou de existir (troca de formação) e a origem inválida', () => {
  const e = criarPasse(semPasses(), 4, 9);
  const setas = { ...definirModo(criarSetas(), true), selecionada: { de: 4, para: 9 } };
  assert.equal(sincronizar(setas, e), setas);
  assert.equal(sincronizar(setas, semPasses()).selecionada, null);
  assert.equal(sincronizar(setas, semPasses()).ativo, true);
  const arrasto = { ...definirModo(criarSetas(), true), origem: 99, cursor: { x: 1, y: 1 } };
  assert.equal(sincronizar(arrasto, e).origem, null);
});

test('cancelarSeta encerra o arrasto sem tocar no esquema', () => {
  const ligado = definirModo(criarSetas(), true);
  assert.equal(cancelarSeta(ligado), ligado);
  const em = { ...ligado, origem: 4, cursor: { x: 1, y: 2 } };
  assert.deepEqual(cancelarSeta(em), { ...ligado, origem: null, cursor: null });
});

test('setaEmArrasto: encaixa no jogador sob o cursor e segue o cursor no vazio', () => {
  const ed = editorCom();
  const ligado = definirModo(criarSetas(), true);
  assert.equal(setaEmArrasto(ligado, ed, vista), null);
  const livre = setaEmArrasto({ ...ligado, origem: 4, cursor: { x: 11, y: 22 } }, ed, vista);
  assert.deepEqual(livre.ate, { x: 11, y: 22 });
  assert.deepEqual(livre.de, px(ed, 4));
  assert.equal(livre.destino, null);
  const sobre = { x: px(ed, 9).x + 2, y: px(ed, 9).y };
  const preso = setaEmArrasto({ ...ligado, origem: 4, cursor: sobre }, ed, vista);
  assert.deepEqual(preso.ate, px(ed, 9));
  assert.equal(preso.destino, 9);
  const eu = setaEmArrasto({ ...ligado, origem: 4, cursor: px(ed, 4) }, ed, vista);
  assert.equal(eu.destino, null, 'sobre o próprio jogador não encaixa');
});

test('o modo normal continua arrastando o jogador (apertar do editor)', () => {
  const ed = editorCom();
  assert.equal(apertar(ed, vista, px(ed, 4)).arrasto.id, 4);
});

/** Contexto de canvas que só registra as chamadas. */
function ctxFalso() {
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
  return { ctx, chamadas };
}
const CORES = { seta: '#fff', selecao: '#ff0', fantasma: '#ccc' };

test('desenharSetas: uma linha por seta, com a espessura do peso e a selecionada na cor de seleção', () => {
  let e = editorCom([4, 9], [5, 8], [6, 7]).esquema;
  e = alternarPeso(e, 5, 8);
  e = alternarPeso(alternarPeso(e, 6, 7), 6, 7);
  const { ctx, chamadas } = ctxFalso();
  desenharSetas(ctx, vista, e, 'ataque', CORES, { selecionada: { de: 5, para: 8 } });
  const larguras = chamadas.filter((c) => c[0] === 'set' && c[1] === 'lineWidth').map((c) => c[2]);
  assert.deepEqual([...larguras].sort((a, b) => a - b), [larguraSeta(1), larguraSeta(2), larguraSeta(3)]);
  const cores = chamadas.filter((c) => c[0] === 'set' && c[1] === 'strokeStyle').map((c) => c[2]);
  assert.equal(cores.filter((c) => c === CORES.selecao).length, 1);
  assert.equal(cores[cores.length - 1], CORES.selecao, 'a selecionada é a última (por cima)');
  assert.equal(chamadas.filter((c) => c[0] === 'fill').length, 3, 'uma ponta por seta');
});

test('desenharSetas sem passes não desenha nada; a seta em arrasto é tracejada e o tracejado não vaza', () => {
  const vazio = ctxFalso();
  desenharSetas(vazio.ctx, vista, semPasses(), 'ataque', CORES);
  assert.equal(vazio.chamadas.filter((c) => c[0] === 'stroke').length, 0);
  const o = ctxFalso();
  desenharSetaEmArrasto(o.ctx, vista, { de: { x: 10, y: 10 }, ate: { x: 90, y: 40 }, destino: null }, CORES);
  const tracos = o.chamadas.filter((c) => c[0] === 'setLineDash');
  assert.ok(tracos[0][1].length > 0);
  assert.deepEqual(tracos[tracos.length - 1][1], []);
  assert.ok(o.chamadas.some((c) => c[0] === 'stroke'));
});

test('página: ids dos botões, variáveis de cor nos 3 blocos de tema e passes.js sem DOM', () => {
  const raiz = new URL('../../', import.meta.url);
  const ler = (p) => readFileSync(new URL(p, raiz), 'utf8');
  const html = ler('index.html');
  const css = ler('estilo.css');
  assert.match(html, /id="modo-passes"/);
  assert.match(html, /id="passe-remover"/);
  for (const v of ['--seta-cor', '--seta-selecao', '--seta-fantasma']) {
    assert.equal(css.split(`${v}:`).length - 1, 3, `${v} deve estar nos 3 blocos de tema`);
  }
  const codigo = ler('src/ui/passes.js').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.ok(!/\b(document|window|localStorage)\b/.test(codigo));
});
