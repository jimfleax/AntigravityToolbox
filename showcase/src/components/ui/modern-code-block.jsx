import * as React from "react";
import Prism from "prismjs";
import "prismjs/components/prism-javascript.js";
import "prismjs/components/prism-json.js";
import "prismjs/components/prism-bash.js";
import { FileCode } from "lucide-react";
import { cn } from "../../lib/utils.js";
import { CopyButton } from "./copy-button.jsx";

/**
 * Adapted from ModernCodeBlock.jsx in the existing frontend.
 */
export const ModernCodeBlock = React.memo(function ModernCodeBlock({
  code = "",
  language = "bash",
  filename,
  className,
}) {
  const codeRef = React.useRef(null);

  const cleanCode = React.useMemo(
    () => String(code || "").replace(/\n$/, ""),
    [code],
  );

  React.useEffect(() => {
    const node = codeRef.current;
    if (!node || !Prism.languages[language]) return;
    Prism.highlightElement(node);
  }, [cleanCode, language]);

  return (
    <div
      className={cn(
        "rounded-xl border border-border-subtle/90 bg-white/80 backdrop-blur-md shadow-md overflow-hidden",
        className,
      )}
    >
      <div className="flex items-center justify-between px-4 py-2.5 bg-surface-hover/85 border-b border-border-subtle">
        <div className="flex items-center gap-2 text-[11px] font-mono text-text-muted">
          <FileCode className="h-3.5 w-3.5 text-accent-purple" />
          <span className="font-semibold text-text-main">
            {filename || language}
          </span>
        </div>

        <CopyButton text={cleanCode} />
      </div>

      <pre className="p-4 sm:p-5 text-xs sm:text-[13px] overflow-x-auto bg-white/65">
        <code ref={codeRef} className={`language-${language}`}>
          {cleanCode}
        </code>
      </pre>
    </div>
  );
});
