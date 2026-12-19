import * as React from "react";
import Prism from "prismjs";
import "prismjs/components/prism-javascript.js";
import "prismjs/components/prism-typescript.js";
import "prismjs/components/prism-json.js";
import "prismjs/components/prism-bash.js";
import "prismjs/components/prism-markdown.js";
import { Copy, Check, ChevronDown, ChevronUp, FileCode } from "lucide-react";
import { cn } from "../../lib/utils.js";
import { useContextMenu } from "./context-menu.jsx";

/**
 * ModernCodeBlock: Aceternity & Prism inspired syntax-highlighted
 * code container with language indicator, filename badge, copy button,
 * and collapsible height toggle.
 *
 * Props:
 * - code: string (source code to render)
 * - language: string (e.g., 'javascript', 'bash', 'json')
 * - filename: string (optional file label)
 * - maxHeight: number (default: 300)
 * - collapsible: boolean (default: true)
 * - className: string
 */
const MAX_HIGHLIGHT_CHARS = 40_000;

export const ModernCodeBlock = React.memo(function ModernCodeBlock({
  code = "",
  language = "text",
  filename,
  maxHeight = 300,
  collapsible = true,
  className,
}) {
  const { openContextMenu } = useContextMenu();
  const [copied, setCopied] = React.useState(false);
  const [isExpanded, setIsExpanded] = React.useState(false);
  const codeRef = React.useRef(null);
  const preRef = React.useRef(null);
  const [needsCollapse, setNeedsCollapse] = React.useState(false);

  const cleanCode = React.useMemo(
    () => String(code || "").replace(/\n$/, ""),
    [code],
  );

  // Defer syntax highlighting so rapid infinite-scroll mounts stay responsive
  React.useEffect(() => {
    const node = codeRef.current;
    if (
      !node ||
      !Prism.languages[language] ||
      cleanCode.length > MAX_HIGHLIGHT_CHARS
    ) {
      return undefined;
    }

    if (
      typeof window !== "undefined" &&
      typeof window.requestIdleCallback === "function"
    ) {
      const idleId = window.requestIdleCallback(
        () => {
          if (codeRef.current) Prism.highlightElement(codeRef.current);
        },
        { timeout: 250 },
      );
      return () => window.cancelIdleCallback(idleId);
    }

    const rafId = requestAnimationFrame(() => {
      if (codeRef.current) Prism.highlightElement(codeRef.current);
    });
    return () => cancelAnimationFrame(rafId);
  }, [cleanCode, language]);

  // Check if content exceeds maxHeight
  React.useEffect(() => {
    if (
      preRef.current &&
      collapsible &&
      preRef.current.scrollHeight > maxHeight
    ) {
      setNeedsCollapse(true);
    }
  }, [cleanCode, maxHeight, collapsible]);

  const handleCopy = React.useCallback(async () => {
    try {
      await navigator.clipboard.writeText(cleanCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy code:", err);
    }
  }, [cleanCode]);

  const handleCopyMarkdownFence = React.useCallback(async () => {
    const fenced = `\`\`\`${language || ""}\n${cleanCode}\n\`\`\``;
    try {
      await navigator.clipboard.writeText(fenced);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy markdown code block:", err);
    }
  }, [cleanCode, language]);

  const handleContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "code-copy",
          label: "Copy Code",
          icon: Copy,
          variant: "accent",
          onSelect: handleCopy,
        },
        {
          id: "code-copy-fence",
          label: "Copy as Markdown Block",
          icon: FileCode,
          onSelect: handleCopyMarkdownFence,
        },
        needsCollapse && { type: "separator" },
        needsCollapse && {
          id: "code-toggle-expand",
          label: isExpanded ? "Collapse Code" : "Expand Code",
          icon: isExpanded ? ChevronUp : ChevronDown,
          onSelect: () => setIsExpanded((prev) => !prev),
        },
      ],
      { label: "Code block menu" },
    );
  };

  return (
    <div
      onContextMenu={handleContextMenu}
      className={cn(
        "relative my-3 rounded-xl border border-accent-blue-border/85 bg-gradient-to-b from-accent-blue-surface/20 to-white overflow-hidden shadow-xs group",
        className,
      )}
    >
      {/* Top Header Bar */}
      <div className="flex items-center justify-between px-3.5 py-2 bg-gradient-to-r from-accent-blue-surface/65 to-accent-purple-surface/35 border-b border-accent-blue-border/75 text-xs">
        <div className="flex items-center gap-2">
          {filename ? (
            <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-text-main">
              <FileCode className="h-3.5 w-3.5 text-accent-blue" />
              <span>{filename}</span>
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-white border border-accent-blue-border text-accent-blue shadow-2xs">
              {language}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 text-[11px] font-medium text-accent-blue/80 hover:text-accent-blue transition-colors cursor-pointer"
        >
          {copied ? (
            <Check className="h-3 w-3 text-presence-active" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>

      {/* Code Area */}
      <div className="relative">
        <pre
          ref={preRef}
          style={{
            maxHeight:
              needsCollapse && !isExpanded ? `${maxHeight}px` : undefined,
          }}
          className="p-4 overflow-x-auto text-xs font-mono leading-relaxed transition-all duration-200 select-text"
        >
          <code
            ref={codeRef}
            className={language ? `language-${language}` : ""}
          >
            {cleanCode}
          </code>
        </pre>

        {/* Gradient Mask & Expand Button */}
        {needsCollapse && !isExpanded && (
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white via-white/85 to-transparent flex items-end justify-center pb-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              className="flex items-center gap-1 px-3 py-1 text-[11px] font-semibold text-accent-blue bg-accent-blue-surface rounded-md border border-accent-blue-border shadow-xs hover:bg-accent-blue-border/50 transition-colors cursor-pointer"
            >
              <ChevronDown className="h-3 w-3" />
              <span>Expand code</span>
            </button>
          </div>
        )}
      </div>

      {/* Collapse button when expanded */}
      {needsCollapse && isExpanded && (
        <div className="flex justify-center py-1.5 bg-accent-blue-surface/40 border-t border-accent-blue-border/60">
          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            className="flex items-center gap-1 px-3 py-0.5 text-[11px] font-medium text-accent-blue hover:text-accent-blue-hover transition-colors cursor-pointer"
          >
            <ChevronUp className="h-3 w-3" />
            <span>Collapse code</span>
          </button>
        </div>
      )}
    </div>
  );
});

const InPreBlockContext = React.createContext(false);

/**
 * ReactMarkdown `pre` component that unwraps the outer `<pre>` (since
 * `ModernCodeBlock` renders its own `<pre>`) while signaling block context
 * to descendant `MarkdownCodeBlock` elements.
 */
export function MarkdownPreBlock({ children }) {
  return (
    <InPreBlockContext.Provider value={true}>
      {children}
    </InPreBlockContext.Provider>
  );
}

/**
 * ReactMarkdown `code` component that keeps inline snippets inline and renders
 * fenced or multi-line code blocks with ModernCodeBlock.
 */
export const MarkdownCodeBlock = React.memo(function MarkdownCodeBlock({
  inline,
  className,
  children,
  node: _node,
  ...props
}) {
  const inPreBlock = React.useContext(InPreBlockContext);
  const match = /language-([\w-]+)/.exec(className || "");
  const lang = match ? match[1] : "";
  const rawCode = String(children ?? "");
  // react-markdown v9 removed the `inline` prop; detect block code via <pre> context, language class, or newlines.
  const isInline =
    typeof inline === "boolean"
      ? inline
      : !inPreBlock && !match && !rawCode.includes("\n");

  if (isInline) {
    return (
      <code
        className="inline bg-surface-hover border border-border-subtle px-1.5 py-0.5 rounded text-accent-blue font-mono text-xs"
        {...props}
      >
        {children}
      </code>
    );
  }

  return (
    <ModernCodeBlock
      code={rawCode.replace(/\n$/, "")}
      language={lang || "text"}
    />
  );
});

export default ModernCodeBlock;
