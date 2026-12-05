import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  SALT_LENGTH,
  IV_LENGTH,
  TAG_LENGTH,
  KEY_LENGTH,
  encrypt,
  decrypt,
  sha256Hex,
  timingSafeEqualStrings,
  sealCookieValue,
  unsealCookieValue,
} from "../../src/utils/crypto.js";
import { createSecretStore } from "../../src/utils/secretStore.js";

describe("crypto.js & secretStore.js", () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-crypto-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("crypto.js (AES-256-GCM)", () => {
    const masterKey =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    it("exports expected cryptographic constants", () => {
      expect(SALT_LENGTH).toBe(64);
      expect(IV_LENGTH).toBe(16);
      expect(TAG_LENGTH).toBe(16);
      expect(KEY_LENGTH).toBe(32);
    });

    it("roundtrips ASCII, UTF-8, and JSON secrets", () => {
      const inputs = [
        "simple-ascii-secret-token",
        "utf8-ключ-秘密-🔑-éàü",
        JSON.stringify({
          refresh_token: "1//0gXYZ",
          scope: "openid email profile drive.file",
        }),
      ];

      for (const plaintext of inputs) {
        const encrypted = encrypt(plaintext, masterKey);
        expect(typeof encrypted).toBe("string");
        const raw = Buffer.from(encrypted, "base64");
        expect(raw.length).toBeGreaterThanOrEqual(
          SALT_LENGTH + IV_LENGTH + TAG_LENGTH,
        );
        expect(decrypt(encrypted, masterKey)).toBe(plaintext);
      }
    });

    it("produces distinct ciphertexts and distinct 64-byte salts for identical input", () => {
      const c1 = encrypt("identical-secret", masterKey);
      const c2 = encrypt("identical-secret", masterKey);
      expect(c1).not.toBe(c2);

      const salt1 = Buffer.from(c1, "base64").subarray(0, SALT_LENGTH);
      const salt2 = Buffer.from(c2, "base64").subarray(0, SALT_LENGTH);
      expect(salt1.length).toBe(64);
      expect(salt2.length).toBe(64);
      expect(salt1.equals(salt2)).toBe(false);
    });

    it("throws CRYPTO_DECRYPT_ERROR when mutating 1 byte in salt, iv, authTag, or ciphertext", () => {
      const encrypted = encrypt("sensitive-payload", masterKey);
      const original = Buffer.from(encrypted, "base64");

      const offsets = [
        0, // salt
        SALT_LENGTH, // iv
        SALT_LENGTH + IV_LENGTH, // authTag
        SALT_LENGTH + IV_LENGTH + TAG_LENGTH, // ciphertext
      ];

      for (const offset of offsets) {
        const mutated = Buffer.from(original);
        mutated[offset] = mutated[offset] ^ 0xff;
        expect(() =>
          decrypt(mutated.toString("base64"), masterKey),
        ).toThrowError(/CRYPTO_DECRYPT_ERROR/);
      }
    });

    it("throws CRYPTO_DECRYPT_ERROR on truncated payload (< 96 bytes) or wrong key", () => {
      const truncated = Buffer.alloc(95).toString("base64");
      expect(() => decrypt(truncated, masterKey)).toThrowError(
        /CRYPTO_DECRYPT_ERROR/,
      );

      const encrypted = encrypt("secret-data", masterKey);
      const wrongKey =
        "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
      expect(() => decrypt(encrypted, wrongKey)).toThrowError(
        /CRYPTO_DECRYPT_ERROR/,
      );
    });

    it("fails closed with CRYPTO_KEY_MISSING when masterKey is missing or empty", () => {
      expect(() => encrypt("hello", "")).toThrowError(/CRYPTO_KEY_MISSING/);
      expect(() => encrypt("hello", null)).toThrowError(/CRYPTO_KEY_MISSING/);
      expect(() => decrypt("AAAA", "")).toThrowError(/CRYPTO_KEY_MISSING/);
      expect(() => decrypt("AAAA", undefined)).toThrowError(
        /CRYPTO_KEY_MISSING/,
      );
    });

    it("provides sha256Hex and timingSafeEqualStrings helpers", () => {
      expect(sha256Hex("abc")).toBe(
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      );
      expect(timingSafeEqualStrings("abc123", "abc123")).toBe(true);
      expect(timingSafeEqualStrings("abc123", "abc124")).toBe(false);
      expect(timingSafeEqualStrings("short", "much-longer-string")).toBe(false);
      expect(timingSafeEqualStrings(null, "abc")).toBe(false);
    });

    it("seals and unseals cookie values with enc.v1 AEAD and fails closed on tampering or wrong key", () => {
      const secretBytes = Buffer.from("0123456789abcdef0123456789abcdef", "utf8");
      const wrongSecretBytes = Buffer.from("fedcba9876543210fedcba9876543210", "utf8");
      const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature";

      const sealed = sealCookieValue(jwt, secretBytes);
      expect(sealed.startsWith("enc.v1.")).toBe(true);
      expect(sealed).not.toContain("eyJ");
      expect(unsealCookieValue(sealed, secretBytes)).toBe(jwt);

      // Distinct IVs produce distinct sealed cookies
      const sealed2 = sealCookieValue(jwt, secretBytes);
      expect(sealed2).not.toBe(sealed);

      // Wrong key returns null
      expect(unsealCookieValue(sealed, wrongSecretBytes)).toBeNull();

      // Tampering (both ciphertext/tag bytes and trailing base64url bits) returns null
      const tamperedLast = `${sealed.slice(0, -1)}${sealed.endsWith("A") ? "B" : "A"}`;
      expect(unsealCookieValue(tamperedLast, secretBytes)).toBeNull();
      const midIdx = "enc.v1.".length + 4;
      const tamperedMid = `${sealed.slice(0, midIdx)}${sealed[midIdx] === "A" ? "B" : "A"}${sealed.slice(midIdx + 1)}`;
      expect(unsealCookieValue(tamperedMid, secretBytes)).toBeNull();

      // Non-prefixed, empty, or truncated inputs return null
      expect(unsealCookieValue(jwt, secretBytes)).toBeNull();
      expect(unsealCookieValue("enc.v1.", secretBytes)).toBeNull();
      expect(unsealCookieValue("enc.v1.AAAA", secretBytes)).toBeNull();
      expect(unsealCookieValue(null, secretBytes)).toBeNull();

      // Missing/empty secretBytes fails closed
      expect(() => sealCookieValue(jwt, Buffer.alloc(0))).toThrowError(/CRYPTO_KEY_MISSING/);
      expect(() => unsealCookieValue(sealed, null)).toThrowError(/CRYPTO_KEY_MISSING/);
    });
  });

  describe("secretStore.js", () => {
    it("gives env override precedence over safeStorage and keyfile", () => {
      const store = createSecretStore({
        rootDir: tmpDir,
        env: {
          HUB_ENCRYPTION_KEY: "env-master-key-123",
          AUTH_SECRET: "env-auth-secret-456",
        },
        secretProvider: {
          isEncryptionAvailable: () => true,
          encryptString: () => {
            throw new Error("Should not call safeStorage when env is set");
          },
          decryptString: () => {
            throw new Error("Should not call safeStorage when env is set");
          },
        },
      });

      expect(store.getSource()).toBe("env");
      expect(store.getMasterKey()).toBe("env-master-key-123");
      expect(store.getAuthSecret()).toBe("env-auth-secret-456");
      expect(Buffer.isBuffer(store.getAuthSecretBytes())).toBe(true);
    });

    it("derives authSecret deterministically via HMAC-SHA256 when only HUB_ENCRYPTION_KEY is in env", () => {
      const store1 = createSecretStore({
        rootDir: tmpDir,
        env: { HUB_ENCRYPTION_KEY: "only-master-key" },
      });
      const store2 = createSecretStore({
        rootDir: tmpDir,
        env: { HUB_ENCRYPTION_KEY: "only-master-key" },
      });

      expect(store1.getSource()).toBe("env");
      expect(store1.getAuthSecret()).toBe(store2.getAuthSecret());
      expect(store1.getAuthSecret()).not.toBe("only-master-key");
    });

    it("uses Electron safeStorage to write and read secrets.safe and fails closed on corrupt ciphertext", () => {
      const mockProvider = {
        isEncryptionAvailable: () => true,
        encryptString: (str) => Buffer.from(`ENC:${str}`, "utf8"),
        decryptString: (buf) => {
          const text = buf.toString("utf8");
          if (!text.startsWith("ENC:")) throw new Error("corrupt");
          return text.slice(4);
        },
      };

      const store1 = createSecretStore({
        rootDir: tmpDir,
        secretProvider: mockProvider,
        env: {},
      });
      const key1 = store1.getMasterKey();
      expect(store1.getSource()).toBe("safeStorage");
      expect(key1.length).toBe(64);

      const safeFile = path.join(tmpDir, "antigravity-hub", "secrets.safe");
      expect(fs.existsSync(safeFile)).toBe(true);

      const store2 = createSecretStore({
        rootDir: tmpDir,
        secretProvider: mockProvider,
        env: {},
      });
      expect(store2.getMasterKey()).toBe(key1);

      // Corrupt secrets.safe
      fs.writeFileSync(safeFile, Buffer.from("CORRUPT_BYTES"));
      const storeCorrupt = createSecretStore({
        rootDir: tmpDir,
        secretProvider: mockProvider,
        env: {},
      });
      expect(() => storeCorrupt.getMasterKey()).toThrowError(
        /SECRET_STORE_CORRUPT/,
      );

      // Dangling symlink at secrets.safe must fail closed with SYMLINK_NOT_ALLOWED
      fs.unlinkSync(safeFile);
      fs.symlinkSync(path.join(tmpDir, "does-not-exist.safe"), safeFile);
      const storeDangling = createSecretStore({
        rootDir: tmpDir,
        secretProvider: mockProvider,
        env: {},
      });
      expect(() => storeDangling.getMasterKey()).toThrowError(
        /SYMLINK_NOT_ALLOWED/,
      );
    });

    it("creates CLI master.key with 0600 permissions, rejects 0644 and symlinks, and falls back when safeStorage is unavailable", () => {
      const store = createSecretStore({
        rootDir: tmpDir,
        secretProvider: { isEncryptionAvailable: () => false },
        env: {},
      });

      const key = store.getMasterKey();
      expect(store.getSource()).toBe("keyfile");
      expect(key.length).toBe(64);

      const keyPath = path.join(tmpDir, "antigravity-hub", "master.key");
      const stat = fs.lstatSync(keyPath);
      if (process.platform !== "win32") {
        expect(stat.mode & 0o077).toBe(0);
      }

      // Re-reading yields same key
      const storeAgain = createSecretStore({ rootDir: tmpDir, env: {} });
      expect(storeAgain.getMasterKey()).toBe(key);

      // Insecure permissions 0644 rejected (POSIX filesystems only)
      if (process.platform !== "win32") {
        fs.chmodSync(keyPath, 0o644);
        const storeInsecure = createSecretStore({ rootDir: tmpDir, env: {} });
        expect(() => storeInsecure.getMasterKey()).toThrowError(
          /INSECURE_KEYFILE_PERMISSIONS/,
        );
      }

      // Symlink rejected
      fs.unlinkSync(keyPath);
      const targetPath = path.join(tmpDir, "target.key");
      fs.writeFileSync(targetPath, key, { mode: 0o600 });
      fs.symlinkSync(targetPath, keyPath);
      const storeSymlink = createSecretStore({ rootDir: tmpDir, env: {} });
      expect(() => storeSymlink.getMasterKey()).toThrowError(
        /SYMLINK_NOT_ALLOWED/,
      );
    });
  });
});
