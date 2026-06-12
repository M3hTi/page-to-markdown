/** Serializable payload returned from the injected extraction script. */
export interface ExtractionSuccess {
  ok: true;
  title: string;
  byline: string | null;
  url: string;
  /** Readability article HTML — converted to Markdown in the popup. */
  html: string;
  /** Plain-text length, used for the thin-content retry heuristic. */
  textLength: number;
}

export interface ExtractionFailure {
  ok: false;
  reason: 'no-content';
}

export type ExtractionResult = ExtractionSuccess | ExtractionFailure;

export interface Settings {
  includeMetadata: boolean;
  includeToc: boolean;
  preserveImages: boolean;
  preserveLinks: boolean;
  detectCodeLanguage: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  includeMetadata: true,
  includeToc: true,
  preserveImages: true,
  preserveLinks: true,
  detectCodeLanguage: true,
};
