import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchProjects } from '../../api/projects.js';
import { PageLayout } from '../layout/PageLayout.jsx';
import { ProjectCard } from '../projects/ProjectCard.jsx';
import { PaginationControls } from '../ui/pagination.jsx';
import { Button } from '../ui/button.jsx';
import { useToast } from '../ui/toast.jsx';
import { useDebouncedSearch } from '../../hooks/useDebouncedSearch.js';
import { FolderGit2, GitBranch, RotateCcw } from 'lucide-react';
import { cn } from '../../lib/utils.js';

export function ProjectsView({ onSelectProject }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { showSuccess, showError } = useToast();

  const pPage = Number(searchParams.get('pPage')) || 1;
  const pPageSize = Number(searchParams.get('pPageSize')) || 12;
  const pSearch = searchParams.get('pSearch') || '';
  const pSort = searchParams.get('pSort') || 'conversations';
  const pOrder = searchParams.get('pOrder') || 'desc';
  const pActivity = searchParams.get('pActivity') || 'all';
  const pType = searchParams.get('pType') || 'all';

  const setProjectFilter = React.useCallback(
    (key, value) => {
      const next = new URLSearchParams(searchParams);
      if (value && value !== 'all') {
        next.set(key, value);
      } else {
        next.delete(key);
      }
      if (key !== 'pPage') {
        next.set('pPage', '1');
      }
      setSearchParams(next);
    },
    [searchParams, setSearchParams]
  );

  const [projectSearchInput, setProjectSearchInput] = useDebouncedSearch(
    pSearch,
    300,
    (val) => setProjectFilter('pSearch', val)
  );

  const clearAllProjectFilters = () => {
    setProjectSearchInput('');
    const next = new URLSearchParams(searchParams);
    next.set('view', 'projects');
    setSearchParams(next);
  };

  const { data: projectsData, isLoading: projectsLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects
  });

  const rawProjects = projectsData?.projects || [];

  const filteredProjects = React.useMemo(() => {
    let result = [...rawProjects];

    if (pSearch.trim()) {
      const query = pSearch.trim().toLowerCase();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          p.workspace_path.toLowerCase().includes(query) ||
          (p.project_id && p.project_id.toLowerCase().includes(query))
      );
    }

    if (pActivity === 'active7d') {
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      result = result.filter(
        (p) => p.last_activity && new Date(p.last_activity).getTime() >= sevenDaysAgo
      );
    } else if (pActivity === 'active30d') {
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      result = result.filter(
        (p) => p.last_activity && new Date(p.last_activity).getTime() >= thirtyDaysAgo
      );
    } else if (pActivity === 'highVolume') {
      result = result.filter((p) => (p.conversation_count || 0) >= 10);
    }

    if (pType === 'local') {
      result = result.filter((p) => p.is_local_dir);
    } else if (pType === 'subagents') {
      result = result.filter((p) => (p.subagent_count || 0) > 0);
    } else if (pType === 'roots') {
      result = result.filter((p) => (p.root_count || 0) > 0 && (p.subagent_count || 0) === 0);
    }

    result.sort((a, b) => {
      let cmp;
      if (pSort === 'last_activity') {
        const timeA = a.last_activity ? new Date(a.last_activity).getTime() : 0;
        const timeB = b.last_activity ? new Date(b.last_activity).getTime() : 0;
        cmp = timeA - timeB;
      } else if (pSort === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else if (pSort === 'root_count') {
        cmp = (a.root_count || 0) - (b.root_count || 0);
      } else if (pSort === 'subagent_count') {
        cmp = (a.subagent_count || 0) - (b.subagent_count || 0);
      } else {
        cmp = (a.conversation_count || 0) - (b.conversation_count || 0);
      }
      return pOrder === 'desc' ? -cmp : cmp;
    });

    return result;
  }, [rawProjects, pSearch, pActivity, pType, pSort, pOrder]);

  const projectTotalPages = Math.ceil(filteredProjects.length / pPageSize) || 1;
  const paginatedProjects = React.useMemo(() => {
    const start = (pPage - 1) * pPageSize;
    return filteredProjects.slice(start, start + pPageSize);
  }, [filteredProjects, pPage, pPageSize]);

  const hasActiveProjectFilters = Boolean(
    pSearch || (pActivity && pActivity !== 'all') || (pType && pType !== 'all') || pOrder === 'asc' || pSort !== 'conversations'
  );

  const handleCopyWorkspacePath = async (pathStr) => {
    try {
      await navigator.clipboard.writeText(pathStr);
      showSuccess('Workspace path copied', pathStr);
    } catch {
      showError('Failed to copy', pathStr);
    }
  };

  const activeChips = React.useMemo(() => {
    const chips = [];
    if (pSearch) {
      chips.push({
        id: 'pSearch',
        label: `Search: "${pSearch}"`,
        onRemove: () => {
          setProjectSearchInput('');
          setProjectFilter('pSearch', '');
        }
      });
    }
    if (pActivity && pActivity !== 'all') {
      const labels = { active7d: 'Past 7 Days', active30d: 'Past 30 Days', highVolume: '10+ Chats' };
      chips.push({
        id: 'pActivity',
        label: `Activity: ${labels[pActivity] || pActivity}`,
        onRemove: () => setProjectFilter('pActivity', 'all')
      });
    }
    if (pType && pType !== 'all') {
      const labels = { local: 'Local Repos', subagents: 'With Subagents', roots: 'Root Only' };
      chips.push({
        id: 'pType',
        label: `Type: ${labels[pType] || pType}`,
        onRemove: () => setProjectFilter('pType', 'all')
      });
    }
    if (pOrder === 'asc') {
      chips.push({
        id: 'pOrder',
        label: 'Order: Ascending',
        onRemove: () => setProjectFilter('pOrder', 'desc')
      });
    }
    if (pSort !== 'conversations') {
      const sortLabels = {
        last_activity: 'Last Active',
        name: 'Project Name',
        root_count: 'Root Sessions',
        subagent_count: 'Subagents'
      };
      chips.push({
        id: 'pSort',
        label: `Sorted: ${sortLabels[pSort] || pSort}`,
        onRemove: () => setProjectFilter('pSort', 'conversations')
      });
    }
    return chips;
  }, [pSearch, pActivity, pType, pOrder, pSort, setProjectFilter, setProjectSearchInput]);

  return (
    <>
      {/* PROJECTS CONTROL PANEL */}
      <PageLayout.Toolbar>
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <PageLayout.SearchInput
            placeholder="Search projects by name, directory path, or repository..."
            value={projectSearchInput}
            onChange={setProjectSearchInput}
            onClear={() => {
              setProjectSearchInput('');
              setProjectFilter('pSearch', '');
            }}
          />

          <PageLayout.SortControls
            sort={pSort}
            onSortChange={(val) => setProjectFilter('pSort', val)}
            sortOptions={[
              { value: 'conversations', label: 'Total Conversations' },
              { value: 'last_activity', label: 'Last Active Date' },
              { value: 'name', label: 'Project Name (A-Z)' },
              { value: 'root_count', label: 'Root Sessions' },
              { value: 'subagent_count', label: 'Subagents Count' }
            ]}
            order={pOrder}
            onOrderToggle={() => setProjectFilter('pOrder', pOrder === 'desc' ? 'asc' : 'desc')}
          />
        </div>

        {/* Project Activity & Structure Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-subtle/60">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-text-muted font-medium text-[11px]">Activity:</span>
              <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'active7d', label: 'Past 7 Days' },
                  { id: 'active30d', label: 'Past 30 Days' },
                  { id: 'highVolume', label: '10+ Chats' }
                ].map((item) => {
                  const isActive = (pActivity || 'all') === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProjectFilter('pActivity', item.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5',
                        isActive
                          ? 'bg-card text-text-main shadow-xs font-semibold'
                          : 'text-text-muted hover:text-text-main hover:bg-card/60'
                      )}
                    >
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-text-muted font-medium text-[11px]">Type:</span>
              <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'local', label: 'Local Repos' },
                  { id: 'subagents', label: 'With Subagents', icon: GitBranch },
                  { id: 'roots', label: 'Root Only' }
                ].map((item) => {
                  const isActive = (pType || 'all') === item.id;
                  const IconComp = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProjectFilter('pType', item.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5',
                        isActive
                          ? 'bg-card text-text-main shadow-xs font-semibold'
                          : 'text-text-muted hover:text-text-main hover:bg-card/60'
                      )}
                    >
                      {IconComp && <IconComp className="h-3 w-3 text-accent-purple" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {hasActiveProjectFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearAllProjectFilters}
              className="h-7 px-2 text-[11px] text-text-muted hover:text-presence-destructive hover:bg-presence-destructive-surface gap-1 font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset all</span>
            </Button>
          )}
        </div>

        <PageLayout.FilterChips chips={activeChips} onClearAll={clearAllProjectFilters} />
      </PageLayout.Toolbar>

      {/* Projects Grid */}
      {projectsLoading ? (
        <PageLayout.SkeletonGrid count={6} />
      ) : filteredProjects.length === 0 ? (
        <PageLayout.EmptyState
          icon={FolderGit2}
          title="No Projects Found"
          description={
            hasActiveProjectFilters
              ? 'No projects match your active search terms or filter criteria. Try adjusting your query.'
              : 'No workspace projects cataloged in database.'
          }
          actionLabel={hasActiveProjectFilters ? 'Clear All Project Filters' : undefined}
          onAction={clearAllProjectFilters}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4.5">
          {paginatedProjects.map((proj) => (
            <ProjectCard
              key={proj.name}
              project={proj}
              onSelectProject={onSelectProject}
              onCopyPath={handleCopyWorkspacePath}
            />
          ))}
        </div>
      )}

      {/* Projects Pagination */}
      {filteredProjects.length > 0 && (
        <PaginationControls
          page={pPage}
          totalPages={projectTotalPages}
          total={filteredProjects.length}
          pageSize={pPageSize}
          pageSizeOptions={[12, 24, 48]}
          itemLabel="projects"
          onPageChange={(p) => setProjectFilter('pPage', String(p))}
          onPageSizeChange={(size) => setProjectFilter('pPageSize', String(size))}
        />
      )}
    </>
  );
}

export default ProjectsView;
