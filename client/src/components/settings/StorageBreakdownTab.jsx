import * as React from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Sector,
} from "recharts";
import {
  fetchStorageBreakdown,
  openDirectoryInFileManager,
  openDirectoryInTerminal,
} from "../../api/system.js";
import { StorageCleanModal } from "./StorageCleanModal.jsx";
import { StorageBreakdownSkeleton } from "./SettingsSkeletons.jsx";
import { SettingsPathRow } from "./SettingsPrimitives.jsx";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "../ui/card.jsx";
import { Button } from "../ui/button.jsx";
import { Badge } from "../ui/badge.jsx";
import { Skeleton } from "../ui/skeleton.jsx";
import { useToast } from "../ui/toast.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import { cn } from "../../lib/utils.js";
import {
  HardDrive,
  Database,
  FolderArchive,
  Layers,
  Code2,
  FileText,
  Terminal,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  FolderOpen,
  Sparkles,
  FileSpreadsheet,
  AlertCircle,
} from "lucide-react";

const CATEGORY_COLORS = {
  conversations: "#6366f1", // Indigo
  transcripts_logs: "#f59e0b", // Amber
  temp_cache: "#64748b", // Slate
  ide_storage: "#0ea5e9", // Sky Blue
  skills_config: "#a855f7", // Purple
  artifacts: "#10b981", // Emerald
  scratches: "#f97316", // Orange
  metadata_dbs: "#f43f5e", // Rose
};

const CATEGORY_ICONS = {
  conversations: Database,
  transcripts_logs: FileText,
  temp_cache: FolderArchive,
  ide_storage: Code2,
  skills_config: Sparkles,
  artifacts: Layers,
  scratches: FileSpreadsheet,
  metadata_dbs: Database,
};

const renderActiveShape = (props) => {
  const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill } =
    props;
  return (
    <g>
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius - 3}
        outerRadius={outerRadius + 8}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
        className="filter drop-shadow-md transition-all duration-300"
      />
    </g>
  );
};

export function StorageBreakdownTab() {
  const [selectedId, setSelectedId] = React.useState("conversations");
  const [cleanModalTarget, setCleanModalTarget] = React.useState(null);
  const [copiedItemPath, setCopiedItemPath] = React.useState(null);
  const forceRefreshRef = React.useRef(false);
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();

  const {
    data: storageData,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["storageBreakdown"],
    queryFn: () => {
      const refresh = forceRefreshRef.current;
      forceRefreshRef.current = false;
      return fetchStorageBreakdown({ refresh });
    },
    staleTime: 30000,
  });

  const handleRescan = () => {
    forceRefreshRef.current = true;
    refetch();
  };

  const categories = storageData?.categories || [];
  const totalFormatted = storageData?.total_formatted || "0 B";
  const tempCategory = React.useMemo(
    () => categories.find((c) => c.id === "temp_cache"),
    [categories],
  );
  const tempSizeFormatted = tempCategory?.formatted_size || "";

  // Find currently selected category or default to first
  const activeCategory = React.useMemo(() => {
    if (!categories.length) return null;
    return categories.find((c) => c.id === selectedId) || categories[0];
  }, [categories, selectedId]);

  const activeIndex = React.useMemo(() => {
    if (!categories.length) return 0;
    const idx = categories.findIndex((c) => c.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [categories, selectedId]);

  // Copy Item Path Handler
  const handleCopyItemPath = async (itemPath) => {
    if (!itemPath) return;
    try {
      await navigator.clipboard.writeText(itemPath);
      setCopiedItemPath(itemPath);
      showSuccess("Path Copied", "Item path copied to clipboard");
      setTimeout(() => setCopiedItemPath(null), 2000);
    } catch {
      showError("Clipboard Error", "Could not copy item path");
    }
  };

  // Open in File Manager Mutation
  const openFileManagerMutation = useMutation({
    mutationFn: openDirectoryInFileManager,
    onSuccess: (data) => {
      showSuccess("File Manager Launched", `Opened ${data.path}`);
    },
    onError: (err) => {
      showError(
        "Launch Failed",
        err.message || "Could not open folder in file manager",
      );
    },
  });

  // Open in Terminal Mutation
  const openTerminalMutation = useMutation({
    mutationFn: openDirectoryInTerminal,
    onSuccess: (data) => {
      showSuccess("Terminal Launched", `Opened terminal at ${data.path}`);
    },
    onError: (err) => {
      showError(
        "Launch Failed",
        err.message || "Could not spawn terminal at this path",
      );
    },
  });

  const SelectedIcon = activeCategory
    ? CATEGORY_ICONS[activeCategory.id] || HardDrive
    : HardDrive;
  const activeColor = activeCategory
    ? CATEGORY_COLORS[activeCategory.id] || "#6366f1"
    : "#6366f1";

  if (isLoading) {
    return <StorageBreakdownSkeleton />;
  }

  if (isError && !storageData) {
    return (
      <Card accent="red" className="shadow-xs" role="alert">
        <CardContent className="p-8 text-center space-y-3">
          <AlertCircle className="h-7 w-7 text-presence-destructive mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-text-main">
              Failed to analyze storage
            </p>
            <p className="text-xs text-text-muted max-w-md mx-auto">
              {error?.message ||
                "Check server connection and try scanning again."}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleRescan}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Scan
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Quick Storage Actions Toolbar */}
      <Card
        accent="green"
        className="shadow-xs"
        onContextMenu={(e) =>
          openContextMenu(
            e,
            [
              {
                id: "stor-rescan",
                label: isFetching ? "Scanning..." : "Re-scan Storage",
                icon: RefreshCw,
                disabled: isFetching,
                onSelect: handleRescan,
              },
              { type: "separator" },
              {
                id: "stor-clean-tmp",
                label: tempSizeFormatted
                  ? `Clear Temp (${tempSizeFormatted})`
                  : "Clear Temp",
                icon: Trash2,
                variant: "destructive",
                onSelect: () => setCleanModalTarget("tmp"),
              },
              {
                id: "stor-clean-scratches",
                label: "Purge Scratches",
                icon: FileSpreadsheet,
                onSelect: () => setCleanModalTarget("scratches"),
              },
              {
                id: "stor-vacuum",
                label: "VACUUM SQLite DB",
                icon: Database,
                onSelect: () => setCleanModalTarget("vacuum"),
              },
            ],
            { label: "Storage reclamation menu" },
          )
        }
      >
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-presence-active-surface border border-presence-active-border">
              <HardDrive className="h-4 w-4 text-presence-active" />
            </div>
            <div>
              <span className="font-bold text-text-main block">
                Quick Storage Reclamation
              </span>
              <span className="text-[11px] text-text-muted">
                Safely purge cache, old workspaces, and scratchpad data to
                recover local disk space.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCleanModalTarget("tmp")}
              className="gap-1.5 text-presence-destructive hover:bg-presence-destructive-surface cursor-pointer text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>
                {tempSizeFormatted
                  ? `Clear Temp (${tempSizeFormatted})`
                  : "Clear Temp"}
              </span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCleanModalTarget("scratches")}
              className="gap-1.5 text-text-muted hover:text-text-main cursor-pointer text-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Purge Scratches</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCleanModalTarget("vacuum")}
              className="gap-1.5 text-accent-blue hover:bg-accent-blue-surface cursor-pointer text-xs"
            >
              <Database className="h-3.5 w-3.5" />
              <span>VACUUM DB</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRescan}
              disabled={isFetching}
              className="gap-1.5 text-text-muted cursor-pointer text-xs"
              title="Re-scan ~/.gemini storage"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", isFetching && "animate-spin")}
              />
              <span>{isFetching ? "Scanning..." : "Re-scan"}</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 2. Interactive Master-Detail Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Recharts Donut & Interactive Legend */}
        <div className="lg:col-span-5 space-y-4">
          <Card
            accent="blue"
            className="shadow-xs h-full flex flex-col justify-between"
          >
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base text-text-main">
                    Workspace Disk Usage
                  </CardTitle>
                  <CardDescription className="text-xs text-text-muted mt-0.5">
                    Breakdown of ~/.gemini storage footprint
                  </CardDescription>
                </div>
                <Badge
                  variant="default"
                  className="text-xs font-mono font-bold"
                >
                  {totalFormatted}
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="pt-2 flex-1 flex flex-col items-center justify-center">
              {isLoading ? (
                <div
                  className="w-full space-y-5 py-2"
                  role="status"
                  aria-label="Loading storage breakdown"
                >
                  <div className="h-56 flex items-center justify-center">
                    <div className="h-44 w-44 rounded-full border-[22px] border-surface-hover animate-pulse" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[1, 2, 3, 4].map((i) => (
                      <Skeleton key={i} className="h-9 w-full rounded-lg" />
                    ))}
                  </div>
                </div>
              ) : isError ? (
                <div className="h-64 flex flex-col items-center justify-center gap-2 text-presence-destructive text-xs">
                  <AlertCircle className="h-6 w-6" />
                  <span>
                    Failed to analyze storage. Check server connection.
                  </span>
                </div>
              ) : (
                <div className="relative w-full h-64 flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categories}
                        dataKey="bytes"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={68}
                        outerRadius={98}
                        minAngle={12}
                        paddingAngle={3}
                        activeIndex={activeIndex}
                        activeShape={renderActiveShape}
                        onClick={(entry) =>
                          entry?.id && setSelectedId(entry.id)
                        }
                        cursor="pointer"
                      >
                        {categories.map((entry) => (
                          <Cell
                            key={entry.id}
                            fill={CATEGORY_COLORS[entry.id] || "#6366f1"}
                            stroke="transparent"
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val, name, item) => [
                          `${item?.payload?.formatted_size || val} (${item?.payload?.percentage || 0}%)`,
                          name,
                        ]}
                        contentStyle={{
                          backgroundColor: "var(--color-card, #1e293b)",
                          borderColor: "var(--color-border-subtle, #334155)",
                          borderRadius: "8px",
                          fontSize: "12px",
                          color: "var(--color-text-main, #f8fafc)",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  {/* Donut Center Display */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-xs text-text-muted font-medium uppercase tracking-wider">
                      Total
                    </span>
                    <span className="text-xl font-extrabold text-text-main mt-0.5">
                      {totalFormatted}
                    </span>
                    <span className="text-[10px] text-text-muted">
                      Gemini Storage
                    </span>
                  </div>
                </div>
              )}

              {/* Color-Coded Legend Grid */}
              <div className="w-full mt-4 pt-4 border-t border-accent-blue-border/50 grid grid-cols-2 gap-2 text-xs">
                {categories.map((cat) => {
                  const isCatActive = cat.id === activeCategory?.id;
                  const dotColor = CATEGORY_COLORS[cat.id] || "#6366f1";

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedId(cat.id)}
                      onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            {
                              id: `stor-cat-sel-${cat.id}`,
                              label: `Inspect ${cat.name}`,
                              icon: HardDrive,
                              variant: "accent",
                              onSelect: () => setSelectedId(cat.id),
                            },
                            cat.path && {
                              id: `stor-cat-copy-${cat.id}`,
                              label: "Copy Directory Path",
                              icon: Copy,
                              onSelect: () => handleCopyItemPath(cat.path),
                            },
                            cat.path && {
                              id: `stor-cat-fm-${cat.id}`,
                              label: "Open in File Manager",
                              icon: FolderOpen,
                              onSelect: () =>
                                openFileManagerMutation.mutate(cat.path),
                            },
                            cat.path && {
                              id: `stor-cat-term-${cat.id}`,
                              label: "Open in Terminal",
                              icon: Terminal,
                              onSelect: () =>
                                openTerminalMutation.mutate(cat.path),
                            },
                            cat.cleanable && { type: "separator" },
                            cat.cleanable && {
                              id: `stor-cat-clean-${cat.id}`,
                              label: `Clean ${cat.name}`,
                              icon: Trash2,
                              variant: "destructive",
                              onSelect: () =>
                                setCleanModalTarget(
                                  cat.id === "temp_cache" ? "tmp" : cat.id,
                                ),
                            },
                          ],
                          { label: `${cat.name} menu` },
                        )
                      }
                      style={
                        isCatActive
                          ? {
                              backgroundColor: `${dotColor}18`,
                              borderColor: `${dotColor}75`,
                            }
                          : {
                              backgroundColor: `${dotColor}0a`,
                              borderColor: `${dotColor}30`,
                            }
                      }
                      className={cn(
                        "flex items-center justify-between p-2 rounded-lg border text-left transition-all cursor-pointer",
                        isCatActive
                          ? "shadow-xs font-semibold"
                          : "hover:opacity-90",
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span className="text-[11px] font-medium text-text-main truncate">
                          {cat.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-text-muted shrink-0 ml-1">
                        {cat.formatted_size}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Master-Detail Category Inspector */}
        <div className="lg:col-span-7">
          {isLoading ? (
            <Card
              accent="purple"
              className="shadow-xs h-full p-6 space-y-5"
              aria-hidden="true"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-xl shrink-0" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-36 rounded" />
                    <Skeleton className="h-3 w-44 rounded" />
                  </div>
                </div>
                <div className="space-y-1.5 text-right">
                  <Skeleton className="h-6 w-20 rounded ml-auto" />
                  <Skeleton className="h-3 w-14 rounded ml-auto" />
                </div>
              </div>
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-full rounded" />
                <Skeleton className="h-3.5 w-4/5 rounded" />
              </div>
              <Skeleton className="h-12 w-full rounded-lg" />
              <div className="flex flex-wrap gap-2 pt-2">
                <Skeleton className="h-8 w-28 rounded-md" />
                <Skeleton className="h-8 w-28 rounded-md" />
                <Skeleton className="h-8 w-24 rounded-md" />
              </div>
            </Card>
          ) : (
            <Card
              accent="purple"
              className="shadow-xs h-full flex flex-col justify-between"
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="p-2.5 rounded-xl border shrink-0"
                      style={{
                        backgroundColor: `${activeColor}15`,
                        borderColor: `${activeColor}40`,
                      }}
                    >
                      <SelectedIcon
                        className="h-5 w-5"
                        style={{ color: activeColor }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <CardTitle className="text-base text-text-main truncate">
                          {activeCategory?.name || "Category Inspector"}
                        </CardTitle>
                        <Badge
                          variant="outline"
                          className="text-[10px] uppercase font-mono"
                        >
                          {activeCategory?.id || "info"}
                        </Badge>
                      </div>
                      <CardDescription className="text-xs text-text-muted mt-0.5">
                        {activeCategory?.percentage}% of total storage footprint
                      </CardDescription>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-xl font-bold text-text-main block">
                      {activeCategory?.formatted_size || "0 B"}
                    </span>
                    <span className="text-[11px] text-text-muted block">
                      {activeCategory?.file_count?.toLocaleString() ?? 0}{" "}
                      file(s)
                    </span>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 pt-1 flex-1 flex flex-col justify-between">
                <div className="space-y-4">
                  {/* Description Narrative as sleek clean text */}
                  <p className="text-xs text-text-muted leading-relaxed">
                    {activeCategory?.description ||
                      "No description available for this category."}
                  </p>

                  {/* Filesystem Location using standardized SettingsPathRow */}
                  <SettingsPathRow
                    label="Location"
                    path={activeCategory?.path}
                    className="py-2 border-y border-border-subtle/50"
                  />

                  {/* Directory Actions Toolbar */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {/* View in App Link (if app route exists) */}
                    {activeCategory?.app_route && (
                      <Link to={activeCategory.app_route}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5 text-accent-blue border-accent-blue/30 hover:bg-accent-blue-surface cursor-pointer text-xs"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>View in App</span>
                        </Button>
                      </Link>
                    )}

                    {/* Open in File Manager */}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        openFileManagerMutation.mutate(activeCategory?.path)
                      }
                      disabled={
                        openFileManagerMutation.isPending ||
                        !activeCategory?.path
                      }
                      className="gap-1.5 cursor-pointer text-xs"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-accent-purple" />
                      <span>Open in File Manager</span>
                    </Button>

                    {/* Open in Terminal */}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        openTerminalMutation.mutate(activeCategory?.path)
                      }
                      disabled={
                        openTerminalMutation.isPending || !activeCategory?.path
                      }
                      className="gap-1.5 cursor-pointer text-xs"
                    >
                      <Terminal className="h-3.5 w-3.5 text-presence-active" />
                      <span>Open in Terminal</span>
                    </Button>

                    {/* Contextual Clean / Prune Button */}
                    {activeCategory?.cleanable && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() =>
                          setCleanModalTarget(
                            activeCategory.id === "temp_cache"
                              ? "tmp"
                              : activeCategory.id,
                          )
                        }
                        className="gap-1.5 cursor-pointer text-xs ml-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Clean Category</span>
                      </Button>
                    )}
                  </div>

                  {/* Top 5 Largest Items as sleek text list */}
                  <div className="pt-2">
                    <div className="flex items-center justify-between text-xs pb-1.5 border-b border-border-subtle/50">
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                        Top Largest Items
                      </span>
                      <span className="text-[11px] text-text-muted font-medium">
                        Heaviest entries
                      </span>
                    </div>

                    {!activeCategory?.top_items ||
                    activeCategory.top_items.length === 0 ? (
                      <div className="py-4 text-xs text-text-muted text-center">
                        No files or subdirectories found in this category.
                      </div>
                    ) : (
                      <div className="divide-y divide-border-subtle/30 text-xs">
                        {activeCategory.top_items
                          .slice(0, 5)
                          .map((item, idx) => {
                            const isCopied = copiedItemPath === item.path;
                            return (
                              <div
                                key={idx}
                                onContextMenu={(e) => {
                                  const parentDir = item.path
                                    ? item.path.replace(/\/[^/]+$/, "")
                                    : activeCategory?.path;
                                  openContextMenu(
                                    e,
                                    [
                                      item.path && {
                                        id: `top-copy-${idx}`,
                                        label: "Copy Item Path",
                                        icon: Copy,
                                        variant: "accent",
                                        onSelect: () =>
                                          handleCopyItemPath(item.path),
                                      },
                                      parentDir && {
                                        id: `top-open-dir-${idx}`,
                                        label: "Open Parent Folder",
                                        icon: FolderOpen,
                                        onSelect: () =>
                                          openFileManagerMutation.mutate(
                                            parentDir,
                                          ),
                                      },
                                      parentDir && {
                                        id: `top-open-term-${idx}`,
                                        label: "Open Folder in Terminal",
                                        icon: Terminal,
                                        onSelect: () =>
                                          openTerminalMutation.mutate(
                                            parentDir,
                                          ),
                                      },
                                    ],
                                    { label: `${item.name} menu` },
                                  );
                                }}
                                className="flex items-center justify-between py-2 group hover:text-text-main transition-colors"
                              >
                                <div className="min-w-0 pr-3">
                                  <span className="font-mono text-text-main text-[11px] truncate block font-medium">
                                    {item.name}
                                  </span>
                                  <span className="text-[10px] text-text-muted truncate block">
                                    {item.path}
                                  </span>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono text-text-muted text-[11px] group-hover:text-text-main transition-colors">
                                    {item.formatted_size}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyItemPath(item.path)
                                    }
                                    className="p-1 rounded text-text-muted hover:text-text-main cursor-pointer opacity-70 hover:opacity-100 transition-opacity"
                                    title="Copy path"
                                  >
                                    {isCopied ? (
                                      <Check className="h-3 w-3 text-presence-active" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* 3. Safety Confirmation Modal */}
      {cleanModalTarget && (
        <StorageCleanModal
          isOpen={Boolean(cleanModalTarget)}
          target={cleanModalTarget}
          estimatedSize={
            cleanModalTarget === "tmp" ? tempSizeFormatted : undefined
          }
          onClose={() => setCleanModalTarget(null)}
          onSuccess={() => refetch()}
        />
      )}
    </div>
  );
}

export default StorageBreakdownTab;
