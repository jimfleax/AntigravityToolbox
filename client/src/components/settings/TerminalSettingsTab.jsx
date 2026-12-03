import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchSystemConfig,
  fetchSystemStatus,
  openDirectoryInTerminal,
  updateSystemConfig,
} from "../../api/system.js";
import { SettingsSection, SettingsRow } from "./SettingsPrimitives.jsx";
import { Button } from "../ui/button.jsx";
import { Input } from "../ui/input.jsx";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "../ui/select.jsx";
import { useToast } from "../ui/toast.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import {
  Terminal,
  Play,
  RotateCcw,
  Save,
  CheckCircle2,
  AlertCircle,
  FolderGit2,
  Sliders,
  Code2,
  Copy,
} from "lucide-react";

const COMMON_TERMINALS = [
  "xdg-terminal-exec",
  "ptyxis",
  "gnome-terminal",
  "kgx",
  "ghostty",
  "kitty",
  "alacritty",
  "konsole",
  "wezterm",
  "foot",
  "xfce4-terminal",
  "mate-terminal",
  "xterm",
];

function formatLaunchPreview(emulator, cliCommand) {
  if (emulator === "xdg-terminal-exec" || emulator === "kitty") {
    return `${emulator} ${cliCommand}`;
  }
  if (emulator === "ptyxis" || emulator === "gnome-terminal" || emulator === "foot" || emulator === "footclient") {
    return `${emulator} -- ${cliCommand}`;
  }
  if (emulator === "wezterm" || emulator === "wezterm-gui") {
    return `${emulator} start -- ${cliCommand}`;
  }
  if (emulator === "xfce4-terminal" || emulator === "mate-terminal") {
    return `${emulator} -x ${cliCommand}`;
  }
  return `${emulator} -e ${cliCommand}`;
}

export function TerminalSettingsTab() {
  const queryClient = useQueryClient();
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();

  const { data: configData, isLoading: configLoading } = useQuery({
    queryKey: ["systemConfig"],
    queryFn: fetchSystemConfig,
  });

  const { data: statusData, isLoading: statusLoading } = useQuery({
    queryKey: ["systemStatus"],
    queryFn: fetchSystemStatus,
  });

  const [formState, setFormState] = React.useState({
    terminal_emulator: "auto",
    custom_terminal_command: "",
    cli_resume_template: "agy --conversation {id}",
    launch_cwd_mode: "workspace",
  });

  const [isDirty, setIsDirty] = React.useState(false);

  // Sync form state when backend config loads
  React.useEffect(() => {
    if (configData?.config) {
      setFormState({
        terminal_emulator: configData.config.terminal_emulator || "auto",
        custom_terminal_command:
          configData.config.custom_terminal_command || "",
        cli_resume_template:
          configData.config.cli_resume_template || "agy --conversation {id}",
        launch_cwd_mode: configData.config.launch_cwd_mode || "workspace",
      });
      setIsDirty(false);
    }
  }, [configData]);

  const updateMutation = useMutation({
    mutationFn: updateSystemConfig,
    onSuccess: (data) => {
      queryClient.setQueryData(["systemConfig"], data);
      queryClient.invalidateQueries({ queryKey: ["systemConfig"] });
      setIsDirty(false);
      showSuccess(
        "Terminal Settings Saved",
        "Server configuration updated in hub-config.json",
      );
    },
    onError: (err) => {
      showError(
        "Failed to Save",
        err.message || "Could not update terminal configuration",
      );
    },
  });

  const handleChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    setIsDirty(true);
  };

  const handleInsertPlaceholder = (placeholder) => {
    setFormState((prev) => {
      const current = prev.cli_resume_template;
      if (current.includes(placeholder)) return prev;
      return {
        ...prev,
        cli_resume_template: `${current.trim()} ${placeholder}`.trim(),
      };
    });
    setIsDirty(true);
  };

  const handleReset = () => {
    if (configData?.config) {
      setFormState({
        terminal_emulator: configData.config.terminal_emulator || "auto",
        custom_terminal_command:
          configData.config.custom_terminal_command || "",
        cli_resume_template:
          configData.config.cli_resume_template || "agy --conversation {id}",
        launch_cwd_mode: configData.config.launch_cwd_mode || "workspace",
      });
      setIsDirty(false);
    }
  };

  const testLauncherMutation = useMutation({
    mutationFn: ({ dirPath, terminalCommand }) =>
      openDirectoryInTerminal(dirPath, { terminalCommand }),
    onSuccess: (data) => {
      if (data?.success) {
        showSuccess(
          "Terminal Launched",
          `Opened ${data.terminal || "terminal"} at ${data.path}`,
        );
      } else {
        showError(
          "Launcher Test Failed",
          data?.message || "Could not spawn terminal emulator",
        );
      }
    },
    onError: (err) => {
      showError(
        "Launcher Test Failed",
        err?.message || "Could not spawn terminal emulator",
      );
    },
  });

  const handleTestLauncher = () => {
    const dirPath = statusData?.paths?.geminiRoot;
    if (!dirPath) {
      showError(
        "Launcher Test Failed",
        "System root path is not available yet.",
      );
      return;
    }

    if (
      formState.terminal_emulator === "custom" &&
      !formState.custom_terminal_command.trim()
    ) {
      showError(
        "Launcher Test Failed",
        "Please enter a custom terminal command first.",
      );
      return;
    }

    const terminalCommand =
      formState.terminal_emulator === "custom"
        ? formState.custom_terminal_command.trim()
        : formState.terminal_emulator !== "auto"
          ? formState.terminal_emulator
          : undefined;

    testLauncherMutation.mutate({ dirPath, terminalCommand });
  };

  // Compile list of available terminal options
  const detectedAvailable = statusData?.terminal?.available || [];
  const terminalSource = statusData?.terminal?.source || null;
  const cliAvailable = statusData?.cli_tools?.available || [];
  const allTerminals = Array.from(
    new Set([...COMMON_TERMINALS, ...detectedAvailable]),
  );

  const trimmedTemplate = formState.cli_resume_template.trim();
  const isTemplateValid = trimmedTemplate.includes("{id}");

  const previewCliCommand = formState.cli_resume_template
    .replaceAll("{id}", "conv_demo123")
    .replaceAll("{workspace}", "~/Projects/my-app");

  const resolvedEmulator =
    formState.terminal_emulator === "auto"
      ? statusData?.terminal?.detected || "x-terminal-emulator"
      : formState.terminal_emulator;

  const previewCommand =
    formState.terminal_emulator === "custom"
      ? `${formState.custom_terminal_command || "custom-term -e"} ${previewCliCommand}`
      : formatLaunchPreview(resolvedEmulator, previewCliCommand);

  const handleTerminalContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "term-test",
          label: testLauncherMutation.isPending
            ? "Launching..."
            : "Test Terminal Launcher",
          icon: Play,
          variant: "accent",
          disabled: testLauncherMutation.isPending || statusLoading,
          onSelect: handleTestLauncher,
        },
        {
          id: "term-copy-preview",
          label: "Copy Command Preview",
          icon: Copy,
          onSelect: async () => {
            try {
              await navigator.clipboard?.writeText?.(previewCommand);
              showSuccess("Command copied", previewCommand);
            } catch {
              // Ignore clipboard errors
            }
          },
        },
        { type: "separator" },
        {
          id: "term-save",
          label: updateMutation.isPending ? "Saving..." : "Save Changes",
          icon: Save,
          disabled: !isDirty || updateMutation.isPending,
          onSelect: () => updateMutation.mutate(formState),
        },
        {
          id: "term-reset",
          label: "Reset Unsaved Changes",
          icon: RotateCcw,
          disabled: !isDirty || configLoading,
          onSelect: handleReset,
        },
      ],
      { label: "Terminal settings menu" },
    );
  };

  return (
    <div onContextMenu={handleTerminalContextMenu} className="space-y-6">
      <SettingsSection
        icon={Terminal}
        iconColor="presence-active"
        title="Terminal & CLI Launcher"
        description="Configure external terminal emulator execution when resuming CLI conversations from the Hub."
        badge={
          statusData?.terminal?.detected
            ? `Detected: ${statusData.terminal.detected}`
            : null
        }
        badgeVariant="success"
      >
        {/* Terminal Emulator Selection */}
        <SettingsRow
          label="Terminal Emulator"
          description={
            statusLoading
              ? "Detecting host terminal emulators..."
              : `${detectedAvailable.length} installed terminal(s) detected on system${terminalSource ? ` (${terminalSource})` : ""}.`
          }
        >
          <Select
            value={formState.terminal_emulator}
            onValueChange={(val) => handleChange("terminal_emulator", val)}
          >
            <SelectTrigger className="w-64 bg-card border-border-subtle text-xs">
              <SelectValue placeholder="Choose a terminal emulator" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">
                Auto-detect (
                {statusData?.terminal?.detected || "Default System Terminal"})
              </SelectItem>
              {allTerminals.map((term) => {
                const isDetected = detectedAvailable.includes(term);
                return (
                  <SelectItem key={term} value={term}>
                    {term} {isDetected ? "(Installed)" : ""}
                  </SelectItem>
                );
              })}
              <SelectItem value="custom">
                Custom Command / Custom Emulator...
              </SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>

        {/* Custom Terminal Command (Shown when "custom" is selected) */}
        {formState.terminal_emulator === "custom" && (
          <SettingsRow
            icon={Sliders}
            label="Custom Terminal Launch Command"
            description="Specify binary name and flag arguments preceding the executed script command."
          >
            <Input
              value={formState.custom_terminal_command}
              onChange={(e) =>
                handleChange("custom_terminal_command", e.target.value)
              }
              placeholder="e.g. ghostty -e, wezterm start --, or alacritty -e"
              className="w-64 font-mono text-xs bg-card"
            />
          </SettingsRow>
        )}

        {/* CLI Resume Template */}
        <SettingsRow
          icon={Code2}
          label="CLI Resume Command Template"
          description={
            <span className="flex items-center gap-1.5 pt-1">
              <span>Insert:</span>
              <button
                type="button"
                onClick={() => handleInsertPlaceholder("{id}")}
                className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-accent-blue-surface text-accent-blue hover:bg-accent-blue-surface/80 transition-colors border border-accent-blue-border cursor-pointer select-none"
                title="Insert Conversation ID placeholder"
              >
                {"{id}"}
              </button>
              <button
                type="button"
                onClick={() => handleInsertPlaceholder("{workspace}")}
                className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-accent-purple-surface text-accent-purple hover:bg-accent-purple-surface/80 transition-colors border border-accent-purple-border cursor-pointer select-none"
                title="Insert Workspace Directory placeholder"
              >
                {"{workspace}"}
              </button>
              {cliAvailable.length > 0 && (
                <span className="text-[10px] text-text-muted ml-1">
                  CLI tools: {cliAvailable.join(", ")}
                </span>
              )}
            </span>
          }
        >
          <Input
            value={formState.cli_resume_template}
            onChange={(e) =>
              handleChange("cli_resume_template", e.target.value)
            }
            placeholder="agy --conversation {id}"
            className="w-64 font-mono text-xs bg-card"
          />
        </SettingsRow>

        {/* Working Directory Policy */}
        <SettingsRow
          icon={FolderGit2}
          label="Launch Working Directory Policy"
          description="Determines the starting working directory where the spawned terminal process is initialized."
        >
          <Select
            value={formState.launch_cwd_mode}
            onValueChange={(val) => handleChange("launch_cwd_mode", val)}
          >
            <SelectTrigger className="w-64 bg-card border-border-subtle text-xs">
              <SelectValue placeholder="Choose working directory policy" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="workspace">
                Conversation Workspace (Git Project Root)
              </SelectItem>
              <SelectItem value="hub">
                Current Hub Directory (Process Root)
              </SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>

        {/* Command Live Preview */}
        <div className="py-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-text-muted">
            <span className="font-semibold uppercase tracking-wider text-[10px]">
              Command Execution Preview
            </span>
            {isTemplateValid ? (
              <span className="flex items-center gap-1 text-presence-active font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Valid template
              </span>
            ) : (
              <span className="flex items-center gap-1 text-presence-warning font-medium">
                <AlertCircle className="h-3.5 w-3.5" />
                Include {"{id}"} placeholder
              </span>
            )}
          </div>
          <div className="font-mono text-[11px] text-text-main select-all truncate py-1.5 px-2.5 rounded-lg bg-surface-hover/70 border border-border-subtle/40">
            {previewCommand}
          </div>
        </div>

        {/* Action Buttons Footer */}
        <div className="pt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle/50">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTestLauncher}
            disabled={testLauncherMutation.isPending || statusLoading}
            className="gap-1.5 cursor-pointer text-xs"
          >
            <Play className="h-3.5 w-3.5 text-presence-active" />
            <span>
              {testLauncherMutation.isPending ? "Launching..." : "Test Launcher"}
            </span>
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleReset}
              disabled={!isDirty || configLoading}
              className="gap-1.5 text-text-muted cursor-pointer text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => updateMutation.mutate(formState)}
              disabled={!isDirty || updateMutation.isPending}
              className="gap-1.5 bg-accent-blue hover:bg-accent-blue-hover text-white cursor-pointer text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {updateMutation.isPending ? "Saving..." : "Save Changes"}
              </span>
            </Button>
          </div>
        </div>
      </SettingsSection>
    </div>
  );
}

export default TerminalSettingsTab;
