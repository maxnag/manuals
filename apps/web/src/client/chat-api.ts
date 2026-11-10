import type { ICategory, IChatRequest, IChatResponse } from '@manuals/shared';

import { postJSON } from './post-json';
import { request } from './request';

/**
 * Categories that have at least one ready manual, with the number of manuals in each
 *
 * @throws {RequestError} If the API fails
 *
 * @returns {Promise<readonly ICategory[]>}
 */
export const listCategories = async (): Promise<readonly ICategory[]> => request<readonly ICategory[]>('categories');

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
