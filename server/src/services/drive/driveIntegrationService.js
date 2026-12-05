import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import {
  encrypt,
  decrypt,
  sha256Hex,
  timingSafeEqualStrings,
  unsealCookieValue,
} from "../../utils/crypto.js";
import { createHttpError } from "../../utils/httpError.js";
import {
  DRIVE_FILE_SCOPE,
  OAuthNotConfiguredError,
  TokenRevokedError,
  buildGoogleAuthUrl,
  generateOAuthState,
  generatePkcePair,
  generateTxSecret,
  hasDriveFileScope,
  redactSecrets,
  resolveGoogleOAuthConfig,
} from "../../utils/oauth/google.js";
import {
  OAUTH_TX_TTL_MS,
  buildLoopbackCallbackUri,
  resolveFrontendOrigin,
  sanitizeRedirectTo,
} from "../authService.js";
import { clearDriveCredentials } from "./driveAdapter.js";

export const INTEGRATION_STATE_COOKIE_NAME = "agy_integration_state";
const quotaCache = new Map();
const QUOTA_CACHE_TTL_MS = 15_000;

function buildDriveCallbackUri(req) {
  return buildLoopbackCallbackUri(
    req,
    "/api/integrations/google-drive/callback",
  );
}

function appendDriveError(redirectPath, errorCode) {
  const sep = redirectPath.includes("?") ? "&" : "?";
  return `${redirectPath}${sep}drive_error=${encodeURIComponent(errorCode)}`;
}

function appendDriveConnected(redirectPath) {
  const sep = redirectPath.includes("?") ? "&" : "?";
  return `${redirectPath}${sep}drive_connected=1`;
}

async function signDriveStateJwt({
  secretStore,
  nonce,
  ownerId,
  mode,
  txId,
  nowMs = Date.now(),
}) {
  const authSecretBytes = secretStore.getAuthSecretBytes();
  return new SignJWT({
    nonce,
    ownerId,
    flow: "drive",
    mode,
    ...(txId ? { txId } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(Math.floor(nowMs / 1000))
    .setExpirationTime("5m")
    .sign(authSecretBytes);
}

export async function initiateWebDriveConnect({
  hubDb,
  secretStore,
  env,
  req,
  ownerId,
  email,
}) {
  const redirectTo = sanitizeRedirectTo(req.query?.redirectTo || "/sync");
  const oauthConfig = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
  if (!oauthConfig.configured) {
    return {
      configured: false,
      redirectUrl: appendDriveError(redirectTo, "oauth_not_configured"),
    };
  }

  const nonce = generateOAuthState();
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const stateJwt = await signDriveStateJwt({
    secretStore,
    nonce,
    ownerId,
    mode: "web",
  });
  const nowMs = Date.now();
  const txId = crypto.randomUUID();

  hubDb.run(
    `INSERT INTO oauth_transactions (
      tx_id, tx_secret_hash, flow, mode, owner_id, state, code_verifier_enc, redirect_to, status, expires_at, created_at
    ) VALUES (?, ?, 'drive', 'web', ?, ?, ?, ?, 'pending', ?, ?)`,
    txId,
    crypto.randomBytes(32).toString("hex"),
    ownerId,
    nonce,
    encrypt(codeVerifier, secretStore.getMasterKey()),
    redirectTo,
    new Date(nowMs + OAUTH_TX_TTL_MS).toISOString(),
    new Date(nowMs).toISOString(),
  );

  const callbackUri = buildDriveCallbackUri(req);
  const authUrl = buildGoogleAuthUrl({
    clientId: oauthConfig.clientId,
    redirectUri: callbackUri,
    state: stateJwt,
    codeChallenge,
    scopes: [DRIVE_FILE_SCOPE],
    accessType: "offline",
    prompt: "consent",
    includeGrantedScopes: true,
    loginHint: email,
  });

  return {
    configured: true,
    nonce,
    stateJwt,
    authUrl,
  };
}

export async function initiateElectronDriveTx({
  hubDb,
  secretStore,
  env,
  req,
  ownerId,
  email,
}) {
  const oauthConfig = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
  if (!oauthConfig.configured) {
    throw new OAuthNotConfiguredError();
  }

  const txId = crypto.randomUUID();
  const txSecret = generateTxSecret();
  const nonce = generateOAuthState();
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const stateJwt = await signDriveStateJwt({
    secretStore,
    nonce,
    ownerId,
    mode: "electron",
    txId,
  });
  const nowMs = Date.now();
  const expiresAt = new Date(nowMs + OAUTH_TX_TTL_MS).toISOString();

  hubDb.run(
    `INSERT INTO oauth_transactions (
      tx_id, tx_secret_hash, flow, mode, owner_id, state, code_verifier_enc, redirect_to, status, expires_at, created_at
    ) VALUES (?, ?, 'drive', 'electron', ?, ?, ?, '/sync', 'pending', ?, ?)`,
    txId,
    sha256Hex(txSecret),
    ownerId,
    nonce,
    encrypt(codeVerifier, secretStore.getMasterKey()),
    expiresAt,
    new Date(nowMs).toISOString(),
  );

  const redirectUri = buildDriveCallbackUri(req);
  const authUrl = buildGoogleAuthUrl({
    clientId: oauthConfig.clientId,
    redirectUri,
    state: stateJwt,
    codeChallenge,
    scopes: [DRIVE_FILE_SCOPE],
    accessType: "offline",
    prompt: "consent",
    includeGrantedScopes: true,
    loginHint: email,
  });

  return { txId, txSecret, authUrl, expiresAt };
}

export async function handleDriveCallback({
  hubDb,
  secretStore,
  oauthProvider,
  env,
  req,
  electronHooks,
}) {
  const { code, state: rawState, error: oauthError } = req.query || {};
  const frontendOrigin = resolveFrontendOrigin(req) || "";

  const buildWebRedirect = (targetPath) =>
    frontendOrigin ? `${frontendOrigin}${targetPath}` : targetPath;

  if (!rawState || typeof rawState !== "string") {
    return {
      kind: "redirect",
      clearStateCookie: true,
      location: buildWebRedirect(
        appendDriveError("/sync", "drive_failed_state"),
      ),
    };
  }

  let claims;
  try {
    const verified = await jwtVerify(
      rawState,
      secretStore.getAuthSecretBytes(),
      { algorithms: ["HS256"] },
    );
    claims = verified.payload;
  } catch {
    return {
      kind: "redirect",
      clearStateCookie: true,
      location: buildWebRedirect(
        appendDriveError("/sync", "drive_failed_state"),
      ),
    };
  }

  if (claims?.flow !== "drive" || !claims?.nonce || !claims?.ownerId) {
    return {
      kind: "redirect",
      clearStateCookie: true,
      location: buildWebRedirect(
        appendDriveError("/sync", "drive_failed_state"),
      ),
    };
  }

  const isElectron = claims.mode === "electron";
  if (!isElectron) {
    const rawCookieNonce = req.cookies?.[INTEGRATION_STATE_COOKIE_NAME];
    const cookieNonce = unsealCookieValue(
      rawCookieNonce,
      secretStore.getAuthSecretBytes(),
    );
    if (!timingSafeEqualStrings(cookieNonce, claims.nonce)) {
      return {
        kind: "redirect",
        clearStateCookie: true,
        location: buildWebRedirect(
          appendDriveError("/sync", "drive_failed_state"),
        ),
      };
    }
  }

  const txRow = hubDb.get(
    "SELECT * FROM oauth_transactions WHERE state = ? AND flow = ?",
    claims.nonce,
    "drive",
  );
  if (!txRow || txRow.owner_id !== claims.ownerId) {
    return isElectron
      ? {
          kind: "electron_html",
          status: 400,
          success: false,
          errorCode: "drive_failed_state",
          clearStateCookie: false,
        }
      : {
          kind: "redirect",
          clearStateCookie: true,
          location: buildWebRedirect(
            appendDriveError("/sync", "drive_failed_state"),
          ),
        };
  }

  const nowIso = new Date().toISOString();
  const claimResult = hubDb.run(
    `UPDATE oauth_transactions SET status = 'processing'
     WHERE tx_id = ? AND status = 'pending' AND expires_at > ?`,
    txRow.tx_id,
    nowIso,
  );

  if (!claimResult?.changes) {
    return isElectron
      ? {
          kind: "electron_html",
          status: 400,
          success: false,
          errorCode: "drive_tx_expired",
          clearStateCookie: false,
        }
      : {
          kind: "redirect",
          clearStateCookie: true,
          location: buildWebRedirect(
            appendDriveError(txRow.redirect_to || "/sync", "drive_tx_expired"),
          ),
        };
  }

  const fail = (errorCode) => {
    hubDb.run(
      "UPDATE oauth_transactions SET status = ?, error_code = ? WHERE tx_id = ?",
      "failed",
      errorCode,
      txRow.tx_id,
    );
    if (isElectron) {
      electronHooks?.focusWindow?.();
      return {
        kind: "electron_html",
        status: 400,
        success: false,
        errorCode,
        clearStateCookie: false,
      };
    }
    return {
      kind: "redirect",
      clearStateCookie: true,
      location: buildWebRedirect(
        appendDriveError(txRow.redirect_to || "/sync", errorCode),
      ),
    };
  };

  if (oauthError) {
    return fail(
      oauthError === "access_denied" ? "drive_cancelled" : "drive_oauth_error",
    );
  }
  if (!code || typeof code !== "string") {
    return fail("drive_missing_code");
  }

  const oauthConfig = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
  if (!oauthConfig.configured) {
    return fail("oauth_not_configured");
  }

  let codeVerifier;
  try {
    codeVerifier = decrypt(txRow.code_verifier_enc, secretStore.getMasterKey());
  } catch {
    return fail("drive_failed_state");
  }
  const redirectUri = buildDriveCallbackUri(req);

  let tokens;
  try {
    tokens = await oauthProvider.exchangeCodeForTokens({
      code,
      codeVerifier,
      clientId: oauthConfig.clientId,
      clientSecret: oauthConfig.clientSecret,
      redirectUri,
    });
  } catch {
    return fail("drive_exchange_failed");
  }

  if (!hasDriveFileScope(tokens?.scope)) {
    return fail("drive_scope_missing");
  }

  if (!tokens?.refresh_token) {
    return fail("drive_token_missing");
  }

  const refreshEnc = encrypt(tokens.refresh_token, secretStore.getMasterKey());
  hubDb.run(
    "UPDATE users SET drive_refresh_token_enc = ?, drive_connected_at = ?, updated_at = ? WHERE owner_id = ?",
    refreshEnc,
    nowIso,
    nowIso,
    claims.ownerId,
  );
  hubDb.run(
    "UPDATE oauth_transactions SET status = ? WHERE tx_id = ?",
    "completed",
    txRow.tx_id,
  );
  quotaCache.delete(claims.ownerId);

  if (isElectron) {
    electronHooks?.focusWindow?.();
    const user = hubDb.get(
      "SELECT email, name FROM users WHERE owner_id = ?",
      claims.ownerId,
    );
    return {
      kind: "electron_html",
      status: 200,
      success: true,
      user,
      clearStateCookie: false,
    };
  }

  return {
    kind: "redirect",
    clearStateCookie: true,
    location: buildWebRedirect(
      appendDriveConnected(txRow.redirect_to || "/sync"),
    ),
  };
}

export async function getDriveStatus({
  hubDb,
  driveAdapter,
  ownerId,
  refresh = false,
}) {
  const user = hubDb.get(
    "SELECT drive_refresh_token_enc, drive_folder_id FROM users WHERE owner_id = ?",
    ownerId,
  );
  if (!user?.drive_refresh_token_enc) {
    return {
      connected: false,
      folderId: null,
      folderUrl: null,
      quota: null,
      networkOnline: true,
    };
  }

  const cached = quotaCache.get(ownerId);
  if (!refresh && cached && Date.now() - cached.ts < QUOTA_CACHE_TTL_MS) {
    return {
      connected: true,
      folderId: cached.folderId,
      folderUrl: cached.folderId
        ? `https://drive.google.com/drive/folders/${cached.folderId}`
        : null,
      quota: cached.quota,
      networkOnline: true,
    };
  }

  try {
    const folderId = await driveAdapter.ensureRootFolder(ownerId);
    const quota = await driveAdapter.getQuota(ownerId);
    quotaCache.set(ownerId, { folderId, quota, ts: Date.now() });
    return {
      connected: true,
      folderId,
      folderUrl: folderId
        ? `https://drive.google.com/drive/folders/${folderId}`
        : null,
      quota,
      networkOnline: true,
    };
  } catch (err) {
    if (err instanceof TokenRevokedError) {
      clearDriveCredentials(hubDb, ownerId);
      quotaCache.delete(ownerId);
      throw createHttpError(
        401,
        "INTEGRATION_ERROR",
        "Google Drive authorization was revoked or expired. Please reconnect Drive.",
      );
    }
    if (err?.code === "CRYPTO_DECRYPT_ERROR") {
      clearDriveCredentials(hubDb, ownerId);
      quotaCache.delete(ownerId);
      throw createHttpError(
        401,
        "INTEGRATION_ERROR",
        "Stored Google Drive credentials could not be decrypted with the current encryption key. Please reconnect Drive.",
      );
    }
    if (
      err instanceof OAuthNotConfiguredError ||
      err?.code === "OAUTH_NOT_CONFIGURED" ||
      err?.code === "INTEGRATION_NOT_CONNECTED"
    ) {
      throw err;
    }
    return {
      connected: true,
      folderId: user.drive_folder_id || cached?.folderId || null,
      folderUrl:
        user.drive_folder_id || cached?.folderId
          ? `https://drive.google.com/drive/folders/${user.drive_folder_id || cached?.folderId}`
          : null,
      quota: cached?.quota || null,
      networkOnline: false,
    };
  }
}

export async function disconnectDrive({
  hubDb,
  secretStore,
  oauthProvider,
  env,
  ownerId,
}) {
  const user = hubDb.get(
    "SELECT drive_refresh_token_enc FROM users WHERE owner_id = ?",
    ownerId,
  );
  if (
    user?.drive_refresh_token_enc &&
    typeof oauthProvider?.revokeToken === "function"
  ) {
    let refreshToken = null;
    let clientSecret = null;
    try {
      refreshToken = decrypt(
        user.drive_refresh_token_enc,
        secretStore.getMasterKey(),
      );
      const oauthConfig = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
      clientSecret = oauthConfig?.clientSecret || null;
      await oauthProvider.revokeToken({ token: refreshToken, clientSecret });
    } catch (err) {
      console.warn(
        "[driveIntegration] Remote token revocation failed:",
        redactSecrets(err, [refreshToken, clientSecret].filter(Boolean)),
      );
    }
  }

  clearDriveCredentials(hubDb, ownerId);
  quotaCache.delete(ownerId);
  return { connected: false };
}
