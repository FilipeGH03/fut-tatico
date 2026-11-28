import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buracos, linhasPasse } from '../../src/analise/buracos-passes.js';

/** Jogador só com os campos que a análise usa. */
function jog(id, x, y, extra = {}) {
  return { id, time: id.split('-')[0], funcao: 'meia', x, y, vx: 0, vy: 0, ...extra };
}

// ---- buracos ----

test('atacante sem defensor a menos de 5 m aparece em buracos', () => {
  const estado = { jogadores: [
    jog('visitante-9', 70, 30), // defensor mais próximo: casa-4 a 10 m
    jog('visitante-10', 60, 50), // casa-5 a 3 m: marcado
    jog('casa-4', 60, 30),
    jog('casa-5', 60, 53),
  ] };
  const r = buracos(estado, 'casa');
  assert.deepEqual(r.map((b) => b.id), ['visitante-9']);
  assert.equal(r[0].x, 70);
  assert.equal(r[0].y, 30);
  assert.ok(Math.abs(r[0].distanciaMarcador - 10) < 1e-9);
});

test('raio padrão 5 m: exatamente 5 m já é buraco, 4,9 m não', () => {
  const com = (d) => ({ jogadores: [jog('visitante-9', 70, 30), jog('casa-4', 70 - d, 30)] });
  assert.equal(buracos(com(5), 'casa').length, 1);
  assert.equal(buracos(com(4.9), 'casa').length, 0);
});

test('raio é parâmetro', () => {
  const estado = { jogadores: [jog('visitante-9', 70, 30), jog('casa-4', 64, 30)] };
  assert.equal(buracos(estado, 'casa').length, 1); // 6 m >= 5
  assert.equal(buracos(estado, 'casa', 8).length, 0); // 6 m < 8
});

test('funciona para o visitante defendendo e ignora o goleiro adversário', () => {
  const estado = { jogadores: [
    jog('casa-9', 40, 34),
    jog('casa-1', 5, 34, { funcao: 'goleiro' }),
    jog('visitante-4', 80, 10),
  ] };
  const r = buracos(estado, 'visitante');
  assert.deepEqual(r.map((b) => b.id), ['casa-9']);
});

test('sem defensores: distanciaMarcador é Infinity; sem atacantes: lista vazia', () => {
  assert.equal(buracos({ jogadores: [jog('visitante-9', 70, 30)] }, 'casa')[0].distanciaMarcador, Infinity);
  assert.deepEqual(buracos({ jogadores: [jog('casa-4', 60, 30)] }, 'casa'), []);
  assert.deepEqual(buracos({ jogadores: [] }, 'casa'), []);
});

// ---- linhasPasse ----

test('linha limpa tem livre: true e risco baixo', () => {
  const estado = { jogadores: [
    jog('casa-8', 40, 34), jog('casa-9', 60, 34),
    jog('visitante-4', 50, 60), // longe da linha
  ] };
  const [l] = linhasPasse(estado, 'casa-8');
  assert.equal(l.para, 'casa-9');
  assert.equal(l.livre, true);
  assert.ok(l.risco < 0.2, `risco ${l.risco}`);
});

test('defensor no caminho: risco alto e livre: false', () => {
  const estado = { jogadores: [
    jog('casa-8', 40, 34), jog('casa-9', 60, 34),
    jog('visitante-4', 50, 34.5), // em cima da linha
  ] };
  const [l] = linhasPasse(estado, 'casa-8');
  assert.equal(l.livre, false);
  assert.ok(l.risco > 0.8, `risco ${l.risco}`);
});

test('uma linha livre e outra bloqueada no mesmo estado', () => {
  const estado = { jogadores: [
    jog('casa-8', 40, 34), jog('casa-9', 60, 34), jog('casa-10', 40, 60),
    jog('visitante-4', 50, 34),
  ] };
  const linhas = linhasPasse(estado, 'casa-8');
  assert.deepEqual(linhas.map((l) => l.para), ['casa-9', 'casa-10']);
  assert.equal(linhas[0].livre, false);
  assert.equal(linhas[1].livre, true);
  assert.ok(linhas[0].risco > linhas[1].risco);
});

test('risco fica entre 0 e 1 e cresce quando o defensor chega mais perto da linha', () => {
  const com = (yDef) => ({ jogadores: [
    jog('casa-8', 40, 34), jog('casa-9', 60, 34), jog('visitante-4', 50, yDef),
  ] });
  const riscos = [34, 36, 40, 46, 60].map((y) => linhasPasse(com(y), 'casa-8')[0].risco);
  for (const r of riscos) assert.ok(r >= 0 && r <= 1);
  for (let i = 1; i < riscos.length; i++) assert.ok(riscos[i] <= riscos[i - 1] + 1e-12, `${riscos}`);
});

test('defensor correndo para a linha aumenta o risco', () => {
  const base = [jog('casa-8', 40, 34), jog('casa-9', 60, 34)];
  const parado = { jogadores: [...base, jog('visitante-4', 50, 42)] };
  const correndo = { jogadores: [...base, jog('visitante-4', 50, 42, { vy: -7 })] };
  assert.ok(linhasPasse(correndo, 'casa-8')[0].risco > linhasPasse(parado, 'casa-8')[0].risco);
});

test('sem adversários: risco 0 e livre; funciona para o visitante', () => {
  const estado = { jogadores: [jog('visitante-8', 60, 34), jog('visitante-9', 40, 34)] };
  assert.deepEqual(linhasPasse(estado, 'visitante-8'), [{ para: 'visitante-9', livre: true, risco: 0 }]);
});

test('passe longe demais para a bola rasteira chegar: risco 1, não livre', () => {
  const estado = { jogadores: [jog('casa-8', 2, 34), jog('casa-9', 103, 34), jog('visitante-4', 50, 60)] };
  const [l] = linhasPasse(estado, 'casa-8');
  assert.equal(l.risco, 1);
  assert.equal(l.livre, false);
});

test('portador desconhecido ou sem companheiros: lista vazia', () => {
  const estado = { jogadores: [jog('casa-8', 40, 34), jog('visitante-4', 50, 34)] };
  assert.deepEqual(linhasPasse(estado, 'casa-99'), []);
  assert.deepEqual(linhasPasse(estado, 'casa-8'), []);
});

test('não muda o estado recebido', () => {
  const estado = { jogadores: [jog('casa-8', 40, 34), jog('casa-9', 60, 34), jog('visitante-4', 50, 34)] };
  const copia = structuredClone(estado);
  linhasPasse(estado, 'casa-8');
  buracos(estado, 'casa');
  assert.deepEqual(estado, copia);
});
