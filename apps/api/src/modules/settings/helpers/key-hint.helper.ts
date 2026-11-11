import { SETTINGS_KEY_HINT_PREFIX_LENGTH, SETTINGS_KEY_HINT_SUFFIX_LENGTH } from '../../../constants';

/**
 * What the user sees of a stored key: its start and end, "sk-…a1b2". Enough to recognise the key, useless to anyone
 * who reads it
 *
 * @param {string} apiKey
 *
 * @returns {string}
 */
export const keyHint = (apiKey: string): string =>
  `${apiKey.slice(0, SETTINGS_KEY_HINT_PREFIX_LENGTH)}…${apiKey.slice(-SETTINGS_KEY_HINT_SUFFIX_LENGTH)}`;
