import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALFA_COBERTURA_MAX,
  celulaDaGrade,
  desenharOverlaysFundo,
  desenharOverlaysTopo,
  larguraAresta,
  pinturaDaCelula,
} from '../../src/ui/desenho-overlays.js';
import { criarVista, paraPixels } from '../../src/ui/escala.js';
import { pitchControl } from '../../src/analise/pitch-control.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { criarAnalise, criarOverlays, alternarOverlay, OVERLAYS } from '../../src/ui/overlays.js';

const vista = criarVista({ largura: 1110, altura: 740, dpr: 2 });
const CORES = { casa: '#casa', visitante: '#vis', livre: '#livre', bloqueada: '#bloq', buraco: '#buraco', texto: '#t', borda: '#b' };

function ctxFalso() {
  const chamadas = [];
  const estado = { globalAlpha: 1, lineWidth: 1 };
  return new Proxy(estado, {
    get(alvo, nome) {
      if (nome === 'chamadas') return chamadas;
      if (nome in alvo) return alvo[nome];
      return (...args) =>
        chamadas.push({ nome: String(nome), args, fillStyle: alvo.fillStyle, strokeStyle: alvo.strokeStyle, alfa: alvo.globalAlpha, largura: alvo.lineWidth, tracejado: alvo.tracejado });
    },
    set(alvo, nome, valor) {
      alvo[nome] = valor;
      return true;
    },
  });
}
// setLineDash precisa registrar o tracejado vigente para os testes.
function ctxComTracejado() {
  const ctx = ctxFalso();
  const original = ctx.setLineDash;
  ctx.setLineDash = (d) => {
    ctx.tracejado = d.length > 0;
    original(d);
  };
  return ctx;
}

test('grade: a célula (0, 0) e a última ficam cortadas nas linhas do campo e cobrem o campo todo', () => {
  const grade = pitchControl({ jogadores: [] }, { passo: 2 });
  const primeira = celulaDaGrade(grade, 0, 0);
  assert.equal(primeira.x0, 0);
  assert.equal(primeira.y0, 0);
  const ultima = celulaDaGrade(grade, grade.colunas - 1, grade.linhas - 1);
  assert.equal(ultima.x1, CAMPO.comprimento);
  assert.equal(ultima.y1, CAMPO.largura);
  // Células vizinhas se encostam sem sobrepor nem deixar fresta.
  for (let c = 0; c < grade.colunas - 1; c++) {
    assert.ok(Math.abs(celulaDaGrade(grade, c, 3).x1 - celulaDaGrade(grade, c + 1, 3).x0) < 1e-9);
  }
  for (let l = 0; l < grade.linhas - 1; l++) {
    assert.ok(Math.abs(celulaDaGrade(grade, 5, l).y1 - celulaDaGrade(grade, 5, l + 1).y0) < 1e-9);
  }
});

test('grade: o centro da coluna 26 (passo 2) está na linha do meio, como no contrato 1.7', () => {
  const grade = pitchControl({ jogadores: [] }, { passo: 2 });
  const c = celulaDaGrade(grade, 26, 10);
  assert.ok(Math.abs((c.x0 + c.x1) / 2 - CAMPO.comprimento / 2) < 1e-9);
});

test('pinturaDaCelula: 0,5 não pinta, extremos pintam o máximo, dono é quem chega primeiro', () => {
  assert.equal(pinturaDaCelula(0.5).alfa, 0);
  assert.deepEqual(pinturaDaCelula(1), { time: 'casa', alfa: ALFA_COBERTURA_MAX });
  assert.deepEqual(pinturaDaCelula(0), { time: 'visitante', alfa: ALFA_COBERTURA_MAX });
  assert.equal(pinturaDaCelula(0.25).time, 'visitante');
  assert.ok(Math.abs(pinturaDaCelula(0.75).alfa - ALFA_COBERTURA_MAX / 2) < 1e-12);
  // Valores fora da faixa ou inválidos não estouram a opacidade.
  assert.equal(pinturaDaCelula(7).alfa, ALFA_COBERTURA_MAX);
  assert.equal(pinturaDaCelula(NaN).alfa, 0);
});

test('larguraAresta cresce com o número de passes e tem teto', () => {
  assert.ok(larguraAresta(1) < larguraAresta(2));
  assert.equal(larguraAresta(10), larguraAresta(500));
  assert.equal(larguraAresta(-3), larguraAresta(0));
});

test('cobertura: pinta só as células com dono claro, com a cor do time e a opacidade da célula', () => {
  const casa = new Float32Array(53 * 34).fill(0.5);
  casa[0] = 1;
  casa[1] = 0;
  const dados = { cobertura: { passo: 2, colunas: 53, linhas: 34, casa }, rede: null, linhas: null, buracos: null };
  const ctx = ctxFalso();
  desenharOverlaysFundo(ctx, vista, { jogadores: [] }, dados, CORES);
  const retangulos = ctx.chamadas.filter((c) => c.nome === 'fillRect');
  assert.equal(retangulos.length, 2);
  assert.equal(retangulos[0].fillStyle, '#casa');
  assert.equal(retangulos[1].fillStyle, '#vis');
  assert.ok(retangulos.every((r) => Math.abs(r.alfa - ALFA_COBERTURA_MAX) < 1e-6));
  // O canto (0, 0) do campo fica no canto inferior esquerdo da tela.
  const canto = paraPixels(vista, { x: 0, y: 0 });
  assert.ok(Math.abs(retangulos[0].args[0] - canto.x) < 1e-9);
  assert.ok(retangulos[0].args[1] + retangulos[0].args[3] >= canto.y - 1e-9);
  // Deixa a opacidade como encontrou.
  assert.equal(ctx.globalAlpha, 1);
});

test('linhas de passe: livres contínuas, bloqueadas tracejadas, e o traço volta ao normal', () => {
  const estado = {
    jogadores: [
      { id: 'casa-8', time: 'casa', x: 50, y: 30 },
      { id: 'casa-9', time: 'casa', x: 60, y: 30 },
      { id: 'casa-10', time: 'casa', x: 60, y: 40 },
    ],
  };
  const dados = {
    cobertura: null,
    rede: null,
    linhas: { de: 'casa-8', itens: [{ para: 'casa-9', livre: true, risco: 0.1 }, { para: 'casa-10', livre: false, risco: 0.9 }] },
    buracos: null,
  };
  const ctx = ctxComTracejado();
  desenharOverlaysFundo(ctx, vista, estado, dados, CORES);
  const tracos = ctx.chamadas.filter((c) => c.nome === 'stroke');
  assert.equal(tracos.length, 2);
  // Bloqueada primeiro (por baixo), livre depois (por cima).
  assert.deepEqual(tracos.map((t) => [t.strokeStyle, t.tracejado]), [['#bloq', true], ['#livre', false]]);
  const ultimoDash = ctx.chamadas.filter((c) => c.nome === 'setLineDash').at(-1);
  assert.deepEqual(ultimoDash.args[0], []);
  const a = paraPixels(vista, estado.jogadores[0]);
  const primeiro = ctx.chamadas.find((c) => c.nome === 'moveTo');
  assert.deepEqual(primeiro.args, [a.x, a.y]);
});

test('linhas de passe: portador ausente do snapshot ou alvo desconhecido não desenham nem lançam', () => {
  const dados = { cobertura: null, rede: null, linhas: { de: 'casa-99', itens: [{ para: 'casa-1', livre: true, risco: 0 }] }, buracos: null };
  const ctx = ctxFalso();
  desenharOverlaysFundo(ctx, vista, { jogadores: [{ id: 'casa-1', time: 'casa', x: 1, y: 1 }] }, dados, CORES);
  assert.equal(ctx.chamadas.filter((c) => c.nome === 'stroke').length, 0);
  const dados2 = { ...dados, linhas: { de: 'casa-1', itens: [{ para: 'casa-77', livre: true, risco: 0 }] } };
  desenharOverlaysFundo(ctx, vista, { jogadores: [{ id: 'casa-1', time: 'casa', x: 1, y: 1 }] }, dados2, CORES);
  assert.equal(ctx.chamadas.filter((c) => c.nome === 'stroke').length, 0);
});

test('rede de passes: um círculo por jogador com posição, uma seta por aresta, número do jogador', () => {
  const lado = (time) => ({
    nos: [
      { id: `${time}-8`, x: 40, y: 30, passes: 4 },
      { id: `${time}-9`, x: 60, y: 34, passes: 0 },
      { id: `${time}-10`, x: null, y: null, passes: 0 },
    ],
    arestas: [
      { de: `${time}-8`, para: `${time}-9`, n: 4 },
      { de: `${time}-9`, para: `${time}-8`, n: 1 },
      { de: `${time}-8`, para: `${time}-10`, n: 1 },
    ],
  });
  const dados = { cobertura: null, rede: { casa: lado('casa'), visitante: lado('visitante') }, linhas: null, buracos: null };
  const ctx = ctxFalso();
  desenharOverlaysFundo(ctx, vista, { jogadores: [] }, dados, CORES);
  // 2 times x 2 nós com posição (o sem posição é pulado).
  assert.equal(ctx.chamadas.filter((c) => c.nome === 'arc').length, 4);
  // 2 times x 2 arestas com os dois nós (a que vai ao nó sem posição é pulada).
  assert.equal(ctx.chamadas.filter((c) => c.nome === 'stroke' && c.largura >= 1.5 && c.strokeStyle === '#casa').length, 2);
  const numeros = ctx.chamadas.filter((c) => c.nome === 'fillText').map((c) => c.args[0]);
  assert.deepEqual(numeros.sort(), ['8', '8', '9', '9']);
  assert.equal(ctx.globalAlpha, 1);
});

test('rede de passes vazia (sem passes certos) não desenha nada além dos jogadores conhecidos', () => {
  const vazio = { nos: [], arestas: [] };
  const dados = { cobertura: null, rede: { casa: vazio, visitante: vazio }, linhas: null, buracos: null };
  const ctx = ctxFalso();
  desenharOverlaysFundo(ctx, vista, { jogadores: [] }, dados, CORES);
  assert.equal(ctx.chamadas.filter((c) => c.nome === 'arc' || c.nome === 'stroke').length, 0);
});

test('buracos: um anel tracejado de raio em metros por jogador, com a distância ao marcador', () => {
  const dados = {
    cobertura: null,
    rede: null,
    linhas: null,
    buracos: {
      defende: 'visitante',
      raio: 5,
      lista: [
        { id: 'casa-9', x: 70, y: 30, distanciaMarcador: 7.4 },
        { id: 'casa-10', x: 80, y: 10, distanciaMarcador: Infinity },
      ],
    },
  };
  const ctx = ctxComTracejado();
  desenharOverlaysTopo(ctx, vista, dados, CORES);
  const aneis = ctx.chamadas.filter((c) => c.nome === 'arc');
  assert.equal(aneis.length, 2);
  assert.ok(Math.abs(aneis[0].args[2] - 5 * vista.escala) < 1e-9);
  const centro = paraPixels(vista, { x: 70, y: 30 });
  assert.deepEqual(aneis[0].args.slice(0, 2), [centro.x, centro.y]);
  const aneisTracejados = ctx.chamadas.filter((c) => c.nome === 'stroke' && c.tracejado);
  assert.equal(aneisTracejados.length, 2);
  assert.ok(aneisTracejados.every((c) => c.strokeStyle === '#buraco'));
  // Sem marcador nenhum (distância infinita) não escreve distância.
  const textos = ctx.chamadas.filter((c) => c.nome === 'fillText').map((c) => c.args[0]);
  assert.deepEqual(textos, ['7 m']);
  const ultimo = ctx.chamadas.filter((c) => c.nome === 'setLineDash').at(-1);
  assert.deepEqual(ultimo.args[0], []);
});

test('sem dados: nada desenhado (nem o transform é necessário)', () => {
  const ctx = ctxFalso();
  desenharOverlaysFundo(ctx, vista, { jogadores: [] }, { cobertura: null, rede: null, linhas: null, buracos: null }, CORES);
  desenharOverlaysTopo(ctx, vista, { cobertura: null, rede: null, linhas: null, buracos: null }, CORES);
  assert.equal(ctx.chamadas.filter((c) => !['setTransform'].includes(c.nome)).length, 0);
});

test('partida de verdade com os quatro overlays: desenha sem lançar, com coordenadas finitas', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), seed: 42, duracao: 60 });
  sim.avancar(25);
  const estado = sim.estado();
  const ativos = OVERLAYS.reduce((a, o) => alternarOverlay(a, o.id), criarOverlays());
  const dados = criarAnalise().overlays(sim, estado, ativos);
  const ctx = ctxFalso();
  desenharOverlaysFundo(ctx, vista, estado, dados, CORES);
  desenharOverlaysTopo(ctx, vista, dados, CORES);
  assert.ok(ctx.chamadas.some((c) => c.nome === 'fillRect'));
  for (const c of ctx.chamadas) {
    if (['moveTo', 'lineTo', 'arc', 'fillRect'].includes(c.nome)) {
      assert.ok(c.args.every((v) => Number.isFinite(v)), `${c.nome} com ${c.args}`);
    }
  }
});
