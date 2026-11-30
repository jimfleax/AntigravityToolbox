import { parseArgs } from "node:util";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function getPackageVersion() {
  const pkgPath = path.resolve(__dirname, "../../package.json");
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    return pkg.version || "1.0.0";
  } catch {
    return "1.0.0";
  }
}

export function parseCliArgs(rawArgs = process.argv.slice(2)) {
  const options = {
    port: { type: "string", short: "p" },
    "no-open": { type: "boolean", default: false },
    "data-dir": { type: "string" },
    help: { type: "boolean", short: "h", default: false },
    version: { type: "boolean", short: "v", default: false },
  };

  const { values, positionals } = parseArgs({
    args: rawArgs,
    options,
    allowPositionals: true,
    strict: false,
  });

  let port = 3001;
  if (values.port) {
    const parsed = parseInt(values.port, 10);
    if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 65535) {
      port = parsed;
    } else {
      throw new Error(
        `Invalid port number: "${values.port}". Must be between 1 and 65535.`,
      );
    }
  } else if (process.env.PORT) {
    const parsed = parseInt(process.env.PORT, 10);
    if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 65535) {
      port = parsed;
    }
  }

  return {
    port,
    openBrowser: !values["no-open"],
    dataDir: values["data-dir"] || process.env.ANTIGRAVITY_DATA_DIR || null,
    help: values.help,
    version: values.version,
    positionals,
  };
}

export function getHelpText() {
  const version = getPackageVersion();
  return `
Antigravity Toolbox v${version}
Local management hub and dashboard for Google Antigravity agent conversations.

USAGE:
  $ antigravity-hub [OPTIONS]
  $ npx antigravity-hub [OPTIONS]

OPTIONS:
  -p, --port <number>     Port to run web server on (default: 3001, or $PORT)
  --no-open               Do not automatically launch web browser on startup
  --data-dir <path>       Custom Antigravity data root directory (overrides ~/.gemini)
  -h, --help              Display this help message and exit
  -v, --version           Display package version and exit

EXAMPLES:
  $ antigravity-hub
  $ antigravity-hub --port 8080 --no-open
  $ antigravity-hub --data-dir /custom/gemini/data
`;
}
