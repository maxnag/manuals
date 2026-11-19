/**
 * @jest-environment node
 */
import { navigate } from './navigate';

describe('navigate (unit)', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'window');
  });

  it('loads the page anew, so the layout renders with the current session cookie', () => {
    const assign = jest.fn();

    Object.assign(globalThis, { window: { location: { assign } } });
    navigate('/login');

    expect(assign).toHaveBeenCalledWith('/login');
  });
});
