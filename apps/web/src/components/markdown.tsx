import { type ComponentProps, memo } from 'react';
import ReactMarkdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkBreaks from 'remark-breaks';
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

function MarkdownCodeBlock({ code, language }: { readonly code: string; readonly language: string }) {
  const lines = useHighlightedCode(code, language);
  return (
    <CodeBlock className="not-typeset mt-(--typeset-flow)">
      <CodeBlockHeader>
        <CodeBlockTitle>{language === '' ? 'text' : language}</CodeBlockTitle>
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

/** Fenced code arrives as `<pre><code>`, so its text and language are read from the syntax tree. */
function MarkdownPre({ node, children }: ComponentProps<'pre'> & ExtraProps) {
  const element = node?.children[0];
  if (element?.type !== 'element' || element.tagName !== 'code') {
    return <pre>{children}</pre>;
  }
  const { className } = element.properties;
  const languageClass = Array.isArray(className) ? className.map(String).find((name) => name.startsWith('language-')) : undefined;
  const code = element.children.map((child) => (child.type === 'text' ? child.value : '')).join('');
  return <MarkdownCodeBlock code={code.replace(/\n$/, '')} language={languageClass?.slice('language-'.length) ?? ''} />;
}

const components: Components = {
  pre: MarkdownPre,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  // A link, not an image: the browser would fetch any address the agent was talked into writing, with what it read in the URL.
  img: ({ src, alt }) => (
    <a href={src} target="_blank" rel="noreferrer">
      {alt === undefined || alt === '' ? src : alt}
    </a>
  ),
  table: ({ children }) => (
    <div className="typeset-scroll">
      <table>{children}</table>
    </div>
  )
};

/** Agents break lines to be seen, as in a list without bullets; markdown alone would run them together. */
const plugins = [remarkGfm, remarkBreaks];

/** The agent's markdown. HTML in it shows as text. Memoized, so a new message does not parse the earlier ones again. */
export const Markdown = memo(function Markdown({ text }: { readonly text: string }) {
  return (
    <div className="typeset typeset-chat w-full min-w-0">
      <ReactMarkdown remarkPlugins={plugins} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
