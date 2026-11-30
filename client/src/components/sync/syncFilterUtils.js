/**
 * Filtering, sorting, and grouping helpers for the Cloud Sync workspace.
 */

export const SKILL_ROOT_LABELS = {
  "config-skills": "~/.gemini/config/skills",
  "agents-skills": "~/.agents/skills",
  "ide-skills": "~/.gemini/antigravity/skills",
  skills: "~/.gemini/skills",
};

export const SYNC_STATUS_META = {
  never_backed_up: {
    id: "never_backed_up",
    label: "Never Backed Up",
    badgeLabel: "Never backed up",
    order: 0,
    dotClass: "bg-accent-blue",
    headerClass:
      "bg-accent-blue-surface/65 border-accent-blue-border/80 text-accent-blue",
    badgeClass:
      "border-accent-blue-border bg-accent-blue-surface/60 text-accent-blue",
  },
  modified: {
    id: "modified",
    label: "Modified",
    badgeLabel: "Modified",
    order: 1,
    dotClass: "bg-presence-warning",
    headerClass:
      "bg-presence-warning-surface/75 border-presence-warning-border text-presence-warning",
    badgeClass:
      "border-presence-warning-border bg-presence-warning-surface/70 text-presence-warning",
  },
  backed_up: {
    id: "backed_up",
    label: "Backed Up",
    badgeLabel: "Backed up",
    order: 2,
    dotClass: "bg-presence-active",
    headerClass:
      "bg-presence-active-surface/70 border-presence-active-border text-presence-active",
    badgeClass:
      "border-presence-active-border bg-presence-active-surface/65 text-presence-active",
  },
};

export const ENTITY_GROUP_META = {
  chat: {
    id: "chat",
    label: "Chats & Sessions",
    dotClass: "bg-accent-blue",
    headerClass:
      "bg-accent-blue-surface/55 border-accent-blue-border/75 text-text-main",
  },
  artifact: {
    id: "artifact",
    label: "Artifacts",
    dotClass: "bg-accent-purple",
    headerClass:
      "bg-accent-purple-surface/55 border-accent-purple-border/75 text-text-main",
  },
  skill: {
    id: "skill",
    label: "Skills",
    dotClass: "bg-presence-active",
    headerClass:
      "bg-presence-active-surface/55 border-presence-active-border/75 text-text-main",
  },
};

export const DATE_RANGE_OPTIONS = [
  { id: "all", label: "Any Time" },
  { id: "24h", label: "Last 24 hours" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
  { id: "older_30d", label: "Older than 30 days" },
];

export const SIZE_BRACKET_OPTIONS = [
  { id: "all", label: "Any Size" },
  { id: "lt_100kb", label: "< 100 KB" },
  { id: "100kb_1mb", label: "100 KB – 1 MB" },
  { id: "1mb_10mb", label: "1 MB – 10 MB" },
  { id: "gt_10mb", label: "> 10 MB" },
  { id: "gt_1mb", label: "> 1 MB" },
];

export const STEP_RANGE_OPTIONS = [
  { id: "all", label: "Any Steps" },
  { id: "short", label: "Short (<= 10)" },
  { id: "medium", label: "Medium (11–50)" },
  { id: "long", label: "Deep (> 50)" },
];

export const HIERARCHY_OPTIONS = [
  { id: "all", label: "All Sessions" },
  { id: "root_only", label: "Root Sessions Only" },
  { id: "has_subagents", label: "Has Subagents" },
  { id: "subagents_only", label: "Subagents Only" },
];

export const DEFAULT_INVENTORY_FILTERS = {
  searchQuery: "",
  statuses: [],
  projects: [],
  sources: [],
  categories: [],
  skillRoots: [],
  dateRange: "all",
  sizeBracket: "all",
  stepRange: "all",
  hierarchy: "all",
  symlinksOnly: false,
};

export function normalizeInventoryItems(inventory) {
  const chats = (inventory?.chats || []).map((c) => ({
    entityType: "chat",
    entityKey: c.entityKey,
    shortKey: c.source
      ? `${c.source.toUpperCase()}·${String(c.conversationId || "").slice(0, 5)}`
      : String(c.conversationId || "").slice(0, 8),
    title: c.title || c.conversationId,
    subtitle: `${c.stepCount ?? 0} steps${c.subagentCount > 0 ? ` · ${c.subagentCount} subagents` : ""}`,
    projectName: c.projectName || "",
    source: c.source || "cli",
    category: "",
    sourceRoot: "",
    isSymlink: false,
    stepCount: Number(c.stepCount || 0),
    subagentCount: Number(c.subagentCount || 0),
    parentConversationId: c.parentConversationId || "",
    nestingDepth: Number(c.nestingDepth || 0),
    bytes: Number(c.estimatedBytes || 0),
    modifiedAt: c.lastModifiedTime || "",
    modifiedMs: c.lastModifiedTime ? Date.parse(c.lastModifiedTime) || 0 : 0,
    syncStatus: c.syncStatus || "never_backed_up",
    raw: c,
  }));

  const chatProjectMap = new Map();
  for (const c of chats) {
    if (c.raw?.conversationId && c.projectName) {
      chatProjectMap.set(
        `${c.raw.appDataDir || "antigravity-cli"}:${c.raw.conversationId}`,
        c.projectName,
      );
    }
  }

  const artifacts = (inventory?.artifacts || []).map((a) => {
    const resolvedProject =
      a.projectName ||
      chatProjectMap.get(
        `${a.appDataDir || "antigravity-cli"}:${a.conversationId}`,
      ) ||
      "";
    return {
      entityType: "artifact",
      entityKey: a.entityKey,
      shortKey: `ART·${String(a.category || "doc")
        .slice(0, 4)
        .toUpperCase()}`,
      title: a.name || a.relativePath,
      subtitle: `${a.conversationTitle || a.conversationId} · ${a.relativePath}`,
      projectName: resolvedProject,
      source: a.appDataDir === "antigravity" ? "ide" : "cli",
      category: a.category || "document",
      sourceRoot: "",
      isSymlink: false,
      stepCount: 0,
      subagentCount: 0,
      parentConversationId: "",
      nestingDepth: 0,
      bytes: Number(a.size || 0),
      modifiedAt: a.modifiedAt || "",
      modifiedMs: a.modifiedAt ? Date.parse(a.modifiedAt) || 0 : 0,
      syncStatus: a.syncStatus || "never_backed_up",
      raw: a,
    };
  });

  const skills = (inventory?.skills || []).map((s) => ({
    entityType: "skill",
    entityKey: s.entityKey,
    shortKey: s.isSymlink ? "SKL·LNK" : "SKILL",
    title: s.name || s.slug,
    subtitle: `${SKILL_ROOT_LABELS[s.sourceRoot] || s.sourceRoot} · ${s.fileCount ?? 0} files`,
    projectName: "",
    source: "",
    category: "",
    sourceRoot: s.sourceRoot || "skills",
    isSymlink: Boolean(s.isSymlink),
    stepCount: 0,
    subagentCount: 0,
    parentConversationId: "",
    nestingDepth: 0,
    bytes: Number(s.size || 0),
    modifiedAt: s.modifiedAt || "",
    modifiedMs: s.modifiedAt ? Date.parse(s.modifiedAt) || 0 : 0,
    syncStatus: s.syncStatus || "never_backed_up",
    raw: s,
  }));

  return { chats, artifacts, skills, all: [...chats, ...artifacts, ...skills] };
}

function matchesDateRange(isoDate, range, nowMs) {
  if (range === "all") return true;
  if (!isoDate) return false;
  const ms = Date.parse(isoDate);
  if (Number.isNaN(ms)) return false;

  const dayMs = 86400 * 1000;
  if (range === "24h") return ms >= nowMs - dayMs;
  if (range === "7d") return ms >= nowMs - 7 * dayMs;
  if (range === "30d") return ms >= nowMs - 30 * dayMs;
  if (range === "90d") return ms >= nowMs - 90 * dayMs;
  if (range === "older_30d") return ms < nowMs - 30 * dayMs;
  return true;
}

function matchesSizeBracket(bytes, bracket) {
  if (bracket === "all") return true;
  const kb = 1024;
  const mb = 1024 * 1024;
  if (bracket === "lt_100kb") return bytes < 100 * kb;
  if (bracket === "100kb_1mb") return bytes >= 100 * kb && bytes <= mb;
  if (bracket === "1mb_10mb") return bytes > mb && bytes <= 10 * mb;
  if (bracket === "gt_10mb") return bytes > 10 * mb;
  if (bracket === "gt_1mb") return bytes >= mb;
  return true;
}

export function filterNormalizedItems(
  items,
  activeTab,
  filters,
  includeSubagents = true,
) {
  const q = filters.searchQuery.trim().toLowerCase();
  const nowMs = Date.now();
  const statusSet = new Set(filters.statuses);
  const projectSet = new Set(filters.projects);
  const sourceSet = new Set(filters.sources);
  const categorySet = new Set(filters.categories);
  const skillRootSet = new Set(filters.skillRoots);

  return items.filter((item) => {
    if (activeTab === "chats" && item.entityType !== "chat") return false;
    if (activeTab === "artifacts" && item.entityType !== "artifact")
      return false;
    if (activeTab === "skills" && item.entityType !== "skill") return false;

    if (
      !includeSubagents &&
      item.entityType === "chat" &&
      (item.parentConversationId || item.nestingDepth > 0)
    ) {
      return false;
    }

    if (q) {
      const hay =
        `${item.title} ${item.subtitle} ${item.projectName} ${item.entityKey} ${item.raw?.description || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (statusSet.size > 0 && !statusSet.has(item.syncStatus)) {
      return false;
    }

    if (projectSet.size > 0) {
      const projKey = item.projectName || "__none__";
      if (!projectSet.has(projKey)) return false;
    }

    if (sourceSet.size > 0) {
      if (!item.source || !sourceSet.has(item.source)) return false;
    }

    if (categorySet.size > 0) {
      if (item.entityType !== "artifact" || !categorySet.has(item.category))
        return false;
    }

    if (skillRootSet.size > 0) {
      if (item.entityType !== "skill" || !skillRootSet.has(item.sourceRoot))
        return false;
    }

    if (filters.symlinksOnly && !item.isSymlink) {
      return false;
    }

    if (!matchesDateRange(item.modifiedAt, filters.dateRange, nowMs)) {
      return false;
    }

    if (!matchesSizeBracket(item.bytes, filters.sizeBracket)) {
      return false;
    }

    if (filters.stepRange !== "all") {
      if (item.entityType !== "chat") return false;
      if (filters.stepRange === "short" && item.stepCount > 10) return false;
      if (
        filters.stepRange === "medium" &&
        (item.stepCount <= 10 || item.stepCount > 50)
      )
        return false;
      if (filters.stepRange === "long" && item.stepCount <= 50) return false;
    }

    if (filters.hierarchy !== "all") {
      if (item.entityType !== "chat") return false;
      if (
        filters.hierarchy === "root_only" &&
        (item.parentConversationId || item.nestingDepth > 0)
      )
        return false;
      if (filters.hierarchy === "has_subagents" && item.subagentCount <= 0)
        return false;
      if (
        filters.hierarchy === "subagents_only" &&
        !item.parentConversationId &&
        item.nestingDepth === 0
      )
        return false;
    }

    return true;
  });
}

export function sortNormalizedItems(items, sortBy = "modified_desc") {
  const copy = [...items];
  const getMs = (item) =>
    typeof item.modifiedMs === "number"
      ? item.modifiedMs
      : item.modifiedAt
        ? Date.parse(item.modifiedAt) || 0
        : 0;
  copy.sort((a, b) => {
    switch (sortBy) {
      case "modified_asc":
        return getMs(a) - getMs(b);
      case "size_desc":
        return b.bytes - a.bytes;
      case "size_asc":
        return a.bytes - b.bytes;
      case "name_asc":
        return String(a.title || "").localeCompare(String(b.title || ""));
      case "name_desc":
        return String(b.title || "").localeCompare(String(a.title || ""));
      case "steps_desc":
        return b.stepCount - a.stepCount;
      case "status": {
        const orderA = SYNC_STATUS_META[a.syncStatus]?.order ?? 99;
        const orderB = SYNC_STATUS_META[b.syncStatus]?.order ?? 99;
        if (orderA !== orderB) return orderA - orderB;
        return getMs(b) - getMs(a);
      }
      case "modified_desc":
      default:
        return getMs(b) - getMs(a);
    }
  });
  return copy;
}

export function groupNormalizedItems(items, groupBy = "status") {
  if (groupBy === "none") {
    return [
      {
        id: "all",
        label: "All Matching Items",
        dotClass: "bg-accent-blue",
        headerClass: "bg-surface-hover/80 border-border-subtle text-text-main",
        items,
      },
    ];
  }

  if (groupBy === "status") {
    const buckets = {
      never_backed_up: [],
      modified: [],
      backed_up: [],
    };
    for (const item of items) {
      const key = buckets[item.syncStatus]
        ? item.syncStatus
        : "never_backed_up";
      buckets[key].push(item);
    }
    return ["never_backed_up", "modified", "backed_up"]
      .filter((k) => buckets[k].length > 0)
      .map((k) => ({
        ...SYNC_STATUS_META[k],
        items: buckets[k],
      }));
  }

  if (groupBy === "entityType") {
    const buckets = { chat: [], artifact: [], skill: [] };
    for (const item of items) {
      if (buckets[item.entityType]) buckets[item.entityType].push(item);
    }
    return ["chat", "artifact", "skill"]
      .filter((k) => buckets[k].length > 0)
      .map((k) => ({
        ...ENTITY_GROUP_META[k],
        items: buckets[k],
      }));
  }

  if (groupBy === "project") {
    const map = new Map();
    for (const item of items) {
      const proj =
        item.projectName ||
        (item.entityType === "skill"
          ? "Global Skills"
          : "Unassigned Workspace");
      if (!map.has(proj)) map.set(proj, []);
      map.get(proj).push(item);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([proj, groupItems]) => ({
        id: `proj:${proj}`,
        label: proj,
        dotClass:
          proj === "Global Skills" ? "bg-presence-active" : "bg-accent-blue",
        headerClass: "bg-surface-hover/80 border-border-subtle text-text-main",
        items: groupItems,
      }));
  }

  return [];
}
