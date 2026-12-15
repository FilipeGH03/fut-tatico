// @ts-check

import { CAMPO, JOGADOR, TEMPO } from '../../nucleo/campo.js';
import { criarBola, passoBola } from '../bola.js';
import { criarJogador, passoJogador } from '../jogador.js';
import { distanciaAoSegmento } from './com-bola.js';

/**
 * Condução em velocidade (B43, D41). Funções puras: quem dá o toque, guarda o estado (bola sem dono, posse do
 * time) e dispara o domínio é a simulação. Sem DOM, sem relógio, sem aleatoriedade (o afastamento sorteado vem
 * de quem chama).
 *
 * Com campo livre à frente (nenhum adversário a menos de {@link RAIO_CAMINHO_LIVRE} m do caminho) o portador não
 * leva a bola colada, devagar: dá um toque rasteiro que a põe de {@link TOQUE_MIN} a {@link TOQUE_MAX} m à
 * frente dele (o afastamento máximo entre os dois enquanto a bola rola), corre até ela perto da velocidade máxima
 * e a domina de novo. A velocidade do toque sai de um ensaio ({@link ensaiarToque}) com a mesma física da bola e o
 * mesmo steering sem frenagem (D12) que a simulação usa, e é achada por bissecção para o afastamento pedido.
 *
 * @typedef {import('./com-bola.js').JogadorIA} JogadorIA
 * @typedef {{ x: number, y: number }} Ponto
 *
 * @typedef {object} Ensaio
 * @property {number} afastamento m, maior distância entre a bola e o jogador até ele retomá-la (ou até o fim do ensaio)
 * @property {boolean} retomou true se o jogador alcançou a bola depois de ela sair do raio de controle
 * @property {number} tempo s do toque à retomada (ou ao fim do ensaio)
 * @property {Ponto} retomada onde a bola estava na retomada (ou ao fim do ensaio)
 *
 * @typedef {object} PlanoToque
 * @property {number} velocidade m/s da bola ao sair do pé
 * @property {Ponto} direcao vetor unitário do toque (do portador para o alvo da condução)
 * @property {number} afastamento m, afastamento máximo previsto entre a bola e o jogador
 * @property {number} tempo s previstos até a retomada
 * @property {Ponto} retomada onde a bola deve ser retomada
 */

/** Afastamento máximo (m) entre a bola do toque e o jogador: sorteado entre os dois valores por quem chama. */
export const TOQUE_MIN = 2;
export const TOQUE_MAX = 4;
/** Distância (m) do caminho (do jogador até onde ele retoma a bola) em que um adversário tira o campo livre. */
export const RAIO_CAMINHO_LIVRE = 5;
/** Folga (m) das linhas que o ponto de retomada respeita (B23: o toque não manda a bola para fora). */
export const MARGEM_TOQUE = 2;
/** Deslocamento mínimo (m) do alvo da condução para haver direção de toque. */
export const DESLOC_MIN_TOQUE = 1;
/** Duração máxima (s) do ensaio: sem retomada nesse prazo o toque é descartado. */
export const TEMPO_ENSAIO_MAX = 6;
/** Folga (s) além do tempo previsto pelo ensaio: passada ela sem retomada (o jogador foi barrado), a bola do toque vira disputa comum. */
export const TOQUE_FOLGA_PRAZO = 1;
/** Velocidade (m/s) abaixo da qual o jogador conta como parado para a direção do toque, e o peso máximo (0-1) da direção em que ele corre. */
export const VELOCIDADE_CORRIDA_MIN = 1;
export const PESO_CORRIDA = 0.8;
/** Iterações da bissecção da velocidade do toque e teto (m/s) acima da velocidade do jogador. */
const ITERACOES = 16;
const EXCESSO_MAX = 14;

/**
 * Ensaia um toque: a bola sai do jogador na `direcao` a `velocidadeBola` m/s e o jogador corre atrás dela sem
 * frear (D12), a 60 Hz, até a alcançar (a menos de `JOGADOR.raioControle` depois de ela ter saído desse raio).
 * @param {JogadorIA} jogador
 * @param {Ponto} direcao vetor unitário
 * @param {number} velocidadeBola
 * @returns {Ensaio}
 */
export function ensaiarToque(jogador, direcao, velocidadeBola) {
  const j = criarJogador({ x: jogador.x, y: jogador.y, vx: jogador.vx, vy: jogador.vy, velMax: jogador.velMax, aceleracao: jogador.aceleracao });
  const b = criarBola({ x: jogador.x, y: jogador.y, vx: direcao.x * velocidadeBola, vy: direcao.y * velocidadeBola });
  const n = Math.round(TEMPO_ENSAIO_MAX * TEMPO.fisicaHz);
  let afastamento = 0;
  let saiu = false;
  for (let i = 1; i <= n; i++) {
    passoBola(b);
    passoJogador(j, { x: b.x, y: b.y }, { passagem: true });
    const d = Math.hypot(b.x - j.x, b.y - j.y);
    if (d > afastamento) afastamento = d;
    if (d > JOGADOR.raioControle) saiu = true;
    else if (saiu) return { afastamento, retomou: true, tempo: i / TEMPO.fisicaHz, retomada: { x: b.x, y: b.y } };
  }
  return { afastamento, retomou: false, tempo: TEMPO_ENSAIO_MAX, retomada: { x: b.x, y: b.y } };
}

/**
 * Velocidade da bola (m/s) cujo ensaio dá o afastamento máximo pedido, por bissecção entre a velocidade do jogador
 * na direção do toque e {@link EXCESSO_MAX} m/s acima dela. `null` se nem o teto chega ao afastamento ou se o jogador sozinho
 * (bola na velocidade dele) já se afasta dela o pedido, por ir contra a direção do toque.
 * @param {JogadorIA} jogador
 * @param {Ponto} direcao
 * @param {number} afastamento m
 * @returns {number | null}
 */
export function velocidadeDoToque(jogador, direcao, afastamento) {
  const base = Math.max(0, jogador.vx * direcao.x + jogador.vy * direcao.y);
  let lo = base;
  let hi = base + EXCESSO_MAX;
  // Sem a bola andando, só o jogador já se afasta o pedido (corre para longe da direção do toque): não há toque a dar.
  if (ensaiarToque(jogador, direcao, lo).afastamento >= afastamento) return null;
  if (ensaiarToque(jogador, direcao, hi).afastamento < afastamento) return null;
  for (let i = 0; i < ITERACOES; i++) {
    const meio = (lo + hi) / 2;
    if (ensaiarToque(jogador, direcao, meio).afastamento < afastamento) lo = meio;
    else hi = meio;
  }
  return hi;
}

/**
 * O ponto está dentro do campo com a folga {@link MARGEM_TOQUE}?
 * @param {Ponto} p
 * @returns {boolean}
 */
function dentroDoCampo(p) {
  return p.x >= MARGEM_TOQUE && p.x <= CAMPO.comprimento - MARGEM_TOQUE && p.y >= MARGEM_TOQUE && p.y <= CAMPO.largura - MARGEM_TOQUE;
}

/**
 * Há adversário a menos de {@link RAIO_CAMINHO_LIVRE} m do segmento `de`-`ate`?
 * @param {Ponto} de
 * @param {Ponto} ate
 * @param {ReadonlyArray<Ponto>} adversarios
 * @returns {boolean}
 */
function caminhoOcupado(de, ate, adversarios) {
  return adversarios.some((a) => distanciaAoSegmento(a, de, ate) < RAIO_CAMINHO_LIVRE);
}

/**
 * Direção do toque: a do alvo da condução, puxada para a direção em que o jogador já corre (quem corre empurra a bola
 * pela frente do passo, sem frear para virar; o peso da corrida sobe até {@link PESO_CORRIDA} com a velocidade máxima).
 * `null` se ele corre contra o alvo (a bola ficaria atrás do jogador): conduz colada e vira antes.
 * @param {JogadorIA} jogador
 * @param {Ponto} paraOAlvo vetor unitário do jogador ao alvo
 * @returns {Ponto | null} vetor unitário
 */
function direcaoDoToque(jogador, paraOAlvo) {
  const v = Math.hypot(jogador.vx, jogador.vy);
  if (v < VELOCIDADE_CORRIDA_MIN) return paraOAlvo;
  const uv = { x: jogador.vx / v, y: jogador.vy / v };
  if (uv.x * paraOAlvo.x + uv.y * paraOAlvo.y < 0) return null;
  const w = PESO_CORRIDA * Math.min(1, v / jogador.velMax);
  const x = paraOAlvo.x * (1 - w) + uv.x * w;
  const y = paraOAlvo.y * (1 - w) + uv.y * w;
  const m = Math.hypot(x, y);
  return m < 1e-9 ? paraOAlvo : { x: x / m, y: y / m };
}

/**
 * Campo livre à frente: nenhum adversário a menos de {@link RAIO_CAMINHO_LIVRE} m do trecho do portador ao alvo da condução.
 * @param {Ponto} portador
 * @param {Ponto} alvo
 * @param {ReadonlyArray<Ponto>} adversarios
 * @returns {boolean}
 */
export function campoLivre(portador, alvo, adversarios) {
  return !caminhoOcupado(portador, alvo, adversarios);
}

/**
 * Planeja o toque da condução em velocidade: direção do portador ao `alvo` da condução (o ponto que
 * `decidirComBola` escolheu). Devolve `null` (conduz colada) se o alvo está colado no portador, se há adversário a
 * menos de {@link RAIO_CAMINHO_LIVRE} m do caminho (do portador ao alvo e depois até o ponto de retomada), se o
 * ensaio não retoma a bola ou se a retomada ficaria a menos de {@link MARGEM_TOQUE} m das linhas. O afastamento
 * pedido vale se couber; senão tenta o mínimo ({@link TOQUE_MIN}), que retoma mais perto.
 * @param {object} p
 * @param {JogadorIA} p.portador
 * @param {Ponto} p.alvo alvo da condução
 * @param {ReadonlyArray<Ponto>} p.adversarios
 * @param {number} p.afastamento m, entre {@link TOQUE_MIN} e {@link TOQUE_MAX}
 * @returns {PlanoToque | null}
 */
export function planejarToque({ portador, alvo, adversarios, afastamento }) {
  const dx = alvo.x - portador.x;
  const dy = alvo.y - portador.y;
  const dist = Math.hypot(dx, dy);
  if (dist < DESLOC_MIN_TOQUE) return null;
  const origem = { x: portador.x, y: portador.y };
  if (caminhoOcupado(origem, alvo, adversarios)) return null;
  const direcao = direcaoDoToque(portador, { x: dx / dist, y: dy / dist });
  if (direcao === null) return null;
  const candidatos = afastamento > TOQUE_MIN ? [afastamento, TOQUE_MIN] : [TOQUE_MIN];
  for (const pedido of candidatos) {
    const velocidade = velocidadeDoToque(portador, direcao, pedido);
    if (velocidade === null) continue;
    const e = ensaiarToque(portador, direcao, velocidade);
    if (!e.retomou || !dentroDoCampo(e.retomada) || caminhoOcupado(origem, e.retomada, adversarios)) continue;
    return { velocidade, direcao, afastamento: e.afastamento, tempo: e.tempo, retomada: e.retomada };
  }
  return null;
}
