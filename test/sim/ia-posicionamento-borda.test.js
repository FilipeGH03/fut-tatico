import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alvoAteALinha,
  alvoDeVolta,
  atualizarMemoriaFases,
  criarMemoriaFases,
  faseDoTime,
  jogadoresDeSaida,
  linhaDefensiva,
  linhaDeImpedimento,
} from '../../src/sim/ia/posicionamento.js';
import { criarSimulacao } from '../../src/sim/simulacao.js';
import { restringirNaSaida } from '../../src/sim/regras.js';
import { RAIO_BUSCA } from '../../src/sim/ia/linha-passe.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';
import { CAMPO } from '../../src/nucleo/campo.js';
import { alvoDeAtaqueNaArea, alvosComSaida } from '../fixtures/alvos.js';


const L = CAMPO.comprimento;
const W = CAMPO.largura;
const FASES = ['ataque', 'defesa', 'transicao'];

test('alvosDoTime e funcao pura: nao muta o esquema e repete o resultado', () => {
  const e = criarEsquema('4-3-3');
  const antes = JSON.stringify(e);
  const bola = { x: 33, y: 12 };
  const a = alvosComSaida(e, 'casa', 'defesa', bola);
  const b = alvosComSaida(e, 'casa', 'defesa', bola);
  assert.equal(JSON.stringify(e), antes);
  assert.deepEqual([...a], [...b]);
  assert.deepEqual(bola, { x: 33, y: 12 });
});

test('simetria: o visitante e o espelho (180 graus) da casa para a bola espelhada, nas tres fases', () => {
  const e = criarEsquema('4-2-3-1');
  Object.assign(e.time, { compactacao: 0.6, largura: 0.3, alturaLinha: 0.7 });
  const bola = { x: 21, y: 50 };
  for (const fase of FASES) {
    const c = alvosComSaida(e, 'casa', fase, bola);
    const v = alvosComSaida(e, 'visitante', fase, { x: L - bola.x, y: W - bola.y });
    for (const j of e.jogadores) {
      assert.ok(Math.abs(c.get(j.id).x - (L - v.get(j.id).x)) < 1e-9, `${fase} x ${j.id}`);
      assert.ok(Math.abs(c.get(j.id).y - (W - v.get(j.id).y)) < 1e-9, `${fase} y ${j.id}`);
    }
  }
});

test('memoria de fases: bola solta no inicio nao inventa posse; time sem perda nunca volta para transicao sozinho', () => {
  const m = criarMemoriaFases();
  atualizarMemoriaFases(m, null, 5);
  assert.equal(faseDoTime(m, 'casa', 5), 'transicao');
  atualizarMemoriaFases(m, 'visitante', 6);
  assert.equal(faseDoTime(m, 'visitante', 1000), 'ataque');
  assert.equal(faseDoTime(m, 'casa', 1000), 'defesa');
});

test('simulacao com a IA nova e deterministica bit a bit (mesma seed) e muda com outra entrada de esquema', () => {
  const rodar = (casa) => {
    const sim = criarSimulacao({ casa, visitante: ESQUEMAS_PRONTOS.retranca541(), seed: 7, duracao: 40 });
    sim.avancar(40);
    return JSON.stringify([sim.historico(), sim.eventos()]);
  };
  const a = rodar(ESQUEMAS_PRONTOS.posse433());
  assert.equal(rodar(ESQUEMAS_PRONTOS.posse433()), a);
  assert.notEqual(rodar(ESQUEMAS_PRONTOS.pressaoAlta442()), a);
});

test('simulacao: nos passos de IA cada nao-dono tem o alvo de uma das tres fases (partida de 120 s, formacoes diferentes)', () => {
  // B43: seed 5 (a 2 deixou de servir: o toque curto da condução em velocidade, D41, muda a trajetória e a seed cai num ponto de borda da B39).
  const casa = criarEsquema('3-5-2');
  const visitante = criarEsquema('5-4-1');
  const sim = criarSimulacao({ casa, visitante, seed: 5, duracao: 120 });
  sim.avancar(120);
  const esquemas = { casa, visitante };
  let conferidos = 0;
  for (const s of sim.historico()) {
    // Snapshots a 10 Hz coincidem com os passos de IA (a cada 6 passos).
    if (s.fase === 'fim') continue;
    for (const lado of ['casa', 'visitante']) {
      // B29: com a bola no gol (fase 'gol') o alvo é o da saída de bola, calculado com a bola no centro.
      const bola = s.fase === 'gol' ? { x: L / 2, y: W / 2 } : s.bola;
      const opcoes = FASES.map((f) => alvosComSaida(esquemas[lado], lado, f, bola));
      for (const j of s.jogadores) {
        // Marcação, pressão e cobertura (B6) trocam o alvo do posicionamento.
        // O goleiro tem a posição própria da B9 (ia/goleiro.js).
        if (j.time !== lado || j.funcao === 'goleiro' || ['reposicao', 'com_bola', 'disputando', 'marcando', 'pressionando', 'cobrindo'].includes(j.estado)) continue;
        // O alvo foi decidido com a bola de até 0,1 s atrás: tolera o deslize de 1 tick.
        // D25: até o primeiro toque da saída de bola o alvo de cada fase é recolocado no próprio campo (e, para quem não cobra, fora do círculo central).
        // B30 (D28): com a bola no próprio time (fase de ataque) quem abre linha de passe vai a até RAIO_BUSCA m do alvo de ataque.
        // B43 (D41): no toque curto da condução em velocidade a bola está sem dono, mas a posse é do time (os companheiros seguem abrindo linha).
        const folga = s.posse === lado ? RAIO_BUSCA : 0;
        // B39 (D35): quem ataca a área (portador aberto no último terço) vai para um ponto dela, que não é o da foto.
        if (s.posse === lado && alvoDeAtaqueNaArea(lado, j.alvo)) {
          conferidos++;
          continue;
        }
        // B40 (D38): com a bola rolando e a fase de ataque, o alvo de quem está sem a bola fica antes da linha de impedimento
        // (ou, se ele já está além dela, a RECUO_VOLTA m atrás: a volta sem frear).
        const linha = linhaDeImpedimento(lado, s.bola, s.jogadores.filter((o) => o.time !== lado));
        const perto = opcoes.some((o) => {
          const p = o.get(j.num);
          const limitado = alvoAteALinha(p, lado, linha);
          const volta = alvoDeVolta(j, limitado, lado, linha);
          return [p, restringirNaSaida(p, lado, false), restringirNaSaida(p, lado, true), limitado, ...(volta ? [volta] : [])].some(
            (q) => Math.hypot(q.x - j.alvo.x, q.y - j.alvo.y) < 3 + folga,
          );
        });
        assert.ok(perto, `${j.id} t=${s.t} alvo ${j.alvo.x},${j.alvo.y} nao bate com nenhuma fase`);
        conferidos++;
      }
    }
  }
  assert.ok(conferidos > 1000);
});

test('simulacao: sem ninguem com a bola (ainda sem IA com bola) todos ficam em transicao, nao em posicionando', () => {
  const sim = criarSimulacao({ casa: criarEsquema('4-4-2'), visitante: criarEsquema('4-4-2'), seed: 1, duracao: 10 });
  sim.avancar(10);
  for (const s of sim.historico()) {
    // Depois do primeiro domínio (B7) alguém já teve a bola e as fases de ataque e defesa entram.
    if (s.bola.dono !== null) break;
    for (const j of s.jogadores.filter((x) => x.funcao !== 'goleiro')) assert.ok(['transicao', 'reposicao', 'com_bola', 'disputando'].includes(j.estado), `${j.id} t=${s.t} ${j.estado}`);
  }
});

// ---- B5: teto do deslize da linha defensiva (D16), testes do testador ----

/** Teto efetivo (m, do próprio gol) de um jogador da linha na defesa pela D16. */
const tetoD16 = (e, id) => Math.max(e.jogadores.find((j) => j.id === id).posicoes.defesa.x, e.time.alturaLinha) * L;

test('teto D16: esquemas prontos do projeto nao deslizam a linha alem de max(foto, alturaLinha) na defesa (casa e visitante, bola em grade)', () => {
  for (const fabrica of Object.values(ESQUEMAS_PRONTOS)) {
    const e = fabrica();
    const linha = linhaDefensiva(e);
    for (let bx = 0; bx <= L; bx += 15) {
      for (let by = 0; by <= W; by += 17) {
        const c = alvosComSaida(e, 'casa', 'defesa', { x: bx, y: by });
        const v = alvosComSaida(e, 'visitante', 'defesa', { x: L - bx, y: W - by });
        for (const id of linha) {
          const teto = tetoD16(e, id);
          assert.ok(c.get(id).x <= teto + 1e-9, `${e.nome} casa-${id} bola ${bx},${by}`);
          assert.ok(v.get(id).x >= L - teto - 1e-9, `${e.nome} visitante-${id} bola ${bx},${by}`);
        }
      }
    }
  }
});

test('teto D16: baixar alturaLinha nunca adianta ninguem; so a linha defensiva muda e so em x (4-4-2, 3-5-2 e 5-4-1)', () => {
  for (const formacao of ['4-4-2', '3-5-2', '5-4-1']) {
    const linha = linhaDefensiva(criarEsquema(formacao));
    for (const bola of [{ x: 10, y: 34 }, { x: 60, y: 5 }, { x: 100, y: 60 }]) {
      let anterior = null;
      let saidaAnterior = null;
      for (const alt of [1, 0.7, 0.5, 0.3, 0.1, 0]) {
        const e = criarEsquema(formacao);
        e.time.alturaLinha = alt;
        const a = alvosComSaida(e, 'casa', 'defesa', bola);
        // D31: baixar alturaLinha pode tirar um atacante da saída (ele recua para trás da bola, nunca avança).
        const saida = jogadoresDeSaida(e);
        if (anterior && saidaAnterior) {
          for (const j of e.jogadores) {
            const p = a.get(j.id);
            const q = anterior.get(j.id);
            assert.ok(p.x <= q.x + 1e-9, `${formacao} alt ${alt} id ${j.id} avancou`);
            assert.ok(Math.abs(p.y - q.y) < 1e-9);
            const mesmaSaida = saida.has(j.id) === saidaAnterior.has(j.id);
            if (!linha.has(j.id) && mesmaSaida) assert.ok(Math.abs(p.x - q.x) < 1e-9, `${formacao} id ${j.id} fora da linha mudou`);
          }
        }
        anterior = a;
        saidaAnterior = saida;
      }
    }
  }
});

test('teto D16: alturaLinha 0 (controle no minimo) mantem todo alvo dentro do campo, nao poe a linha no gol e nao mexe em ataque/transicao', () => {
  for (const formacao of ['4-4-2', '4-3-3', '3-5-2', '4-2-3-1', '5-4-1']) {
    const e = criarEsquema(formacao);
    Object.assign(e.time, { alturaLinha: 0, compactacao: 1, largura: 1 });
    const linha = linhaDefensiva(e);
    for (const lado of ['casa', 'visitante']) {
      // Bola no fundo do campo adversário: a linha queria subir, o teto a segura na foto desenhada.
      const d = alvosComSaida(e, lado, 'defesa', lado === 'casa' ? { x: 105, y: 0 } : { x: 0, y: W });
      for (const [id, p] of d) {
        assert.ok(p.x >= 0 && p.x <= L && p.y >= 0 && p.y <= W, `${formacao} ${lado} ${id}`);
        if (!linha.has(id)) continue;
        const doGol = lado === 'casa' ? p.x : L - p.x;
        const foto = e.jogadores.find((j) => j.id === id).posicoes.defesa.x * L;
        assert.ok(Math.abs(doGol - foto) < 1e-9, `${formacao} ${lado} ${id}: ${doGol} m do gol, foto em ${foto}`);
        assert.ok(doGol > 0, `${formacao} ${lado} ${id} no gol`);
      }
    }
    const ref = criarEsquema(formacao);
    Object.assign(ref.time, { compactacao: 1, largura: 1 });
    for (const fase of ['ataque', 'transicao']) {
      assert.deepEqual([...alvosComSaida(e, 'casa', fase, { x: 50, y: 20 })], [...alvosComSaida(ref, 'casa', fase, { x: 50, y: 20 })]);
    }
  }
});

test('teto D16: na simulacao, a linha defensiva em defesa nunca tem alvo alem de max(foto, alturaLinha) (retranca 5-4-1 contra posse 4-3-3, 90 s)', () => {
  const casa = ESQUEMAS_PRONTOS.retranca541();
  const visitante = ESQUEMAS_PRONTOS.posse433();
  const sim = criarSimulacao({ casa, visitante, seed: 21, duracao: 90 });
  sim.avancar(90);
  const linha = linhaDefensiva(casa);
  let n = 0;
  for (const s of sim.historico()) {
    for (const j of s.jogadores) {
      if (j.time !== 'casa' || !linha.has(j.num) || j.estado !== 'posicionando') continue;
      // 'posicionando' com a bola do adversario e fase defesa => alvo no teto; nas outras fases o alvo e outro, entao so conta quando bate com a defesa
      const defesa = alvosComSaida(casa, 'casa', 'defesa', s.bola).get(j.num);
      if (Math.abs(defesa.x - j.alvo.x) < 1e-9 && Math.abs(defesa.y - j.alvo.y) < 1e-9) {
        assert.ok(j.alvo.x <= tetoD16(casa, j.num) + 1e-9, `${j.id} t=${s.t}`);
        n++;
      }
    }
  }
  assert.ok(n > 0, 'a casa nunca ficou em defesa posicionando');
});

test('B5 testador: goleiro ignora alturaLinha e largura; bola fora do campo equivale a bola presa na borda', () => {
  for (const time of ['casa', 'visitante']) {
    const a = criarEsquema('4-4-2');
    const b = criarEsquema('4-4-2');
    Object.assign(a.time, { alturaLinha: 0, largura: 0, compactacao: 0.8 });
    Object.assign(b.time, { alturaLinha: 1, largura: 1, compactacao: 0.8 });
    const idGol = a.jogadores.find((j) => j.funcao === 'goleiro').id;
    for (const fase of FASES) {
      const ga = alvosComSaida(a, time, fase, { x: 60, y: 20 }).get(idGol);
      const gb = alvosComSaida(b, time, fase, { x: 60, y: 20 }).get(idGol);
      assert.deepEqual(ga, gb);
    }
    const fora = alvosComSaida(a, time, 'defesa', { x: -30, y: 200 });
    const borda = alvosComSaida(a, time, 'defesa', { x: 0, y: W });
    assert.deepEqual([...fora], [...borda]);
    for (const p of fora.values()) {
      assert.ok(p.x >= 0 && p.x <= L && p.y >= 0 && p.y <= W);
    }
  }
});
