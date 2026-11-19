import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PDFToolbar } from './p-d-f-toolbar';

/**
 * Renders the toolbar with spies for its callbacks
 */
const renderToolbar = (overrides: Partial<Parameters<typeof PDFToolbar>[0]> = {}): { onGoTo: jest.Mock; onZoom: jest.Mock } => {
  const onGoTo = jest.fn();
  const onZoom = jest.fn();

  render(<PDFToolbar back={<a href="#back">Back</a>} page={5} pageCount={56} zoom={1} onGoTo={onGoTo} onZoom={onZoom} {...overrides} />);

  return { onGoTo, onZoom };
};

describe('PDFToolbar (unit)', () => {
  it('shows the way back, the page in view out of all pages and the zoom', () => {
    renderToolbar({ zoom: 1.25 });

    expect(screen.getByRole('link', { name: 'Back' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('5');
    expect(screen.getByText('/ 56')).toBeInTheDocument();
    expect(screen.getByText('125%')).toBeInTheDocument();
  });

  it('shows only the way back while the document is opening', () => {
    renderToolbar({ pageCount: 0 });

    expect(screen.getByRole('link', { name: 'Back' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument();
  });

  it('goes to the previous and the next page', async () => {
    const { onGoTo } = renderToolbar();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Previous page' }));
    await user.click(screen.getByRole('button', { name: 'Next page' }));

    expect(onGoTo.mock.calls).toEqual([[4], [6]]);
  });

  it('cannot go before the first or after the last page', () => {
    renderToolbar({ page: 1, pageCount: 1 });

    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  it('goes to a typed page on Enter, keeping only digits', async () => {
    const { onGoTo } = renderToolbar();
    const user = userEvent.setup();
    const input = screen.getByRole('textbox', { name: 'Page number' });

    await user.click(input);
    await user.keyboard('1a4{Enter}');

    expect(onGoTo).toHaveBeenCalledWith(14);
    expect(input).toHaveValue('5');
  });

  it('shows the page in view again when the field is left without Enter', async () => {
    const { onGoTo } = renderToolbar();
    const user = userEvent.setup();
    const input = screen.getByRole('textbox', { name: 'Page number' });

    await user.click(input);
    await user.keyboard('30');
    expect(input).toHaveValue('30');
    await user.tab();

    expect(input).toHaveValue('5');
    expect(onGoTo).not.toHaveBeenCalled();
  });

  it('does not go anywhere for an emptied field', async () => {
    const { onGoTo } = renderToolbar();
    const user = userEvent.setup();

    await user.clear(screen.getByRole('textbox', { name: 'Page number' }));
    await user.keyboard('{Enter}');

    expect(onGoTo).not.toHaveBeenCalled();
  });

  it('zooms in and out by one step, and back to the fit width', async () => {
    const { onZoom } = renderToolbar({ zoom: 2 });
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    await user.click(screen.getByRole('button', { name: 'Zoom out' }));
    await user.click(screen.getByRole('button', { name: 'Fit width' }));

    expect(onZoom.mock.calls).toEqual([[2.5], [1.6], [1]]);
  });

  it('keeps the zoom within its limits', async () => {
    const { onZoom } = renderToolbar({ zoom: 3.5 });

    await userEvent.setup().click(screen.getByRole('button', { name: 'Zoom in' }));

    expect(onZoom).toHaveBeenCalledWith(4);
  });

  it('disables the zoom buttons at the limits and "Fit width" at the fit width', () => {
    const { rerender } = render(<PDFToolbar back={null} page={1} pageCount={2} zoom={4} onGoTo={jest.fn()} onZoom={jest.fn()} />);

    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
    rerender(<PDFToolbar back={null} page={1} pageCount={2} zoom={0.5} onGoTo={jest.fn()} onZoom={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    rerender(<PDFToolbar back={null} page={1} pageCount={2} zoom={1} onGoTo={jest.fn()} onZoom={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Fit width' })).toBeDisabled();
  });
});
