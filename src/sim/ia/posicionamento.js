// @ts-check

import { CAMPO } from '../../nucleo/campo.js';
import { deMetros, paraMetros } from '../../nucleo/esquema.js';
import { limitar, limitarAoCampoMetros } from '../../nucleo/util.js';
import { xAtaque } from '../regras.js';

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
 *    D16): `alturaLinha` não desloca o bloco;
 * 2. largura: a abertura em y em torno do meio (0,5) é multiplicada por
 *    {@link fatorLargura} (largura 0,5 = foto como desenhada);
 * 3. deslize: o alvo anda a fração `compactacao · DESLIZE` do caminho até a bola,
 *    em x e em y (o bloco segue a bola e encolhe em volta dela);
 * 4. teto do deslize da linha (só na defesa, D16): `alturaLinha` limita só o
 *    quanto a linha defensiva sobe deslizando para a bola,
 *    `x = min(x_deslizado, max(foto.x, xLinha))` com {@link xLinha} =
 *    `alturaLinha` (`alturaLinha · 105 m` do próprio gol). A linha desenhada
 *    nunca é puxada para trás pelo teto (alturaLinha 0 não põe a linha no gol);
 * 5. atrás da linha da bola (só na defesa, D31): o alvo de cada jogador de linha
 *    fica entre a bola e o próprio gol, `x <= x_bola − {@link RECUO_BOLA}` m
 *    (no referencial do time), mas o recuo nunca leva o alvo a menos de
 *    {@link PISO_RECUO} m da própria linha de fundo (D32; um alvo que já estava
 *    mais perto do gol não muda). Só vale com a bola rolando (fase de jogo
 *    `jogo`, D32): a simulação desliga a regra nas bolas paradas. Ficam fora
 *    os {@link jogadoresDeSaida} (até
 *    {@link quantosDeSaida} atacantes e pontas que ficam para a saída). O teto
 *    da linha (passo 4) continua; vale o menor dos dois. Quem pressiona e o
 *    marcador individual (B6) têm ordem própria e não usam este alvo; o alvo da
 *    marcação por zona e da cobertura recebe a mesma regra na simulação
 *    ({@link alvoAtrasDaBola}), as duas pelo predicado único {@link recuaAtrasDaBola};
 * 6. limite: jogador de linha dentro do campo, goleiro dentro da própria grande área.
 *
 * Fora de {@link alvosDoTime}, a simulação ainda segura quem ataca sem a bola antes da
 * linha de impedimento (D38, B40): {@link linhaDeImpedimento}, {@link alvoAteALinha} e {@link alvoDeVolta}, depois
 * do alvo da linha de passe (B30) e do ataque à área (B39).
 *
 * O goleiro só usa os passos 1, 3 e 6 (a posição dele de verdade entra com B9).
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

/** D31: distância (m) mínima entre o alvo de quem defende e a bola, rumo ao próprio gol. */
export const RECUO_BOLA = 2;

/** D32: o recuo da D31 nunca leva o alvo a menos desta distância (m) da própria linha de fundo (linha da pequena área). */
export const PISO_RECUO = CAMPO.areaPequenaProfundidade;

/** D31: funções que podem ficar à frente da bola para a saída (na ordem de preferência). */
export const FUNCOES_SAIDA = Object.freeze(['atacante', 'ponta']);

/** D31: N máximo de jogadores de saída (com compactação 0 e alturaLinha 1). */
export const SAIDA_MAX = 3;

/** D38: folga (m) entre o alvo de quem ataca sem a bola e a linha de impedimento. */
export const FOLGA_IMPEDIMENTO = 0.5;

/**
 * D38: quem está além do limite da linha de impedimento volta correndo para um ponto {@link RECUO_VOLTA} m atrás do
 * alvo limitado, sem frear na chegada (passagem, D12): com a frenagem de chegada o jogador pararia ainda impedido.
 */
export const RECUO_VOLTA = 6;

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
 * D31: quantos jogadores ficam à frente da bola para a saída na defesa:
 * `N = min(round(3·s), nAtacantes)`, com `s = ((1 − compactacao) + alturaLinha) / 2`.
 * Compactação alta e linha baixa → 0 ou 1; compactação baixa e linha alta → 2 ou 3.
 * @param {number} compactacao `time.compactacao` (0-1)
 * @param {number} alturaLinha `time.alturaLinha` (0-1)
 * @param {number} nAtacantes quantos atacantes e pontas o time tem
 * @returns {number}
 */
export function quantosDeSaida(compactacao, alturaLinha, nAtacantes) {
  const s = (1 - limitar(compactacao, 0, 1) + limitar(alturaLinha, 0, 1)) / 2;
  return Math.max(0, Math.min(Math.round(SAIDA_MAX * s), nAtacantes));
}

/**
 * D31: quem fica à frente da bola para a saída na defesa: os
 * {@link quantosDeSaida} mais adiantados no desenho (foto de defesa) entre
 * atacantes e pontas, atacantes primeiro (empate: menor id).
 * @param {Esquema} esquema
 * @returns {Set<number>} ids
 */
export function jogadoresDeSaida(esquema) {
  const candidatos = esquema.jogadores
    .filter((j) => FUNCOES_SAIDA.includes(j.funcao))
    .sort(
      (a, b) =>
        FUNCOES_SAIDA.indexOf(a.funcao) - FUNCOES_SAIDA.indexOf(b.funcao) ||
        b.posicoes.defesa.x - a.posicoes.defesa.x ||
        a.id - b.id,
    );
  const n = quantosDeSaida(esquema.time.compactacao, esquema.time.alturaLinha, candidatos.length);
  return new Set(candidatos.slice(0, n).map((j) => j.id));
}

/**
 * D31 e D32: até onde (m, medido da própria linha de fundo) o alvo de quem
 * defende pode ir com a bola a `xBola` m da própria linha de fundo:
 * `max(xBola − RECUO_BOLA, PISO_RECUO)`.
 * @param {number} xBola m, no referencial do time
 * @returns {number}
 */
export function limiteAtrasDaBola(xBola) {
  return Math.max(xBola - RECUO_BOLA, PISO_RECUO);
}

/**
 * D31: o alvo (metros) levado para trás da linha da bola, se estiver à frente
 * dela: no referencial do time, `x <= max(x_bola − {@link RECUO_BOLA},
 * {@link PISO_RECUO})` ({@link limiteAtrasDaBola}; a casa defende x = 0, o
 * visitante x = 105). Só o x muda; o resultado fica no campo.
 * @param {Ponto} alvo m
 * @param {Ponto} bola m
 * @param {Lado} time
 * @returns {Ponto}
 */
export function alvoAtrasDaBola(alvo, bola, time) {
  const b = limitarAoCampoMetros(bola);
  const x =
    time === 'casa'
      ? Math.min(alvo.x, limiteAtrasDaBola(b.x))
      : Math.max(alvo.x, CAMPO.comprimento - limiteAtrasDaBola(CAMPO.comprimento - b.x));
  return limitarAoCampoMetros({ x, y: alvo.y });
}

/**
 * D31 e D32: o predicado único da regra do recuo atrás da bola: este jogador
 * tem o alvo levado para trás da linha da bola ({@link alvoAtrasDaBola})? Só na
 * defesa e com a bola rolando; ficam isentos quem pressiona o portador, o
 * marcador individual e os jogadores de saída. Quem chama (o posicionamento
 * básico e as ordens de marcação/cobertura da simulação) usa só este.
 * @param {object} p
 * @param {Fase} p.fase fase do time
 * @param {boolean} p.bolaRolando fase de jogo `jogo` (D32)
 * @param {number} p.id id do jogador no esquema
 * @param {ReadonlySet<number>} p.deSaida {@link jogadoresDeSaida} do esquema, calculado uma vez por quem chama
 * @param {string | null} [p.estado] estado da ordem de marcação, se houver (`pressionando` é isento)
 * @param {boolean} [p.individual] marcação individual (isenta, D21)
 * @returns {boolean}
 */
export function recuaAtrasDaBola({ fase, bolaRolando, id, deSaida, estado = null, individual = false }) {
  return fase === 'defesa' && bolaRolando && estado !== 'pressionando' && !individual && !deSaida.has(id);
}

/**
 * D38: a linha de impedimento de quem ataca, no eixo de ataque do time (m, 0 no próprio gol): a mais adiantada entre
 * o penúltimo adversário (o goleiro conta), a bola e o meio-campo. É o limite de `estaImpedido` (regras.js).
 * Com menos de 2 adversários não há impedimento: `Infinity`.
 * @param {Lado} time o time que ataca
 * @param {{ x: number }} bola
 * @param {ReadonlyArray<{ x: number }>} adversarios os 11 adversários (com o goleiro)
 * @returns {number}
 */
export function linhaDeImpedimento(time, bola, adversarios) {
  if (adversarios.length < 2) return Infinity;
  const a = adversarios.map((j) => xAtaque(time, j.x)).sort((p, q) => q - p);
  return Math.max(a[1], xAtaque(time, bola.x), CAMPO.comprimento / 2);
}

/**
 * D38: o alvo (m) de quem ataca sem a bola, levado para {@link FOLGA_IMPEDIMENTO} m antes da linha de impedimento se
 * estiver além dela. Alvo no próprio campo, ou já antes da folga, não muda. Só o x muda.
 * @param {Ponto} alvo m
 * @param {Lado} time o time que ataca
 * @param {number} linha {@link linhaDeImpedimento}
 * @returns {Ponto}
 */
export function alvoAteALinha(alvo, time, linha) {
  const r = xAtaque(time, alvo.x);
  const limite = linha - FOLGA_IMPEDIMENTO;
  if (r <= CAMPO.comprimento / 2 || r <= limite) return alvo;
  return { x: time === 'casa' ? limite : CAMPO.comprimento - limite, y: alvo.y };
}

/**
 * D38: para onde corre, sem frear (passagem), quem está além do limite da linha de impedimento (`linha − FOLGA_IMPEDIMENTO`):
 * {@link RECUO_VOLTA} m atrás do alvo limitado ({@link alvoAteALinha}), com o y do alvo. `null` se ele está antes do
 * limite ou no próprio campo (até o meio-campo): segue o alvo normal.
 * @param {Ponto} corpo m, posição do jogador
 * @param {Ponto} alvo m, o alvo já limitado por {@link alvoAteALinha}
 * @param {Lado} time o time que ataca
 * @param {number} linha {@link linhaDeImpedimento}
 * @returns {Ponto | null}
 */
export function alvoDeVolta(corpo, alvo, time, linha) {
  const r = xAtaque(time, corpo.x);
  if (r <= CAMPO.comprimento / 2 || r <= linha - FOLGA_IMPEDIMENTO) return null;
  const rx = Math.min(xAtaque(time, alvo.x), linha - FOLGA_IMPEDIMENTO) - RECUO_VOLTA;
  return { x: time === 'casa' ? rx : CAMPO.comprimento - rx, y: alvo.y };
}

/**
 * Posições-alvo de todos os jogadores do time, em metros.
 * @param {Esquema} esquema
 * @param {Lado} time
 * @param {Fase} fase
 * @param {Ponto} bola posição da bola em metros
 * @param {boolean} bolaRolando D32: a D31 (atrás da linha da bola) só vale com a bola rolando (fase de jogo `jogo`)
 * @param {ReadonlySet<number>} deSaida D31: {@link jogadoresDeSaida} do esquema, calculado uma vez por quem chama
 * @returns {Map<number, Ponto>} id do esquema → alvo em metros
 */
export function alvosDoTime(esquema, time, fase, bola, bolaRolando, deSaida) {
  const { compactacao, largura, alturaLinha } = esquema.time;
  const k = compactacao * DESLIZE;
  const fL = fatorLargura(largura);
  const b = deMetros(
    limitarAoCampoMetros(bola),
    time,
  );

  const linha = linhaDefensiva(esquema);

  /** @type {Map<number, Ponto>} */
  const alvos = new Map();
  for (const j of esquema.jogadores) {
    const foto = j.posicoes[fase];
    const goleiro = j.funcao === 'goleiro';
    let x = foto.x;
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
    let m = limitarAoCampoMetros(paraMetros({ x, y }, time));
    if (!goleiro && recuaAtrasDaBola({ fase, bolaRolando, id: j.id, deSaida })) m = alvoAtrasDaBola(m, bola, time);
    alvos.set(j.id, m);
  }
  return alvos;
}
