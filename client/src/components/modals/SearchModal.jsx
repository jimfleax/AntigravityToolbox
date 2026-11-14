import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle
} from '../ui/dialog.jsx';
import { Input } from '../ui/input.jsx';
import { Search, Loader2, ArrowRight, MessageSquare, Terminal } from 'lucide-react';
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
      <DialogContent className="max-w-2xl p-0 overflow-hidden bg-white border-[#dadce0] shadow-2xl">
        <div className="flex items-center border-b border-[#dadce0] px-4 py-3 gap-3 bg-[#f8f9fa]">
          <Search className="h-5 w-5 text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder="Search all conversations, turns, and code (FTS5)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            autoFocus
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-[#1a73e8] shrink-0" />}
          <kbd className="hidden sm:inline-flex h-5 items-center gap-1 rounded border border-[#dadce0] bg-white px-1.5 font-mono text-[10px] font-medium text-slate-500 shadow-xs">
            ESC
          </kbd>
        </div>

        {/* Results Stream */}
        <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#dadce0] p-1">
          {query.trim() === '' ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Type keywords or phrases to search indexed conversations across all workspaces.
            </div>
          ) : loading && results.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#1a73e8]" />
              <span>Searching SQLite FTS5 index...</span>
            </div>
          ) : searched && results.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No matching conversations or code snippets found for "{query}".
            </div>
          ) : (
            results.map((hit) => (
              <div
                key={hit.conversation_id}
                onClick={() => handleSelect(hit.conversation_id)}
                className="p-3.5 hover:bg-[#f1f3f4] transition-colors cursor-pointer rounded-lg text-xs space-y-1.5 group"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 group-hover:text-[#1a73e8] transition-colors truncate">
                    <MessageSquare className="h-3.5 w-3.5 text-[#1a73e8] shrink-0" />
                    <span className="truncate">{hit.title || 'Untitled Conversation'}</span>
                  </div>

                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {hit.last_modified_time ? formatRelativeTime(hit.last_modified_time) : ''}
                  </span>
                </div>

                {/* Match snippet with <mark> highlighting */}
                {hit.snippet ? (
                  <div
                    className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed [&>mark]:bg-amber-100 [&>mark]:text-amber-900 [&>mark]:px-1 [&>mark]:rounded font-mono"
                    dangerouslySetInnerHTML={{ __html: hit.snippet }}
                  />
                ) : (
                  hit.first_user_prompt && (
                    <p className="text-[11px] text-slate-500 line-clamp-1 italic">
                      "{hit.first_user_prompt}"
                    </p>
                  )
                )}

                <div className="flex items-center gap-3 text-[10px] text-slate-400 font-mono">
                  <span>Project: {hit.project_name || 'Global'}</span>
                  <span>ID: {hit.conversation_id.slice(0, 8)}...</span>
                  {hit.source && <span>Modality: {hit.source.toUpperCase()}</span>}
                </div>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
