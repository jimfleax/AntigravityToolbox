import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { discoverLanguageServerInstances } from "./lsDiscovery.js";
import { findExecutableInPathSync } from "../../config/terminalRegistry.js";
import { spawnDetachedProcess } from "../../utils/commandSecurity.js";
import { createHttpError } from "../../utils/httpError.js";

const GET_USER_STATUS_PATH =
  "/exa.language_server_pb.LanguageServerService/GetUserStatus";
const USAGE_CACHE_KEY = "default";
const DEFAULT_RPC_TIMEOUT_MS = 3000;

const PROVIDER_LABELS = Object.freeze({
  MODEL_PROVIDER_ANTIGRAVITY: "Antigravity",
  MODEL_PROVIDER_GOOGLE: "Google",
  MODEL_PROVIDER_ANTHROPIC: "Anthropic",
  MODEL_PROVIDER_OPENAI: "OpenAI",
  MODEL_PROVIDER_XAI: "xAI",
  MODEL_PROVIDER_DEEPSEEK: "DeepSeek",
});

// Ephemeral in-memory endpoint cache (never persisted or returned to clients)
let cachedEndpoint = null;
let inFlightUsagePromise = null;

export function resetUsageServiceMemoryCache() {
  cachedEndpoint = null;
  inFlightUsagePromise = null;
}

function toFiniteNumber(val) {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeCreditPool(availableRaw, usedRaw) {
  const available = toFiniteNumber(availableRaw);
  const used = toFiniteNumber(usedRaw);
  if (available === null && used === null) {
    return {
      available: null,
      used: null,
      total: null,
      remainingPercent: null,
    };
  }
  const safeAvailable = available ?? 0;
  const safeUsed = used ?? 0;
  const total = safeAvailable + safeUsed;
  const remainingPercent =
    total > 0 ? Math.round((safeAvailable / total) * 1000) / 10 : null;
  return {
    available: safeAvailable,
    used: safeUsed,
    total,
    remainingPercent,
  };
}

function formatProviderLabel(rawProvider) {
  if (!rawProvider || typeof rawProvider !== "string") return "Unknown";
  if (PROVIDER_LABELS[rawProvider]) return PROVIDER_LABELS[rawProvider];
  return rawProvider
    .replace(/^MODEL_PROVIDER_/, "")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Normalizes a Connect-RPC `GetUserStatusResponse` JSON payload into a safe, UI-ready structure.
 * @param {object} raw
 * @returns {object}
 */
export function normalizeUserStatusResponse(raw = {}) {
  const userStatus = raw?.userStatus || {};
  const planInfo = userStatus.planInfo || raw?.planInfo || {};
  const planStatus = userStatus.planStatus || {};
  const userTier = userStatus.userTier || {};
  const topUp = planStatus.topUpStatus || {};
  const cascadeConfigs =
    userStatus.cascadeModelConfigData?.clientModelConfigs || [];

  const models = Array.isArray(cascadeConfigs)
    ? cascadeConfigs.map((cfg, index) => {
        const quota = cfg?.quotaInfo || {};
        const remainingFraction = toFiniteNumber(quota.remainingFraction);
        const remainingPercent =
          remainingFraction !== null
            ? Math.max(0, Math.min(100, Math.round(remainingFraction * 1000) / 10))
            : null;

        return {
          id: cfg?.modelId || cfg?.modelOrAlias?.model || cfg?.label || `model-${index}`,
          modelId: cfg?.modelId || null,
          label: cfg?.label || cfg?.modelId || `Model ${index + 1}`,
          description: cfg?.description || null,
          provider: formatProviderLabel(cfg?.provider),
          rawProvider: cfg?.provider || null,
          pricingType: cfg?.pricingType || null,
          creditMultiplier: toFiniteNumber(cfg?.creditMultiplier),
          isRecommended: Boolean(cfg?.isRecommended),
          isPremium: Boolean(cfg?.isPremium),
          isBeta: Boolean(cfg?.isBeta),
          betaWarningMessage: cfg?.betaWarningMessage || null,
          disabled: Boolean(cfg?.disabled),
          supportsImages: Boolean(cfg?.supportsImages),
          supportsLegacy: Boolean(cfg?.supportsLegacy),
          supportsThinking: Boolean(cfg?.supportsThoughtCirculation),
          tagTitle: cfg?.tagTitle || null,
          tagDescription: cfg?.tagDescription || null,
          allowedTiers: Array.isArray(cfg?.allowedTiers) ? cfg.allowedTiers : [],
          remainingFraction,
          remainingPercent,
          resetTime: quota.resetTime || null,
        };
      })
    : [];

  return {
    account: {
      name: userStatus.name || null,
      email: userStatus.email || null,
      pro: Boolean(userStatus.pro),
      profilePictureUrl: userStatus.profilePictureUrl || null,
      teamId: userStatus.teamId || null,
      teamStatus: userStatus.teamStatus || null,
      tierId: userTier.id || null,
      tierName: userTier.name || planInfo.planName || null,
      tierDescription: userTier.description || null,
      g1Tier: userStatus.g1Tier || null,
      hasUsedAntigravity: Boolean(userStatus.hasUsedAntigravity),
      upgradeSubscriptionUri: userTier.upgradeSubscriptionUri || null,
      upgradeButtonText: userTier.upgradeButtonText || null,
    },
    plan: {
      planName: planInfo.planName || userTier.name || null,
      teamsTier: planInfo.teamsTier || null,
      planStart: planStatus.planStart || null,
      planEnd: planStatus.planEnd || null,
      maxNumPremiumChatMessages: toFiniteNumber(planInfo.maxNumPremiumChatMessages),
      maxNumChatInputTokens: toFiniteNumber(planInfo.maxNumChatInputTokens),
      features: {
        hasAutocompleteFastMode: Boolean(planInfo.hasAutocompleteFastMode),
        allowStickyPremiumModels: Boolean(planInfo.allowStickyPremiumModels),
        allowPremiumCommandModels: Boolean(planInfo.allowPremiumCommandModels),
        hasForgeAccess: Boolean(planInfo.hasForgeAccess),
        hasTabToJump: Boolean(planInfo.hasTabToJump),
        disableCodeSnippetTelemetry: Boolean(planInfo.disableCodeSnippetTelemetry),
      },
    },
    credits: {
      prompt: normalizeCreditPool(
        planStatus.availablePromptCredits,
        planStatus.usedPromptCredits ?? userStatus.userUsedPromptCredits,
      ),
      flow: normalizeCreditPool(
        planStatus.availableFlowCredits,
        planStatus.usedFlowCredits ?? userStatus.userUsedFlowCredits,
      ),
      flex: normalizeCreditPool(
        planStatus.availableFlexCredits,
        planStatus.usedFlexCredits,
      ),
    },
    topUp: {
      enabled: Boolean(topUp.topUpEnabled),
      transactionStatus: topUp.topUpTransactionStatus || null,
      monthlyAmount: toFiniteNumber(topUp.monthlyTopUpAmount),
      spent: toFiniteNumber(topUp.topUpSpent),
      increment: toFiniteNumber(topUp.topUpIncrement),
      criteriaMet: Boolean(topUp.topUpCriteriaMet),
    },
    models,
    modelSorts: userStatus.cascadeModelConfigData?.clientModelSorts || [],
  };
}

/**
 * Calls the Language Server `GetUserStatus` Connect-RPC endpoint on 127.0.0.1.
 * Scopes `rejectUnauthorized: false` strictly to this loopback request,
 * validates the target port fail-closed, and pins/reports the peer SHA-256
 * certificate fingerprint on `secureConnect`.
 * @param {{
 *   port: number,
 *   csrfToken: string,
 *   protocol?: 'https'|'http',
 *   timeoutMs?: number,
 *   expectedFingerprint256?: string | null,
 *   onPeerCertificate?: ((fingerprint256: string) => void) | null,
 * }} options
 * @returns {Promise<object>}
 */
export function callGetUserStatus({
  port,
  csrfToken,
  protocol = "https",
  timeoutMs = DEFAULT_RPC_TIMEOUT_MS,
  expectedFingerprint256 = null,
  onPeerCertificate = null,
}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    const err = new Error(`Invalid Language Server port: ${String(port)}`);
    err.code = "ERR_INVALID_PORT";
    return Promise.reject(err);
  }
  if (protocol !== "http" && protocol !== "https") {
    const err = new Error(
      `Unsupported Language Server protocol: ${String(protocol)}`,
    );
    err.code = "ERR_INVALID_PROTOCOL";
    return Promise.reject(err);
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const settleResolve = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const settleReject = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const transport = protocol === "http" ? http : https;
    const bodyStr = JSON.stringify({
      metadata: {
        ideName: "antigravity",
        extensionName: "antigravity",
        locale: "en",
      },
    });

    const reqOptions = {
      hostname: "127.0.0.1",
      port,
      path: GET_USER_STATUS_PATH,
      method: "POST",
      timeout: timeoutMs,
      // Disable connection pooling so each RPC performs a fresh handshake and pin verification.
      agent: false,
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "X-Codeium-Csrf-Token": csrfToken,
        "Content-Length": Buffer.byteLength(bodyStr),
      },
      // Ephemeral loopback server uses an in-memory self-signed cert; pinned via fingerprint256 below.
      ...(protocol === "https" ? { rejectUnauthorized: false } : {}),
    };

    let peerFingerprint256 = null;
    let pinVerified = protocol !== "https";

    const req = transport.request(reqOptions, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        if (protocol === "https" && !pinVerified) {
          const err = new Error(
            "TLS peer certificate was not verified before response completed",
          );
          err.code = "ERR_TLS_CERT_PIN_MISMATCH";
          return settleReject(err);
        }
        const rawText = Buffer.concat(chunks).toString("utf8");
        if (res.statusCode && res.statusCode >= 400) {
          const err = new Error(
            `Language Server returned HTTP ${res.statusCode}`,
          );
          err.statusCode = res.statusCode;
          return settleReject(err);
        }
        try {
          const parsed = rawText ? JSON.parse(rawText) : {};
          if (peerFingerprint256 && parsed && typeof parsed === "object") {
            Object.defineProperty(parsed, "peerFingerprint256", {
              value: peerFingerprint256,
              enumerable: false,
              configurable: true,
            });
          }
          return settleResolve(parsed);
        } catch (parseErr) {
          return settleReject(
            new Error(`Invalid JSON from GetUserStatus: ${parseErr.message}`),
          );
        }
      });
    });

    if (protocol === "https") {
      req.on("socket", (socket) => {
        const verifyPeerCertificate = () => {
          const peerCert =
            typeof socket.getPeerCertificate === "function"
              ? socket.getPeerCertificate(true)
              : null;
          const fingerprint = peerCert?.fingerprint256 || null;

          if (!fingerprint) {
            const err = new Error(
              "Language Server TLS peer certificate fingerprint256 is missing",
            );
            err.code = "ERR_TLS_CERT_MISSING";
            req.destroy(err);
            settleReject(err);
            return;
          }

          if (expectedFingerprint256 && fingerprint !== expectedFingerprint256) {
            const err = new Error(
              "TLS certificate fingerprint mismatch for Language Server",
            );
            err.code = "ERR_TLS_CERT_PIN_MISMATCH";
            err.status = 502;
            req.destroy(err);
            settleReject(err);
            return;
          }

          peerFingerprint256 = fingerprint;
          pinVerified = true;
          if (typeof onPeerCertificate === "function") {
            onPeerCertificate(fingerprint);
          }
        };

        if (
          socket.connecting ||
          !socket.encrypted ||
          !socket.getPeerCertificate?.(true)?.fingerprint256
        ) {
          socket.once("secureConnect", verifyPeerCertificate);
        } else {
          verifyPeerCertificate();
        }
      });
    }

    req.on("timeout", () => {
      const err = new Error("Language Server GetUserStatus request timed out");
      err.code = "ETIMEDOUT";
      req.destroy(err);
    });

    req.on("error", (err) => settleReject(err));
    req.write(bodyStr);
    req.end();
  });
}

function buildPortProbeOrder(instance) {
  const ordered = [];
  const seen = new Set();

  const pushUnique = (port, protocol) => {
    const key = `${protocol}:${port}`;
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push({ port, protocol });
    }
  };

  if (instance.httpsPortHint) {
    pushUnique(instance.httpsPortHint, "https");
  }
  if (instance.httpPortHint) {
    pushUnique(instance.httpPortHint, "http");
  }
  for (const port of instance.ports || []) {
    pushUnique(port, "https");
    pushUnique(port, "http");
  }
  return ordered;
}

/**
 * Reads the persisted usage snapshot from `hubDb`.
 * @param {object} hubDb
 * @returns {{ data: object, fetchedAt: string, sourceIde: string | null } | null}
 */
export function readCachedUsageSnapshot(hubDb) {
  if (!hubDb || typeof hubDb.get !== "function") return null;
  try {
    const row = hubDb.get(
      "SELECT payload_json, source_ide, fetched_at FROM usage_snapshots WHERE cache_key = ?",
      USAGE_CACHE_KEY,
    );
    if (!row?.payload_json) return null;
    const data = JSON.parse(row.payload_json);
    return {
      data,
      fetchedAt: row.fetched_at,
      sourceIde: row.source_ide || null,
    };
  } catch {
    return null;
  }
}

/**
 * Persists a sanitized usage snapshot to `hubDb`.
 * @param {object} hubDb
 * @param {{ data: object, fetchedAt: string, sourceIde: string | null }} snapshot
 */
export function writeCachedUsageSnapshot(hubDb, snapshot) {
  if (!hubDb || typeof hubDb.run !== "function") return;
  const nowIso = new Date().toISOString();
  hubDb.run(
    `INSERT INTO usage_snapshots (cache_key, payload_json, source_ide, fetched_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       payload_json = excluded.payload_json,
       source_ide = excluded.source_ide,
       fetched_at = excluded.fetched_at,
       updated_at = excluded.updated_at`,
    USAGE_CACHE_KEY,
    JSON.stringify(snapshot.data),
    snapshot.sourceIde || null,
    snapshot.fetchedAt || nowIso,
    nowIso,
  );
}

/**
 * Deletes the persisted usage snapshot from `hubDb`.
 * @param {object} hubDb
 * @returns {boolean}
 */
export function clearCachedUsageSnapshot(hubDb) {
  if (!hubDb || typeof hubDb.run !== "function") return false;
  const res = hubDb.run(
    "DELETE FROM usage_snapshots WHERE cache_key = ?",
    USAGE_CACHE_KEY,
  );
  return Number(res?.changes || 0) > 0;
}

async function fetchUsageInternal({
  hubDb,
  discoverFn = discoverLanguageServerInstances,
  rpcCallFn = callGetUserStatus,
  forceRefresh = false,
}) {
  if (forceRefresh) {
    cachedEndpoint = null;
  }

  // 1. Fast path: reuse active in-memory endpoint if still responsive
  if (cachedEndpoint) {
    try {
      const raw = await rpcCallFn({
        port: cachedEndpoint.port,
        csrfToken: cachedEndpoint.csrfToken,
        protocol: cachedEndpoint.protocol,
        ...(cachedEndpoint.protocol === "https" && cachedEndpoint.fingerprint256
          ? { expectedFingerprint256: cachedEndpoint.fingerprint256 }
          : {}),
      });
      const data = normalizeUserStatusResponse(raw);
      const fetchedAt = new Date().toISOString();
      const snapshot = {
        data,
        fetchedAt,
        sourceIde: cachedEndpoint.ideName || "antigravity",
      };
      writeCachedUsageSnapshot(hubDb, snapshot);
      return {
        available: true,
        source: "live",
        reason: null,
        data,
        fetchedAt,
        cached: snapshot,
        diagnostics: {
          pid: cachedEndpoint.pid,
          port: cachedEndpoint.port,
          protocol: cachedEndpoint.protocol,
          ideName: cachedEndpoint.ideName,
          cachedEndpointReused: true,
        },
      };
    } catch (err) {
      cachedEndpoint = null;
      if (err?.code === "ERR_TLS_CERT_PIN_MISMATCH") {
        throw err;
      }
    }
  }

  // 2. Discover running Language Server instances
  const discovery = await discoverFn();
  for (const instance of discovery.instances || []) {
    const probes = buildPortProbeOrder(instance);
    for (const probe of probes) {
      try {
        let peerFingerprint256 = null;
        const raw = await rpcCallFn({
          port: probe.port,
          csrfToken: instance.csrfToken,
          protocol: probe.protocol,
          ...(probe.protocol === "https"
            ? {
                onPeerCertificate: (fp) => {
                  peerFingerprint256 = fp;
                },
              }
            : {}),
        });
        const resolvedFingerprint256 =
          probe.protocol === "https"
            ? peerFingerprint256 || raw?.peerFingerprint256 || null
            : null;
        const data = normalizeUserStatusResponse(raw);
        const fetchedAt = new Date().toISOString();
        cachedEndpoint = {
          pid: instance.pid,
          port: probe.port,
          protocol: probe.protocol,
          csrfToken: instance.csrfToken,
          ideName: instance.ideName,
          ...(resolvedFingerprint256
            ? { fingerprint256: resolvedFingerprint256 }
            : {}),
        };
        const snapshot = {
          data,
          fetchedAt,
          sourceIde: instance.ideName || "antigravity",
        };
        writeCachedUsageSnapshot(hubDb, snapshot);
        return {
          available: true,
          source: "live",
          reason: null,
          data,
          fetchedAt,
          cached: snapshot,
          diagnostics: {
            pid: instance.pid,
            port: probe.port,
            protocol: probe.protocol,
            ideName: instance.ideName,
            cachedEndpointReused: false,
          },
        };
      } catch {
        // Try next port/protocol candidate
      }
    }
  }

  // 3. No live instance reachable -> return unavailable with persisted snapshot fallback
  const cached = readCachedUsageSnapshot(hubDb);
  const reason = discovery.diagnostics?.unexposedCliRunning
    ? "NO_CSRF_TOKEN_EXPOSED"
    : "NO_RUNNING_INSTANCE";

  return {
    available: false,
    source: cached ? "cached" : "none",
    reason,
    data: null,
    fetchedAt: null,
    cached,
    diagnostics: discovery.diagnostics || {
      processFound: false,
      instanceCount: 0,
      unexposedCliRunning: false,
      errors: [],
    },
  };
}

/**
 * Fetches live Antigravity usage & quota from a running Language Server,
 * falling back to the last persisted snapshot in `hubDb` when unavailable.
 * Uses single-flight deduplication for concurrent requests.
 */
export async function getUsageAndQuota(options = {}) {
  const isCustomTestDeps = Boolean(options.discoverFn || options.rpcCallFn);
  if (isCustomTestDeps) {
    return fetchUsageInternal(options);
  }
  if (!inFlightUsagePromise) {
    inFlightUsagePromise = fetchUsageInternal(options).finally(() => {
      inFlightUsagePromise = null;
    });
  }
  return inFlightUsagePromise;
}

/**
 * Resolves and spawns Antigravity IDE detached on the host OS.
 * @param {{ platform?: string, findExecFn?: Function, existsFn?: Function, spawnFn?: Function, env?: NodeJS.ProcessEnv, homeDir?: string }} [options]
 * @returns {{ launched: boolean, command: string, platform: string }}
 */
export function launchAntigravityIde(options = {}) {
  const platform = options.platform || process.platform;
  const findExecFn = options.findExecFn || findExecutableInPathSync;
  const existsFn = options.existsFn || fs.existsSync;
  const spawnFn = options.spawnFn || spawn;
  const env = options.env || process.env;
  const homeDir = options.homeDir || os.homedir();

  let cmd = null;
  let args = [];

  if (platform === "win32") {
    const localAppData =
      env.LOCALAPPDATA || path.win32.join(homeDir, "AppData", "Local");
    const candidates = [
      findExecFn("antigravity", { platform }),
      path.win32.join(localAppData, "Programs", "Antigravity", "Antigravity.exe"),
    ].filter(Boolean);
    cmd = candidates.find((p) => p === findExecFn("antigravity", { platform }) || existsFn(p)) || null;
  } else if (platform === "darwin") {
    const cliPath = findExecFn("antigravity", { platform });
    if (cliPath) {
      cmd = cliPath;
    } else if (existsFn("/Applications/Antigravity.app")) {
      cmd = "open";
      args = ["-a", "Antigravity"];
    }
  } else {
    const cliPath = findExecFn("antigravity", { platform });
    const fallbackPaths = [
      path.join(homeDir, ".local", "share", "Antigravity", "antigravity"),
      "/opt/Antigravity/antigravity",
      "/usr/share/antigravity/antigravity",
    ];
    cmd = cliPath || fallbackPaths.find((p) => existsFn(p)) || null;
  }

  if (!cmd) {
    throw createHttpError(
      404,
      "ANTIGRAVITY_NOT_FOUND",
      "Antigravity IDE executable was not found on this machine.",
    );
  }

  spawnDetachedProcess(spawnFn, cmd, args);
  return {
    launched: true,
    command: args.length ? `${cmd} ${args.join(" ")}` : cmd,
    platform,
  };
}
