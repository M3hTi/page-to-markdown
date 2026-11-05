import { useCallback, useEffect, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/popup/components/ui/button';
import { HostnameCard } from '@/options/components/HostnameCard';
import { FrontmatterTemplateCard } from '@/options/components/FrontmatterTemplateCard';
import { useSettings } from '@/popup/hooks/useSettings';
import { validateFrontmatterTemplate } from '@/markdown/metadata';
import { getSiteOverrides, setSiteOverrides } from '@/utils/site-overrides';
import {
  overridesToCards,
  validateOverrideCards,
  type OverrideCardInput,
} from '@/options/site-overrides-logic';
import type { SiteOverrides } from '@/types';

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

  const addCard = useCallback(() => {
    setCards((prev) => [...prev, { id: crypto.randomUUID(), hostname: '', selectorsText: '' }]);
  }, []);

  const updateCard = useCallback((id: string, patch: Partial<OverrideCardInput>) => {
    setCards((prev) => prev.map((card) => (card.id === id ? { ...card, ...patch } : card)));
  }, []);

  const removeCard = useCallback((id: string) => {
    setCards((prev) => prev.filter((card) => card.id !== id));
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
      await persistOverrides(result.overrides);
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
          <h2 className="text-base font-semibold">Frontmatter template</h2>
          <p className="text-sm text-muted-foreground">
            The YAML block prepended to each export, when &ldquo;Include metadata&rdquo; is on.
            Saved as you type; an invalid template falls back to the default.
          </p>
        </header>
        <FrontmatterTemplateCard
          template={settings.frontmatterTemplate}
          error={validateFrontmatterTemplate(settings.frontmatterTemplate)}
          onChange={(value) => updateSetting('frontmatterTemplate', value)}
        />
      </section>
    </main>
  );
}
