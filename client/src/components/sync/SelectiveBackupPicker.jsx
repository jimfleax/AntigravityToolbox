import * as React from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { MessageSquare, FileText, Sparkles, Search } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs.jsx';
import { Input } from '../ui/input.jsx';
import { Button } from '../ui/button.jsx';
import { Badge } from '../ui/badge.jsx';
import { Checkbox } from '../ui/checkbox.jsx';
import { Switch } from '../ui/switch.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.jsx';
import { formatFileSize, formatRelativeTime } from '../../lib/formatters.js';

export const SKILL_ROOT_LABELS = {
  'config-skills': '~/.gemini/config/skills',
  'agents-skills': '~/.agents/skills',
  'ide-skills': '~/.gemini/antigravity/skills',
  skills: '~/.gemini/skills'
};

function SyncStatusBadge({ status }) {
  if (status === 'never_backed_up') {
    return <Badge variant="outline" className="text-[10px] border-accent-blue/40 text-accent-blue">Never backed up</Badge>;
  }
  if (status === 'modified') {
    return <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600 dark:text-amber-400">Modified</Badge>;
  }
  return <Badge variant="secondary" className="text-[10px]">Backed up</Badge>;
}

const ChatPickerRow = React.memo(function ChatPickerRow({ chat, isSelected, onToggle }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-surface-hover/40">
      <div className="flex items-center gap-3 min-w-0">
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onToggle(chat.entityKey)}
          aria-label={`Select chat ${chat.title}`}
        />
        <div className="min-w-0">
          <p className="text-xs font-medium text-text-main truncate">{chat.title}</p>
          <p className="text-[11px] text-text-muted truncate">
            {chat.projectName || 'No project'} · {chat.source.toUpperCase()} · {chat.stepCount} steps
            {chat.subagentCount > 0 ? ` · ${chat.subagentCount} subagents` : ''} · {formatRelativeTime(chat.lastModifiedTime)}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[11px] text-text-muted">{formatFileSize(chat.estimatedBytes || 0)}</span>
        <SyncStatusBadge status={chat.syncStatus} />
      </div>
    </div>
  );
});

const ArtifactPickerRow = React.memo(function ArtifactPickerRow({ artifact, isSelected, onToggle }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-surface-hover/40">
      <div className="flex items-center gap-3 min-w-0">
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onToggle(artifact.entityKey)}
          aria-label={`Select artifact ${artifact.name}`}
        />
        <div className="min-w-0">
          <p className="text-xs font-medium text-text-main truncate">{artifact.name}</p>
          <p className="text-[11px] text-text-muted truncate">
            {artifact.conversationTitle || artifact.conversationId} · {artifact.category} · {artifact.relativePath}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[11px] text-text-muted">{formatFileSize(artifact.size || 0)}</span>
        <SyncStatusBadge status={artifact.syncStatus} />
      </div>
    </div>
  );
});

const SkillPickerRow = React.memo(function SkillPickerRow({ skill, isSelected, onToggle }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-surface-hover/40">
      <div className="flex items-center gap-3 min-w-0">
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onToggle(skill.entityKey)}
          aria-label={`Select skill ${skill.name}`}
        />
        <div className="min-w-0">
          <p className="text-xs font-medium text-text-main truncate">
            {skill.name}
            {skill.isSymlink ? ' (symlink)' : ''}
          </p>
          <p className="text-[11px] text-text-muted truncate">
            {SKILL_ROOT_LABELS[skill.sourceRoot] || skill.sourceRoot} · {skill.fileCount ?? 0} files
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[11px] text-text-muted">{formatFileSize(skill.size || 0)}</span>
        <SyncStatusBadge status={skill.syncStatus} />
      </div>
    </div>
  );
});

function VirtualizedPickerList({ items, isLoading, loadingText = 'Loading inventory...', emptyText, renderRow }) {
  const scrollRef = React.useRef(null);
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 56,
    overscan: 6,
    initialRect: { width: 800, height: 288 }
  });

  const virtualItems = virtualizer.getVirtualItems();
  const useFallbackWindow = items.length > 0 && virtualItems.length === 0;

  return (
    <div
      ref={scrollRef}
      className="max-h-72 overflow-y-auto rounded-lg border border-border-subtle"
    >
      {isLoading ? (
        <div className="p-4 text-xs text-text-muted">{loadingText}</div>
      ) : items.length === 0 ? (
        <div className="p-4 text-xs text-text-muted">{emptyText}</div>
      ) : useFallbackWindow ? (
        <div className="divide-y divide-border-subtle">
          {items.slice(0, 25).map((item) => (
            <div key={item.entityKey}>{renderRow(item)}</div>
          ))}
        </div>
      ) : (
        <div
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            width: '100%',
            position: 'relative'
          }}
        >
          {virtualItems.map((virtualRow) => {
            const item = items[virtualRow.index];
            if (!item) return null;
            return (
              <div
                key={item.entityKey}
                ref={virtualizer.measureElement}
                data-index={virtualRow.index}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${virtualRow.start}px)`
                }}
                className="border-b border-border-subtle last:border-b-0"
              >
                {renderRow(item)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SelectiveBackupPicker({
  inventory,
  isLoading,
  selectedChats,
  selectedArtifacts,
  selectedSkills,
  includeSubagents,
  onIncludeSubagentsChange,
  onChangeChats,
  onChangeArtifacts,
  onChangeSkills,
  onStartBackup,
  isStarting,
  disabled
}) {
  const [activeTab, setActiveTab] = React.useState('chats');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [projectFilter, setProjectFilter] = React.useState('all');
  const [sourceFilter, setSourceFilter] = React.useState('all');
  const [dateRange, setDateRange] = React.useState('all');
  const [categoryFilter, setCategoryFilter] = React.useState('all');
  const [skillRootFilter, setSkillRootFilter] = React.useState('all');

  const chats = React.useMemo(() => inventory?.chats || [], [inventory?.chats]);
  const artifacts = React.useMemo(() => inventory?.artifacts || [], [inventory?.artifacts]);
  const skills = React.useMemo(() => inventory?.skills || [], [inventory?.skills]);

  const projectOptions = React.useMemo(() => {
    const set = new Set();
    for (const c of chats) {
      if (c.projectName) set.add(c.projectName);
    }
    return Array.from(set).sort();
  }, [chats]);

  const categoryOptions = React.useMemo(() => {
    const set = new Set();
    for (const a of artifacts) {
      if (a.category) set.add(a.category);
    }
    return Array.from(set).sort();
  }, [artifacts]);

  const q = searchQuery.trim().toLowerCase();

  const filteredChats = React.useMemo(() => {
    const now = Date.now();
    const cutoffMs =
      dateRange === '7d'
        ? now - 7 * 86400 * 1000
        : dateRange === '30d'
          ? now - 30 * 86400 * 1000
          : 0;

    return chats.filter((c) => {
      if (q && !c.title.toLowerCase().includes(q) && !c.conversationId.toLowerCase().includes(q)) return false;
      if (projectFilter !== 'all' && c.projectName !== projectFilter) return false;
      if (sourceFilter !== 'all' && c.source !== sourceFilter) return false;
      if (cutoffMs > 0) {
        const ms = Date.parse(c.lastModifiedTime);
        if (!Number.isNaN(ms) && ms < cutoffMs) return false;
      }
      return true;
    });
  }, [chats, q, projectFilter, sourceFilter, dateRange]);

  const filteredArtifacts = React.useMemo(() => {
    return artifacts.filter((a) => {
      if (q && !a.name.toLowerCase().includes(q) && !a.relativePath.toLowerCase().includes(q)) return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      return true;
    });
  }, [artifacts, q, categoryFilter]);

  const filteredSkills = React.useMemo(() => {
    return skills.filter((s) => {
      if (q && !s.name.toLowerCase().includes(q) && !s.slug.toLowerCase().includes(q) && !(s.description || '').toLowerCase().includes(q)) return false;
      if (skillRootFilter !== 'all' && s.sourceRoot !== skillRootFilter) return false;
      return true;
    });
  }, [skills, q, skillRootFilter]);

  const toggleChat = React.useCallback(
    (key) => {
      const next = new Set(selectedChats);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      onChangeChats(next);
    },
    [selectedChats, onChangeChats]
  );

  const toggleArtifact = React.useCallback(
    (key) => {
      const next = new Set(selectedArtifacts);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      onChangeArtifacts(next);
    },
    [selectedArtifacts, onChangeArtifacts]
  );

  const toggleSkill = React.useCallback(
    (key) => {
      const next = new Set(selectedSkills);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      onChangeSkills(next);
    },
    [selectedSkills, onChangeSkills]
  );

  function handleSelectAll() {
    onChangeChats(new Set(chats.map((c) => c.entityKey)));
    onChangeArtifacts(new Set(artifacts.map((a) => a.entityKey)));
    onChangeSkills(new Set(skills.map((s) => s.entityKey)));
  }

  function handleSelectMatching() {
    if (activeTab === 'chats') {
      const next = new Set(selectedChats);
      filteredChats.forEach((c) => next.add(c.entityKey));
      onChangeChats(next);
    } else if (activeTab === 'artifacts') {
      const next = new Set(selectedArtifacts);
      filteredArtifacts.forEach((a) => next.add(a.entityKey));
      onChangeArtifacts(next);
    } else {
      const next = new Set(selectedSkills);
      filteredSkills.forEach((s) => next.add(s.entityKey));
      onChangeSkills(next);
    }
  }

  function handleSelectByProject() {
    if (projectFilter === 'all') return;
    const nextChats = new Set(selectedChats);
    const matchingChatIds = new Set();
    for (const c of chats) {
      if (c.projectName === projectFilter) {
        nextChats.add(c.entityKey);
        matchingChatIds.add(c.conversationId);
      }
    }
    const nextArts = new Set(selectedArtifacts);
    for (const a of artifacts) {
      if (matchingChatIds.has(a.conversationId)) {
        nextArts.add(a.entityKey);
      }
    }
    onChangeChats(nextChats);
    onChangeArtifacts(nextArts);
  }

  function handleClear() {
    onChangeChats(new Set());
    onChangeArtifacts(new Set());
    onChangeSkills(new Set());
  }

  const estimatedBytes = React.useMemo(() => {
    let total = 0;
    for (const c of chats) {
      if (selectedChats.has(c.entityKey)) total += Number(c.estimatedBytes || 0);
    }
    for (const a of artifacts) {
      if (selectedArtifacts.has(a.entityKey)) total += Number(a.size || 0);
    }
    for (const s of skills) {
      if (selectedSkills.has(s.entityKey)) total += Number(s.size || 0);
    }
    return total;
  }, [chats, artifacts, skills, selectedChats, selectedArtifacts, selectedSkills]);

  const totalSelected = selectedChats.size + selectedArtifacts.size + selectedSkills.size;
  const chatPlural = selectedChats.size === 1 ? 'chat' : 'chats';
  const artPlural = selectedArtifacts.size === 1 ? 'artifact' : 'artifacts';
  const skillPlural = selectedSkills.size === 1 ? 'skill' : 'skills';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-text-muted" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter chats, artifacts, or skills..."
            className="pl-8 h-9 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" size="sm" variant="outline" onClick={handleSelectAll}>
            Select All
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={handleSelectMatching}>
            Select All Matching Filter
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleSelectByProject}
            disabled={projectFilter === 'all'}
          >
            Select by Project
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={handleClear}>
            Clear
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="chats" className="gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" />
            Chats & Sessions ({chats.length})
          </TabsTrigger>
          <TabsTrigger value="artifacts" className="gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            Artifacts ({artifacts.length})
          </TabsTrigger>
          <TabsTrigger value="skills" className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            Skills ({skills.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="chats" className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={projectFilter} onValueChange={setProjectFilter}>
                <SelectTrigger className="h-8 w-[160px] text-xs" aria-label="Filter by project">
                  <SelectValue placeholder="All Projects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Projects</SelectItem>
                  {projectOptions.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={sourceFilter} onValueChange={setSourceFilter}>
                <SelectTrigger className="h-8 w-[130px] text-xs" aria-label="Filter by source">
                  <SelectValue placeholder="All Sources" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Sources</SelectItem>
                  <SelectItem value="cli">CLI</SelectItem>
                  <SelectItem value="ide">IDE</SelectItem>
                </SelectContent>
              </Select>

              <Select value={dateRange} onValueChange={setDateRange}>
                <SelectTrigger className="h-8 w-[140px] text-xs" aria-label="Filter by date range">
                  <SelectValue placeholder="Any Time" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any Time</SelectItem>
                  <SelectItem value="7d">Last 7 days</SelectItem>
                  <SelectItem value="30d">Last 30 days</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="include-subagents-switch" className="text-xs text-text-muted">
                Include Child Subagents
              </label>
              <Switch
                id="include-subagents-switch"
                checked={includeSubagents}
                onCheckedChange={onIncludeSubagentsChange}
              />
            </div>
          </div>

          <VirtualizedPickerList
            items={filteredChats}
            isLoading={isLoading}
            loadingText="Loading inventory..."
            emptyText="No matching chats found."
            renderRow={(c) => (
              <ChatPickerRow
                chat={c}
                isSelected={selectedChats.has(c.entityKey)}
                onToggle={toggleChat}
              />
            )}
          />
        </TabsContent>

        <TabsContent value="artifacts" className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="h-8 w-[170px] text-xs" aria-label="Filter by category">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categoryOptions.map((cat) => (
                  <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <VirtualizedPickerList
            items={filteredArtifacts}
            isLoading={isLoading}
            loadingText="Loading inventory..."
            emptyText="No matching artifacts found."
            renderRow={(a) => (
              <ArtifactPickerRow
                artifact={a}
                isSelected={selectedArtifacts.has(a.entityKey)}
                onToggle={toggleArtifact}
              />
            )}
          />
        </TabsContent>

        <TabsContent value="skills" className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <Select value={skillRootFilter} onValueChange={setSkillRootFilter}>
              <SelectTrigger className="h-8 w-[220px] text-xs" aria-label="Filter by skill root">
                <SelectValue placeholder="All Skill Roots" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Skill Roots</SelectItem>
                {Object.entries(SKILL_ROOT_LABELS).map(([key, label]) => (
                  <SelectItem key={key} value={key}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <VirtualizedPickerList
            items={filteredSkills}
            isLoading={isLoading}
            loadingText="Loading inventory..."
            emptyText="No matching skills found."
            renderRow={(s) => (
              <SkillPickerRow
                skill={s}
                isSelected={selectedSkills.has(s.entityKey)}
                onToggle={toggleSkill}
              />
            )}
          />
        </TabsContent>
      </Tabs>

      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-card/95 backdrop-blur px-4 py-3 shadow-sm">
        <p className="text-xs font-medium text-text-main">
          {selectedChats.size} {chatPlural} · {selectedArtifacts.size} {artPlural} · {selectedSkills.size} {skillPlural} · Estimated ~{formatFileSize(estimatedBytes)}
        </p>
        <Button
          type="button"
          size="sm"
          onClick={onStartBackup}
          disabled={disabled || isStarting || totalSelected === 0}
        >
          {isStarting ? 'Starting...' : 'Start Backup'}
        </Button>
      </div>
    </div>
  );
}
