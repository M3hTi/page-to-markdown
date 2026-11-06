import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/popup/components/ui/button';
import { Label } from '@/popup/components/ui/label';
import { Switch } from '@/popup/components/ui/switch';
import { HostnameCard } from '@/options/components/HostnameCard';
import { FrontmatterTemplateCard } from '@/options/components/FrontmatterTemplateCard';
import { useSettings } from '@/popup/hooks/useSettings';
import { validateFrontmatterTemplate } from '@/markdown/metadata';
import { getSiteOverrides, onSiteOverridesChanged, setSiteOverrides } from '@/utils/site-overrides';
import {
  overridesToCards,
  validateOverrideCards,
  type OverrideCardInput,
} from '@/options/site-overrides-logic';
import type { SiteOverrides } from '@/types';

const TEMPLATE_SAVE_DELAY_MS = 500;

interface OptionsAppProps {
  /** Injected in tests; defaults to the real chrome.storage.sync readers/writers. */
  loadOverrides?: () => Promise<SiteOverrides>;
  persistOverrides?: (overrides: SiteOverrides) => Promise<void>;
}

export function OptionsApp({
  loadOverrides = getSiteOverrides,
  persistOverrides = setSiteOverrides,
}: OptionsAppProps = {}) {
  // ponytail: the template shares the popup's settings object, so an edit here
  // and a toggle in an open popup can clobber each other. Give it its own
  // storage key if that ever actually bites.
  const { settings, updateSetting } = useSettings();
  const [cards, setCards] = useState<OverrideCardInput[]>([]);
  const [errors, setErrors] = useState<Map<string, string[]>>(new Map());
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Unsaved card edits. While set, a change made elsewhere is offered via the
  // banner instead of replacing the cards, and closing the tab warns.
  const [dirty, setDirty] = useState(false);
  const [changedElsewhere, setChangedElsewhere] = useState<SiteOverrides | null>(null);
  /** The map this page is writing, so its own onChanged echo is not "elsewhere". */
  const ownWrite = useRef<string | null>(null);

  // The template autosaves, but chrome.storage.sync allows only 120 writes a
  // minute, so a burst of typing is one write ~500 ms after the last key.
  // Blur, pagehide and unmount flush at once, so closing the tab loses nothing.
  const [templateDraft, setTemplateDraft] = useState<string | null>(null);
  const [templateSaveError, setTemplateSaveError] = useState<string | null>(null);
  const pendingTemplate = useRef<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const template = templateDraft ?? settings.frontmatterTemplate;

  const flushTemplate = useCallback(() => {
    clearTimeout(saveTimer.current);
    const value = pendingTemplate.current;
    if (value === null) return;
    pendingTemplate.current = null;
    void updateSetting('frontmatterTemplate', value).then((error) => {
      // A failed write stays pending, so the next blur/pagehide retries it.
      if (error && pendingTemplate.current === null) pendingTemplate.current = value;
      setTemplateSaveError(error);
    });
  }, [updateSetting]);

  const editTemplate = useCallback(
    (value: string) => {
      pendingTemplate.current = value;
      setTemplateDraft(value);
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(flushTemplate, TEMPLATE_SAVE_DELAY_MS);
    },
    [flushTemplate],
  );

  useEffect(() => {
    window.addEventListener('pagehide', flushTemplate);
    return () => {
      window.removeEventListener('pagehide', flushTemplate);
      flushTemplate();
    };
  }, [flushTemplate]);

  useEffect(() => {
    // Unlock only on success: unlocking over an empty list after a failed
    // read would let Save write {} and delete every stored rule.
    loadOverrides()
      .then((overrides) => {
        setCards(overridesToCards(overrides));
        setLoaded(true);
      })
      .catch((err) => {
        console.error('Failed to load site overrides', err);
        setLoadError(err instanceof Error ? err.message : String(err));
      });
  }, [loadOverrides]);

  const showOverrides = useCallback((overrides: SiteOverrides) => {
    setCards(overridesToCards(overrides));
    setErrors(new Map());
    setQuotaError(null);
    setDirty(false);
    setChangedElsewhere(null);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    return onSiteOverridesChanged((latest) => {
      if (JSON.stringify(latest) === ownWrite.current) return;
      if (dirty) setChangedElsewhere(latest);
      else showOverrides(latest);
    });
  }, [loaded, dirty, showOverrides]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = ''; // older Chrome needs it set to show the prompt
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const addCard = useCallback(() => {
    setCards((prev) => [...prev, { id: crypto.randomUUID(), hostname: '', selectorsText: '' }]);
    setDirty(true);
  }, []);

  const updateCard = useCallback((id: string, patch: Partial<OverrideCardInput>) => {
    setCards((prev) => prev.map((card) => (card.id === id ? { ...card, ...patch } : card)));
    setDirty(true);
  }, []);

  const removeCard = useCallback((id: string) => {
    setCards((prev) => prev.filter((card) => card.id !== id));
    setDirty(true);
  }, []);

  const save = useCallback(async () => {
    // Initial-load race guard: before the load resolves, `cards` is still []
    // and indistinguishable from a genuinely-empty list, so saving here would
    // persist {} and destroy every stored override. The buttons are disabled
    // while !loaded too; this is the behavioral backstop.
    if (!loaded) return;
    const result = validateOverrideCards(cards, chrome.storage.sync.QUOTA_BYTES_PER_ITEM);
    if (!result.ok) {
      setErrors(result.cardErrors);
      setQuotaError(result.quotaError);
      if (result.quotaError) toast.error(result.quotaError);
      return;
    }
    setErrors(new Map());
    setQuotaError(null);
    try {
      ownWrite.current = JSON.stringify(result.overrides);
      await persistOverrides(result.overrides);
      setDirty(false);
      setChangedElsewhere(null); // saving is the explicit choice to keep this version
      toast.success('Site overrides saved');
    } catch (err) {
      console.error('Failed to save site overrides', err);
      toast.error('Failed to save site overrides');
    }
  }, [cards, loaded, persistOverrides]);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-lg font-semibold">Page to Markdown options</h1>

      <section className="space-y-3">
        <header>
          <h2 className="text-base font-semibold">Per-site extraction overrides</h2>
          <p className="text-sm text-muted-foreground">
            Add CSS selectors to remove from a specific site before converting it, on top of the
            built-in noise removal.
          </p>
        </header>

        {loadError && (
          <p role="alert" className="text-sm text-destructive">
            Couldn&apos;t load your site overrides ({loadError}). Editing is off so nothing gets
            overwritten. Reload this page to try again.
          </p>
        )}
        {changedElsewhere && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 rounded-md border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-900"
          >
            <p className="flex-1">
              Your site rules were changed somewhere else, for example in another tab. Your
              unsaved edits here are still shown. Save keeps them; Load latest discards them.
            </p>
            <Button size="sm" variant="secondary" onClick={() => showOverrides(changedElsewhere)}>
              Load latest
            </Button>
          </div>
        )}
        {quotaError && <p className="text-sm text-destructive">{quotaError}</p>}

        <div className="space-y-3">
        {loaded &&
          cards.map((card) => (
            <HostnameCard
              key={card.id}
              hostname={card.hostname}
              selectorsText={card.selectorsText}
              errors={errors.get(card.id) ?? []}
              onHostnameChange={(value) => updateCard(card.id, { hostname: value })}
              onSelectorsChange={(value) => updateCard(card.id, { selectorsText: value })}
              onRemove={() => removeCard(card.id)}
            />
          ))}
        </div>

        <div className="flex gap-2">
          <Button variant="secondary" onClick={addCard} disabled={!loaded}>
            <Plus aria-hidden />
            Add hostname
          </Button>
          <Button onClick={save} disabled={!loaded}>
            <Save aria-hidden />
            Save
          </Button>
        </div>
      </section>

      <section className="space-y-2">
        <header>
          <h2 className="text-base font-semibold">Right-to-left pages</h2>
          <p className="text-sm text-muted-foreground">
            Persian, Arabic, Hebrew and other right-to-left content is wrapped in{' '}
            <code>&lt;div dir=&quot;rtl&quot;&gt;</code> so Typora, Obsidian and VS Code show it
            right-to-left. Frontmatter stays outside; left-to-right pages are never changed.
          </p>
        </header>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="rtlWrapper" className="cursor-pointer">
            Right-to-left wrapper
          </Label>
          <Switch
            id="rtlWrapper"
            checked={settings.rtlWrapper}
            onCheckedChange={(value) => void updateSetting('rtlWrapper', value)}
          />
        </div>
      </section>

      <section className="space-y-2">
        <header>
          <h2 className="text-base font-semibold">Frontmatter template</h2>
          <p className="text-sm text-muted-foreground">
            The YAML block prepended to each export, when &ldquo;Include metadata&rdquo; is on.
            Saved automatically a moment after you stop typing; an invalid template falls back to
            the default.
          </p>
        </header>
        <FrontmatterTemplateCard
          template={template}
          error={validateFrontmatterTemplate(template)}
          onChange={editTemplate}
          onBlur={flushTemplate}
        />
        {templateSaveError && (
          <p role="alert" className="text-xs text-destructive">
            Couldn&apos;t save the template: {templateSaveError}. Your edit is kept here; change it
            or click outside the box to try again.
          </p>
        )}
      </section>
    </main>
  );
}
