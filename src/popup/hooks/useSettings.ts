import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_SETTINGS, type Settings } from '@/types';
import { withObsidianPreset } from '@/utils/obsidian';

const STORAGE_KEY = 'page-to-markdown-settings';

/**
 * The six settings toggles, persisted with chrome.storage.sync so they
 * follow the user across devices. Defaults: everything on. Older stored
 * settings simply merge over the defaults, so a newly added toggle (e.g.
 * autoGenerate, #21) picks up its default for existing users.
 */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    chrome.storage.sync
      .get(STORAGE_KEY)
      .then((stored) => {
        const saved = stored[STORAGE_KEY] as Partial<Settings> | undefined;
        if (saved) setSettings({ ...DEFAULT_SETTINGS, ...saved });
      })
      .catch((err) => console.error('Failed to load settings', err))
      .finally(() => setLoaded(true));
  }, []);

  /** Resolves with the write's error message, or null once stored. Never rejects,
   * so fire-and-forget callers (the popup toggles) stay safe. */
  const updateSetting = useCallback(
    <K extends keyof Settings>(key: K, value: Settings[K]): Promise<string | null> =>
      new Promise((resolve) => {
        setSettings((prev) => {
          const next = { ...prev, [key]: value };
          chrome.storage.sync.set({ [STORAGE_KEY]: next }).then(
            () => resolve(null),
            (err) => {
              console.error('Failed to save settings', err);
              resolve(err instanceof Error ? err.message : String(err));
            },
          );
          return next;
        });
      }),
    [],
  );

  // Resolved here so every consumer — popup, batch page — sees the Obsidian
  // preset applied without knowing it exists (P3-2). Writes stay raw, so
  // switching the preset off restores what the user had chosen. Memoized so
  // the identity only changes with the settings (the popup re-renders on it).
  const resolved = useMemo(() => withObsidianPreset(settings), [settings]);
  return { settings: resolved, updateSetting, loaded };
}
