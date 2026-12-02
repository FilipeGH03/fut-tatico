// @ts-check

import { listarEsquemas, carregarEsquema, exportarTexto, importarTexto } from '../nucleo/persistencia.js';
import { salvarComNome } from './time-esquemas.js';

/**
 * Painel de persistência (DOM): salvar com nome, carregar um salvo, exportar o
 * esquema como texto e importar de um texto. O resultado de cada ação, e os
 * erros de importação, aparecem na tela (`mensagem`). O storage vem injetado;
 * o painel nunca lança por causa dele. Não tem regra de jogo.
 */

/** @typedef {import('../nucleo/esquema.js').Esquema} Esquema */
/** @typedef {import('../nucleo/persistencia.js').StorageLike} StorageLike */

/** Quantos erros aparecem na tela antes do "e mais N". */
export const MAX_ERROS_NA_TELA = 8;

/**
 * @typedef {object} ElementosEsquemas
 * @property {HTMLInputElement} nome nome com que o esquema é salvo
 * @property {HTMLButtonElement} salvar
 * @property {HTMLSelectElement} salvos lista dos esquemas salvos
 * @property {HTMLButtonElement} carregar
 * @property {HTMLButtonElement} exportar
 * @property {HTMLButtonElement} importar
 * @property {HTMLTextAreaElement} texto texto exportado ou a importar
 * @property {HTMLElement} mensagem resultado da última ação
 */

/**
 * @typedef {object} OpcoesEsquemas
 * @property {StorageLike} storage
 * @property {() => Esquema} obterEsquema esquema atual do editor
 * @property {(esquema: Esquema, origem: string) => void} aoCarregar esquema carregado ou importado, para pôr no editor (`origem`: `salvo:<nome>` ou `importado`)
 * @property {(esquema: Esquema) => void} aoSalvar esquema como foi salvo (com o nome pedido)
 * @property {() => void} [aoMudarSalvos] a lista de salvos mudou
 */

/**
 * @param {ElementosEsquemas} el
 * @param {OpcoesEsquemas} opcoes
 * @returns {{ atualizarSalvos: (escolher?: string) => void, definirNome: (nome: string) => void, mostrar: (tipo: 'ok' | 'erro', linhas: string[]) => void }}
 */
export function criarPainelEsquemas(el, opcoes) {
  const { storage, obterEsquema, aoCarregar, aoSalvar, aoMudarSalvos } = opcoes;
  const doc = el.mensagem.ownerDocument;

  /**
   * Mostra o resultado de uma ação; `erro` usa role alert (leitor de tela avisa).
   * @param {'ok' | 'erro'} tipo
   * @param {string[]} linhas
   */
  const mostrar = (tipo, linhas) => {
    const itens = linhas.slice(0, MAX_ERROS_NA_TELA);
    if (linhas.length > itens.length) itens.push(`... e mais ${linhas.length - itens.length} problema(s).`);
    el.mensagem.replaceChildren(
      ...itens.map((t) => {
        const p = doc.createElement('p');
        p.append(t);
        return p;
      }),
    );
    el.mensagem.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
    el.mensagem.setAttribute('data-tipo', tipo);
    el.mensagem.hidden = itens.length === 0;
    // O painel rola: o erro tem de aparecer mesmo com o botão perto da borda.
    if (itens.length > 0) el.mensagem.scrollIntoView?.({ block: 'nearest' });
  };

  /** @param {string} [escolher] nome a deixar selecionado */
  const atualizarSalvos = (escolher) => {
    const nomes = listarEsquemas(storage);
    if (nomes.length === 0) {
      const o = doc.createElement('option');
      o.setAttribute('value', '');
      o.append('Nenhum esquema salvo');
      el.salvos.replaceChildren(o);
      el.salvos.value = '';
    } else {
      const atual = escolher ?? el.salvos.value;
      el.salvos.replaceChildren(
        ...nomes.map((n) => {
          const o = doc.createElement('option');
          o.setAttribute('value', n);
          o.append(n);
          return o;
        }),
      );
      el.salvos.value = nomes.includes(atual) ? atual : nomes[0];
    }
    el.salvos.disabled = nomes.length === 0;
    el.carregar.disabled = nomes.length === 0;
  };

  el.salvar.addEventListener('click', () => {
    const r = salvarComNome(storage, obterEsquema(), el.nome.value);
    if (!r.ok) {
      mostrar('erro', r.erros);
      return;
    }
    el.nome.value = r.esquema.nome;
    aoSalvar(r.esquema);
    atualizarSalvos(r.esquema.nome);
    aoMudarSalvos?.();
    mostrar('ok', [`Esquema "${r.esquema.nome}" salvo.`]);
  });

  el.carregar.addEventListener('click', () => {
    const nome = el.salvos.value;
    const esquema = nome === '' ? null : carregarEsquema(storage, nome);
    if (!esquema) {
      mostrar('erro', [nome === '' ? 'Escolha um esquema salvo.' : `Não foi possível carregar "${nome}": o esquema salvo sumiu ou está inválido.`]);
      atualizarSalvos();
      return;
    }
    aoCarregar(esquema, `salvo:${nome}`);
    mostrar('ok', [`Esquema "${nome}" carregado.`]);
  });

  el.exportar.addEventListener('click', () => {
    const esquema = obterEsquema();
    el.texto.value = exportarTexto(esquema);
    el.texto.select?.();
    mostrar('ok', [`Esquema "${esquema.nome}" exportado no campo de texto: copie e guarde.`]);
  });

  el.importar.addEventListener('click', () => {
    const r = importarTexto(el.texto.value);
    if (!r.ok || !r.esquema) {
      mostrar('erro', r.erros.length > 0 ? ['Não foi possível importar:', ...r.erros] : ['Não foi possível importar o texto.']);
      return;
    }
    aoCarregar(r.esquema, 'importado');
    mostrar('ok', [`Esquema "${r.esquema.nome}" importado.`]);
  });

  atualizarSalvos();
  mostrar('ok', []);

  return {
    atualizarSalvos,
    definirNome(nome) {
      el.nome.value = nome;
    },
    mostrar,
  };
}
