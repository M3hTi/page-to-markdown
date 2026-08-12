import { useCallback, useEffect, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/popup/components/ui/button';
import { HostnameCard } from '@/options/components/HostnameCard';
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
  const [cards, setCards] = useState<OverrideCardInput[]>([]);
  const [errors, setErrors] = useState<Map<string, string[]>>(new Map());
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    loadOverrides()
      .then((overrides) => setCards(overridesToCards(overrides)))
      .catch((err) => console.error('Failed to load site overrides', err))
      .finally(() => setLoaded(true));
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
      <header>
        <h1 className="text-lg font-semibold">Per-site extraction overrides</h1>
        <p className="text-sm text-muted-foreground">
          Add CSS selectors to remove from a specific site before converting it, on top of the
          built-in noise removal.
        </p>
      </header>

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
    </main>
  );
}
