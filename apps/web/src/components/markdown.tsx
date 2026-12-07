import type { ComponentProps } from 'react';
import ReactMarkdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle
} from '~/components/ui/code-block';
import { useHighlightedCode } from '~/hooks/use-highlighted-code';

function HighlightedCode({ code, language }: { readonly code: string; readonly language: string }) {
  const lines = useHighlightedCode(code, language);
  return (
    <CodeBlock className="not-typeset mt-(--typeset-flow)">
      <CodeBlockHeader>
        <CodeBlockTitle>{language || 'text'}</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton value={code} />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent>
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  );
}

/** A fenced block arrives as `<pre><code class="language-x">`, so its language and text are read from the syntax tree. */
function Pre({ node, children, ...props }: ComponentProps<'pre'> & ExtraProps) {
  const element = node?.children[0];
  if (element?.type !== 'element' || element.tagName !== 'code') {
    return <pre {...props}>{children}</pre>;
  }
  const { className } = element.properties;
  const classes = Array.isArray(className) ? className.join(' ') : '';
  const code = element.children.map((child) => (child.type === 'text' ? child.value : '')).join('');
  return <HighlightedCode code={code.replace(/\n$/, '')} language={/language-(\S+)/.exec(classes)?.[1] ?? ''} />;
}

function ExternalLink({ href, children }: Pick<ComponentProps<'a'>, 'href' | 'children'>) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

const components: Components = {
  pre: Pre,
  a: ({ href, children }) => <ExternalLink href={href}>{children}</ExternalLink>,
  // Never loaded by itself: a page the agent read could have it write an image URL that carries data away.
  img: ({ src, alt }) => <ExternalLink href={src}>{alt !== undefined && alt !== '' ? alt : 'Image'}</ExternalLink>,
  // Wraps to fit, and scrolls by itself only when it cannot.
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  )
};

/** Markdown the agent wrote. HTML in it is shown as text, and only safe link schemes survive: react-markdown's defaults. */
export function Markdown({ children }: { readonly children: string }) {
  return (
    <div className="typeset typeset-chat">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
