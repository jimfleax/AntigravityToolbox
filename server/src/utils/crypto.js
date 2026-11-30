import crypto from "node:crypto";
import fs from "node:fs";
import { pipeline } from "node:stream/promises";

export const SALT_LENGTH = 64;
export const IV_LENGTH = 16;
export const TAG_LENGTH = 16;
export const KEY_LENGTH = 32;
export const ALGORITHM = "aes-256-gcm";
export const CANARY_PLAINTEXT = "antigravity-hub-canary-v1";

function createCryptoError(code, message) {
  const err = new Error(`${code}: ${message}`);
  err.code = code;
  return err;
}

function assertMasterKey(masterKey) {
  if (typeof masterKey !== "string" || masterKey.length === 0) {
    throw createCryptoError(
      "CRYPTO_KEY_MISSING",
      "Master encryption key is missing or empty.",
    );
  }
}

/**
 * Encrypts a UTF-8 plaintext string using AES-256-GCM with a random 64-byte scrypt salt and 16-byte IV.
 * @param {string} plaintext
 * @param {string} masterKey
 * @returns {string} base64 encoded payload [salt(64) || iv(16) || authTag(16) || ciphertext]
 */
export function encrypt(plaintext, masterKey) {
  assertMasterKey(masterKey);
  if (typeof plaintext !== "string") {
    throw createCryptoError(
      "CRYPTO_ENCRYPT_ERROR",
      "Plaintext must be a string.",
    );
  }

  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = crypto.scryptSync(masterKey, salt, KEY_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([salt, iv, authTag, encrypted]).toString("base64");
}

/**
 * Decrypts a base64 AES-256-GCM payload produced by encrypt(). Fails closed on tampering or wrong key.
 * @param {string} encodedPayload
 * @param {string} masterKey
 * @returns {string}
 */
export function decrypt(encodedPayload, masterKey) {
  assertMasterKey(masterKey);
  if (typeof encodedPayload !== "string" || encodedPayload.length === 0) {
    throw createCryptoError(
      "CRYPTO_DECRYPT_ERROR",
      "Encrypted payload is empty.",
    );
  }

  const minLength = SALT_LENGTH + IV_LENGTH + TAG_LENGTH;
  let data;
  try {
    data = Buffer.from(encodedPayload, "base64");
  } catch {
    throw createCryptoError("CRYPTO_DECRYPT_ERROR", "Invalid base64 payload.");
  }

  if (data.length < minLength) {
    throw createCryptoError(
      "CRYPTO_DECRYPT_ERROR",
      "Encrypted payload is truncated.",
    );
  }

  const salt = data.subarray(0, SALT_LENGTH);
  const iv = data.subarray(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const authTag = data.subarray(SALT_LENGTH + IV_LENGTH, minLength);
  const ciphertext = data.subarray(minLength);

  try {
    const key = crypto.scryptSync(masterKey, salt, KEY_LENGTH);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw createCryptoError(
      "CRYPTO_DECRYPT_ERROR",
      "Failed to decrypt payload.",
    );
  }
}

/**
 * Returns lowercase hex SHA-256 digest of a string or Buffer.
 * @param {string|Buffer} value
 * @returns {string}
 */
export function sha256Hex(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

/**
 * Constant-time string comparison. Returns false if either argument is not a string or lengths differ.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function timingSafeEqualStrings(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Encrypts the fixed canary token under a user passphrase for fast wrong-passphrase rejection.
 * @param {string} passphrase
 * @returns {string}
 */
export function createPassphraseCanary(passphrase) {
  return encrypt(CANARY_PLAINTEXT, passphrase);
}

/**
 * Verifies a user passphrase against an encrypted canary token.
 * @param {string} canary
 * @param {string} passphrase
 * @returns {boolean}
 */
export function verifyPassphraseCanary(canary, passphrase) {
  if (!canary || typeof passphrase !== "string" || !passphrase) {
    return false;
  }
  try {
    return decrypt(canary, passphrase) === CANARY_PLAINTEXT;
  } catch {
    return false;
  }
}

/**
 * Encrypts a binary file using AES-256-GCM: [64B salt || 16B iv || 16B authTag || ciphertext].
 * @param {string} srcPath
 * @param {string} destPath
 * @param {string} passphrase
 * @returns {Promise<void>}
 */
export async function encryptFileAes256Gcm(srcPath, destPath, passphrase) {
  assertMasterKey(passphrase);
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = crypto.scryptSync(passphrase, salt, KEY_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const tmpDest = `${destPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    const out = fs.createWriteStream(tmpDest);
    out.write(Buffer.concat([salt, iv, Buffer.alloc(TAG_LENGTH)]));
    await pipeline(fs.createReadStream(srcPath), cipher, out);
    const authTag = cipher.getAuthTag();
    const fd = fs.openSync(tmpDest, "r+");
    try {
      fs.writeSync(fd, authTag, 0, TAG_LENGTH, SALT_LENGTH + IV_LENGTH);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpDest, destPath);
  } catch (err) {
    fs.rmSync(tmpDest, { force: true });
    fs.rmSync(destPath, { force: true });
    throw err;
  }
}

/**
 * Decrypts a binary file produced by encryptFileAes256Gcm(). Fails closed and removes destPath on tamper/wrong passphrase.
 * @param {string} srcPath
 * @param {string} destPath
 * @param {string} passphrase
 * @returns {Promise<void>}
 */
export async function decryptFileAes256Gcm(srcPath, destPath, passphrase) {
  assertMasterKey(passphrase);
  const headerLen = SALT_LENGTH + IV_LENGTH + TAG_LENGTH;
  const stat = fs.statSync(srcPath);
  if (stat.size < headerLen) {
    throw createCryptoError(
      "CRYPTO_DECRYPT_ERROR",
      "Encrypted file is truncated.",
    );
  }

  const header = Buffer.alloc(headerLen);
  const fd = fs.openSync(srcPath, "r");
  try {
    fs.readSync(fd, header, 0, headerLen, 0);
  } finally {
    fs.closeSync(fd);
  }

  const salt = header.subarray(0, SALT_LENGTH);
  const iv = header.subarray(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const authTag = header.subarray(SALT_LENGTH + IV_LENGTH, headerLen);
  const key = crypto.scryptSync(passphrase, salt, KEY_LENGTH);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const tmpDest = `${destPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    await pipeline(
      fs.createReadStream(srcPath, { start: headerLen }),
      decipher,
      fs.createWriteStream(tmpDest),
    );
    fs.renameSync(tmpDest, destPath);
  } catch {
    fs.rmSync(tmpDest, { force: true });
    fs.rmSync(destPath, { force: true });
    throw createCryptoError("CRYPTO_DECRYPT_ERROR", "Failed to decrypt file.");
  }
}
