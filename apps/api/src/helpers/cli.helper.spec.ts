import path from 'node:path';

import { fromCaller, withoutSeparator } from './cli.helper';

describe('cli.helper (unit)', () => {
  const initCWD = process.env.INIT_CWD;

  afterEach(() => {
    if (initCWD === undefined) {
      delete process.env.INIT_CWD;
    } else {
      process.env.INIT_CWD = initCWD;
    }
  });

  describe('fromCaller', () => {
    it('resolves a relative path against the directory pnpm was called from, not the package directory', () => {
      process.env.INIT_CWD = '/home/user/repo';

      expect(fromCaller('fixtures/manuals')).toBe(path.resolve('/home/user/repo', 'fixtures/manuals'));
    });

    it('falls back to the working directory outside pnpm', () => {
      delete process.env.INIT_CWD;

      expect(fromCaller('eval.json')).toBe(path.resolve(process.cwd(), 'eval.json'));
    });

    it('keeps an absolute path as it is', () => {
      process.env.INIT_CWD = '/home/user/repo';

      expect(fromCaller('/srv/manuals/manual.pdf')).toBe('/srv/manuals/manual.pdf');
    });
  });

  describe('withoutSeparator', () => {
    it.each([
      [
        ['--', '--file', 'a.pdf'],
        ['--file', 'a.pdf']
      ],
      [['--', '--', '--dry-run'], ['--dry-run']],
      [
        ['--file', '--', 'a.pdf'],
        ['--file', '--', 'a.pdf']
      ],
      [[], []]
    ])('turns %j into %j', (args, expected) => {
      expect(withoutSeparator(args)).toEqual(expected);
    });

    it('does not change the arguments it was given', () => {
      const args = ['--', '--help'];

      withoutSeparator(args);

      expect(args).toEqual(['--', '--help']);
    });
  });
});
