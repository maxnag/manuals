/**
 * Lower-cased, trimmed email: the sign-in name, so that "Jane@Example.com " is the same account as "jane@example.com"
 *
 * @param {string} email
 *
 * @returns {string}
 */
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();
