import { FolderSync } from "lucide-react";
import { Input } from "../ui/input.jsx";
import { Checkbox } from "../ui/checkbox.jsx";

export function validateRemapTargetPath(value) {
  if (typeof value !== "string" || !value.trim()) {
    return 'Target path is required (or check "Keep original path").';
  }
  if (value.includes("\0")) {
    return "Target path must not contain null bytes.";
  }
  const normalized = value.replace(/\\/g, "/");
  const isAbsUnix = normalized.startsWith("/");
  const isAbsWin = /^[A-Za-z]:\//.test(normalized);
  if (!isAbsUnix && !isAbsWin) {
    return 'Target path must be an absolute path without ".." segments.';
  }
  const segments = normalized.split("/");
  if (segments.includes("..")) {
    return 'Target path must be an absolute path without ".." segments.';
  }
  return null;
}

export function PathRemapperPanel({
  unmappedPrefixes = [],
  remaps = [],
  onChange,
}) {
  if (!unmappedPrefixes.length) return null;

  function updateEntry(fromPrefix, patch) {
    const next = remaps.map((r) =>
      r.fromPrefix === fromPrefix ? { ...r, ...patch } : r,
    );
    onChange?.(next);
  }

  return (
    <div className="space-y-2.5 rounded-lg border border-border-subtle bg-surface-hover/30 p-3">
      <div className="flex items-center gap-2">
        <FolderSync className="h-4 w-4 text-accent-blue" />
        <h4 className="text-xs font-semibold text-text-main">
          Unmapped Workspaces (Cross-Machine Path Remapper)
        </h4>
      </div>
      <p className="text-[11px] text-text-muted">
        These workspace prefixes from the backup do not exist on this machine.
        Map them to a local directory or keep the original paths.
      </p>

      <div className="space-y-2.5">
        {unmappedPrefixes.map((fromPrefix) => {
          const entry = remaps.find((r) => r.fromPrefix === fromPrefix) || {
            fromPrefix,
            toPrefix: "",
            keepOriginal: false,
          };
          const err = !entry.keepOriginal
            ? validateRemapTargetPath(entry.toPrefix)
            : null;

          return (
            <div
              key={fromPrefix}
              className="space-y-1.5 rounded-md border border-border-subtle bg-card p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-text-muted">
                  From: {fromPrefix}
                </span>
                <label className="flex items-center gap-1.5 text-[11px] text-text-muted cursor-pointer">
                  <Checkbox
                    checked={Boolean(entry.keepOriginal)}
                    onCheckedChange={(checked) =>
                      updateEntry(fromPrefix, {
                        keepOriginal: Boolean(checked),
                      })
                    }
                    aria-label={`Keep original path for ${fromPrefix}`}
                  />
                  Keep original path
                </label>
              </div>

              {!entry.keepOriginal && (
                <div>
                  <Input
                    value={entry.toPrefix}
                    onChange={(e) =>
                      updateEntry(fromPrefix, { toPrefix: e.target.value })
                    }
                    placeholder="/home/user/projects"
                    aria-label={`Remap target for ${fromPrefix}`}
                    className="h-8 text-xs font-mono"
                  />
                  {err && (
                    <p className="mt-1 text-[11px] text-presence-destructive">
                      {err}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
