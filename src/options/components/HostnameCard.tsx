import { Trash2 } from 'lucide-react';
import { Button } from '@/popup/components/ui/button';
import { Card, CardContent } from '@/popup/components/ui/card';
import { Input } from '@/popup/components/ui/input';
import { Textarea } from '@/popup/components/ui/textarea';

interface HostnameCardProps {
  hostname: string;
  selectorsText: string;
  errors: string[];
  onHostnameChange: (value: string) => void;
  onSelectorsChange: (value: string) => void;
  onRemove: () => void;
}

/**
 * Presentational only (P2-1) — renders one hostname/selectors pair and
 * dispatches to the handlers the options page supplies. All validation
 * decisions live in validateOverrideCards; this component just displays
 * whatever errors it's given.
 */
export function HostnameCard({
  hostname,
  selectorsText,
  errors,
  onHostnameChange,
  onSelectorsChange,
  onRemove,
}: HostnameCardProps) {
  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <div className="flex items-center gap-2">
          <Input
            value={hostname}
            onChange={(e) => onHostnameChange(e.target.value)}
            placeholder="example.com"
            aria-label="Hostname"
          />
          <Button variant="ghost" size="icon" onClick={onRemove} aria-label="Remove hostname">
            <Trash2 aria-hidden />
          </Button>
        </div>
        <Textarea
          value={selectorsText}
          onChange={(e) => onSelectorsChange(e.target.value)}
          placeholder={'.ad-banner\naside.related'}
          rows={4}
          aria-label="Selectors"
        />
        {errors.length > 0 && (
          <ul className="space-y-0.5 text-xs text-destructive">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
