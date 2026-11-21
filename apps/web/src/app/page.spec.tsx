import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';

import type { ICategory, IChatResponse, IProviderSettingsResponse } from '@manuals/shared';

import { forgetChatHistories, rememberChatScroll, writeChatHistory } from '../client/chat-history';
import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import ChatPage from './page';

jest.mock('../client/request');

/**
 * Settings of a server that lends its providers: no key is required, so nothing is locked
 */
const SETTINGS: IProviderSettingsResponse = { providers: [], server_fallback: true };

const CATEGORIES: ICategory[] = [
  { category: 'hob', documents: 1, languages: ['en'], selected: false },
  { category: 'oven', documents: 2, languages: ['uk', 'en'], selected: false }
];

/**
 * Answer of the fake API to a question
 *
 * @param {string} answer
 *
 * @returns {IChatResponse}
 */
const response = (answer: string): IChatResponse => ({
  answer,
  answer_language: 'en',
  sources: [],
  used_chunks: [],
  provider: 'ollama'
});

/**
 * Renders the page with its own SWR cache, so tests do not share data
 *
 * @returns {ReturnType<typeof render>}
 */
const renderPage = (): ReturnType<typeof render> =>
  render(<ChatPage />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
    )
  });

/**
 * Body of the n-th question sent to the API
 *
 * @param {number} index
 *
 * @returns {unknown}
 */
const sentQuestion = (index = 0): unknown =>
  JSON.parse(jest.mocked(request).mock.calls.filter(([path]) => path === 'chat')[index]?.[1]?.body as string);

/**
 * Categories of the fake API for a request path: the selected ones of its query are marked selected
 *
 * @param {string} path
 *
 * @returns {ICategory[]}
 */
const categoriesOf = (path: string): ICategory[] => {
  const selected = new URLSearchParams(path.split('?')[1] ?? '').getAll('selected');

  return CATEGORIES.map(category => ({ ...category, selected: selected.includes(category.category) }));
};

/**
 * Fake API: the categories, and every question resolved by the given handler
 *
 * @param {(question: string) => Promise<IChatResponse>} answer
 *
 * @returns {void}
 */
const fakeAPI = (answer: (question: string) => Promise<IChatResponse>): void => {
  jest.mocked(request).mockImplementation((path: string, init?: RequestInit) => {
    if (path === 'settings/providers') {
      return Promise.resolve(SETTINGS);
    }

    return path.startsWith('categories')
      ? Promise.resolve(categoriesOf(path))
      : answer((JSON.parse(init?.body as string) as { question: string }).question);
  });
};

describe('ChatPage (unit)', () => {
  beforeEach(() => {
    forgetChatHistories();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('sends to "My manuals" when no manual is ready', async () => {
    jest.mocked(request).mockImplementation((path: string) => Promise.resolve(path === 'settings/providers' ? SETTINGS : []));
    renderPage();

    expect(await screen.findByRole('link', { name: 'Upload a manual' })).toHaveAttribute('href', '/documents');
    expect(screen.queryByRole('textbox', { name: 'Question' })).not.toBeInTheDocument();
  });

  it('locks the question and says why when a key is required and none is stored', async () => {
    jest
      .mocked(request)
      .mockImplementation((path: string) =>
        Promise.resolve(path === 'settings/providers' ? { providers: [], server_fallback: false } : CATEGORIES)
      );
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Add your API key to ask questions');
    expect(screen.getByRole('textbox', { name: 'Question' })).toBeDisabled();
  });

  it('shows why the categories could not be loaded', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(502, 'The API is unavailable'));
    renderPage();

    expect(await screen.findByText('The API is unavailable')).toBeInTheDocument();
  });

  it('offers every category with its manual count, the most manuals first, and all manuals by default', async () => {
    fakeAPI(() => Promise.resolve(response('ok')));
    renderPage();

    expect(await screen.findByRole('textbox', { name: 'Categories' })).toHaveAttribute('placeholder', 'All manuals');
    expect(screen.getByRole('button', { name: 'oven 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'hob 1' })).toBeInTheDocument();
    expect(screen.getByText('Type to search 2 categories')).toBeInTheDocument();
  });

  it('asks on Enter across all manuals, without a category, and shows the answer', async () => {
    fakeAPI(() => Promise.resolve(response('E-5 is a sensor fault')));
    renderPage();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Question' }), '  What does E-5 mean?  {Enter}');

    expect(await screen.findByText('E-5 is a sensor fault')).toBeInTheDocument();
    expect(sentQuestion()).toEqual({ question: 'What does E-5 mean?' });
    expect(request).toHaveBeenCalledWith(
      'chat',
      expect.objectContaining({ method: 'POST', headers: { 'content-type': 'application/json' } })
    );
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('');
  });

  it('restricts the question to the chosen category', async () => {
    fakeAPI(() => Promise.resolve(response('ok')));
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'oven 2' }));
    expect(await screen.findByRole('button', { name: 'Remove "oven"' })).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Question' }), 'E-5?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));

    await screen.findByText('ok');
    expect(sentQuestion()).toEqual({ question: 'E-5?', categories: ['oven'] });
  });

  it('adds a new line on Shift+Enter instead of asking', async () => {
    fakeAPI(() => Promise.resolve(response('ok')));
    renderPage();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Question' }), 'line one{Shift>}{Enter}{/Shift}line two');

    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('line one\nline two');
    expect(request).not.toHaveBeenCalledWith('chat', expect.anything());
  });

  it('does not ask an empty question', async () => {
    fakeAPI(() => Promise.resolve(response('ok')));
    renderPage();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Question' }), '   {Enter}');

    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();
    expect(request).not.toHaveBeenCalledWith('chat', expect.anything());
  });

  it('locks the form while the answer is being written', async () => {
    let finish = (_value: IChatResponse): void => undefined;

    fakeAPI(() => new Promise(resolve => (finish = resolve)));
    renderPage();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Question' }), 'E-5?{Enter}');

    expect(screen.getByText(/Searching the manuals/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Question' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Categories' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Answering…' })).toBeDisabled();

    finish(response('done'));

    expect(await screen.findByText('done')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Question' })).toBeEnabled();
  });

  it('shows why a question failed and lets the user ask again', async () => {
    fakeAPI(() => Promise.reject(new RequestError(503, 'Every chat provider is unavailable')));
    renderPage();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Question' }), 'E-5?{Enter}');

    expect(await screen.findByText('Every chat provider is unavailable')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Question' })).toBeEnabled();
  });

  it('puts the newest answer on top', async () => {
    fakeAPI(question => Promise.resolve(response(`answer to ${question}`)));
    renderPage();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Question' }), 'first{Enter}');
    await screen.findByText('answer to first');
    await userEvent.type(screen.getByRole('textbox', { name: 'Question' }), 'second{Enter}');
    await screen.findByText('answer to second');

    expect(screen.getAllByRole('article').map(article => within(article).getByText(/^answer to/).textContent)).toEqual([
      'answer to second',
      'answer to first'
    ]);
  });

  it('clears the chat: no button before the first question, then an empty history and the cursor in the question', async () => {
    fakeAPI(question => Promise.resolve(response(`answer to ${question}`)));
    renderPage();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Question' }), 'first{Enter}');

    await screen.findByText('answer to first');
    await userEvent.click(screen.getByRole('button', { name: 'Clear chat' }));

    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Clear chat' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveFocus();
  });

  it('shows no "Clear chat" on an empty chat, and does not clear while an answer is being written', async () => {
    let finish = (_value: IChatResponse): void => undefined;

    fakeAPI(() => new Promise(resolve => (finish = resolve)));
    renderPage();

    expect(await screen.findByRole('textbox', { name: 'Question' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear chat' })).not.toBeInTheDocument();

    await userEvent.type(screen.getByRole('textbox', { name: 'Question' }), 'E-5?{Enter}');

    expect(screen.getByRole('button', { name: 'Clear chat' })).toBeDisabled();

    finish(response('done'));

    expect(await screen.findByText('done')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear chat' })).toBeEnabled();
  });

  describe('back from a cited manual', () => {
    beforeEach(() => {
      sessionStorage.clear();
    });

    it('shows the answers of the tab and returns to where the chat was left, once', async () => {
      const scrollSpy = jest.spyOn(window, 'scrollTo').mockImplementation();

      fakeAPI(question => Promise.resolve(response(`answer to ${question}`)));
      writeChatHistory('', [{ id: '1', question: 'E-5?', categories: undefined, response: response('answer to E-5?') }]);
      window.scrollY = 900;
      rememberChatScroll();
      renderPage();

      expect(await screen.findByText('answer to E-5?')).toBeInTheDocument();
      expect(scrollSpy).toHaveBeenCalledTimes(1);
      expect(scrollSpy).toHaveBeenCalledWith(0, 900);
      expect(sessionStorage.getItem('manuals:chat-scroll')).toBeNull();
    });

    it('starts at the top when no place was remembered', async () => {
      const scrollSpy = jest.spyOn(window, 'scrollTo').mockImplementation();

      fakeAPI(question => Promise.resolve(response(`answer to ${question}`)));
      writeChatHistory('', [{ id: '1', question: 'E-5?', categories: undefined, response: response('answer to E-5?') }]);
      renderPage();

      expect(await screen.findByText('answer to E-5?')).toBeInTheDocument();
      expect(scrollSpy).not.toHaveBeenCalled();
    });
  });
});
