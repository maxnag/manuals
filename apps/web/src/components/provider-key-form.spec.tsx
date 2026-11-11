import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { IProviderSettings } from '@manuals/shared';

import { RequestError } from '../client/request-error';
import { ProviderKeyForm } from './provider-key-form';

const API_KEY = 'sk-proj-0123456789abcdefghij';

/**
 * OpenAI with three chat models, Luna the default; with or without a stored key on Terra
 */
const openai = (stored: boolean): IProviderSettings => ({
  code: 'openai',
  name: 'OpenAI',
  key: stored ? { hint: 'sk-…ghij', chat_model_id: 4, updated_at: '2026-11-11T10:00:00.000Z' } : null,
  embedding_model: { model: 'text-embedding-3-small', dims: 1536, price_input: 0.02 },
  chat_models: [
    { id: 2, model: 'gpt-5-nano', label: 'GPT-5 nano', is_default: false, price_input: 0.05, price_cached_input: 0.005, price_output: 0.4 },
    { id: 3, model: 'gpt-6-luna', label: 'GPT-6 Luna', is_default: true, price_input: 0.1, price_cached_input: 0.01, price_output: 0.5 },
    { id: 4, model: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', is_default: false, price_input: 1, price_cached_input: 0.05, price_output: 5 }
  ]
});

/**
 * Renders the form with spied callbacks
 */
const renderForm = (
  stored: boolean,
  onSave = jest.fn().mockResolvedValue(undefined),
  onDelete = jest.fn().mockResolvedValue(undefined)
) => {
  render(<ProviderKeyForm provider={openai(stored)} onSave={onSave} onDelete={onDelete} />);

  return { onSave, onDelete };
};

describe('ProviderKeyForm (unit)', () => {
  it('shows every chat model with a price in money per 1,000 questions, the default chosen', () => {
    renderForm(false);

    const models = within(screen.getByRole('radiogroup', { name: 'Chat model' }));

    expect(models.getByRole('radio', { name: /GPT-6 Luna/ })).toBeChecked();
    expect(models.getByText(/≈ \$0\.70 per 1,000 questions · default/)).toBeInTheDocument();
    expect(models.getByText(/≈ \$7\.00 per 1,000 questions/)).toBeInTheDocument();
    expect(screen.getByText(/text-embedding-3-small: less than 1¢ per 100 pages/)).toBeInTheDocument();
    expect(screen.queryByText(/tokens/)).not.toBeInTheDocument();
  });

  it('requires a key when none is stored and links to where the provider issues keys', () => {
    renderForm(false);

    expect(screen.getByText('No key stored')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('sk-…')).toBeRequired();
    expect(screen.getByRole('link', { name: 'Get your OpenAI API key' })).toHaveAttribute('href', 'https://platform.openai.com/api-keys');
    expect(screen.queryByRole('button', { name: 'Delete key' })).not.toBeInTheDocument();
  });

  it('saves the trimmed key with the chosen model, says so and empties the key field', async () => {
    const { onSave } = renderForm(false);
    const field = screen.getByPlaceholderText('sk-…');

    await userEvent.type(field, `  ${API_KEY} `);
    await userEvent.click(screen.getByRole('radio', { name: /GPT-5 nano/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith('openai', { api_key: API_KEY, chat_model_id: 2 });
    expect(await screen.findByRole('status')).toHaveTextContent('Key checked and saved');
    expect(field).toHaveValue('');
  });

  it('shows a stored key only as its hint, keeps it when the field is empty and changes only the model', async () => {
    const { onSave } = renderForm(true);

    expect(screen.getByText('sk-…ghij')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /GPT-6.1 Terra/ })).toBeChecked();
    expect(screen.getByPlaceholderText('leave empty to keep the stored key')).not.toBeRequired();

    await userEvent.click(screen.getByRole('radio', { name: /GPT-6 Luna/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith('openai', { chat_model_id: 3 });
    expect(await screen.findByRole('status')).toHaveTextContent('Chat model saved');
  });

  it('shows why the provider refused the key', async () => {
    const onSave = jest.fn().mockRejectedValue(new RequestError(422, 'Your API key was rejected by the provider', 'provider_key_invalid'));

    renderForm(false, onSave);

    await userEvent.type(screen.getByPlaceholderText('sk-…'), API_KEY);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your API key was rejected by the provider');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('deletes the stored key', async () => {
    const { onDelete } = renderForm(true);

    await userEvent.click(screen.getByRole('button', { name: 'Delete key' }));

    expect(onDelete).toHaveBeenCalledWith('openai');
    expect(await screen.findByRole('status')).toHaveTextContent('Key deleted');
  });
});
