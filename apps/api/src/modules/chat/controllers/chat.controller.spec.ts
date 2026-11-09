import { createMock } from '@golevelup/ts-jest';
import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { IChatResponse } from '@manuals/shared';

import { DEFAULT_WORKSPACE_ID } from '../../../constants';
import { ChatService } from '../services/chat.service';
import { ChatController } from './chat.controller';

describe('ChatController (unit)', () => {
  let moduleFixture: TestingModule;
  let controller: ChatController;
  let chatService: ChatService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      controllers: [ChatController],
      providers: [{ provide: ChatService, useValue: createMock<ChatService>() }]
    }).compile();

    controller = moduleFixture.get(ChatController);
    chatService = moduleFixture.get(ChatService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('asks the question in the default workspace and returns the answer', async () => {
    const response = { answer: 'Ответ' } as IChatResponse;
    const askSpy = jest.spyOn(chatService, 'ask').mockResolvedValue(response);

    await expect(controller.create({ question: 'Вопрос', category: 'oven' })).resolves.toBe(response);
    expect(askSpy).toHaveBeenCalledWith({ workspaceId: DEFAULT_WORKSPACE_ID, question: 'Вопрос', category: 'oven' });
  });

  it('lets 503 through when no chat provider is available', async () => {
    jest.spyOn(chatService, 'ask').mockRejectedValue(new ServiceUnavailableException());

    await expect(controller.create({ question: 'Вопрос' })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
