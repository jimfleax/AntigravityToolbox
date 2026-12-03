import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  MessageSquare,
  FileText,
  Sparkles,
  Search,
  Layers,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
  ArrowUpDown,
  LayoutList,
  Check,
  X,
  FolderGit2,
  RotateCcw,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "../ui/tabs.jsx";
import { Input } from "../ui/input.jsx";
import { Button } from "../ui/button.jsx";
import { Skeleton } from "../ui/skeleton.jsx";
import { Badge } from "../ui/badge.jsx";
import { Checkbox } from "../ui/checkbox.jsx";
import { Switch } from "../ui/switch.jsx";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
} from "../ui/dropdown-menu.jsx";
import {
  formatDate,
  formatFileSize,
  formatRelativeTime,
} from "../../lib/formatters.js";
import { cn } from "../../lib/utils.js";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { Copy, Filter } from "lucide-react";
import {
  SKILL_ROOT_LABELS,
  SYNC_STATUS_META,
  DATE_RANGE_OPTIONS,
  SIZE_BRACKET_OPTIONS,
  STEP_RANGE_OPTIONS,
  HIERARCHY_OPTIONS,
  DEFAULT_INVENTORY_FILTERS,
  normalizeInventoryItems,
  filterNormalizedItems,
  sortNormalizedItems,
  groupNormalizedItems,
} from "./syncFilterUtils.js";

export { SKILL_ROOT_LABELS };

const GROUP_BY_LABELS = {
  status: "Sync Status",
  entityType: "Entity Type",
  project: "Project",
  none: "No Grouping",
};

const SORT_LABELS = {
  modified_desc: "Modified (Newest)",
  modified_asc: "Modified (Oldest)",
  size_desc: "Size (Largest)",
  size_asc: "Size (Smallest)",
  name_asc: "Name (A–Z)",
  name_desc: "Name (Z–A)",
  status: "Sync Status",
  steps_desc: "Steps (Highest)",
};

function SyncStatusBadge({ status }) {
  const meta = SYNC_STATUS_META[status] || SYNC_STATUS_META.never_backed_up;
  return (
    <Badge
      variant="outline"
      className={cn(
        "text-[10px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap",
        meta.badgeClass,
      )}
    >
      {meta.badgeLabel}
    </Badge>
  );
}

const GroupHeaderRow = React.memo(function GroupHeaderRow({
  group,
  isCollapsed,
  allSelected,
  someSelected,
  onToggleCollapse,
  onToggleGroupSelect,
}) {
  const { openContextMenu } = useContextMenu();
  return (
    <div
      onContextMenu={(e) =>
        openContextMenu(
          e,
          [
            {
              id: `grp-sel-${group.id}`,
              label: allSelected
                ? `Deselect Group (${group.items.length})`
                : `Select Group (${group.items.length})`,
              icon: Check,
              variant: "accent",
              onSelect: () => onToggleGroupSelect(group),
            },
            {
              id: `grp-col-${group.id}`,
              label: isCollapsed ? "Expand Group" : "Collapse Group",
              icon: isCollapsed ? ChevronRight : ChevronDown,
              onSelect: () => onToggleCollapse(group.id),
            },
          ],
          { label: `${group.label} group menu` },
        )
      }
      className={cn(
        "flex items-center justify-between gap-2 px-3 py-2 border-y border-border-subtle/70 text-xs select-none",
        group.headerClass,
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Checkbox
          checked={allSelected ? true : someSelected ? "indeterminate" : false}
          onCheckedChange={() => onToggleGroupSelect(group)}
          aria-label={`Select group ${group.label}`}
        />
        <button
          type="button"
          onClick={() => onToggleCollapse(group.id)}
          className="flex items-center gap-2 font-semibold text-left cursor-pointer hover:opacity-80"
        >
          {isCollapsed ? (
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
          )}
          <span
            className={cn("h-2 w-2 rounded-full shrink-0", group.dotClass)}
          />
          <span className="truncate">{group.label}</span>
          <span className="inline-flex items-center justify-center rounded-full bg-card/80 border border-border-subtle px-2 py-0.2 text-[10px] font-mono text-text-main">
            {group.items.length}
          </span>
        </button>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 px-2 text-[11px] font-medium hover:bg-card/70"
        onClick={() => onToggleGroupSelect(group)}
      >
        {allSelected
          ? "Deselect Group"
          : `Select Group (${group.items.length})`}
      </Button>
    </div>
  );
});

const InventoryTableRow = React.memo(function InventoryTableRow({
  item,
  isSelected,
  density,
  visibleCols,
  onToggleItem,
  onFilterProject,
}) {
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const isCompact = density === "compact";
  const ariaPrefix =
    item.entityType === "chat"
      ? "Select chat"
      : item.entityType === "artifact"
        ? "Select artifact"
        : "Select skill";

  return (
    <div
      onClick={(e) => {
        if (e.target.closest('button, [role="checkbox"]')) return;
        onToggleItem(item);
      }}
      onContextMenu={(e) =>
        openContextMenu(
          e,
          [
            {
              id: `inv-toggle-${item.entityKey}`,
              label: isSelected ? "Deselect Item" : "Select Item for Backup",
              icon: Check,
              variant: "accent",
              onSelect: () => onToggleItem(item),
            },
            item.projectName &&
              onFilterProject && {
                id: `inv-proj-${item.entityKey}`,
                label: `Filter by Project: ${item.projectName}`,
                icon: Filter,
                onSelect: () => onFilterProject(item.projectName),
              },
            { type: "separator" },
            {
              id: `inv-copy-key-${item.entityKey}`,
              label: "Copy Entity Key",
              icon: Copy,
              onSelect: async () => {
                try {
                  await navigator.clipboard?.writeText?.(item.entityKey);
                  showSuccess("Entity key copied", item.entityKey);
                } catch {
                  // Ignore clipboard errors
                }
              },
            },
          ],
          { label: "Inventory item menu" },
        )
      }
      className={cn(
        "grid grid-cols-12 items-center gap-2 px-3 border-b border-border-subtle/60 hover:bg-surface-hover/55 transition-colors cursor-pointer text-xs",
        isCompact ? "py-1.5" : "py-2.5",
        isSelected &&
          "bg-accent-blue-surface/35 hover:bg-accent-blue-surface/45",
      )}
    >
      {/* Checkbox + Key + Title */}
      <div className="col-span-12 sm:col-span-5 flex items-center gap-2.5 min-w-0">
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onToggleItem(item)}
          aria-label={`${ariaPrefix} ${item.title}`}
        />
        <span className="hidden md:inline-block shrink-0 font-mono text-[10px] text-accent-blue bg-accent-blue-surface/65 border border-accent-blue-border rounded px-1.5 py-0.5">
          {item.shortKey}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-text-main truncate">
            {item.title}
            {item.isSymlink ? " (symlink)" : ""}
          </p>
          {!isCompact && (
            <p className="text-[11px] text-text-muted truncate">
              {item.subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Sync Status Badge */}
      <div className="col-span-4 sm:col-span-2 flex items-center">
        <SyncStatusBadge status={item.syncStatus} />
      </div>

      {/* Workspace / Project */}
      {visibleCols.project && (
        <div className="hidden sm:flex sm:col-span-2 items-center min-w-0">
          {item.projectName ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-accent-blue-border bg-accent-blue-surface/65 px-2 py-0.5 text-[11px] text-accent-blue font-medium truncate max-w-full">
              <FolderGit2 className="h-3 w-3 text-accent-blue shrink-0" />
              <span className="truncate">{item.projectName}</span>
            </span>
          ) : (
            <span className="text-[11px] text-text-muted truncate">
              {item.entityType === "skill"
                ? SKILL_ROOT_LABELS[item.sourceRoot] || item.sourceRoot
                : "Global"}
            </span>
          )}
        </div>
      )}

      {/* Modified Date */}
      {visibleCols.modified && (
        <div
          className="hidden md:flex md:col-span-1 items-center text-[11px] text-text-muted truncate"
          title={item.modifiedAt ? formatDate(item.modifiedAt) : ""}
        >
          {item.modifiedAt ? formatRelativeTime(item.modifiedAt) : "—"}
        </div>
      )}

      {/* Size & Meta */}
      <div className="col-span-8 sm:col-span-2 flex items-center justify-end gap-2 shrink-0">
        {visibleCols.meta && (
          <Badge
            variant="outline"
            className="text-[10px] font-mono uppercase px-1.5 py-0"
          >
            {item.entityType === "chat"
              ? item.source
              : item.entityType === "artifact"
                ? item.category || "file"
                : `${item.raw?.fileCount ?? 0}f`}
          </Badge>
        )}
        {visibleCols.size && (
          <span className="font-mono text-[11px] text-text-muted w-16 text-right">
            {formatFileSize(item.bytes)}
          </span>
        )}
      </div>
    </div>
  );
});

export function SelectiveBackupPicker({
  inventory,
  isLoading,
  isError = false,
  error = null,
  onRetry = null,
  selectedChats,
  selectedArtifacts,
  selectedSkills,
  includeSubagents,
  initialPreset = null,
  onIncludeSubagentsChange,
  onChangeChats,
  onChangeArtifacts,
  onChangeSkills,
  onStartBackup,
  isStarting,
  disabled,
}) {
  const { openContextMenu } = useContextMenu();
  const [activeTab, setActiveTab] = React.useState("all");
  const [filters, setFilters] = React.useState(DEFAULT_INVENTORY_FILTERS);
  const [groupBy, setGroupBy] = React.useState("status");
  const [sortBy, setSortBy] = React.useState("modified_desc");
  const [density, setDensity] = React.useState("comfortable");
  const [visibleCols, setVisibleCols] = React.useState({
    project: true,
    modified: true,
    size: true,
    meta: true,
  });
  const [filterPanelOpen, setFilterPanelOpen] = React.useState(false);
  const [projectFacetSearch, setProjectFacetSearch] = React.useState("");
  const [collapsedGroups, setCollapsedGroups] = React.useState({});

  React.useEffect(() => {
    if (!initialPreset?.id) return;
    if (initialPreset.id === "needs_backup") {
      setFilters({
        ...DEFAULT_INVENTORY_FILTERS,
        statuses: ["never_backed_up", "modified"],
      });
    } else if (initialPreset.id === "modified_only") {
      setFilters({ ...DEFAULT_INVENTORY_FILTERS, statuses: ["modified"] });
    } else if (initialPreset.id === "past_7d") {
      setFilters({ ...DEFAULT_INVENTORY_FILTERS, dateRange: "7d" });
    } else if (initialPreset.id === "large") {
      setFilters({ ...DEFAULT_INVENTORY_FILTERS, sizeBracket: "gt_1mb" });
    }
  }, [initialPreset]);

  const normalized = React.useMemo(
    () => normalizeInventoryItems(inventory),
    [inventory],
  );

  const projectOptions = React.useMemo(() => {
    const set = new Set();
    for (const item of normalized.all) {
      if (item.projectName) set.add(item.projectName);
    }
    return Array.from(set).sort();
  }, [normalized.all]);

  const categoryOptions = React.useMemo(() => {
    const set = new Set();
    for (const art of normalized.artifacts) {
      if (art.category) set.add(art.category);
    }
    return Array.from(set).sort();
  }, [normalized.artifacts]);

  const deferredSearchQuery = React.useDeferredValue(filters.searchQuery);
  const deferredFilters = React.useMemo(
    () =>
      deferredSearchQuery === filters.searchQuery
        ? filters
        : { ...filters, searchQuery: deferredSearchQuery },
    [filters, deferredSearchQuery],
  );

  const filteredItems = React.useMemo(
    () =>
      filterNormalizedItems(
        normalized.all,
        activeTab,
        deferredFilters,
        includeSubagents,
      ),
    [normalized.all, activeTab, deferredFilters, includeSubagents],
  );

  const sortedItems = React.useMemo(
    () => sortNormalizedItems(filteredItems, sortBy),
    [filteredItems, sortBy],
  );

  const groups = React.useMemo(
    () => groupNormalizedItems(sortedItems, groupBy),
    [sortedItems, groupBy],
  );

  const flatRows = React.useMemo(() => {
    const rows = [];
    for (const group of groups) {
      rows.push({ kind: "group", id: `grp:${group.id}`, group });
      if (!collapsedGroups[group.id]) {
        for (const item of group.items) {
          rows.push({
            kind: "item",
            id: `row:${item.entityType}:${item.entityKey}`,
            item,
          });
        }
      }
    }
    return rows;
  }, [groups, collapsedGroups]);

  const scrollRef = React.useRef(null);
  const virtualizer = useVirtualizer({
    count: flatRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (idx) =>
      flatRows[idx]?.kind === "group" ? 38 : density === "compact" ? 38 : 54,
    overscan: 8,
    initialRect: { width: 920, height: 420 },
  });

  const isItemSelected = React.useCallback(
    (item) => {
      if (item.entityType === "chat") return selectedChats.has(item.entityKey);
      if (item.entityType === "artifact")
        return selectedArtifacts.has(item.entityKey);
      return selectedSkills.has(item.entityKey);
    },
    [selectedChats, selectedArtifacts, selectedSkills],
  );

  const toggleItem = React.useCallback(
    (item) => {
      if (item.entityType === "chat") {
        const next = new Set(selectedChats);
        if (next.has(item.entityKey)) next.delete(item.entityKey);
        else next.add(item.entityKey);
        onChangeChats(next);
      } else if (item.entityType === "artifact") {
        const next = new Set(selectedArtifacts);
        if (next.has(item.entityKey)) next.delete(item.entityKey);
        else next.add(item.entityKey);
        onChangeArtifacts(next);
      } else {
        const next = new Set(selectedSkills);
        if (next.has(item.entityKey)) next.delete(item.entityKey);
        else next.add(item.entityKey);
        onChangeSkills(next);
      }
    },
    [
      selectedChats,
      selectedArtifacts,
      selectedSkills,
      onChangeChats,
      onChangeArtifacts,
      onChangeSkills,
    ],
  );

  const handleToggleCollapse = React.useCallback((groupId) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }, []);

  const handleToggleGroupSelect = React.useCallback(
    (group) => {
      const nextChats = new Set(selectedChats);
      const nextArts = new Set(selectedArtifacts);
      const nextSkills = new Set(selectedSkills);

      const allSelected = group.items.every((item) => isItemSelected(item));
      for (const item of group.items) {
        const target =
          item.entityType === "chat"
            ? nextChats
            : item.entityType === "artifact"
              ? nextArts
              : nextSkills;
        if (allSelected) target.delete(item.entityKey);
        else target.add(item.entityKey);
      }
      onChangeChats(nextChats);
      onChangeArtifacts(nextArts);
      onChangeSkills(nextSkills);
    },
    [
      selectedChats,
      selectedArtifacts,
      selectedSkills,
      isItemSelected,
      onChangeChats,
      onChangeArtifacts,
      onChangeSkills,
    ],
  );

  function handleSelectAll() {
    onChangeChats(new Set(normalized.chats.map((c) => c.entityKey)));
    onChangeArtifacts(new Set(normalized.artifacts.map((a) => a.entityKey)));
    onChangeSkills(new Set(normalized.skills.map((s) => s.entityKey)));
  }

  function handleSelectMatching() {
    const nextChats = new Set(selectedChats);
    const nextArts = new Set(selectedArtifacts);
    const nextSkills = new Set(selectedSkills);
    for (const item of filteredItems) {
      if (item.entityType === "chat") nextChats.add(item.entityKey);
      else if (item.entityType === "artifact") nextArts.add(item.entityKey);
      else nextSkills.add(item.entityKey);
    }
    onChangeChats(nextChats);
    onChangeArtifacts(nextArts);
    onChangeSkills(nextSkills);
  }

  function handleSelectByProject() {
    if (filters.projects.length === 0) return;
    const projectSet = new Set(filters.projects);
    const nextChats = new Set(selectedChats);
    const nextArts = new Set(selectedArtifacts);
    for (const c of normalized.chats) {
      if (projectSet.has(c.projectName || "__none__"))
        nextChats.add(c.entityKey);
    }
    for (const a of normalized.artifacts) {
      if (projectSet.has(a.projectName || "__none__"))
        nextArts.add(a.entityKey);
    }
    onChangeChats(nextChats);
    onChangeArtifacts(nextArts);
  }

  function handleClear() {
    onChangeChats(new Set());
    onChangeArtifacts(new Set());
    onChangeSkills(new Set());
  }

  function toggleArrayFilter(key, value) {
    setFilters((prev) => {
      const list = prev[key];
      const next = list.includes(value)
        ? list.filter((v) => v !== value)
        : [...list, value];
      return { ...prev, [key]: next };
    });
  }

  function togglePreset(presetId) {
    if (presetId === "needs_backup") {
      const active =
        filters.statuses.length === 2 &&
        filters.statuses.includes("never_backed_up") &&
        filters.statuses.includes("modified");
      setFilters((p) => ({
        ...p,
        statuses: active ? [] : ["never_backed_up", "modified"],
      }));
    } else if (presetId === "modified_only") {
      const active =
        filters.statuses.length === 1 && filters.statuses[0] === "modified";
      setFilters((p) => ({ ...p, statuses: active ? [] : ["modified"] }));
    } else if (presetId === "past_7d") {
      setFilters((p) => ({
        ...p,
        dateRange: p.dateRange === "7d" ? "all" : "7d",
      }));
    } else if (presetId === "large") {
      setFilters((p) => ({
        ...p,
        sizeBracket: p.sizeBracket === "gt_1mb" ? "all" : "gt_1mb",
      }));
    } else if (presetId === "root_only") {
      setFilters((p) => ({
        ...p,
        hierarchy: p.hierarchy === "root_only" ? "all" : "root_only",
      }));
    }
  }

  const activeFilterCount =
    filters.statuses.length +
    filters.projects.length +
    filters.sources.length +
    filters.categories.length +
    filters.skillRoots.length +
    (filters.dateRange !== "all" ? 1 : 0) +
    (filters.sizeBracket !== "all" ? 1 : 0) +
    (filters.stepRange !== "all" ? 1 : 0) +
    (filters.hierarchy !== "all" ? 1 : 0) +
    (filters.symlinksOnly ? 1 : 0);

  const hasAnyFilterOrSearch =
    activeFilterCount > 0 || Boolean(filters.searchQuery.trim());

  const estimatedBytes = React.useMemo(() => {
    let total = 0;
    for (const c of normalized.chats) {
      if (selectedChats.has(c.entityKey)) total += c.bytes;
    }
    for (const a of normalized.artifacts) {
      if (selectedArtifacts.has(a.entityKey)) total += a.bytes;
    }
    for (const s of normalized.skills) {
      if (selectedSkills.has(s.entityKey)) total += s.bytes;
    }
    return total;
  }, [normalized, selectedChats, selectedArtifacts, selectedSkills]);

  const totalSelected =
    selectedChats.size + selectedArtifacts.size + selectedSkills.size;
  const chatPlural = selectedChats.size === 1 ? "chat" : "chats";
  const artPlural = selectedArtifacts.size === 1 ? "artifact" : "artifacts";
  const skillPlural = selectedSkills.size === 1 ? "skill" : "skills";

  const visibleProjectOptions = React.useMemo(() => {
    const pq = projectFacetSearch.trim().toLowerCase();
    return pq
      ? projectOptions.filter((p) => p.toLowerCase().includes(pq))
      : projectOptions;
  }, [projectOptions, projectFacetSearch]);

  const virtualItems = virtualizer.getVirtualItems();
  const useFallbackWindow = flatRows.length > 0 && virtualItems.length === 0;

  return (
    <div className="space-y-3">
      {/* Row 1: Entity Scope Tabs & Smart Preset Pills */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="h-9">
            <TabsTrigger value="all" className="gap-1.5 text-xs">
              <Layers className="h-3.5 w-3.5" />
              All Items ({normalized.all.length})
            </TabsTrigger>
            <TabsTrigger value="chats" className="gap-1.5 text-xs">
              <MessageSquare className="h-3.5 w-3.5" />
              Chats & Sessions ({normalized.chats.length})
            </TabsTrigger>
            <TabsTrigger value="artifacts" className="gap-1.5 text-xs">
              <FileText className="h-3.5 w-3.5" />
              Artifacts ({normalized.artifacts.length})
            </TabsTrigger>
            <TabsTrigger value="skills" className="gap-1.5 text-xs">
              <Sparkles className="h-3.5 w-3.5" />
              Skills ({normalized.skills.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Friendly 1-click Smart Filter Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            {
              id: "needs_backup",
              label: "Needs Backup",
              active:
                filters.statuses.length === 2 &&
                filters.statuses.includes("never_backed_up") &&
                filters.statuses.includes("modified"),
            },
            {
              id: "modified_only",
              label: "Modified Only",
              active:
                filters.statuses.length === 1 &&
                filters.statuses[0] === "modified",
            },
            {
              id: "past_7d",
              label: "Past 7 Days",
              active: filters.dateRange === "7d",
            },
            {
              id: "large",
              label: "Large (> 1 MB)",
              active: filters.sizeBracket === "gt_1mb",
            },
            {
              id: "root_only",
              label: "Root Sessions",
              active: filters.hierarchy === "root_only",
            },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => togglePreset(preset.id)}
              aria-pressed={preset.active}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                preset.active
                  ? "border-google-blue bg-gradient-to-r from-google-blue to-accent-blue text-white shadow-2xs"
                  : "border-accent-blue-border/80 bg-accent-blue-surface/40 text-accent-blue hover:bg-accent-blue-surface",
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 2: Unified Search + Group / Sort / View / Filter / Subagents + Bulk Bar */}
      <div
        onContextMenu={(e) =>
          openContextMenu(
            e,
            [
              {
                id: "picker-sel-all",
                label: "Select All Items",
                icon: Check,
                onSelect: handleSelectAll,
              },
              {
                id: "picker-sel-match",
                label: "Select Matching Filter",
                icon: Check,
                onSelect: handleSelectMatching,
              },
              {
                id: "picker-clear-sel",
                label: "Clear Selection",
                icon: X,
                onSelect: handleClear,
              },
              { type: "separator" },
              {
                id: "picker-group-sub",
                type: "submenu",
                label: "Group By",
                icon: Layers,
                items: Object.entries(GROUP_BY_LABELS).map(([key, label]) => ({
                  id: `picker-grp-${key}`,
                  label,
                  checked: groupBy === key,
                  onSelect: () => setGroupBy(key),
                })),
              },
              {
                id: "picker-sort-sub",
                type: "submenu",
                label: "Sort By",
                icon: ArrowUpDown,
                items: Object.entries(SORT_LABELS).map(([key, label]) => ({
                  id: `picker-sort-${key}`,
                  label,
                  checked: sortBy === key,
                  onSelect: () => setSortBy(key),
                })),
              },
              {
                id: "picker-density-toggle",
                label:
                  density === "compact"
                    ? "Switch to Comfortable Rows"
                    : "Switch to Compact Rows",
                icon: LayoutList,
                onSelect: () =>
                  setDensity((prev) =>
                    prev === "compact" ? "comfortable" : "compact",
                  ),
              },
              hasAnyFilterOrSearch && { type: "separator" },
              hasAnyFilterOrSearch && {
                id: "picker-reset-filters",
                label: "Reset All Filters",
                icon: RotateCcw,
                variant: "destructive",
                onSelect: () => setFilters(DEFAULT_INVENTORY_FILTERS),
              },
            ],
            { label: "Backup picker menu" },
          )
        }
        className="rounded-xl border border-accent-blue-border/85 bg-gradient-to-r from-white via-white to-accent-blue-surface/25 p-2.5 shadow-xs space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-accent-blue" />
            <Input
              value={filters.searchQuery}
              onChange={(e) =>
                setFilters((p) => ({ ...p, searchQuery: e.target.value }))
              }
              placeholder="Filter chats, artifacts, or skills..."
              className="pl-8 pr-7 h-9 text-xs bg-accent-blue-surface/20"
            />
            {filters.searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setFilters((p) => ({ ...p, searchQuery: "" }))}
                className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-main cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Group by */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1.5"
                >
                  <Layers className="h-3.5 w-3.5 text-text-muted" />
                  <span>Group: {GROUP_BY_LABELS[groupBy]}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel className="text-[11px]">
                  Group items by
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {Object.entries(GROUP_BY_LABELS).map(([key, label]) => (
                  <DropdownMenuItem
                    key={key}
                    onClick={() => setGroupBy(key)}
                    className="text-xs justify-between"
                  >
                    <span>{label}</span>
                    {groupBy === key && (
                      <Check className="h-3.5 w-3.5 text-accent-blue" />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Sort */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1.5"
                >
                  <ArrowUpDown className="h-3.5 w-3.5 text-text-muted" />
                  <span>Sort: {SORT_LABELS[sortBy]}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel className="text-[11px]">
                  Sort items by
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {Object.entries(SORT_LABELS).map(([key, label]) => (
                  <DropdownMenuItem
                    key={key}
                    onClick={() => setSortBy(key)}
                    className="text-xs justify-between"
                  >
                    <span>{label}</span>
                    {sortBy === key && (
                      <Check className="h-3.5 w-3.5 text-accent-blue" />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* View (Density & Columns) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1.5"
                >
                  <LayoutList className="h-3.5 w-3.5 text-text-muted" />
                  <span>View</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel className="text-[11px]">
                  Row Density
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => setDensity("comfortable")}
                  className="text-xs justify-between"
                >
                  <span>Comfortable</span>
                  {density === "comfortable" && (
                    <Check className="h-3.5 w-3.5 text-accent-blue" />
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setDensity("compact")}
                  className="text-xs justify-between"
                >
                  <span>Compact</span>
                  {density === "compact" && (
                    <Check className="h-3.5 w-3.5 text-accent-blue" />
                  )}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-[11px]">
                  Visible Columns
                </DropdownMenuLabel>
                <DropdownMenuCheckboxItem
                  checked={visibleCols.project}
                  onCheckedChange={(checked) =>
                    setVisibleCols((p) => ({ ...p, project: Boolean(checked) }))
                  }
                  className="text-xs"
                >
                  Workspace / Project
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleCols.modified}
                  onCheckedChange={(checked) =>
                    setVisibleCols((p) => ({
                      ...p,
                      modified: Boolean(checked),
                    }))
                  }
                  className="text-xs"
                >
                  Modified Date
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleCols.meta}
                  onCheckedChange={(checked) =>
                    setVisibleCols((p) => ({ ...p, meta: Boolean(checked) }))
                  }
                  className="text-xs"
                >
                  Source / Category Tag
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleCols.size}
                  onCheckedChange={(checked) =>
                    setVisibleCols((p) => ({ ...p, size: Boolean(checked) }))
                  }
                  className="text-xs"
                >
                  Size
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Extensive Filter Panel Toggle */}
            <Button
              type="button"
              size="sm"
              variant={
                filterPanelOpen || activeFilterCount > 0
                  ? "secondary"
                  : "outline"
              }
              onClick={() => setFilterPanelOpen((prev) => !prev)}
              aria-expanded={filterPanelOpen}
              className="h-8 text-xs gap-1.5"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent-blue px-1 text-[10px] font-semibold text-white">
                  {activeFilterCount}
                </span>
              )}
            </Button>
          </div>
        </div>

        {/* Subagents Toggle + Bulk Selection Actions Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border-subtle/60">
          <div className="flex items-center gap-2">
            <Switch
              id="include-subagents-switch"
              checked={includeSubagents}
              onCheckedChange={onIncludeSubagentsChange}
            />
            <label
              htmlFor="include-subagents-switch"
              className="text-xs text-text-muted cursor-pointer"
            >
              Include Child Subagents
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={handleSelectAll}
            >
              Select All
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={handleSelectMatching}
            >
              Select All Matching Filter
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={handleSelectByProject}
              disabled={filters.projects.length === 0}
            >
              Select by Project
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-[11px]"
              onClick={handleClear}
            >
              Clear
            </Button>
          </div>
        </div>

        {/* Expandable Friendly Multi-Facet Filter Builder */}
        {filterPanelOpen && (
          <div className="rounded-lg border border-border-subtle bg-canvas/70 p-3.5 space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* Facet 1: Sync Status */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                  Sync Status
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.values(SYNC_STATUS_META).map((st) => {
                    const active = filters.statuses.includes(st.id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => toggleArrayFilter("statuses", st.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] cursor-pointer transition-colors",
                          active
                            ? "border-accent-blue bg-accent-blue-surface text-accent-blue font-medium"
                            : "border-border-subtle bg-card text-text-main hover:bg-surface-hover",
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            st.dotClass,
                          )}
                        />
                        {st.badgeLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Facet 2: Workspaces / Projects */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                  Workspaces & Projects
                </p>
                {projectOptions.length > 5 && (
                  <Input
                    value={projectFacetSearch}
                    onChange={(e) => setProjectFacetSearch(e.target.value)}
                    placeholder="Find project..."
                    className="h-7 text-[11px] bg-card"
                  />
                )}
                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                  {visibleProjectOptions.map((proj) => {
                    const active = filters.projects.includes(proj);
                    return (
                      <button
                        key={proj}
                        type="button"
                        onClick={() => toggleArrayFilter("projects", proj)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] cursor-pointer transition-colors",
                          active
                            ? "border-accent-blue bg-accent-blue-surface text-accent-blue font-medium"
                            : "border-border-subtle bg-card text-text-main hover:bg-surface-hover",
                        )}
                      >
                        <FolderGit2 className="h-3 w-3 shrink-0" />
                        <span className="truncate max-w-[120px]">{proj}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => toggleArrayFilter("projects", "__none__")}
                    className={cn(
                      "inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] cursor-pointer transition-colors",
                      filters.projects.includes("__none__")
                        ? "border-accent-blue bg-accent-blue-surface text-accent-blue font-medium"
                        : "border-border-subtle bg-card text-text-muted hover:bg-surface-hover",
                    )}
                  >
                    Global / Unassigned
                  </button>
                </div>
              </div>

              {/* Facet 3: Source, Categories & Skills */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                  Source & Categories
                </p>
                <div className="flex flex-wrap gap-1">
                  {["cli", "ide"].map((src) => {
                    const active = filters.sources.includes(src);
                    return (
                      <button
                        key={src}
                        type="button"
                        onClick={() => toggleArrayFilter("sources", src)}
                        className={cn(
                          "rounded-md border px-2 py-0.5 text-[11px] font-mono uppercase cursor-pointer",
                          active
                            ? "border-accent-blue bg-accent-blue-surface text-accent-blue font-semibold"
                            : "border-border-subtle bg-card text-text-main hover:bg-surface-hover",
                        )}
                      >
                        {src}
                      </button>
                    );
                  })}
                  {categoryOptions.map((cat) => {
                    const active = filters.categories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleArrayFilter("categories", cat)}
                        className={cn(
                          "rounded-md border px-2 py-0.5 text-[11px] capitalize cursor-pointer",
                          active
                            ? "border-accent-blue bg-accent-blue-surface text-accent-blue font-medium"
                            : "border-border-subtle bg-card text-text-main hover:bg-surface-hover",
                        )}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  {Object.entries(SKILL_ROOT_LABELS).map(([key, label]) => {
                    const active = filters.skillRoots.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleArrayFilter("skillRoots", key)}
                        className={cn(
                          "rounded-md border px-2 py-0.5 text-[10px] font-mono cursor-pointer",
                          active
                            ? "border-accent-blue bg-accent-blue-surface text-accent-blue"
                            : "border-border-subtle bg-card text-text-muted hover:text-text-main",
                        )}
                      >
                        {label.replace("~/", "")}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      setFilters((p) => ({
                        ...p,
                        symlinksOnly: !p.symlinksOnly,
                      }))
                    }
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-[11px] cursor-pointer",
                      filters.symlinksOnly
                        ? "border-accent-blue bg-accent-blue-surface text-accent-blue font-medium"
                        : "border-border-subtle bg-card text-text-muted hover:text-text-main",
                    )}
                  >
                    Symlinks Only
                  </button>
                </div>
              </div>

              {/* Facet 4: Timeframe, Size & Steps */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                  Date, Size & Depth
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Filter by date range"
                    value={filters.dateRange}
                    onChange={(e) =>
                      setFilters((p) => ({ ...p, dateRange: e.target.value }))
                    }
                    className="h-7 rounded-md border border-border-subtle bg-card px-2 text-[11px] text-text-main"
                  >
                    {DATE_RANGE_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by size"
                    value={filters.sizeBracket}
                    onChange={(e) =>
                      setFilters((p) => ({ ...p, sizeBracket: e.target.value }))
                    }
                    className="h-7 rounded-md border border-border-subtle bg-card px-2 text-[11px] text-text-main"
                  >
                    {SIZE_BRACKET_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by steps"
                    value={filters.stepRange}
                    onChange={(e) =>
                      setFilters((p) => ({ ...p, stepRange: e.target.value }))
                    }
                    className="h-7 rounded-md border border-border-subtle bg-card px-2 text-[11px] text-text-main"
                  >
                    {STEP_RANGE_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by hierarchy"
                    value={filters.hierarchy}
                    onChange={(e) =>
                      setFilters((p) => ({ ...p, hierarchy: e.target.value }))
                    }
                    className="h-7 rounded-md border border-border-subtle bg-card px-2 text-[11px] text-text-main"
                  >
                    {HIERARCHY_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Removable Active Filter Chips */}
      {hasAnyFilterOrSearch && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {filters.statuses.map((s) => (
            <Badge
              key={`st:${s}`}
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal"
            >
              Status: {SYNC_STATUS_META[s]?.badgeLabel || s}
              <button
                type="button"
                onClick={() => toggleArrayFilter("statuses", s)}
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          {filters.projects.map((p) => (
            <Badge
              key={`pr:${p}`}
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal"
            >
              Project: {p === "__none__" ? "Global" : p}
              <button
                type="button"
                onClick={() => toggleArrayFilter("projects", p)}
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          {filters.sources.map((src) => (
            <Badge
              key={`sr:${src}`}
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal uppercase"
            >
              Source: {src}
              <button
                type="button"
                onClick={() => toggleArrayFilter("sources", src)}
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          {filters.categories.map((cat) => (
            <Badge
              key={`cat:${cat}`}
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal capitalize"
            >
              Category: {cat}
              <button
                type="button"
                onClick={() => toggleArrayFilter("categories", cat)}
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          {filters.skillRoots.map((rt) => (
            <Badge
              key={`rt:${rt}`}
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal font-mono"
            >
              Root: {rt}
              <button
                type="button"
                onClick={() => toggleArrayFilter("skillRoots", rt)}
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          {filters.dateRange !== "all" && (
            <Badge
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal"
            >
              Date:{" "}
              {
                DATE_RANGE_OPTIONS.find((d) => d.id === filters.dateRange)
                  ?.label
              }
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, dateRange: "all" }))}
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {filters.sizeBracket !== "all" && (
            <Badge
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal"
            >
              Size:{" "}
              {
                SIZE_BRACKET_OPTIONS.find((d) => d.id === filters.sizeBracket)
                  ?.label
              }
              <button
                type="button"
                onClick={() =>
                  setFilters((p) => ({ ...p, sizeBracket: "all" }))
                }
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {filters.stepRange !== "all" && (
            <Badge
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal"
            >
              Steps:{" "}
              {
                STEP_RANGE_OPTIONS.find((d) => d.id === filters.stepRange)
                  ?.label
              }
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, stepRange: "all" }))}
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {filters.hierarchy !== "all" && (
            <Badge
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal"
            >
              Hierarchy:{" "}
              {HIERARCHY_OPTIONS.find((d) => d.id === filters.hierarchy)?.label}
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, hierarchy: "all" }))}
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {filters.symlinksOnly && (
            <Badge
              variant="secondary"
              className="gap-1 px-2 py-0.5 font-normal"
            >
              Symlinks Only
              <button
                type="button"
                onClick={() =>
                  setFilters((p) => ({ ...p, symlinksOnly: false }))
                }
                className="hover:text-presence-destructive cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px] text-text-muted hover:text-text-main gap-1"
            onClick={() => setFilters(DEFAULT_INVENTORY_FILTERS)}
          >
            <RotateCcw className="h-3 w-3" />
            Reset Filters
          </Button>
        </div>
      )}

      {/* Row 3: Dribbble-Inspired Grouped Inventory Table */}
      <div className="rounded-xl border border-accent-blue-border/85 bg-card shadow-xs overflow-hidden">
        {/* Table Column Headers */}
        <div className="grid grid-cols-12 items-center gap-2 px-3 py-2 bg-gradient-to-r from-accent-blue-surface/55 via-accent-purple-surface/25 to-white border-b border-accent-blue-border/75 text-[11px] font-semibold text-accent-blue uppercase tracking-wider">
          <div className="col-span-12 sm:col-span-5">Item</div>
          <div className="col-span-4 sm:col-span-2">Status</div>
          {visibleCols.project && (
            <div className="hidden sm:block sm:col-span-2">Workspace</div>
          )}
          {visibleCols.modified && (
            <div className="hidden md:block md:col-span-1">Modified</div>
          )}
          <div className="col-span-8 sm:col-span-2 text-right">
            {visibleCols.size || visibleCols.meta ? "Details" : ""}
          </div>
        </div>

        {/* Scrollable Virtualized Body */}
        <div ref={scrollRef} className="max-h-[440px] overflow-y-auto">
          {isLoading ? (
            <div
              className="divide-y divide-border-subtle/60"
              role="status"
              aria-label="Loading workspace inventory"
            >
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 items-center gap-2 px-4 py-3"
                >
                  <div className="col-span-1 flex justify-center">
                    <Skeleton className="h-4 w-4 rounded" />
                  </div>
                  <div className="col-span-6 sm:col-span-5 space-y-1.5">
                    <Skeleton className="h-3.5 w-3/4 rounded" />
                    <Skeleton className="h-3 w-1/2 rounded" />
                  </div>
                  <div className="hidden sm:block sm:col-span-2">
                    <Skeleton className="h-4 w-20 rounded" />
                  </div>
                  <div className="hidden md:block md:col-span-1">
                    <Skeleton className="h-3.5 w-12 rounded" />
                  </div>
                  <div className="col-span-5 sm:col-span-3 md:col-span-3 flex justify-end gap-1.5">
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : isError ? (
            <div className="p-8 text-center space-y-2.5" role="alert">
              <AlertCircle className="h-6 w-6 text-presence-destructive mx-auto" />
              <p className="text-xs font-medium text-text-main">
                Failed to load workspace inventory
              </p>
              <p className="text-[11px] text-text-muted max-w-md mx-auto">
                {error?.message ||
                  "An error occurred while scanning workspace items."}
              </p>
              {onRetry && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5"
                  onClick={onRetry}
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </Button>
              )}
            </div>
          ) : flatRows.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-xs font-medium text-text-main">
                No matching items found.
              </p>
              {hasAnyFilterOrSearch && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => setFilters(DEFAULT_INVENTORY_FILTERS)}
                >
                  Clear All Filters
                </Button>
              )}
            </div>
          ) : useFallbackWindow ? (
            <div>
              {flatRows
                .slice(0, 12)
                .map((row) =>
                  row.kind === "group" ? (
                    <GroupHeaderRow
                      key={row.id}
                      group={row.group}
                      isCollapsed={Boolean(collapsedGroups[row.group.id])}
                      allSelected={
                        row.group.items.length > 0 &&
                        row.group.items.every(isItemSelected)
                      }
                      someSelected={
                        row.group.items.some(isItemSelected) &&
                        !row.group.items.every(isItemSelected)
                      }
                      onToggleCollapse={handleToggleCollapse}
                      onToggleGroupSelect={handleToggleGroupSelect}
                    />
                  ) : (
                    <InventoryTableRow
                      key={row.id}
                      item={row.item}
                      isSelected={isItemSelected(row.item)}
                      density={density}
                      visibleCols={visibleCols}
                      onToggleItem={toggleItem}
                      onFilterProject={(proj) =>
                        setFilters((p) =>
                          p.projects.includes(proj)
                            ? p
                            : { ...p, projects: [...p.projects, proj] },
                        )
                      }
                    />
                  ),
                )}
            </div>
          ) : (
            <div
              style={{
                height: `${virtualizer.getTotalSize()}px`,
                width: "100%",
                position: "relative",
              }}
            >
              {virtualItems.map((virtualRow) => {
                const row = flatRows[virtualRow.index];
                if (!row) return null;
                return (
                  <div
                    key={row.id}
                    ref={virtualizer.measureElement}
                    data-index={virtualRow.index}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    {row.kind === "group" ? (
                      <GroupHeaderRow
                        group={row.group}
                        isCollapsed={Boolean(collapsedGroups[row.group.id])}
                        allSelected={
                          row.group.items.length > 0 &&
                          row.group.items.every(isItemSelected)
                        }
                        someSelected={
                          row.group.items.some(isItemSelected) &&
                          !row.group.items.every(isItemSelected)
                        }
                        onToggleCollapse={handleToggleCollapse}
                        onToggleGroupSelect={handleToggleGroupSelect}
                      />
                    ) : (
                      <InventoryTableRow
                        item={row.item}
                        isSelected={isItemSelected(row.item)}
                        density={density}
                        visibleCols={visibleCols}
                        onToggleItem={toggleItem}
                        onFilterProject={(proj) =>
                          setFilters((p) =>
                            p.projects.includes(proj)
                              ? p
                              : { ...p, projects: [...p.projects, proj] },
                          )
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sticky Selection Bar */}
      <div className="sticky bottom-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-blue-border/90 bg-gradient-to-r from-white/95 via-white/95 to-accent-blue-surface/50 backdrop-blur px-4 py-3 shadow-[0_6px_20px_-6px_rgba(26,115,232,0.2)]">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <p className="font-medium text-text-main">
            {selectedChats.size} {chatPlural} · {selectedArtifacts.size}{" "}
            {artPlural} · {selectedSkills.size} {skillPlural} · Estimated ~
            {formatFileSize(estimatedBytes)}
          </p>
          <span className="text-[11px] text-text-muted font-mono">
            Showing {filteredItems.length} of {normalized.all.length}
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={onStartBackup}
          disabled={disabled || isStarting || totalSelected === 0}
        >
          {isStarting ? "Starting..." : "Start Backup"}
        </Button>
      </div>
    </div>
  );
}
