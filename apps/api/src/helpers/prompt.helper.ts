import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PROMPTS_DIRECTORY } from '../constants';

/**
 * Reads a static prompt exactly as it is stored: prompt files are never formatted, every byte reaches the model.
 * Called when a service is constructed, so a missing prompt stops the application at startup
 *
 * @param {string} fileName File in src/prompts, e.g. "query-translation.md"
 *
 * @throws {Error} If the file does not exist
 *
 * @returns {string}
 */
export const readPrompt = (fileName: string): string => readFileSync(path.join(PROMPTS_DIRECTORY, fileName), 'utf8');

/**
 * Escapes untrusted text (a manual, a title, a question) placed inside the tags of a prompt, so the text cannot close
 * a tag and pose as instructions or as another fragment
 *
 * @param {string} text
 *
 * @returns {string}
 */
export const escapePromptText = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
