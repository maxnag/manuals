import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';

/**
 * Question to analyse before the search
 */
export interface IQueryAnalysisRequest {
  /**
   * Workspace whose documents will be searched
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * Question in any language
   *
   * @var {string}
   */
  readonly question: string;

  /**
   * Categories the search will be restricted to: the documents that have all of them
   *
   * @var {string[]}
   */
  readonly categories?: readonly string[];

  /**
   * Providers of the workspace, resolved once by the entry point
   *
   * @var {IWorkspaceProviders}
   */
  readonly providers: IWorkspaceProviders;
}

/**
 * The question in one more language
 */
export interface ITranslatedQuery {
  /**
   * ISO 639-1 language of the translation
   *
   * @var {string}
   */
  readonly language: string;

  /**
   * Translated question
   *
   * @var {string}
   */
  readonly text: string;
}

/**
 * What a translation call returned
 */
export interface IQueryTranslation {
  /**
   * ISO 639-1 language of the question according to the model; null when it did not say
   *
   * @var {string | null}
   */
  readonly sourceLanguage: string | null;

  /**
   * Translations into the requested languages; empty when translation failed
   *
   * @var {ITranslatedQuery[]}
   */
  readonly translations: readonly ITranslatedQuery[];
}

/**
 * The question ready for the search
 */
export interface IAnalyzedQuery {
  /**
   * Original question
   *
   * @var {string}
   */
  readonly question: string;

  /**
   * ISO 639-1 language of the question; null when it is too short to tell (the answer model decides then)
   *
   * @var {string | null}
   */
  readonly language: string | null;

  /**
   * Languages of the searched documents, most frequent first
   *
   * @var {string[]}
   */
  readonly documentLanguages: readonly string[];

  /**
   * Translations of the question into document languages; empty when the question is in one of them
   *
   * @var {ITranslatedQuery[]}
   */
  readonly translations: readonly ITranslatedQuery[];

  /**
   * Everything to search with: the question first, then its translations
   *
   * @var {string[]}
   */
  readonly queries: readonly string[];
}
