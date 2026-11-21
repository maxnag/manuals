import { createMock } from '@golevelup/ts-jest';
import { CallToolResult, InMemoryTransport, JSONRPCMessage, McpServer } from '@modelcontextprotocol/server';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { ChunkTypeEnum, GuardrailCodeEnum } from '@manuals/shared';

import { MCP_TOOL_CATEGORIES, MCP_TOOL_SEARCH } from '../../../constants';
import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { IAnalyzedQuery } from '../../search/interfaces/query.interface';
import { IRetrieval } from '../../search/interfaces/retrieval.interface';
import { IRankedChunk } from '../../search/interfaces/search.interface';
import { RetrievalService } from '../../search/services/retrieval.service';
import { SearchService } from '../../search/services/search.service';
import { McpService } from './mcp.service';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const CONFIG: Record<string, unknown> = { MCP_WORKSPACE_ID: WORKSPACE_ID };
const PROVIDERS = createMock<IWorkspaceProviders>();

const ANALYZED: IAnalyzedQuery = {
  question: 'Co oznacza błąd E-5?',
  language: 'pl',
  documentLanguages: ['ru'],
  translations: [{ language: 'ru', text: 'Что означает ошибка E-5?' }],
  queries: ['Co oznacza błąd E-5?', 'Что означает ошибка E-5?']
};

const CHUNK: IRankedChunk = {
  id: '1',
  documentId: 'd1',
  sourceFile: 'oven.pdf',
  title: 'Oven',
  categories: ['oven'],
  appliance: null,
  content: 'E-5 — temperature sensor fault',
  language: 'ru',
  pageFrom: 12,
  pageTo: 13,
  section: '6. Error codes',
  chunkType: ChunkTypeEnum.TABLE,
  score: 0.75,
  rrfScore: 0.03,
  duplicateIds: []
};

const RETRIEVAL: IRetrieval = { analyzed: ANALYZED, chunks: [CHUNK], maxScore: 0.75 };

describe('McpService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: McpService;
  let searchService: SearchService;
  let retrievalService: RetrievalService;
  let server: McpServer;
  let client: InMemoryTransport;
  let nextId: number;

  /**
   * Sends a JSON-RPC request through the in-memory transport and waits for its response
   *
   * @param {string} method
   * @param {Record<string, unknown>} params
   *
   * @returns {Promise<Record<string, unknown>>}
   */
  const request = (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const id = nextId++;

    return new Promise(resolve => {
      client.onmessage = (message: JSONRPCMessage) => {
        if ('id' in message && message.id === id) {
          resolve(message);
        }
      };
      void client.send({ jsonrpc: '2.0', id, method, params });
    });
  };

  /**
   * Calls a tool and returns its result
   *
   * @param {string} name
   * @param {Record<string, unknown>} args
   *
   * @returns {Promise<CallToolResult>}
   */
  const callTool = async (name: string, args: Record<string, unknown> = {}): Promise<CallToolResult> =>
    (await request('tools/call', { name, arguments: args })).result as CallToolResult;

  /**
   * JSON text of a tool result, parsed
   *
   * @param {CallToolResult} result
   *
   * @returns {Record<string, unknown>}
   */
  const payloadOf = (result: CallToolResult): Record<string, unknown> => {
    const [content] = result.content;

    return content?.type === 'text' ? (JSON.parse(content.text) as Record<string, unknown>) : {};
  };

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        McpService,
        { provide: RetrievalService, useValue: createMock<RetrievalService>() },
        { provide: SearchService, useValue: createMock<SearchService>() },
        {
          provide: WorkspaceProvidersService,
          useValue: createMock<WorkspaceProvidersService>({ forWorkspace: () => Promise.resolve(PROVIDERS) })
        },
        { provide: ConfigService, useValue: createMock<ConfigService>() }
      ]
    }).compile();

    service = moduleFixture.get(McpService);
    searchService = moduleFixture.get(SearchService);
    retrievalService = moduleFixture.get(RetrievalService);

    jest.spyOn(moduleFixture.get(ConfigService), 'get').mockImplementation((key: string) => CONFIG[key]);

    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();

    client = clientSide;
    nextId = 1;
    server = service.createServer();
    await server.connect(serverSide);
    await client.start();
    await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    await client.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await server.close();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lists both tools with their arguments, the categories as lists', async () => {
    const { result } = await request('tools/list', {});
    const tools = (
      result as { tools: { name: string; inputSchema: { required?: string[]; properties?: Record<string, { type?: string }> } }[] }
    ).tools;

    expect(tools.map(tool => tool.name)).toEqual([MCP_TOOL_SEARCH, MCP_TOOL_CATEGORIES]);
    expect(tools[0]?.inputSchema.required).toEqual(['query']);
    expect(tools[0]?.inputSchema.properties?.categories?.type).toBe('array');
    expect(tools[1]?.inputSchema.required).toBeUndefined();
    expect(tools[1]?.inputSchema.properties?.selected?.type).toBe('array');
  });

  it('retrieves from the configured workspace and returns the passages', async () => {
    const retrieveSpy = jest.spyOn(retrievalService, 'retrieve').mockResolvedValue(RETRIEVAL);

    const result = await callTool(MCP_TOOL_SEARCH, { query: ` ${ANALYZED.question} `, categories: ['oven'] });

    expect(result.isError).toBeUndefined();
    expect(retrieveSpy).toHaveBeenCalledWith({
      workspaceId: WORKSPACE_ID,
      question: ANALYZED.question,
      categories: ['oven'],
      providers: PROVIDERS
    });
    expect(payloadOf(result)).toEqual({
      question_language: 'pl',
      max_score: 0.75,
      guardrail: null,
      results: [
        {
          source_file: 'oven.pdf',
          title: 'Oven',
          categories: ['oven'],
          appliance: null,
          page_from: 12,
          page_to: 13,
          section: '6. Error codes',
          language: 'ru',
          score: 0.75,
          content: CHUNK.content
        }
      ]
    });
  });

  it.each([GuardrailCodeEnum.LOW_SCORE, GuardrailCodeEnum.UNKNOWN_CODE])(
    'returns no passages and names the guardrail when retrieval fires %s',
    async guardrail => {
      jest.spyOn(retrievalService, 'retrieve').mockResolvedValue({ ...RETRIEVAL, guardrail });

      expect(payloadOf(await callTool(MCP_TOOL_SEARCH, { query: 'E-7' }))).toEqual({
        question_language: 'pl',
        max_score: 0.75,
        guardrail,
        results: []
      });
    }
  );

  it('searches every manual when no category is given', async () => {
    const retrieveSpy = jest.spyOn(retrievalService, 'retrieve').mockResolvedValue(RETRIEVAL);

    await callTool(MCP_TOOL_SEARCH, { query: 'E-5' });

    expect(retrieveSpy).toHaveBeenCalledWith(expect.objectContaining({ categories: [] }));
  });

  it('passes several categories trimmed, for the manuals that have all of them', async () => {
    const retrieveSpy = jest.spyOn(retrievalService, 'retrieve').mockResolvedValue(RETRIEVAL);

    await callTool(MCP_TOOL_SEARCH, { query: 'E-5', categories: [' kitchen ', 'oven'] });

    expect(retrieveSpy).toHaveBeenCalledWith(expect.objectContaining({ categories: ['kitchen', 'oven'] }));
  });

  it.each([
    ['a category with the separator', ['kitchen, oven']],
    ['an empty category', [' ']],
    ['six categories', ['a', 'b', 'c', 'd', 'e', 'f']],
    ['a category that is not a list', 'oven']
  ])('rejects %s before retrieving', async (_case, categories) => {
    const retrieveSpy = jest.spyOn(retrievalService, 'retrieve');

    const result = await callTool(MCP_TOOL_SEARCH, { query: 'E-5', categories });

    expect(result.isError).toBe(true);
    expect(retrieveSpy).not.toHaveBeenCalled();
  });

  it('rejects an empty query before retrieving', async () => {
    const retrieveSpy = jest.spyOn(retrievalService, 'retrieve');

    const result = await callTool(MCP_TOOL_SEARCH, { query: '   ' });

    expect(result.isError).toBe(true);
    expect(retrieveSpy).not.toHaveBeenCalled();
  });

  it('turns a retrieval failure into a tool error instead of crashing', async () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    jest.spyOn(retrievalService, 'retrieve').mockRejectedValue(new Error('connection refused'));

    const result = await callTool(MCP_TOOL_SEARCH, { query: 'E-5' });

    expect(result.isError).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith(`Tool ${MCP_TOOL_SEARCH} failed: connection refused`, expect.any(String));
    expect(result.content).toEqual([{ type: 'text', text: `${MCP_TOOL_SEARCH} failed: connection refused` }]);
  });

  it('lists the categories of the configured workspace', async () => {
    const categories = [{ category: 'oven', documents: 1, languages: ['ro', 'uk'], selected: false }];
    const listSpy = jest.spyOn(searchService, 'listCategories').mockResolvedValue(categories);

    expect(payloadOf(await callTool(MCP_TOOL_CATEGORIES))).toEqual(categories);
    expect(listSpy).toHaveBeenCalledWith(WORKSPACE_ID, []);
  });

  it('lists the categories that go with the selected ones, trimmed', async () => {
    const listSpy = jest.spyOn(searchService, 'listCategories').mockResolvedValue([]);

    await callTool(MCP_TOOL_CATEGORIES, { selected: [' kitchen', 'oven '] });

    expect(listSpy).toHaveBeenCalledWith(WORKSPACE_ID, ['kitchen', 'oven']);
  });

  it('rejects six selected categories before listing', async () => {
    const listSpy = jest.spyOn(searchService, 'listCategories');

    const result = await callTool(MCP_TOOL_CATEGORIES, { selected: ['a', 'b', 'c', 'd', 'e', 'f'] });

    expect(result.isError).toBe(true);
    expect(listSpy).not.toHaveBeenCalled();
  });
});
