import { request } from './request';
import { deleteProviderKey, getProviderSettings, saveProviderKey } from './settings-api';

jest.mock('./request');

const SETTINGS = { providers: [], server_fallback: false };

describe('settings-api (unit)', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('getProviderSettings reads the settings with a plain GET', async () => {
    jest.mocked(request).mockResolvedValue(SETTINGS);

    await expect(getProviderSettings()).resolves.toBe(SETTINGS);
    expect(request).toHaveBeenCalledWith('settings/providers');
  });

  it('saveProviderKey puts the key and the chat model as JSON to the provider path', async () => {
    jest.mocked(request).mockResolvedValue(SETTINGS);

    await expect(saveProviderKey('openai', { api_key: 'sk-proj-0123456789abcdefghij', chat_model_id: 3 })).resolves.toBe(SETTINGS);
    expect(request).toHaveBeenCalledWith('settings/providers/openai', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ api_key: 'sk-proj-0123456789abcdefghij', chat_model_id: 3 })
    });
  });

  it('deleteProviderKey deletes the key of the provider', async () => {
    jest.mocked(request).mockResolvedValue(undefined);

    await expect(deleteProviderKey('openai')).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith('settings/providers/openai', { method: 'DELETE' });
  });
});
