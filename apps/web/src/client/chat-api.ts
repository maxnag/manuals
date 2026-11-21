import type { ICategoriesQuery, ICategory, IChatRequest, IChatResponse } from '@manuals/shared';

import { postJSON } from './post-json';
import { request } from './request';

/**
 * Categories of the manuals, by name. With selected categories: those, marked selected, and the other categories of
 * the manuals that have all of them; each counts only those manuals. A selected category missing from the list has no
 * manuals anymore
 *
 * @param {readonly string[]} selected
 *
 * @throws {RequestError} If the API fails
 *
 * @returns {Promise<readonly ICategory[]>}
 */
export const listCategories = async (selected: readonly string[] = []): Promise<readonly ICategory[]> => {
  const query = new URLSearchParams(selected.map(name => ['selected' satisfies keyof ICategoriesQuery, name])).toString();

  return request<readonly ICategory[]>(query ? `categories?${query}` : 'categories');
};

/**
 * Asks a question about the account's manuals
 *
 * @param {IChatRequest} body
 *
 * @throws {RequestError} If the API refuses the question or no chat provider answers
 *
 * @returns {Promise<IChatResponse>} The answer with its sources, or "not found" with the guardrail that stopped it
 */
export const askQuestion = async (body: IChatRequest): Promise<IChatResponse> => postJSON<IChatResponse>('chat', body);
