import { AUTH_PASSWORD_RESET_TTL_MINUTES } from '@manuals/shared';

import { passwordResetMail } from './password-reset-mail.helper';

const LINK = 'https://manuals.example.com/reset-password#token=abc_DEF-123';

describe('passwordResetMail (unit)', () => {
  it('goes to the account with the link in both the text and the HTML part', () => {
    const mail = passwordResetMail('jane@example.com', 'Jane', LINK);

    expect(mail.to).toBe('jane@example.com');
    expect(mail.subject).toBe('Reset your Manuals password');
    expect(mail.text).toContain(`\n${LINK}\n`);
    expect(mail.html).toContain(`<a href="${LINK}">Choose a new password</a>`);
  });

  it('says how long the link works, that it signs every device out, and that ignoring it is safe', () => {
    const { text, html } = passwordResetMail('jane@example.com', 'Jane', LINK);

    for (const part of [text, html]) {
      expect(part).toContain(`for ${AUTH_PASSWORD_RESET_TTL_MINUTES} minutes`);
      expect(part).toContain('signs out every device');
      expect(part).toContain('your password stays the same');
    }
  });

  it('escapes the first name in HTML, where markup would run, and keeps it as typed in plain text', () => {
    const name = `<img src=x onerror="alert('x')"> & Co`;
    const { text, html } = passwordResetMail('jane@example.com', name, LINK);

    expect(html).toContain('Hi &lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt; &amp; Co,');
    expect(html).not.toContain('<img');
    expect(text).toContain(`Hi ${name},`);
  });

  it('escapes the link inside the href attribute', () => {
    const { html } = passwordResetMail('jane@example.com', 'Jane', 'https://x.example/?a=1&b="2"');

    expect(html).toContain('href="https://x.example/?a=1&amp;b=&quot;2&quot;"');
  });
});
