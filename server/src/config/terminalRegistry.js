import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * Candidate Linux terminal emulator binaries to detect (ranked fallback order).
 */
export const LINUX_TERMINAL_CANDIDATES = [
  "xdg-terminal-exec",
  "ptyxis",
  "gnome-terminal",
  "kgx",
  "ghostty",
  "kitty",
  "alacritty",
  "konsole",
  "wezterm",
  "wezterm-gui",
  "footclient",
  "foot",
  "xfce4-terminal",
  "mate-terminal",
  "tilix",
  "terminator",
  "x-terminal-emulator",
  "xterm",
];

/**
 * Candidate macOS terminal application bundles (display/open names).
 */
export const MACOS_TERMINAL_BUNDLES = [
  { name: "Ghostty", bundle: "Ghostty.app" },
  { name: "iTerm", bundle: "iTerm.app" },
  { name: "WezTerm", bundle: "WezTerm.app" },
  { name: "kitty", bundle: "kitty.app" },
  { name: "Alacritty", bundle: "Alacritty.app" },
  { name: "Warp", bundle: "Warp.app" },
  { name: "Terminal", bundle: "Terminal.app" },
];

/**
 * Candidate Windows terminal binaries.
 */
export const WINDOWS_TERMINAL_CANDIDATES = [
  "wt.exe",
  "pwsh.exe",
  "powershell.exe",
  "cmd.exe",
];

/**
 * Candidate Antigravity / Gemini CLI binaries.
 */
export const CLI_BINARY_CANDIDATES = ["agy", "antigravity", "gemini"];

/**
 * Mapping of common XDG .desktop entry IDs (lower-cased) to terminal binary names.
 */
const XDG_DESKTOP_TO_TERMINAL = new Map([
  ["org.gnome.ptyxis.desktop", "ptyxis"],
  ["ptyxis.desktop", "ptyxis"],
  ["org.gnome.terminal.desktop", "gnome-terminal"],
  ["gnome-terminal.desktop", "gnome-terminal"],
  ["org.gnome.console.desktop", "kgx"],
  ["kgx.desktop", "kgx"],
  ["com.mitchellh.ghostty.desktop", "ghostty"],
  ["ghostty.desktop", "ghostty"],
  ["kitty.desktop", "kitty"],
  ["alacritty.desktop", "alacritty"],
  ["org.alacritty.desktop", "alacritty"],
  ["org.kde.konsole.desktop", "konsole"],
  ["konsole.desktop", "konsole"],
  ["org.wezfurlong.wezterm.desktop", "wezterm"],
  ["wezterm.desktop", "wezterm"],
  ["foot.desktop", "foot"],
  ["footclient.desktop", "footclient"],
  ["xfce4-terminal.desktop", "xfce4-terminal"],
  ["mate-terminal.desktop", "mate-terminal"],
  ["com.gexperts.tilix.desktop", "tilix"],
  ["tilix.desktop", "tilix"],
  ["terminator.desktop", "terminator"],
  ["xterm.desktop", "xterm"],
]);

/**
 * Checks synchronously whether targetPath is a regular executable file.
 */
export function isExecutableFileSync(targetPath, platform = process.platform) {
  try {
    const stat = fs.statSync(targetPath);
    if (!stat.isFile()) return false;
    if (platform !== "win32") {
      fs.accessSync(targetPath, fs.constants.X_OK);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks asynchronously whether targetPath is a regular executable file.
 */
export async function isExecutableFile(targetPath, platform = process.platform) {
  try {
    const stat = await fsp.stat(targetPath);
    if (!stat.isFile()) return false;
    if (platform !== "win32") {
      await fsp.access(targetPath, fs.constants.X_OK);
    }
    return true;
  } catch {
    return false;
  }
}

function getSearchDirs({ pathEnv, platform = process.platform, env = process.env } = {}) {
  const delimiter = platform === "win32" ? ";" : path.delimiter;
  const rawPath = pathEnv !== undefined ? pathEnv : env.PATH || "";
  const dirs = String(rawPath).split(delimiter).filter(Boolean);

  if (platform === "win32") {
    const localAppData = env.LOCALAPPDATA;
    if (localAppData) {
      dirs.push(path.win32.join(localAppData, "Microsoft", "WindowsApps"));
    }
    const systemRoot = env.SystemRoot || env.WINDIR;
    if (systemRoot) {
      dirs.push(path.win32.join(systemRoot, "System32"));
      dirs.push(path.win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0"));
    }
  }

  return Array.from(new Set(dirs));
}

export function findExecutableInPathSync(binName, options = {}) {
  const { platform = process.platform } = options;
  const dirs = getSearchDirs(options);
  for (const dir of dirs) {
    const fullPath = path.join(dir, binName);
    if (isExecutableFileSync(fullPath, platform)) {
      return fullPath;
    }
  }
  return null;
}

export async function findExecutableInPath(binName, options = {}) {
  const { platform = process.platform } = options;
  const dirs = getSearchDirs(options);
  for (const dir of dirs) {
    const fullPath = path.join(dir, binName);
    if (await isExecutableFile(fullPath, platform)) {
      return fullPath;
    }
  }
  return null;
}

function resolveXdgTerminalsListPath({
  env = process.env,
  homeDir = os.homedir(),
  xdgTerminalsListPath,
} = {}) {
  if (xdgTerminalsListPath) return xdgTerminalsListPath;
  const xdgConfigHome = env.XDG_CONFIG_HOME || path.join(homeDir, ".config");
  return path.join(xdgConfigHome, "xdg-terminals.list");
}

function parseXdgTerminalsListSync(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, "utf8");
    const candidates = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("[")) {
        continue;
      }
      const lower = trimmed.toLowerCase();
      const mapped = XDG_DESKTOP_TO_TERMINAL.get(lower);
      if (mapped) {
        candidates.push(mapped);
      } else if (lower.endsWith(".desktop")) {
        const stem = lower.slice(0, -8);
        const lastSegment = stem.includes(".") ? stem.split(".").pop() : stem;
        if (lastSegment) candidates.push(lastSegment);
      }
    }
    return candidates;
  } catch {
    return [];
  }
}

function detectSessionTerminalHint(env = process.env, availableSet = null) {
  const checks = [];
  if (env.KITTY_PID || env.KITTY_WINDOW_ID) {
    checks.push("kitty");
  }
  if (env.GHOSTTY_RESOURCES_DIR) {
    checks.push("ghostty");
  }
  if (env.WEZTERM_EXECUTABLE || env.WEZTERM_PANE) {
    checks.push("wezterm");
  }
  if (env.WT_SESSION) {
    checks.push("wt.exe");
  }
  if (env.TERM_PROGRAM) {
    const tp = env.TERM_PROGRAM.trim().toLowerCase();
    if (tp === "ghostty") checks.push("ghostty", "Ghostty");
    else if (tp === "wezterm") checks.push("wezterm", "WezTerm");
    else if (tp === "iterm.app") checks.push("iTerm");
    else if (tp === "apple_terminal") checks.push("Terminal");
    else if (tp === "warpterminal" || tp === "warp") checks.push("warp-terminal", "Warp");
    else checks.push(tp);
  }

  for (const candidate of checks) {
    if (!availableSet || availableSet.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

function normalizeEnvTerminal(rawTerminal) {
  if (!rawTerminal || typeof rawTerminal !== "string") return null;
  const trimmed = rawTerminal.trim().split(/\s+/)[0];
  if (!trimmed) return null;
  return path.posix.basename(trimmed).toLowerCase();
}

/**
 * Synchronously detects available and preferred terminal emulators.
 * @param {object} [options]
 * @returns {{ detected: string|null, source: string|null, available: string[] }}
 */
export function detectTerminalsSync(options = {}) {
  const {
    platform = process.platform,
    env = process.env,
    homeDir = os.homedir(),
    pathEnv,
    xdgTerminalsListPath,
    applicationsDirs,
  } = options;

  if (platform === "darwin") {
    const appDirs = applicationsDirs || [
      "/Applications",
      path.join(homeDir, "Applications"),
      "/System/Applications/Utilities",
    ];
    const available = [];
    for (const item of MACOS_TERMINAL_BUNDLES) {
      const found = appDirs.some((dir) =>
        fs.existsSync(path.join(dir, item.bundle)),
      );
      if (found && !available.includes(item.name)) {
        available.push(item.name);
      }
    }
    if (!available.includes("Terminal")) {
      available.push("Terminal");
    }
    const availableSet = new Set(available);
    const sessionHint = detectSessionTerminalHint(env, availableSet);
    if (sessionHint) {
      return { detected: sessionHint, source: "env:session", available };
    }
    return {
      detected: available[0] || "Terminal",
      source: available.length > 1 ? "macos:app-bundle" : "platform-default",
      available,
    };
  }

  if (platform === "win32") {
    const available = [];
    for (const bin of WINDOWS_TERMINAL_CANDIDATES) {
      if (findExecutableInPathSync(bin, { platform, pathEnv, env })) {
        available.push(bin);
      }
    }
    if (!available.includes("cmd.exe")) available.push("cmd.exe");
    if (!available.includes("powershell.exe")) available.push("powershell.exe");

    const availableSet = new Set(available);
    const sessionHint = detectSessionTerminalHint(env, availableSet);
    if (sessionHint) {
      return { detected: sessionHint, source: "env:session", available };
    }
    return {
      detected: available[0] || "cmd.exe",
      source: available.includes("wt.exe")
        ? "windows:wt"
        : "platform-default",
      available,
    };
  }

  // Linux / POSIX
  const available = [];
  for (const bin of LINUX_TERMINAL_CANDIDATES) {
    if (findExecutableInPathSync(bin, { platform, pathEnv, env })) {
      if (!available.includes(bin)) {
        available.push(bin);
      }
    }
  }
  const availableSet = new Set(available);

  const envTerm = normalizeEnvTerminal(env.TERMINAL);
  if (envTerm && availableSet.has(envTerm)) {
    return { detected: envTerm, source: "env:TERMINAL", available };
  }

  const xdgPath = resolveXdgTerminalsListPath({
    env,
    homeDir,
    xdgTerminalsListPath,
  });
  const xdgPrefs = parseXdgTerminalsListSync(xdgPath);
  for (const pref of xdgPrefs) {
    if (availableSet.has(pref)) {
      return { detected: pref, source: "xdg-terminals.list", available };
    }
  }

  const sessionHint = detectSessionTerminalHint(env, availableSet);
  if (sessionHint) {
    return { detected: sessionHint, source: "env:session", available };
  }

  return {
    detected: available.length > 0 ? available[0] : null,
    source: available.length > 0 ? "path-fallback" : null,
    available,
  };
}

/**
 * Asynchronously detects available and preferred terminal emulators.
 * @param {object} [options]
 * @returns {Promise<{ detected: string|null, source: string|null, available: string[] }>}
 */
export async function detectTerminals(options = {}) {
  return detectTerminalsSync(options);
}

/**
 * Detects installed Antigravity / Gemini CLI binaries in PATH.
 * @param {object} [options]
 * @returns {Promise<{ detected: string|null, available: string[], paths: Record<string, string> }>}
 */
export async function detectCliTools(options = {}) {
  const { platform = process.platform, env = process.env, pathEnv } = options;
  const available = [];
  const paths = {};

  for (const bin of CLI_BINARY_CANDIDATES) {
    const resolved = await findExecutableInPath(bin, { platform, pathEnv, env });
    if (resolved) {
      available.push(bin);
      paths[bin] = resolved;
    }
  }

  return {
    detected: available[0] || null,
    available,
    paths,
  };
}

/**
 * Builds native CLI arguments for a given terminal emulator binary.
 */
export function buildTerminalArgs(
  bin,
  { cliTokens = [], directoryPath = "", includeLaunchArgs = false } = {},
) {
  const normalized = String(bin || "").toLowerCase();

  if (normalized === "xdg-terminal-exec") {
    const args = [];
    if (directoryPath) args.push(`--dir=${directoryPath}`);
    if (includeLaunchArgs) args.push(...cliTokens);
    return args;
  }

  if (normalized === "ghostty") {
    const args = [];
    if (directoryPath) args.push(`--working-directory=${directoryPath}`);
    if (includeLaunchArgs) args.push("-e", ...cliTokens);
    return args;
  }

  if (normalized === "wezterm" || normalized === "wezterm-gui") {
    const args = [];
    if (directoryPath || includeLaunchArgs) {
      args.push("start");
      if (directoryPath) args.push("--cwd", directoryPath);
      if (includeLaunchArgs) args.push("--", ...cliTokens);
    }
    return args;
  }

  if (normalized === "kitty") {
    const args = [];
    if (directoryPath) args.push("--directory", directoryPath);
    if (includeLaunchArgs) args.push(...cliTokens);
    return args;
  }

  if (normalized === "ptyxis" || normalized === "gnome-terminal") {
    const args = [];
    if (directoryPath) args.push(`--working-directory=${directoryPath}`);
    if (includeLaunchArgs) args.push("--", ...cliTokens);
    return args;
  }

  if (normalized === "foot" || normalized === "footclient") {
    const args = [];
    if (directoryPath) args.push(`--working-directory=${directoryPath}`);
    if (includeLaunchArgs) args.push("--", ...cliTokens);
    return args;
  }

  if (normalized === "konsole") {
    const args = [];
    if (directoryPath) args.push("--workdir", directoryPath);
    if (includeLaunchArgs) args.push("-e", ...cliTokens);
    return args;
  }

  if (
    normalized === "alacritty" ||
    normalized === "terminator" ||
    normalized === "tilix"
  ) {
    const args = [];
    if (directoryPath) args.push("--working-directory", directoryPath);
    if (includeLaunchArgs) args.push("-e", ...cliTokens);
    return args;
  }

  if (normalized === "kgx") {
    const args = [];
    if (directoryPath) args.push(`--working-directory=${directoryPath}`);
    if (includeLaunchArgs) args.push("-e", ...cliTokens);
    return args;
  }

  if (normalized === "xfce4-terminal" || normalized === "mate-terminal") {
    const args = [];
    if (directoryPath) args.push(`--working-directory=${directoryPath}`);
    if (includeLaunchArgs) args.push("-x", ...cliTokens);
    return args;
  }

  if (normalized === "wt.exe") {
    const args = [];
    if (directoryPath) args.push("-d", directoryPath);
    if (includeLaunchArgs) args.push("new-tab", ...cliTokens);
    return args;
  }

  if (!includeLaunchArgs) {
    return [];
  }

  return ["-e", ...cliTokens];
}
