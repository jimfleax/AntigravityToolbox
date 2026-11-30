import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getAntigravityPaths } from "../config/paths.js";

const AUTH_SECRET_CONTEXT = "antigravity-hub:auth-secret:v1";

function createSecretStoreError(code, message) {
  const err = new Error(`${code}: ${message}`);
  err.code = code;
  return err;
}

function deriveAuthSecretFromMaster(masterKey) {
  return crypto
    .createHmac("sha256", masterKey)
    .update(AUTH_SECRET_CONTEXT)
    .digest("hex");
}

function assertSafeKeyfile(filePath) {
  const stat = fs.lstatSync(filePath);
  if (stat.isSymbolicLink()) {
    throw createSecretStoreError(
      "SYMLINK_NOT_ALLOWED",
      `Keyfile must not be a symlink: ${filePath}`,
    );
  }
  if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
    throw createSecretStoreError(
      "INSECURE_KEYFILE_PERMISSIONS",
      `Keyfile permissions must be 0600 (no group/other access): ${filePath}`,
    );
  }
}

function readOrCreateKeyfile(keyPath) {
  fs.mkdirSync(path.dirname(keyPath), { recursive: true, mode: 0o700 });
  if (fs.existsSync(keyPath)) {
    assertSafeKeyfile(keyPath);
    const content = fs.readFileSync(keyPath, "utf8").trim();
    if (!content) {
      throw createSecretStoreError(
        "SECRET_STORE_CORRUPT",
        `Keyfile is empty: ${keyPath}`,
      );
    }
    return content;
  }

  const generated = crypto.randomBytes(32).toString("hex");
  const flags =
    fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL;
  const fd = fs.openSync(keyPath, flags, 0o600);
  try {
    fs.writeFileSync(fd, `${generated}\n`, "utf8");
  } finally {
    fs.closeSync(fd);
  }
  return generated;
}

function readOrCreateSafeStorageFile(safePath, secretProvider) {
  fs.mkdirSync(path.dirname(safePath), { recursive: true, mode: 0o700 });
  let stat = null;
  try {
    stat = fs.lstatSync(safePath);
  } catch (err) {
    if (err.code !== "ENOENT") {
      throw err;
    }
  }

  if (stat) {
    if (stat.isSymbolicLink()) {
      throw createSecretStoreError(
        "SYMLINK_NOT_ALLOWED",
        `Secret file must not be a symlink: ${safePath}`,
      );
    }
    try {
      const encryptedBuf = fs.readFileSync(safePath);
      const decrypted = secretProvider.decryptString(encryptedBuf).trim();
      if (!decrypted) {
        throw new Error("Empty decrypted secret");
      }
      return decrypted;
    } catch {
      throw createSecretStoreError(
        "SECRET_STORE_CORRUPT",
        `Failed to decrypt Electron safeStorage file: ${safePath}`,
      );
    }
  }

  const generated = crypto.randomBytes(32).toString("hex");
  const encryptedBuf = secretProvider.encryptString(generated);
  const flags =
    fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL;
  const fd = fs.openSync(safePath, flags, 0o600);
  try {
    fs.writeFileSync(fd, encryptedBuf);
  } finally {
    fs.closeSync(fd);
  }
  return generated;
}

/**
 * Creates a lazy-initialized secret store following precedence:
 * 1. env (HUB_ENCRYPTION_KEY / AUTH_SECRET)
 * 2. Electron safeStorage (secrets.safe)
 * 3. CLI 0600 keyfile (master.key)
 * @param {{ rootDir?: string, secretProvider?: object, env?: NodeJS.ProcessEnv }} [options]
 */
export function createSecretStore(options = {}) {
  const { rootDir, secretProvider, env = process.env } = options;

  let cachedMasterKey = null;
  let cachedAuthSecret = null;
  let cachedSource = null;

  function resolveKeys() {
    if (cachedMasterKey !== null) {
      return;
    }

    const envMaster =
      typeof env.HUB_ENCRYPTION_KEY === "string"
        ? env.HUB_ENCRYPTION_KEY.trim()
        : "";
    const envAuth =
      typeof env.AUTH_SECRET === "string" ? env.AUTH_SECRET.trim() : "";

    if (envMaster) {
      cachedMasterKey = envMaster;
      cachedAuthSecret = envAuth || deriveAuthSecretFromMaster(envMaster);
      cachedSource = "env";
      return;
    }

    const paths = getAntigravityPaths(rootDir);
    const canUseSafeStorage =
      secretProvider &&
      typeof secretProvider.isEncryptionAvailable === "function" &&
      secretProvider.isEncryptionAvailable();

    if (canUseSafeStorage) {
      cachedMasterKey = readOrCreateSafeStorageFile(
        paths.hub.secretsSafe,
        secretProvider,
      );
      cachedAuthSecret = envAuth || deriveAuthSecretFromMaster(cachedMasterKey);
      cachedSource = "safeStorage";
      return;
    }

    cachedMasterKey = readOrCreateKeyfile(paths.hub.masterKey);
    cachedAuthSecret = envAuth || deriveAuthSecretFromMaster(cachedMasterKey);
    cachedSource = "keyfile";
  }

  return {
    getMasterKey() {
      resolveKeys();
      return cachedMasterKey;
    },
    getAuthSecret() {
      resolveKeys();
      return cachedAuthSecret;
    },
    getAuthSecretBytes() {
      resolveKeys();
      return Buffer.from(cachedAuthSecret, "utf8");
    },
    getSource() {
      resolveKeys();
      return cachedSource;
    },
  };
}
