import { createMock } from '@golevelup/ts-jest';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { IProviderSettingsResponse } from '@manuals/shared';

import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { SettingsService } from '../services/settings.service';
import { SettingsController } from './settings.controller';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const REQUEST_ID = '3f2a9c4e-8d1b-4e6f-a7c5-0b9e2d4f6a81';
const SETTINGS: IProviderSettingsResponse = { providers: [], server_fallback: false };

describe('SettingsController (unit)', () => {
  let moduleFixture: TestingModule;
  let controller: SettingsController;
  let settingsService: SettingsService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      controllers: [SettingsController],
      providers: [{ provide: SettingsService, useValue: createMock<SettingsService>() }]
    })
      .overrideGuard(WorkspaceGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = moduleFixture.get(SettingsController);
    settingsService = moduleFixture.get(SettingsService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('gets() returns the settings of the session workspace', async () => {
    const getSpy = jest.spyOn(settingsService, 'get').mockResolvedValue(SETTINGS);

    await expect(controller.gets(WORKSPACE_ID)).resolves.toBe(SETTINGS);
    expect(getSpy).toHaveBeenCalledWith(WORKSPACE_ID);
  });

  it('update() saves the key of the provider of the path for the session workspace, with the id of the request', async () => {
    const saveSpy = jest.spyOn(settingsService, 'save').mockResolvedValue(SETTINGS);
    const body = { api_key: 'sk-proj-0123456789abcdefghij', chat_model_id: 3 };

    await expect(controller.update('openai', body, WORKSPACE_ID, REQUEST_ID)).resolves.toBe(SETTINGS);
    expect(saveSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'openai', body, REQUEST_ID);
  });

  it('update() lets a refusal of the service through', async () => {
    jest.spyOn(settingsService, 'save').mockRejectedValue(new NotFoundException());

    await expect(controller.update('ollama', { chat_model_id: 3 }, WORKSPACE_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('delete() deletes the key of the provider of the path, with the id of the request', async () => {
    const deleteSpy = jest.spyOn(settingsService, 'delete').mockResolvedValue();

    await expect(controller.delete('openai', WORKSPACE_ID, REQUEST_ID)).resolves.toBeUndefined();
    expect(deleteSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'openai', REQUEST_ID);
  });

  it('delete() lets a refusal of the service through', async () => {
    jest.spyOn(settingsService, 'delete').mockRejectedValue(new NotFoundException());

    await expect(controller.delete('ollama', WORKSPACE_ID)).rejects.toBeInstanceOf(NotFoundException);
  });
});
