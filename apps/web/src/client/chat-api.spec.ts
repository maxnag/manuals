import { askQuestion, listCategories } from './chat-api';
import { request } from './request';
import { RequestError } from './request-error';

jest.mock('./request');

describe('chat-api (unit)', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('listCategories reads categories with a plain GET', async () => {
    const categories = [{ category: 'oven', documents: 2, languages: ['en'], selected: false }];

    jest.mocked(request).mockResolvedValue(categories);

    await expect(listCategories()).resolves.toEqual(categories);
    expect(request).toHaveBeenCalledWith('categories');
  });

  it('askQuestion posts the question with its categories as JSON to chat', async () => {
    const answer = { answer: 'Clean the filter [oven.pdf, p. 12]' };

    jest.mocked(request).mockResolvedValue(answer);

    await expect(askQuestion({ question: 'E-5?', categories: ['oven'] })).resolves.toEqual(answer);
    expect(request).toHaveBeenCalledWith(
      'chat',
      expect.objectContaining({ method: 'POST', body: '{"question":"E-5?","categories":["oven"]}' })
    );
  });

  it('passes a failed question on', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(503, 'No chat provider is available'));

    await expect(askQuestion({ question: 'E-5?' })).rejects.toThrow('No chat provider is available');
  });
});
