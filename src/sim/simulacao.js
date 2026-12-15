// @ts-check

import { criarAleatorio } from '../nucleo/aleatorio.js';
import { BOLA, CAMPO, JOGADOR, TEMPO } from '../nucleo/campo.js';
import { validarEsquema } from '../nucleo/esquema.js';
import { limitar, limitarAoCampoMetros } from '../nucleo/util.js';
import { criarBola, lancar, noChao, passoBola } from './bola.js';
import { montarCenario, obterCenario } from './cenarios.js';
import { DIST_MIN, criarJogador, limitarAoCampoComMargem, passoJogadores, resolverColisoes } from './jogador.js';
import {
  ALTURA_DOMINIO,
  INTERVALO_DESARME,
  INTERVALO_TENTATIVA,
  escolherPerseguidores,
  pontoDeInterceptacao,
  sortearEspirro,
  tentarDesarme,
  tentarDominio,
} from './ia/disputa.js';
import { TEMPO_MIN_POSSE, TEMPO_PARADO_MAX, VELOCIDADE_PARADO, alvoDeConducao, decidirComBola, executarToque, pressaoSobre } from './ia/com-bola.js';
import { TOQUE_FOLGA_PRAZO, TOQUE_MAX, TOQUE_MIN, campoLivre, planejarToque } from './ia/conducao-rapida.js';
import {
  ALCANCE_DEFESA,
  TEMPO_SEGURAR_GOLEIRO,
  conterComBola,
  MARGEM_COM_BOLA,
  momentoDeDefender,
  naPropriaArea,
  espalmarChute,
  pontoDeDefesa,
  posicaoGoleiro,
  tentarDefesa,
} from './ia/goleiro.js';
import { cortarCruzamento, ehCruzamento, podeCortar, probabilidadeCorte } from './ia/corte.js';
import {
  alvosEscanteioAtaque,
  alvosEscanteioDefesa,
  caminhoSemTravar,
  escolherAlvoCruzamento,
  executarCruzamentoEscanteio,
  quedaPretendida,
} from './ia/escanteio.js';
import { atacarAreaPeloLado } from './ia/ataque-area.js';
import { corridaAcabou, escolherCorredor } from './ia/quebra-linha.js';
import { abrirLinhasDePasse } from './ia/linha-passe.js';
import { alvoAdiantado, progressaoDoTime, tetoDePosse } from './ia/progressao.js';
import { ordensDefensivas } from './ia/marcacao.js';
import {
  alvoAteALinha,
  alvoDeVolta,
  alvoAtrasDaBola,
  alvosDoTime,
  recuaAtrasDaBola,
  atualizarMemoriaFases,
  criarMemoriaFases,
  faseDoTime,
  jogadoresDeSaida,
  linhaDefensiva,
  linhaDeImpedimento,
} from './ia/posicionamento.js';
import {
  PAUSA_GOL,
  PAUSA_REPOSICAO,
  decidirReposicao,
  detectarSaida,
  estaImpedido,
  oposto,
  restringirNaSaida,
  saidaDoGol,
} from './regras.js';

/**
 * Loop e API do simulador (contratos 1.2 e 1.4). Sem DOM, sem relógio: o tempo
 * simulado é o contador de passos dividido por 60, e toda aleatoriedade (quando
 * houver) vem do gerador com seed. Mesma entrada ⇒ mesmos estados, bit a bit.
 *
 * IA de posicionamento (B5, `ia/posicionamento.js`): a cada passo de IA cada
 * jogador vai para o alvo da fase do time (ataque com a posse, transição por
 * `DURACAO_TRANSICAO` s depois de perder a bola e então defesa), ajustado por
 * largura, deslize em direção à bola e teto do deslize da linha defensiva (D16). Na
 * defesa o alvo de cada jogador de linha fica atrás da linha da bola, a 2 m dela
 * rumo ao próprio gol (D31), menos quem pressiona, o marcador individual e até N
 * atacantes e pontas de saída (`jogadoresDeSaida`); a marcação por zona e a
 * cobertura também. O recuo nunca leva o alvo a menos de 5,5 m da própria linha
 * de fundo e só vale com a bola rolando (fase `jogo`, D32). O jogo com a bola entra com B8 em diante.
 *
 * Marcação, pressão e cobertura (B6, `ia/marcacao.js`): no time que defende (o
 * adversário teve a bola por último), com um adversário dominando a bola em jogo
 * o jogador de linha mais próximo dele pressiona (os dois mais próximos com
 * `pressao` ≥ 0,7; `estado = "pressionando"`, sem frenagem, D12), desde que o
 * portador esteja a até 8 + 32·`pressao` m do seu alvo de posicionamento (D18); quem cobre um
 * pressionador ocupa a vaga dele (`"cobrindo"`); os demais marcam por zona ou
 * individualmente pelo lado do gol (`"marcando"`) ou posicionam. Ir no portador é
 * pressão (D20): o adversário com a bola, em jogo ou na reposição, fica fora das
 * zonas. Disputa da bola
 * solta e reposição vêm antes de tudo isso.
 *
 * Condução em velocidade (B43, D41, `ia/conducao-rapida.js`): o jogador de linha que conduz com campo livre
 * dá um toque rasteiro que põe a bola de 2 a 4 m à frente, corre até ela sem frear e a domina de novo. Durante o
 * toque `bola.dono` é null, mas a posse segue com o time (`posse`), o jogador segue em `com_bola`, nada vira evento
 * (nem passe, nem `recuperacao`) e retomar a própria bola não zera o relógio da posse nem o avanço (D44).
 *
 * Domínio, disputa e desarme (B7, `ia/disputa.js`): com a bola solta só o
 * jogador de linha mais próximo de cada time vai nela (`estado = "disputando"`,
 * rumo ao ponto de interceptação, no modo sem frenagem do `passoJogador`, D12).
 * Quem fica a menos de 0,8 m dela e abaixo de 2 m tenta dominar (chance pelo
 * `controle`, pela velocidade relativa e pela altura); com portador, o adversário
 * a menos de 1,2 m tenta o desarme (`desarme` contra `controle`), com intervalo
 * entre tentativas. O destinatário de um passe rolando (D24) tenta a cada passo de
 * física, com a velocidade da bola pesando menos; se a bola sai do raio sem ser dominada,
 * ela espirra e para a 1–3 m dele (sorteio com seed), sem dono, e o passe fecha `errado`.
 * B32: só a bola rasteira espirra; bola alta que escapa do domínio segue a física (sem zerar a altura),
 * e o passe fecha `errado`.
 * O desarme gera `desarme` e `recuperacao`; bola solta ou passe
 * interceptado dominado pelo outro time gera `recuperacao`.
 *
 * IA com a bola (B8, `ia/com-bola.js`): a cada passo de IA, o portador com a bola
 * em jogo há pelo menos `TEMPO_MIN_POSSE` s decide: chuta perto da área com
 * ângulo, passa para o companheiro de melhor pontuação (seta do técnico,
 * progressão, risco de interceptação, distância) se ela superar o limiar, ou
 * conduz para o espaço livre. O toque sai com erro de execução sorteado pelo
 * gerador com seed e é registrado (`registrarPasse`, `registrarChute`). Enquanto
 * o passe rola, quem vai na bola pelo time do passe é o destinatário, no modo sem
 * frenagem (D12).
 *
 * Linha de passe (B30, D28, `ia/linha-passe.js`): com a bola em jogo e o time em ataque, até 3 companheiros
 * mais próximos do portador (fora da linha defensiva e sem o goleiro) cuja linha até o alvo de posicionamento
 * passa a menos de 2 m de um adversário vão para um ponto de linha livre a até 10 m desse alvo.
 *
 * Escanteio sai do jogo (B39, D35): três fontes. (1) Ataque à área (`ia/ataque-area.js`): com o portador aberto no último
 * terço, até 2 companheiros de ataque vão para a grande área adversária e o cruzamento pontua melhor
 * (`BONUS_CRUZAMENTO`, `ia/com-bola.js`). (2) Corte (`ia/corte.js`): defensor de linha na própria área, a até 1,5 m do
 * cruzamento em jogo, tenta cortá-lo; a bola cortada vai para a linha de fundo (escanteio do atacante) ou é afastada.
 * (3) Espalmada (`espalmarChute`, `ia/goleiro.js`): chute forte ao alcance que o goleiro não segura sai espalmado, para
 * o fundo (fora das traves) ou para o lado. Corte e espalmada contam como toque do defensor: o último toque é dele.
 *
 * Goleiro (B9, `ia/goleiro.js`): fica na linha entre a bola e o centro do próprio
 * gol, dentro da grande área, e com um chute adversário indo ao gol corre ao ponto
 * onde ela cruza o plano a 1 m da linha de fundo (sem frenagem, `estado =
 * "disputando"`). Bola ao alcance (1,8 m, até 2,5 m de altura): tenta defender com
 * chance pelo atributo `goleiro`, pela velocidade da bola e pela distância; se
 * defende segura a bola (o chute fecha como `defesa`, a posse muda: `recuperacao`)
 * por 1,5 s e repõe pelo passe da IA com a bola. Com a bola na própria área ele
 * não é desarmado.
 *
 * @typedef {import('../nucleo/esquema.js').Esquema} Esquema
 * @typedef {import('../nucleo/esquema.js').JogadorEsquema} JogadorEsquema
 * @typedef {import('../nucleo/esquema.js').Lado} Lado
 * @typedef {import('./jogador.js').Corpo} Corpo
 * @typedef {import('./bola.js').EstadoBola} EstadoBola
 * @typedef {import('./regras.js').Reposicao} Reposicao
 *
 * Escanteio (B27, D27, `ia/escanteio.js`): da marcação até a cobrança, quem cobra se
 * posiciona pela marca `escanteio` de cada jogador (`area` espalhados na grande
 * área, `entrada` na meia-lua, `fica` guardando o contra-ataque) e quem defende fica
 * em zona na própria área, menos até 2 atacantes no meio-campo. A pausa dura de
 * `PAUSA_REPOSICAO` até `PAUSA_ESCANTEIO_MAX` s: acaba quando todos chegaram (a até
 * `TOLERANCIA_ESCANTEIO` m do alvo; quem `fica` só precisa estar fora da área). Os caminhos
 * são retas, então quem tem alguém na frente contorna (`caminhoSemTravar`) e quem trava
 * (sem chegar mais perto) dá voltas cada vez maiores, até ir direto ao lugar. A
 * cobrança é um cruzamento alto para o companheiro `area` mais livre (evento `passe`).
 *
 * Regras (B4): a cada passo a simulação vigia a bola (`regras.js`). Saída pela
 * lateral, pela linha de fundo ou gol viram reposição automática: a bola fica
 * parada no ponto por `PAUSA_REPOSICAO` s (`PAUSA_GOL` s no gol, depois a saída
 * de bola) com o jogador mais próximo do time que repõe na bola
 * (`estado = "reposicao"`, `bola.dono` dele); depois a fase volta a `jogo`.
 *
 * @typedef {object} OpcoesSimulacao
 * @property {Esquema} casa
 * @property {Esquema} visitante
 * @property {string} [cenario] id do contrato 1.5 (padrão `"partida"`)
 * @property {number} [seed] inteiro (padrão 0)
 * @property {number} [duracao] s simulados (padrão do cenário)
 *
 * @typedef {object} SnapshotBola
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} vx
 * @property {number} vy
 * @property {number} vz
 * @property {string | null} dono
 *
 * @typedef {object} SnapshotJogador
 * @property {string} id `"<time>-<id do esquema>"`
 * @property {Lado} time
 * @property {number} num
 * @property {string} funcao
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} velMax m/s, do atributo do esquema (D13)
 * @property {number} aceleracao m/s², do atributo do esquema (D13)
 * @property {string} estado
 * @property {{ x: number, y: number } | null} alvo
 *
 * @typedef {object} Snapshot
 * @property {number} t s
 * @property {string} fase
 * @property {{ casa: number, visitante: number }} placar
 * @property {Lado | null} posse
 * @property {SnapshotBola} bola
 * @property {SnapshotJogador[]} jogadores
 *
 * @typedef {object} Evento
 * @property {number} t
 * @property {string} tipo
 * @property {string | null} time
 * @property {string | null} de
 * @property {string | null} para
 * @property {number | null} x
 * @property {number | null} y
 * @property {number | null} xDest
 * @property {number | null} yDest
 * @property {string | null} resultado
 *
 * @typedef {object} Simulacao
 * @property {() => void} passo avança DT = 1/60 s
 * @property {(segundos: number) => void} avancar
 * @property {() => Snapshot} estado cópia do estado atual (contrato 1.2)
 * @property {() => Evento[]} eventos cópia dos eventos (contrato 1.3)
 * @property {() => ReadonlyArray<Readonly<Snapshot>>} historico snapshots a 10 Hz mais o final (fase fim), congelados (somente leitura)
 * @property {() => boolean} terminou
 *
 * @typedef {object} PasseRegistrado
 * @property {string} de id do passador (`"casa-8"`)
 * @property {string} para id do destinatário pretendido
 * @property {number} xDest mira, metros
 * @property {number} yDest mira, metros
 *
 * @typedef {object} ChuteRegistrado
 * @property {string} de id de quem chuta
 * @property {number} xDest mira, metros
 * @property {number} yDest mira, metros
 *
 * @typedef {object} Interno
 * Ganchos da simulação para a IA (B7 em diante) e para os testes; não fazem parte
 * do contrato 1.4. Quem dá um toque na bola registra aqui, para as regras saberem
 * quem tocou por último (lateral, escanteio) e resolverem os eventos de passe e chute.
 * @property {EstadoBola} bola a bola de verdade (mutável)
 * @property {(id: string) => Corpo} corpo corpo físico do jogador (mutável)
 * @property {(id: string) => void} registrarToque `id` tocou na bola
 * @property {(id: string) => void} dominar `id` passa a controlar a bola (domínio garantido; emite `recuperacao` se o time muda)
 * @property {(passe: PasseRegistrado) => boolean} registrarPasse registra o passe no toque; devolve true se o destinatário estava impedido (apita e dá tiro livre ao adversário)
 * @property {(chute: ChuteRegistrado) => void} registrarChute registra a finalização no toque
 * @property {{ t: number, id: string, tentativas: number, distancia: number }[]} espirros D24: cada erro de domínio do destinatário (instante, quem, tentativas no passe, distância à bola ao errar)
 * @property {() => number} inicioPosse B43 (D44): instante (s) em que o dono atual começou a posse (a retomada do próprio toque curto não o muda)
 * @property {() => { dist: number, t: number } | null} progresso B43 (D44): menor distância ao gol alcançada pelo dono atual e quando ela melhorou 1 m (B38), ou null
 */

/** Passo de física (s). */
export const DT = TEMPO.dtFisica;
/** Frequência da IA (Hz). */
export const IA_HZ = TEMPO.iaHz;
/** Frequência do histórico (Hz). */
export const HIST_HZ = 10;

/** B15: abaixo desta velocidade (m/s) a bola conta como parada para a histerese de quem vai nela. */
const VELOCIDADE_BOLA_PARADA = 1;

/** Passos de física por decisão da IA. */
const PASSOS_POR_IA = Math.round(TEMPO.fisicaHz / IA_HZ);

/** B23: folga (m) para dentro das linhas que o jogador de linha com a bola respeita (o raio da bola, 0,11 m, quase); o goleiro usa {@link MARGEM_COM_BOLA}. */
const MARGEM_PORTADOR_LINHA = 0.1;
/** Passos de física por snapshot do histórico. */
const PASSOS_POR_HIST = Math.round(TEMPO.fisicaHz / HIST_HZ);

/** Passos de física por pausa de reposição / de gol. */
const PASSOS_PAUSA_REPOSICAO = Math.round(PAUSA_REPOSICAO * TEMPO.fisicaHz);
/** B25: rodadas máximas de separar e reprojetar os corpos na saída de bola. */
const ITERACOES_SAIDA = 20;
const PASSOS_PAUSA_GOL = Math.round(PAUSA_GOL * TEMPO.fisicaHz);

/** B31: raio (m) em volta da bola da saída que os alvos dos outros jogadores evitam na pausa do gol (> DIST_MIN). */
const RAIO_LIVRE_COBRADOR = 1.2;

/** B31: distância mínima (m) entre os alvos da pausa do gol (> DIST_MIN, para ninguém travar no alvo do outro). */
const DIST_SEPARACAO_ALVOS = 1;

/** B31: duração máxima (s) da pausa do gol enquanto os jogadores andam até o próprio campo para a saída. */
export const PAUSA_GOL_MAX = 30;
const PASSOS_PAUSA_GOL_MAX = Math.round(PAUSA_GOL_MAX * TEMPO.fisicaHz);

/** B27: duração máxima (s) da pausa do escanteio enquanto os jogadores se posicionam. */
export const PAUSA_ESCANTEIO_MAX = 25;
/** B27: distância (m) do alvo a partir da qual o jogador conta como posicionado no escanteio. */
export const TOLERANCIA_ESCANTEIO = 0.5;
const PASSOS_PAUSA_ESCANTEIO_MAX = Math.round(PAUSA_ESCANTEIO_MAX * TEMPO.fisicaHz);
/** B27: um jogador só conta como andando se chega este tanto (m) mais perto do seu alvo... */
export const PROGRESSO_MIN_ESCANTEIO = 0.5;
/** ...neste tempo (s); senão ele está travado e o desvio dele dá uma volta maior (um degrau a cada espera). */
export const ESPERA_TRAVADO = 1;
const PASSOS_TRAVADO = Math.round(ESPERA_TRAVADO * TEMPO.fisicaHz);
/** B27: degraus de desvio no máximo. */
const APERTO_MAX = 2;
/** B34: abaixo desta velocidade (m/s) um companheiro conta como parado no caminho. */
const VELOCIDADE_PARADO_DESVIO = 1;
/** B38: avanço mínimo (m) rumo ao gol adversário que conta como progresso do portador. */
const PROGRESSO_MIN = 1;
/** B34: a que distância (m) do próprio alvo um corpo parado conta como assentado. */
const DIST_ASSENTADO_DESVIO = 2;
/** B34: folga (m) da linha do campo para o ponto do desvio. */
const MARGEM_DESVIO = 1.5;
/** B27: degraus a mais, já no máximo, sem sair do lugar, até o jogador ir direto para o alvo. */
const DEGRAUS_ENCALHADO = 2;

/** @typedef {'casa' | 'visitante'} Time */
/** @type {ReadonlyArray<Time>} */
const TIMES = ['casa', 'visitante'];

/**
 * @typedef {object} Atleta
 * @property {string} id
 * @property {Time} time
 * @property {number} num
 * @property {string} funcao
 * @property {JogadorEsquema} esquema
 * @property {Corpo} corpo
 * @property {{ x: number, y: number } | null} alvo
 * @property {string} estado
 * @property {boolean} passagem true quando o alvo é de passagem, sem frenagem (D12: ir na bola)
 * @property {{ x: number, y: number } | null} desvio B34: ponto de passagem para contornar um corpo parado; só o movimento usa, o `alvo` do snapshot segue o decidido
 */

/**
 * Cria a simulação.
 *
 * @param {OpcoesSimulacao} opcoes
 * @returns {Simulacao}
 */
export function criarSimulacao(opcoes) {
  return criarNucleoSimulacao(opcoes).sim;
}

/**
 * Cria a simulação junto com os ganchos internos (`Interno`). Não é contrato:
 * serve à IA que dá toques na bola e aos testes das regras.
 *
 * `ajusteInicio` (só testes, B16) troca o início montado pelo cenário: os testes que precisam
 * da bola solta no centro (sem saída de bola) o pedem pela fixture `test/fixtures/bola-solta.js`.
 *
 * @param {OpcoesSimulacao} opcoes
 * @param {(inicio: import('./cenarios.js').InicioCenario) => import('./cenarios.js').InicioCenario} [ajusteInicio]
 * @returns {{ sim: Simulacao, interno: Interno }}
 */
export function criarNucleoSimulacao(opcoes, ajusteInicio) {
  const o = opcoes ?? /** @type {OpcoesSimulacao} */ ({});
  const cenario = o.cenario ?? 'partida';
  const def = obterCenario(cenario);
  if (!def) throw new Error(`Cenário desconhecido: ${String(cenario)}.`);

  const seed = o.seed ?? 0;
  if (!Number.isFinite(seed)) throw new Error(`Seed inválida: ${String(seed)}.`);
  const duracao = o.duracao ?? def.duracaoPadrao;
  if (typeof duracao !== 'number' || !(duracao > 0) || !Number.isFinite(duracao)) {
    throw new Error(`Duração inválida: ${String(duracao)}. Use segundos simulados maiores que zero.`);
  }

  /** @type {Record<Time, Esquema>} */
  const esquemas = { casa: o.casa, visitante: o.visitante };
  for (const time of TIMES) {
    const r = validarEsquema(esquemas[time]);
    if (!r.ok) {
      throw new Error(`Esquema do time ${time} inválido: ${r.erros.join(' ')}`);
    }
    // Cópia: mudar o esquema depois não mexe na simulação em andamento.
    esquemas[time] = structuredClone(esquemas[time]);
  }

  // Todo sorteio (domínio, desarme) passa por aqui: mesma seed, mesma partida.
  const aleatorio = criarAleatorio(seed);

  // B10: início do cenário (contrato 1.5): posição dos 22, bola e dono.
  const inicio = ajusteInicio ? ajusteInicio(montarCenario(cenario, esquemas)) : montarCenario(cenario, esquemas);

  /** @type {Atleta[]} */
  const atletas = [];
  for (const time of TIMES) {
    const ordenados = [...esquemas[time].jogadores].sort((a, b) => a.id - b.id);
    for (const j of ordenados) {
      const p = inicio.posicoes[`${time}-${j.id}`];
      atletas.push({
        id: `${time}-${j.id}`,
        time,
        num: j.id,
        funcao: j.funcao,
        esquema: j,
        corpo: criarJogador({ x: p.x, y: p.y, velMax: j.atributos.velMax, aceleracao: j.atributos.aceleracao }),
        alvo: null,
        estado: 'posicionando',
        passagem: false,
        desvio: null,
      });
    }
  }
  const corpos = atletas.map((a) => a.corpo);

  const bola = criarBola({ x: inicio.bola.x, y: inicio.bola.y });
  /** @type {string | null} */
  let dono = inicio.dono;
  let fase = 'jogo';
  const placar = { casa: 0, visitante: 0 };
  /** @type {Evento[]} */
  const eventos = [];
  /** @type {Snapshot[]} */
  const historico = [];

  let passos = 0;

  /** @type {{ id: string, time: Time } | null} quem tocou na bola por último */
  let ultimoToque = inicio.dono === null ? null : { id: inicio.dono, time: /** @type {Time} */ (inicio.dono.split('-')[0]) };
  /**
   * Pausa de reposição em andamento (a bola fica parada no ponto até `fim`; no escanteio, B27,
   * pode acabar antes, a partir de `minimo`, quando todos estão posicionados).
   * @type {{ fim: number, minimo?: number, cobrador: Atleta | null, proxima: Reposicao | null, saida?: Atleta } | null}
   */
  let pausa = null;
  /**
   * B27 (D27): escanteio da marcação até a cobrança (o primeiro toque): quem cobra, o cobrador, o
   * alvo de cada jogador (id do atleta) e o acompanhamento de cada um (menor distância ao alvo e o passo
   * em que ela caiu pela última vez, para saber quem está travado); null fora do escanteio.
   * @type {{ time: Time, cobrador: Atleta, alvos: Map<string, import('./ia/escanteio.js').AlvoEscanteio>, travado: Map<string, { melhor: number, passo: number }> } | null}
   */
  let escanteio = null;
  /** B16: true entre a saída de bola e o primeiro toque do cobrador: esse toque é um passe (nunca chute nem condução). */
  let passeNaSaida = false;
  /** B25 (D25): quem cobra a saída de bola enquanto o primeiro toque não vem (todos os outros ficam no próprio campo e os adversários fora do círculo central); null fora da saída. */
  /** @type {Atleta | null} */
  let cobradorDaSaida = null;
  /** true enquanto o próximo toque é o primeiro depois de lateral, escanteio ou tiro de meta (sem impedimento). */
  let semImpedimento = false;
  /** @type {Evento | null} passe ainda rolando (resultado null) */
  let passePendente = null;
  /** @type {Evento | null} chute ainda rolando (resultado null) */
  let chutePendente = null;
  /** Quem teve a bola por último e quando cada time a perdeu (fase de posicionamento). */
  const memoriaFases = criarMemoriaFases();
  /** D31: quem fica à frente da bola para a saída quando o time defende (fixo: depende só do esquema). */
  /** @type {Record<Time, Set<number>>} */
  /** B42 (D40): `time.progressao` de cada time (0 em esquema sem o campo). */
  const progressoes = { casa: progressaoDoTime(esquemas.casa), visitante: progressaoDoTime(esquemas.visitante) };
  const deSaida = { casa: jogadoresDeSaida(esquemas.casa), visitante: jogadoresDeSaida(esquemas.visitante) };
  /** B30: quem forma a linha defensiva de cada time (não sai dela para abrir linha de passe; fixo: depende só do esquema). */
  /** @type {Record<Time, Set<number>>} */
  const linhasDefensivas = { casa: linhaDefensiva(esquemas.casa), visitante: linhaDefensiva(esquemas.visitante) };
  /** B30: ponto de linha de passe que cada companheiro do portador tinha na última decisão, por id do esquema (histerese de abrirLinhasDePasse). */
  /** @type {Map<number, import('../nucleo/esquema.js').Ponto>} */
  let linhasAnteriores = new Map();
  /** B39 (D35): quem já ia à área adversária na última decisão (histerese de atacarAreaPeloLado), por time. */
  /** @type {Record<Time, Map<number, import('../nucleo/esquema.js').Ponto>>} */
  let areasAnteriores = { casa: new Map(), visitante: new Map() };
  /** B15: quem cada marcador tinha por zona na última decisão (histerese de ordensDefensivas), por time. */
  /** @type {Record<Time, Map<number, number>>} */
  const zonasAnteriores = { casa: new Map(), visitante: new Map() };
  /** B15: quem foi na bola solta na última decisão (histerese de escolherPerseguidores). */
  /** @type {Record<Time, string | null>} */
  let perseguidoresAnteriores = { casa: null, visitante: null };
  /**
   * B43 (D41): toque curto da condução em velocidade em andamento (a bola rola à frente de quem a conduzia, sem dono):
   * quem deu o toque, o time (a posse segue com ele), se a bola já saiu do raio de controle dele (só então ele a retoma)
   * e o instante até o qual ele pode retomá-la (o previsto no ensaio mais uma folga). null fora do toque.
   * @type {{ id: string, time: Time, saiu: boolean, ate: number } | null}
   */
  let toque = null;
  // B10: quem começa com a bola já tem a posse; quem a acabou de perder começa em transição.
  atualizarMemoriaFases(memoriaFases, posse(), 0);
  if (inicio.perdeuPosse) memoriaFases.perdeu[inicio.perdeuPosse] = 0;
  /** Instante (s) a partir do qual cada jogador pode tentar dominar de novo (depois de uma tentativa ou de um toque). */
  const proximaTentativa = new Map();
  /** D24: quantas vezes o destinatário do passe rolando já tentou dominar (a bola esteve no raio dele); zera a cada toque e a cada passe novo. */
  let tentativasReceptor = 0;
  /** D24: registro dos espirros (para os testes): instante, destinatário, tentativas e distância bola–jogador ao espirrar. */
  const espirros = [];
  /** Instante (s) a partir do qual cada jogador pode tentar outro desarme. */
  const proximoDesarme = new Map();
  /** B39 (D35): instante (s) em que cada defensor pode tentar cortar um cruzamento de novo (cada tentativa é uma por `INTERVALO_TENTATIVA`). */
  /** @type {Map<string, number>} */
  const proximoCorte = new Map();
  /** Instante (s) em que o dono atual passou a ter a bola (B8: só passa ou chuta depois de `TEMPO_MIN_POSSE`). */
  let inicioPosse = 0;
  /** Instante (s) em que o dono atual parou com a bola (B20), ou null se ele está em movimento. */
  /** @type {number | null} */
  let inicioParado = null;
  /** B38: menor distância (m) ao gol adversário alcançada pelo dono atual e o instante em que ela melhorou 1 m. */
  /** @type {{ dist: number, t: number } | null} */
  let progresso = null;
  /** Alvo de condução do dono decidido neste passo de IA (B8), ou null. */
  /** @type {{ x: number, y: number } | null} */
  let alvoConducao = null;
  /** B43: a condução de `alvoConducao` tem campo livre à frente: o dono corre sem frear (passagem, D12). */
  let conducaoLivre = false;
  /**
   * B41 (D39): corrida para quebrar a linha de impedimento em andamento: quem corre (id), o ponto de trás da linha
   * para onde corre, o dono da bola que a motivou e o instante em que começou. No máximo uma por vez (um time só tem a
   * posse). null fora da corrida.
   * @type {{ id: string, time: Time, portador: string, destino: { x: number, y: number }, desde: number } | null}
   */
  let corrida = null;
  /** Posição da bola no fim do passo anterior: ponta inicial do segmento que cruza a linha. */
  const ultima = { x: bola.x, y: bola.y, z: bola.z };
  // B16: a partida começa na fase `saida`: bola no centro e o cobrador (da casa) já com ela, como depois de um gol.
  if (inicio.saida) {
    iniciarReposicao({ fase: 'saida', time: inicio.saida, x: inicio.bola.x, y: inicio.bola.y });
    atualizarMemoriaFases(memoriaFases, posse(), 0);
  }

  /** @returns {Time | null} */
  function posse() {
    if (dono === null) return toque ? toque.time : null;
    const a = atletas.find((x) => x.id === dono);
    return a ? a.time : null;
  }

  /**
   * Quem leva a bola: o dono ou, durante o toque curto da condução em velocidade (B43), quem deu o toque.
   * @returns {Atleta | null}
   */
  function portadorAtual() {
    if (dono !== null) return atleta(dono);
    return toque ? atleta(toque.id) : null;
  }

  /** @param {string} id */
  function atleta(id) {
    const a = atletas.find((x) => x.id === id);
    if (!a) throw new Error(`Jogador desconhecido: ${String(id)}.`);
    return a;
  }

  /** @param {Partial<Evento> & { tipo: string }} e */
  function emitir(e) {
    eventos.push({
      t: passos / TEMPO.fisicaHz,
      tipo: e.tipo,
      time: null,
      de: null,
      para: null,
      x: null,
      y: null,
      xDest: null,
      yDest: null,
      resultado: null,
      ...e,
    });
  }

  /**
   * Time do jogador mais perto do ponto (empate: a casa).
   * @param {number} x
   * @param {number} y
   * @returns {Time}
   */
  function timeMaisProximo(x, y) {
    /** @type {Time} */
    let melhor = 'casa';
    let dMin = Infinity;
    for (const a of atletas) {
      const d = Math.hypot(a.corpo.x - x, a.corpo.y - y);
      if (d < dMin) {
        dMin = d;
        melhor = a.time;
      }
    }
    return melhor;
  }

  /**
   * Quem repõe: o goleiro no tiro de meta, senão o jogador de linha mais perto do ponto.
   * @param {Reposicao} rep
   * @returns {Atleta}
   */
  function escolherCobrador(rep) {
    const doTime = atletas.filter((a) => a.time === rep.time);
    const candidatos = doTime.filter((a) => (rep.fase === 'tiro_meta') === (a.funcao === 'goleiro'));
    let melhor = candidatos[0];
    let dMin = Infinity;
    for (const a of candidatos) {
      const d = Math.hypot(a.corpo.x - rep.x, a.corpo.y - rep.y);
      if (d < dMin) {
        dMin = d;
        melhor = a;
      }
    }
    return melhor;
  }

  /**
   * Para a bola no ponto e a deixa no chão.
   * @param {number} x
   * @param {number} y
   */
  function pousarBola(x, y) {
    bola.x = x;
    bola.y = y;
    bola.z = BOLA.raio;
    bola.vx = 0;
    bola.vy = 0;
    bola.vz = 0;
    bola.quiques = 0;
    bola.vzImpacto = 0;
    ultima.x = x;
    ultima.y = y;
    ultima.z = BOLA.raio;
  }

  /**
   * Começa uma reposição: gol (a bola fica na rede e depois vem a saída), lateral,
   * escanteio, tiro de meta, tiro livre ou saída de bola.
   * @param {Reposicao} rep
   * @param {Atleta} [cobradorFixo] cobrador já escolhido (B31: o da saída depois do gol)
   */
  function iniciarReposicao(rep, cobradorFixo) {
    fase = rep.fase;
    escanteio = null;
    toque = null;
    pousarBola(rep.x, rep.y);
    if (rep.fase === 'gol') {
      dono = null;
      semImpedimento = false;
      // B31 (D25): a pausa dura PAUSA_GOL s e segue até todos (menos quem vai cobrar) estarem no próprio campo, com limite.
      const proxima = saidaDoGol(rep.time);
      pausa = { fim: passos + PASSOS_PAUSA_GOL_MAX, minimo: passos + PASSOS_PAUSA_GOL, cobrador: null, proxima, saida: escolherCobrador(proxima) };
      return;
    }
    const cobrador = cobradorFixo || escolherCobrador(rep);
    cobrador.corpo.x = rep.x;
    cobrador.corpo.y = rep.y;
    cobrador.corpo.vx = 0;
    cobrador.corpo.vy = 0;
    cobrador.alvo = { x: rep.x, y: rep.y };
    cobrador.estado = 'reposicao';
    cobrador.passagem = false;
    dono = cobrador.id;
    inicioPosse = passos / TEMPO.fisicaHz;
    ultimoToque = { id: cobrador.id, time: cobrador.time };
    passeNaSaida = rep.fase === 'saida';
    cobradorDaSaida = passeNaSaida ? cobrador : null;
    if (passeNaSaida) forcarPosicaoDaSaida();
    semImpedimento = rep.fase === 'lateral' || rep.fase === 'escanteio' || rep.fase === 'tiro_meta';
    if (rep.fase !== 'saida') {
      emitir({ tipo: rep.fase, time: rep.time, de: cobrador.id, x: rep.x, y: rep.y });
    }
    pausa = { fim: passos + PASSOS_PAUSA_REPOSICAO, cobrador, proxima: null };
    if (rep.fase === 'escanteio') iniciarEscanteio(rep, cobrador);
  }

  /**
   * B27 (D27): monta o escanteio: alvos dos dois times (fixos até a cobrança) e a pausa que espera
   * todos se posicionarem.
   * @param {Reposicao} rep
   * @param {Atleta} cobrador
   */
  function iniciarEscanteio(rep, cobrador) {
    const canto = { x: rep.x, y: rep.y };
    const defensor = oposto(rep.time);
    /** @type {Map<string, import('./ia/escanteio.js').AlvoEscanteio>} */
    const alvos = new Map();
    /** @param {Time} time posição atual de cada jogador do time, por id do esquema */
    const posicoesDe = (time) => new Map(atletas.filter((a) => a.time === time).map((a) => [a.num, { x: a.corpo.x, y: a.corpo.y }]));
    for (const [num, alvo] of alvosEscanteioAtaque(esquemas[rep.time], rep.time, canto, cobrador.num, posicoesDe(rep.time))) {
      alvos.set(`${rep.time}-${num}`, alvo);
    }
    for (const [num, alvo] of alvosEscanteioDefesa(esquemas[defensor], defensor, canto, posicoesDe(defensor))) {
      alvos.set(`${defensor}-${num}`, alvo);
    }
    escanteio = { time: rep.time, cobrador, alvos, travado: new Map() };
    pausa = { fim: passos + PASSOS_PAUSA_ESCANTEIO_MAX, minimo: passos + PASSOS_PAUSA_REPOSICAO, cobrador, proxima: null };
  }

  /**
   * B27: quanto o jogador está travado a caminho do seu lugar no escanteio: a cada `ESPERA_TRAVADO` s sem chegar
   * `PROGRESSO_MIN_ESCANTEIO` m mais perto do alvo, sobe um degrau (no máximo `APERTO_MAX`), e o desvio dele
   * dá uma volta maior. Volta a 0 quando ele anda de novo.
   * @param {Atleta} a
   * @param {import('./ia/escanteio.js').AlvoEscanteio} alvo
   * @returns {number}
   */
  function apertoDoEscanteio(a, alvo) {
    if (!escanteio) return 0;
    const d = Math.hypot(a.corpo.x - alvo.x, a.corpo.y - alvo.y);
    let t = escanteio.travado.get(a.id);
    if (!t || d < t.melhor - PROGRESSO_MIN_ESCANTEIO) {
      t = { melhor: d, passo: passos };
      escanteio.travado.set(a.id, t);
    }
    const degraus = Math.floor((passos - t.passo) / PASSOS_TRAVADO);
    if (degraus >= APERTO_MAX + DEGRAUS_ENCALHADO) {
      // Deu todas as voltas e continua sem chegar: vai para o lugar (como a reposição, que põe o cobrador na bola).
      colocarNoAlvo(a, alvo);
      escanteio.travado.delete(a.id);
      return 0;
    }
    return Math.min(APERTO_MAX, degraus);
  }

  /**
   * B27: põe o jogador parado no alvo do escanteio, se for um lugar que ele precisa ocupar (`area`, `entrada`,
   * `zona`; quem `fica` ou fica para a saída só precisa estar fora da área, e já está no próprio alvo se o
   * alcançar).
   * @param {Atleta} a
   * @param {import('./ia/escanteio.js').AlvoEscanteio} alvo
   */
  function colocarNoAlvo(a, alvo) {
    a.corpo.x = alvo.x;
    a.corpo.y = alvo.y;
    a.corpo.vx = 0;
    a.corpo.vy = 0;
  }

  /** B27: no fim do prazo da pausa, quem ainda não chegou vai para o lugar (a cobrança não sai com a área desfalcada). */
  function colocarRetardatarios() {
    if (!escanteio) return;
    for (const a of atletas) {
      const alvo = escanteio.alvos.get(a.id);
      if (!alvo) continue;
      const fora = Math.hypot(a.corpo.x - alvo.x, a.corpo.y - alvo.y) > TOLERANCIA_ESCANTEIO;
      const guarda = alvo.papel === 'fica' || alvo.papel === 'saida';
      if (guarda ? naPropriaArea(oposto(escanteio.time), a.corpo) : fora) colocarNoAlvo(a, alvo);
    }
  }

  /**
   * B27: o escanteio pode ser cobrado? Sim quando todos estão posicionados (cada um a até
   * `TOLERANCIA_ESCANTEIO` m do alvo; quem `fica`, e quem fica para a saída, só precisa estar fora da
   * grande área atacada). O travamento é tratado por jogador (`apertoDoEscanteio`), não pela soma de todos.
   */
  function escanteioPronto() {
    if (!escanteio) return true;
    const e = escanteio;
    let falta = 0;
    for (const a of atletas) {
      const alvo = e.alvos.get(a.id);
      if (!alvo) continue;
      if (alvo.papel === 'fica' || alvo.papel === 'saida') {
        if (naPropriaArea(oposto(e.time), a.corpo)) falta += 1;
        continue;
      }
      falta += Math.max(0, Math.hypot(a.corpo.x - alvo.x, a.corpo.y - alvo.y) - TOLERANCIA_ESCANTEIO);
    }
    return falta === 0;
  }

  /**
   * B25 (D25): time que cobra a saída de bola que vem aí ou que está parada (pausa do gol, pausa da saída e
   * até o primeiro toque), ou null se não há saída em andamento.
   * @returns {Time | null}
   */
  function timeDaSaida() {
    if (cobradorDaSaida) return cobradorDaSaida.time;
    return pausa && pausa.proxima && pausa.proxima.fase === 'saida' ? pausa.proxima.time : null;
  }

  /**
   * B25 (D25): até o primeiro toque da saída de bola, ninguém está no campo adversário e os adversários de quem
   * cobra ficam fora do círculo central. O alvo de cada um já respeita isso (decidirAlvos); aqui o corpo é
   * recolocado se um empurrão de colisão, a inércia ou o ponto de partida o tiraram do lugar. O cobrador fica
   * na bola, dentro do próprio campo.
   */
  function forcarPosicaoDaSaida() {
    if (!cobradorDaSaida) return;
    projetarNaSaida();
    // D11: a projeção de cada corpo isolado pode juntar dois na mesma borda; separa os pares e projeta de novo
    // até os dois requisitos (região permitida e distância mínima) valerem juntos.
    for (let it = 0; it < ITERACOES_SAIDA && !saidaConsistente(); it++) {
      resolverColisoes(corpos);
      projetarNaSaida();
    }
  }

  /** Projeta cada corpo na região permitida da saída (campo próprio; adversários fora do círculo). */
  function projetarNaSaida() {
    for (const a of atletas) {
      const c = a.corpo;
      const p = a === cobradorDaSaida ? restringirNaSaida(c, a.time, false, 0) : restringirNaSaida(c, a.time, a.time !== cobradorDaSaida.time);
      c.x = p.x;
      c.y = p.y;
    }
  }

  /** true se nenhum par de corpos está a menos de DIST_MIN (tolerância de 1 mm, D11). */
  function saidaConsistente() {
    for (let i = 0; i < corpos.length; i++) {
      for (let k = i + 1; k < corpos.length; k++) {
        if (Math.hypot(corpos[i].x - corpos[k].x, corpos[i].y - corpos[k].y) < DIST_MIN - 1e-4) return false;
      }
    }
    return true;
  }

  /**
   * B31 (D25): na pausa do gol, todos (menos o futuro cobrador, que é posto na bola) já estão na região da saída:
   * no próprio campo e, para os adversários de quem cobra, fora do círculo central.
   */
  function saidaPronta() {
    const proxima = pausa && pausa.proxima;
    if (!proxima || proxima.fase !== 'saida') return true;
    for (const a of atletas) {
      const c = a.corpo;
      if (a === pausa.saida) {
        // o futuro cobrador chega perto da bola; o último passo até ela é o único "teletransporte" permitido
        if (Math.hypot(c.x - proxima.x, c.y - proxima.y) > 0.5) return false;
        continue;
      }
      const p = restringirNaSaida(c, a.time, a.time !== proxima.time);
      if (Math.hypot(p.x - c.x, p.y - c.y) > 0.05) return false;
      if (Math.hypot(c.x - proxima.x, c.y - proxima.y) < DIST_MIN + 0.01) return false;
    }
    return true;
  }

  /** Fim da pausa: começa a próxima reposição (saída depois do gol) ou volta ao jogo. */
  function encerrarPausa() {
    const p = pausa;
    pausa = null;
    if (p && p.proxima) iniciarReposicao(p.proxima, p.saida);
    else fase = 'jogo';
  }

  /**
   * Fecha os eventos de passe e chute que ainda rolavam quando a bola saiu.
   * @param {boolean} gol
   */
  function resolverPendentesNaSaida(gol) {
    if (passePendente) passePendente.resultado = 'errado';
    if (chutePendente) chutePendente.resultado = gol ? 'gol' : 'fora';
    passePendente = null;
    tentativasReceptor = 0;
    chutePendente = null;
  }

  /** Vigia a bola: saída pela lateral ou pela linha de fundo, ou gol. */
  function verificarSaida() {
    const saida = detectarSaida(ultima, bola);
    if (!saida) return;
    const gol = saida.tipo === 'gol';
    resolverPendentesNaSaida(gol);
    const rep = decidirReposicao(saida, ultimoToque ? ultimoToque.time : null, timeMaisProximo(saida.x, saida.y));
    if (gol) {
      placar[rep.time] += 1;
      const autor = ultimoToque && ultimoToque.time === rep.time ? ultimoToque.id : null;
      emitir({ tipo: 'gol', time: rep.time, de: autor, x: saida.x, y: saida.y });
    }
    iniciarReposicao(rep);
  }

  /**
   * Registra um toque na bola: guarda o último toque, fecha o passe ou o chute
   * que rolava e, se havia pausa de reposição, devolve a bola ao jogo.
   * @param {Atleta} a
   */
  function tocar(a) {
    if (passePendente) {
      // O próprio passador retomar a bola fecha o passe como errado: não chegou a ninguém.
      if (passePendente.de === a.id) passePendente.resultado = 'errado';
      else passePendente.resultado = a.time === passePendente.time ? 'certo' : 'interceptado';
      passePendente = null;
    }
    // D24: a marca de tentativa do destinatario vale so para o passe que rolava; quem toca a encerra.
    tentativasReceptor = 0;
    if (chutePendente && chutePendente.time !== a.time) {
      chutePendente.resultado = a.funcao === 'goleiro' ? 'defesa' : 'bloqueado';
      chutePendente = null;
    }
    ultimoToque = { id: a.id, time: a.time };
    passeNaSaida = false;
    cobradorDaSaida = null;
    escanteio = null;
    toque = null;
    // Quem dá o toque não tenta dominar (nem vai atrás) a própria bola logo em seguida.
    proximaTentativa.set(a.id, passos / TEMPO.fisicaHz + INTERVALO_TENTATIVA);
    semImpedimento = false;
    if (pausa && fase !== 'gol' && fase !== 'fim') {
      pausa = null;
      fase = 'jogo';
    }
  }

  /**
   * `a` passa a controlar a bola (muda `dono`). Se o time dele não era o do último
   * toque (ou `recuperou` for true), o time recupera a posse: evento `recuperacao`.
   * @param {Atleta} a
   * @param {boolean} [recuperou] força a `recuperacao` (desarme)
   */
  function dominar(a, recuperou = false) {
    const mudouTime = recuperou || (ultimoToque !== null && ultimoToque.time !== a.time);
    tocar(a);
    dono = a.id;
    inicioPosse = passos / TEMPO.fisicaHz;
    bola.z = BOLA.raio;
    bola.vz = 0;
    bola.quiques = 0;
    bola.vzImpacto = 0;
    if (mudouTime) emitir({ tipo: 'recuperacao', time: a.time, de: a.id, x: a.corpo.x, y: a.corpo.y });
  }

  /**
   * B43 (D41): quem deu o toque curto da condução em velocidade alcançou a bola e volta a controlá-la. Não é domínio
   * novo: sem evento (retomar a própria bola não é `recuperacao`), sem zerar `inicioPosse` (o relógio da posse e o
   * avanço da B38 seguem contando desde o primeiro domínio, D44).
   * @param {Atleta} a
   */
  function retomarToque(a) {
    toque = null;
    dono = a.id;
    tentativasReceptor = 0;
    bola.z = BOLA.raio;
    bola.vz = 0;
    bola.quiques = 0;
    bola.vzImpacto = 0;
  }

  /**
   * B43 (D41): o jogador de linha que conduz com campo livre à frente dá o toque curto: a bola sai rasteira rumo ao
   * alvo da condução, sem dono, e ele corre atrás dela (`decidirAlvos`). A posse segue com o time e nada vira evento.
   * @param {Atleta} a o portador
   * @param {{ x: number, y: number }} alvo alvo da condução
   * @param {ReadonlyArray<import('./ia/com-bola.js').JogadorIA>} adversarios
   * @returns {boolean} true se deu o toque (senão ele conduz colada)
   */
  function tocarAdiante(a, alvo, adversarios) {
    if (a.funcao === 'goleiro') return false;
    const plano = planejarToque({
      portador: paraIA(a),
      alvo,
      adversarios,
      afastamento: TOQUE_MIN + (TOQUE_MAX - TOQUE_MIN) * aleatorio.proximo(),
    });
    if (!plano) return false;
    tocar(a);
    dono = null;
    bola.x = a.corpo.x;
    bola.y = a.corpo.y;
    bola.z = BOLA.raio;
    bola.vx = plano.direcao.x * plano.velocidade;
    bola.vy = plano.direcao.y * plano.velocidade;
    bola.vz = 0;
    bola.quiques = 0;
    bola.vzImpacto = 0;
    toque = { id: a.id, time: a.time, saiu: false, ate: passos / TEMPO.fisicaHz + plano.tempo + TOQUE_FOLGA_PRAZO };
    return true;
  }

  /**
   * B39: toque de defesa (espalmada do goleiro, corte do cruzamento) que tira a bola do ataque: o defensor toca e, se o
   * último toque era do adversário, o time dele ganha a posse (evento `recuperacao`, como na interceptação normal).
   * Sem isso o domínio seguinte, do mesmo time, não emitiria o evento (o último toque já seria dele).
   * @param {Atleta} a
   */
  function tocarRecuperando(a) {
    const mudouTime = ultimoToque !== null && ultimoToque.time !== a.time;
    tocar(a);
    if (mudouTime) emitir({ tipo: 'recuperacao', time: a.time, de: a.id, x: a.corpo.x, y: a.corpo.y });
  }

  /**
   * `de` tira a bola de `portador`: evento `desarme`, depois `recuperacao`.
   * @param {Atleta} de
   * @param {Atleta} portador
   */
  function desarmar(de, portador) {
    emitir({ tipo: 'desarme', time: de.time, de: de.id, para: portador.id, x: portador.corpo.x, y: portador.corpo.y });
    const t = passos / TEMPO.fisicaHz;
    // Quem perdeu a bola não a retoma nem desarma de volta na hora.
    proximoDesarme.set(portador.id, t + INTERVALO_DESARME);
    dominar(de, true);
    // A bola vai com quem desarmou já neste passo (ele está a até 1,2 m dela, fora do raio de controle).
    bola.x = de.corpo.x;
    bola.y = de.corpo.y;
    bola.vx = de.corpo.vx;
    bola.vy = de.corpo.vy;
    proximaTentativa.set(portador.id, t + INTERVALO_TENTATIVA);
  }

  /**
   * Bola solta ao alcance: quem está a menos do raio de controle (do mais perto
   * ao mais longe) tenta dominar, no máximo uma vez a cada `INTERVALO_TENTATIVA`.
   * O goleiro (B9) tem alcance maior e tenta a defesa pelo atributo `goleiro`.
   *
   * D24: o destinatário de um passe rolando (jogador de linha) tenta a cada passo de
   * física enquanto a bola está no raio de controle, com a velocidade da bola pesando
   * menos. Se a bola sai do raio sem ser dominada, ele errou: ver `espirrarBola`.
   */
  function tentarDominios() {
    const t = passos / TEMPO.fisicaHz;
    if (toque) {
      // B43: o toque curto só é retomado depois de a bola sair do raio de controle; passado o prazo (barrado no caminho) vira disputa comum.
      const dele = atleta(toque.id).corpo;
      if (!toque.saiu && Math.hypot(dele.x - bola.x, dele.y - bola.y) > JOGADOR.raioControle) toque.saiu = true;
      if (t > toque.ate) toque = null;
    }
    const receptor = destinatarioDoPasse();
    const perto = atletas
      .map((a) => ({ a, d: Math.hypot(a.corpo.x - bola.x, a.corpo.y - bola.y) }))
      .filter((c) => {
        if (c.a === receptor) return bola.z <= ALTURA_DOMINIO && c.d <= JOGADOR.raioControle;
        if (t < (proximaTentativa.get(c.a.id) ?? 0)) return false;
        if (c.a.funcao === 'goleiro') return c.d <= ALCANCE_DEFESA && momentoDeDefender(c.a.corpo, bola);
        return bola.z <= ALTURA_DOMINIO && c.d <= JOGADOR.raioControle;
      })
      .sort((p, q) => p.d - q.d);
    for (const { a, d } of perto) {
      const ehReceptor = a === receptor;
      if (!ehReceptor) proximaTentativa.set(a.id, t + INTERVALO_TENTATIVA);
      const velocidadeRelativa = Math.hypot(bola.vx - a.corpo.vx, bola.vy - a.corpo.vy);
      const ok =
        a.funcao === 'goleiro'
          ? tentarDefesa({ goleiro: a.esquema.atributos.goleiro, velocidadeRelativa, distancia: d, altura: bola.z }, aleatorio)
          : tentarDominio(
              { controle: a.esquema.atributos.controle, velocidadeRelativa, altura: bola.z, destinatario: ehReceptor },
              aleatorio,
            );
      if (ok) {
        if (toque && toque.id === a.id) retomarToque(a);
        else dominar(a);
        return;
      }
      if (a.funcao === 'goleiro' && espalmar(a, velocidadeRelativa)) return;
      if (ehReceptor) tentativasReceptor += 1;
    }
    // Ninguém dominou e a bola já saiu do raio do destinatário que tentou: erro dele.
    if (receptor && tentativasReceptor > 0 && Math.hypot(receptor.corpo.x - bola.x, receptor.corpo.y - bola.y) > JOGADOR.raioControle) {
      if (noChao(bola)) espirrarBola(receptor);
      else errarDominioNoAr(receptor);
    }
  }

  /**
   * B39 (D35): o goleiro não segurou um chute forte ao alcance: pode espalmá-lo (`espalmarChute`). Espalmou: o goleiro toca
   * na bola (o chute fecha como `defesa`, emite `recuperacao` e o último toque é dele, então a bola para fora pela linha de
   * fundo é escanteio de quem chutou) e a bola sai para o fundo ou para o lado. Só vale para um chute (`chutePendente`) do adversário.
   * @param {Atleta} a o goleiro
   * @param {number} velocidadeRelativa m/s, bola em relação ao goleiro
   * @returns {boolean} true se espalmou
   */
  function espalmar(a, velocidadeRelativa) {
    if (!chutePendente || chutePendente.time === a.time) return false;
    const e = espalmarChute({ time: a.time, bola, velocidadeRelativa }, aleatorio);
    if (!e) return false;
    tocarRecuperando(a);
    bola.vx = e.vx;
    bola.vy = e.vy;
    bola.vz = e.vz;
    return true;
  }

  /**
   * B39 (D35): com um cruzamento em jogo (passe pendente do toque `cruzamento`), os defensores de linha do time que defende
   * (dentro da própria grande área, a até `ALCANCE_CORTE` m da bola) tentam cortá-lo, do mais perto ao mais longe, uma
   * vez a cada `INTERVALO_TENTATIVA` cada um. Cortou: o defensor toca na bola (o passe fecha como `interceptado`, o último
   * toque é dele) e a bola sai para a linha de fundo (escanteio do atacante) ou é afastada para dentro do campo.
   * @returns {boolean} true se alguém cortou
   */
  function cortarCruzamentoEmVoo() {
    if (!passePendente || !ehCruzamento(passePendente)) return false;
    const atacante = passePendente.time;
    const t = passos / TEMPO.fisicaHz;
    const candidatos = atletas
      .filter((a) => a.time !== atacante && a.funcao !== 'goleiro' && t >= (proximoCorte.get(a.id) ?? 0) && podeCortar(a.time, a.corpo, bola))
      .map((a) => ({ a, d: Math.hypot(a.corpo.x - bola.x, a.corpo.y - bola.y) }))
      .sort((p, q) => p.d - q.d);
    for (const { a } of candidatos) {
      proximoCorte.set(a.id, t + INTERVALO_TENTATIVA);
      if (aleatorio.proximo() >= probabilidadeCorte(a.esquema.atributos.desarme)) continue;
      const corte = cortarCruzamento({ time: a.time, bola }, aleatorio);
      tocarRecuperando(a);
      bola.vx = corte.vx;
      bola.vy = corte.vy;
      bola.vz = corte.vz;
      return true;
    }
    return false;
  }

  /**
   * B32 (D24): o destinatário não dominou uma bola alta (fora do chão) e ela saiu do raio dele.
   * Só o passe fecha como `errado` e a marca de tentativa dele zera; a bola não muda de estado
   * e segue a física (sem espirro, sem zerar a altura). Ela cai ou quica e vira disputa comum.
   * @param {Atleta} a
   */
  function errarDominioNoAr(a) {
    if (passePendente) passePendente.resultado = 'errado';
    passePendente = null;
    tentativasReceptor = 0;
    proximaTentativa.set(a.id, passos / TEMPO.fisicaHz + INTERVALO_TENTATIVA);
  }

  /**
   * D24: o destinatário (jogador de linha) do passe que ainda rola, ou null. Sem passe
   * rolando, zera a marca de tentativa (B43: a não ser no toque curto, em que o destinatário é quem o deu).
   * @returns {Atleta | null}
   */
  function destinatarioDoPasse() {
    if (!passePendente || passePendente.para === null || passePendente.para === passePendente.de) {
      // B43 (D41): sem passe rolando, quem deu o toque curto da condução em velocidade é o "destinatário" da própria
      // bola (domínio D24 a cada passo) depois que ela saiu do raio de controle dele.
      if (toque && toque.saiu) return atleta(toque.id);
      tentativasReceptor = 0;
      return null;
    }
    const a = atleta(passePendente.para);
    if (a.funcao === 'goleiro') return null;
    return a;
  }

  /**
   * D24: o destinatário errou o domínio. A bola não segue o caminho: espirra e para a
   * 1–3 m dele, em direção e distância sorteadas (gerador com seed), rente ao chão e
   * devagar, e vira disputa (sem dono; o passe fecha como `errado`). O destinatário só
   * tenta de novo depois de `INTERVALO_TENTATIVA`.
   * @param {Atleta} a
   */
  function espirrarBola(a) {
    // B43: quem erra a retomada do próprio toque curto também espirra a bola, mas isso não é erro de passe (fora dos registros da D24).
    if (!(toque && toque.id === a.id)) {
      espirros.push({
        t: passos / TEMPO.fisicaHz,
        id: a.id,
        tentativas: tentativasReceptor,
        distancia: Math.hypot(a.corpo.x - bola.x, a.corpo.y - bola.y),
      });
    }
    const { vx, vy } = sortearEspirro(a.corpo, bola, aleatorio);
    bola.vx = vx;
    bola.vy = vy;
    bola.vz = 0;
    bola.z = BOLA.raio;
    bola.quiques = 0;
    bola.vzImpacto = 0;
    if (passePendente) passePendente.resultado = 'errado';
    passePendente = null;
    toque = null;
    tentativasReceptor = 0;
    proximaTentativa.set(a.id, passos / TEMPO.fisicaHz + INTERVALO_TENTATIVA);
  }

  /**
   * Portador com adversário no raio de desarme: cada adversário (do mais perto ao
   * mais longe) tenta o desarme, no máximo uma vez a cada `INTERVALO_DESARME`.
   * @param {Atleta} portador
   */
  function tentarDesarmes(portador) {
    // B9: o goleiro com a bola na própria grande área não é desarmado.
    if (portador.funcao === 'goleiro' && naPropriaArea(portador.time, portador.corpo)) return;
    const t = passos / TEMPO.fisicaHz;
    const perto = atletas
      .filter((a) => a.time !== portador.time)
      .map((a) => ({ a, d: Math.hypot(a.corpo.x - portador.corpo.x, a.corpo.y - portador.corpo.y) }))
      .filter((c) => c.d <= JOGADOR.raioDesarme && t >= (proximoDesarme.get(c.a.id) ?? 0))
      .sort((p, q) => p.d - q.d);
    for (const { a } of perto) {
      proximoDesarme.set(a.id, t + INTERVALO_DESARME);
      if (tentarDesarme(a.esquema.atributos.desarme, portador.esquema.atributos.controle, aleatorio)) {
        desarmar(a, portador);
        return;
      }
    }
  }

  /** @param {string} id */
  function registrarToque(id) {
    tocar(atleta(id));
  }

  /**
   * @param {PasseRegistrado} p
   * @returns {boolean}
   */
  function registrarPasse(p) {
    const passador = atleta(p.de);
    const receptor = atleta(p.para);
    const isento = semImpedimento;
    const adversarios = atletas.filter((a) => a.time !== passador.time).map((a) => a.corpo);
    const impedido = !isento && estaImpedido(passador.time, bola, receptor.corpo, adversarios);
    tocar(passador);
    dono = null;
    emitir({
      tipo: 'passe',
      time: passador.time,
      de: passador.id,
      para: receptor.id,
      x: bola.x,
      y: bola.y,
      xDest: p.xDest,
      yDest: p.yDest,
      resultado: impedido ? 'impedimento' : null,
    });
    if (impedido) {
      // Apito: a bola para onde o impedido estava e o adversário cobra o tiro livre.
      iniciarReposicao({
        fase: 'tiro_livre',
        time: oposto(passador.time),
        ...limitarAoCampoMetros(receptor.corpo),
      });
    } else {
      passePendente = eventos[eventos.length - 1];
    }
    return impedido;
  }

  /** @param {ChuteRegistrado} c */
  function registrarChute(c) {
    const a = atleta(c.de);
    tocar(a);
    dono = null;
    emitir({ tipo: 'chute', time: a.time, de: a.id, x: bola.x, y: bola.y, xDest: c.xDest, yDest: c.yDest });
    chutePendente = eventos[eventos.length - 1];
  }

  /**
   * Ordens de pressão, cobertura e marcação (B6) do time, se ele defende (o
   * adversário teve a bola por último). Ficam de fora quem disputa a bola solta,
   * quem repõe e o dono da bola.
   * @param {Time} time
   * @param {Map<number, { x: number, y: number }>} base alvos de posicionamento do time
   * @param {Record<Time, string | null>} perseguidores
   */
  function ordensDoTime(time, base, perseguidores) {
    if (memoriaFases.ultimaPosse !== oposto(time)) {
      zonasAnteriores[time] = new Map();
      return new Map();
    }
    const donoAtleta = dono !== null ? atleta(dono) : null;
    const doTime = atletas.filter((a) => a.time === time);
    const ocupados = new Set(
      doTime
        .filter((a) => a.id === perseguidores[time] || a.id === dono || (pausa !== null && pausa.cobrador === a))
        .map((a) => a.num),
    );
    const dePosicao = (/** @type {Atleta} */ a) => ({ num: a.num, x: a.corpo.x, y: a.corpo.y });
    const portadorAtleta = dono !== null && !pausa && fase === 'jogo' ? atleta(dono) : null;
    const ordens = ordensDefensivas({
      esquema: esquemas[time],
      time,
      jogadores: doTime.map(dePosicao),
      adversarios: atletas.filter((a) => a.time !== time).map(dePosicao),
      base,
      portador: portadorAtleta && portadorAtleta.time !== time ? dePosicao(portadorAtleta) : null,
      comBola: donoAtleta && donoAtleta.time !== time ? donoAtleta.num : null,
      ocupados,
      zonasAnteriores: zonasAnteriores[time],
    });
    zonasAnteriores[time] = new Map(
      [...ordens].flatMap(([num, ordem]) => (ordem.zona == null ? [] : [/** @type {[number, number]} */ ([num, ordem.zona])])),
    );
    return ordens;
  }

  /**
   * @param {Atleta} a
   * @returns {import('./ia/com-bola.js').JogadorIA}
   */
  function paraIA(a) {
    const c = a.corpo;
    return { id: a.id, num: a.num, funcao: a.funcao, x: c.x, y: c.y, vx: c.vx, vy: c.vy, velMax: c.velMax, aceleracao: c.aceleracao };
  }

  /**
   * B40 (D38): linha de impedimento de cada time (no eixo de ataque dele), só com a bola rolando e fora das
   * cobranças sem impedimento (B4); null fora disso.
   * @returns {Record<Time, number> | null}
   */
  function linhasDeImpedimento() {
    if (fase !== 'jogo' || pausa || semImpedimento) return null;
    return {
      casa: linhaDeImpedimento('casa', bola, atletas.filter((o) => o.time === 'visitante').map((o) => o.corpo)),
      visitante: linhaDeImpedimento('visitante', bola, atletas.filter((o) => o.time === 'casa').map((o) => o.corpo)),
    };
  }

  /**
   * B41 (D39): mantém ou inicia a corrida para quebrar a linha de impedimento (a cada passo de IA, antes de o portador
   * decidir). Acaba em `DURACAO_CORRIDA` s sem passe, quando o corredor fica impedido, quando quem leva a bola muda
   * (passe, chute, perda) ou quando a bola para de rolar. Sem corrida, o portador (jogador de linha, com a
   * bola rolando e o time dele em posse) pode iniciar uma (`escolherCorredor`).
   */
  function atualizarCorrida() {
    const agora = passos / TEMPO.fisicaHz;
    const linhas = linhasDeImpedimento();
    if (corrida) {
      const corredor = atleta(corrida.id);
      const adversarios = atletas.filter((o) => o.time !== corrida.time).map((o) => paraIA(o));
      if (
        !linhas ||
        portadorAtual()?.id !== corrida.portador ||
        corridaAcabou({ decorrido: agora - corrida.desde, time: corrida.time, corredor: paraIA(corredor), bola, adversarios })
      ) {
        corrida = null;
      }
    }
    const portador = portadorAtual();
    if (corrida || !linhas || !portador || portador.funcao === 'goleiro') return;
    const escolhido = escolherCorredor({
      time: portador.time,
      portador: paraIA(portador),
      companheiros: atletas.filter((o) => o.time === portador.time && o !== portador).map((o) => paraIA(o)),
      adversarios: atletas.filter((o) => o.time !== portador.time).map((o) => paraIA(o)),
      linha: linhas[portador.time],
      progressao: progressoes[portador.time],
    });
    if (escolhido) corrida = { id: escolhido.id, time: portador.time, portador: portador.id, destino: escolhido.destino, desde: agora };
  }

  /**
   * IA com a bola (B8): o dono da bola em jogo chuta, passa ou conduz. O passe e
   * o chute saem já neste passo (com erro de execução); a condução vira o alvo
   * do dono em `decidirAlvos`.
   */
  function agirComBola() {
    alvoConducao = null;
    conducaoLivre = false;
    // B43: bola solta do toque curto: nada a decidir, e o relógio da posse e o avanço seguem como estão (D44).
    if (toque && dono === null && !pausa && fase === 'jogo') return;
    if (dono === null || pausa || fase !== 'jogo') {
      inicioParado = null;
      progresso = null;
      return;
    }
    const a = atleta(dono);
    // B20: quanto tempo o dono está parado com a bola (a contagem recomeça a cada troca de dono).
    const agora = passos / TEMPO.fisicaHz;
    if (inicioParado !== null && inicioParado < inicioPosse) inicioParado = null;
    if (Math.hypot(a.corpo.vx, a.corpo.vy) >= VELOCIDADE_PARADO) inicioParado = null;
    else if (inicioParado === null) inicioParado = agora;
    // B38: 'sem progresso' mede avanço rumo ao gol, não velocidade: quem conduz de lado sem ganhar PROGRESSO_MIN m em TEMPO_PARADO_MAX s também decide.
    const golX = a.time === 'casa' ? CAMPO.comprimento : 0;
    const distGol = Math.hypot(golX - a.corpo.x, CAMPO.largura / 2 - a.corpo.y);
    if (progresso === null || progresso.t < inicioPosse) progresso = { dist: distGol, t: Math.max(agora, inicioPosse) };
    else if (distGol <= progresso.dist - PROGRESSO_MIN) progresso = { dist: distGol, t: agora };
    const semAvanco = a.funcao !== 'goleiro' && (agora - progresso.t >= TEMPO_PARADO_MAX - 1e-9 || agora - inicioPosse >= tetoDePosse(progressoes[a.time]));
    const semProgresso = semAvanco || (inicioParado !== null && agora - inicioParado >= TEMPO_PARADO_MAX - 1e-9);
    const espera = a.funcao === 'goleiro' ? TEMPO_SEGURAR_GOLEIRO : TEMPO_MIN_POSSE;
    const companheiros = atletas.filter((x) => x.time === a.time && x !== a).map(paraIA);
    const adversarios = atletas.filter((x) => x.time !== a.time).map(paraIA);
    if (passos / TEMPO.fisicaHz - inicioPosse < espera - 1e-9) {
      // B29 (D28): enquanto olha o jogo (TEMPO_MIN_POSSE) o jogador de linha já segue na direção da condução, em vez de parar.
      if (a.funcao !== 'goleiro' && !passeNaSaida && !(escanteio && escanteio.cobrador === a)) {
        alvoConducao = alvoDeConducao(a.time, paraIA(a), adversarios, progressoes[a.time]);
        conducaoLivre = campoLivre(a.corpo, alvoConducao, adversarios);
      }
      return;
    }
    if (escanteio && escanteio.cobrador === a && cruzarEscanteio(a, adversarios)) return;
    const decisao = decidirComBola({
      time: a.time,
      portador: paraIA(a),
      esquema: a.esquema,
      companheiros,
      adversarios,
      passeObrigatorio: passeNaSaida,
      semProgresso,
      progressao: progressoes[a.time],
      corrida: corrida && corrida.portador === a.id ? { id: corrida.id, destino: corrida.destino } : undefined,
    });
    if (decisao.tipo === 'conduzir') {
      // B43 (D41): com campo livre à frente o jogador de linha adianta a bola e corre até ela; senão conduz colada.
      if (tocarAdiante(a, decisao.alvo, adversarios)) return;
      alvoConducao = decisao.alvo;
      conducaoLivre = campoLivre(a.corpo, alvoConducao, adversarios);
      return;
    }
    const origem = { x: bola.x, y: bola.y };
    const pressao = pressaoSobre(a.corpo, adversarios);
    if (decisao.tipo === 'chute') {
      const ex = executarToque(
        { toque: 'chute', origem, alvo: decisao.alvo, atributo: a.esquema.atributos.finalizacao, pressao },
        aleatorio,
      );
      lancar(bola, ex.velocidade, ex.angulo, ex.direcao);
      registrarChute({ de: a.id, xDest: decisao.alvo.x, yDest: decisao.alvo.y });
      return;
    }
    const { opcao } = decisao;
    const ex = executarToque(
      { toque: opcao.toque, origem, alvo: opcao.alvo, atributo: a.esquema.atributos.passe, pressao },
      aleatorio,
    );
    lancar(bola, ex.velocidade, ex.angulo, ex.direcao);
    registrarPasse({ de: a.id, para: opcao.para, xDest: opcao.alvo.x, yDest: opcao.alvo.y });
  }

  /**
   * B27 (D27): cobrança do escanteio: cruzamento alto para o companheiro `area` mais livre (sem
   * nenhum, o `entrada` mais livre). Devolve false se não há para quem cruzar (a IA com a bola decide).
   * @param {Atleta} a o cobrador
   * @param {ReadonlyArray<import('./ia/com-bola.js').JogadorIA>} adversarios
   */
  function cruzarEscanteio(a, adversarios) {
    if (!escanteio) return false;
    const e = escanteio;
    /** @type {import('./ia/escanteio.js').Candidato[]} */
    const candidatos = [];
    for (const c of atletas) {
      const alvo = c.time === a.time && c !== a ? e.alvos.get(c.id) : undefined;
      // Mira o lugar dele (não o corpo): quem ainda corre para lá (fim da espera máxima) recebe a bola no ponto combinado.
      if (alvo) candidatos.push({ id: c.id, x: alvo.x, y: alvo.y, papel: alvo.papel });
    }
    const escolhido = escolherAlvoCruzamento(candidatos, adversarios);
    if (!escolhido) return false;
    const origem = { x: bola.x, y: bola.y };
    const mira = { x: escolhido.x, y: escolhido.y };
    const ex = executarCruzamentoEscanteio(
      { origem, alvo: mira, atributo: a.esquema.atributos.passe, pressao: pressaoSobre(a.corpo, adversarios) },
      aleatorio,
    );
    lancar(bola, ex.velocidade, ex.angulo, ex.direcao);
    // O evento grava a queda pretendida (a mira do contrato 1.3), não o companheiro.
    const queda = quedaPretendida(origem, mira);
    registrarPasse({ de: a.id, para: escolhido.id, xDest: queda.x, yDest: queda.y });
    return true;
  }

  /**
   * B30 (D28): para onde vão os companheiros do portador que abrem linha de passe (até 3 mais próximos, fora da
   * linha defensiva e sem o goleiro): ponto de linha livre a até 10 m do alvo de posicionamento (`ia/linha-passe.js`).
   * Só vale com a bola em jogo (sem pausa) e o time do portador em ataque; senão devolve um mapa vazio.
   * @param {Record<Time, 'ataque' | 'defesa' | 'transicao'>} fases
   * @param {Record<Time, Map<number, import('../nucleo/esquema.js').Ponto>>} alvos alvos de posicionamento de cada time
   * @returns {Map<string, import('../nucleo/esquema.js').Ponto>} id do atleta → ponto (m)
   */
  function abrirLinhasDoPortador(fases, alvos) {
    /** @type {Map<string, import('../nucleo/esquema.js').Ponto>} */
    const abertas = new Map();
    const anteriores = linhasAnteriores;
    linhasAnteriores = new Map();
    const portador = portadorAtual();
    if (!portador || pausa || fase !== 'jogo') return abertas;
    if (fases[portador.time] !== 'ataque') return abertas;
    const pontos = abrirLinhasDePasse({
      portador: { x: portador.corpo.x, y: portador.corpo.y },
      companheiros: atletas
        .filter((a) => a.time === portador.time && a !== portador)
        .map((a) => ({ num: a.num, funcao: a.funcao, x: a.corpo.x, y: a.corpo.y })),
      adversarios: atletas.filter((a) => a.time !== portador.time).map((a) => ({ x: a.corpo.x, y: a.corpo.y })),
      linhaDefensiva: linhasDefensivas[portador.time],
      alvos: alvos[portador.time],
      anteriores,
    });
    linhasAnteriores = pontos;
    for (const [num, p] of pontos) abertas.set(`${portador.time}-${num}`, p);
    return abertas;
  }

  /**
   * B39 (D35): com a bola em jogo e o time em ataque, se o portador está aberto no último terço, até 2 companheiros
   * de ataque (atacante, ponta ou meia, fora da linha defensiva) vão para a grande área adversária (`ia/ataque-area.js`),
   * para ele ter para quem cruzar. Senão devolve um mapa vazio.
   * @param {Record<Time, 'ataque' | 'defesa' | 'transicao'>} fases
   * @returns {Map<string, import('../nucleo/esquema.js').Ponto>} id do atleta → ponto (m)
   */
  function atacarAreaDoPortador(fases) {
    /** @type {Map<string, import('../nucleo/esquema.js').Ponto>} */
    const pontosPorId = new Map();
    const anteriores = areasAnteriores;
    areasAnteriores = { casa: new Map(), visitante: new Map() };
    const portador = portadorAtual();
    if (!portador || pausa || fase !== 'jogo') return pontosPorId;
    if (fases[portador.time] !== 'ataque' || portador.funcao === 'goleiro') return pontosPorId;
    const pontos = atacarAreaPeloLado({
      time: portador.time,
      portador: { x: portador.corpo.x, y: portador.corpo.y },
      companheiros: atletas
        .filter((a) => a.time === portador.time && a !== portador)
        .map((a) => ({ num: a.num, funcao: a.funcao, x: a.corpo.x, y: a.corpo.y })),
      linhaDefensiva: linhasDefensivas[portador.time],
      ativo: anteriores[portador.time].size > 0,
    });
    areasAnteriores[portador.time] = pontos;
    for (const [num, p] of pontos) pontosPorId.set(`${portador.time}-${num}`, p);
    return pontosPorId;
  }

  /** IA de posicionamento: cada jogador vai para o alvo da fase do time. */
  function decidirAlvos() {
    const t = passos / TEMPO.fisicaHz;
    atualizarMemoriaFases(memoriaFases, posse(), t);
    /** @type {Record<Time, 'ataque' | 'defesa' | 'transicao'>} */
    const fases = { casa: faseDoTime(memoriaFases, 'casa', t), visitante: faseDoTime(memoriaFases, 'visitante', t) };
    // D32: a D31 (defesa atrás da linha da bola) só vale com a bola rolando; nas bolas paradas manda o posicionamento delas.
    const rolando = fase === 'jogo';
    const alvos = {
      casa: alvosDoTime(esquemas.casa, 'casa', fases.casa, bola, rolando, deSaida.casa),
      visitante: alvosDoTime(esquemas.visitante, 'visitante', fases.visitante, bola, rolando, deSaida.visitante),
    };
    // Bola solta em jogo: só o jogador de linha mais próximo de cada time vai nela.
    const solta = dono === null && !pausa && fase === 'jogo';
    const perseguidores = solta
      ? escolherPerseguidores(
          atletas
            .filter((a) => !(ultimoToque && ultimoToque.id === a.id && (proximaTentativa.get(a.id) ?? 0) > t))
            .map((a) => ({ id: a.id, time: a.time, funcao: a.funcao, x: a.corpo.x, y: a.corpo.y })),
          bola,
          // B15: a histerese só vale com a bola quase parada (disputa em volta dela); rolando, vai o mais perto.
          Math.hypot(bola.vx, bola.vy) < VELOCIDADE_BOLA_PARADA ? perseguidoresAnteriores : undefined,
        )
      : { casa: null, visitante: null };
    // B43 (D41): no toque curto da condução em velocidade, pelo time dele quem vai na bola é quem a tocou (D12, sem frenagem).
    if (solta && toque) perseguidores[toque.time] = toque.id;
    // Passe rolando: pelo time do passe, quem vai na bola é o destinatário (D12, sem frenagem).
    if (solta && passePendente && passePendente.para !== null) {
      const receptor = atleta(passePendente.para);
      if (receptor.id !== passePendente.de) perseguidores[receptor.time] = receptor.id;
    }
    perseguidoresAnteriores = { casa: perseguidores.casa, visitante: perseguidores.visitante };
    // B30 (D28): com a bola em jogo e o time em ataque, os companheiros mais próximos do portador abrem linha de passe.
    const linhasAbertas = abrirLinhasDoPortador(fases, alvos);
    // B39 (D35): portador aberto no último terço → companheiros de ataque na grande área (têm prioridade sobre a linha de passe).
    const naAreaAdversaria = atacarAreaDoPortador(fases);
    // B40 (D38): linha de impedimento de cada time (só com a bola rolando e fora das cobranças sem impedimento, B4).
    const linhasImpedimento = linhasDeImpedimento();
    // B41 (D39): a corrida só vale enquanto o dono da bola é o que a motivou (passe, chute ou toque curto a encerram).
    const correndo = corrida && portadorAtual()?.id === corrida.portador ? corrida : null;
    const ordens = {
      casa: ordensDoTime('casa', alvos.casa, perseguidores),
      visitante: ordensDoTime('visitante', alvos.visitante, perseguidores),
    };
    for (const a of atletas) {
      a.passagem = false;
      a.desvio = null;
      if (cobradorDaSaida === a) {
        // B25: o cobrador da saída fica na bola até o primeiro toque (que é o passe).
        a.alvo = { x: bola.x, y: bola.y };
        a.estado = pausa ? 'reposicao' : 'com_bola';
        continue;
      }
      if (pausa && pausa.saida === a) {
        // B31: o futuro cobrador da saída anda até a bola durante a pausa do gol (depois é só posto nela).
        a.alvo = { x: pausa.proxima.x, y: pausa.proxima.y };
        a.estado = 'posicionando';
        continue;
      }
      if (pausa && pausa.cobrador === a) {
        // Quem repõe fica na bola até ela voltar a rolar.
        a.alvo = a.alvo ?? { x: bola.x, y: bola.y };
        a.estado = 'reposicao';
        continue;
      }
      if (perseguidores[a.time] === a.id) {
        a.alvo = pontoDeInterceptacao(a.corpo, bola);
        // B43: quem corre atrás do próprio toque segue 'com_bola' (a posse é dele); os demais disputam.
        a.estado = toque && toque.id === a.id ? 'com_bola' : 'disputando';
        a.passagem = true;
        continue;
      }
      if (a.funcao === 'goleiro') {
        // B9: o goleiro com a bola a segura; com um chute indo ao gol corre ao ponto de defesa; senão fica na linha bola-gol.
        a.passagem = false;
        if (a.id === dono) {
          a.alvo = { x: a.corpo.x, y: a.corpo.y };
          a.estado = 'com_bola';
          continue;
        }
        const ameaca =
          dono === null && !pausa && chutePendente !== null && chutePendente.time !== a.time ? pontoDeDefesa(a.time, bola) : null;
        if (ameaca) {
          a.alvo = ameaca;
          a.estado = 'disputando';
          a.passagem = true;
        } else {
          a.alvo = posicaoGoleiro(a.time, bola);
          a.estado = 'posicionando';
        }
        continue;
      }
      const doEscanteio = escanteio ? escanteio.alvos.get(a.id) : undefined;
      if (doEscanteio) {
        // B27 (D27): até a cobrança do escanteio cada um vai ao seu lugar (zona na área, área, meia-lua, contra-ataque).
        // Os caminhos são retas: quem tem alguém na frente contorna pela direita (caminhoSemTravar), sem frear no desvio.
        const caminho = caminhoSemTravar(
          { x: a.corpo.x, y: a.corpo.y },
          doEscanteio,
          atletas.filter((o) => o !== a).map((o) => ({ x: o.corpo.x, y: o.corpo.y })),
          apertoDoEscanteio(a, doEscanteio),
        );
        a.alvo = { x: caminho.x, y: caminho.y };
        a.passagem = caminho.desvio;
        a.estado = doEscanteio.papel === 'zona' ? 'marcando' : 'posicionando';
        continue;
      }
      if (a.id === dono && alvoConducao) {
        // B8: o dono conduz para o espaço (chegada com freio: o alvo anda junto a cada decisão).
        a.alvo = { x: alvoConducao.x, y: alvoConducao.y };
        a.estado = 'com_bola';
        a.passagem = conducaoLivre;
        continue;
      }
      const ordem = ordens[a.time].get(a.num);
      if (ordem) {
        a.alvo = { x: ordem.alvo.x, y: ordem.alvo.y };
        // D31: na defesa a marcação por zona e a cobertura também ficam atrás da linha da bola (quem pressiona,
        // o marcador individual e quem é de saída ficam isentos); só com a bola rolando (D32).
        const individual = ordem.estado === 'marcando' && a.esquema.marcacao.tipo === 'individual';
        if (recuaAtrasDaBola({ fase: fases[a.time], bolaRolando: rolando, id: a.num, deSaida: deSaida[a.time], estado: ordem.estado, individual })) {
          a.alvo = alvoAtrasDaBola(a.alvo, bola, a.time);
        }
        a.estado = ordem.estado;
        a.passagem = ordem.passagem;
        continue;
      }
      const deLinhaOuArea = naAreaAdversaria.get(a.id) ?? linhasAbertas.get(a.id);
      let alvo = deLinhaOuArea ?? /** @type {{ x: number, y: number }} */ (alvos[a.time].get(a.num));
      // B40 (D38): com a bola rolando e o time em ataque, quem está sem a bola não fica além da linha de impedimento
      // (alvo a 0,5 m antes dela; quem já está além volta). O portador e o goleiro ficam de fora.
      let voltando = false;
      if (correndo && correndo.id === a.id) {
        // B41 (D39): quem corre para quebrar a linha vai ao ponto de trás dela sem frear; o limite da D38 não o puxa de volta.
        a.alvo = { x: correndo.destino.x, y: correndo.destino.y };
        a.passagem = true;
        a.estado = 'posicionando';
        continue;
      }
      if (linhasImpedimento && fases[a.time] === 'ataque' && a.id !== dono) {
        const linha = linhasImpedimento[a.time];
        // B42 (D40): a progressão leva o alvo de posicionamento mais adiante; o limite da linha (D38) vem depois e vale sempre.
        if (!deLinhaOuArea) alvo = alvoAdiantado(alvo, a.time, progressoes[a.time]);
        alvo = alvoAteALinha(alvo, a.time, linha);
        const volta = alvoDeVolta(a.corpo, alvo, a.time, linha);
        if (volta) {
          alvo = volta;
          voltando = true;
        }
      }
      a.alvo = { x: alvo.x, y: alvo.y };
      if (voltando) a.passagem = true;
      a.estado = a.id === dono ? 'com_bola' : fases[a.time] === 'transicao' ? 'transicao' : 'posicionando';
    }
    // D15: o alvo de todo jogador fica no campo com a margem (inclusive o de passagem, sem frenagem).
    for (const a of atletas) {
      if (a.alvo) a.alvo = limitarAoCampoComMargem(a.alvo);
    }
    // B25 (D25): na saída de bola (pausa do gol inclusive) o alvo de todo jogador fica no próprio campo e, para os adversários de quem cobra, fora do círculo central.
    const timeSaida = timeDaSaida();
    if (timeSaida !== null) {
      for (const a of atletas) {
        if (a.alvo && a !== cobradorDaSaida) a.alvo = restringirNaSaida(a.alvo, a.time, a.time !== timeSaida);
      }
      // B31: na pausa do gol o futuro cobrador vai à bola; ninguém mais espera onde ele vai chegar.
      if (pausa && pausa.saida) {
        for (const a of atletas) {
          if (!a.alvo || a === pausa.saida) continue;
          const ponto = pausa.proxima;
          const dx = a.alvo.x - ponto.x;
          if (Math.hypot(dx, a.alvo.y - ponto.y) >= RAIO_LIVRE_COBRADOR) continue;
          const dy = Math.sqrt(RAIO_LIVRE_COBRADOR * RAIO_LIVRE_COBRADOR - dx * dx);
          a.alvo = { x: a.alvo.x, y: ponto.y + (a.alvo.y >= ponto.y ? dy : -dy) };
        }
        separarAlvosDaSaida(timeSaida);
      }
    }
    // B34: no jogo todo, quem tem um corpo parado no caminho do seu alvo contorna (caminhoSemTravar, B27).
    contornarCompanheirosParados();
  }

  /**
   * B34: quem vai a um alvo de posicionamento, marcação ou cobertura com um corpo assentado no caminho (já
   * no próprio alvo e quase parado) contorna esse corpo em vez de empurrá-lo ou ficar preso atrás (mesmo
   * desvio do escanteio, B27). O desvio (`a.desvio`) só guia o movimento, sem frear; o `alvo` do snapshot não muda. Vale para quem não tem tarefa na bola nem
   * na reposição. Os assentados são medidos antes de qualquer desvio, com os alvos originais: assim o
   * conjunto não oscila de um passo de IA para o outro.
   */
  function contornarCompanheirosParados() {
    // Na saída de bola (D25) o alvo é restrito à região da saída e o corpo é projetado nela: sem desvio.
    const timeSaida = timeDaSaida();
    if (timeSaida !== null) return;
    const parados = atletas
      .filter((o) => o.alvo && Math.hypot(o.corpo.vx, o.corpo.vy) < VELOCIDADE_PARADO_DESVIO && Math.hypot(o.corpo.x - o.alvo.x, o.corpo.y - o.alvo.y) < DIST_ASSENTADO_DESVIO)
      .map((o) => ({ id: o.id, x: o.corpo.x, y: o.corpo.y }));
    if (parados.length === 0) return;
    for (const a of atletas) {
      if (!a.alvo || a.passagem || a.funcao === 'goleiro') continue;
      if (a.estado !== 'posicionando' && a.estado !== 'marcando' && a.estado !== 'cobrindo' && a.estado !== 'transicao') continue;
      if (escanteio && escanteio.alvos.has(a.id)) continue;
      const caminho = caminhoSemTravar({ x: a.corpo.x, y: a.corpo.y }, a.alvo, parados.filter((o) => o.id !== a.id));
      if (!caminho.desvio) continue;
      // Dentro do campo (com folga): o desvio sem frenagem passa direto pelo ponto e não pode levar ninguém além da linha.
      const ponto = { x: limitar(caminho.x, MARGEM_DESVIO, CAMPO.comprimento - MARGEM_DESVIO), y: limitar(caminho.y, MARGEM_DESVIO, CAMPO.largura - MARGEM_DESVIO) };
      a.desvio = ponto;
    }
  }

  /**
   * B31: a projeção na região da saída achata alvos distintos sobre a mesma borda (linha do meio-campo, círculo);
   * dois jogadores com o mesmo alvo se travam e nenhum chega. Afasta em y os alvos a menos de 1 m um do outro.
   * @param {Time} timeSaida
   */
  function separarAlvosDaSaida(timeSaida) {
    const comAlvo = atletas.filter((a) => a.alvo && a !== pausa?.saida);
    for (let volta = 0; volta < 4; volta++) {
      let mexeu = false;
      for (let i = 0; i < comAlvo.length; i++) {
        for (let k = i + 1; k < comAlvo.length; k++) {
          const p = comAlvo[i].alvo;
          const b = comAlvo[k];
          if (Math.hypot(p.x - b.alvo.x, p.y - b.alvo.y) >= DIST_SEPARACAO_ALVOS) continue;
          const y = limitar(p.y + (b.alvo.y >= p.y ? 1 : -1) * DIST_SEPARACAO_ALVOS, 0, CAMPO.largura);
          b.alvo = restringirNaSaida({ x: b.alvo.x, y }, b.time, b.time !== timeSaida);
          mexeu = true;
        }
      }
      if (!mexeu) break;
    }
  }

  /** @returns {Snapshot} */
  function montarSnapshot() {
    return {
      t: passos / TEMPO.fisicaHz,
      fase,
      placar: { casa: placar.casa, visitante: placar.visitante },
      posse: posse(),
      bola: { x: bola.x, y: bola.y, z: bola.z, vx: bola.vx, vy: bola.vy, vz: bola.vz, dono },
      jogadores: atletas.map((a) => ({
        id: a.id,
        time: a.time,
        num: a.num,
        funcao: a.funcao,
        x: a.corpo.x,
        y: a.corpo.y,
        vx: a.corpo.vx,
        vy: a.corpo.vy,
        velMax: a.esquema.atributos.velMax,
        aceleracao: a.esquema.atributos.aceleracao,
        estado: a.estado,
        alvo: a.alvo ? { x: a.alvo.x, y: a.alvo.y } : null,
      })),
    };
  }

  function registrarHistorico() {
    historico.push(congelar(montarSnapshot()));
  }

  function terminou() {
    return passos / TEMPO.fisicaHz >= duracao;
  }

  function passo() {
    if (terminou()) return;
    const portador = dono !== null && !pausa ? atleta(dono) : null;
    // B18/B22/B23: quem está com a bola (goleiro ou jogador de linha conduzindo) não a leva além das linhas:
    // é contido antes da separação de colisão (D11), para que o adversário colado nele não o empurre de volta
    // para fora; a bola acompanha o dono, então frear o corpo na linha freia a bola.
    const conterPortador = portador
      ? () => conterComBola(portador.corpo, portador.funcao === 'goleiro' ? MARGEM_COM_BOLA : MARGEM_PORTADOR_LINHA)
      : undefined;
    // B34: o desvio não corta caminho sem frear na saída de bola (D25): lá o corpo é projetado na região permitida.
    const semFreio = timeDaSaida() === null;
    passoJogadores(corpos, atletas.map((a) => a.desvio ?? a.alvo), DT, atletas.map((a) => a.passagem || (semFreio && a.desvio !== null)), conterPortador);
    forcarPosicaoDaSaida();
    if (pausa) {
      // Reposição ou gol: a bola espera parada no ponto.
    } else if (portador) {
      // Bola dominada: acompanha o dono.
      bola.x = portador.corpo.x;
      bola.y = portador.corpo.y;
      bola.z = BOLA.raio;
      bola.vx = portador.corpo.vx;
      bola.vy = portador.corpo.vy;
      bola.vz = 0;
    } else {
      passoBola(bola, DT);
      // B43 (B23): a bola do toque curto não passa das linhas (freia na linha, como o portador): o toque não manda a bola para fora.
      if (toque) conterComBola(bola, MARGEM_PORTADOR_LINHA);
    }
    passos += 1;
    if (terminou()) fase = 'fim';
    else if (pausa) {
      if (escanteio && passos >= pausa.fim) colocarRetardatarios();
      const pronta = escanteio ? escanteioPronto() : saidaPronta();
      if (passos >= pausa.fim || (pausa.minimo !== undefined && passos >= pausa.minimo && pronta)) encerrarPausa();
    } else verificarSaida();
    if (!pausa && fase === 'jogo') {
      if (dono === null) {
        if (!cortarCruzamentoEmVoo()) tentarDominios();
      } else tentarDesarmes(atleta(dono));
    }
    ultima.x = bola.x;
    ultima.y = bola.y;
    ultima.z = bola.z;
    // A posse é vigiada a cada passo, para a transição contar do instante exato da perda.
    atualizarMemoriaFases(memoriaFases, posse(), passos / TEMPO.fisicaHz);
    if (passos % PASSOS_POR_IA === 0) {
      atualizarCorrida();
      agirComBola();
      decidirAlvos();
    }
    // O snapshot final (fase fim) entra sempre, mesmo fora da grade de 0,1 s (D13);
    // na grade ele já é o snapshot regular, sem duplicar.
    if (passos % PASSOS_POR_HIST === 0 || fase === 'fim') registrarHistorico();
  }

  /** @param {number} segundos */
  function avancar(segundos) {
    if (typeof segundos !== 'number' || !Number.isFinite(segundos) || segundos < 0) {
      throw new Error(`Tempo inválido: ${String(segundos)}. Use segundos maiores ou iguais a zero.`);
    }
    const n = Math.round(segundos * TEMPO.fisicaHz);
    for (let i = 0; i < n && !terminou(); i++) passo();
  }

  decidirAlvos();
  registrarHistorico();

  /** @type {Simulacao} */
  const sim = {
    passo,
    avancar,
    estado: montarSnapshot,
    eventos: () => eventos.map((e) => ({ ...e })),
    historico: () => Object.freeze(historico.slice()),
    terminou,
  };
  /** @type {Interno} */
  const interno = {
    bola,
    corpo: (id) => atleta(id).corpo,
    registrarToque,
    dominar: (id) => dominar(atleta(id)),
    registrarPasse,
    registrarChute,
    espirros,
    inicioPosse: () => inicioPosse,
    progresso: () => (progresso ? { dist: progresso.dist, t: progresso.t } : null),
  };
  return { sim, interno };
}

/**
 * Congela o objeto e tudo dentro dele (snapshots do histórico são somente leitura).
 * @template T
 * @param {T} obj
 * @returns {T}
 */
function congelar(obj) {
  if (obj !== null && typeof obj === 'object') {
    for (const v of Object.values(obj)) congelar(v);
    Object.freeze(obj);
  }
  return obj;
}
