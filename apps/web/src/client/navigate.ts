/**
 * Loads a page anew, so the layout and every server component render with the current session cookie
 *
 * @param {string} path
 *
 * @returns {void}
 */
export const navigate = (path: string): void => {
  window.location.assign(path);
};
