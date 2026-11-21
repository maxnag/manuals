import { createMock } from '@golevelup/ts-jest';
import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { IChatResponse } from '@manuals/shared';

import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { ChatService } from '../services/chat.service';
import { ChatController } from './chat.controller';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';

describe('ChatController (unit)', () => {
  let moduleFixture: TestingModule;
  let controller: ChatController;
  let chatService: ChatService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      controllers: [ChatController],
      providers: [{ provide: ChatService, useValue: createMock<ChatService>() }]
    })
      .overrideGuard(WorkspaceGuard)
      .useValue(createMock<WorkspaceGuard>())
      .compile();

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

  it("asks the question in the session's workspace and returns the answer", async () => {
    const response = { answer: 'Ответ' } as IChatResponse;
    const askSpy = jest.spyOn(chatService, 'ask').mockResolvedValue(response);

    await expect(controller.create({ question: 'Вопрос', categories: ['oven'] }, WORKSPACE_ID)).resolves.toBe(response);
    expect(askSpy).toHaveBeenCalledWith({ workspaceId: WORKSPACE_ID, question: 'Вопрос', categories: ['oven'] });
  });

  it('lets 503 through when no chat provider is available', async () => {
    jest.spyOn(chatService, 'ask').mockRejectedValue(new ServiceUnavailableException());

    await expect(controller.create({ question: 'Вопрос' }, WORKSPACE_ID)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
