import { RotateCcw } from 'lucide-react';
import { Button } from '@/popup/components/ui/button';
import { Card, CardContent } from '@/popup/components/ui/card';
import { Textarea } from '@/popup/components/ui/textarea';
import { DEFAULT_FRONTMATTER_TEMPLATE } from '@/markdown/metadata';

interface FrontmatterTemplateCardProps {
  template: string;
  error: string | null;
  onChange: (value: string) => void;
  onBlur?: () => void;
}

/**
 * Presentational only (P2-3) — the template editor. Validation lives in
 * validateFrontmatterTemplate; this component displays whatever error the
 * options page hands it.
 */
export function FrontmatterTemplateCard({
  template,
  error,
  onChange,
  onBlur,
}: FrontmatterTemplateCardProps) {
  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <Textarea
          value={template}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          rows={6}
          spellCheck={false}
          className="font-mono"
          aria-label="Frontmatter template"
        />
        {error ? (
          <p className="text-xs text-destructive">{error}</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Available placeholders: {'{{title}}'}, {'{{url}}'}, {'{{date}}'}, {'{{byline}}'}. Values
            are escaped for double-quoted YAML, so keep the quotes.
          </p>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onChange(DEFAULT_FRONTMATTER_TEMPLATE)}
          disabled={template === DEFAULT_FRONTMATTER_TEMPLATE}
        >
          <RotateCcw aria-hidden />
          Reset to default
        </Button>
      </CardContent>
    </Card>
  );
}
