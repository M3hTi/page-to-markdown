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

/** Capture mode for the injected extractor: the whole readable page, or just
 * the user's current selection. */
export type CaptureMode = 'whole-page' | 'selection';

export interface Settings {
  includeMetadata: boolean;
  includeToc: boolean;
  preserveImages: boolean;
  preserveLinks: boolean;
  detectCodeLanguage: boolean;
  /** Run whole-page extraction immediately when the popup opens (#21). */
  autoGenerate: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  includeMetadata: true,
  includeToc: true,
  preserveImages: true,
  preserveLinks: true,
  detectCodeLanguage: true,
  autoGenerate: true,
};

/** Per-site extraction overrides (P2-1): hostname -> extra CSS selectors
 * removed from the page clone before Readability runs. */
export type SiteOverrides = Record<string, string[]>;
