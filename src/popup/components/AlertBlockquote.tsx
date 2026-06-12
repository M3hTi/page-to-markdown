import React from 'react';
import {
  Info,
  Lightbulb,
  MessageSquareWarning,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AlertKind } from '@/markdown/callouts';

const ALERT_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/;

// Matches GitHub's alert palette.
const STYLES: Record<AlertKind, { icon: LucideIcon; label: string; border: string; text: string }> = {
  NOTE: { icon: Info, label: 'Note', border: 'border-l-blue-500', text: 'text-blue-600' },
  TIP: { icon: Lightbulb, label: 'Tip', border: 'border-l-green-600', text: 'text-green-700' },
  IMPORTANT: {
    icon: MessageSquareWarning,
    label: 'Important',
    border: 'border-l-purple-500',
    text: 'text-purple-600',
  },
  WARNING: {
    icon: TriangleAlert,
    label: 'Warning',
    border: 'border-l-amber-500',
    text: 'text-amber-600',
  },
  CAUTION: { icon: OctagonAlert, label: 'Caution', border: 'border-l-red-500', text: 'text-red-600' },
};

type ParagraphElement = React.ReactElement<{ children?: React.ReactNode }>;

/**
 * Blockquote renderer for the preview pane: when the quote starts with a
 * GitHub alert marker ([!NOTE] etc.), render it with the matching icon and
 * colored border; otherwise fall through to a normal blockquote.
 */
export function AlertBlockquote({ children }: { children?: React.ReactNode }) {
  const items = React.Children.toArray(children);
  const pIndex = items.findIndex((c) => React.isValidElement(c) && c.type === 'p');

  if (pIndex !== -1) {
    const paragraph = items[pIndex] as ParagraphElement;
    const pChildren = React.Children.toArray(paragraph.props.children);
    const first = pChildren[0];

    if (typeof first === 'string') {
      const match = first.match(ALERT_RE);
      if (match) {
        const { icon: Icon, label, border, text } = STYLES[match[1] as AlertKind];
        const rest = first.slice(match[0].length);
        const restChildren = rest ? [rest, ...pChildren.slice(1)] : pChildren.slice(1);
        const body =
          restChildren.length > 0
            ? React.cloneElement(paragraph, {}, ...restChildren)
            : null;

        return (
          <div className={cn('mb-3 rounded-r-md border border-l-4 bg-muted/40 px-3 py-2', border)}>
            <p className={cn('mb-1 flex items-center gap-1.5 font-semibold', text)}>
              <Icon className="size-4 shrink-0" aria-hidden />
              {label}
            </p>
            {body}
            {items.slice(pIndex + 1)}
          </div>
        );
      }
    }
  }

  return <blockquote>{children}</blockquote>;
}
