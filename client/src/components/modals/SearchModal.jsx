import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogContent
} from '../ui/dialog.jsx';
import { Search, Loader2, MessageSquare, FolderGit2 } from 'lucide-react';
import { searchConversations } from '../../api/search.js';
import { formatRelativeTime } from '../../lib/formatters.js';

export function SearchModal({ isOpen, onClose }) {
  const [query, setQuery] = React.useState('');
  const [results, setResults] = React.useState([]);
  const [loading, setLoading] = React.useState(false);
  const [searched, setSearched] = React.useState(false);
  const navigate = useNavigate();

  React.useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setResults([]);
      setSearched(false);
      setLoading(false);
    }
  }, [isOpen]);

  // Debounced search
  React.useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearched(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    const handler = setTimeout(async () => {
      try {
        const res = await searchConversations(trimmed, { pageSize: 15 });
        setResults(res.data || []);
      } catch (err) {
        console.error('Search failed:', err);
        setResults([]);
      } finally {
        setLoading(false);
        setSearched(true);
      }
    }, 250);

    return () => clearTimeout(handler);
  }, [query]);

  const handleSelect = (convId) => {
    onClose();
    navigate(`/conversations/${convId}`);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden bg-card border-border-subtle shadow-2xl">
        <div className="flex items-center border-b border-border-subtle px-4 py-3 gap-3 bg-canvas">
          <Search className="h-5 w-5 text-text-muted shrink-0" />
          <input
            type="text"
            placeholder="Search all conversations, turns, and code (FTS5)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-sm text-text-main placeholder:text-text-muted focus:outline-none"
            autoFocus
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-accent-blue shrink-0" />}
          <kbd className="hidden sm:inline-flex h-5 items-center gap-1 rounded border border-border-subtle bg-card px-1.5 font-mono text-[10px] font-medium text-text-muted shadow-xs">
            ESC
          </kbd>
        </div>

        {/* Results Stream */}
        <div className="max-h-[60vh] overflow-y-auto divide-y divide-border-subtle p-1">
          {query.trim() === '' ? (
            <div className="p-8 text-center text-xs text-text-muted font-medium">
              Type keywords or phrases to search indexed conversations across all workspaces.
            </div>
          ) : loading && results.length === 0 ? (
            <div className="p-8 text-center text-xs text-text-muted flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-accent-blue" />
              <span>Searching SQLite FTS5 index...</span>
            </div>
          ) : searched && results.length === 0 ? (
            <div className="p-8 text-center text-xs text-text-muted">
              No matching conversations or code snippets found for "{query}".
            </div>
          ) : (
            results.map((hit) => (
              <div
                key={hit.conversation_id}
                onClick={() => handleSelect(hit.conversation_id)}
                className="p-3.5 hover:bg-surface-hover transition-colors cursor-pointer rounded-lg text-xs space-y-1.5 group"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-text-main group-hover:text-accent-blue transition-colors truncate">
                    <MessageSquare className="h-3.5 w-3.5 text-accent-blue shrink-0" />
                    <span className="truncate">{hit.title || 'Untitled Conversation'}</span>
                  </div>

                  <span className="text-[10px] font-mono text-text-muted shrink-0 font-medium">
                    {hit.last_modified_time ? formatRelativeTime(hit.last_modified_time) : ''}
                  </span>
                </div>

                {/* Match snippet with <mark> highlighting */}
                {hit.snippet ? (
                  <div
                    className="text-[11px] text-text-main line-clamp-2 leading-relaxed [&>mark]:bg-presence-warning-surface [&>mark]:text-presence-warning [&>mark]:px-1 [&>mark]:rounded font-mono"
                    dangerouslySetInnerHTML={{ __html: hit.snippet }}
                  />
                ) : (
                  hit.first_user_prompt && (
                    <p className="text-[11px] text-text-muted line-clamp-1 italic">
                      "{hit.first_user_prompt}"
                    </p>
                  )
                )}

                <div className="flex items-center gap-2 text-[10px] text-text-muted font-medium flex-wrap">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] font-semibold">
                    <FolderGit2 className="h-3 w-3 shrink-0" />
                    <span>{hit.project_name || 'Global'}</span>
                  </span>
                  <span>•</span>
                  <span className="font-mono">ID: {hit.conversation_id.slice(0, 8)}...</span>
                  {hit.source && (
                    <>
                      <span>•</span>
                      <span className="uppercase">{hit.source}</span>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
