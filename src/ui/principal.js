// @ts-check

import { criarVista } from './escala.js';
import { desenharCampo } from './desenho-campo.js';
import { desenharJogadores, desenharZona } from './desenho-jogadores.js';
import { desenharSetas, desenharSetaEmArrasto } from './desenho-setas.js';
import { desenharSimulacao } from './desenho-simulacao.js';
import { desenharOverlaysFundo, desenharOverlaysTopo } from './desenho-overlays.js';
import { OVERLAYS, alternarOverlay, criarAnalise, criarOverlays, legendaOverlays } from './overlays.js';
import { criarPainelEstatisticas } from './painel-estatisticas.js';
import {
  SEED_PADRAO,
  VELOCIDADES,
  criarControleSim,
  formatarRelogio,
  rotuloFase,
  rotuloReplay,
} from './controle-sim.js';
import {
  CENARIO_PADRAO,
  SEED_MAX,
  duracaoEditavel,
  duracaoPadraoDoCenario,
  montarConfig,
  opcoesCenarios,
} from './cenario-partida.js';
import { criarSimulacao } from '../sim/simulacao.js';
import { criarPainel } from './painel-jogador.js';
import { criarPainelTime } from './painel-time.js';
import { criarPainelEsquemas } from './painel-esquemas.js';
import { opcoesEsquemas, esquemaDaOpcao } from './time-esquemas.js';
import { editarEsquema, zonaDoJogador } from './jogador-edicao.js';
import {
  criarSetas,
  definirModo,
  sincronizar,
  apertarSeta,
  moverSeta,
  soltarSeta,
  cancelarSeta,
  removerSelecionada,
  removerNoPonto,
  setaEmArrasto,
  acharSeta,
} from './passes.js';
import {
  FASES,
  criarEditor,
  trocarEsquema,
  trocarFase,
  apertar,
  mover,
  soltar,
  acharJogador,
  jogadoresNaFase,
} from './editor.js';

/**
 * Ponto de entrada da página: monta o canvas do campo (hiDPI, redimensionável),
 * o tema claro/escuro e a gaveta do painel no celular. Não tem regra de jogo.
 */

/** @typedef {import('./escala.js').Vista} Vista */
/** @typedef {import('./desenho-campo.js').CoresCampo} CoresCampo */
/** @typedef {import('./desenho-jogadores.js').CoresJogadores} CoresJogadores */
/** @typedef {import('./editor.js').EstadoEditor} EstadoEditor */
/** @typedef {import('../nucleo/esquema.js').Esquema} Esquema */
/** @typedef {import('../nucleo/persistencia.js').StorageLike} StorageLike */

const CHAVE_TEMA = 'futebol-tatico.tema';
const TEMAS = /** @type {const} */ (['claro', 'escuro']);

/** Esquema inicial do adversário (opção da lista de esquemas). */
const ADVERSARIO_INICIAL = 'pronto:pressaoAlta442';
/** Esquema inicial do time (opção da lista de esquemas). */
const ESQUEMA_INICIAL = 'formacao:4-3-3';

/** @type {Vista | null} */
let vistaAtual = null;

/** @type {Esquema | null} */
let adversarioAtual = null;

/** Esquema do adversário escolhido na barra (para a simulação das próximas tarefas). */
export function obterAdversario() {
  return adversarioAtual;
}

/**
 * Armazenamento do navegador. Só pegar `localStorage` já pode lançar (bloqueio
 * de dados do site): nesse caso devolve um armazenamento que recusa com uma
 * mensagem, e a persistência mostra o erro na tela.
 * @returns {StorageLike}
 */
function obterStorage() {
  try {
    return window.localStorage;
  } catch {
    const recusar = () => {
      throw new Error('O navegador bloqueou o armazenamento local.');
    };
    return { getItem: recusar, setItem: recusar };
  }
}

/**
 * Preenche um seletor com os grupos de esquemas e mantém o valor, se ainda existir.
 * @param {HTMLSelectElement} select
 * @param {import('./time-esquemas.js').GrupoOpcoes[]} grupos
 * @param {string} valor
 * @param {string} [extra] opção avulsa no topo (esquema importado), com o texto dela
 */
function preencherSeletor(select, grupos, valor, extra) {
  /** @type {Element[]} */
  const filhos = [];
  if (extra) {
    const o = document.createElement('option');
    o.value = 'importado';
    o.textContent = extra;
    filhos.push(o);
  }
  for (const g of grupos) {
    const grupo = document.createElement('optgroup');
    grupo.label = g.rotulo;
    for (const op of g.opcoes) {
      const o = document.createElement('option');
      o.value = op.valor;
      o.textContent = op.rotulo;
      grupo.append(o);
    }
    filhos.push(grupo);
  }
  select.replaceChildren(...filhos);
  select.value = valor;
}

/** Vista do campo no último desenho (para as próximas tarefas: arrastar, setas). */
export function obterVista() {
  return vistaAtual;
}

/**
 * @template {Element} T
 * @param {string} id
 * @returns {T}
 */
function porId(id) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento #${id} não encontrado em index.html`);
  return /** @type {T} */ (el);
}

/**
 * Lê as cores do tema atual nas variáveis CSS.
 * @returns {CoresCampo}
 */
function lerCores() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return {
    fundo: v('--campo-fundo'),
    grama1: v('--campo-grama-1'),
    grama2: v('--campo-grama-2'),
    linha: v('--campo-linha'),
    rede: v('--campo-rede'),
  };
}

/**
 * @returns {CoresJogadores}
 */
function lerCoresJogadores() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return {
    corpo: v('--jogador-corpo'),
    goleiro: v('--jogador-goleiro'),
    texto: v('--jogador-texto'),
    borda: v('--jogador-borda'),
    selecao: v('--jogador-selecao'),
  };
}

/**
 * @returns {import('./desenho-jogadores.js').CoresZona}
 */
function lerCoresZona() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return { preenchimento: v('--zona-preenchimento'), borda: v('--zona-borda') };
}

/**
 * @returns {import('./desenho-setas.js').CoresSetas}
 */
function lerCoresSetas() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return { seta: v('--seta-cor'), selecao: v('--seta-selecao'), fantasma: v('--seta-fantasma') };
}

/**
 * @returns {import('./desenho-simulacao.js').CoresSimulacao}
 */
function lerCoresSimulacao() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return {
    casa: v('--jogador-corpo'),
    casaGoleiro: v('--jogador-goleiro'),
    visitante: v('--jogador-visitante'),
    visitanteGoleiro: v('--jogador-goleiro-visitante'),
    texto: v('--jogador-texto'),
    borda: v('--jogador-borda'),
    posse: v('--jogador-selecao'),
    bola: v('--bola-corpo'),
    bolaBorda: v('--bola-borda'),
    sombra: v('--bola-sombra'),
  };
}

/**
 * @returns {import('./desenho-overlays.js').CoresOverlays}
 */
function lerCoresOverlays() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return {
    casa: v('--jogador-corpo'),
    visitante: v('--jogador-visitante'),
    livre: v('--linha-livre'),
    bloqueada: v('--linha-bloqueada'),
    buraco: v('--buraco-cor'),
    texto: v('--jogador-texto'),
    borda: v('--jogador-borda'),
  };
}

/** @returns {'claro' | 'escuro' | null} */
function temaSalvo() {
  try {
    const t = localStorage.getItem(CHAVE_TEMA);
    return t === 'claro' || t === 'escuro' ? t : null;
  } catch {
    return null;
  }
}

/** @param {string} tema */
function salvarTema(tema) {
  try {
    localStorage.setItem(CHAVE_TEMA, tema);
  } catch {
    // Sem armazenamento (janela privada, bloqueio): o tema vale só nesta sessão.
  }
}

/** @returns {'claro' | 'escuro'} tema efetivo, preferência do sistema se nada foi escolhido */
function temaEfetivo() {
  const escolhido = document.documentElement.dataset.tema;
  if (escolhido === 'claro' || escolhido === 'escuro') return escolhido;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
}

export function iniciar() {
  const area = porId('campo-area');
  const canvas = /** @type {HTMLCanvasElement} */ (porId('campo'));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível neste navegador');

  /** Estado do editor (formação, fase, seleção e arrasto); só `editor.js` o altera. */
  const storage = obterStorage();
  let editor = trocarEsquema(criarEditor(), /** @type {Esquema} */ (esquemaDaOpcao(ESQUEMA_INICIAL)));
  adversarioAtual = esquemaDaOpcao(ADVERSARIO_INICIAL);
  let origemEsquema = ESQUEMA_INICIAL;
  let origemAdversario = ADVERSARIO_INICIAL;
  /** Nome do esquema no campo de nome (só reescrito quando o esquema muda de nome). */
  let nomeNoCampo = '';
  /** Estado do modo "setas de passe" (arrasto da seta e seta selecionada); só `passes.js` o altera. */
  let setas = criarSetas();
  /** Overlays de análise ligados (C8); só `overlays.js` os altera. Valem com a simulação parada. */
  let overlays = criarOverlays();
  /** Análise com memória: redesenhar (tamanho, tema) não refaz a conta do mesmo instante. */
  const analise = criarAnalise();

  /**
   * Simulação (play, pausa, velocidade, reiniciar): a partida usa o esquema do time contra o
   * adversário escolhido, sempre com a mesma seed, então reiniciar repete a jogada.
   */
  /** Cenário, seed e duração em vigor (C9); só mudam com a simulação descartada (prancheta). */
  let configPartida = { cenario: CENARIO_PADRAO, seed: SEED_PADRAO, duracao: /** @type {number} */ (duracaoPadraoDoCenario(CENARIO_PADRAO)) };
  const controle = criarControleSim({
    criar: () =>
      criarSimulacao({
        casa: editor.esquema,
        visitante: /** @type {Esquema} */ (adversarioAtual),
        ...configPartida,
      }),
  });

  /** Dados dos overlays no instante mostrado; `null` sem simulação ou com ela rodando. */
  const dadosOverlays = () => {
    const sim = controle.sim();
    const estado = controle.estado();
    return sim && estado && controle.podeRevisar() ? analise.overlays(sim, estado, overlays) : null;
  };

  const redesenhar = () => {
    const caixa = area.getBoundingClientRect();
    if (caixa.width < 1 || caixa.height < 1) return;
    const vista = criarVista({
      largura: caixa.width,
      altura: caixa.height,
      dpr: window.devicePixelRatio || 1,
    });
    if (canvas.width !== vista.larguraDispositivo) canvas.width = vista.larguraDispositivo;
    if (canvas.height !== vista.alturaDispositivo) canvas.height = vista.alturaDispositivo;
    vistaAtual = vista;
    desenharCampo(ctx, vista, lerCores());
    const simulado = controle.estado();
    if (simulado) {
      // Overlays só com a simulação parada (pausada, terminada ou em replay): o instante mostrado.
      const dados = dadosOverlays();
      const coresOverlays = lerCoresOverlays();
      if (dados) desenharOverlaysFundo(ctx, vista, simulado, dados, coresOverlays);
      desenharSimulacao(ctx, vista, simulado, lerCoresSimulacao());
      if (dados) desenharOverlaysTopo(ctx, vista, dados, coresOverlays);
      return;
    }
    const zona = zonaDoJogador(editor.esquema, editor.fase, editor.selecionado);
    if (zona) desenharZona(ctx, vista, zona, lerCoresZona());
    const coresSetas = lerCoresSetas();
    desenharSetas(ctx, vista, editor.esquema, editor.fase, coresSetas, { selecionada: setas.selecionada });
    const emArrasto = setaEmArrasto(setas, editor, vista);
    if (emArrasto) desenharSetaEmArrasto(ctx, vista, emArrasto, coresSetas);
    desenharJogadores(ctx, vista, jogadoresNaFase(editor.esquema, editor.fase), lerCoresJogadores(), {
      selecionado: editor.selecionado,
      arrastando: editor.arrasto !== null,
    });
  };

  // Painel do jogador selecionado: toda edição vira um esquema novo no editor.
  const formulario = porId('painel-form');
  const aviso = porId('painel-vazio');
  /** O painel guarda o adversário (alvos da marcação individual): trocar o adversário o recria. */
  const montarPainelJogador = () =>
    criarPainel(formulario, {
      aoEditar: (edicao) => aplicar(editarEsquema(editor, edicao)),
      adversario: adversarioAtual,
    });
  let painelJogador = montarPainelJogador();
  // Parâmetros do time (altura da linha, compactação, largura, pressão).
  const painelTime = criarPainelTime(porId('time-form'), {
    aoEditar: (edicao) => aplicar(editarEsquema(editor, edicao)),
  });
  const atualizarPainel = () => {
    painelJogador.atualizar(editor);
    painelTime.atualizar(editor.esquema);
    aviso.hidden = editor.selecionado !== null;
    if (editor.esquema.nome !== nomeNoCampo) {
      nomeNoCampo = editor.esquema.nome;
      painelEsquemas.definirNome(nomeNoCampo);
    }
  };

  const botaoPasses = /** @type {HTMLButtonElement} */ (porId('modo-passes'));
  const botaoRemover = /** @type {HTMLButtonElement} */ (porId('passe-remover'));
  const atualizarBotoesPasses = () => {
    botaoPasses.setAttribute('aria-pressed', String(setas.ativo));
    botaoRemover.disabled = setas.selecionada === null;
    canvas.classList.toggle('modo-passes', setas.ativo);
  };

  /**
   * Aplica um editor novo e/ou um estado de setas novo e redesenha uma vez.
   * @param {EstadoEditor} novo
   * @param {import('./passes.js').EstadoSetas} [novasSetas]
   */
  const aplicar = (novo, novasSetas = setas) => {
    const sincronizadas = sincronizar(novasSetas, novo.esquema);
    if (novo === editor && sincronizadas === setas) return;
    // Editar o esquema descarta a simulação (ela usa uma cópia do esquema de quando começou).
    if (novo !== editor && controle.sim()) controle.parar();
    editor = novo;
    setas = sincronizadas;
    atualizarPainel();
    atualizarBotoesPasses();
    atualizarSimulacao();
    redesenhar();
  };
  /** @param {{ setas: import('./passes.js').EstadoSetas, editor: EstadoEditor }} r */
  const aplicarResultado = (r) => aplicar(r.editor, r.setas);

  botaoPasses.addEventListener('click', () => {
    aplicar(editor, definirModo(setas, !setas.ativo));
    canvas.classList.remove('arrastando', 'sobre-seta');
  });
  botaoRemover.addEventListener('click', () => aplicarResultado(removerSelecionada(setas, editor)));
  document.addEventListener('keydown', (ev) => {
    const alvo = /** @type {Element | null} */ (ev.target);
    if (alvo && ['INPUT', 'SELECT', 'TEXTAREA'].includes(alvo.tagName)) return;
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && setas.selecionada) {
      ev.preventDefault();
      aplicarResultado(removerSelecionada(setas, editor));
    } else if (ev.key === 'Escape' && setas.origem !== null) {
      aplicar(editor, cancelarSeta(setas));
    }
  });

  // Esquemas: o do time (formações, prontos e salvos) e o do adversário.
  const seletorEsquema = /** @type {HTMLSelectElement} */ (porId('esquema-escolha'));
  const seletorAdversario = /** @type {HTMLSelectElement} */ (porId('adversario-escolha'));
  const atualizarSeletores = () => {
    const grupos = opcoesEsquemas(storage);
    const importado = origemEsquema === 'importado' ? `Importado: ${editor.esquema.nome}` : undefined;
    preencherSeletor(seletorEsquema, grupos, origemEsquema, importado);
    preencherSeletor(seletorAdversario, grupos, origemAdversario);
  };
  seletorEsquema.addEventListener('change', () => {
    const esquema = esquemaDaOpcao(seletorEsquema.value, storage);
    if (!esquema) {
      painelEsquemas.mostrar('erro', [`Não foi possível carregar o esquema "${seletorEsquema.value}".`]);
      atualizarSeletores();
      return;
    }
    origemEsquema = seletorEsquema.value;
    aplicar(trocarEsquema(editor, esquema));
    atualizarSeletores();
  });
  seletorAdversario.addEventListener('change', () => {
    const esquema = esquemaDaOpcao(seletorAdversario.value, storage);
    if (!esquema) {
      painelEsquemas.mostrar('erro', [`Não foi possível carregar o adversário "${seletorAdversario.value}".`]);
      atualizarSeletores();
      return;
    }
    origemAdversario = seletorAdversario.value;
    adversarioAtual = esquema;
    if (controle.sim()) {
      controle.parar();
      atualizarSimulacao();
      redesenhar();
    }
    painelJogador = montarPainelJogador();
    atualizarPainel();
  });

  // Salvar, carregar, exportar e importar (o resultado e os erros aparecem no painel).
  const painelEsquemas = criarPainelEsquemas(
    {
      nome: /** @type {HTMLInputElement} */ (porId('esquema-nome')),
      salvar: /** @type {HTMLButtonElement} */ (porId('esquema-salvar')),
      salvos: /** @type {HTMLSelectElement} */ (porId('salvos-escolha')),
      carregar: /** @type {HTMLButtonElement} */ (porId('salvo-carregar')),
      exportar: /** @type {HTMLButtonElement} */ (porId('esquema-exportar')),
      importar: /** @type {HTMLButtonElement} */ (porId('esquema-importar')),
      texto: /** @type {HTMLTextAreaElement} */ (porId('esquema-texto')),
      mensagem: porId('esquema-mensagem'),
    },
    {
      storage,
      obterEsquema: () => editor.esquema,
      aoCarregar: (esquema, origem) => {
        origemEsquema = origem;
        aplicar(trocarEsquema(editor, esquema));
        atualizarSeletores();
      },
      aoSalvar: (esquema) => {
        origemEsquema = `salvo:${esquema.nome}`;
        aplicar(editarEsquema(editor, () => esquema));
      },
      aoMudarSalvos: atualizarSeletores,
    },
  );
  atualizarSeletores();

  // Fase: Ataque, Defesa ou Transição (cada uma é uma foto do esquema).
  const botoesFase = new Map(FASES.map((f) => [f, /** @type {HTMLButtonElement} */ (porId(`fase-${f}`))]));
  const marcarFase = () => {
    for (const [f, b] of botoesFase) {
      const ativa = f === editor.fase;
      b.classList.toggle('ativo', ativa);
      b.setAttribute('aria-pressed', String(ativa));
    }
  };
  for (const [f, b] of botoesFase) {
    b.addEventListener('click', () => {
      aplicar(trocarFase(editor, f));
      marcarFase();
    });
  }
  marcarFase();

  // Arrastar jogadores no campo (mouse, toque e caneta pelo mesmo evento).
  /** @param {PointerEvent} ev */
  const pontoDoEvento = (ev) => {
    const caixa = canvas.getBoundingClientRect();
    return { x: ev.clientX - caixa.left, y: ev.clientY - caixa.top };
  };
  canvas.addEventListener('pointerdown', (ev) => {
    if (!vistaAtual || controle.sim() || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    if (setas.ativo) {
      const r = apertarSeta(setas, editor, vistaAtual, pontoDoEvento(ev));
      if (r.setas.origem !== null) {
        canvas.setPointerCapture(ev.pointerId);
        ev.preventDefault();
      }
      aplicarResultado(r);
      return;
    }
    const novo = apertar(editor, vistaAtual, pontoDoEvento(ev));
    if (novo.arrasto) {
      canvas.setPointerCapture(ev.pointerId);
      canvas.classList.add('arrastando');
      ev.preventDefault();
    }
    aplicar(novo);
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (!vistaAtual || controle.sim()) return;
    const p = pontoDoEvento(ev);
    if (setas.ativo) {
      aplicar(editor, moverSeta(setas, p));
      if (setas.origem === null) {
        const sobreJogador = acharJogador(editor.esquema, editor.fase, vistaAtual, p) !== null;
        canvas.classList.toggle('sobre-jogador', sobreJogador);
        canvas.classList.toggle('sobre-seta', !sobreJogador && acharSeta(editor.esquema, editor.fase, vistaAtual, p) !== null);
      }
    } else if (editor.arrasto) {
      aplicar(mover(editor, vistaAtual, p));
    } else {
      const sobre = acharJogador(editor.esquema, editor.fase, vistaAtual, p) !== null;
      canvas.classList.toggle('sobre-jogador', sobre);
    }
  });
  const terminarArrasto = () => {
    canvas.classList.remove('arrastando');
    aplicar(soltar(editor));
  };
  canvas.addEventListener('pointerup', (ev) => {
    if (setas.ativo && vistaAtual) {
      aplicarResultado(soltarSeta(setas, editor, vistaAtual, pontoDoEvento(ev)));
    } else {
      terminarArrasto();
    }
  });
  canvas.addEventListener('pointercancel', () => {
    if (setas.ativo) aplicar(editor, cancelarSeta(setas));
    else terminarArrasto();
  });
  // Botão direito sobre uma seta a remove (só no modo setas).
  canvas.addEventListener('contextmenu', (ev) => {
    if (!setas.ativo || !vistaAtual || controle.sim()) return;
    ev.preventDefault();
    aplicarResultado(removerNoPonto(setas, editor, vistaAtual, pontoDoEvento(ev)));
  });

  // Controles da simulação, placar e relógio. O quadro (requestAnimationFrame) só existe enquanto roda.
  const botaoPlay = /** @type {HTMLButtonElement} */ (porId('sim-play'));
  const botaoPausa = /** @type {HTMLButtonElement} */ (porId('sim-pausa'));
  const botaoReiniciar = /** @type {HTMLButtonElement} */ (porId('sim-reiniciar'));
  const botaoParar = /** @type {HTMLButtonElement} */ (porId('sim-parar'));
  const botoesVelocidade = /** @type {HTMLButtonElement[]} */ ([...document.querySelectorAll('[data-velocidade]')]);
  const placarCasa = porId('placar-casa');
  const placarVisitante = porId('placar-visitante');
  const placarRelogio = porId('placar-relogio');
  const placarFase = porId('placar-fase');
  const replay = porId('replay');
  const linhaTempo = /** @type {HTMLInputElement} */ (porId('replay-linha'));
  const replayTempo = porId('replay-tempo');
  const legenda = porId('overlay-legenda');
  const painelEstatisticas = criarPainelEstatisticas(porId('estatisticas-corpo'));
  const botoesOverlay = OVERLAYS.map((o) => ({ ...o, el: /** @type {HTMLButtonElement} */ (porId(o.botao)) }));

  // Seletor de cenário, duração e seed (C9): vale para a próxima simulação; travado enquanto ela existe.
  const selCenario = /** @type {HTMLSelectElement} */ (porId('cenario-escolha'));
  const campoDuracao = /** @type {HTMLInputElement} */ (porId('duracao-escolha'));
  const campoSeed = /** @type {HTMLInputElement} */ (porId('seed-escolha'));
  const botaoSortear = /** @type {HTMLButtonElement} */ (porId('seed-sortear'));
  const erroCenario = porId('cenario-erro');
  selCenario.replaceChildren(
    ...opcoesCenarios().map((op) => {
      const o = document.createElement('option');
      o.value = op.valor;
      o.textContent = op.rotulo;
      return o;
    }),
  );
  selCenario.value = configPartida.cenario;

  /** Lê os campos; com erro, mostra a mensagem e mantém a configuração anterior. */
  function lerConfig() {
    const r = montarConfig({ cenario: selCenario.value, seed: campoSeed.value, duracao: campoDuracao.value });
    erroCenario.hidden = r.ok;
    erroCenario.textContent = r.ok ? '' : r.erros.join(' ');
    if (r.ok) configPartida = r.config;
    return r.ok;
  }
  /** Ao trocar de cenário a duração volta à padrão dele (a partida corrida mantém a digitada). */
  selCenario.addEventListener('change', () => {
    if (!duracaoEditavel(selCenario.value)) {
      campoDuracao.value = String(duracaoPadraoDoCenario(selCenario.value) ?? '');
    } else if (!/^\d+$/.test(campoDuracao.value.trim())) {
      campoDuracao.value = String(duracaoPadraoDoCenario(selCenario.value) ?? '');
    }
    lerConfig();
    atualizarSimulacao();
  });
  campoSeed.addEventListener('input', lerConfig);
  campoDuracao.addEventListener('input', lerConfig);
  botaoSortear.addEventListener('click', () => {
    campoSeed.value = String(crypto.getRandomValues(new Uint32Array(1))[0] % (SEED_MAX + 1));
    lerConfig();
  });

  function atualizarSimulacao() {
    const rodando = controle.rodando();
    const livre = controle.sim() === null;
    selCenario.disabled = !livre;
    campoSeed.disabled = !livre;
    botaoSortear.disabled = !livre;
    campoDuracao.disabled = !livre || !duracaoEditavel(selCenario.value);
    botaoPlay.disabled = rodando;
    botaoPausa.disabled = !rodando;
    botaoParar.disabled = controle.sim() === null;
    for (const b of botoesVelocidade) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.velocidade) === controle.velocidade()));
    }
    const e = controle.estado();
    placarCasa.textContent = String(e ? e.placar.casa : 0);
    placarVisitante.textContent = String(e ? e.placar.visitante : 0);
    placarRelogio.textContent = formatarRelogio(e ? e.t : 0);
    placarFase.textContent = e ? rotuloFase(e.fase) : '';
    atualizarReplay();
    atualizarAnalise();
  }

  /** Botões e legenda dos overlays e estatísticas do rodapé (rodando: estatísticas a cada segundo simulado). */
  function atualizarAnalise() {
    const sim = controle.sim();
    const parada = controle.podeRevisar();
    for (const b of botoesOverlay) {
      b.el.disabled = !parada;
      b.el.title = parada ? 'Liga ou desliga este overlay' : 'Pause ou termine a partida para ligar';
      b.el.setAttribute('aria-pressed', String(overlays[b.id]));
    }
    const estado = controle.estado();
    const textos = sim ? legendaOverlays(overlays, dadosOverlays(), parada) : [];
    const assinatura = textos.join('\n');
    if (assinatura !== legendaAtual) {
      legendaAtual = assinatura;
      legenda.hidden = textos.length === 0;
      legenda.replaceChildren(
        ...textos.map((t) => {
          const p = document.createElement('p');
          p.textContent = t;
          return p;
        }),
      );
    }
    painelEstatisticas.atualizar(sim && estado ? analise.estatisticas(sim, estado, !parada) : null);
  }
  let legendaAtual = '';
  for (const b of botoesOverlay) {
    b.el.addEventListener('click', () => {
      overlays = alternarOverlay(overlays, b.id);
      atualizarAnalise();
      redesenhar();
    });
  }

  /** Linha do tempo: aparece com a simulação e só se mexe com ela parada (pausada ou terminada). */
  function atualizarReplay() {
    const sim = controle.sim();
    replay.hidden = sim === null;
    if (sim === null) return;
    if (!controle.podeRevisar()) {
      // Rodando: a linha fica travada e só o relógio anda (o histórico é lido quando parar).
      linhaTempo.disabled = true;
      replayTempo.textContent = rotuloReplay(null, sim.estado().t);
      return;
    }
    const historico = controle.historico();
    const ultimo = historico.length - 1;
    const indice = controle.indiceRevisao();
    const instante = indice === null ? null : (historico[indice]?.t ?? null);
    linhaTempo.max = String(Math.max(ultimo, 0));
    linhaTempo.value = String(indice ?? Math.max(ultimo, 0));
    linhaTempo.disabled = false;
    const texto = rotuloReplay(instante, sim.estado().t);
    replayTempo.textContent = texto;
    linhaTempo.setAttribute('aria-valuetext', texto);
  }
  // Arrastar a linha do tempo mostra o snapshot do histórico daquele instante; Play retoma ao vivo.
  linhaTempo.addEventListener('input', () => {
    if (!controle.podeRevisar()) return;
    controle.revisar(Number(linhaTempo.value));
    atualizarSimulacao();
    redesenhar();
  });

  let quadroId = 0;
  /** @type {number | null} */
  let ultimoTempo = null;
  /** @param {number} agora */
  const quadro = (agora) => {
    quadroId = 0;
    if (!controle.rodando()) return;
    const dt = ultimoTempo === null ? 0 : (agora - ultimoTempo) / 1000;
    ultimoTempo = agora;
    controle.quadro(dt);
    atualizarSimulacao();
    redesenhar();
    agendar();
  };
  function agendar() {
    if (quadroId || !controle.rodando()) return;
    quadroId = requestAnimationFrame(quadro);
  }
  /**
   * Cria a simulação (esquemas e adversário atuais) e roda a ação; se o simulador recusar, mostra o erro.
   * @param {() => void} acao
   */
  const comSimulacao = (acao) => {
    try {
      acao();
    } catch (erro) {
      painelEsquemas.mostrar('erro', [erro instanceof Error ? erro.message : String(erro)]);
    }
    ultimoTempo = null;
    atualizarSimulacao();
    redesenhar();
    agendar();
  };
  botaoPlay.addEventListener('click', () => {
    if (controle.sim() === null && !lerConfig()) return;
    comSimulacao(() => controle.play());
  });
  botaoPausa.addEventListener('click', () => comSimulacao(() => controle.pausa()));
  botaoReiniciar.addEventListener('click', () => comSimulacao(() => controle.reiniciar()));
  botaoParar.addEventListener('click', () => comSimulacao(() => controle.parar()));
  for (const b of botoesVelocidade) {
    b.addEventListener('click', () => {
      const v = Number(b.dataset.velocidade);
      if (VELOCIDADES.includes(v)) controle.definirVelocidade(v);
      atualizarSimulacao();
    });
  }

  atualizarPainel();
  atualizarBotoesPasses();
  atualizarSimulacao();

  // Tema: escolha salva > preferência do sistema.
  const inicial = temaSalvo();
  if (inicial) document.documentElement.dataset.tema = inicial;

  const botaoTema = /** @type {HTMLButtonElement} */ (porId('tema-alternar'));
  const atualizarBotaoTema = () => {
    const efetivo = temaEfetivo();
    const proximo = efetivo === 'escuro' ? 'claro' : 'escuro';
    botaoTema.textContent = efetivo === 'escuro' ? 'Tema escuro' : 'Tema claro';
    botaoTema.setAttribute('aria-label', `Trocar para o tema ${proximo}`);
    botaoTema.setAttribute('aria-pressed', String(efetivo === 'escuro'));
  };
  botaoTema.addEventListener('click', () => {
    const proximo = TEMAS[temaEfetivo() === 'escuro' ? 0 : 1];
    document.documentElement.dataset.tema = proximo;
    salvarTema(proximo);
    atualizarBotaoTema();
    redesenhar();
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    atualizarBotaoTema();
    redesenhar();
  });
  atualizarBotaoTema();

  // Gaveta do painel (só aparece abaixo de 700 px, ver estilo.css).
  const painel = porId('painel');
  const botaoGaveta = /** @type {HTMLButtonElement} */ (porId('gaveta-alternar'));
  botaoGaveta.addEventListener('click', () => {
    const aberta = painel.classList.toggle('aberta');
    botaoGaveta.setAttribute('aria-expanded', String(aberta));
  });

  // Redimensionar a janela, a área ou a densidade de pixels (zoom, trocar de monitor).
  new ResizeObserver(redesenhar).observe(area);
  window.addEventListener('resize', redesenhar);
  redesenhar();
}

if (typeof document !== 'undefined') iniciar();
