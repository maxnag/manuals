import { sha256 } from './hash.helper';

describe('sha256() (unit)', () => {
  it('returns the hex digest of a text', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('hashes a buffer and its text equally', () => {
    expect(sha256(Buffer.from('Духовка', 'utf8'))).toBe(sha256('Духовка'));
  });
});
