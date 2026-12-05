import path from "node:path";
import { createHttpError } from "./httpError.js";

export const ALLOWED_TERMINALS = new Set([
  "xdg-terminal-exec",
  "ptyxis",
  "gnome-terminal",
  "kgx",
  "x-terminal-emulator",
  "konsole",
  "kitty",
  "alacritty",
  "xterm",
  "wezterm",
  "wezterm-gui",
  "ghostty",
  "foot",
  "footclient",
  "terminator",
  "tilix",
  "xfce4-terminal",
  "mate-terminal",
  "warp-terminal",
  "urxvt",
  "rxvt",
  "st",
  "open",
  "cmd.exe",
  "powershell.exe",
  "pwsh",
  "pwsh.exe",
  "wt.exe",
]);

const ALLOWED_TERMINAL_ARGS = new Set([
  "--",
  "-e",
  "-x",
  "-d",
  "start",
  "new-tab",
  "--dir",
  "--directory",
  "--workdir",
  "--working-directory",
  "+new-window",
  "--wait-after-command=true",
]);

export const ALLOWED_CLI_BINARIES = new Set(["agy", "antigravity", "gemini"]);
const CLI_TEMPLATE_ARG_REGEX = /^(\{id\}|\{workspace\}|resume|--[a-z0-9-]+)$/i;
export const SHELL_METACHARS_REGEX = /[;&|`$<>()\n\r\\'"\0]/;
export const WIN32_CMD_METACHARS_REGEX = /[;&|`$<>()%^!"'\r\n\0]/;

/**
 * Rejects cmd.exe metacharacters (% ^ ! & | < > etc.) when passing paths or arguments on Windows.
 * @param {unknown} value
 * @param {string} [label="argument"]
 * @returns {string}
 */
export function assertSafeWin32CmdValue(value, label = "argument") {
  if (typeof value !== "string" || WIN32_CMD_METACHARS_REGEX.test(value)) {
    throw createHttpError(
      400,
      "INVALID_PATH",
      `Unsafe characters in Windows cmd ${label}`,
    );
  }
  return value;
}

/**
 * Validates a terminal command string against ALLOWED_TERMINALS and ALLOWED_TERMINAL_ARGS.
 * @param {unknown} rawCommand
 * @param {object} [options]
 * @param {boolean} [options.allowPathBasename=false]
 * @returns {{ bin: string, args: string[] }}
 */
export function validateTerminalCommand(
  rawCommand,
  { allowPathBasename = false } = {},
) {
  if (typeof rawCommand !== "string") {
    throw createHttpError(
      400,
      "INVALID_TERMINAL",
      "Invalid terminal command: must be a string",
    );
  }

  const trimmed = rawCommand.trim();
  if (!trimmed || SHELL_METACHARS_REGEX.test(trimmed)) {
    throw createHttpError(
      400,
      "INVALID_TERMINAL",
      `Invalid or unsafe terminal command: "${rawCommand}"`,
    );
  }

  const [rawBin, ...rawArgs] = trimmed.split(/\s+/);
  if (!allowPathBasename && rawBin.includes("/")) {
    throw createHttpError(
      400,
      "INVALID_TERMINAL",
      `Invalid terminal executable path: "${rawBin}"`,
    );
  }

  const binCandidate = allowPathBasename ? path.posix.basename(rawBin) : rawBin;
  const binLower = binCandidate.toLowerCase();
  if (!ALLOWED_TERMINALS.has(binLower)) {
    throw createHttpError(
      400,
      "INVALID_TERMINAL",
      `Terminal "${binCandidate}" is not in the allowed terminals list`,
    );
  }

  for (const arg of rawArgs) {
    if (!ALLOWED_TERMINAL_ARGS.has(arg)) {
      throw createHttpError(
        400,
        "INVALID_TERMINAL",
        `Disallowed terminal argument: "${arg}"`,
      );
    }
  }

  return {
    bin: binLower,
    args: rawArgs,
  };
}

/**
 * Validates cli_resume_template against ALLOWED_CLI_BINARIES and safe argument tokens.
 * Prevents arbitrary command execution (e.g. "sh -c '...'") via hub-config.json or POST /api/system/config.
 * @param {unknown} rawTemplate
 * @returns {{ bin: string, args: string[] }}
 */
export function validateCliResumeTemplate(rawTemplate) {
  if (typeof rawTemplate !== "string") {
    throw createHttpError(
      400,
      "INVALID_CLI_RESUME_TEMPLATE",
      "Invalid cli_resume_template: must be a string",
    );
  }

  const trimmed = rawTemplate.trim();
  if (!trimmed || SHELL_METACHARS_REGEX.test(trimmed)) {
    throw createHttpError(
      400,
      "INVALID_CLI_RESUME_TEMPLATE",
      `Invalid or unsafe cli_resume_template: "${rawTemplate}"`,
    );
  }

  const [rawBin, ...rawArgs] = trimmed.split(/\s+/);
  if (rawBin.includes("/") || !ALLOWED_CLI_BINARIES.has(rawBin.toLowerCase())) {
    throw createHttpError(
      400,
      "INVALID_CLI_RESUME_TEMPLATE",
      `CLI resume binary "${rawBin}" is not allowed (permitted: agy, antigravity, gemini)`,
    );
  }

  for (const arg of rawArgs) {
    if (!CLI_TEMPLATE_ARG_REGEX.test(arg)) {
      throw createHttpError(
        400,
        "INVALID_CLI_RESUME_TEMPLATE",
        `Disallowed cli_resume_template token: "${arg}"`,
      );
    }
  }

  return {
    bin: rawBin.toLowerCase(),
    args: rawArgs,
  };
}

/**
 * Spawns a detached child process safely and attaches a no-op error listener to prevent uncaught crashes.
 * @param {Function} spawnFn
 * @param {string} bin
 * @param {string[]} args
 * @param {object} [spawnOptions]
 * @returns {object}
 */
export function spawnDetachedProcess(spawnFn, bin, args, spawnOptions = {}) {
  const safeArgs = Array.isArray(args) ? args.map(String) : [];
  if (String(bin).toLowerCase().endsWith("cmd.exe")) {
    for (const arg of safeArgs) {
      assertSafeWin32CmdValue(arg, "command argument");
    }
  }

  const child = spawnFn(bin, safeArgs, {
    ...spawnOptions,
    detached: true,
    stdio: "ignore",
    shell: false,
  });

  if (child && child.on) {
    child.on("error", () => {
      // Prevent unhandled error event from crashing process
    });
  }
  if (child && child.unref) {
    child.unref();
  }
  return child;
}
