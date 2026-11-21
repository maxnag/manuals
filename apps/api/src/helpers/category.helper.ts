import { z } from 'zod';

import { CHAT_CATEGORY_MAX_LENGTH, DOCUMENT_CATEGORIES_MAX, DOCUMENT_CATEGORY_SEPARATOR } from '@manuals/shared';

import { CATEGORY_NAME_PATTERN } from '../constants';

/**
 * Category list of a validated request field: a repeated form or query field arrives as an array, a single one as a
 * string. Each name is trimmed
 *
 * @param {string | string[] | undefined} value
 *
 * @returns {string[]}
 */
export const categoryList = (value: string | readonly string[] | undefined): string[] => [value ?? []].flat().map(name => name.trim());

/**
 * The same list for class-transformer before validation, where the value is not checked yet: a value that is not a
 * string is left for the validators to refuse
 *
 * @param {{ value: unknown }} params
 *
 * @returns {unknown}
 */
export const toCategoryList = ({ value }: { value: unknown }): unknown =>
  value === undefined ? undefined : [value].flat().map(item => (typeof item === 'string' ? item.trim() : item));

/**
 * Categories typed in one line ("oven, kitchen"), as the web form splits them: trimmed, empty parts dropped
 *
 * @param {string} line
 *
 * @returns {string[]}
 */
export const splitCategories = (line: string): string[] =>
  line
    .split(DOCUMENT_CATEGORY_SEPARATOR)
    .map(name => name.trim())
    .filter(Boolean);

/**
 * One category name for the entry points without class-validator (command line, frontmatter, eval sets, MCP): the
 * rules of the HTTP DTOs — trimmed, not empty, not longer than the API accepts, no separator
 */
export const CATEGORY_NAME_SCHEMA = z
  .string()
  .trim()
  .min(1)
  .max(CHAT_CATEGORY_MAX_LENGTH)
  .regex(CATEGORY_NAME_PATTERN, `must not contain "${DOCUMENT_CATEGORY_SEPARATOR}"`);

/**
 * A list of categories, of a manual or of a filter: at most DOCUMENT_CATEGORIES_MAX names
 */
export const CATEGORY_LIST_SCHEMA = z.array(CATEGORY_NAME_SCHEMA).max(DOCUMENT_CATEGORIES_MAX);

/**
 * Validates the categories of a manual: one to DOCUMENT_CATEGORIES_MAX names
 *
 * @param {readonly unknown[]} categories
 *
 * @throws {Error} If the list is empty, too long or a name breaks the rules; the message lists every problem in one line
 *
 * @returns {string[]} Trimmed names
 */
export const parseDocumentCategories = (categories: readonly unknown[]): string[] => {
  const result = CATEGORY_LIST_SCHEMA.min(1).safeParse(categories);

  if (!result.success) {
    throw new Error(
      result.error.issues
        .map(issue => (issue.path.length > 0 ? `category ${+String(issue.path[0]) + 1}: ${issue.message}` : issue.message))
        .join('; ')
    );
  }

  return result.data;
};
