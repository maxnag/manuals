import { AUTH_PASSWORD_RESET_TTL_MINUTES } from '@manuals/shared';

import { IMailMessage } from '../../mail/interfaces/mail-message.interface';

/**
 * Characters that change the meaning of HTML, with their entities
 */
const HTML_ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/**
 * Every character of HTML_ENTITIES
 */
const HTML_SPECIAL = /[&<>"']/g;

/**
 * A text safe to put into HTML: a first name is whatever the user typed at registration
 *
 * @param {string} text
 *
 * @returns {string}
 */
const escapeHTML = (text: string): string => text.replace(HTML_SPECIAL, character => HTML_ENTITIES[character] ?? character);

/**
 * Email with a password reset link. It says how long the link works and that ignoring it changes nothing, so a
 * request someone else made for this address is harmless
 *
 * @param {string} to
 * @param {string} firstName
 * @param {string} link
 *
 * @returns {IMailMessage}
 */
export const passwordResetMail = (to: string, firstName: string, link: string): IMailMessage => {
  const lifetime = `${AUTH_PASSWORD_RESET_TTL_MINUTES} minutes`;
  const name = escapeHTML(firstName);
  const href = escapeHTML(link);

  return {
    to,
    subject: 'Reset your Manuals password',
    text: [
      `Hi ${firstName},`,
      '',
      'Someone asked to reset the password of your Manuals account. To choose a new password, open this link:',
      '',
      link,
      '',
      `The link works once, for ${lifetime}. Resetting the password signs out every device.`,
      'If you did not ask for it, ignore this email: your password stays the same.'
    ].join('\n'),
    html: [
      `<p>Hi ${name},</p>`,
      '<p>Someone asked to reset the password of your Manuals account. To choose a new password, open this link:</p>',
      `<p><a href="${href}">Choose a new password</a></p>`,
      `<p>The link works once, for ${lifetime}. Resetting the password signs out every device.</p>`,
      '<p>If you did not ask for it, ignore this email: your password stays the same.</p>'
    ].join('\n')
  };
};
