import { useSettings } from "../../hooks/useSettings.js";
import { SettingsSection, SettingsRow } from "./SettingsPrimitives.jsx";
import { Switch } from "../ui/switch.jsx";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "../ui/select.jsx";
import {
  BookOpen,
  LayoutGrid,
  Columns2,
  MessageSquare,
  Brain,
  Wrench,
  Compass,
  GitBranch,
} from "lucide-react";

export function ReadingDefaultsTab() {
  const { settings, updateSetting } = useSettings();

  return (
    <div className="space-y-6">
      {/* Navigation & Layout Defaults */}
      <SettingsSection
        icon={Compass}
        iconColor="accent-blue"
        title="Navigation & View Defaults"
        description="Set the default landing route, view modes, and pagination across catalog pages."
      >
        {/* Default Landing Page */}
        <SettingsRow
          label="Default Landing Page"
          description="Page opened by default when visiting the root Hub URL."
        >
          <Select
            value={settings.defaultLandingPage || "/"}
            onValueChange={(val) => updateSetting("defaultLandingPage", val)}
          >
            <SelectTrigger className="w-56 bg-card border-border-subtle text-xs">
              <SelectValue placeholder="Select landing route" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="/">Dashboard Overview (/)</SelectItem>
              <SelectItem value="/conversations">
                Conversations Feed (/conversations)
              </SelectItem>
              <SelectItem value="/artifacts">
                Artifacts Catalog (/artifacts)
              </SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>

        {/* Conversations Default View */}
        <SettingsRow
          icon={MessageSquare}
          label="Conversations Default View"
          description="Preferred layout when browsing conversation archives."
        >
          <Select
            value={settings.conversationsDefaultView || "conversations"}
            onValueChange={(val) =>
              updateSetting("conversationsDefaultView", val)
            }
          >
            <SelectTrigger className="w-56 bg-card border-border-subtle text-xs">
              <SelectValue placeholder="Select view mode" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="conversations">
                Conversations (Feed List)
              </SelectItem>
              <SelectItem value="projects">
                Projects (Repository Cards)
              </SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>

        {/* Hide Subagents by Default */}
        <SettingsRow
          icon={GitBranch}
          label="Hide Subagents by Default"
          description="By default, hide child subagent conversations across all session lists and feeds."
        >
          <Switch
            checked={settings.hideSubagentsByDefault ?? true}
            onCheckedChange={(checked) =>
              updateSetting("hideSubagentsByDefault", checked)
            }
          />
        </SettingsRow>

        {/* Artifacts Default View */}
        <SettingsRow
          icon={Columns2}
          label="Artifacts Default View"
          description="Display mode for generated markdown artifacts and documents."
        >
          <Select
            value={settings.artifactsDefaultView || "split"}
            onValueChange={(val) => updateSetting("artifactsDefaultView", val)}
          >
            <SelectTrigger className="w-56 bg-card border-border-subtle text-xs">
              <SelectValue placeholder="Select view mode" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="split">
                Split View (Master-Detail Reader)
              </SelectItem>
              <SelectItem value="grid">Grid View (Artifact Cards)</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>

        {/* Default Pagination Page Size */}
        <SettingsRow
          icon={LayoutGrid}
          label="Default Items Per Page"
          description="Number of records fetched per pagination request."
        >
          <Select
            value={String(settings.pageSize || 15)}
            onValueChange={(val) =>
              updateSetting("pageSize", parseInt(val, 10))
            }
          >
            <SelectTrigger className="w-56 bg-card border-border-subtle text-xs">
              <SelectValue placeholder="Select page size" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10">10 items per page</SelectItem>
              <SelectItem value="15">
                15 items per page (Recommended)
              </SelectItem>
              <SelectItem value="25">25 items per page</SelectItem>
              <SelectItem value="50">50 items per page</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
      </SettingsSection>

      {/* Transcript Reading Accordion Defaults */}
      <SettingsSection
        icon={BookOpen}
        iconColor="accent-purple"
        title="Transcript Reading Accordions"
        description="Configure default expansion states for AI thought lines and tool execution chips."
      >
        {/* Thought Lines Auto-Expand */}
        <SettingsRow
          icon={Brain}
          label="Auto-Expand Thinking Drawers"
          description="When enabled, internal model reasoning (ThoughtLine) expands automatically on page load."
        >
          <Switch
            checked={settings.thoughtLinesAutoExpand ?? false}
            onCheckedChange={(checked) =>
              updateSetting("thoughtLinesAutoExpand", checked)
            }
          />
        </SettingsRow>

        {/* Tool Calls Auto-Expand */}
        <SettingsRow
          icon={Wrench}
          label="Auto-Expand Tool Execution Details"
          description="When enabled, tool execution arguments and output responses (CallChip) start open."
        >
          <Switch
            checked={settings.toolCallsAutoExpand ?? false}
            onCheckedChange={(checked) =>
              updateSetting("toolCallsAutoExpand", checked)
            }
          />
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}

export default ReadingDefaultsTab;
