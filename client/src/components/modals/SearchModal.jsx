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
      <DialogContent className="max-w-2xl p-0 overflow-hidden bg-[#16181e] border-[#2e3343]">
        <div className="flex items-center border-b border-[#2e3343] px-4 py-3 gap-3">
          <Search className="h-5 w-5 text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder="Search all conversations, turns, and code (FTS5)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
            autoFocus
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-blue-400 shrink-0" />}
          <kbd className="hidden sm:inline-flex h-5 items-center gap-1 rounded border border-[#2e3343] bg-[#1a1c23] px-1.5 font-mono text-[10px] font-medium text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {!query.trim() && (
            <div className="py-12 text-center text-xs text-slate-500 space-y-2">
              <p>Type to search full-text conversation chunks & prompts</p>
              <p className="font-mono text-[11px] text-slate-600">Prefix indexing enabled (e.g. &apos;auth&apos;, &apos;deploy&apos;, &apos;test&apos;)</p>
            </div>
          )}

          {query.trim() && !loading && results.length === 0 && searched && (
            <div className="py-12 text-center text-xs text-slate-500">
              No conversations found matching &quot;{query}&quot;
            </div>
          )}

          {results.length > 0 && (
            <div className="space-y-1">
              {results.map((item) => (
                <button
                  key={item.conversation_id}
                  onClick={() => handleSelect(item.conversation_id)}
                  className="w-full text-left p-3 rounded-lg hover:bg-[#222530] transition-colors border border-transparent hover:border-[#2e3343] flex items-start gap-3 group"
                >
                  <div className="p-2 rounded-md bg-[#1a1c23] border border-[#2e3343] text-blue-400 group-hover:text-blue-300 shrink-0 mt-0.5">
                    {item.source === 'cli' ? <Terminal className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm text-white truncate group-hover:text-blue-300">
                        {item.title || 'Untitled conversation'}
                      </span>
                      <span className="text-[11px] text-slate-500 whitespace-nowrap">
                        {formatRelativeTime(item.last_modified_time)}
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                      {item.snippet ? (
                        <span dangerouslySetInnerHTML={{ __html: item.snippet }} />
                      ) : (
                        item.preview || 'No preview available'
                      )}
                    </p>

                    <div className="flex items-center gap-2 mt-2">
                      {item.project_name && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1a1c23] border border-[#2e3343] text-slate-300">
                          {item.project_name}
                        </span>
                      )}
                      <span className="text-[10px] text-slate-500 font-mono">
                        {item.step_count || 0} turns
                      </span>
                    </div>
                  </div>

                  <ArrowRight className="h-4 w-4 text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-2 self-center" />
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
