import { Code, Eye, ImageOff } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { AlertBlockquote } from '@/popup/components/AlertBlockquote';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/popup/components/ui/tabs';
import { ScrollArea } from '@/popup/components/ui/scroll-area';
import { Textarea } from '@/popup/components/ui/textarea';
import type { TextDirection } from '@/types';

/** The preview never fetches images: a remote <img> would be a network request
 * the privacy promise rules out. The Markdown itself keeps the real link. */
function ImagePlaceholder({ alt }: { alt?: string }) {
  return (
    <span className="my-1 inline-flex items-center gap-1.5 rounded border border-dashed px-2 py-1 text-xs text-muted-foreground">
      <ImageOff className="size-3.5 shrink-0" aria-hidden />
      {alt || 'Image'} — not loaded in preview
    </span>
  );
}

interface MarkdownTabsProps {
  markdown: string;
  /** Direction of the captured content; rtl lays the preview out right-to-left. */
  dir?: TextDirection;
}

export function MarkdownTabs({ markdown, dir }: MarkdownTabsProps) {
  return (
    <Tabs defaultValue="markdown">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="markdown">
          <Code aria-hidden />
          Markdown
        </TabsTrigger>
        <TabsTrigger value="preview">
          <Eye aria-hidden />
          Preview
        </TabsTrigger>
      </TabsList>

      <TabsContent value="markdown">
        <Textarea
          readOnly
          value={markdown}
          aria-label="Generated Markdown"
          className="h-64 resize-none font-mono text-xs leading-relaxed"
        />
      </TabsContent>

      <TabsContent value="preview">
        <ScrollArea className="h-64 rounded-md border px-3 py-2">
          <div className="markdown-preview" dir={dir === 'rtl' ? 'rtl' : undefined}>
            <ReactMarkdown
              // Raw HTML (the <div dir="rtl"> wrapper) would be printed as literal
              // text; the preview takes its direction from `dir` instead.
              skipHtml
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeHighlight]}
              components={{
                blockquote: AlertBlockquote,
                img: ImagePlaceholder,
                // A same-window link would navigate the popup and lose the output.
                a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
              }}
            >
              {markdown}
            </ReactMarkdown>
          </div>
        </ScrollArea>
      </TabsContent>
    </Tabs>
  );
}
