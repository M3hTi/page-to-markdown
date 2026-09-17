import type { Settings } from '@/types';

/**
 * The knobs the Obsidian preset pins, and what it pins them to (P3-2).
 *
 * Deliberately small, because most of what Obsidian wants the exporter already
 * does: callouts are emitted as GitHub alerts, which Obsidian renders natively,
 * and P2-2's `<slug>/<slug>.md` + `<slug>/assets/` layout is already a
 * self-contained folder you can drop into a vault. Filenames are wikilink-safe
 * for everyone, not just here — see slugifyTitle.
 *
 * No vault detection and no `obsidian://` URIs: presets only, per the roadmap.
 */
export const OBSIDIAN_PRESET = {
  /** Obsidian reads YAML frontmatter as note properties. */
  includeMetadata: true,
  preserveImages: true,
  /** Saves images into the vault-friendly assets/ folder rather than leaving
   *  the note pointing at the open web. */
  downloadImages: true,
} as const;

export type ObsidianPresetKey = keyof typeof OBSIDIAN_PRESET;

export const OBSIDIAN_PRESET_KEYS = Object.keys(OBSIDIAN_PRESET) as ObsidianPresetKey[];

/**
 * The settings as the exporter should actually see them. Resolved once in
 * useSettings, so every consumer — popup, batch page — gets the preset applied
 * without knowing it exists. The stored values are left alone, so switching the
 * preset off restores exactly what the user had chosen before.
 */
export function withObsidianPreset(settings: Settings): Settings {
  return settings.obsidianPreset ? { ...settings, ...OBSIDIAN_PRESET } : settings;
}
