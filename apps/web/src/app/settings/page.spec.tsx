import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';

import type { IProviderSettingsResponse } from '@manuals/shared';

import { request } from '../../client/request';
import { RequestError } from '../../client/request-error';
import SettingsPage from './page';

jest.mock('../../client/request');

const OPENAI = {
  code: 'openai',
  name: 'OpenAI',
  key: null,
  embedding_model: { model: 'text-embedding-3-small', dims: 1536, price_input: 0.02 },
  chat_models: [
    { id: 3, model: 'gpt-6-luna', label: 'GPT-6 Luna', is_default: true, price_input: 0.1, price_cached_input: 0.01, price_output: 0.5 }
  ]
};

/**
 * Renders the page with its own SWR cache
 *
 * @returns {ReturnType<typeof render>}
 */
const renderPage = (): ReturnType<typeof render> =>
  render(<SettingsPage />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
    )
  });

describe('SettingsPage (unit)', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('shows the key form of every provider and that a key is required', async () => {
    jest.mocked(request).mockResolvedValue({ providers: [OPENAI], server_fallback: false } satisfies IProviderSettingsResponse);
    renderPage();

    expect(await screen.findByRole('region', { name: 'OpenAI' })).toBeInTheDocument();
    expect(screen.getByText('Uploads and questions need a key.')).toBeInTheDocument();
    expect(screen.getByText(/never shown again/)).toBeInTheDocument();
  });

  it('does not ask for a key when the server lends its providers', async () => {
    jest.mocked(request).mockResolvedValue({ providers: [OPENAI], server_fallback: true } satisfies IProviderSettingsResponse);
    renderPage();

    expect(await screen.findByRole('region', { name: 'OpenAI' })).toBeInTheDocument();
    expect(screen.queryByText('Uploads and questions need a key.')).not.toBeInTheDocument();
  });

  it('says when no provider takes keys yet', async () => {
    jest.mocked(request).mockResolvedValue({ providers: [], server_fallback: true } satisfies IProviderSettingsResponse);
    renderPage();

    expect(await screen.findByText('No provider takes API keys yet.')).toBeInTheDocument();
  });

  it('shows why the settings could not be loaded', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(502, 'The API is unavailable'));
    renderPage();

    expect(await screen.findByText('The API is unavailable')).toBeInTheDocument();
  });
});
