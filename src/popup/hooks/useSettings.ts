import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, type Settings } from '@/types';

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

  const updateSetting = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      chrome.storage.sync
        .set({ [STORAGE_KEY]: next })
        .catch((err) => console.error('Failed to save settings', err));
      return next;
    });
  }, []);

  return { settings, updateSetting, loaded };
}
