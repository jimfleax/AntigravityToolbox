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
import { Activity, Zap, SlidersHorizontal, RefreshCw } from "lucide-react";

export function PollingPerformanceTab() {
  const { settings, updateSetting } = useSettings();

  return (
    <div className="space-y-6">
      {/* Polling Frequencies Card */}
      <SettingsSection
        icon={Activity}
        iconColor="presence-active"
        title="Live Sync & Background Polling"
        description="Configure background data refetch intervals for live conversation updates and active locks."
      >
        {/* Polling Frequency Select */}
        <SettingsRow
          icon={RefreshCw}
          label="Live Polling Frequency"
          description="Interval for polling conversation updates, stats, and presence lock socket files."
        >
          <Select
            value={String(settings.pollingIntervalMs ?? 5000)}
            onValueChange={(val) =>
              updateSetting("pollingIntervalMs", parseInt(val, 10))
            }
          >
            <SelectTrigger className="w-56 bg-card border-border-subtle text-xs">
              <SelectValue placeholder="Select polling frequency" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="3000">Every 3s (High Frequency)</SelectItem>
              <SelectItem value="5000">
                Every 5s (Recommended Default)
              </SelectItem>
              <SelectItem value="15000">Every 15s (Battery Saver)</SelectItem>
              <SelectItem value="0">Off (Manual Refresh Only)</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>

        {/* Window Focus Refetch */}
        <SettingsRow
          icon={Zap}
          label="Refetch on Window Focus"
          description="Immediately refresh data whenever you switch back to this browser tab or window."
        >
          <Switch
            checked={settings.refetchOnWindowFocus ?? false}
            onCheckedChange={(checked) =>
              updateSetting("refetchOnWindowFocus", checked)
            }
          />
        </SettingsRow>
      </SettingsSection>

      {/* Animation & Motion Card */}
      <SettingsSection
        icon={SlidersHorizontal}
        iconColor="accent-purple"
        title="Animation & Motion Physics"
        description="Enable or disable UI transitions and sliding pill animations."
      >
        <SettingsRow
          label="UI Transitions & Framer Motion Springs"
          description="Disable to enforce instantaneous transitions for lower CPU and battery consumption."
        >
          <Switch
            checked={settings.animationsEnabled ?? true}
            onCheckedChange={(checked) =>
              updateSetting("animationsEnabled", checked)
            }
          />
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}

export default PollingPerformanceTab;
