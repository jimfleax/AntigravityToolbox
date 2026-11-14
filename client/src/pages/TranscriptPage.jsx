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
import { formatDate } from '../lib/formatters.js';

import { Card } from '../components/ui/card.jsx';
import { Button } from '../components/ui/button.jsx';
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
      <code className="bg-[#f1f3f4] border border-[#dadce0] px-1.5 py-0.5 rounded text-[#1a73e8] font-mono text-xs" {...props}>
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
    <div className="relative my-3 rounded-lg border border-[#dadce0] bg-[#f8f9fa] overflow-hidden group shadow-xs">
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-[#f1f3f4] border-b border-[#dadce0] text-xs font-mono text-slate-700 font-semibold">
        <span>{lang || 'text'}</span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer text-[11px] font-medium"
        >
          {copied ? <Check className="h-3 w-3 text-[#137333]" /> : <Copy className="h-3 w-3" />}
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
    <div className="space-y-1 pl-3 border-l border-[#dadce0] my-1">
      <div className="flex items-center gap-2 py-1">
        <GitBranch className="h-3.5 w-3.5 text-purple-600 shrink-0" />
        {isCurrent ? (
          <span className="font-semibold text-xs text-[#1a73e8] truncate">
            {node.title || node.conversation_id.slice(0, 8)} (Current)
          </span>
        ) : (
          <Link
            to={`/conversations/${node.conversation_id}`}
            className="text-xs text-slate-700 hover:text-[#1a73e8] transition-colors truncate"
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

  const [activeArtifact, setActiveArtifact] = React.useState(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(true);

  // Fetch conversation meta
  const { data: convData, isLoading: convLoading } = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => fetchConversation(id),
    refetchInterval: 5000
  });

  // Fetch full transcript
  const { data: transcriptData, isLoading: transcriptLoading } = useQuery({
    queryKey: ['transcript', id],
    queryFn: () => fetchTranscript(id, { format: 'condensed', limit: 100 }),
    refetchInterval: 5000
  });

  // Fetch subagent tree
  const { data: treeData } = useQuery({
    queryKey: ['tree', id],
    queryFn: () => fetchTree(id)
  });

  // Fetch artifacts
  const { data: artifactsData } = useQuery({
    queryKey: ['artifacts', id],
    queryFn: () => fetchArtifacts(id)
  });

  const conversation = convData?.conversation || {};
  const isLocked = Boolean(conversation?.has_presence_lock || conversation?.is_locked);
  const turns = transcriptData?.turns || [];
  const artifacts = artifactsData?.all || [];
  const tree = treeData?.tree || null;

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(id);
      showSuccess('Copied to clipboard', `ID: ${id}`);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCopyResume = async () => {
    const cmd = conversation.resume_command || `agy --conversation ${id}`;
    try {
      await navigator.clipboard.writeText(cmd);
      showSuccess('Resume command copied', cmd);
    } catch (err) {
      console.error(err);
    }
  };

  const handleLaunch = async () => {
    try {
      const res = await launchConversation(id);
      if (res.success) {
        showSuccess('Launched in terminal', res.command || `agy --conversation ${id}`);
      }
    } catch (err) {
      showError('Launch failed', err.message);
    }
  };

  const scrollToTurn = (turnNum) => {
    const el = document.getElementById(`turn-${turnNum}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToBottom = () => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  };

  if (convLoading && !convData) {
    return (
      <div className="space-y-6 pb-12">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      {/* Top Header / Action Bar */}
      <div className="rounded-xl border border-[#dadce0] bg-white p-5 shadow-sm space-y-4">
        {/* Navigation row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/conversations')}
            className="text-xs text-slate-600 hover:text-slate-900 gap-1.5 self-start h-8 px-2.5"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Conversations</span>
          </Button>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Presence lock indicator */}
            {isLocked && (
              <span className="flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full bg-[#e6f4ea] text-[#137333] border border-[#ceead6]">
                <span className="h-2 w-2 rounded-full bg-[#34a853] animate-ping"></span>
                <span>Active Presence</span>
              </span>
            )}

            {/* Project Pill */}
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[#f1f3f4] text-slate-700 border border-[#dadce0]">
              {conversation.project_name || 'Global Workspace'}
            </span>

            {/* Turns Pill */}
            <span className="text-xs font-mono font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
              {turns.length} {turns.length === 1 ? 'Turn' : 'Turns'}
            </span>
          </div>
        </div>

        {/* Title & Metadata */}
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-snug">
            {conversation.title || 'Untitled Conversation'}
          </h1>
          <div className="flex items-center gap-4 text-xs text-slate-600 font-mono font-medium mt-1.5 flex-wrap">
            <span>UUID: {id}</span>
            {conversation.last_modified_time && (
              <span>Last Active: {formatDate(conversation.last_modified_time)}</span>
            )}
            {conversation.workspace_path && (
              <span className="truncate max-w-xs" title={conversation.workspace_path}>
                Workspace: {conversation.workspace_path}
              </span>
            )}
          </div>
        </div>

        {/* Action Buttons Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#dadce0]">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Copy ID */}
            <Button variant="outline" size="sm" onClick={handleCopyId} className="h-8 text-xs gap-1.5 font-medium">
              <Copy className="h-3.5 w-3.5 text-slate-600" />
              <span>Copy ID</span>
            </Button>

            {/* Copy CLI Resume */}
            <Button variant="outline" size="sm" onClick={handleCopyResume} className="h-8 text-xs gap-1.5">
              <Terminal className="h-3.5 w-3.5 text-[#1a73e8]" />
              <span>Copy CLI Resume</span>
            </Button>

            {/* Launch CLI Terminal */}
            <Button variant="outline" size="sm" onClick={handleLaunch} className="h-8 text-xs gap-1.5">
              <Play className="h-3.5 w-3.5 text-[#137333]" />
              <span>Resume in Terminal</span>
            </Button>

            {/* Export Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                  <Download className="h-3.5 w-3.5 text-purple-600" />
                  <span>Export</span>
                  <ChevronDown className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem asChild>
                  <a href={getExportUrl(id, 'markdown')} download className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-blue-600" />
                    <span>Download Markdown (.md)</span>
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={getExportUrl(id, 'json')} download className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-emerald-600" />
                    <span>Download JSON (.json)</span>
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="flex items-center gap-2">
            {/* Toggle Right Inspector Drawer */}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="h-8 text-xs gap-1.5"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>{drawerOpen ? 'Hide Drawer' : 'Show Drawer'}</span>
            </Button>

            {/* Delete Session */}
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setDeleteOpen(true)}
              className="h-8 text-xs gap-1.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Main Grid: Turn Stream + Right Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Turn-by-Turn Stream */}
        <div className={drawerOpen ? 'lg:col-span-8 space-y-6' : 'lg:col-span-12 space-y-6'}>
          {transcriptLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <Card key={i} className="p-5 space-y-3 bg-white border border-[#dadce0]">
                  <Skeleton className="h-6 w-1/4" />
                  <Skeleton className="h-16 w-full" />
                </Card>
              ))}
            </div>
          ) : turns.length === 0 ? (
            <Card className="p-12 text-center bg-white border border-[#dadce0]">
              <Sparkles className="h-10 w-10 text-slate-400 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-slate-800">No Turns Recorded</h3>
              <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
                This conversation log appears empty or has not flushed steps to transcript.jsonl yet.
              </p>
            </Card>
          ) : (
            turns.map((turn, tIdx) => {
              const turnNum = turn.turn_number || tIdx + 1;
              const hasThinking = Boolean(turn.model_thinking);
              const toolCalls = turn.tool_calls || [];
              const assistantResponse = turn.assistant_response || '';

              return (
                <div
                  key={turnNum}
                  id={`turn-${turnNum}`}
                  className="rounded-xl border border-[#dadce0] bg-white shadow-sm overflow-hidden transition-all scroll-mt-20"
                >
                  {/* Turn Header */}
                  <div className="flex items-center justify-between px-5 py-2.5 bg-[#f8f9fa] border-b border-[#dadce0] text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-800">
                        Turn #{turnNum}
                      </span>
                      {turn.timestamp && (
                        <span className="text-slate-500 font-mono text-[11px] font-medium">
                          • {formatDate(turn.timestamp)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[11px] text-slate-600 font-medium">
                      {toolCalls.length > 0 && (
                        <span className="text-blue-600 font-medium">
                          {toolCalls.length} {toolCalls.length === 1 ? 'tool call' : 'tool calls'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-5 space-y-4">
                    {/* User Prompt Box */}
                    {turn.user_request && (
                      <div className="rounded-lg border border-[#d2e3fc] bg-[#f0f4f9] p-4 text-sm text-slate-900 leading-relaxed shadow-xs">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#1a73e8] uppercase tracking-wider mb-1.5">
                          <span className="h-2 w-2 rounded-full bg-[#1a73e8]"></span>
                          <span>User Request</span>
                        </div>
                        <div className="whitespace-pre-wrap font-sans">{turn.user_request}</div>
                      </div>
                    )}

                    {/* Collapsible Model Thinking Process (Accordion) */}
                    {hasThinking && (
                      <Accordion type="single" collapsible className="w-full">
                        <AccordionItem value="thinking" className="border border-[#fde68a] rounded-lg bg-[#fffbeb] px-4 overflow-hidden">
                          <AccordionTrigger className="py-2.5 text-xs text-[#b45309] hover:text-[#92400e] font-medium">
                            <div className="flex items-center gap-2">
                              <Brain className="h-4 w-4 text-[#d97706] animate-pulse" />
                              <span>Internal Reasoning & Chain of Thought</span>
                            </div>
                          </AccordionTrigger>
                          <AccordionContent className="pt-1 pb-3 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap font-mono bg-white p-3 rounded-md border border-[#fef3c7] max-h-96 overflow-y-auto">
                            {turn.model_thinking}
                          </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    )}

                    {/* Tool Calls Execution Cards */}
                    {toolCalls.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                          <Wrench className="h-3.5 w-3.5 text-blue-600" />
                          <span>Tool Executions ({toolCalls.length})</span>
                        </div>

                        <div className="space-y-2">
                          {toolCalls.map((tc, tcIdx) => (
                            <div
                              key={tcIdx}
                              className="rounded-lg border border-[#dadce0] bg-[#f8f9fa] p-3 text-xs font-mono shadow-xs"
                            >
                              <div className="flex items-center justify-between font-semibold text-slate-800 mb-1.5">
                                <span className="text-[#1a73e8] flex items-center gap-1.5">
                                  <Wrench className="h-3.5 w-3.5 text-[#1a73e8] shrink-0" />
                                  <span>{tc.tool_name || 'unknown_tool'}</span>
                                </span>
                                <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                                  {tc.status || 'executed'}
                                </span>
                              </div>

                              {tc.arguments && (
                                <div className="mt-1">
                                  <span className="text-[10px] text-slate-600 uppercase font-semibold font-sans">Input Arguments:</span>
                                  <pre className="mt-0.5 p-2 rounded bg-white border border-[#dadce0] text-[11px] overflow-x-auto text-slate-700">
                                    {typeof tc.arguments === 'string'
                                      ? tc.arguments
                                      : JSON.stringify(tc.arguments, null, 2)}
                                  </pre>
                                </div>
                              )}

                              {tc.output && (
                                <div className="mt-2">
                                  <span className="text-[10px] text-slate-600 uppercase font-semibold font-sans">Output Result:</span>
                                  <pre className="mt-0.5 p-2 rounded bg-white border border-[#dadce0] text-[11px] overflow-x-auto text-slate-700 max-h-48">
                                    {typeof tc.output === 'string'
                                      ? tc.output
                                      : JSON.stringify(tc.output, null, 2)}
                                  </pre>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Assistant Markdown Response */}
                    {assistantResponse && (
                      <div className="pt-2 text-sm leading-relaxed text-slate-800 space-y-3 prose max-w-none">
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-1">
                          <span className="h-2 w-2 rounded-full bg-[#34a853]"></span>
                          <span>Assistant Response</span>
                        </div>
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            code: CodeBlock,
                            p: ({ children }) => <p className="mb-2 leading-relaxed text-slate-800">{children}</p>,
                            h1: ({ children }) => <h1 className="text-lg font-bold text-slate-900 mt-4 mb-2">{children}</h1>,
                            h2: ({ children }) => <h2 className="text-base font-bold text-slate-900 mt-3 mb-1.5">{children}</h2>,
                            h3: ({ children }) => <h3 className="text-sm font-semibold text-slate-900 mt-2 mb-1">{children}</h3>,
                            ul: ({ children }) => <ul className="list-disc pl-5 my-2 space-y-1">{children}</ul>,
                            ol: ({ children }) => <ol className="list-decimal pl-5 my-2 space-y-1">{children}</ol>,
                            blockquote: ({ children }) => (
                              <blockquote className="border-l-4 border-[#1a73e8] pl-3 italic text-slate-700 my-2">
                                {children}
                              </blockquote>
                            )
                          }}
                        >
                          {assistantResponse}
                        </ReactMarkdown>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Drawer: Artifacts & Subagent Tree */}
        {drawerOpen && (
          <div className="lg:col-span-4 sticky top-20 space-y-4">
            <Card className="p-4 bg-white border border-[#dadce0] shadow-sm">
              <Tabs defaultValue="artifacts" className="w-full">
                <TabsList className="w-full grid grid-cols-2">
                  <TabsTrigger value="artifacts" className="text-xs gap-1.5 font-medium">
                    <FileText className="h-3.5 w-3.5" />
                    <span>Artifacts ({artifacts.length})</span>
                  </TabsTrigger>
                  <TabsTrigger value="subagents" className="text-xs gap-1.5 font-medium">
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>Subagent Tree</span>
                  </TabsTrigger>
                </TabsList>

                {/* Artifacts Tab Content */}
                <TabsContent value="artifacts" className="mt-3 space-y-2">
                  {artifacts.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-600 font-medium">
                      No artifacts or plans generated in brain directory.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-[70vh] overflow-y-auto pr-1">
                      {artifacts.map((art, idx) => (
                        <div
                          key={idx}
                          onClick={() => setActiveArtifact(art)}
                          className="flex items-center justify-between p-2.5 rounded-lg border border-[#dadce0] bg-[#f8f9fa] hover:bg-[#f1f3f4] hover:border-slate-300 transition-all cursor-pointer text-xs group"
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <p className="font-semibold text-slate-800 group-hover:text-[#1a73e8] transition-colors truncate">
                              {art.name}
                            </p>
                            <span className="text-[10px] text-slate-500 font-mono font-medium">
                              {art.category || 'file'} • {art.size ? `${Math.round(art.size / 1024)} KB` : 'file'}
                            </span>
                          </div>
                          <ExternalLink className="h-3.5 w-3.5 text-slate-500 group-hover:text-slate-900 shrink-0" />
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>

                {/* Subagents Tree Tab Content */}
                <TabsContent value="subagents" className="mt-3">
                  {!tree ? (
                    <div className="p-6 text-center text-xs text-slate-600 font-medium">
                      No parent-child subagent delegations recorded.
                    </div>
                  ) : (
                    <div className="p-2 rounded-lg border border-[#dadce0] bg-[#f8f9fa] max-h-[70vh] overflow-y-auto">
                      <TreeNode node={tree} currentId={id} />
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </Card>
          </div>
        )}
      </div>

      {/* Floating Quick Navigation (Top, Bottom, Jump to Turn) */}
      <div className="fixed bottom-6 right-6 z-40 flex items-center gap-2 bg-white/95 backdrop-blur-md p-1.5 rounded-full border border-[#dadce0] shadow-xl">
        {turns.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 px-3 rounded-full text-xs font-mono gap-1 text-slate-700 hover:text-slate-900 font-medium">
                <span>Jump</span>
                <ChevronUp className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-60 overflow-y-auto">
              {turns.map((_, i) => (
                <DropdownMenuItem key={i + 1} onClick={() => scrollToTurn(i + 1)}>
                  Turn #{i + 1}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <Button
          variant="ghost"
          size="icon"
          onClick={scrollToTop}
          title="Scroll to Top"
          className="h-8 w-8 rounded-full text-slate-600 hover:text-slate-900"
        >
          <ArrowUp className="h-4 w-4" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={scrollToBottom}
          title="Scroll to Bottom"
          className="h-8 w-8 rounded-full text-slate-600 hover:text-slate-900"
        >
          <ArrowDown className="h-4 w-4" />
        </Button>
      </div>

      {/* Artifact Preview Modal */}
      <ArtifactPreviewModal
        isOpen={Boolean(activeArtifact)}
        onClose={() => setActiveArtifact(null)}
        artifact={activeArtifact}
      />

      {/* Delete Confirmation Modal */}
      <DeleteModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        conversation={conversation}
        onSuccess={() => {
          navigate('/conversations');
        }}
      />
    </div>
  );
}
