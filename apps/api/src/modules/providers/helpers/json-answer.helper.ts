import { z } from 'zod';

/**
 * Parses a JSON answer of a model and validates it. The outermost object is taken, because models sometimes wrap
 * the answer in a code fence or a sentence; it is found with indexOf / lastIndexOf, a regular expression would
 * backtrack on a long answer. A repaired answer (code fence, text around the object) is accepted
 * only when it satisfies the schema completely — the schema is never loosened for one provider
 *
 * @param {string} text
 * @param {z.ZodType<T>} schema
 *
 * @template T
 *
 * @returns {T | null} Null when there is no JSON object or it does not satisfy the schema
 */
export const parseJSONAnswer = <T>(text: string, schema: z.ZodType<T>): T | null => {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');

  if (start === -1 || end < start) {
    return null;
  }

  try {
    const result = schema.safeParse(JSON.parse(text.slice(start, end + 1)));

    return result.success ? result.data : null;
  } catch {
    return null;
  }
};
