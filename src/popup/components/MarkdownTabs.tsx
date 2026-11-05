import { Code, Eye } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { AlertBlockquote } from '@/popup/components/AlertBlockquote';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/popup/components/ui/tabs';
import { ScrollArea } from '@/popup/components/ui/scroll-area';
import { Textarea } from '@/popup/components/ui/textarea';

interface MarkdownTabsProps {
  markdown: string;
}

export function MarkdownTabs({ markdown }: MarkdownTabsProps) {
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
          <div className="markdown-preview">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeHighlight]}
              components={{
                blockquote: AlertBlockquote,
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
