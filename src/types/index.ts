import { DEFAULT_FRONTMATTER_TEMPLATE } from '@/markdown/metadata';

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
  /** Site rules extraction skipped because they would have removed most of the
   * page (picker spec §5a). Always [] for a selection; absent counts as none. */
  skippedSiteSelectors?: string[];
  /** Text direction of the captured content. Absent counts as ltr. */
  dir?: TextDirection;
}

export type TextDirection = 'ltr' | 'rtl';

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
  /** Save referenced images beside the .md on download (P2-2). Off by default:
   * it is the extension's only outbound network activity. */
  downloadImages: boolean;
  /** User-editable YAML frontmatter template (P2-3). */
  frontmatterTemplate: string;
  /** Pin the export to Obsidian conventions (P3-2). Overrides the knobs in
   *  OBSIDIAN_PRESET without overwriting what the user stored. */
  obsidianPreset: boolean;
  /** Wrap right-to-left content in <div dir="rtl"> so Markdown renderers lay
   * it out RTL. Frontmatter stays outside. LTR content is never touched. */
  rtlWrapper: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  includeMetadata: true,
  includeToc: true,
  preserveImages: true,
  preserveLinks: true,
  detectCodeLanguage: true,
  autoGenerate: true,
  downloadImages: false,
  frontmatterTemplate: DEFAULT_FRONTMATTER_TEMPLATE,
  obsidianPreset: false,
  rtlWrapper: true,
};

/** Per-site extraction overrides (P2-1): hostname -> extra CSS selectors
 * removed from the page clone before Readability runs. */
export type SiteOverrides = Record<string, string[]>;
