import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarAleatorio } from '../../src/nucleo/aleatorio.js';
import { criarEsquema, funcaoEscanteio } from '../../src/nucleo/esquema.js';
import { posse433, pressaoAlta442, retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { criarBola, passoBola } from '../../src/sim/bola.js';
import {
  ANGULO_CRUZAMENTO,
  ATACANTES_SAIDA,
  PONTOS_AREA,
  alvosEscanteioAtaque,
  alvosEscanteioDefesa,
  caminhoSemTravar,
  escolherAlvoCruzamento,
  executarCruzamentoEscanteio,
  pontoDoEscanteio,
} from '../../src/sim/ia/escanteio.js';
import { naPropriaArea } from '../../src/sim/ia/goleiro.js';
import { oposto } from '../../src/sim/regras.js';
import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';

const L = CAMPO.comprimento;
/** A grande área que `atacante` ataca (a do adversário dele). */
const naAreaAtacada = (atacante, p, folga) => naPropriaArea(oposto(atacante), p, folga);
const W = CAMPO.largura;
const CANTOS = [
  { time: 'casa', canto: { x: L, y: 0 } },
  { time: 'casa', canto: { x: L, y: W } },
  { time: 'visitante', canto: { x: 0, y: 0 } },
  { time: 'visitante', canto: { x: 0, y: W } },
];

/** m da linha de fundo do gol que `atacante` ataca. */
const profundidade = (atacante, p) => (atacante === 'casa' ? L - p.x : p.x);

/** Na meia-lua do gol que `atacante` ataca: fora da grande área e a até 9,15 m da marca do pênalti. */
function naMeiaLua(atacante, p) {
  const dx = profundidade(atacante, p);
  return dx > CAMPO.areaGrandeProfundidade && Math.hypot(dx - CAMPO.marcaPenalti, p.y - W / 2) <= CAMPO.circuloCentralRaio;
}

function distanciaMinima(pontos) {
  let d = Infinity;
  for (let i = 0; i < pontos.length; i++) {
    for (let k = i + 1; k < pontos.length; k++) d = Math.min(d, Math.hypot(pontos[i].x - pontos[k].x, pontos[i].y - pontos[k].y));
  }
  return d;
}

/** Voo da bola (só a física) a partir do estado dela: altura máxima e onde toca o chão a primeira vez. */
function voo(bola) {
  const b = criarBola();
  Object.assign(b, { x: bola.x, y: bola.y, z: bola.z, vx: bola.vx, vy: bola.vy, vz: bola.vz, quiques: 0, vzImpacto: 0 });
  let alturaMax = b.z;
  for (let i = 0; i < 600 && b.quiques === 0; i++) {
    passoBola(b);
    alturaMax = Math.max(alturaMax, b.z);
  }
  return { alturaMax, queda: { x: b.x, y: b.y } };
}

/**
 * Escanteio de `cobra` no canto (x da linha de fundo, `y` perto da lateral): bola solta no início do cenário,
 * um defensor toca por último e a bola sai pela linha de fundo. Roda até a cobrança (o evento `passe`).
 * `estado` é o snapshot do passo do cruzamento, antes dele (posições e alvos do escanteio; no mesmo passo a
 * IA já volta aos alvos do jogo); `bola` é a bola logo depois do toque.
 */
function ateCobranca({ casa, visitante, seed, cenario, cobra, y }) {
  const { sim, interno } = criarNucleoSimulacao(
    { casa, visitante, seed, duracao: 300, cenario },
    (inicio) => ({ ...inicio, dono: null, saida: null }),
  );
  sim.avancar(0.5);
  const defensor = cobra === 'casa' ? 'visitante' : 'casa';
  interno.registrarToque(`${defensor}-4`);
  Object.assign(interno.bola, { x: cobra === 'casa' ? L - 0.5 : 0.5, y, z: 0.11, vx: cobra === 'casa' ? 5 : -5, vy: 0, vz: 0 });
  for (let i = 0; i < 120 && sim.estado().fase !== 'escanteio'; i++) sim.passo();
  assert.equal(sim.estado().fase, 'escanteio');
  const escanteio = sim.eventos().find((e) => e.tipo === 'escanteio');
  assert.equal(escanteio.time, cobra);
  const n0 = sim.eventos().length;
  /** @type {any} */
  let cruzamento = null;
  let estado = sim.estado();
  for (let i = 0; i < 60 * 30 && !cruzamento; i++) {
    estado = sim.estado();
    sim.passo();
    cruzamento = sim.eventos().slice(n0).find((e) => e.tipo === 'passe') ?? null;
  }
  assert.ok(cruzamento, 'o escanteio foi cobrado');
  return { sim, interno, escanteio, cruzamento, estado, bola: { ...interno.bola } };
}

const esquemaDe = (esquemas, j) => esquemas[j.time].jogadores.find((q) => q.id === j.num);

// --- Funções puras (ia/escanteio.js) ---

test('ataque (D27): area espalhados na grande área (>= 3 m), entrada na meia-lua, fica fora da área, nos quatro cantos', () => {
  for (const { time, canto } of CANTOS) {
    const e = posse433();
    const cobrador = e.jogadores.find((j) => j.funcao === 'ponta').id;
    const alvos = alvosEscanteioAtaque(e, time, canto, cobrador);
    const area = [];
    for (const j of e.jogadores) {
      const a = alvos.get(j.id);
      if (j.funcao === 'goleiro' || j.id === cobrador) {
        assert.equal(a, undefined, `${j.id} sem alvo de escanteio`);
        continue;
      }
      assert.equal(a.papel, funcaoEscanteio(j));
      if (a.papel === 'area') {
        area.push(a);
        assert.ok(naAreaAtacada(time, a), `${time} ${j.id} area dentro da grande área`);
      } else if (a.papel === 'entrada') {
        assert.ok(naMeiaLua(time, a), `${time} ${j.id} entrada na meia-lua (${a.x}, ${a.y})`);
      } else {
        assert.ok(!naAreaAtacada(time, a), `${time} ${j.id} fica fora da área`);
      }
    }
    // 4-3-3 sem o campo: 2 zagueiros, 1 ponta (a outra cobra) e o atacante na área.
    assert.equal(area.length, 4);
    assert.ok(distanciaMinima(area) >= 4 - 1e-9, `espalhados: ${distanciaMinima(area)}`);
  }
});

test('PONTOS_AREA: todos dentro da grande área e a pelo menos 4 m uns dos outros', () => {
  const pts = PONTOS_AREA.map((p) => pontoDoEscanteio('casa', { x: L, y: 0 }, p.dx, p.dy));
  for (const p of pts) assert.ok(naAreaAtacada('casa', p));
  assert.ok(distanciaMinima(pts) >= 4 - 1e-9);
});

test('esquema sem o campo usa o padrão por função; com o campo, vale o campo', () => {
  const e = criarEsquema('4-4-2');
  assert.ok(e.jogadores.every((j) => j.escanteio === undefined));
  const canto = { x: L, y: W };
  const padrao = alvosEscanteioAtaque(e, 'casa', canto, null);
  const esperado = { atacante: 'area', ponta: 'area', zagueiro: 'area', meia: 'entrada', lateral: 'fica', volante: 'fica' };
  for (const j of e.jogadores) {
    if (j.funcao === 'goleiro') continue;
    assert.equal(padrao.get(j.id).papel, esperado[j.funcao], `${j.funcao}`);
  }
  const atacante = e.jogadores.find((j) => j.funcao === 'atacante');
  const lateral = e.jogadores.find((j) => j.funcao === 'lateral');
  atacante.escanteio = 'fica';
  lateral.escanteio = 'area';
  const comCampo = alvosEscanteioAtaque(e, 'casa', canto, null);
  assert.equal(comCampo.get(atacante.id).papel, 'fica');
  assert.ok(!naAreaAtacada('casa', comCampo.get(atacante.id)));
  assert.equal(comCampo.get(lateral.id).papel, 'area');
  assert.ok(naAreaAtacada('casa', comCampo.get(lateral.id)));
});

test('defesa (D27): zona na própria área com todos, menos até 2 atacantes no meio-campo', () => {
  for (const formacao of ['4-4-2', '4-3-3', '3-5-2', '4-2-3-1', '5-4-1']) {
    for (const { time: atacante, canto } of CANTOS) {
      const defensor = atacante === 'casa' ? 'visitante' : 'casa';
      const e = criarEsquema(formacao);
      const alvos = alvosEscanteioDefesa(e, defensor, canto);
      const nAtacantes = e.jogadores.filter((j) => j.funcao === 'atacante').length;
      let saida = 0;
      const zona = [];
      for (const j of e.jogadores) {
        const a = alvos.get(j.id);
        if (j.funcao === 'goleiro') {
          assert.equal(a, undefined);
          continue;
        }
        if (a.papel === 'saida') {
          saida += 1;
          assert.equal(j.funcao, 'atacante');
          assert.ok(!naAreaAtacada(atacante, a));
        } else {
          assert.equal(a.papel, 'zona');
          assert.ok(naAreaAtacada(atacante, a), `${formacao} ${j.id} na zona da área`);
          zona.push(a);
        }
      }
      assert.equal(saida, Math.min(nAtacantes, ATACANTES_SAIDA), formacao);
      assert.ok(distanciaMinima(zona) >= 3, `${formacao}: zonas espalhadas`);
    }
  }
});

test('escolherAlvoCruzamento: o area mais livre; sem area, o entrada mais livre; sem nenhum, null', () => {
  const adversarios = [{ x: 100, y: 30 }, { x: 99, y: 38 }];
  const area = [
    { id: 'casa-3', x: 99, y: 31, papel: 'area' },
    { id: 'casa-9', x: 94, y: 34, papel: 'area' },
    { id: 'casa-8', x: 86, y: 34, papel: 'entrada' },
  ];
  assert.equal(escolherAlvoCruzamento(area, adversarios).id, 'casa-9');
  const semArea = area.map((c) => ({ ...c, papel: c.papel === 'area' ? 'fica' : c.papel }));
  assert.equal(escolherAlvoCruzamento(semArea, adversarios).id, 'casa-8');
  assert.equal(escolherAlvoCruzamento([{ id: 'casa-2', x: 50, y: 10, papel: 'fica' }], adversarios), null);
});

test('executarCruzamentoEscanteio: ângulo alto fixo, voo acima de 2,5 m e queda na grande área (500 sorteios)', () => {
  const aleatorio = criarAleatorio(7);
  for (let i = 0; i < 500; i++) {
    const { time, canto } = CANTOS[i % 4];
    const p = PONTOS_AREA[i % PONTOS_AREA.length];
    const alvo = pontoDoEscanteio(time, canto, p.dx, p.dy);
    const ex = executarCruzamentoEscanteio({ origem: canto, alvo, atributo: 0.5, pressao: 0 }, aleatorio);
    assert.equal(ex.angulo, ANGULO_CRUZAMENTO);
    const b = criarBola({ x: canto.x, y: canto.y });
    const rad = (ex.angulo * Math.PI) / 180;
    Object.assign(b, {
      vx: ex.velocidade * Math.cos(rad) * Math.cos(ex.direcao),
      vy: ex.velocidade * Math.cos(rad) * Math.sin(ex.direcao),
      vz: ex.velocidade * Math.sin(rad),
    });
    const v = voo(b);
    assert.ok(v.alturaMax >= 2.5, `altura ${v.alturaMax}`);
    assert.ok(naAreaAtacada(time, v.queda), `queda ${JSON.stringify(v.queda)} (${time}, alvo ${JSON.stringify(alvo)})`);
  }
});

// --- Na simulação ---

test('escanteio a favor da casa (4-3-3 posse): posicionamento e cruzamento alto que cai na área', () => {
  for (const [seed, y] of [[1, 2], [2, W - 2]]) {
    const esquemas = { casa: posse433(), visitante: retranca541() };
    const { estado, cruzamento, bola } = ateCobranca({ ...esquemas, seed, cenario: 'ataque_posicional', cobra: 'casa', y });
    const rotulo = `seed ${seed}`;
    assert.equal(cruzamento.time, 'casa');
    const cobrador = estado.jogadores.find((j) => j.id === cruzamento.de);
    assert.notEqual(cobrador.funcao, 'goleiro');
    const recebedor = estado.jogadores.find((j) => j.id === cruzamento.para);
    assert.equal(funcaoEscanteio(esquemaDe(esquemas, recebedor)), 'area', `${rotulo}: cruza para um area`);

    const area = [];
    for (const j of estado.jogadores) {
      if (j.funcao === 'goleiro' || j.id === cruzamento.de) continue;
      if (j.time === 'casa') {
        const papel = funcaoEscanteio(esquemaDe(esquemas, j));
        if (papel === 'area') {
          area.push(j.alvo);
          assert.ok(naAreaAtacada('casa', j.alvo), `${rotulo}: alvo de ${j.id} na área`);
          assert.ok(naAreaAtacada('casa', j), `${rotulo}: ${j.id} (area) na área no cruzamento`);
        } else if (papel === 'entrada') {
          assert.ok(naMeiaLua('casa', j.alvo), `${rotulo}: alvo de ${j.id} na meia-lua`);
        } else {
          assert.ok(!naAreaAtacada('casa', j.alvo), `${rotulo}: alvo de ${j.id} (fica) fora da área`);
          assert.ok(!naAreaAtacada('casa', j), `${rotulo}: ${j.id} (fica) fora da área no cruzamento`);
        }
      } else if (j.funcao !== 'atacante') {
        assert.ok(naAreaAtacada('casa', j), `${rotulo}: defensor ${j.id} na área no cruzamento`);
      }
    }
    assert.equal(area.length, 4);
    assert.ok(distanciaMinima(area) >= 3, `${rotulo}: area espalhados (${distanciaMinima(area)})`);

    const v = voo(bola);
    assert.ok(v.alturaMax >= 2.5, `${rotulo}: altura máxima ${v.alturaMax}`);
    assert.ok(naAreaAtacada('casa', v.queda), `${rotulo}: queda ${JSON.stringify(v.queda)}`);
  }
});

test('escanteio contra (casa defende): todos menos até 2 atacantes dentro da própria área no cruzamento', () => {
  for (const [seed, y] of [[1, 2], [2, W - 2]]) {
    const { estado } = ateCobranca({ casa: retranca541(), visitante: posse433(), seed, cenario: 'partida', cobra: 'visitante', y });
    let fora = 0;
    for (const j of estado.jogadores) {
      if (j.time !== 'casa' || j.funcao === 'goleiro') continue;
      if (naAreaAtacada('visitante', j)) continue;
      fora += 1;
      assert.equal(j.funcao, 'atacante', `seed ${seed}: ${j.id} fora da área`);
    }
    assert.ok(fora <= ATACANTES_SAIDA);
    // Os alvos de zona também ficam na área; os de saída, fora.
    for (const j of estado.jogadores) {
      if (j.time !== 'casa' || j.funcao === 'goleiro') continue;
      assert.equal(naAreaAtacada('visitante', j.alvo), j.funcao !== 'atacante', `seed ${seed}: alvo de ${j.id}`);
    }
  }
});

test('escanteio na simulação respeita o campo do esquema: atacante que fica não entra na área', () => {
  const casa = posse433();
  const atacante = casa.jogadores.find((j) => j.funcao === 'atacante');
  atacante.escanteio = 'fica';
  const lateral = casa.jogadores.find((j) => j.funcao === 'lateral');
  lateral.escanteio = 'area';
  const { estado } = ateCobranca({ casa, visitante: retranca541(), seed: 3, cenario: 'ataque_posicional', cobra: 'casa', y: 2 });
  const a = estado.jogadores.find((j) => j.id === `casa-${atacante.id}`);
  const l = estado.jogadores.find((j) => j.id === `casa-${lateral.id}`);
  assert.ok(!naAreaAtacada('casa', a.alvo));
  assert.ok(naAreaAtacada('casa', l.alvo));
});

test('escanteio: mesma seed, mesma cobrança (determinismo)', () => {
  const rodar = () =>
    ateCobranca({ casa: posse433(), visitante: retranca541(), seed: 5, cenario: 'ataque_posicional', cobra: 'casa', y: W - 2 });
  const a = rodar();
  const b = rodar();
  assert.deepEqual(a.cruzamento, b.cruzamento);
  assert.deepEqual(a.bola, b.bola);
  assert.deepEqual(a.estado, b.estado);
});

// --- Posicionamento de verdade (D27): ninguém fica travado no meio do campo ---

/** `ateCobranca` no ataque posicional ou, se a bola não sair por lá (alguém a domina antes), na partida. */
function cobrancaEm(opcoes) {
  try {
    return ateCobranca({ ...opcoes, cenario: 'ataque_posicional' });
  } catch {
    return ateCobranca({ ...opcoes, cenario: 'partida' });
  }
}

const ESQUEMAS = {
  'Retranca 5-4-1': retranca541,
  'Posse 4-3-3': posse433,
  'Pressão alta 4-4-2': pressaoAlta442,
  '4-4-2': () => criarEsquema('4-4-2'),
  '4-3-3': () => criarEsquema('4-3-3'),
  '3-5-2': () => criarEsquema('3-5-2'),
  '4-2-3-1': () => criarEsquema('4-2-3-1'),
  '5-4-1': () => criarEsquema('5-4-1'),
};

/** Erros de posicionamento no instante do cruzamento: quem não está onde a marca (ou a zona) manda. */
function errosDePosicao(esquemas, cobra, estado, cruzamento) {
  const erros = [];
  let saida = 0;
  for (const j of estado.jogadores) {
    if (j.funcao === 'goleiro' || j.id === cruzamento.de) continue;
    if (j.time === cobra) {
      const papel = funcaoEscanteio(esquemaDe(esquemas, j));
      if (papel === 'area' && !naAreaAtacada(cobra, j)) erros.push(`${j.id} (area) fora da grande área em (${j.x.toFixed(1)}; ${j.y.toFixed(1)})`);
      if (papel === 'entrada' && !naMeiaLua(cobra, j)) erros.push(`${j.id} (entrada) fora da meia-lua em (${j.x.toFixed(1)}; ${j.y.toFixed(1)})`);
      if (papel === 'fica' && naAreaAtacada(cobra, j)) erros.push(`${j.id} (fica) dentro da área`);
    } else if (!naAreaAtacada(cobra, j)) {
      if (j.funcao === 'atacante') saida += 1;
      else erros.push(`${j.id} (defensor) fora da própria área em (${j.x.toFixed(1)}; ${j.y.toFixed(1)})`);
    }
  }
  if (saida > ATACANTES_SAIDA) erros.push(`${saida} atacantes fora da área`);
  return erros;
}

test('escanteio: nos três esquemas prontos e nas cinco formações, nos dois papéis, todos no lugar na cobrança', () => {
  let i = 0;
  for (const [nome, fazer] of Object.entries(ESQUEMAS)) {
    // Como quem cobra (contra a Retranca) e como quem defende (contra a Posse); os dois cantos, os dois times.
    for (const papel of ['cobra', 'defende']) {
      const outro = papel === 'cobra' ? retranca541 : posse433;
      for (const y of [2, W - 2]) {
        const time = i++ % 2 === 0 ? 'casa' : 'visitante';
        const cobra = papel === 'cobra' ? time : time === 'casa' ? 'visitante' : 'casa';
        const esquemas = { [time]: fazer(), [time === 'casa' ? 'visitante' : 'casa']: outro() };
        const { estado, cruzamento } = cobrancaEm({ ...esquemas, seed: 1 + (i % 3), cobra, y });
        const erros = errosDePosicao(esquemas, cobra, estado, cruzamento);
        assert.deepEqual(erros, [], `${nome} (${papel}, ${time}, y ${y})`);
      }
    }
  }
});

test('escanteio: o par de casos que travava (Retranca cobrando; 4-2-3-1 contra 4-3-3 na posse) agora chega ao lugar', () => {
  const casos = [
    { casa: retranca541(), visitante: posse433(), cobra: 'visitante', y: 2 },
    { casa: retranca541(), visitante: retranca541(), cobra: 'casa', y: 2 },
    { casa: criarEsquema('4-2-3-1'), visitante: criarEsquema('4-3-3'), cobra: 'visitante', y: 2 },
    { casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-2-3-1'), cobra: 'casa', y: 2 },
  ];
  for (const c of casos) {
    const { estado, cruzamento } = cobrancaEm({ ...c, seed: 1 });
    assert.deepEqual(errosDePosicao(c, c.cobra, estado, cruzamento), []);
  }
});

test('caminhoSemTravar: sem ninguém no caminho vai direto; de frente, contorna pela direita de quem anda', () => {
  const alvo = { x: 0, y: 34 };
  const direto = caminhoSemTravar({ x: 30, y: 34 }, alvo, [{ x: 30, y: 50 }, { x: 10, y: 34 }, { x: 60, y: 34 }]);
  assert.deepEqual(direto, { x: alvo.x, y: alvo.y, desvio: false });
  // Quem vai para -x (y para cima): a direita é +y. Quem vai para +x contorna por -y: nunca pelo mesmo lado.
  const para0 = caminhoSemTravar({ x: 30, y: 34 }, { x: 0, y: 34 }, [{ x: 27, y: 34 }]);
  const para100 = caminhoSemTravar({ x: 24, y: 34 }, { x: 60, y: 34 }, [{ x: 27, y: 34 }]);
  assert.equal(para0.desvio, true);
  assert.ok(para0.y > 34 + 1.5, `${para0.y}`);
  assert.ok(para100.y < 34 - 1.5, `${para100.y}`);
  // Corpo em cima do próprio alvo não é contornado; atrás do alvo ou fora de alcance também não.
  assert.equal(caminhoSemTravar({ x: 30, y: 34 }, { x: 20, y: 34 }, [{ x: 20.5, y: 34 }]).desvio, false);
  assert.equal(caminhoSemTravar({ x: 30, y: 34 }, { x: 20, y: 34 }, [{ x: 10, y: 34 }]).desvio, false);
  assert.equal(caminhoSemTravar({ x: 90, y: 34 }, { x: 0, y: 34 }, [{ x: 50, y: 34 }]).desvio, false);
  // Direita ocupada por outro corpo: usa a esquerda.
  const livre = caminhoSemTravar({ x: 30, y: 34 }, { x: 0, y: 34 }, [{ x: 27, y: 34 }, { x: 25, y: 36 }]);
  assert.ok(livre.y < 34, `${livre.y}`);
});
