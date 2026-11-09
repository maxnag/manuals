import { createHash } from 'node:crypto';

/**
 * Hex sha256 of a text or binary content
 *
 * @param {string | Buffer} content
 *
 * @returns {string}
 */
export const sha256 = (content: string | Buffer): string => createHash('sha256').update(content).digest('hex');
