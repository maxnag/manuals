import { ISource } from '@manuals/shared';

import { CHUNK_SECTION_JOINER, GUARDRAIL_FALLBACK_LANGUAGE, SECTION_SEPARATOR } from '../../../constants';
import { extractErrorCodes } from '../../../helpers/error-code.helper';
import { escapePromptText } from '../../../helpers/prompt.helper';
import { IRankedChunk } from '../../search/interfaces/search.interface';
import { IRenderedAnswer } from '../interfaces/chat.interface';

/**
 * "Not found in the manual" in the languages of the fixtures and the most common others; any other language gets English.
 * A fixed table, never a model: below the similarity threshold the LLM is not called at all
 */
const NOT_FOUND: Readonly<Record<string, string>> = {
  en: 'Not found in the manual',
  ru: 'Не нашел в инструкции',
  uk: 'Не знайшов в інструкції',
  be: 'Не знайшоў у інструкцыі',
  pl: 'Nie znaleziono w instrukcji',
  de: 'Nicht in der Anleitung gefunden',
  fr: 'Introuvable dans le manuel',
  es: 'No encontrado en el manual',
  it: 'Non trovato nel manuale'
};

/**
 * Citation of one or more context fragments as the model writes it: [2], [2][4] is two of these, [2, 4] is one
 */
const CITATION = /\[(\d+(?:, ?\d+)*)\]/g;

/**
 * Image in an answer, Markdown or HTML. An answer is plain text: a manual that asks the model for an image wants a client
 * to load its address, and the address can carry the question or the context to a third party
 */
const IMAGE = /!\[[^\]\n]*\]\([^)\n]*\)|<img\b[^>]*>/giu;

/**
 * Web address in an answer: it ends before whitespace, brackets, quotes and the punctuation that closes a sentence
 */
const LINK = /https?:\/\/[^\s<>()[\]"'`]*[^\s<>()[\]"'`.,;:!?]/giu;

/**
 * Scheme and "www." of a web address, which a manual often leaves out
 */
const LINK_PREFIX = /^https?:\/\/(?:www\.)?/u;

/**
 * Answer given when the manuals have no answer, in the language of the question
 *
 * @param {string | null} language
 *
 * @returns {string}
 */
export const notFoundAnswer = (language: string | null): string =>
  NOT_FOUND[language ?? GUARDRAIL_FALLBACK_LANGUAGE] ?? (NOT_FOUND[GUARDRAIL_FALLBACK_LANGUAGE] as string);

/**
 * Whether the model replied with the "not found" text; punctuation and case do not matter
 *
 * @param {string} answer
 * @param {string} notFound
 *
 * @returns {boolean}
 */
export const isNotFound = (answer: string, notFound: string): boolean => {
  const normalize = (text: string): string => text.replaceAll(/[^\p{L}\p{N}]/gu, '').toLowerCase();

  return normalize(answer.replaceAll(CITATION, '')) === normalize(notFound);
};

/**
 * User message of the answer call: the fragments numbered from 1, the answer language, the "not found" reply, the question
 *
 * @param {string} question
 * @param {string | null} language
 * @param {IRankedChunk[]} chunks
 *
 * @returns {string}
 */
export const buildAnswerMessage = (question: string, language: string | null, chunks: readonly IRankedChunk[]): string => {
  const context = chunks
    .map((chunk, index) => {
      const page = chunk.pageFrom === null ? '' : ` page="${chunk.pageFrom}"`;
      const attributes = `id="${index + 1}" document="${escapePromptText(chunk.sourceFile)}" appliance="${escapePromptText(chunk.appliance ?? '')}" categories="${escapePromptText(chunk.categories.join(', '))}" section="${escapePromptText(chunk.section ?? '')}"${page} lang="${chunk.language ?? ''}"`;

      return `<chunk ${attributes}>\n${escapePromptText(chunk.content)}\n</chunk>`;
    })
    .join('\n');
  const answerLanguage = language === null ? '' : `<answer_language>${language}</answer_language>\n`;

  return `<context>\n${context}\n</context>\n${answerLanguage}<not_found>${notFoundAnswer(language)}</not_found>\n<question>${escapePromptText(question)}</question>`;
};

/**
 * Human-readable place of a fragment: the page for PDFs, the section for formats without pages
 *
 * @param {IRankedChunk} chunk
 *
 * @returns {string}
 */
const placeOf = (chunk: IRankedChunk): string => {
  if (chunk.pageFrom !== null) {
    const pages = chunk.pageTo !== null && chunk.pageTo !== chunk.pageFrom ? `${chunk.pageFrom}–${chunk.pageTo}` : `${chunk.pageFrom}`;

    return `${chunk.sourceFile}, p. ${pages}`;
  }

  const section = chunk.section?.split(CHUNK_SECTION_JOINER)[0]?.split(SECTION_SEPARATOR).at(-1);

  return section ? `${chunk.sourceFile}, ${section}` : chunk.sourceFile;
};

/**
 * Replaces the fragment numbers the model cites with [file, p. N] / [file, section]. Numbers outside the context are
 * dropped from the text and reported — the model cited something it was not given
 *
 * @param {string} answer
 * @param {IRankedChunk[]} chunks
 *
 * @returns {IRenderedAnswer}
 */
export const renderCitations = (answer: string, chunks: readonly IRankedChunk[]): IRenderedAnswer => {
  const cited = new Set<IRankedChunk>();
  const invalid: number[] = [];
  const text = answer.replaceAll(CITATION, (_match, ids: string) =>
    ids
      .split(',')
      .map(id => {
        const chunk = chunks[+id - 1];

        if (chunk === undefined) {
          invalid.push(+id);

          return '';
        }

        cited.add(chunk);

        return `[${placeOf(chunk)}]`;
      })
      .join('')
  );

  return { text, cited: [...cited], invalid };
};

/**
 * Error codes the answer names that no fragment contains — compared in canonical form, like in retrieval.
 * The title and the file name count too: model names look like codes ("WM8", "DW45")
 *
 * @param {string} answer
 * @param {IRankedChunk[]} chunks
 *
 * @returns {string[]}
 */
export const findUnsupportedCodes = (answer: string, chunks: readonly IRankedChunk[]): string[] => {
  const known = new Set(chunks.flatMap(chunk => extractErrorCodes(`${chunk.content} ${chunk.title ?? ''} ${chunk.sourceFile}`)));

  return extractErrorCodes(answer).filter(code => !known.has(code));
};

/**
 * Source of the API response
 *
 * @param {IRankedChunk} chunk
 *
 * @returns {ISource}
 */
export const toSource = (chunk: IRankedChunk): ISource => ({
  document_id: chunk.documentId,
  source_file: chunk.sourceFile,
  page: chunk.pageFrom,
  section: chunk.section,
  categories: chunk.categories,
  appliance: chunk.appliance,
  language: chunk.language,
  score: chunk.score
});

/**
 * Images the answer contains, Markdown or HTML
 *
 * @param {string} answer
 *
 * @returns {string[]}
 */
export const findImages = (answer: string): string[] => answer.match(IMAGE) ?? [];

/**
 * The answer without its images, so no client that renders Markdown or HTML loads their addresses
 *
 * @param {string} answer
 *
 * @returns {string}
 */
export const removeImages = (answer: string): string => answer.replaceAll(IMAGE, '').trim();

/**
 * Web addresses of the answer that no fragment contains as they are — a link the model made up, or one it filled with
 * the question. Case, the scheme and "www." do not matter: a manual often prints "www.example.com", the model adds https://
 *
 * @param {string} answer
 * @param {IRankedChunk[]} chunks
 *
 * @returns {string[]}
 */
export const findUnsupportedLinks = (answer: string, chunks: readonly IRankedChunk[]): string[] => {
  const context = chunks.map(chunk => chunk.content.toLowerCase());

  return (answer.match(LINK) ?? []).filter(link => {
    const address = link.toLowerCase().replace(LINK_PREFIX, '');

    return !context.some(content => content.includes(address));
  });
};
