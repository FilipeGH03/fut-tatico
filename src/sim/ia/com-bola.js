// @ts-check

import { BOLA, CAMPO, JOGADOR, TEMPO, TOQUES } from '../../nucleo/campo.js';
import { distanciaParadaBola, tempoBola, tempoChegada } from '../../nucleo/cinematica.js';
import { limitar, limitar01, limitarAoCampoMetros } from '../../nucleo/util.js';
import { ARRASTO_K as K, criarBola, lancar, passoBola } from '../bola.js';
import { estaImpedido, xAtaque } from '../regras.js';
import { bonusConducao, bonusPasse } from './progressao.js';
import { ANTECIPACAO_PROFUNDIDADE, pontoAdiantado } from './quebra-linha.js';

/**
 * IA com a bola (B8): passe por pontuação, condução e chute. Funções puras: quem
 * guarda o estado (dono da bola, eventos) e dá o toque é a simulação. Sem DOM,
 * sem relógio; a aleatoriedade do erro de execução vem do gerador com seed
 * passado por quem chama.
 *
 * Decisão do portador ({@link decidirComBola}), nesta ordem:
 * 1. Chute: perto da área ({@link distanciaChute}) e com ângulo para o gol
 *    ({@link ANGULO_MIN_CHUTE}). O goleiro não chuta.
 * 2. Passe: cada companheiro recebe uma pontuação ({@link pontuarPasses}, IDEIA 4.4):
 *    `BASE + PESO_SETA·peso da seta + PESO_ESTILO·estilo do toque + progressão
 *    − PESO_RISCO·risco − distância excessiva (− penalidade do passe pelo alto)
 *    − penalidade de recuo perto do próprio gol − risco de gol contra
 *    − penalidade de bola sem perseguidor` (B13).
 *    O risco vem da cinemática do contrato 1.6 (a mesma conta do pitch control):
 *    o tempo do adversário até pontos da linha do passe (`tempoChegada`) contra o
 *    tempo da bola (`tempoBola`, ou o tempo de voo no passe pelo alto). Companheiro
 *    impedido fica de fora. Passa para o melhor se a pontuação superar
 *    {@link LIMIAR_PASSE} (o goleiro passa sempre para o melhor).
 * 3. Condução: sem passe acima do limiar, conduz {@link PASSO_CONDUCAO} m para o
 *    espaço livre ({@link alvoDeConducao}), avançando e se afastando do adversário mais
 *    próximo; as direções são avaliadas até {@link HORIZONTE_CONDUCAO} m (B29, D28). A simulação
 *    já põe o portador de linha nessa direção enquanto ele olha o jogo ({@link TEMPO_MIN_POSSE}),
 *    em vez de esperar parado a primeira decisão.
 *    Canto sem saída (B20): se o portador já parou ({@link VELOCIDADE_PARADO}) e a condução não leva
 *    a lugar nenhum (o melhor alvo fica a menos de {@link DESLOC_MIN_CONDUCAO} m dele, como na quina
 *    do campo) e há passe possível, ele passa para o melhor mesmo abaixo do limiar (recua ou cruza)
 *    em vez de ficar parado com a bola; sem passe possível, conduz na direção que mais o tira do canto.
 *    Portador parado (B20): se a simulação avisa que ele está há {@link TEMPO_PARADO_MAX} s
 *    sem se mover ({@link VELOCIDADE_PARADO}), por qualquer motivo (companheiro na frente,
 *    marcador, linha), ele também passa para o melhor.
 *
 * O toque ({@link escolherToque}) segue a tabela do IDEIA.md (`TOQUES` de
 * `campo.js`): passe curto rasteiro até {@link DIST_LANCAMENTO} m, lançamento
 * acima disso, cruzamento da ponta para dentro da grande área. Velocidade e
 * ângulo saem sempre dentro da faixa da tabela, mesmo com o erro de execução
 * ({@link executarToque}), que cresce com a pressão do marcador e com a
 * distância e cai com o atributo (`passe` ou `finalizacao`).
 *
 * @typedef {import('../../nucleo/aleatorio.js').Aleatorio} Aleatorio
 * @typedef {import('../../nucleo/esquema.js').JogadorEsquema} JogadorEsquema
 * @typedef {import('../../nucleo/esquema.js').Ponto} Ponto
 * @typedef {'casa' | 'visitante'} Time
 * @typedef {'passeCurto' | 'lancamento' | 'cruzamento' | 'chute'} Toque
 *
 * @typedef {object} JogadorIA
 * @property {string} id `"casa-8"`
 * @property {number} num id do esquema (1-11)
 * @property {string} funcao
 * @property {number} x m
 * @property {number} y m
 * @property {number} vx m/s
 * @property {number} vy m/s
 * @property {number} velMax m/s
 * @property {number} aceleracao m/s²
 *
 * @typedef {object} EntradaComBola
 * @property {Time} time time do portador
 * @property {JogadorIA} portador
 * @property {JogadorEsquema} esquema jogador do esquema do portador (setas, estilo, atributos)
 * @property {ReadonlyArray<JogadorIA>} companheiros sem o portador
 * @property {ReadonlyArray<JogadorIA>} adversarios os 11, com o goleiro
 * @property {boolean} [semProgresso] B20: o portador está parado com a bola há {@link TEMPO_PARADO_MAX} s;
 *   passa para o melhor companheiro mesmo abaixo do limiar (chute perto do gol continua valendo)
 * @property {boolean} [passeObrigatorio] saída de bola (B16): o primeiro toque é um passe para o melhor
 *   companheiro, sem chute nem condução (como o goleiro)
 * @property {number} [progressao] B42 (D40): `time.progressao` (0-1, padrão 0); o passe que ganha terreno e o passo da
 *   condução que avança ganham bônus proporcional a ela ({@link bonusPasse}, {@link bonusConducao}); com 0 nada muda
 * @property {{ id: string, destino: Ponto }} [corrida] B41 (D39): o companheiro que corre para quebrar a linha de
 *   impedimento e o ponto de trás da linha para onde ele corre; o passe para ele mira o ponto adiante da corrida
 *   ({@link miraEmProfundidade}) e ganha {@link BONUS_PROFUNDIDADE}
 *
 * @typedef {object} OpcaoPasse
 * @property {string} para id do companheiro
 * @property {number} num id do esquema do companheiro
 * @property {Exclude<Toque, 'chute'>} toque
 * @property {Ponto} alvo mira, metros (já com a antecipação do movimento do companheiro)
 * @property {number} distancia m
 * @property {number} risco 0-1
 * @property {number} pontuacao
 *
 * @typedef {{ tipo: 'passe', opcao: OpcaoPasse }
 *   | { tipo: 'chute', alvo: Ponto, distancia: number }
 *   | { tipo: 'conduzir', alvo: Ponto }} Decisao
 *
 * @typedef {object} Execucao
 * @property {number} velocidade m/s
 * @property {number} angulo graus acima do chão
 * @property {number} direcao rad no plano (0 = +x)
 */

/** Tempo (s) mínimo com a bola antes de passar ou chutar (domínio e olhada). */
export const TEMPO_MIN_POSSE = 0.3;

/** Portador parado (B20): abaixo desta velocidade (m/s) ele não está progredindo com a bola. */
export const VELOCIDADE_PARADO = 0.5;
/** Portador parado (B20): depois deste tempo (s) parado com a bola ele passa para o melhor, mesmo abaixo do limiar. */
export const TEMPO_PARADO_MAX = 1.5;

/** Pontuação mínima do melhor passe para passar (abaixo, conduz). */
export const LIMIAR_PASSE = 0.4;

/** Pontuação de partida de todo passe. */
export const BASE_PASSE = 0.5;
/** Pontos por unidade de peso da seta do técnico (peso 1 a 3; sem seta, 0). */
export const PESO_SETA = 0.3;
/** Pontos pelo estilo do jogador no toque (estilo 0-1). */
export const PESO_ESTILO = 0.3;
/** Pontos por metro de avanço rumo ao gol adversário (limitado a ±{@link PROGRESSAO_MAX} m). */
export const PESO_PROGRESSAO = 0.025;
export const PROGRESSAO_MAX = 30;
/** Pontos tirados pelo risco de interceptação (risco 0-1). */
export const PESO_RISCO = 1.2;
/** Pontos tirados por metro além da distância ideal do toque. */
export const PESO_DISTANCIA = 0.05;
/** Distância ideal (m) de cada toque de passe (no alto, perto do maior alcance da tabela: ~39 m no lançamento, ~32 m no cruzamento). */
export const DIST_IDEAL = Object.freeze({ passeCurto: 25, lancamento: 38, cruzamento: 32 });
/** Pontos tirados do passe pelo alto (menos preciso que o rasteiro). */
export const PENALIDADE_AEREO = 0.15;
/**
 * Cruzamento (B39, D35): quem chega pelo lado do último terço com companheiro na grande área cruza mais. O cruzamento
 * ganha {@link BONUS_CRUZAMENTO} pontos e o risco de interceptação pesa {@link PESO_RISCO_CRUZAMENTO} em vez de
 * {@link PESO_RISCO}: a área é sempre disputada, o risco medido no ponto de queda já é alto e o ataque cruza assim mesmo.
 */
export const BONUS_CRUZAMENTO = 0.35;
export const PESO_RISCO_CRUZAMENTO = 0.5;

/** Faixa (m) do próprio gol em que o recuo é punido (medida a partir da linha de fundo, no destino do passe). */
export const ZONA_RECUO = 25;
/** Pontos por unidade de recuo (recuo/{@link PROGRESSAO_MAX}, 0-1) dentro de {@link ZONA_RECUO}, além da progressão negativa. */
export const PESO_RECUO = 0.6;
/** Gol contra: abertura (rad) do cone de erro de direção em torno da mira, raios testados e folga (m) além dos postes. */
export const ABERTURA_GOL_CONTRA = 0.2;
export const RAIOS_GOL_CONTRA = 5;
export const FOLGA_GOL_CONTRA = 1;
/** Pontos tirados do passe cuja bola, sem ninguém tocar, entra no próprio gol (proporção dos raios do cone que entram). */
export const PESO_GOL_CONTRA = 3;
/** Reação (s) do destinatário que vai na bola, a folga (s) de atraso tolerada e a escala (s) em que a penalidade chega ao máximo. */
export const REACAO_RECEPTOR = 0.3;
export const FOLGA_PERSEGUIDOR = 0.5;
export const ESCALA_PERSEGUIDOR = 1;
/** Pontos tirados do passe cuja bola o destinatário não alcança (sem perseguidor). */
export const PESO_SEM_PERSEGUIDOR = 1.2;

/** Reação (s) do adversário na conta do risco do passe (ele está olhando a bola). */
export const REACAO_RISCO = 0.3;
/** Escala (s) da logística do risco: risco = 1/(1 + exp((tAdversário − tBola)/ESCALA_RISCO)). */
export const ESCALA_RISCO = 0.25;
/** Pontos da linha do passe rasteiro em que o risco é medido. */
export const AMOSTRAS_LINHA = 10;
/** Antecipação máxima (s) do movimento do companheiro na mira do passe. */
export const ANTECIPACAO_MAX = 1;
/** Pontos a mais no passe em profundidade para quem corre para quebrar a linha de impedimento (B41, D39). */
export const BONUS_PROFUNDIDADE = 0;
/** Quantas vezes a mira do passe em profundidade refaz a conta do tempo da bola (B41). */
export const ITERACOES_PROFUNDIDADE = 3;
/** Velocidade (m/s) com que o passe rasteiro deve chegar ao companheiro. */
export const VELOCIDADE_CHEGADA = 5;

/** A partir desta distância (m) o passe vai pelo alto (lançamento). */
export const DIST_LANCAMENTO = 30;
/** Cruzamento: portador no último terço (m do próprio gol) e aberto (m do meio em y). */
export const CRUZAMENTO_X_MIN = 70;
export const CRUZAMENTO_ABERTURA_MIN = 14;

/** Chute: distância máxima (m) ao centro do gol, com estilo `chute` 0 e o acréscimo com estilo 1. */
export const DIST_CHUTE_BASE = 20;
export const DIST_CHUTE_ESTILO = 10;
/** Ângulo mínimo (rad) entre os postes, visto do portador, para chutar. */
export const ANGULO_MIN_CHUTE = 0.25;
/** Altura (m) do centro da bola na linha do gol que a mira do chute procura. */
export const ALTURA_ALVO_CHUTE = 1;
/** Distância (m) do poste à mira do chute, dentro do gol. */
export const MARGEM_POSTE = 0.6;

/** Condução: comprimento (m) do passo, direções testadas (graus em relação ao ataque) e espaço máximo contado (m). */
export const PASSO_CONDUCAO = 5;
export const DIRECOES_CONDUCAO = Object.freeze([0, -30, 30, -60, 60, -90, 90]);
export const ESPACO_MAX = 8;
/**
 * Horizonte da condução (B29, D28): além do ponto do passo, a direção é avaliada até este alcance (m);
 * o adversário mais perto do trecho passo→horizonte pesa {@link PESO_HORIZONTE}. Quem tem um marcador
 * mais adiante na reta prefere a direção livre; {@link PESO_AFASTAR} premia afastar-se do adversário
 * mais próximo do portador (por passo, de -1 a 1), com peso que vai de 0 (a {@link ESPACO_MAX} m) ao cheio (encostado).
 */
export const HORIZONTE_CONDUCAO = 12;
export const PESO_HORIZONTE = 0.2;
export const PESO_AFASTAR = 3;
/** Distância (m) das linhas que o alvo da condução respeita. */
export const MARGEM_CONDUCAO = 1;
/** Deslocamento mínimo (m) do alvo da condução; abaixo disso o portador está sem saída (B20). */
export const DESLOC_MIN_CONDUCAO = 2;

/** Erro de execução: desvio-padrão da direção (rad), da velocidade (fração) e do ângulo vertical (graus) na base. */
export const ERRO_DIRECAO = 0.06;
export const ERRO_VELOCIDADE = 0.08;
export const ERRO_ANGULO = 3;
/** Quanto o erro cresce com a pressão 1 (multiplica 1 + isto). */
export const ERRO_PRESSAO = 1.5;
/** Distância (m) em que o erro dobra. */
export const ERRO_DIST_REF = 40;
/** Quanto o atributo 1 reduz o erro (fator 1 − isto·atributo). */
export const ERRO_ATRIBUTO = 0.75;
/** Pressão do marcador: 1 com o adversário encostado (0,8 m), 0 a partir deste raio (m). */
export const RAIO_PRESSAO = 5;

/** Distância mínima entre dois corpos encostados (m). */
const ENCOSTADO = 2 * JOGADOR.raioCorpo;
/** Passos de física (TEMPO.dtFisica) no máximo nas previsões de voo (6 s). */
const MAX_PASSOS_VOO = Math.round(6 / TEMPO.dtFisica);

/**
 * Centro do gol que o time ataca (metros).
 * @param {Time} time
 * @returns {Ponto}
 */
export function golAdversario(time) {
  return { x: time === 'casa' ? CAMPO.comprimento : 0, y: CAMPO.largura / 2 };
}

/**
 * Pressão do marcador sobre o portador (0-1): 1 com o adversário mais próximo
 * encostado (0,8 m), caindo em linha reta até 0 em {@link RAIO_PRESSAO} m.
 * @param {Ponto} portador
 * @param {ReadonlyArray<Ponto>} adversarios
 * @returns {number}
 */
export function pressaoSobre(portador, adversarios) {
  let d = Infinity;
  for (const a of adversarios) d = Math.min(d, Math.hypot(a.x - portador.x, a.y - portador.y));
  return limitar01((RAIO_PRESSAO - d) / (RAIO_PRESSAO - ENCOSTADO));
}

/**
 * Desvios-padrão do erro de execução. Crescem com a pressão do marcador e com a
 * distância do toque e caem com o atributo (`passe` no passe, `finalizacao` no chute).
 * @param {{ atributo: number, pressao: number, distancia: number }} p
 * @returns {{ direcao: number, velocidade: number, angulo: number }} rad, fração da velocidade, graus
 */
export function desvioExecucao({ atributo, pressao, distancia }) {
  const f =
    (1 - ERRO_ATRIBUTO * limitar01(atributo)) *
    (1 + ERRO_PRESSAO * limitar01(pressao)) *
    (1 + Math.max(0, distancia) / ERRO_DIST_REF);
  return { direcao: ERRO_DIRECAO * f, velocidade: ERRO_VELOCIDADE * f, angulo: ERRO_ANGULO * f };
}

/**
 * Velocidade de saída (m/s) do passe rasteiro para a bola chegar a `distancia`
 * com {@link VELOCIDADE_CHEGADA} m/s (rolagem + arrasto, D10), dentro da faixa
 * do passe curto.
 * @param {number} distancia m
 * @returns {number}
 */
export function velocidadePasseRasteiro(distancia) {
  const c = BOLA.rolagem;
  const va = VELOCIDADE_CHEGADA;
  const v0 = Math.sqrt(Math.max(0, ((c + K * va * va) * Math.exp(2 * K * Math.max(0, distancia)) - c) / K));
  const [min, max] = TOQUES.passeCurto.velocidade;
  return limitar(v0, min, max);
}

/**
 * Voa a bola do chão com a velocidade e o ângulo dados (mesma física de
 * `passoBola`) até ela tocar o chão a primeira vez.
 * @param {number} velocidade
 * @param {number} angulo graus
 * @returns {{ alcance: number, tempo: number }} m e s até o primeiro quique
 */
function voo(velocidade, angulo) {
  const b = criarBola();
  lancar(b, velocidade, angulo, 0);
  for (let i = 1; i <= MAX_PASSOS_VOO; i++) {
    passoBola(b);
    if (b.quiques > 0 || b.vz === 0) return { alcance: b.x, tempo: i * TEMPO.dtFisica };
  }
  return { alcance: b.x, tempo: MAX_PASSOS_VOO * TEMPO.dtFisica };
}

/** @type {Map<string, ReadonlyArray<{ velocidade: number, angulo: number, alcance: number, tempo: number }>>} */
const tabelasAereas = new Map();

/**
 * Alcance do primeiro quique para cada combinação (ângulo inteiro, velocidade
 * de 0,5 em 0,5 m/s) da faixa do toque. Calculada uma vez por toque.
 * @param {'lancamento' | 'cruzamento'} toque
 */
function tabelaAerea(toque) {
  let t = tabelasAereas.get(toque);
  if (t) return t;
  const [vMin, vMax] = TOQUES[toque].velocidade;
  const [aMin, aMax] = TOQUES[toque].angulo;
  const linhas = [];
  for (let angulo = aMin; angulo <= aMax; angulo++) {
    for (let velocidade = vMin; velocidade <= vMax + 1e-9; velocidade += 0.5) {
      linhas.push({ velocidade, angulo, ...voo(velocidade, angulo) });
    }
  }
  t = Object.freeze(linhas);
  tabelasAereas.set(toque, t);
  return t;
}

/**
 * Velocidade e ângulo (dentro da faixa da tabela do IDEIA.md) do passe pelo alto
 * cujo primeiro quique fica mais perto de `distancia` (empate: o mais lento).
 * @param {'lancamento' | 'cruzamento'} toque
 * @param {number} distancia m
 * @returns {{ velocidade: number, angulo: number, alcance: number, tempo: number }}
 */
export function parametrosAereos(toque, distancia, angulo) {
  const linhas = tabelaAerea(toque).filter((l) => angulo === undefined || l.angulo === angulo);
  let melhor = linhas[0];
  for (const l of linhas) {
    const d = Math.abs(l.alcance - distancia) - Math.abs(melhor.alcance - distancia);
    if (d < -1e-9 || (Math.abs(d) <= 1e-9 && l.velocidade < melhor.velocidade)) melhor = l;
  }
  return melhor;
}

/**
 * Alcance máximo (m) do primeiro quique de um toque aéreo lançado no `angulo` dado (a maior velocidade da
 * faixa da tabela para esse ângulo).
 * @param {'lancamento' | 'cruzamento'} toque
 * @param {number} angulo graus, inteiro dentro da faixa do toque
 * @returns {number}
 */
export function alcanceMaximoAereo(toque, angulo) {
  let max = -Infinity;
  for (const l of tabelaAerea(toque)) if (l.angulo === angulo) max = Math.max(max, l.alcance);
  return max;
}

/**
 * Toque do passe de `origem` para `destino` (metros), pela tabela do IDEIA.md:
 * cruzamento da ponta do último terço para dentro da grande área adversária;
 * lançamento a partir de {@link DIST_LANCAMENTO} m; passe curto rasteiro abaixo disso.
 * @param {Time} time
 * @param {Ponto} origem
 * @param {Ponto} destino
 * @returns {Exclude<Toque, 'chute'>}
 */
export function escolherToque(time, origem, destino) {
  const meio = CAMPO.largura / 2;
  const d = Math.hypot(destino.x - origem.x, destino.y - origem.y);
  const naPonta = xAtaque(time, origem.x) >= CRUZAMENTO_X_MIN && Math.abs(origem.y - meio) >= CRUZAMENTO_ABERTURA_MIN;
  const naArea =
    xAtaque(time, destino.x) >= CAMPO.comprimento - CAMPO.areaGrandeProfundidade &&
    Math.abs(destino.y - meio) <= CAMPO.areaGrandeLargura / 2;
  if (naPonta && naArea) return 'cruzamento';
  if (d >= DIST_LANCAMENTO) return 'lancamento';
  return 'passeCurto';
}

/**
 * Risco (0-1) de um adversário chegar antes da bola: o maior, entre os
 * adversários e os pontos medidos, de 1/(1 + exp((tAdversário − tBola)/ESCALA_RISCO)).
 * No passe rasteiro mede {@link AMOSTRAS_LINHA} pontos da linha; no passe pelo
 * alto, só o ponto de queda, com o tempo de voo.
 * @param {Exclude<Toque, 'chute'>} toque
 * @param {Ponto} origem
 * @param {Ponto} alvo
 * @param {ReadonlyArray<JogadorIA>} adversarios
 * @returns {number}
 */
export function riscoDoPasse(toque, origem, alvo, adversarios) {
  const distancia = Math.hypot(alvo.x - origem.x, alvo.y - origem.y);
  /** @type {{ p: Ponto, t: number }[]} */
  const pontos = [];
  if (toque === 'passeCurto') {
    const v = velocidadePasseRasteiro(distancia);
    for (let k = 1; k <= AMOSTRAS_LINHA; k++) {
      const f = k / AMOSTRAS_LINHA;
      const p = { x: origem.x + (alvo.x - origem.x) * f, y: origem.y + (alvo.y - origem.y) * f };
      pontos.push({ p, t: tempoBola(origem, p, v) });
    }
  } else {
    pontos.push({ p: alvo, t: parametrosAereos(toque, distancia).tempo });
  }
  let risco = 0;
  for (const { p, t } of pontos) {
    if (!Number.isFinite(t)) return 1;
    for (const a of adversarios) {
      const r = 1 / (1 + Math.exp((tempoChegada(a, p, REACAO_RISCO) - t) / ESCALA_RISCO));
      if (r > risco) risco = r;
    }
  }
  return risco;
}

/**
 * Tempo (s) estimado da bola até `distancia` com o toque dado.
 * @param {Exclude<Toque, 'chute'>} toque
 * @param {Ponto} origem
 * @param {Ponto} alvo
 */
function tempoDoToque(toque, origem, alvo) {
  const d = Math.hypot(alvo.x - origem.x, alvo.y - origem.y);
  if (toque === 'passeCurto') {
    const t = tempoBola(origem, alvo, velocidadePasseRasteiro(d));
    return Number.isFinite(t) ? t : ANTECIPACAO_MAX;
  }
  return parametrosAereos(toque, d).tempo;
}

/**
 * Risco (0-1) de o passe virar gol contra: proporção dos {@link RAIOS_GOL_CONTRA}
 * raios do cone de erro de direção ({@link ABERTURA_GOL_CONTRA}) em torno da mira
 * que, seguindo até a bola parar sozinha (a mira mais a parada de uma bola que
 * chega a {@link VELOCIDADE_CHEGADA} m/s), cruzam a linha do próprio gol entre os
 * postes (mais {@link FOLGA_GOL_CONTRA} m de cada lado).
 * @param {Time} time
 * @param {Ponto} origem
 * @param {Ponto} alvo
 * @returns {number}
 */
export function riscoGolContra(time, origem, alvo) {
  const linhaX = time === 'casa' ? 0 : CAMPO.comprimento;
  const dx = linhaX - origem.x;
  const d = Math.hypot(alvo.x - origem.x, alvo.y - origem.y);
  if (d < 1e-9) return 0;
  const alcance = d + distanciaParadaBola(VELOCIDADE_CHEGADA);
  const base = Math.atan2(alvo.y - origem.y, alvo.x - origem.x);
  const meio = CAMPO.largura / 2;
  const meiaBoca = CAMPO.golLargura / 2 + FOLGA_GOL_CONTRA;
  let entram = 0;
  for (let k = 0; k < RAIOS_GOL_CONTRA; k++) {
    const ang = base + ABERTURA_GOL_CONTRA * (RAIOS_GOL_CONTRA === 1 ? 0 : (2 * k) / (RAIOS_GOL_CONTRA - 1) - 1);
    const cos = Math.cos(ang);
    // Já está na linha do gol (dx ~ 0): conta se a mira está na boca; senão o raio precisa ir para a linha.
    if (Math.abs(dx) < 1e-9) {
      if (Math.abs(origem.y - meio) <= meiaBoca) entram++;
      continue;
    }
    if (cos * dx <= 0) continue;
    const s = dx / cos;
    if (s > alcance) continue;
    if (Math.abs(origem.y + Math.sin(ang) * s - meio) <= meiaBoca) entram++;
  }
  return entram / RAIOS_GOL_CONTRA;
}

/**
 * Falta de perseguidor (0-1) do passe: quanto o destinatário chega depois da bola
 * à mira ({@link FOLGA_PERSEGUIDOR} s de tolerância; 1 com {@link ESCALA_PERSEGUIDOR} s
 * a mais). Só o destinatário vai na bola (D12): chegando tarde, a bola passa por ele.
 * @param {Exclude<Toque, 'chute'>} toque
 * @param {Ponto} origem
 * @param {Ponto} alvo
 * @param {JogadorIA} receptor
 * @returns {number}
 */
export function faltaPerseguidor(toque, origem, alvo, receptor) {
  const atraso = tempoChegada(receptor, alvo, REACAO_RECEPTOR) - tempoDoToque(toque, origem, alvo);
  return limitar01((atraso - FOLGA_PERSEGUIDOR) / ESCALA_PERSEGUIDOR);
}

/**
 * Mira do passe em profundidade (B41, D39): o ponto adiante da corrida de quem quebra a linha, onde ele estará
 * quando a bola chegar. O tempo da bola depende da própria mira, então a conta repete {@link ITERACOES_PROFUNDIDADE}
 * vezes; a antecipação vai até {@link ANTECIPACAO_PROFUNDIDADE} s (a do passe comum é {@link ANTECIPACAO_MAX}).
 * @param {Time} time
 * @param {Ponto} origem
 * @param {JogadorIA} corredor
 * @param {Ponto} destino ponto de trás da linha para onde ele corre
 * @returns {Ponto}
 */
export function miraEmProfundidade(time, origem, corredor, destino) {
  /** @type {Ponto} */
  let alvo = { x: corredor.x, y: corredor.y };
  for (let k = 0; k < ITERACOES_PROFUNDIDADE; k++) {
    const t = Math.min(tempoDoToque(escolherToque(time, origem, alvo), origem, alvo), ANTECIPACAO_PROFUNDIDADE);
    alvo = limitarAoCampoMetros(pontoAdiantado(corredor, destino, t));
  }
  return alvo;
}

/**
 * Pontuação de passe para cada companheiro não impedido (IDEIA 4.4), da maior
 * para a menor (empate: a ordem dos companheiros). A mira antecipa o movimento
 * do companheiro pelo tempo da bola (até {@link ANTECIPACAO_MAX} s); a de quem corre para quebrar
 * a linha de impedimento ({@link EntradaComBola.corrida}) vai ao ponto adiante da corrida
 * ({@link miraEmProfundidade}) e ganha {@link BONUS_PROFUNDIDADE}.
 * @param {EntradaComBola} entrada
 * @returns {OpcaoPasse[]}
 */
export function pontuarPasses({ time, portador, esquema, companheiros, adversarios, corrida, progressao = 0 }) {
  const origem = { x: portador.x, y: portador.y };
  /** @type {OpcaoPasse[]} */
  const opcoes = [];
  for (const c of companheiros) {
    if (c.id === portador.id) continue;
    if (estaImpedido(time, origem, c, adversarios)) continue;
    const correndo = corrida && corrida.id === c.id ? corrida : null;
    // Mira: onde o companheiro estará quando a bola chegar (uma iteração basta; na corrida em profundidade, várias).
    const t = Math.min(tempoDoToque(escolherToque(time, origem, c), origem, c), ANTECIPACAO_MAX);
    const alvo = correndo
      ? miraEmProfundidade(time, origem, c, correndo.destino)
      : limitarAoCampoMetros({ x: c.x + c.vx * t, y: c.y + c.vy * t });
    const toque = escolherToque(time, origem, alvo);
    const distancia = Math.hypot(alvo.x - origem.x, alvo.y - origem.y);
    const seta = esquema.passes.find((p) => p.para === c.num);
    const estilo = toque === 'passeCurto' ? esquema.estilo.passeCurto : esquema.estilo.lancamento;
    const avanco = limitar(xAtaque(time, alvo.x) - xAtaque(time, origem.x), -PROGRESSAO_MAX, PROGRESSAO_MAX);
    const risco = riscoDoPasse(toque, origem, alvo, adversarios);
    const recuo = limitar(xAtaque(time, origem.x) - xAtaque(time, alvo.x), 0, PROGRESSAO_MAX);
    const noRecuo = xAtaque(time, alvo.x) <= ZONA_RECUO ? (recuo / PROGRESSAO_MAX) : 0;
    const pontuacao =
      BASE_PASSE +
      PESO_SETA * (seta ? seta.peso : 0) +
      PESO_ESTILO * estilo +
      PESO_PROGRESSAO * avanco +
      bonusPasse(progressao, avanco) +
      (correndo ? BONUS_PROFUNDIDADE : 0) -
      (toque === 'cruzamento' ? PESO_RISCO_CRUZAMENTO : PESO_RISCO) * risco +
      (toque === 'cruzamento' ? BONUS_CRUZAMENTO : 0) -
      PESO_DISTANCIA * Math.max(0, distancia - DIST_IDEAL[toque]) -
      (toque === 'passeCurto' ? 0 : PENALIDADE_AEREO) -
      PESO_RECUO * noRecuo -
      PESO_GOL_CONTRA * riscoGolContra(time, origem, alvo) -
      PESO_SEM_PERSEGUIDOR * faltaPerseguidor(toque, origem, alvo, c);
    opcoes.push({ para: c.id, num: c.num, toque, alvo, distancia, risco, pontuacao });
  }
  // Ordenação estável: empate mantém a ordem dos companheiros.
  return opcoes.sort((a, b) => b.pontuacao - a.pontuacao);
}

/**
 * Ângulo (rad) entre os dois postes do gol adversário visto de `p`.
 * @param {Time} time
 * @param {Ponto} p
 */
export function anguloDoGol(time, p) {
  const g = golAdversario(time);
  const meia = CAMPO.golLargura / 2;
  const a1 = Math.atan2(g.y - meia - p.y, g.x - p.x);
  const a2 = Math.atan2(g.y + meia - p.y, g.x - p.x);
  let d = Math.abs(a2 - a1);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d;
}

/**
 * Distância máxima (m) ao centro do gol para chutar, pelo estilo `chute` (0-1).
 * @param {number} estiloChute
 */
export function distanciaChute(estiloChute) {
  return DIST_CHUTE_BASE + DIST_CHUTE_ESTILO * limitar01(estiloChute);
}

/**
 * Mira do chute: dentro do gol, a {@link MARGEM_POSTE} m do poste do lado oposto
 * ao goleiro adversário (sem goleiro, ou com ele no meio: o poste mais perto do portador).
 * @param {Time} time
 * @param {Ponto} portador
 * @param {ReadonlyArray<JogadorIA>} adversarios
 * @returns {Ponto}
 */
export function alvoDoChute(time, portador, adversarios) {
  const g = golAdversario(time);
  const goleiro = adversarios.find((a) => a.funcao === 'goleiro');
  const referencia = goleiro && goleiro.y !== g.y ? goleiro.y : 2 * g.y - portador.y;
  const lado = referencia > g.y ? -1 : 1;
  return { x: g.x, y: g.y + lado * (CAMPO.golLargura / 2 - MARGEM_POSTE) };
}

/**
 * Decide o que o portador faz: chute, passe ou condução (ordem no topo do arquivo).
 * Passa abaixo do limiar em três casos: passe obrigatório (goleiro, saída de bola), `semProgresso`
 * (parado há {@link TEMPO_PARADO_MAX} s) e canto sem saída (parado, com passe possível, e a melhor
 * condução leva a menos de {@link DESLOC_MIN_CONDUCAO} m). Fora disso, conduz.
 * @param {EntradaComBola} entrada
 * @returns {Decisao}
 */
export function decidirComBola(entrada) {
  const { time, portador, esquema, adversarios } = entrada;
  const goleiro = portador.funcao === 'goleiro';
  const passeObrigatorio = goleiro || entrada.passeObrigatorio === true;
  const gol = golAdversario(time);
  const distGol = Math.hypot(gol.x - portador.x, gol.y - portador.y);
  if (!passeObrigatorio && distGol <= distanciaChute(esquema.estilo.chute) && anguloDoGol(time, portador) >= ANGULO_MIN_CHUTE) {
    const alvo = alvoDoChute(time, portador, adversarios);
    return { tipo: 'chute', alvo, distancia: Math.hypot(alvo.x - portador.x, alvo.y - portador.y) };
  }
  const opcoes = pontuarPasses(entrada);
  if (opcoes.length === 0 && passeObrigatorio) {
    // B21 (D23): sem nenhum passe pontuado, o cobrador ainda passa (o primeiro toque é sempre um passe).
    const reserva = passeDeReserva(entrada);
    if (reserva) return { tipo: 'passe', opcao: reserva };
  }
  if (opcoes.length > 0 && (passeObrigatorio || entrada.semProgresso === true || opcoes[0].pontuacao >= LIMIAR_PASSE)) {
    return { tipo: 'passe', opcao: opcoes[0] };
  }
  const { melhor, melhorQueSai } = avaliarConducao(time, portador, adversarios, entrada.progressao);
  // B20: parou num canto sem saída (a melhor condução não o leva a lugar nenhum): passa para o melhor, mesmo abaixo do limiar.
  const parado = Math.hypot(portador.vx, portador.vy) < VELOCIDADE_PARADO;
  if (opcoes.length > 0 && parado && Math.hypot(melhor.x - portador.x, melhor.y - portador.y) < DESLOC_MIN_CONDUCAO) {
    return { tipo: 'passe', opcao: opcoes[0] };
  }
  return { tipo: 'conduzir', alvo: melhorQueSai ?? melhor };
}

/**
 * Passe de reserva da saída de bola: o companheiro mais próximo atrás da bola (na direção de
 * ataque); se ninguém está atrás, o mais próximo. `null` sem companheiros.
 * @param {EntradaComBola} entrada
 * @returns {OpcaoPasse | null}
 */
function passeDeReserva({ time, portador, companheiros }) {
  const outros = companheiros.filter((c) => c.id !== portador.id);
  const atras = outros.filter((c) => xAtaque(time, c.x) <= xAtaque(time, portador.x));
  const lista = atras.length > 0 ? atras : outros;
  /** @type {JogadorIA | null} */
  let melhor = null;
  let menor = Infinity;
  for (const c of lista) {
    const d = Math.hypot(c.x - portador.x, c.y - portador.y);
    if (d < menor) {
      menor = d;
      melhor = c;
    }
  }
  if (!melhor) return null;
  const alvo = limitarAoCampoMetros({ x: melhor.x, y: melhor.y });
  const origem = { x: portador.x, y: portador.y };
  const toque = escolherToque(time, origem, alvo);
  return { para: melhor.id, num: melhor.num, toque, alvo, distancia: menor, risco: 0, pontuacao: 0 };
}

/**
 * Alvo da condução: o ponto a {@link PASSO_CONDUCAO} m, entre as
 * {@link DIRECOES_CONDUCAO} (em relação à direção de ataque), com mais espaço
 * livre e avanço: `0,5·avanço/PASSO + min(adversário mais perto do ponto, ESPACO_MAX)/ESPACO_MAX
 * + PESO_HORIZONTE·min(adversário mais perto do trecho ponto→{@link HORIZONTE_CONDUCAO} m, ESPACO_MAX)/ESPACO_MAX
 * + PESO_AFASTAR·(quanto o ponto se afasta do adversário mais perto do portador, por passo, de -1 a 1)` (B29, D28).
 * O ponto fica a {@link MARGEM_CONDUCAO} m das linhas. Empate: a primeira direção.
 * Se o melhor ponto fica a menos de {@link DESLOC_MIN_CONDUCAO} m do portador (encostado
 * na linha ou no canto, B20), vale o melhor entre os que se afastam pelo menos isso, quando houver.
 * @param {Time} time
 * @param {Ponto} portador
 * @param {ReadonlyArray<Ponto>} adversarios
 * @param {number} [progressao] B42 (D40): `time.progressao` (0-1); soma {@link bonusConducao} à nota de cada direção
 * @returns {Ponto}
 */
export function alvoDeConducao(time, portador, adversarios, progressao = 0) {
  const { melhor, melhorQueSai } = avaliarConducao(time, portador, adversarios, progressao);
  return melhorQueSai ?? melhor;
}

/**
 * Distância (m) de `p` ao segmento `a`-`b`.
 * @param {Ponto} p
 * @param {Ponto} a
 * @param {Ponto} b
 * @returns {number}
 */
export function distanciaAoSegmento(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = dx * dx + dy * dy;
  const u = c < 1e-12 ? 0 : limitar01(((p.x - a.x) * dx + (p.y - a.y) * dy) / c);
  return Math.hypot(p.x - (a.x + dx * u), p.y - (a.y + dy * u));
}

/**
 * Avalia as direções da condução ({@link alvoDeConducao}): `melhor` é o de maior nota (pode ficar
 * colado no portador, no canto) e `melhorQueSai` o de maior nota entre os que se afastam pelo menos
 * {@link DESLOC_MIN_CONDUCAO} m (null se nenhum se afasta, ou se o melhor já se afasta).
 * @param {Time} time
 * @param {Ponto} portador
 * @param {ReadonlyArray<Ponto>} adversarios
 * @param {number} [progressao] B42 (D40): `time.progressao` (0-1), padrão 0
 * @returns {{ melhor: Ponto, melhorQueSai: Ponto | null }}
 */
function avaliarConducao(time, portador, adversarios, progressao = 0) {
  const base = time === 'casa' ? 0 : Math.PI;
  /** @type {Ponto} */
  let melhor = { x: portador.x, y: portador.y };
  let melhorNota = -Infinity;
  /** @type {Ponto | null} */
  let melhorQueSai = null;
  let melhorNotaQueSai = -Infinity;
  // Adversário mais próximo do portador: referência para "afastar-se dele" (D28).
  let dPerto = Infinity;
  for (const a of adversarios) dPerto = Math.min(dPerto, Math.hypot(a.x - portador.x, a.y - portador.y));
  // Afastar-se dele só pesa com o marcador por perto (ESPACO_MAX) e cresce até encostar: correr de encontro a ele é parar na colisão.
  const pesoAfastar = PESO_AFASTAR * limitar01((ESPACO_MAX - dPerto) / (ESPACO_MAX - ENCOSTADO));
  for (const graus of DIRECOES_CONDUCAO) {
    const ang = base + (graus * Math.PI) / 180;
    const p = {
      x: limitar(portador.x + Math.cos(ang) * PASSO_CONDUCAO, MARGEM_CONDUCAO, CAMPO.comprimento - MARGEM_CONDUCAO),
      y: limitar(portador.y + Math.sin(ang) * PASSO_CONDUCAO, MARGEM_CONDUCAO, CAMPO.largura - MARGEM_CONDUCAO),
    };
    const horizonte = {
      x: limitar(portador.x + Math.cos(ang) * HORIZONTE_CONDUCAO, MARGEM_CONDUCAO, CAMPO.comprimento - MARGEM_CONDUCAO),
      y: limitar(portador.y + Math.sin(ang) * HORIZONTE_CONDUCAO, MARGEM_CONDUCAO, CAMPO.largura - MARGEM_CONDUCAO),
    };
    let espaco = ESPACO_MAX;
    let espacoLonge = ESPACO_MAX;
    let dPertoDoPonto = Infinity;
    for (const a of adversarios) {
      const dp = Math.hypot(a.x - p.x, a.y - p.y);
      espaco = Math.min(espaco, dp);
      dPertoDoPonto = Math.min(dPertoDoPonto, dp);
      espacoLonge = Math.min(espacoLonge, distanciaAoSegmento(a, p, horizonte));
    }
    const avanco = xAtaque(time, p.x) - xAtaque(time, portador.x);
    const afastar = Number.isFinite(dPerto) ? limitar((dPertoDoPonto - dPerto) / PASSO_CONDUCAO, -1, 1) : 0;
    const deslocamento = Math.hypot(p.x - portador.x, p.y - portador.y);
    const nota =
      (0.5 * avanco) / PASSO_CONDUCAO +
      espaco / ESPACO_MAX +
      (PESO_HORIZONTE * espacoLonge) / ESPACO_MAX +
      pesoAfastar * afastar +
      bonusConducao(progressao, avanco);
    if (nota > melhorNota + 1e-12) {
      melhorNota = nota;
      melhor = p;
    }
    if (deslocamento >= DESLOC_MIN_CONDUCAO && nota > melhorNotaQueSai + 1e-12) {
      melhorNotaQueSai = nota;
      melhorQueSai = p;
    }
  }
  const colado = Math.hypot(melhor.x - portador.x, melhor.y - portador.y) < DESLOC_MIN_CONDUCAO;
  return { melhor, melhorQueSai: colado ? melhorQueSai : null };
}

/**
 * Altura (m) do centro da bola quando ela percorre `distancia` no plano.
 * @param {number} velocidade
 * @param {number} angulo graus
 * @param {number} distancia m
 */
function alturaNaDistancia(velocidade, angulo, distancia) {
  const b = criarBola();
  lancar(b, velocidade, angulo, 0);
  for (let i = 0; i < MAX_PASSOS_VOO && b.x < distancia; i++) {
    passoBola(b);
    if (b.vx <= 0) break;
  }
  return b.z;
}

/**
 * Velocidade e ângulo do chute (faixa da tabela): velocidade pela `finalizacao`
 * (22 m/s com 0, 32 m/s com 1) e o ângulo inteiro que põe a bola mais perto de
 * {@link ALTURA_ALVO_CHUTE} m na linha do gol (empate: o mais baixo).
 * @param {number} distancia m até a mira
 * @param {number} finalizacao 0-1
 * @returns {{ velocidade: number, angulo: number }}
 */
export function parametrosChute(distancia, finalizacao) {
  const [vMin, vMax] = TOQUES.chute.velocidade;
  const [aMin, aMax] = TOQUES.chute.angulo;
  const velocidade = vMin + (vMax - vMin) * limitar01(finalizacao);
  let angulo = aMin;
  let erro = Infinity;
  for (let a = aMin; a <= aMax; a++) {
    const e = Math.abs(alturaNaDistancia(velocidade, a, distancia) - ALTURA_ALVO_CHUTE);
    if (e < erro - 1e-9) {
      erro = e;
      angulo = a;
    }
  }
  return { velocidade, angulo };
}

/**
 * Velocidade e ângulo pretendidos (sem erro) do toque até a mira.
 * @param {Toque} toque
 * @param {number} distancia m
 * @param {number} atributo `finalizacao` no chute (os demais toques não usam)
 * @param {number} [angulo] graus fixos para o toque aéreo (ex.: o cruzamento do escanteio, D27); sem ele, o da tabela
 * @returns {{ velocidade: number, angulo: number }}
 */
export function parametrosToque(toque, distancia, atributo = 0.5, angulo) {
  if (toque === 'chute') return parametrosChute(distancia, atributo);
  if (toque === 'passeCurto') return { velocidade: velocidadePasseRasteiro(distancia), angulo: TOQUES.passeCurto.angulo[0] };
  const p = parametrosAereos(toque, distancia, angulo);
  return { velocidade: p.velocidade, angulo: p.angulo };
}

/**
 * Toque com erro de execução: a direção, a velocidade e o ângulo vertical
 * pretendidos ({@link parametrosToque}) recebem desvios normais com os
 * desvios-padrão de {@link desvioExecucao}; velocidade e ângulo ficam na faixa
 * da tabela do toque. Consome sempre três normais do gerador (seis números).
 * @param {object} p
 * @param {Toque} p.toque
 * @param {Ponto} p.origem m
 * @param {Ponto} p.alvo mira, m
 * @param {number} p.atributo `passe` (passes) ou `finalizacao` (chute), 0-1
 * @param {number} p.pressao 0-1 ({@link pressaoSobre})
 * @param {number} [p.angulo] graus fixos (toque aéreo): a velocidade sai da tabela nesse ângulo e o ângulo
 *   não recebe desvio (o desvio de ângulo ainda consome o seu sorteio, para o número de sorteios não mudar)
 * @param {Aleatorio} aleatorio
 * @returns {Execucao}
 */
export function executarToque({ toque, origem, alvo, atributo, pressao, angulo }, aleatorio) {
  const distancia = Math.hypot(alvo.x - origem.x, alvo.y - origem.y);
  const pretendido = parametrosToque(toque, distancia, atributo, angulo);
  const sigma = desvioExecucao({ atributo, pressao, distancia });
  const nDir = aleatorio.normal();
  const nVel = aleatorio.normal();
  const nAng = aleatorio.normal();
  const [vMin, vMax] = TOQUES[toque].velocidade;
  const [aMin, aMax] = TOQUES[toque].angulo;
  return {
    direcao: Math.atan2(alvo.y - origem.y, alvo.x - origem.x) + sigma.direcao * nDir,
    velocidade: limitar(pretendido.velocidade * (1 + sigma.velocidade * nVel), vMin, vMax),
    angulo: angulo ?? limitar(pretendido.angulo + sigma.angulo * nAng, aMin, aMax),
  };
}
