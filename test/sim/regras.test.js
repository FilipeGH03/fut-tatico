import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CENTRO,
  PAUSA_GOL,
  PAUSA_REPOSICAO,
  decidirReposicao,
  detectarSaida,
  estaImpedido,
  oposto,
  saidaDoGol,
  timeQueDefende,
  xAtaque,
} from '../../src/sim/regras.js';
import { CAMPO } from '../../src/nucleo/campo.js';

const p = (x, y, z = 0.11) => ({ x, y, z });
const L = CAMPO.comprimento;
const W = CAMPO.largura;

test('constantes: centro do campo e pausas', () => {
  assert.deepEqual({ ...CENTRO }, { x: 52.5, y: 34 });
  assert.ok(PAUSA_REPOSICAO > 0);
  assert.ok(PAUSA_GOL > PAUSA_REPOSICAO);
});

test('oposto, timeQueDefende e xAtaque', () => {
  assert.equal(oposto('casa'), 'visitante');
  assert.equal(oposto('visitante'), 'casa');
  assert.equal(timeQueDefende(0), 'casa');
  assert.equal(timeQueDefende(L), 'visitante');
  assert.equal(xAtaque('casa', 30), 30);
  assert.equal(xAtaque('visitante', 30), 75);
});

test('detectarSaida: bola dentro do campo (inclusive sobre a linha) não sai', () => {
  assert.equal(detectarSaida(p(50, 30), p(51, 31)), null);
  assert.equal(detectarSaida(p(104, 34), p(L, 34)), null);
  assert.equal(detectarSaida(p(10, 1), p(10, 0)), null);
});

test('detectarSaida: gol entre os postes abaixo do travessão', () => {
  const s = detectarSaida(p(104.5, 34, 1), p(105.5, 34, 1));
  assert.equal(s.tipo, 'gol');
  assert.equal(s.x, L);
  assert.ok(Math.abs(s.y - 34) < 1e-9);
  assert.ok(Math.abs(s.z - 1) < 1e-9);
  const s2 = detectarSaida(p(0.5, 36, 1.5), p(-0.5, 36, 1.5));
  assert.equal(s2.tipo, 'gol');
  assert.equal(s2.x, 0);
});

test('detectarSaida: por cima do travessão não é gol (z >= 2,44) e marca porCima', () => {
  const alto = detectarSaida(p(104.5, 34, 3), p(105.5, 34, 3));
  assert.equal(alto.tipo, 'fundo');
  assert.equal(alto.porCima, true);
  const nobre = detectarSaida(p(104.5, 34, CAMPO.golAltura), p(105.5, 34, CAMPO.golAltura));
  assert.equal(nobre.tipo, 'fundo', 'exatamente 2,44 m não conta como abaixo');
  const justo = detectarSaida(p(104.5, 34, 2.43), p(105.5, 34, 2.43));
  assert.equal(justo.tipo, 'gol');
});

test('detectarSaida: ao lado do poste não é gol; logo dentro dos postes é', () => {
  const fora = detectarSaida(p(104.5, 40, 1), p(105.5, 40, 1));
  assert.equal(fora.tipo, 'fundo');
  assert.equal(fora.porCima, false);
  const poste = CAMPO.largura / 2 + CAMPO.golLargura / 2;
  const logoFora = detectarSaida(p(104.5, poste + 0.01, 1), p(105.5, poste + 0.01, 1));
  assert.equal(logoFora.tipo, 'fundo');
  const logoDentro = detectarSaida(p(104.5, poste - 0.01, 1), p(105.5, poste - 0.01, 1));
  assert.equal(logoDentro.tipo, 'gol');
});

test('detectarSaida: lateral devolve o ponto na linha, com x limitado ao campo', () => {
  const s = detectarSaida(p(50, 67.9), p(50.4, 68.3));
  assert.equal(s.tipo, 'lateral');
  assert.equal(s.y, W);
  assert.ok(s.x > 50 && s.x < 50.4);
  const b = detectarSaida(p(20, 0.05), p(19, -0.5));
  assert.equal(b.y, 0);
});

test('detectarSaida: num canto vale a linha cruzada primeiro', () => {
  // Cruza a linha de fundo (x = 105) antes da lateral (y = 68).
  const fundo = detectarSaida(p(104, 67), p(106, 69));
  assert.equal(fundo.tipo, 'fundo');
  // Cruza a lateral antes da linha de fundo.
  const lat = detectarSaida(p(104, 67), p(105.5, 70));
  assert.equal(lat.tipo, 'lateral');
});

test('detectarSaida: bola que já começa fora do campo é classificada pela posição', () => {
  assert.equal(detectarSaida(p(110, 34), p(111, 34)).tipo, 'gol');
  assert.equal(detectarSaida(p(50, 70), p(50, 71)).tipo, 'lateral');
});

test('decidirReposicao: gol marca para quem ataca o gol (inclusive gol contra)', () => {
  const golNoVisitante = { tipo: 'gol', x: L, y: 34, z: 1, porCima: false };
  assert.deepEqual(decidirReposicao(golNoVisitante, 'casa', 'casa'), { fase: 'gol', time: 'casa', x: L, y: 34 });
  assert.equal(decidirReposicao(golNoVisitante, 'visitante', 'casa').time, 'casa');
  const golNaCasa = { tipo: 'gol', x: 0, y: 34, z: 1, porCima: false };
  assert.equal(decidirReposicao(golNaCasa, 'visitante', 'casa').time, 'visitante');
});

test('decidirReposicao: lateral é de quem não tocou por último', () => {
  const s = { tipo: 'lateral', x: 40, y: 68, z: 0.11, porCima: false };
  assert.deepEqual(decidirReposicao(s, 'casa', 'casa'), { fase: 'lateral', time: 'visitante', x: 40, y: 68 });
  assert.equal(decidirReposicao(s, 'visitante', 'casa').time, 'casa');
});

test('decidirReposicao: lateral sem último toque: o mais próximo é tomado como quem tocou', () => {
  const s = { tipo: 'lateral', x: 40, y: 0, z: 0.11, porCima: false };
  // Ninguém tocou: o mais próximo é tomado como quem tocou por último (a lateral é do outro).
  assert.equal(decidirReposicao(s, null, 'casa').time, 'visitante');
  assert.equal(decidirReposicao(s, null, 'visitante').time, 'casa');
});

test('decidirReposicao: fundo após toque do defensor é escanteio do atacante, no canto mais próximo', () => {
  const s = { tipo: 'fundo', x: L, y: 20, z: 0.11, porCima: false };
  assert.deepEqual(decidirReposicao(s, 'visitante', 'casa'), { fase: 'escanteio', time: 'casa', x: L, y: 0 });
  const alto = { tipo: 'fundo', x: L, y: 50, z: 0.11, porCima: false };
  assert.deepEqual(decidirReposicao(alto, 'visitante', 'casa'), { fase: 'escanteio', time: 'casa', x: L, y: W });
  const esq = { tipo: 'fundo', x: 0, y: 50, z: 0.11, porCima: false };
  assert.deepEqual(decidirReposicao(esq, 'casa', 'casa'), { fase: 'escanteio', time: 'visitante', x: 0, y: W });
});

test('decidirReposicao: fundo após toque do atacante (ou de ninguém) é tiro de meta do defensor', () => {
  const s = { tipo: 'fundo', x: L, y: 20, z: 3, porCima: false };
  assert.deepEqual(decidirReposicao(s, 'casa', 'casa'), { fase: 'tiro_meta', time: 'visitante', x: L - 5.5, y: 34 });
  assert.deepEqual(decidirReposicao(s, null, 'casa'), { fase: 'tiro_meta', time: 'visitante', x: L - 5.5, y: 34 });
  const esq = { tipo: 'fundo', x: 0, y: 20, z: 0.11, porCima: false };
  assert.deepEqual(decidirReposicao(esq, 'visitante', 'casa'), { fase: 'tiro_meta', time: 'casa', x: 5.5, y: 34 });
});

test('saidaDoGol: o time que sofreu o gol sai do centro', () => {
  assert.deepEqual(saidaDoGol('casa'), { fase: 'saida', time: 'visitante', x: 52.5, y: 34 });
  assert.deepEqual(saidaDoGol('visitante'), { fase: 'saida', time: 'casa', x: 52.5, y: 34 });
});

// Adversários do visitante (defendem x = 105): último em 104, penúltimo em 90.
const defesaVisitante = [{ x: 104 }, { x: 90 }, { x: 80 }, { x: 70 }, { x: 60 }];

test('estaImpedido: além do penúltimo adversário e da bola, na metade adversária', () => {
  assert.equal(estaImpedido('casa', { x: 70 }, { x: 95 }, defesaVisitante), true);
});

test('estaImpedido: alinhado ou atrás do penúltimo adversário não está impedido', () => {
  assert.equal(estaImpedido('casa', { x: 70 }, { x: 90 }, defesaVisitante), false);
  assert.equal(estaImpedido('casa', { x: 70 }, { x: 89.9 }, defesaVisitante), false);
});

test('estaImpedido: atrás da bola ou na própria metade não está impedido', () => {
  assert.equal(estaImpedido('casa', { x: 98 }, { x: 95 }, defesaVisitante), false);
  // Na própria metade, mesmo à frente de todos os adversários.
  assert.equal(estaImpedido('casa', { x: 20 }, { x: 50 }, [{ x: 10 }, { x: 8 }]), false);
});

test('estaImpedido: o goleiro conta; se o goleiro é o penúltimo, passa por ele', () => {
  // Último adversário em 100 (zagueiro), goleiro em 104 é o "último"; o penúltimo é o zagueiro.
  assert.equal(estaImpedido('casa', { x: 60 }, { x: 101 }, [{ x: 104 }, { x: 100 }, { x: 70 }]), true);
  assert.equal(estaImpedido('casa', { x: 60 }, { x: 99 }, [{ x: 104 }, { x: 100 }, { x: 70 }]), false);
});

test('estaImpedido: o visitante ataca para x menor (espelhado)', () => {
  // Adversários da casa defendem x = 0: último em 1, penúltimo em 15.
  const defesaCasa = [{ x: 1 }, { x: 15 }, { x: 30 }];
  assert.equal(estaImpedido('visitante', { x: 40 }, { x: 10 }, defesaCasa), true);
  assert.equal(estaImpedido('visitante', { x: 40 }, { x: 20 }, defesaCasa), false);
});

test('estaImpedido: com menos de dois adversários não há impedimento', () => {
  assert.equal(estaImpedido('casa', { x: 60 }, { x: 100 }, [{ x: 104 }]), false);
});
