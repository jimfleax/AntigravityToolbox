import * as React from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Prism from 'prismjs';
import 'prismjs/components/prism-javascript.js';
import 'prismjs/components/prism-typescript.js';
import 'prismjs/components/prism-json.js';
import 'prismjs/components/prism-bash.js';
import 'prismjs/components/prism-markdown.js';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import {
  fetchConversation,
  fetchTree
} from '../api/conversations.js';
import {
  fetchTranscript,
  fetchArtifacts
} from '../api/transcript.js';
import {
  launchConversation,
  getExportUrl
} from '../api/operations.js';
import { formatDate, formatRelativeTime } from '../lib/formatters.js';

import { Card } from '../components/ui/card.jsx';
import { Button } from '../components/ui/button.jsx';
import { Badge } from '../components/ui/badge.jsx';
import { Skeleton } from '../components/ui/skeleton.jsx';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent
} from '../components/ui/accordion.jsx';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '../components/ui/dropdown-menu.jsx';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../components/ui/tabs.jsx';
import { useToast } from '../components/ui/toast.jsx';
import { DeleteModal } from '../components/modals/DeleteModal.jsx';
import { ArtifactPreviewModal } from '../components/modals/ArtifactPreviewModal.jsx';

import {
  ArrowLeft,
  Copy,
  Terminal,
  Play,
  Download,
  Trash2,
  Brain,
  Wrench,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  GitBranch,
  Layers,
  ArrowUp,
  ArrowDown,
  Sparkles,
  ExternalLink,
  FolderOpen
} from 'lucide-react';

// Custom Markdown Code Block with Prism Highlight & Copy
function CodeBlock({ inline, className, children, ...props }) {
  const match = /language-(\w+)/.exec(className || '');
  const lang = match ? match[1] : '';
  const codeString = String(children).replace(/\n$/, '');
  const [copied, setCopied] = React.useState(false);
  const codeRef = React.useRef(null);

  React.useEffect(() => {
    if (codeRef.current && lang && Prism.languages[lang]) {
      Prism.highlightElement(codeRef.current);
    }
  }, [codeString, lang]);

  if (inline) {
    return (
      <code className="bg-[#121317] border border-[#2e3343] px-1.5 py-0.5 rounded text-blue-300 font-mono text-xs" {...props}>
        {children}
      </code>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeString);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="relative my-3 rounded-lg border border-[#2e3343] bg-[#121317] overflow-hidden group">
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-[#16181e] border-b border-[#2e3343] text-xs font-mono text-slate-400">
        <span className="text-slate-400 font-semibold">{lang || 'text'}</span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors cursor-pointer text-[11px]"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy code'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs leading-relaxed font-mono">
        <code ref={codeRef} className={lang ? `language-${lang}` : ''}>
          {codeString}
        </code>
      </pre>
    </div>
  );
}

// Recursive Tree Node Renderer for Subagents
function TreeNode({ node, currentId }) {
  const isCurrent = node.conversation_id === currentId;
  return (
    <div className="space-y-1 pl-3 border-l border-[#2e3343]/80 my-1">
      <div className="flex items-center gap-2 py-1">
        <GitBranch className="h-3.5 w-3.5 text-purple-400 shrink-0" />
        {isCurrent ? (
          <span className="font-semibold text-xs text-blue-400 truncate">
            {node.title || node.conversation_id.slice(0, 8)} (Current)
          </span>
        ) : (
          <Link
            to={`/conversations/${node.conversation_id}`}
            className="text-xs text-slate-300 hover:text-blue-400 transition-colors truncate"
          >
            {node.title || node.conversation_id.slice(0, 8)}
          </Link>
        )}
      </div>

      {node.children && node.children.length > 0 && (
        <div className="space-y-1">
          {node.children.map((child) => (
            <TreeNode key={child.conversation_id} node={child} currentId={currentId} />
          ))}
        </div>
      )}
    </div>
  );
}

export function TranscriptPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [activeDrawerTab, setActiveDrawerTab] = React.useState('artifacts');
  const [selectedArtifact, setSelectedArtifact] = React.useState(null);
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [isLaunching, setIsLaunching] = React.useState(false);

  // 1. Fetch Conversation Details
  const { data: convData, isLoading: convLoading } = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => fetchConversation(id),
    enabled: Boolean(id)
  });

  // 2. Fetch Structured Transcript Turns
  const { data: transcriptData, isLoading: transcriptLoading } = useQuery({
    queryKey: ['transcript', id],
    queryFn: () => fetchTranscript(id),
    enabled: Boolean(id)
  });

  // 3. Fetch Artifacts
  const { data: artifactsData } = useQuery({
    queryKey: ['artifacts', id],
    queryFn: () => fetchArtifacts(id),
    enabled: Boolean(id)
  });

  // 4. Fetch Hierarchy Tree
  const { data: treeData } = useQuery({
    queryKey: ['tree', id],
    queryFn: () => fetchTree(id),
    enabled: Boolean(id)
  });

  const conversation = convData || {};
  const isLocked = Boolean(conversation.has_presence_lock || conversation.is_locked);
  const turns = transcriptData?.turns || [];
  const artifacts = artifactsData?.artifacts || [];

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(id);
      showSuccess('Copied to clipboard', `ID ${id.slice(0, 8)}... copied`);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCopyResume = async () => {
    const cmd = `agy --conversation ${id}`;
    try {
      await navigator.clipboard.writeText(cmd);
      showSuccess('Resume command copied', cmd);
    } catch (err) {
      console.error(err);
    }
  };

  const handleLaunch = async () => {
    setIsLaunching(true);
    try {
      const res = await launchConversation(id);
      showSuccess('Terminal launched', res.command || `Resumed ${id}`);
    } catch (err) {
      showError('Launch failed', err.message);
    } finally {
      setIsLaunching(false);
    }
  };

  const scrollToTurn = (turnId) => {
    const el = document.getElementById(turnId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const scrollToBottom = () => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });

  return (
    <div className="space-y-6 pb-24 relative">
      {/* Top Header Bar */}
      <div className="flex flex-col gap-4 border-b border-[#2e3343] pb-6">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/conversations')}
            className="text-xs text-slate-400 hover:text-white gap-1.5 h-8 pl-1 pr-3"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Conversations</span>
          </Button>

          {isLocked && (
            <Badge variant="success" className="gap-1.5 text-xs py-1 px-3">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span>Active Process</span>
            </Badge>
          )}
        </div>

        {convLoading ? (
          <Skeleton className="h-9 w-2/3" />
        ) : (
          <div className="space-y-2">
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-white">
              {conversation.title || 'Untitled conversation'}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              {conversation.project_name && (
                <span className="font-mono text-xs px-2.5 py-0.5 rounded bg-[#1a1c23] border border-[#2e3343] text-slate-200">
                  {conversation.project_name}
                </span>
              )}

              {conversation.source && (
                <Badge variant="secondary" className="uppercase text-[10px]">
                  {conversation.source}
                </Badge>
              )}

              <span className="font-mono text-slate-500 text-[11px] truncate max-w-sm">
                ID: {id}
              </span>

              {conversation.last_modified_time && (
                <span className="text-slate-500 text-[11px]">
                  • Last active {formatDate(conversation.last_modified_time)}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Action Toolbar */}
        <div className="flex items-center gap-2 flex-wrap pt-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopyId}
            className="h-8 px-2.5 text-xs text-slate-300 gap-1.5"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy ID</span>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopyResume}
            className="h-8 px-2.5 text-xs text-slate-300 gap-1.5"
          >
            <Terminal className="h-3.5 w-3.5 text-blue-400" />
            <span>Copy CLI Resume</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleLaunch}
            disabled={isLaunching}
            className="h-8 px-2.5 text-xs text-slate-300 gap-1.5 border-[#2e3343] hover:bg-[#222530]"
          >
            <Play className="h-3.5 w-3.5 text-emerald-400" />
            <span>Open in Terminal</span>
          </Button>

          {/* Export Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs text-slate-300 gap-1.5 border-[#2e3343]">
                <Download className="h-3.5 w-3.5 text-blue-400" />
                <span>Export</span>
                <ChevronDown className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem asChild>
                <a href={getExportUrl(id, 'markdown')} download className="w-full flex items-center gap-2">
                  <FileText className="h-4 w-4 text-blue-400" />
                  <span>Markdown (.md)</span>
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a href={getExportUrl(id, 'json')} download className="w-full flex items-center gap-2">
                  <span className="font-mono text-xs text-amber-400">{'{ }'}</span>
                  <span>JSON (.json)</span>
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Artifacts & Drawer Toggle */}
          <Button
            variant={drawerOpen ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setDrawerOpen((prev) => !prev);
              setActiveDrawerTab('artifacts');
            }}
            className="h-8 px-2.5 text-xs gap-1.5 border-[#2e3343]"
          >
            <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
            <span>Artifacts ({artifacts.length})</span>
          </Button>

          {/* Tree Toggle */}
          {treeData?.children?.length > 0 && (
            <Button
              variant={drawerOpen && activeDrawerTab === 'tree' ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                setDrawerOpen(true);
                setActiveDrawerTab('tree');
              }}
              className="h-8 px-2.5 text-xs gap-1.5 border-[#2e3343]"
            >
              <GitBranch className="h-3.5 w-3.5 text-purple-400" />
              <span>Subagents ({treeData.children.length})</span>
            </Button>
          )}

          <div className="flex-1" />

          {/* Delete Button */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDeleteTarget(conversation)}
            className="h-8 px-2.5 text-xs text-slate-500 hover:text-red-400 gap-1.5"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </Button>
        </div>
      </div>

      {/* Main Content Layout (Stream + Optional Right Drawer) */}
      <div className="flex gap-6 items-start">
        {/* Main Turn-by-Turn Stream */}
        <div className={`flex-1 min-w-0 space-y-6 ${drawerOpen ? 'lg:max-w-[calc(100%-360px)]' : 'w-full'}`}>
          {transcriptLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-36 w-full rounded-xl" />
              ))}
            </div>
          ) : turns.length === 0 ? (
            <Card className="p-12 text-center border-dashed border-[#2e3343] bg-transparent">
              <FileText className="h-10 w-10 text-slate-600 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-slate-300">No transcript turns available</h3>
              <p className="text-xs text-slate-500 mt-1">
                This session may still be initializing or has no recorded interaction steps.
              </p>
            </Card>
          ) : (
            turns.map((turn, index) => {
              const turnId = turn.id || `turn-${index}`;
              const isUser = turn.role === 'user';
              const isAssistant = turn.role === 'assistant';
              const cleanPrompt = turn.clean_prompt || turn.content;

              if (isUser) {
                return (
                  <div key={turnId} id={turnId} className="scroll-mt-24 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-blue-400">
                      <div className="h-6 w-6 rounded-full bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-xs">
                        U
                      </div>
                      <span>User Request</span>
                      <span className="text-slate-500 font-mono text-[11px] font-normal">
                        Turn #{index + 1} • {formatRelativeTime(turn.created_at || turn.timestamp)}
                      </span>
                    </div>

                    <div className="rounded-xl border border-blue-500/20 bg-blue-950/20 p-4 text-sm text-slate-100 whitespace-pre-wrap leading-relaxed">
                      {cleanPrompt}
                    </div>
                  </div>
                );
              }

              // Assistant Turn
              return (
                <div key={turnId} id={turnId} className="scroll-mt-24 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-purple-400">
                    <div className="h-6 w-6 rounded-full bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-xs">
                      A
                    </div>
                    <span>Assistant Response</span>
                    <span className="text-slate-500 font-mono text-[11px] font-normal">
                      Turn #{index + 1} • {formatRelativeTime(turn.created_at || turn.timestamp)}
                    </span>
                  </div>

                  {/* Thinking Process Accordion */}
                  {turn.thinking && turn.thinking.length > 0 && (
                    <Accordion type="single" collapsible className="rounded-lg border border-purple-500/20 bg-[#161722]/60 px-3">
                      <AccordionItem value="thinking" className="border-none">
                        <AccordionTrigger className="py-2.5 text-xs text-purple-300 hover:text-purple-200">
                          <div className="flex items-center gap-2">
                            <Brain className="h-4 w-4 text-purple-400 shrink-0 animate-pulse" />
                            <span>Thinking Process ({turn.thinking.length} thoughts)</span>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="pt-1 pb-3 text-xs text-slate-300 font-mono leading-relaxed bg-[#121317]/80 rounded p-3 border border-[#2e3343]">
                          <div className="space-y-2">
                            {turn.thinking.map((thought, idx) => (
                              <p key={idx} className="whitespace-pre-wrap">{thought}</p>
                            ))}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  )}

                  {/* Tool Call Execution Cards */}
                  {turn.tool_calls && turn.tool_calls.length > 0 && (
                    <div className="space-y-2">
                      {turn.tool_calls.map((tool, tIdx) => (
                        <div
                          key={tIdx}
                          className="rounded-lg border border-[#2e3343] bg-[#16181e] p-3 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Wrench className="h-3.5 w-3.5 text-amber-400" />
                              <span className="font-mono font-semibold text-amber-300">{tool.name}</span>
                            </div>
                            <span className="text-[10px] font-mono text-slate-500 uppercase">
                              Tool Execution
                            </span>
                          </div>

                          {tool.args && (
                            <div className="rounded bg-[#121317] p-2.5 border border-[#2e3343] font-mono text-[11px] text-slate-300 overflow-x-auto">
                              <pre>{typeof tool.args === 'string' ? tool.args : JSON.stringify(tool.args, null, 2)}</pre>
                            </div>
                          )}

                          {tool.output && (
                            <Accordion type="single" collapsible className="border-none">
                              <AccordionItem value="output" className="border-none">
                                <AccordionTrigger className="py-1 text-[11px] text-slate-400 hover:text-slate-200">
                                  <span>View Output</span>
                                </AccordionTrigger>
                                <AccordionContent className="pt-1 pb-2">
                                  <pre className="p-2.5 rounded bg-[#121317] border border-[#2e3343] font-mono text-[11px] text-slate-300 overflow-x-auto max-h-60 whitespace-pre-wrap">
                                    {typeof tool.output === 'string' ? tool.output : JSON.stringify(tool.output, null, 2)}
                                  </pre>
                                </AccordionContent>
                              </AccordionItem>
                            </Accordion>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Assistant Text Response */}
                  {turn.content && (
                    <div className="rounded-xl border border-[#2e3343] bg-[#1a1c23] p-5 text-sm text-slate-200 leading-relaxed prose prose-invert prose-sm max-w-none">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          code: CodeBlock
                        }}
                      >
                        {turn.content}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Right-Side Drawer (Artifacts & Subagent Tree) */}
        {drawerOpen && (
          <aside className="w-80 shrink-0 sticky top-24 rounded-xl border border-[#2e3343] bg-[#16181e] p-4 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#2e3343]">
              <h3 className="font-semibold text-xs text-white uppercase tracking-wider">
                Inspector Drawer
              </h3>
              <button
                onClick={() => setDrawerOpen(false)}
                className="text-xs text-slate-500 hover:text-white"
              >
                Close ✕
              </button>
            </div>

            <Tabs value={activeDrawerTab} onValueChange={setActiveDrawerTab}>
              <TabsList className="w-full grid grid-cols-2">
                <TabsTrigger value="artifacts">Artifacts ({artifacts.length})</TabsTrigger>
                <TabsTrigger value="tree">Subagents</TabsTrigger>
              </TabsList>

              {/* Artifacts Tab */}
              <TabsContent value="artifacts" className="space-y-2 mt-3 max-h-[60vh] overflow-y-auto">
                {artifacts.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">
                    No artifacts found for this session
                  </p>
                ) : (
                  artifacts.map((art, idx) => (
                    <button
                      key={idx}
                      onClick={() => setSelectedArtifact(art)}
                      className="w-full text-left p-2.5 rounded-lg border border-[#2e3343] bg-[#1a1c23] hover:bg-[#222530] transition-colors flex items-center justify-between group"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <FileText className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                          <span className="font-medium text-xs text-white truncate group-hover:text-blue-300">
                            {art.name}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono block mt-0.5 truncate">
                          {art.category || 'file'} • {art.size ? `${art.size}B` : 'saved'}
                        </span>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </button>
                  ))
                )}
              </TabsContent>

              {/* Subagents Tree Tab */}
              <TabsContent value="tree" className="space-y-2 mt-3 max-h-[60vh] overflow-y-auto">
                {treeData ? (
                  <div className="p-2">
                    <TreeNode node={treeData} currentId={id} />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 text-center py-8">
                    No subagent hierarchy available
                  </p>
                )}
              </TabsContent>
            </Tabs>
          </aside>
        )}
      </div>

      {/* Floating Turn Navigator */}
      <div className="fixed bottom-6 right-6 z-40 flex items-center gap-2 bg-[#16181e]/95 backdrop-blur-md border border-[#2e3343] p-1.5 rounded-xl shadow-2xl">
        {turns.length > 0 && (
          <select
            onChange={(e) => scrollToTurn(e.target.value)}
            className="h-8 rounded-lg border border-[#2e3343] bg-[#121317] px-2.5 text-xs text-slate-200 focus:outline-none"
            defaultValue=""
          >
            <option value="" disabled>Jump to turn...</option>
            {turns.map((t, i) => (
              <option key={t.id || i} value={t.id || `turn-${i}`}>
                Turn #{i + 1} ({t.role})
              </option>
            ))}
          </select>
        )}

        <Button
          variant="outline"
          size="icon"
          onClick={scrollToTop}
          title="Scroll to Top"
          className="h-8 w-8 text-slate-300 hover:text-white"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </Button>

        <Button
          variant="outline"
          size="icon"
          onClick={scrollToBottom}
          title="Scroll to Bottom"
          className="h-8 w-8 text-slate-300 hover:text-white"
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Artifact Preview Modal */}
      <ArtifactPreviewModal
        isOpen={Boolean(selectedArtifact)}
        onClose={() => setSelectedArtifact(null)}
        artifact={selectedArtifact}
      />

      {/* Delete Confirmation Modal */}
      <DeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        conversation={deleteTarget}
        onSuccess={() => {
          setDeleteTarget(null);
          navigate('/conversations');
        }}
      />
    </div>
  );
}
