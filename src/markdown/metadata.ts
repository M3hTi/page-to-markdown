/** Placeholders a user may put in the frontmatter template (P2-3). */
const PLACEHOLDERS = ['title', 'url', 'date', 'byline'] as const;
type Placeholder = (typeof PLACEHOLDERS)[number];

const PLACEHOLDER_RE = /\{\{(\w+)\}\}/g;

/** The frontmatter shipped before templates existed; also the fallback. */
export const DEFAULT_FRONTMATTER_TEMPLATE = [
  '---',
  'title: "{{title}}"',
  'source: "{{url}}"',
  'exported_at: "{{date}}"',
  '---',
].join('\n');

/**
 * Values are substituted into double-quoted YAML scalars (as the default
 * template does), so they are escaped for that context. A template that
 * quotes nothing is the user's problem — we cannot escape for both.
 */
function escapeYaml(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

/**
 * Returns an error message, or null when the template is usable. Two rules:
 * it must be a `---`-fenced block (selection-logic.ts strips exactly that
 * shape, so an unfenced template would silently break the selection path),
 * and it may only reference known placeholders.
 */
export function validateFrontmatterTemplate(template: string): string | null {
  const lines = template.trim().split('\n');
  if (lines.length < 2 || lines[0].trim() !== '---' || lines[lines.length - 1].trim() !== '---') {
    return 'Template must start and end with a line containing only ---';
  }
  const unknown = [...template.matchAll(PLACEHOLDER_RE)]
    .map((m) => m[1])
    .filter((name) => !PLACEHOLDERS.includes(name as Placeholder));
  if (unknown.length > 0) {
    const listed = [...new Set(unknown)].map((n) => `{{${n}}}`).join(', ');
    const available = PLACEHOLDERS.map((n) => `{{${n}}}`).join(', ');
    return `Unknown placeholder ${listed}. Available: ${available}`;
  }
  return null;
}

export interface FrontmatterValues {
  title: string;
  url: string;
  byline: string | null;
  date?: Date;
}

/**
 * YAML frontmatter block for the exported Markdown. An invalid template never
 * throws — it falls back to DEFAULT_FRONTMATTER_TEMPLATE. Substitution is a
 * single pass, so a value that itself contains `{{url}}` is not re-expanded.
 */
export function renderFrontmatter(
  template: string,
  { title, url, byline, date = new Date() }: FrontmatterValues,
): string {
  const source =
    validateFrontmatterTemplate(template) === null ? template : DEFAULT_FRONTMATTER_TEMPLATE;
  const values: Record<Placeholder, string> = {
    title,
    url,
    byline: byline ?? '',
    date: date.toISOString().slice(0, 10),
  };
  return source
    .trim()
    .replace(PLACEHOLDER_RE, (whole, name: string) =>
      name in values ? escapeYaml(values[name as Placeholder]) : whole,
    );
}
