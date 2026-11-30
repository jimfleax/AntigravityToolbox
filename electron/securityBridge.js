/**
 * Pure-JS wrappers around Electron safeStorage and BrowserWindow focus controls.
 * Kept separate from electron/main.js so unit tests can verify fail-closed semantics without Electron runtime.
 */

/**
 * Wraps Electron's safeStorage API into a dependency-injected secretProvider.
 * Fails closed with SAFE_STORAGE_UNAVAILABLE if OS keychain encryption is unavailable.
 * @param {object} safeStorageApi
 * @returns {{ isEncryptionAvailable: () => boolean, encryptString: (plaintext: string) => Buffer, decryptString: (encryptedBuffer: Buffer) => string }}
 */
export function createElectronSecretProvider(safeStorageApi) {
  function isEncryptionAvailable() {
    return Boolean(
      safeStorageApi &&
      typeof safeStorageApi.isEncryptionAvailable === "function" &&
      safeStorageApi.isEncryptionAvailable(),
    );
  }

  function assertAvailable() {
    if (!isEncryptionAvailable()) {
      const err = new Error("OS safeStorage encryption is unavailable");
      err.code = "SAFE_STORAGE_UNAVAILABLE";
      err.status = 503;
      throw err;
    }
  }

  return {
    isEncryptionAvailable,
    encryptString(plaintext) {
      assertAvailable();
      return safeStorageApi.encryptString(String(plaintext));
    },
    decryptString(encryptedBuffer) {
      assertAvailable();
      return safeStorageApi.decryptString(encryptedBuffer);
    },
  };
}

/**
 * Restores, shows, and focuses an Electron BrowserWindow if still alive.
 * @param {object|null} win
 * @returns {{ success: boolean }}
 */
export function focusBrowserWindow(win) {
  if (!win || (typeof win.isDestroyed === "function" && win.isDestroyed())) {
    return { success: false };
  }

  if (
    typeof win.isMinimized === "function" &&
    win.isMinimized() &&
    typeof win.restore === "function"
  ) {
    win.restore();
  }
  if (typeof win.show === "function") {
    win.show();
  }
  if (typeof win.focus === "function") {
    win.focus();
  }

  return { success: true };
}

/**
 * Validates that an external URL uses strictly http: or https: protocol before shell.openExternal().
 * @param {unknown} rawUrl
 * @returns {boolean}
 */
export function isAllowedExternalUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Checks whether a navigation URL matches an exact allowed local app origin.
 * @param {unknown} rawUrl
 * @param {number} boundServerPort
 * @returns {boolean}
 */
export function isAllowedLocalAppNavigation(rawUrl, boundServerPort) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return false;
  }
  try {
    const { origin } = new URL(rawUrl);
    const allowedOrigins = new Set([
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ]);
    if (Number.isInteger(boundServerPort) && boundServerPort > 0) {
      allowedOrigins.add(`http://127.0.0.1:${boundServerPort}`);
    }
    return allowedOrigins.has(origin);
  } catch {
    return false;
  }
}
