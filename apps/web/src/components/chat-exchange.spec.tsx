import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { GuardrailCodeEnum, type IChatResponse } from '@manuals/shared';

import { ChatExchange } from './chat-exchange';

const CHUNK = {
  chunk_id: 'c1',
  document_id: '7c9e2f1a-58b4-4d1e-9a63-2f0c1d8e4b17',
  content: 'E-5: temperature sensor fault',
  source_file: 'oven.pdf',
  page: 12,
  section: '6. Error codes',
  category: 'oven',
  language: 'en',
  score: 0.81
};

/**
 * Chat response with overrides
 *
 * @param {Partial<IChatResponse>} overrides
 *
 * @returns {IChatResponse}
 */
const answer = (overrides: Partial<IChatResponse> = {}): IChatResponse => ({
  answer: 'Fictio KO60: E-5 is a sensor fault [oven.pdf, p. 12]',
  answer_language: 'uk',
  category: 'oven',
  sources: [CHUNK],
  used_chunks: [CHUNK],
  provider: 'ollama',
  translated_queries: ['What does E-5 mean?'],
  ...overrides
});

describe('ChatExchange (unit)', () => {
  it('shows the question and a progress line while the answer is generated', () => {
    render(<ChatExchange question="Що означає E-5?" category="oven" response={undefined} error={undefined} />);

    expect(screen.getByText('Що означає E-5?')).toBeInTheDocument();
    expect(screen.getByText('oven')).toBeInTheDocument();
    expect(screen.getByText(/Searching the manuals/)).toBeInTheDocument();
  });

  it('shows why the request failed instead of the progress line', () => {
    render(<ChatExchange question="q" category={undefined} response={undefined} error="The API is unavailable" />);

    expect(screen.getByText('The API is unavailable')).toBeInTheDocument();
    expect(screen.queryByText(/Searching the manuals/)).not.toBeInTheDocument();
  });

  it('shows the answer with its language, provider, citation and sources', () => {
    const { container } = render(<ChatExchange question="q" category={undefined} response={answer()} error={undefined} />);

    expect(screen.getByTitle('Language of the question and the answer: Ukrainian')).toHaveTextContent('uk');
    expect(screen.getByText('by ollama')).toBeInTheDocument();
    expect(container.querySelector('cite')).toHaveTextContent('oven.pdf, p. 12');
    expect(screen.getByText('Sources')).toBeInTheDocument();
    expect(screen.queryByText('Not found')).not.toBeInTheDocument();
  });

  it('lets the browser direct the question by its letters and directs a Hebrew answer by its language', () => {
    render(
      <ChatExchange
        question="באיזו טמפרטורה כדאי לבשל פיצה?"
        category="oven"
        response={answer({ answer: 'תנור: 220 מעלות [oven.pdf, p. 12]', answer_language: 'he' })}
        error={undefined}
      />
    );

    expect(screen.getByText('באיזו טמפרטורה כדאי לבשל פיצה?')).toHaveAttribute('dir', 'auto');
    expect(screen.getByText(/220 מעלות/)).toHaveAttribute('dir', 'rtl');
  });

  it('opens the context with the question translations and the fragment text', async () => {
    render(<ChatExchange question="q" category={undefined} response={answer()} error={undefined} />);

    await userEvent.click(screen.getByText('Show context (1 fragments)'));

    expect(screen.getByText('What does E-5 mean?')).toBeVisible();
    expect(screen.getByText('E-5: temperature sensor fault')).toBeVisible();
  });

  it('shows a "not found" answer with its guardrail and without sources or context', () => {
    render(
      <ChatExchange
        question="q"
        category={undefined}
        response={answer({
          answer: 'Не знайдено в інструкції',
          sources: [],
          used_chunks: [],
          provider: null,
          guardrail: GuardrailCodeEnum.LOW_SCORE
        })}
        error={undefined}
      />
    );

    expect(screen.getByText('Не знайдено в інструкції')).toBeInTheDocument();
    expect(screen.getByText('Not found')).toBeInTheDocument();
    expect(screen.getByText('model not called')).toBeInTheDocument();
    expect(screen.queryByText('Sources')).not.toBeInTheDocument();
    expect(screen.queryByText(/Show context/)).not.toBeInTheDocument();
  });

  it('does not show the translations block when the question was not translated', async () => {
    render(<ChatExchange question="q" category={undefined} response={answer({ translated_queries: [] })} error={undefined} />);

    await userEvent.click(screen.getByText(/Show context/));

    expect(screen.queryByText('Question translated for search:')).not.toBeInTheDocument();
  });

  describe('links to the cited place', () => {
    it('links the citation, the source and the context fragment to the cited page, marked as opened from the chat', async () => {
      render(<ChatExchange question="q" category={undefined} response={answer()} error={undefined} />);
      await userEvent.setup().click(screen.getByText(/Show context/));

      const href = `/documents/${CHUNK.document_id}?page=12&from=chat`;
      const links = screen.getAllByRole('link');

      expect(links.map(link => link.getAttribute('href'))).toEqual([href, href, href]);
    });

    it('links a source of a format without pages to its section', () => {
      const chunk = { ...CHUNK, source_file: 'hob.md', page: null, section: 'Child lock' };

      render(
        <ChatExchange
          question="q"
          category={undefined}
          response={answer({ sources: [chunk], used_chunks: [chunk], answer: 'See [hob.md, Child lock]' })}
          error={undefined}
        />
      );

      expect(screen.getAllByRole('link')[0]).toHaveAttribute('href', `/documents/${CHUNK.document_id}?section=Child+lock&from=chat`);
    });
  });

  describe('category', () => {
    it('shows the category the question was asked within once, not again for the answer', () => {
      render(<ChatExchange question="q" category="oven" response={answer({ category: 'oven' })} error={undefined} />);

      expect(screen.getAllByText('oven')).toHaveLength(1);
      expect(screen.getByText('oven')).toHaveAttribute('title', 'Asked within this category');
    });

    it('shows the category of the answer for a question to all manuals', () => {
      render(<ChatExchange question="q" category={undefined} response={answer({ category: 'oven' })} error={undefined} />);

      expect(screen.getByText('oven')).toHaveAttribute('title', 'Category the answer is about');
    });

    it('shows no category when there is none to show', () => {
      render(<ChatExchange question="q" category={undefined} response={answer({ category: null })} error={undefined} />);

      expect(screen.queryByText('oven')).not.toBeInTheDocument();
    });
  });
});
