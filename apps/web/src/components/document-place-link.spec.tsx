import { fireEvent, render, screen } from '@testing-library/react';

import { DocumentPlaceLink } from './document-place-link';

describe('DocumentPlaceLink (unit)', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('links to the place in the manual, marked as opened from the chat', () => {
    render(
      <DocumentPlaceLink documentId="d1" place={{ page: 14, section: null }} label="Open page 14" className="x">
        oven.pdf, p. 14
      </DocumentPlaceLink>
    );

    const link = screen.getByRole('link', { name: 'Open page 14' });

    expect(link).toHaveAttribute('href', '/documents/d1?page=14&from=chat');
    expect(link).toHaveClass('x');
    expect(link).toHaveTextContent('oven.pdf, p. 14');
  });

  it('remembers where the chat is scrolled to before leaving it', () => {
    window.scrollY = 1234;
    render(
      <DocumentPlaceLink documentId="d1" place={{ page: null, section: 'Child lock' }}>
        hob.md
      </DocumentPlaceLink>
    );

    fireEvent.click(screen.getByRole('link', { name: 'hob.md' }));

    expect(sessionStorage.getItem('manuals:chat-scroll')).toBe('1234');
  });
});
