// @ts-check

import { validarEsquema, normalizarEsquema } from './esquema.js';

/**
 * Persistência de esquemas com storage injetado (mesma forma do localStorage:
 * getItem/setItem). Nunca lança: falhas de storage viram vazio ou `{ ok: false }`.
 * Todos os esquemas ficam num único item, um objeto `nome -> esquema`.
 */

/**
 * @typedef {object} StorageLike
 * @property {(chave: string) => string | null} getItem
 * @property {(chave: string, valor: string) => void} setItem
 */

/**
 * @typedef {object} Resultado
 * @property {boolean} ok
 * @property {string[]} erros
 */

export const CHAVE_ESQUEMAS = 'futebol-tatico:esquemas';

/** @param {unknown} err */
function mensagem(err) {
  return err instanceof Error ? err.message : String(err);
}

/**
 * @param {StorageLike} storage
 * @returns {Record<string, any>}
 */
function lerTudo(storage) {
  try {
    const texto = storage.getItem(CHAVE_ESQUEMAS);
    if (texto === null || texto === undefined) return {};
    const dados = JSON.parse(texto);
    if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) return {};
    return dados;
  } catch {
    return {};
  }
}

/**
 * @param {StorageLike} storage
 * @param {Record<string, any>} dados
 * @returns {Resultado}
 */
function gravarTudo(storage, dados) {
  try {
    storage.setItem(CHAVE_ESQUEMAS, JSON.stringify(dados));
    return { ok: true, erros: [] };
  } catch (err) {
    return { ok: false, erros: [`Não foi possível gravar no armazenamento: ${mensagem(err)}`] };
  }
}

/**
 * Salva (ou substitui) o esquema pelo seu `nome`. Esquema inválido não é salvo.
 * @param {StorageLike} storage
 * @param {any} esquema
 * @returns {Resultado}
 */
export function salvarEsquema(storage, esquema) {
  const v = validarEsquema(esquema);
  if (!v.ok) return { ok: false, erros: v.erros };
  const nome = typeof esquema.nome === 'string' ? esquema.nome.trim() : '';
  if (nome === '') return { ok: false, erros: ['O esquema precisa de um nome para ser salvo.'] };
  const dados = lerTudo(storage);
  dados[nome] = JSON.parse(JSON.stringify(esquema));
  return gravarTudo(storage, dados);
}

/**
 * Nomes dos esquemas salvos, em ordem alfabética.
 * @param {StorageLike} storage
 * @returns {string[]}
 */
export function listarEsquemas(storage) {
  return Object.keys(lerTudo(storage)).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/**
 * Esquema salvo com o nome, ou `null` se não existir (ou se o salvo for inválido).
 * @param {StorageLike} storage
 * @param {string} nome
 * @returns {any | null}
 */
export function carregarEsquema(storage, nome) {
  const dados = lerTudo(storage);
  if (!Object.prototype.hasOwnProperty.call(dados, nome)) return null;
  const e = dados[nome];
  return validarEsquema(e).ok ? normalizarEsquema(e) : null;
}

/**
 * Remove o esquema salvo. Nome inexistente conta como `ok` (nada a apagar).
 * @param {StorageLike} storage
 * @param {string} nome
 * @returns {Resultado}
 */
export function apagarEsquema(storage, nome) {
  const dados = lerTudo(storage);
  if (!Object.prototype.hasOwnProperty.call(dados, nome)) return { ok: true, erros: [] };
  delete dados[nome];
  return gravarTudo(storage, dados);
}

/**
 * Esquema como texto JSON para compartilhar.
 * @param {any} esquema
 * @returns {string}
 */
export function exportarTexto(esquema) {
  return JSON.stringify(esquema, null, 2);
}

/**
 * Lê o texto exportado. Devolve o esquema só se o texto for JSON e o esquema válido.
 * @param {string} texto
 * @returns {{ ok: boolean, erros: string[], esquema?: any }}
 */
export function importarTexto(texto) {
  if (typeof texto !== 'string' || texto.trim() === '') {
    return { ok: false, erros: ['O texto está vazio.'] };
  }
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch (err) {
    return { ok: false, erros: [`Texto não é um JSON válido: ${mensagem(err)}`] };
  }
  const v = validarEsquema(dados);
  if (!v.ok) return { ok: false, erros: v.erros };
  return { ok: true, erros: [], esquema: normalizarEsquema(dados) };
}
