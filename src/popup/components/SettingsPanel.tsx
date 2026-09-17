import { Label } from '@/popup/components/ui/label';
import { Switch } from '@/popup/components/ui/switch';
import { OBSIDIAN_PRESET_KEYS } from '@/utils/obsidian';
import type { Settings } from '@/types';

/** Only the toggles belong here; frontmatterTemplate (P2-3) lives in Options. */
type ToggleKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

/** `requires` greys a row out while its prerequisite toggle is off. */
const ROWS: Array<{ key: ToggleKey; label: string; hint: string; requires?: ToggleKey }> = [
  { key: 'includeMetadata', label: 'Include Metadata', hint: 'YAML frontmatter from the template in Options' },
  { key: 'includeToc', label: 'Include Table of Contents', hint: 'Linked outline built from headings' },
  { key: 'preserveImages', label: 'Preserve Images', hint: 'Keep images with absolute URLs' },
  { key: 'preserveLinks', label: 'Preserve Links', hint: 'Keep links; off unwraps them to text' },
  { key: 'detectCodeLanguage', label: 'Detect Code Language', hint: 'Tag code fences with a language' },
  { key: 'autoGenerate', label: 'Auto-generate on Open', hint: 'Convert the page automatically when the popup opens' },
  {
    key: 'downloadImages',
    label: 'Download Images',
    hint: 'On download, also save the images into an assets/ folder beside the .md — the only time this extension touches the network',
    requires: 'preserveImages',
  },
  {
    key: 'obsidianPreset',
    label: 'Obsidian Preset',
    hint: 'Pin metadata, images and the assets/ folder layout to Obsidian conventions',
  },
];

const PINNED = new Set<string>(OBSIDIAN_PRESET_KEYS);

interface SettingsPanelProps {
  settings: Settings;
  onChange: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
}

export function SettingsPanel({ settings, onChange }: SettingsPanelProps) {
  return (
    <div className="space-y-3">
      {ROWS.map(({ key, label, hint, requires }) => {
        // The preset pins some rows to the value the export will actually use
        // (P3-2) — a switch the export ignores would just be a lie. Note that
        // `settings` arrives already resolved, so a pinned row renders its
        // forced value, not the stored one.
        const pinned = settings.obsidianPreset && PINNED.has(key);
        const disabled = pinned || (requires !== undefined && !settings[requires]);
        return (
          <div key={key} className="flex items-center justify-between gap-3">
            <Label
              htmlFor={key}
              title={pinned ? `${hint} — pinned by the Obsidian preset` : hint}
              className={disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}
            >
              {label}
            </Label>
            <Switch
              id={key}
              checked={settings[key]}
              disabled={disabled}
              onCheckedChange={(value) => onChange(key, value)}
            />
          </div>
        );
      })}
    </div>
  );
}
