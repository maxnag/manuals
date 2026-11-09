import { countTokens as countO200kTokens } from 'gpt-tokenizer/encoding/o200k_base';

/**
 * Token count of a text. The o200k_base vocabulary approximates multilingual tokenizers of the embedding
 * models (qwen3-embedding, bge-m3) better than cl100k_base; chunk limits are soft, so an approximation is enough
 *
 * @param {string} text
 *
 * @returns {number}
 */
export const countTokens = (text: string): number => countO200kTokens(text);
