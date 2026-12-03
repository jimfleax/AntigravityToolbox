import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DEFAULT_EXEC_TIMEOUT_MS = 3000;
const DEFAULT_MAX_BUFFER = 2 * 1024 * 1024;

const CSRF_FLAG_REGEX =
  /--csrf_token(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s"']+))/;
const HTTPS_PORT_REGEX = /--https_server_port(?:=|\s+)(\d{1,5})\b/;
const HTTP_PORT_REGEX = /--http_server_port(?:=|\s+)(\d{1,5})\b/;
const IDE_NAME_REGEX =
  /--override_ide_name(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s"']+))/;

const LANGUAGE_SERVER_BINARY_REGEX =
  /(?:^|[\\/"'])language_server(?:_[a-z0-9_]+)?(?:\.exe)?(?:["'\s]|$)/i;
const AGY_CLI_REGEX = /^(?:.*[\\/"'])?agy(?:\.exe)?(?:["'\s]|$)/i;

function parseValidPort(raw) {
  if (!raw) return null;
  const port = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return null;
  }
  return port;
}

/**
 * Extracts `--csrf_token` value from a process command line string.
 * @param {string} cmdline
 * @returns {string | null}
 */
export function parseCsrfTokenFromArgs(cmdline) {
  if (typeof cmdline !== "string" || !cmdline) return null;
  const match = cmdline.match(CSRF_FLAG_REGEX);
  if (!match) return null;
  const token = match[1] || match[2] || match[3] || "";
  return token.trim() || null;
}

/**
 * Extracts optional `--https_server_port` / `--http_server_port` hints from a command line.
 * @param {string} cmdline
 * @returns {{ httpsPortHint: number | null, httpPortHint: number | null }}
 */
export function parsePortHintsFromArgs(cmdline) {
  if (typeof cmdline !== "string" || !cmdline) {
    return { httpsPortHint: null, httpPortHint: null };
  }
  const httpsMatch = cmdline.match(HTTPS_PORT_REGEX);
  const httpMatch = cmdline.match(HTTP_PORT_REGEX);
  return {
    httpsPortHint: parseValidPort(httpsMatch?.[1]),
    httpPortHint: parseValidPort(httpMatch?.[1]),
  };
}

function parseIdeName(cmdline) {
  if (typeof cmdline !== "string" || !cmdline) return "antigravity";
  const match = cmdline.match(IDE_NAME_REGEX);
  return (match?.[1] || match?.[2] || match?.[3] || "antigravity").trim();
}

function isAntigravityLsProcess(cmdline) {
  if (!cmdline || typeof cmdline !== "string") return false;
  if (!LANGUAGE_SERVER_BINARY_REGEX.test(cmdline)) return false;
  // Exclude unrelated Python/Node LSPs like jedi_language_server
  if (/jedi_language_server/i.test(cmdline)) return false;
  return true;
}

/**
 * Parses `ps -eo pid=,args=` output into language server candidates and unexposed agy CLI PIDs.
 * @param {string} stdout
 * @returns {{ candidates: Array<object>, unexposedCliPids: number[] }}
 */
export function parsePsOutput(stdout) {
  const candidates = [];
  const unexposedCliPids = [];

  if (typeof stdout !== "string" || !stdout.trim()) {
    return { candidates, unexposedCliPids };
  }

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^(\d+)\s+(.+)$/);
    if (!match) continue;

    const pid = Number.parseInt(match[1], 10);
    const commandLine = match[2].trim();
    if (!Number.isInteger(pid) || pid <= 0) continue;

    if (isAntigravityLsProcess(commandLine)) {
      const csrfToken = parseCsrfTokenFromArgs(commandLine);
      if (csrfToken) {
        const { httpsPortHint, httpPortHint } =
          parsePortHintsFromArgs(commandLine);
        candidates.push({
          pid,
          csrfToken,
          httpsPortHint,
          httpPortHint,
          ideName: parseIdeName(commandLine),
          commandLine,
        });
      }
      continue;
    }

    if (AGY_CLI_REGEX.test(commandLine)) {
      unexposedCliPids.push(pid);
    }
  }

  return { candidates, unexposedCliPids };
}

/**
 * Parses PowerShell `Get-CimInstance Win32_Process | ConvertTo-Json` output.
 * @param {string} stdout
 * @returns {{ candidates: Array<object>, unexposedCliPids: number[] }}
 */
export function parseWindowsProcessJson(stdout) {
  const candidates = [];
  const unexposedCliPids = [];

  if (typeof stdout !== "string" || !stdout.trim()) {
    return { candidates, unexposedCliPids };
  }

  let parsed;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    return { candidates, unexposedCliPids };
  }

  const rows = Array.isArray(parsed) ? parsed : [parsed];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const pid = Number.parseInt(row.ProcessId, 10);
    const commandLine =
      typeof row.CommandLine === "string" ? row.CommandLine.trim() : "";
    const name = typeof row.Name === "string" ? row.Name.trim() : "";
    if (!Number.isInteger(pid) || pid <= 0) continue;

    const combined = commandLine || name;
    if (isAntigravityLsProcess(combined)) {
      const csrfToken = parseCsrfTokenFromArgs(commandLine);
      if (csrfToken) {
        const { httpsPortHint, httpPortHint } =
          parsePortHintsFromArgs(commandLine);
        candidates.push({
          pid,
          csrfToken,
          httpsPortHint,
          httpPortHint,
          ideName: parseIdeName(commandLine),
          commandLine,
        });
      }
    } else if (AGY_CLI_REGEX.test(combined)) {
      unexposedCliPids.push(pid);
    }
  }

  return { candidates, unexposedCliPids };
}

function extractLoopbackPort(addressField) {
  if (typeof addressField !== "string") return null;
  const trimmed = addressField.trim();
  const match = trimmed.match(
    /^(?:127\.0\.0\.1|\[::1\]|localhost|\*|0\.0\.0\.0|\[::\]):(\d{1,5})$/i,
  );
  return parseValidPort(match?.[1]);
}

/**
 * Parses `lsof -iTCP -sTCP:LISTEN -P -n` stdout into unique sorted TCP ports.
 * @param {string} stdout
 * @returns {number[]}
 */
export function parseLsofPorts(stdout) {
  if (typeof stdout !== "string" || !stdout.trim()) return [];
  const ports = new Set();

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("COMMAND")) continue;
    const tokens = line.split(/\s+/);
    for (const token of tokens) {
      const port = extractLoopbackPort(token);
      if (port !== null) {
        ports.add(port);
      }
    }
  }

  return Array.from(ports).sort((a, b) => a - b);
}

/**
 * Parses `ss -ltnp` stdout into unique sorted TCP ports bound by `pid`.
 * @param {string} stdout
 * @param {number} pid
 * @returns {number[]}
 */
export function parseSsPorts(stdout, pid) {
  if (typeof stdout !== "string" || !stdout.trim()) return [];
  const ports = new Set();
  const pidNeedle = `pid=${pid}`;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.includes(pidNeedle)) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 4) continue;
    const port = extractLoopbackPort(parts[3]);
    if (port !== null) {
      ports.add(port);
    }
  }

  return Array.from(ports).sort((a, b) => a - b);
}

/**
 * Parses Windows `netstat -ano -p TCP` stdout into unique sorted listening ports for `pid`.
 * @param {string} stdout
 * @param {number} pid
 * @returns {number[]}
 */
export function parseNetstatPorts(stdout, pid) {
  if (typeof stdout !== "string" || !stdout.trim()) return [];
  const ports = new Set();
  const pidStr = String(pid);

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !/^TCP\b/i.test(line)) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 5) continue;
    const state = parts[3].toUpperCase();
    const rowPid = parts[4];
    if (state !== "LISTENING" || rowPid !== pidStr) continue;
    const port = extractLoopbackPort(parts[1]);
    if (port !== null) {
      ports.add(port);
    }
  }

  return Array.from(ports).sort((a, b) => a - b);
}

async function runSafeCommand(execFileFn, cmd, args) {
  return execFileFn(cmd, args, {
    timeout: DEFAULT_EXEC_TIMEOUT_MS,
    maxBuffer: DEFAULT_MAX_BUFFER,
    windowsHide: true,
  });
}

async function resolveUnixPorts(pid, { platform, execFileFn, errors }) {
  try {
    const { stdout } = await runSafeCommand(execFileFn, "lsof", [
      "-iTCP",
      "-sTCP:LISTEN",
      "-P",
      "-n",
      "-a",
      "-p",
      String(pid),
    ]);
    const ports = parseLsofPorts(stdout);
    if (ports.length > 0) return ports;
  } catch (err) {
    errors.push(`lsof(${pid}): ${err.message}`);
  }

  if (platform === "linux") {
    try {
      const { stdout } = await runSafeCommand(execFileFn, "ss", ["-ltnp"]);
      return parseSsPorts(stdout, pid);
    } catch (err) {
      errors.push(`ss(${pid}): ${err.message}`);
    }
  }

  return [];
}

/**
 * Discovers running Antigravity Language Server instances with CSRF tokens and bound localhost ports.
 * @param {{ platform?: string, execFileFn?: Function }} [options]
 * @returns {Promise<{ instances: Array<object>, diagnostics: object }>}
 */
export async function discoverLanguageServerInstances(options = {}) {
  const platform = options.platform || process.platform;
  const execFileFn = options.execFileFn || execFileAsync;
  const errors = [];

  let candidates = [];
  let unexposedCliPids = [];

  if (platform === "win32") {
    try {
      const psScript =
        "Get-CimInstance Win32_Process | Where-Object { $_.Name -like '*language_server*' -or $_.Name -like 'agy*' } | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress";
      const { stdout } = await runSafeCommand(execFileFn, "powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        psScript,
      ]);
      const parsed = parseWindowsProcessJson(stdout);
      candidates = parsed.candidates;
      unexposedCliPids = parsed.unexposedCliPids;
    } catch (err) {
      errors.push(`powershell: ${err.message}`);
    }
  } else {
    try {
      const { stdout } = await runSafeCommand(execFileFn, "ps", [
        "-eo",
        "pid=,args=",
      ]);
      const parsed = parsePsOutput(stdout);
      candidates = parsed.candidates;
      unexposedCliPids = parsed.unexposedCliPids;
    } catch (err) {
      errors.push(`ps: ${err.message}`);
    }
  }

  const instances = [];

  if (candidates.length > 0) {
    let winNetstatStdout = null;
    if (platform === "win32") {
      try {
        const res = await runSafeCommand(execFileFn, "netstat", [
          "-ano",
          "-p",
          "TCP",
        ]);
        winNetstatStdout = res.stdout;
      } catch (err) {
        errors.push(`netstat: ${err.message}`);
      }
    }

    for (const candidate of candidates) {
      const discoveredPorts =
        platform === "win32"
          ? parseNetstatPorts(winNetstatStdout || "", candidate.pid)
          : await resolveUnixPorts(candidate.pid, {
              platform,
              execFileFn,
              errors,
            });

      const allPorts = new Set(discoveredPorts);
      if (candidate.httpsPortHint) allPorts.add(candidate.httpsPortHint);
      if (candidate.httpPortHint) allPorts.add(candidate.httpPortHint);

      const ports = Array.from(allPorts).sort((a, b) => a - b);
      if (ports.length > 0) {
        instances.push({
          pid: candidate.pid,
          csrfToken: candidate.csrfToken,
          ports,
          httpsPortHint: candidate.httpsPortHint,
          httpPortHint: candidate.httpPortHint,
          ideName: candidate.ideName,
        });
      }
    }
  }

  return {
    instances,
    diagnostics: {
      platform,
      processFound: candidates.length > 0,
      instanceCount: instances.length,
      unexposedCliRunning:
        instances.length === 0 && unexposedCliPids.length > 0,
      errors,
    },
  };
}
