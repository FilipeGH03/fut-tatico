// @ts-check

import { CAMPO } from '../../nucleo/campo.js';
import { deMetros, paraMetros } from '../../nucleo/esquema.js';
import { limitar, limitarAoCampoMetros } from '../../nucleo/util.js';

/**
 * IA de posicionamento por fase (B5). Funções puras: quem guarda o estado é a
 * simulação. Sem DOM, sem relógio, sem aleatoriedade.
 *
 * Fase do time:
 * - com a posse (ou a última posse foi dele, bola solta depois do passe) → `ataque`;
 * - logo depois de perder a posse → `transicao` por {@link DURACAO_TRANSICAO} s, depois `defesa`;
 * - antes de alguém ter a bola (saída) → `transicao`.
 *
 * Posição-alvo (no referencial normalizado do time, atacando para a direita):
 * 1. foto da fase (`posicoes[fase]`); na defesa a foto desenhada é a base (D14,
 *    D16): `alturaLinha` não desloca o bloco; no ataque a foto é relativa à
 *    bola (D26, {@link fotoAtaqueNaBola}): o bloco desloca em x para que a
 *    âncora ({@link ancoraAtaque}) fique na altura da bola; na transição não há
 *    esse ajuste;
 * 2. largura: a abertura em y em torno do meio (0,5) é multiplicada por
 *    {@link fatorLargura} (largura 0,5 = foto como desenhada);
 * 3. deslize: o alvo anda a fração `compactacao · DESLIZE` do caminho até a bola,
 *    em x e em y (o bloco segue a bola e encolhe em volta dela);
 * 4. teto do deslize da linha (só na defesa, D16): `alturaLinha` limita só o
 *    quanto a linha defensiva sobe deslizando para a bola,
 *    `x = min(x_deslizado, max(foto.x, xLinha))` com {@link xLinha} =
 *    `alturaLinha` (`alturaLinha · 105 m` do próprio gol). A linha desenhada
 *    nunca é puxada para trás pelo teto (alturaLinha 0 não põe a linha no gol);
 * 5. limite: jogador de linha dentro do campo, goleiro dentro da própria grande área.
 *
 * O goleiro só usa os passos 1, 3 e 5 (a posição dele de verdade entra com B9).
 *
 * @typedef {import('../../nucleo/esquema.js').Esquema} Esquema
 * @typedef {import('../../nucleo/esquema.js').JogadorEsquema} JogadorEsquema
 * @typedef {import('../../nucleo/esquema.js').Lado} Lado
 * @typedef {import('../../nucleo/esquema.js').Ponto} Ponto
 * @typedef {'ataque' | 'defesa' | 'transicao'} Fase
 *
 * @typedef {object} MemoriaFases
 * Lembrança da posse para decidir a fase de cada time.
 * @property {Lado | null} ultimaPosse último time que teve a bola (`null` antes do primeiro domínio)
 * @property {Record<Lado, number>} perdeu instante (s) em que cada time perdeu a posse pela última vez (`-Infinity` = nunca)
 */

/** Tempo (s) na foto de transição depois de perder a posse, antes de ir para a defesa. */
export const DURACAO_TRANSICAO = 3;

/** Fração máxima do caminho até a bola que o alvo anda (com `compactacao` = 1). */
export const DESLIZE = 0.4;

/** Abertura em y com `largura` 0 e com `largura` 1 (fator sobre a foto). */
export const LARGURA_MIN = 0.6;
export const LARGURA_MAX = 1.4;

/**
 * D26: funções candidatas a âncora do bloco de ataque, em ordem de preferência.
 * A âncora é o jogador desenhado mais recuado do primeiro grupo que existir no
 * esquema (normalmente um meia); sem nenhum, o jogador de linha mais recuado
 * fora da linha defensiva, e por fim o jogador de linha mais recuado.
 */
export const FUNCOES_ANCORA = Object.freeze([Object.freeze(['meia']), Object.freeze(['volante'])]);

/**
 * D26: altura (x normalizado) mínima da bola usada para deslocar o bloco de
 * ataque. Com a bola mais recuada (goleiro com ela, tiro de meta) o bloco fica
 * como se ela estivesse aqui (26 m do próprio gol), para o time não se enfiar
 * na própria área.
 */
export const BOLA_MIN_BLOCO = 0.25;

/**
 * D26: limite de trás (x normalizado, 10,5 m do próprio gol) para quem o desenho
 * põe atrás da âncora: se o deslocamento os levaria para trás disso, a parte de
 * trás do bloco é comprimida entre este limite e a bola, mantendo a ordem.
 */
export const FUNDO_BLOCO = 0.1;

/**
 * D26: limite da frente (x normalizado, 96,6 m) para quem o desenho põe à
 * frente da âncora: a parte da frente do bloco é comprimida entre a bola e este
 * limite quando o deslocamento passaria dele.
 */
export const TOPO_BLOCO = 0.92;

/** Funções que formam a linha defensiva. */
export const FUNCOES_LINHA = Object.freeze(['zagueiro', 'lateral']);

/** Grande área do próprio time, normalizada (o goleiro não sai dela). */
const AREA = Object.freeze({
  xMax: CAMPO.areaGrandeProfundidade / CAMPO.comprimento,
  yMin: (CAMPO.largura - CAMPO.areaGrandeLargura) / 2 / CAMPO.largura,
  yMax: (CAMPO.largura + CAMPO.areaGrandeLargura) / 2 / CAMPO.largura,
});

/**
 * Memória vazia: ninguém teve a bola ainda.
 * @returns {MemoriaFases}
 */
export function criarMemoriaFases() {
  return { ultimaPosse: null, perdeu: { casa: -Infinity, visitante: -Infinity } };
}

/**
 * Atualiza a memória com a posse atual (muta no lugar). Bola solta (`posse`
 * `null`) não muda nada: quem teve a bola por último continua sendo o dono da fase.
 * @param {MemoriaFases} memoria
 * @param {Lado | null} posse
 * @param {number} t s
 */
export function atualizarMemoriaFases(memoria, posse, t) {
  if (posse === null || posse === memoria.ultimaPosse) return;
  if (memoria.ultimaPosse !== null) memoria.perdeu[memoria.ultimaPosse] = t;
  memoria.ultimaPosse = posse;
}

/**
 * Fase em que o time se posiciona no instante `t`.
 * @param {MemoriaFases} memoria
 * @param {Lado} time
 * @param {number} t s
 * @returns {Fase}
 */
export function faseDoTime(memoria, time, t) {
  if (memoria.ultimaPosse === null) return 'transicao';
  if (memoria.ultimaPosse === time) return 'ataque';
  return t - memoria.perdeu[time] < DURACAO_TRANSICAO ? 'transicao' : 'defesa';
}

/**
 * Fator de abertura em y para o parâmetro `largura` (0-1).
 * @param {number} largura
 */
export function fatorLargura(largura) {
  return LARGURA_MIN + (LARGURA_MAX - LARGURA_MIN) * largura;
}

/**
 * Teto (x normalizado, atacando para a direita) do deslize da linha defensiva
 * na defesa para o parâmetro `alturaLinha` (0-1): `alturaLinha · 105 m` do
 * próprio gol. Vale só para o deslize: o teto efetivo de cada jogador é
 * {@link tetoLinha} (D16).
 * @param {number} alturaLinha
 */
export function xLinha(alturaLinha) {
  return limitar(alturaLinha, 0, 1);
}

/**
 * Teto efetivo (x normalizado) de um jogador da linha defensiva na defesa (D16):
 * o maior entre a foto de defesa e {@link xLinha}. O deslize para a bola não
 * passa dele, e a foto desenhada nunca é puxada para trás.
 * @param {number} fotoX x da foto de defesa (0-1)
 * @param {number} alturaLinha
 */
export function tetoLinha(fotoX, alturaLinha) {
  return Math.max(fotoX, xLinha(alturaLinha));
}

/**
 * Quem forma a linha defensiva: zagueiros e laterais; sem nenhum, o jogador de
 * linha mais recuado na foto de defesa (empate: menor id).
 * @param {Esquema} esquema
 * @returns {Set<number>} ids
 */
export function linhaDefensiva(esquema) {
  const linha = esquema.jogadores.filter((j) => FUNCOES_LINHA.includes(j.funcao));
  if (linha.length > 0) return new Set(linha.map((j) => j.id));
  const deLinha = esquema.jogadores
    .filter((j) => j.funcao !== 'goleiro')
    .sort((a, b) => a.posicoes.defesa.x - b.posicoes.defesa.x || a.id - b.id);
  return new Set(deLinha.length > 0 ? [deLinha[0].id] : []);
}

/**
 * Âncora do bloco de ataque (D26): o jogador desenhado mais recuado (foto de
 * ataque) do primeiro grupo de {@link FUNCOES_ANCORA} presente no esquema; sem
 * nenhum, o jogador de linha mais recuado fora da linha defensiva; sem esse, o
 * jogador de linha mais recuado. Empate: menor id. `null` só sem jogador de linha.
 * @param {Esquema} esquema
 * @returns {JogadorEsquema | null}
 */
export function ancoraAtaque(esquema) {
  const deLinha = esquema.jogadores.filter((j) => j.funcao !== 'goleiro');
  const linha = linhaDefensiva(esquema);
  const grupos = [
    ...FUNCOES_ANCORA.map((funcoes) => deLinha.filter((j) => funcoes.includes(j.funcao))),
    deLinha.filter((j) => !linha.has(j.id)),
    deLinha,
  ];
  const grupo = grupos.find((g) => g.length > 0);
  if (!grupo) return null;
  return grupo.reduce((m, j) =>
    j.posicoes.ataque.x < m.posicoes.ataque.x || (j.posicoes.ataque.x === m.posicoes.ataque.x && j.id < m.id) ? j : m,
  );
}

/**
 * Foto de ataque relativa à bola (D26): x de cada jogador de linha com o bloco
 * deslocado para que a âncora fique na altura `bolaX` da bola (normalizada, do
 * próprio time). Quem o desenho põe à frente da âncora fica à frente da bola
 * pela mesma distância, e quem põe atrás fica atrás; a ordem em x se mantém.
 * Limites: a bola de referência não fica abaixo de {@link BOLA_MIN_BLOCO}; a
 * parte de trás é comprimida para não passar de {@link FUNDO_BLOCO} e a da
 * frente para não passar de {@link TOPO_BLOCO}. O goleiro não entra (fica na foto).
 * @param {Esquema} esquema
 * @param {number} bolaX x normalizado da bola (0-1, do próprio time)
 * @returns {Map<number, number>} id do esquema → x normalizado da foto deslocada
 */
export function fotoAtaqueNaBola(esquema, bolaX) {
  /** @type {Map<number, number>} */
  const xs = new Map();
  const ancora = ancoraAtaque(esquema);
  const deLinha = esquema.jogadores.filter((j) => j.funcao !== 'goleiro');
  if (!ancora) return xs;
  const a = ancora.posicoes.ataque.x;
  const ref = Math.max(limitar(bolaX, 0, 1), BOLA_MIN_BLOCO);
  let atrasMax = 0;
  let frenteMax = 0;
  for (const j of deLinha) {
    const d = j.posicoes.ataque.x - a;
    if (d < atrasMax) atrasMax = d;
    if (d > frenteMax) frenteMax = d;
  }
  // Fatores de compressão (1 = só desloca) de cada lado da âncora.
  const sAtras = atrasMax < 0 && ref + atrasMax < FUNDO_BLOCO ? Math.max(0, ref - FUNDO_BLOCO) / -atrasMax : 1;
  const sFrente = frenteMax > 0 && ref + frenteMax > TOPO_BLOCO ? Math.max(0, TOPO_BLOCO - ref) / frenteMax : 1;
  for (const j of deLinha) {
    const d = j.posicoes.ataque.x - a;
    xs.set(j.id, ref + d * (d < 0 ? sAtras : sFrente));
  }
  return xs;
}

/**
 * Posições-alvo de todos os jogadores do time, em metros.
 * @param {Esquema} esquema
 * @param {Lado} time
 * @param {Fase} fase
 * @param {Ponto} bola posição da bola em metros
 * @returns {Map<number, Ponto>} id do esquema → alvo em metros
 */
export function alvosDoTime(esquema, time, fase, bola) {
  const { compactacao, largura, alturaLinha } = esquema.time;
  const k = compactacao * DESLIZE;
  const fL = fatorLargura(largura);
  const b = deMetros(
    limitarAoCampoMetros(bola),
    time,
  );

  const linha = linhaDefensiva(esquema);
  // D26: no ataque a foto é relativa à bola; na transição e na defesa, não.
  const noAtaque = fase === 'ataque' ? fotoAtaqueNaBola(esquema, b.x) : null;

  /** @type {Map<number, Ponto>} */
  const alvos = new Map();
  for (const j of esquema.jogadores) {
    const foto = j.posicoes[fase];
    const goleiro = j.funcao === 'goleiro';
    let x = noAtaque?.get(j.id) ?? foto.x;
    let y = foto.y;
    if (!goleiro) y = 0.5 + (y - 0.5) * fL;
    x += k * (b.x - x);
    y += k * (b.y - y);
    if (goleiro) {
      x = limitar(x, 0, AREA.xMax);
      y = limitar(y, AREA.yMin, AREA.yMax);
    } else {
      if (fase === 'defesa' && linha.has(j.id)) x = Math.min(x, tetoLinha(foto.x, alturaLinha));
      x = limitar(x, 0, 1);
      y = limitar(y, 0, 1);
    }
    const m = paraMetros({ x, y }, time);
    alvos.set(j.id, limitarAoCampoMetros(m));
  }
  return alvos;
}
