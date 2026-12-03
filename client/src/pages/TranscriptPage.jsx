import * as React from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { fetchConversation, fetchTree } from "../api/conversations.js";
import { fetchTranscript, fetchArtifacts } from "../api/transcript.js";
import { launchConversation, getExportUrl } from "../api/operations.js";
import { getArtifactRawUrl } from "../api/artifacts.js";
import { formatDate } from "../lib/formatters.js";
import { cn } from "../lib/utils.js";
import { groupTurnsIntoExchanges } from "../utils/transcriptGrouping.js";

import { Card } from "../components/ui/card.jsx";
import { Button } from "../components/ui/button.jsx";
import { Skeleton } from "../components/ui/skeleton.jsx";
import {
  TranscriptHeaderSkeleton,
  TranscriptExchangesSkeleton,
} from "../components/common/Skeletons.jsx";
import { PageLayout } from "../components/layout/PageLayout.jsx";
import { useMainScrollRef } from "../components/layout/AppLayout.jsx";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "../components/ui/accordion.jsx";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "../components/ui/dropdown-menu.jsx";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "../components/ui/tabs.jsx";
import { useToast } from "../components/ui/toast.jsx";
import { useContextMenu } from "../components/ui/context-menu.jsx";
import { useSettings } from "../hooks/useSettings.js";
import { useVirtualizer } from "@tanstack/react-virtual";
import { DeleteModal } from "../components/modals/DeleteModal.jsx";
import { ArtifactPreviewModal } from "../components/modals/ArtifactPreviewModal.jsx";
import { ExchangeCard } from "../components/transcript/ExchangeCard.jsx";
import { MarkdownCodeBlock } from "../components/ui/ModernCodeBlock.jsx";
import { InfiniteScrollSentinel } from "../components/common/InfiniteScrollSentinel.jsx";

import {
  ArrowLeft,
  Copy,
  Terminal,
  Play,
  Download,
  Trash2,
  Brain,
  Wrench,
  ChevronDown,
  ChevronUp,
  FileText,
  GitBranch,
  Layers,
  ArrowUp,
  ArrowDown,
  MessageSquareDashed,
  ExternalLink,
  FolderOpen,
  FolderGit2,
  Info,
  MessageSquare,
  Search,
  X,
  CloudUpload,
  Eye,
  Hash,
  Code2,
} from "lucide-react";

const TRANSCRIPT_BATCH_SIZE = 50;

const STATUS_LABELS = {
  CASCADE_RUN_STATUS_DONE: "Completed",
  CASCADE_RUN_STATUS_COMPLETED: "Completed",
  CASCADE_RUN_STATUS_IDLE: "Idle",
  CASCADE_RUN_STATUS_CANCELLED: "Cancelled",
  CASCADE_RUN_STATUS_CANCELED: "Cancelled",
  CASCADE_RUN_STATUS_FAILED: "Failed",
  CASCADE_RUN_STATUS_ERROR: "Error",
  CASCADE_RUN_STATUS_WAITING_FOR_USER: "Waiting for User",
};

function formatStatusLabel(rawStatus) {
  if (!rawStatus) return "";
  if (Object.hasOwn(STATUS_LABELS, rawStatus)) {
    return STATUS_LABELS[rawStatus];
  }
  return rawStatus
    .replace(/^CASCADE_RUN_STATUS_/, "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const RAW_MARKDOWN_COMPONENTS = {
  pre: ({ children }) => <>{children}</>,
  code: MarkdownCodeBlock,
  p: ({ children }) => (
    <p className="mb-2 leading-relaxed text-text-main">{children}</p>
  ),
  h1: ({ children }) => (
    <h1 className="text-lg font-bold text-text-main mt-4 mb-2">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-base font-bold text-text-main mt-3 mb-1.5">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-sm font-semibold text-text-main mt-2 mb-1">
      {children}
    </h3>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-5 my-2 space-y-1">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-5 my-2 space-y-1">{children}</ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-accent-blue pl-3 italic text-text-muted my-2">
      {children}
    </blockquote>
  ),
};

// Recursive Tree Node Renderer for Subagents
const TreeNode = React.memo(function TreeNode({ node, currentId }) {
  const navigate = useNavigate();
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const isCurrent = node.conversation_id === currentId;

  const handleContextMenu = (e) => {
    openContextMenu(
      e,
      [
        !isCurrent && {
          id: `tree-open-${node.conversation_id}`,
          label: "Open Subagent Transcript",
          icon: ExternalLink,
          variant: "accent",
          onSelect: () => navigate(`/conversations/${node.conversation_id}`),
        },
        {
          id: `tree-copy-${node.conversation_id}`,
          label: "Copy Conversation ID",
          icon: Copy,
          onSelect: async () => {
            try {
              await navigator.clipboard?.writeText?.(node.conversation_id);
              showSuccess("Copied", node.conversation_id);
            } catch {
              // Ignore clipboard errors
            }
          },
        },
      ],
      { label: "Subagent node menu" },
    );
  };

  return (
    <div className="space-y-1 pl-3 border-l border-border-subtle my-1">
      <div
        onContextMenu={handleContextMenu}
        className="flex items-center gap-2 py-1 rounded px-1 hover:bg-surface-hover/50"
      >
        <GitBranch className="h-3.5 w-3.5 text-accent-purple shrink-0" />
        {isCurrent ? (
          <span className="font-semibold text-xs text-accent-blue truncate">
            {node.title || node.conversation_id.slice(0, 8)} (Current)
          </span>
        ) : (
          <Link
            to={`/conversations/${node.conversation_id}`}
            className="text-xs text-text-muted hover:text-accent-blue transition-colors truncate"
          >
            {node.title || node.conversation_id.slice(0, 8)}
          </Link>
        )}
      </div>

      {node.children && node.children.length > 0 && (
        <div className="space-y-1">
          {node.children.map((child) => (
            <TreeNode
              key={child.conversation_id}
              node={child}
              currentId={currentId}
            />
          ))}
        </div>
      )}
    </div>
  );
});

const RawTurnCard = React.memo(function RawTurnCard({ turn, index }) {
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const turnNum =
    turn.turn_number ??
    (turn.step_index !== undefined ? turn.step_index + 1 : index + 1);
  const isUser = turn.role === "user";
  const isAssistant = turn.role === "assistant";
  const isSystem = turn.role === "system";

  const userPrompt =
    turn.user_request || turn.clean_prompt || (isUser ? turn.content : "");

  const thinkingRaw = turn.thinking ?? turn.model_thinking ?? null;
  const thinkingText = Array.isArray(thinkingRaw)
    ? thinkingRaw.filter(Boolean).join("\n\n").trim()
    : String(thinkingRaw || "").trim();
  const hasThinking = Boolean(thinkingText);

  const rawToolCalls = turn.tool_calls || [];
  const toolCalls = React.useMemo(
    () =>
      rawToolCalls.map((tc, tcIdx) => ({
        id: tc.id || `tc-${tcIdx}`,
        tool_name: tc.name || tc.tool_name || "Tool",
        arguments: tc.args ?? tc.arguments ?? null,
        output: tc.output ?? null,
        status: tc.status || "executed",
      })),
    [rawToolCalls],
  );

  const assistantResponse =
    (isAssistant ? turn.content : "") ||
    turn.assistant_response ||
    (!isUser && !isSystem ? turn.content : "");

  const copyTurnText = async (text, label) => {
    try {
      await navigator.clipboard?.writeText?.(text);
      showSuccess("Copied to clipboard", label);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleTurnContextMenu = (e) => {
    const anchor = `#turn-${turnNum}`;
    openContextMenu(
      e,
      [
        userPrompt && {
          id: `turn-copy-prompt-${turnNum}`,
          label: "Copy User Prompt",
          icon: Copy,
          onSelect: () => copyTurnText(userPrompt, "User prompt copied"),
        },
        assistantResponse && {
          id: `turn-copy-resp-${turnNum}`,
          label: "Copy Assistant Response",
          icon: Copy,
          onSelect: () =>
            copyTurnText(assistantResponse, "Assistant response copied"),
        },
        {
          id: `turn-copy-json-${turnNum}`,
          label: "Copy Raw Turn JSON",
          icon: Code2,
          variant: "accent",
          onSelect: () =>
            copyTurnText(
              JSON.stringify(turn, null, 2),
              `Turn #${turnNum} JSON copied`,
            ),
        },
        {
          id: `turn-copy-anchor-${turnNum}`,
          label: `Copy Anchor (${anchor})`,
          icon: Hash,
          onSelect: () => copyTurnText(anchor, `Anchor ${anchor} copied`),
        },
      ],
      { label: `Turn #${turnNum} menu` },
    );
  };

  return (
    <div
      id={`turn-${turnNum}`}
      onContextMenu={handleTurnContextMenu}
      className={cn(
        "rounded-xl border bg-card shadow-sm overflow-hidden transition-all scroll-mt-4",
        isUser
          ? "border-accent-blue-border/85"
          : isAssistant
            ? "border-presence-active-border/85"
            : "border-accent-purple-border/85",
      )}
    >
      {/* Turn Header */}
      <div
        className={cn(
          "flex items-center justify-between px-5 py-2.5 border-b text-xs",
          isUser
            ? "bg-accent-blue-surface/45 border-accent-blue-border/70"
            : isAssistant
              ? "bg-presence-active-surface/45 border-presence-active-border/70"
              : "bg-accent-purple-surface/45 border-accent-purple-border/70",
        )}
      >
        <div className="flex items-center gap-2">
          <span className="font-mono font-bold text-text-main">
            Turn #{turnNum}
          </span>
          {isUser && (
            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono bg-accent-blue-surface text-accent-blue border border-accent-blue-border">
              User
            </span>
          )}
          {isAssistant && (
            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono bg-presence-active-surface text-presence-active border border-presence-active-border">
              Assistant
            </span>
          )}
          {isSystem && (
            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono bg-accent-purple-surface text-accent-purple border border-accent-purple-border">
              System
            </span>
          )}
          {turn.timestamp && (
            <span className="text-text-muted font-mono text-[11px] font-medium">
              • {formatDate(turn.timestamp)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] text-text-muted font-medium">
          {toolCalls.length > 0 && (
            <span className="text-accent-blue font-medium">
              {toolCalls.length}{" "}
              {toolCalls.length === 1 ? "tool call" : "tool calls"}
            </span>
          )}
          {turn.tokens && (turn.tokens.input > 0 || turn.tokens.output > 0) && (
            <span className="text-text-muted hidden sm:inline">
              in: {turn.tokens.input.toLocaleString()} • out:{" "}
              {turn.tokens.output.toLocaleString()}
            </span>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4 select-text">
        {/* User Prompt Box */}
        {userPrompt && (
          <div className="rounded-lg border border-accent-blue-border bg-accent-blue-surface p-4 text-sm text-text-main leading-relaxed shadow-xs">
            <div className="flex items-center gap-2 text-xs font-semibold text-accent-blue uppercase tracking-wider mb-1.5">
              <span className="h-2 w-2 rounded-full bg-accent-blue"></span>
              <span>User Request</span>
            </div>
            <div className="whitespace-pre-wrap font-sans">{userPrompt}</div>
          </div>
        )}

        {/* Collapsible Model Thinking Process (Accordion) */}
        {hasThinking && (
          <Accordion type="single" collapsible className="w-full">
            <AccordionItem
              value="thinking"
              className="border border-presence-warning-border rounded-lg bg-presence-warning-surface px-4 overflow-hidden"
            >
              <AccordionTrigger className="py-2.5 text-xs text-presence-warning hover:text-presence-warning/80 font-medium">
                <div className="flex items-center gap-2">
                  <Brain className="h-4 w-4 text-presence-warning" />
                  <span>Internal Reasoning & Chain of Thought</span>
                </div>
              </AccordionTrigger>
              <AccordionContent className="pt-1 pb-3 text-xs leading-relaxed text-text-main whitespace-pre-wrap font-mono bg-card p-3 rounded-md border border-presence-warning-border max-h-96 overflow-y-auto">
                {thinkingText}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        )}

        {/* Tool Calls Execution Cards */}
        {toolCalls.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-muted uppercase tracking-wider">
              <Wrench className="h-3.5 w-3.5 text-accent-blue" />
              <span>Tool Executions ({toolCalls.length})</span>
            </div>

            <div className="space-y-2">
              {toolCalls.map((tc, tcIdx) => (
                <div
                  key={tc.id || tcIdx}
                  className="rounded-lg border border-accent-blue-border/80 bg-accent-blue-surface/25 p-3 text-xs font-mono shadow-xs"
                >
                  <div className="flex items-center justify-between font-semibold text-text-main mb-1.5">
                    <span className="text-accent-blue flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-accent-blue shrink-0" />
                      <span>{tc.tool_name}</span>
                    </span>
                    <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-presence-active-surface text-presence-active border border-presence-active-border">
                      {tc.status || "executed"}
                    </span>
                  </div>

                  {tc.arguments !== null && tc.arguments !== undefined && (
                    <div className="mt-1">
                      <span className="text-[10px] text-accent-blue uppercase font-semibold font-sans">
                        Input Arguments:
                      </span>
                      <pre className="mt-0.5 p-2 rounded bg-white border border-accent-blue-border/70 text-[11px] overflow-x-auto text-text-main">
                        {typeof tc.arguments === "string"
                          ? tc.arguments
                          : JSON.stringify(tc.arguments, null, 2)}
                      </pre>
                    </div>
                  )}

                  {tc.output !== null &&
                    tc.output !== undefined &&
                    tc.output !== "" && (
                      <div className="mt-2">
                        <span className="text-[10px] text-presence-active uppercase font-semibold font-sans">
                          Output Result:
                        </span>
                        <pre className="mt-0.5 p-2 rounded bg-white border border-presence-active-border/70 text-[11px] overflow-x-auto text-text-main max-h-48">
                          {typeof tc.output === "string"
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
          <div className="pt-2 text-sm leading-relaxed text-text-main space-y-3 prose max-w-none">
            <div className="flex items-center gap-2 text-xs font-semibold text-presence-active uppercase tracking-wider mb-1">
              <span className="h-2 w-2 rounded-full bg-presence-active"></span>
              <span>Assistant Response</span>
            </div>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={RAW_MARKDOWN_COMPONENTS}
            >
              {assistantResponse}
            </ReactMarkdown>
          </div>
        )}

        {/* System Notification */}
        {isSystem && turn.content && (
          <div className="rounded-lg border border-border-subtle bg-surface-hover p-3 text-xs text-text-main font-mono">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">
              <Info className="h-3.5 w-3.5 text-text-muted" />
              <span>System Notification</span>
            </div>
            <div className="whitespace-pre-wrap">{turn.content}</div>
          </div>
        )}

        {/* Fallback for raw content if no other section rendered */}
        {!userPrompt &&
          !hasThinking &&
          toolCalls.length === 0 &&
          !assistantResponse &&
          !isSystem &&
          turn.content && (
            <div className="rounded-lg border border-border-subtle bg-canvas p-3 text-xs text-text-main font-mono whitespace-pre-wrap">
              {turn.content}
            </div>
          )}
      </div>
    </div>
  );
});

export function TranscriptPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();
  const { settings } = useSettings();

  const [activeArtifact, setActiveArtifact] = React.useState(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(true);

  // Conversational view vs raw steps mode
  const defaultExpandActivity = Boolean(
    settings?.thoughtLinesAutoExpand || settings?.toolCallsAutoExpand,
  );
  const [viewMode, setViewMode] = React.useState("conversational"); // 'conversational' | 'raw'
  const [allActivityExpanded, setAllActivityExpanded] = React.useState(
    defaultExpandActivity,
  );
  const [activityExpandedMap, setActivityExpandedMap] = React.useState({});
  const [searchQuery, setSearchQuery] = React.useState("");

  React.useEffect(() => {
    setAllActivityExpanded(defaultExpandActivity);
  }, [defaultExpandActivity]);

  const pollIntervalMs =
    settings?.pollingIntervalMs === 0
      ? false
      : (settings?.pollingIntervalMs ?? 5000);

  // Fetch conversation meta
  const { data: convData, isLoading: convLoading } = useQuery({
    queryKey: ["conversation", id],
    queryFn: () => fetchConversation(id),
    refetchInterval: (query) => {
      const data = query.state.data;
      const conv = data?.conversation || data;
      const locked = Boolean(
        conv?.has_presence_lock ||
        conv?.is_locked ||
        conv?.status === "CASCADE_RUN_STATUS_RUNNING",
      );
      return locked ? pollIntervalMs : false;
    },
  });

  const conversation = convData?.conversation || convData || {};
  const isLocked = Boolean(
    conversation?.has_presence_lock ||
    conversation?.is_locked ||
    conversation?.status === "CASCADE_RUN_STATUS_RUNNING",
  );

  // Fetch transcript chunks with adaptive polling when conversation is active
  const {
    data: transcriptPagesData,
    isLoading: transcriptLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: ["transcript", id],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      fetchTranscript(id, {
        format: "turns",
        limit: TRANSCRIPT_BATCH_SIZE,
        offset: pageParam,
        signal,
      }),
    getNextPageParam: (lastPage) => {
      const pag = lastPage?.pagination;
      if (pag?.hasMore) return pag.nextOffset ?? undefined;
      return undefined;
    },
    refetchInterval: () => (isLocked ? pollIntervalMs : false),
  });

  // Fetch subagent tree
  const { data: treeData } = useQuery({
    queryKey: ["tree", id],
    queryFn: () => fetchTree(id),
  });

  // Fetch artifacts
  const { data: artifactsData } = useQuery({
    queryKey: ["artifacts", id],
    queryFn: () => fetchArtifacts(id),
  });

  const turns = React.useMemo(
    () => (transcriptPagesData?.pages || []).flatMap((p) => p.turns || []),
    [transcriptPagesData],
  );
  const firstTranscriptPage = transcriptPagesData?.pages?.[0];
  const summary = firstTranscriptPage?.summary || null;
  const artifacts = artifactsData?.artifacts || artifactsData?.all || [];
  const tree = treeData?.tree || treeData || null;

  // Group turns into structured conversational exchanges
  const exchanges = React.useMemo(
    () => groupTurnsIntoExchanges(turns),
    [turns],
  );

  // Filter exchanges by search query
  const filteredExchanges = React.useMemo(() => {
    if (!searchQuery.trim()) return exchanges;
    const q = searchQuery.toLowerCase().trim();
    return exchanges.filter((ex) => {
      if (ex.userPrompt && ex.userPrompt.toLowerCase().includes(q)) return true;
      if (
        ex.assistantResponse &&
        ex.assistantResponse.toLowerCase().includes(q)
      )
        return true;
      if (
        ex.activity?.toolCalls?.some(
          (tc) =>
            (tc.name && tc.name.toLowerCase().includes(q)) ||
            (tc.summary && tc.summary.toLowerCase().includes(q)),
        )
      )
        return true;
      if (ex.activity?.thinking?.some((th) => th.toLowerCase().includes(q)))
        return true;
      return false;
    });
  }, [exchanges, searchQuery]);

  const scrollContainerRef = useMainScrollRef();
  const getScrollElement = React.useCallback(
    () =>
      scrollContainerRef?.current ||
      (typeof document !== "undefined"
        ? document.getElementById("app-main-scroll")
        : null) ||
      (typeof document !== "undefined" ? document.documentElement : null),
    [scrollContainerRef],
  );

  const parentRef = React.useRef(null);
  const virtualizer = useVirtualizer({
    count: viewMode === "conversational" ? filteredExchanges.length : 0,
    getScrollElement,
    estimateSize: () => 320,
    overscan: 3,
    scrollMargin: parentRef.current?.offsetTop ?? 0,
  });

  const rawParentRef = React.useRef(null);
  const rawVirtualizer = useVirtualizer({
    count: viewMode === "raw" ? turns.length : 0,
    getScrollElement,
    estimateSize: () => 280,
    overscan: 3,
    scrollMargin: rawParentRef.current?.offsetTop ?? 0,
  });

  const toggleExchangeActivity = React.useCallback(
    (exchangeId) => {
      setActivityExpandedMap((prev) => ({
        ...prev,
        [exchangeId]:
          prev[exchangeId] !== undefined
            ? !prev[exchangeId]
            : !allActivityExpanded,
      }));
    },
    [allActivityExpanded],
  );

  const handleToggleAllActivity = React.useCallback(() => {
    const nextState = !allActivityExpanded;
    setAllActivityExpanded(nextState);
    const newMap = {};
    exchanges.forEach((ex) => {
      newMap[ex.id] = nextState;
    });
    setActivityExpandedMap(newMap);
  }, [allActivityExpanded, exchanges]);

  const totalTurns =
    firstTranscriptPage?.total_turns ??
    firstTranscriptPage?.pagination?.total ??
    conversation?.step_count ??
    turns.length;
  const title =
    conversation.title ||
    conversation.preview ||
    (turns.length > 0 && (turns[0].clean_prompt || turns[0].content)) ||
    "Untitled Conversation";
  const projectName = conversation.project_name || "Global Workspace";
  const workspacePath =
    conversation.workspace_path ||
    (conversation.workspace_uris &&
      conversation.workspace_uris[0]?.replace("file://", "")) ||
    "";
  const lastActive =
    conversation.last_modified_time || conversation.last_user_input_time;

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(id);
      showSuccess("Copied to clipboard", `ID: ${id}`);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCopyResume = async () => {
    const cmd =
      conversation.operations?.resume_command ||
      conversation.resume_command ||
      `agy --conversation ${id}`;
    try {
      await navigator.clipboard.writeText(cmd);
      showSuccess("Resume command copied", cmd);
    } catch (err) {
      console.error(err);
    }
  };

  const handleLaunch = async () => {
    try {
      const res = await launchConversation(id);
      if (res.success) {
        showSuccess(
          "Launched in terminal",
          res.command || `agy --conversation ${id}`,
        );
      }
    } catch (err) {
      showError("Launch failed", err.message);
    }
  };

  const scrollToTurn = React.useCallback(
    (turnNum) => {
      const idx = Math.max(0, turnNum - 1);
      if (rawVirtualizer && idx < turns.length) {
        rawVirtualizer.scrollToIndex(idx, {
          align: "start",
          behavior: "smooth",
        });
        return;
      }
      const el = document.getElementById(`turn-${turnNum}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [rawVirtualizer, turns.length],
  );

  const scrollToExchange = React.useCallback(
    (exchangeId) => {
      const idx = filteredExchanges.findIndex((ex) => ex.id === exchangeId);
      if (idx !== -1 && virtualizer) {
        virtualizer.scrollToIndex(idx, { align: "start", behavior: "smooth" });
      } else {
        const el = document.getElementById(exchangeId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    },
    [filteredExchanges, virtualizer],
  );

  const scrollToTop = () => {
    const el = getScrollElement();
    el?.scrollTo?.({ top: 0, behavior: "smooth" });
  };

  const scrollToBottom = () => {
    const el = getScrollElement();
    if (el?.scrollTo) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  };

  const triggerDownload = (url, filename) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleHeaderToolbarContextMenu = (e) => {
    const mdUrl =
      conversation.operations?.export_urls?.markdown ||
      getExportUrl(id, "markdown");
    const jsonUrl =
      conversation.operations?.export_urls?.json || getExportUrl(id, "json");
    const appDir = conversation?.app_data_dir || "antigravity-cli";

    openContextMenu(
      e,
      [
        {
          id: "tr-back",
          label: "Back to Conversations",
          icon: ArrowLeft,
          onSelect: () => navigate("/conversations"),
        },
        {
          id: "tr-view-toggle",
          label:
            viewMode === "conversational"
              ? "Switch to Raw Steps View"
              : "Switch to Conversational View",
          icon: viewMode === "conversational" ? Layers : MessageSquare,
          onSelect: () =>
            setViewMode(
              viewMode === "conversational" ? "raw" : "conversational",
            ),
        },
        viewMode === "conversational" && {
          id: "tr-expand-all",
          label: allActivityExpanded
            ? "Collapse All Activity"
            : "Expand All Activity",
          icon: allActivityExpanded ? ChevronUp : ChevronDown,
          onSelect: handleToggleAllActivity,
        },
        {
          id: "tr-toggle-drawer",
          label: drawerOpen ? "Hide Inspector Drawer" : "Show Inspector Drawer",
          icon: FolderOpen,
          onSelect: () => setDrawerOpen((prev) => !prev),
        },
        { type: "separator" },
        {
          id: "tr-copy-id",
          label: "Copy Conversation ID",
          icon: Copy,
          onSelect: handleCopyId,
        },
        {
          id: "tr-copy-resume",
          label: "Copy CLI Resume Command",
          icon: Terminal,
          onSelect: handleCopyResume,
        },
        {
          id: "tr-launch",
          label: "Resume in Terminal",
          icon: Play,
          onSelect: handleLaunch,
        },
        { type: "separator" },
        {
          id: "tr-export-sub",
          type: "submenu",
          label: "Export Transcript",
          icon: Download,
          items: [
            {
              id: "tr-export-md",
              label: "Download Markdown (.md)",
              icon: FileText,
              onSelect: () => triggerDownload(mdUrl, `${id}.md`),
            },
            {
              id: "tr-export-json",
              label: "Download JSON (.json)",
              icon: Layers,
              onSelect: () => triggerDownload(jsonUrl, `${id}.json`),
            },
          ],
        },
        {
          id: "tr-backup",
          label: "Back up to Drive",
          icon: CloudUpload,
          onSelect: () =>
            navigate(
              `/sync?preselect=${encodeURIComponent(`chat:${appDir}:${id}`)}`,
            ),
        },
        { type: "separator" },
        {
          id: "tr-scroll-top",
          label: "Scroll to Top",
          icon: ArrowUp,
          onSelect: scrollToTop,
        },
        {
          id: "tr-scroll-bottom",
          label: "Scroll to Bottom",
          icon: ArrowDown,
          onSelect: scrollToBottom,
        },
        { type: "separator" },
        {
          id: "tr-delete",
          label: "Delete Session",
          icon: Trash2,
          variant: "destructive",
          onSelect: () => setDeleteOpen(true),
        },
      ],
      { label: "Transcript actions" },
    );
  };

  if (convLoading && !convData) {
    return (
      <PageLayout size="default">
        <TranscriptHeaderSkeleton />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            <TranscriptExchangesSkeleton count={3} />
          </div>
          <div className="hidden lg:block lg:col-span-4">
            <Card className="p-4 space-y-3 bg-card border border-border-subtle">
              <Skeleton className="h-5 w-32 rounded" />
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </Card>
          </div>
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout size="default">
      {/* Top Header / Action Bar */}
      <div
        onContextMenu={handleHeaderToolbarContextMenu}
        className="rounded-xl border border-border-subtle bg-card p-5 shadow-xs space-y-4"
      >
        {/* Navigation row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/conversations")}
            className="text-xs text-accent-blue hover:text-accent-blue-hover gap-1.5 self-start h-8 px-2.5"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Conversations</span>
          </Button>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Source Badge (CLI / IDE) */}
            {conversation.source && (
              <span className="text-[10px] font-bold uppercase font-mono px-2 py-0.5 rounded bg-accent-blue-surface text-accent-blue border border-accent-blue-border">
                {conversation.source.toUpperCase()}
              </span>
            )}

            {/* Presence lock indicator */}
            {isLocked && (
              <span className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-md bg-presence-active-surface text-presence-active border border-presence-active-border">
                <span className="h-1.5 w-1.5 rounded-full bg-presence-active"></span>
                <span>Active Presence</span>
              </span>
            )}

            {conversation.status &&
              conversation.status !== "CASCADE_RUN_STATUS_RUNNING" && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-accent-purple-surface text-accent-purple border border-accent-purple-border">
                  {formatStatusLabel(conversation.status)}
                </span>
              )}
          </div>
        </div>

        {/* Title & Metadata */}
        <div>
          <div className="flex items-center gap-2.5">
            {conversation.parent_id ? (
              <GitBranch className="h-6 w-6 text-accent-purple shrink-0" />
            ) : conversation.source === "cli" ? (
              <Terminal className="h-6 w-6 text-accent-blue shrink-0" />
            ) : (
              <MessageSquare className="h-6 w-6 text-accent-blue shrink-0" />
            )}
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-main leading-snug">
              {title}
            </h1>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-text-muted font-medium mt-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] text-xs font-semibold">
              <FolderGit2 className="h-3.5 w-3.5 shrink-0" />
              <span>{projectName}</span>
            </span>
            <span>•</span>
            <span>
              {totalTurns} {totalTurns === 1 ? "turn" : "turns"}
            </span>
            {exchanges.length > 0 && (
              <>
                <span>•</span>
                <span>
                  {exchanges.length}{" "}
                  {exchanges.length === 1 ? "exchange" : "exchanges"}
                </span>
              </>
            )}
            <span>•</span>
            <span className="font-mono select-text">UUID: {id}</span>
            {lastActive && (
              <>
                <span>•</span>
                <span>Last Active: {formatDate(lastActive)}</span>
              </>
            )}
            {workspacePath && (
              <>
                <span>•</span>
                <span
                  className="truncate max-w-xs font-mono select-text"
                  title={workspacePath}
                >
                  {workspacePath}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Summary metrics badge bar if summary exists */}
        {summary &&
          (summary.tool_calls_count > 0 || summary.total_input_tokens > 0) && (
            <div className="flex items-center gap-4 text-xs font-mono text-text-muted bg-surface-hover/70 border border-border-subtle rounded-lg px-3 py-2 flex-wrap">
              {summary.user_messages_count > 0 && (
                <span>
                  <b className="text-accent-blue">
                    {summary.user_messages_count}
                  </b>{" "}
                  User{" "}
                  {summary.user_messages_count === 1 ? "Prompt" : "Prompts"}
                </span>
              )}
              {summary.assistant_messages_count > 0 && (
                <span>
                  •{" "}
                  <b className="text-presence-active">
                    {summary.assistant_messages_count}
                  </b>{" "}
                  Assistant Turns
                </span>
              )}
              {summary.tool_calls_count > 0 && (
                <span>
                  •{" "}
                  <b className="text-accent-purple">
                    {summary.tool_calls_count}
                  </b>{" "}
                  Tool Executions
                </span>
              )}
              {(summary.total_input_tokens > 0 ||
                summary.total_output_tokens > 0) && (
                <span>
                  •{" "}
                  <b className="text-presence-warning">
                    {Math.round(
                      (summary.total_input_tokens +
                        summary.total_output_tokens) /
                        1000,
                    ).toLocaleString()}
                    k
                  </b>{" "}
                  Tokens
                </span>
              )}
            </div>
          )}

        {/* Action Buttons Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-accent-blue-border/60">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Copy ID */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyId}
              className="h-8 text-xs gap-1.5 font-medium"
            >
              <Copy className="h-3.5 w-3.5 text-text-muted" />
              <span>Copy ID</span>
            </Button>

            {/* Copy CLI Resume */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyResume}
              className="h-8 text-xs gap-1.5"
            >
              <Terminal className="h-3.5 w-3.5 text-accent-blue" />
              <span>Copy CLI Resume</span>
            </Button>

            {/* Launch CLI Terminal */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleLaunch}
              className="h-8 text-xs gap-1.5"
            >
              <Play className="h-3.5 w-3.5 text-presence-active" />
              <span>Resume in Terminal</span>
            </Button>

            {/* Export Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                >
                  <Download className="h-3.5 w-3.5 text-accent-purple" />
                  <span>Export</span>
                  <ChevronDown className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem asChild>
                  <a
                    href={
                      conversation.operations?.export_urls?.markdown ||
                      getExportUrl(id, "markdown")
                    }
                    download
                    className="flex items-center gap-2"
                  >
                    <FileText className="h-4 w-4 text-accent-blue" />
                    <span>Download Markdown (.md)</span>
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a
                    href={
                      conversation.operations?.export_urls?.json ||
                      getExportUrl(id, "json")
                    }
                    download
                    className="flex items-center gap-2"
                  >
                    <Layers className="h-4 w-4 text-presence-active" />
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
              <span>{drawerOpen ? "Hide Drawer" : "Show Drawer"}</span>
            </Button>

            {/* Back up to Drive */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const appDir = conversation?.app_data_dir || "antigravity-cli";
                navigate(
                  `/sync?preselect=${encodeURIComponent(`chat:${appDir}:${id}`)}`,
                );
              }}
              className="h-8 text-xs gap-1.5"
            >
              <span>Back up to Drive</span>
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

      {/* Sticky View Mode, Filter & Navigation Toolbar */}
      <div
        onContextMenu={handleHeaderToolbarContextMenu}
        className="sticky top-4 z-20 flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-xl border border-border-subtle bg-card shadow-sm"
      >
        {/* Left: View Mode Toggle Tabs */}
        <div className="flex items-center gap-1.5 bg-accent-blue-surface/60 p-1 rounded-lg border border-accent-blue-border/80 self-start">
          <button
            type="button"
            onClick={() => setViewMode("conversational")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
              viewMode === "conversational"
                ? "bg-accent-blue text-white shadow-xs font-semibold"
                : "text-accent-blue/85 hover:text-accent-blue hover:bg-white/70"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Conversational</span>
            <span
              className={`ml-1 text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                viewMode === "conversational"
                  ? "bg-white/25 text-white"
                  : "bg-white/85 text-accent-blue"
              }`}
            >
              {exchanges.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode("raw")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
              viewMode === "raw"
                ? "bg-accent-blue text-white shadow-xs font-semibold"
                : "text-accent-blue/85 hover:text-accent-blue hover:bg-white/70"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Raw Steps</span>
            <span
              className={`ml-1 text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                viewMode === "raw"
                  ? "bg-white/25 text-white"
                  : "bg-white/85 text-accent-blue"
              }`}
            >
              {turns.length}
            </span>
          </button>
        </div>

        {/* Right: Search, Expand/Collapse, Jump & Scroll Controls */}
        <div className="flex items-center gap-2 flex-1 lg:justify-end flex-wrap">
          {viewMode === "conversational" && (
            <>
              {/* Search Filter Input */}
              <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
                <Search className="h-3.5 w-3.5 text-accent-blue absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter exchanges & tools..."
                  className="w-full pl-8 pr-7 py-1 text-xs rounded-md border border-accent-blue-border/85 bg-accent-blue-surface/20 text-text-main placeholder:text-text-muted focus:outline-none focus:bg-white focus:ring-2 focus:ring-accent-blue/30"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    title="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* Expand / Collapse All Activity */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleToggleAllActivity}
                className="h-7 text-xs gap-1.5 shrink-0"
              >
                {allActivityExpanded ? (
                  <>
                    <ChevronUp className="h-3 w-3" />
                    <span>Collapse All Activity</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" />
                    <span>Expand All Activity</span>
                  </>
                )}
              </Button>
            </>
          )}

          {/* Quick Jump & Top/Bottom Controls */}
          <div className="flex items-center gap-1 shrink-0">
            {viewMode === "conversational" && exchanges.length > 0 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs font-mono gap-1 text-accent-blue cursor-pointer"
                  >
                    <span>Jump ({exchanges.length})</span>
                    <ChevronDown className="h-3 w-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="max-h-60 overflow-y-auto"
                >
                  {exchanges.map((ex) => (
                    <DropdownMenuItem
                      key={ex.id}
                      onClick={() => scrollToExchange(ex.id)}
                      className="cursor-pointer"
                    >
                      Exchange #{ex.exchange_index}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : turns.length > 0 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs font-mono gap-1 text-accent-blue cursor-pointer"
                  >
                    <span>Jump ({turns.length})</span>
                    <ChevronDown className="h-3 w-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="max-h-60 overflow-y-auto"
                >
                  {turns.map((_, i) => (
                    <DropdownMenuItem
                      key={i + 1}
                      onClick={() => scrollToTurn(i + 1)}
                      className="cursor-pointer"
                    >
                      Turn #{i + 1}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}

            <Button
              variant="outline"
              size="icon"
              onClick={scrollToTop}
              className="h-7 w-7 text-text-muted hover:text-text-main"
              title="Scroll to Top"
              aria-label="Scroll to Top"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={scrollToBottom}
              className="h-7 w-7 text-text-muted hover:text-text-main"
              title="Scroll to Bottom"
              aria-label="Scroll to Bottom"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Main Grid: Stream + Right Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Stream Column */}
        <div
          className={
            drawerOpen ? "lg:col-span-8 space-y-6" : "lg:col-span-12 space-y-6"
          }
        >
          {transcriptLoading ? (
            <TranscriptExchangesSkeleton count={3} />
          ) : turns.length === 0 ? (
            <Card className="p-12 text-center bg-card border border-border-subtle">
              <MessageSquareDashed className="h-10 w-10 text-text-muted mx-auto mb-3" />
              <h3 className="text-base font-semibold text-text-main">
                No Turns Recorded
              </h3>
              <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
                This conversation log appears empty or has not flushed steps to
                transcript.jsonl yet.
              </p>
            </Card>
          ) : viewMode === "conversational" ? (
            /* CONVERSATIONAL EXCHANGES VIEW */
            filteredExchanges.length === 0 ? (
              <Card className="p-8 text-center bg-card border border-border-subtle">
                <Search className="h-8 w-8 text-text-muted mx-auto mb-2" />
                <h3 className="text-sm font-semibold text-text-main">
                  No Matching Exchanges
                </h3>
                <p className="text-xs text-text-muted mt-1">
                  No exchanges matched your search query &quot;{searchQuery}
                  &quot;.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSearchQuery("")}
                  className="mt-3 text-xs h-7"
                >
                  Clear Search Filter
                </Button>
              </Card>
            ) : (
              <div
                ref={parentRef}
                style={
                  virtualizer.getVirtualItems().length > 0
                    ? {
                        height: `${virtualizer.getTotalSize()}px`,
                        width: "100%",
                        position: "relative",
                      }
                    : undefined
                }
                className={
                  virtualizer.getVirtualItems().length === 0
                    ? "space-y-5"
                    : undefined
                }
              >
                {virtualizer.getVirtualItems().length > 0
                  ? virtualizer.getVirtualItems().map((virtualItem) => {
                      const exchange = filteredExchanges[virtualItem.index];
                      return (
                        <div
                          key={exchange.id}
                          ref={virtualizer.measureElement}
                          data-index={virtualItem.index}
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            width: "100%",
                            transform: `translateY(${virtualItem.start - virtualizer.options.scrollMargin}px)`,
                          }}
                          className="pb-5"
                        >
                          <ExchangeCard
                            exchange={exchange}
                            isExpanded={
                              activityExpandedMap[exchange.id] ??
                              allActivityExpanded
                            }
                            defaultThoughtExpanded={Boolean(
                              settings?.thoughtLinesAutoExpand,
                            )}
                            defaultToolExpanded={Boolean(
                              settings?.toolCallsAutoExpand,
                            )}
                            onToggleExpand={toggleExchangeActivity}
                            CodeBlock={MarkdownCodeBlock}
                          />
                        </div>
                      );
                    })
                  : filteredExchanges
                      .slice(0, 20)
                      .map((exchange) => (
                        <ExchangeCard
                          key={exchange.id}
                          exchange={exchange}
                          isExpanded={
                            activityExpandedMap[exchange.id] ??
                            allActivityExpanded
                          }
                          defaultThoughtExpanded={Boolean(
                            settings?.thoughtLinesAutoExpand,
                          )}
                          defaultToolExpanded={Boolean(
                            settings?.toolCallsAutoExpand,
                          )}
                          onToggleExpand={toggleExchangeActivity}
                          CodeBlock={MarkdownCodeBlock}
                        />
                      ))}
              </div>
            )
          ) : (
            /* RAW STEPS DEBUG VIEW (Virtualized) */
            <div
              ref={rawParentRef}
              style={
                rawVirtualizer.getVirtualItems().length > 0
                  ? {
                      height: `${rawVirtualizer.getTotalSize()}px`,
                      width: "100%",
                      position: "relative",
                    }
                  : undefined
              }
              className={
                rawVirtualizer.getVirtualItems().length === 0
                  ? "space-y-4"
                  : undefined
              }
            >
              {rawVirtualizer.getVirtualItems().length > 0
                ? rawVirtualizer.getVirtualItems().map((virtualItem) => {
                    const turn = turns[virtualItem.index];
                    if (!turn) return null;
                    return (
                      <div
                        key={
                          turn.turn_number ??
                          turn.step_index ??
                          virtualItem.index
                        }
                        ref={rawVirtualizer.measureElement}
                        data-index={virtualItem.index}
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          width: "100%",
                          transform: `translateY(${virtualItem.start - rawVirtualizer.options.scrollMargin}px)`,
                        }}
                        className="pb-4"
                      >
                        <RawTurnCard turn={turn} index={virtualItem.index} />
                      </div>
                    );
                  })
                : turns
                    .slice(0, 20)
                    .map((turn, idx) => (
                      <RawTurnCard
                        key={turn.turn_number ?? turn.step_index ?? idx}
                        turn={turn}
                        index={idx}
                      />
                    ))}
            </div>
          )}

          {/* Incremental Turn Loading Sentinel */}
          {!transcriptLoading && turns.length > 0 && (
            <InfiniteScrollSentinel
              hasNextPage={Boolean(hasNextPage)}
              isFetchingNextPage={isFetchingNextPage}
              fetchNextPage={fetchNextPage}
              totalLoaded={turns.length}
              totalCount={totalTurns}
              itemLabel="turns"
            />
          )}
        </div>

        {/* Right Drawer: Artifacts & Subagent Tree */}
        {drawerOpen && (
          <div className="lg:col-span-4 sticky top-4 space-y-4">
            <Card accent="purple" className="p-4 shadow-sm">
              <Tabs defaultValue="artifacts" className="w-full">
                <TabsList className="w-full grid grid-cols-2">
                  <TabsTrigger
                    value="artifacts"
                    className="text-xs gap-1.5 font-medium"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Artifacts ({artifacts.length})</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="subagents"
                    className="text-xs gap-1.5 font-medium"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>Subagent Tree</span>
                  </TabsTrigger>
                </TabsList>

                {/* Artifacts Tab Content */}
                <TabsContent value="artifacts" className="mt-3 space-y-2">
                  {artifacts.length === 0 ? (
                    <div className="p-6 text-center text-xs text-text-muted font-medium">
                      No artifacts or plans generated in brain directory.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-[70vh] overflow-y-auto pr-1">
                      {artifacts.map((art, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setActiveArtifact({ ...art, conversation_id: id })
                          }
                          onContextMenu={(e) => {
                            const artRel = art.relative_path || art.name;
                            const rawUrl = getArtifactRawUrl(id, artRel);
                            openContextMenu(
                              e,
                              [
                                {
                                  id: `tr-art-preview-${idx}`,
                                  label: "Preview Artifact",
                                  icon: Eye,
                                  variant: "accent",
                                  onSelect: () =>
                                    setActiveArtifact({
                                      ...art,
                                      conversation_id: id,
                                    }),
                                },
                                {
                                  id: `tr-art-copy-name-${idx}`,
                                  label: "Copy Filename",
                                  icon: Copy,
                                  onSelect: async () => {
                                    try {
                                      await navigator.clipboard?.writeText?.(
                                        art.name,
                                      );
                                      showSuccess("Filename copied", art.name);
                                    } catch {
                                      // Ignore clipboard errors
                                    }
                                  },
                                },
                                artRel && {
                                  id: `tr-art-copy-path-${idx}`,
                                  label: "Copy Relative Path",
                                  icon: Copy,
                                  onSelect: async () => {
                                    try {
                                      await navigator.clipboard?.writeText?.(
                                        artRel,
                                      );
                                      showSuccess("Path copied", artRel);
                                    } catch {
                                      // Ignore clipboard errors
                                    }
                                  },
                                },
                                rawUrl && {
                                  id: `tr-art-download-${idx}`,
                                  label: "Download Raw File",
                                  icon: Download,
                                  onSelect: () =>
                                    triggerDownload(rawUrl, art.name),
                                },
                              ],
                              { label: `${art.name} menu` },
                            );
                          }}
                          className="w-full text-left flex items-center justify-between p-2.5 rounded-lg border border-accent-blue-border/75 bg-accent-blue-surface/25 hover:bg-accent-blue-surface/55 hover:border-google-blue/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue transition-all cursor-pointer text-xs group"
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <p className="font-semibold text-text-main group-hover:text-accent-blue transition-colors truncate">
                              {art.name}
                            </p>
                            <span className="text-[10px] text-accent-blue/80 font-mono font-medium">
                              {art.category || "file"} •{" "}
                              {art.size
                                ? `${Math.round(art.size / 1024)} KB`
                                : "file"}
                            </span>
                          </div>
                          <ExternalLink className="h-3.5 w-3.5 text-accent-blue/70 group-hover:text-accent-blue shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </TabsContent>

                {/* Subagents Tree Tab Content */}
                <TabsContent value="subagents" className="mt-3">
                  {!tree ? (
                    <div className="p-6 text-center text-xs text-text-muted font-medium">
                      No parent-child subagent delegations recorded.
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg border border-accent-purple-border/80 bg-accent-purple-surface/25 max-h-[70vh] overflow-y-auto">
                      <TreeNode node={tree} currentId={id} />
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </Card>
          </div>
        )}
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
          navigate("/conversations");
        }}
      />
    </PageLayout>
  );
}

export default TranscriptPage;
