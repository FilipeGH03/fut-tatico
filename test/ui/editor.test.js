import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FASES,
  criarEditor,
  trocarFormacao,
  trocarFase,
  jogadoresNaFase,
  acharJogador,
  apertar,
  mover,
  soltar,
  comPosicao,
  limitarAoCampo,
  RAIO_TOQUE_MIN_PX,
} from '../../src/ui/editor.js';
import { criarVista, paraPixels } from '../../src/ui/escala.js';
import { criarEsquema, validarEsquema, FORMACOES } from '../../src/nucleo/esquema.js';
import { CAMPO } from '../../src/nucleo/campo.js';

const vista = criarVista({ largura: 1110, altura: 740 });
const perto = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const px = (m) => paraPixels(vista, m);
const copia = (o) => JSON.parse(JSON.stringify(o));

/** Fotos de todos os jogadores, por fase, para comparar antes/depois. */
const fotos = (esq) => esq.jogadores.map((j) => ({ id: j.id, ...copia(j.posicoes) }));

test('o editor começa em 4-3-3, fase de ataque, sem seleção', () => {
  const e = criarEditor();
  assert.equal(e.esquema.formacao, '4-3-3');
  assert.equal(e.fase, 'ataque');
  assert.equal(e.selecionado, null);
  assert.equal(e.arrasto, null);
  assert.deepEqual(validarEsquema(e.esquema), { ok: true, erros: [] });
});

test('escolher formação gera o esquema da formação, válido, e limpa seleção e arrasto', () => {
  for (const f of FORMACOES) {
    let e = criarEditor();
    e = apertar(e, vista, px(jogadoresNaFase(e.esquema, e.fase)[5]));
    assert.notEqual(e.selecionado, null);
    e = trocarFormacao(e, f);
    assert.equal(e.esquema.formacao, f);
    assert.deepEqual(e.esquema, criarEsquema(f));
    assert.equal(e.selecionado, null);
    assert.equal(e.arrasto, null);
    assert.equal(e.fase, 'ataque', 'a fase ativa é mantida');
  }
  assert.throws(() => trocarFormacao(criarEditor(), '9-9-9'), /Formação desconhecida/);
});

test('trocar a formação não mantém a edição anterior', () => {
  let e = criarEditor('4-4-2');
  e = { ...e, esquema: comPosicao(e.esquema, 10, 'ataque', { x: 0.9, y: 0.9 }) };
  e = trocarFormacao(e, '4-4-2');
  assert.deepEqual(e.esquema, criarEsquema('4-4-2'));
});

test('alternar a fase troca o conjunto de posições desenhado', () => {
  let e = criarEditor();
  const ataque = jogadoresNaFase(e.esquema, e.fase);
  for (const fase of FASES) {
    e = trocarFase(e, fase);
    assert.equal(e.fase, fase);
    const lista = jogadoresNaFase(e.esquema, fase);
    assert.equal(lista.length, 11);
    assert.deepEqual(lista.map((j) => j.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  }
  const defesa = jogadoresNaFase(e.esquema, 'defesa');
  assert.notDeepEqual(ataque, defesa, 'ataque e defesa são fotos diferentes');
  assert.throws(() => trocarFase(e, 'meio'), /Fase inválida/);
  assert.equal(trocarFase(e, e.fase), e, 'mesma fase: mesmo estado');
});

test('trocar de fase no meio do arrasto encerra o arrasto', () => {
  let e = criarEditor();
  e = apertar(e, vista, px(jogadoresNaFase(e.esquema, 'ataque')[8]));
  assert.ok(e.arrasto);
  e = trocarFase(e, 'defesa');
  assert.equal(e.arrasto, null);
  const antes = e.esquema;
  assert.equal(mover(e, vista, { x: 10, y: 10 }), e);
  assert.equal(e.esquema, antes);
});

test('jogadoresNaFase converte para metros da casa (y para cima)', () => {
  const esq = criarEsquema('4-3-3');
  const gol = jogadoresNaFase(esq, 'transicao')[0];
  perto(gol.x, 0.05 * CAMPO.comprimento);
  perto(gol.y, 0.5 * CAMPO.largura);
  const pontaD = jogadoresNaFase(esq, 'transicao')[8];
  perto(pontaD.y, 0.12 * CAMPO.largura, 1e-9);
});

test('hit-test: acha o jogador no centro e a poucos pixels, e nenhum longe', () => {
  const esq = criarEsquema('4-3-3');
  for (const fase of FASES) {
    for (const j of jogadoresNaFase(esq, fase)) {
      const c = px(j);
      assert.equal(acharJogador(esq, fase, vista, c), j.id);
      assert.equal(acharJogador(esq, fase, vista, { x: c.x + 5, y: c.y - 5 }), j.id);
    }
  }
  assert.equal(acharJogador(esq, 'ataque', vista, px({ x: 30, y: 34 })), null, 'ponto vazio do campo');
  assert.equal(acharJogador(esq, 'ataque', vista, { x: -50, y: -50 }), null, 'fora da área de desenho');
});

test('hit-test usa só a foto da fase pedida', () => {
  const esq = criarEsquema('4-3-3');
  const ataque = jogadoresNaFase(esq, 'ataque');
  const defesa = jogadoresNaFase(esq, 'defesa');
  // O ponta (id 9) em ataque não está no mesmo lugar em defesa.
  const noAtaque = px(ataque[8]);
  assert.equal(acharJogador(esq, 'ataque', vista, noAtaque), 9);
  assert.notEqual(acharJogador(esq, 'defesa', vista, noAtaque), 9);
  assert.equal(acharJogador(esq, 'defesa', vista, px(defesa[8])), 9);
});

test('hit-test: raio de toque mínimo e raio explícito', () => {
  const esq = criarEsquema('4-3-3');
  const j = jogadoresNaFase(esq, 'ataque')[0]; // goleiro: isolado
  const c = px(j);
  const miniatura = criarVista({ largura: 111, altura: 74 }); // escala 1 px/m: o desenho é menor que o toque
  const cm = paraPixels(miniatura, j);
  assert.equal(acharJogador(esq, 'ataque', miniatura, { x: cm.x - (RAIO_TOQUE_MIN_PX - 1), y: cm.y }), j.id);
  assert.equal(acharJogador(esq, 'ataque', miniatura, { x: cm.x - (RAIO_TOQUE_MIN_PX + 2), y: cm.y }), null);
  assert.equal(acharJogador(esq, 'ataque', vista, { x: c.x + 3, y: c.y }, 2), null);
  assert.equal(acharJogador(esq, 'ataque', vista, { x: c.x + 3, y: c.y }, 4), j.id);
});

test('hit-test: sobreposição escolhe o mais perto; empate exato, o de cima (último)', () => {
  let esq = criarEsquema('4-3-3');
  const alvo = { x: 0.5, y: 0.5 };
  esq = comPosicao(esq, 7, 'ataque', { x: 0.5, y: 0.5 });
  esq = comPosicao(esq, 8, 'ataque', { x: 0.5 + 0.2 / CAMPO.comprimento, y: 0.5 });
  const c = px({ x: alvo.x * CAMPO.comprimento, y: alvo.y * CAMPO.largura });
  assert.equal(acharJogador(esq, 'ataque', vista, c), 7);
  assert.equal(acharJogador(esq, 'ataque', vista, { x: c.x + 100, y: c.y }, 1e6) !== null, true);
  esq = comPosicao(esq, 8, 'ataque', { x: 0.5, y: 0.5 });
  assert.equal(acharJogador(esq, 'ataque', vista, c), 8, 'empate: o último da lista fica por cima');
});

test('apertar em jogador seleciona e inicia o arrasto; no vazio limpa a seleção', () => {
  let e = criarEditor();
  const j = jogadoresNaFase(e.esquema, 'ataque')[3];
  e = apertar(e, vista, px(j));
  assert.equal(e.selecionado, j.id);
  assert.equal(e.arrasto.id, j.id);
  assert.equal(e.arrasto.fase, 'ataque');
  e = soltar(e);
  assert.equal(e.arrasto, null);
  assert.equal(e.selecionado, j.id, 'soltar mantém a seleção');
  e = apertar(e, vista, px({ x: 30, y: 34 }));
  assert.equal(e.selecionado, null);
  assert.equal(e.arrasto, null);
});

test('arrastar move o jogador e só a foto da fase ativa muda', () => {
  for (const fase of FASES) {
    let e = trocarFase(criarEditor(), fase);
    const antes = fotos(e.esquema);
    const j = jogadoresNaFase(e.esquema, fase)[7]; // id 8
    e = apertar(e, vista, px(j));
    e = mover(e, vista, px({ x: 70, y: 20 }));
    e = soltar(e);
    const depois = fotos(e.esquema);

    assert.deepEqual(jogadoresNaFase(e.esquema, fase)[7].x, 70 + 0, 'o jogador chegou ao destino (sem salto)');
    for (let i = 0; i < 11; i += 1) {
      for (const f of FASES) {
        if (i === 7 && f === fase) continue;
        assert.deepEqual(depois[i][f], antes[i][f], `jogador ${i + 1}, ${f} não muda`);
      }
    }
    assert.notDeepEqual(depois[7][fase], antes[7][fase]);
  }
});

test('arrastar mantém o ponto onde o jogador foi pego (sem salto para o centro)', () => {
  let e = criarEditor();
  const j = jogadoresNaFase(e.esquema, 'ataque')[2];
  const c = px(j);
  const pego = { x: c.x + 6, y: c.y - 4 };
  e = apertar(e, vista, pego);
  assert.equal(e.selecionado, j.id);
  e = mover(e, vista, pego);
  const j2 = jogadoresNaFase(e.esquema, 'ataque')[2];
  perto(j2.x, j.x, 1e-9);
  perto(j2.y, j.y, 1e-9);
  e = mover(e, vista, { x: pego.x + 30, y: pego.y + 12 });
  const c2 = px(jogadoresNaFase(e.esquema, 'ataque')[2]);
  perto(c2.x, c.x + 30, 1e-6);
  perto(c2.y, c.y + 12, 1e-6);
});

test('arrastar para fora do campo limita ao campo (todas as bordas e cantos)', () => {
  const destinos = [
    { x: -500, y: 300 },
    { x: 5000, y: 300 },
    { x: 400, y: -900 },
    { x: 400, y: 9000 },
    { x: -1e6, y: -1e6 },
    { x: 1e6, y: 1e6 },
    { x: 1e6, y: -1e6 },
    { x: -1e6, y: 1e6 },
  ];
  for (const fase of FASES) {
    for (const d of destinos) {
      let e = trocarFase(criarEditor(), fase);
      e = apertar(e, vista, px(jogadoresNaFase(e.esquema, fase)[9]));
      e = mover(e, vista, d);
      const p = e.esquema.jogadores[9].posicoes[fase];
      assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1, `fora do campo: ${JSON.stringify(p)}`);
      const m = jogadoresNaFase(e.esquema, fase)[9];
      assert.ok(m.x >= 0 && m.x <= CAMPO.comprimento && m.y >= 0 && m.y <= CAMPO.largura);
      assert.deepEqual(validarEsquema(e.esquema), { ok: true, erros: [] });
    }
  }
  // Canto exato: y para cima, então o canto superior direito é (1, 1).
  let e = apertar(criarEditor(), vista, px(jogadoresNaFase(criarEditor().esquema, 'ataque')[9]));
  e = mover(e, vista, { x: 1e6, y: -1e6 });
  assert.deepEqual(e.esquema.jogadores[9].posicoes.ataque, { x: 1, y: 1 });
});

test('mover e soltar sem arrasto não mudam nada; funções não mutam o estado recebido', () => {
  const e0 = criarEditor();
  const congelado = copia(e0);
  assert.equal(mover(e0, vista, { x: 3, y: 3 }), e0);
  assert.equal(soltar(e0), e0);
  const e1 = apertar(e0, vista, px(jogadoresNaFase(e0.esquema, 'ataque')[0]));
  const e2 = mover(e1, vista, { x: 500, y: 300 });
  assert.notEqual(e2.esquema, e1.esquema);
  assert.deepEqual(copia(e0), congelado, 'estado original intacto');
  assert.equal(e1.esquema, e0.esquema, 'apertar não copia o esquema');
});

test('o que não muda é compartilhado: só o jogador editado ganha objeto novo', () => {
  const esq = criarEsquema('4-3-3');
  const novo = comPosicao(esq, 4, 'defesa', { x: 0.3, y: 0.3 });
  novo.jogadores.forEach((j, i) => {
    if (j.id === 4) {
      assert.notEqual(j, esq.jogadores[i]);
      assert.equal(j.posicoes.ataque, esq.jogadores[i].posicoes.ataque);
      assert.equal(j.posicoes.transicao, esq.jogadores[i].posicoes.transicao);
      assert.deepEqual(j.posicoes.defesa, { x: 0.3, y: 0.3 });
    } else {
      assert.equal(j, esq.jogadores[i]);
    }
  });
  assert.deepEqual(esq, criarEsquema('4-3-3'), 'esquema original intacto');
});

test('limitarAoCampo limita cada eixo em 0-1 e deixa o resto', () => {
  assert.deepEqual(limitarAoCampo({ x: -0.1, y: 1.2 }), { x: 0, y: 1 });
  assert.deepEqual(limitarAoCampo({ x: 0.4, y: 0.6 }), { x: 0.4, y: 0.6 });
  assert.deepEqual(limitarAoCampo({ x: 1, y: 0 }), { x: 1, y: 0 });
});

test('arrasto aleatório de ponta a ponta: esquema sempre válido e dentro do campo', () => {
  let semente = 12345;
  const aleatorio = () => {
    semente = (semente * 1664525 + 1013904223) % 4294967296;
    return semente / 4294967296;
  };
  let e = criarEditor('3-5-2');
  for (let i = 0; i < 300; i += 1) {
    if (i % 25 === 0) e = trocarFase(e, FASES[Math.floor(aleatorio() * 3)]);
    const lista = jogadoresNaFase(e.esquema, e.fase);
    const alvo = lista[Math.floor(aleatorio() * 11)];
    e = apertar(e, vista, px(alvo));
    e = mover(e, vista, { x: aleatorio() * 1400 - 150, y: aleatorio() * 900 - 80 });
    e = soltar(e);
  }
  const r = validarEsquema(e.esquema);
  assert.deepEqual(r, { ok: true, erros: [] });
});

test('integração: a página liga o editor (ids, eventos e touch-action)', () => {
  const raiz = new URL('../../', import.meta.url);
  const ler = (p) => readFileSync(new URL(p, raiz), 'utf8');
  const html = ler('index.html');
  const css = ler('estilo.css');
  const principal = ler('src/ui/principal.js');
  for (const id of ['esquema-escolha', 'fase-ataque', 'fase-defesa', 'fase-transicao']) {
    const tag = html.match(new RegExp(`<[^>]*id="${id}"[^>]*>`))?.[0];
    assert.ok(tag, `#${id} no HTML`);
    assert.ok(!/\sdisabled(\s|>|=)/.test(tag), `#${id} deve estar habilitado`);
  }
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    assert.ok(principal.includes(`'${ev}'`), `principal.js trata ${ev}`);
  }
  assert.match(css, /touch-action:\s*none/);
  assert.ok(!/Math\.random|Date\.now/.test(principal));
});
