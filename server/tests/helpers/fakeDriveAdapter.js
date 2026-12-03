import fs from "node:fs";
import { Readable } from "node:stream";
import { TokenRevokedError } from "../../src/utils/oauth/google.js";
import { MULTIPART_THRESHOLD_BYTES } from "../../src/services/drive/driveAdapter.js";

/**
 * In-memory FakeDriveAdapter matching the DriveStorageAdapter contract for deterministic tests.
 */
export function createFakeDriveAdapter() {
  let idSeq = 1;
  let offline = false;
  let uploadDelayMs = 0;
  const revokedOwners = new Set();
  const rootFolders = new Map();
  const subfolders = new Map();
  const files = new Map(); // fileId -> { id, name, mimeType, parents, appProperties, content: Buffer, size, trashed, modifiedTime }
  const quotas = new Map();
  const folderLocks = new Map();

  function assertOnlineAndValid(ownerId) {
    if (offline) {
      const err = new Error("Network offline");
      err.code = "ENOTFOUND";
      throw err;
    }
    if (revokedOwners.has(ownerId)) {
      throw new TokenRevokedError(
        "Google Drive authorization was revoked or expired.",
        { ownerId },
      );
    }
  }

  function withLock(key, fn) {
    const prev = folderLocks.get(key) || Promise.resolve();
    const next = prev.then(fn, fn);
    const settled = next
      .catch(() => {})
      .finally(() => {
        if (folderLocks.get(key) === settled) {
          folderLocks.delete(key);
        }
      });
    folderLocks.set(key, settled);
    return next;
  }

  return {
    simulateRevoked(ownerId, flag = true) {
      if (flag) revokedOwners.add(ownerId);
      else revokedOwners.delete(ownerId);
    },

    simulateOffline(flag = true) {
      offline = Boolean(flag);
    },

    setUploadDelayMs(ms) {
      uploadDelayMs = Number(ms) || 0;
    },

    trashFile(fileId) {
      const entry = files.get(fileId);
      if (entry) entry.trashed = true;
    },

    deleteFileExternally(fileId) {
      files.delete(fileId);
    },

    corruptFile(fileId, newSize) {
      const entry = files.get(fileId);
      if (entry) entry.size = Number(newSize);
    },

    setQuota(ownerId, quota) {
      quotas.set(ownerId, quota);
    },

    async ensureRootFolder(ownerId) {
      return withLock(`root:${ownerId}`, async () => {
        assertOnlineAndValid(ownerId);
        const existingId = rootFolders.get(ownerId);
        if (
          existingId &&
          files.get(existingId) &&
          !files.get(existingId).trashed
        ) {
          return existingId;
        }
        const id = `fake-root-${idSeq++}`;
        files.set(id, {
          id,
          name: "Antigravity Toolbox",
          mimeType: "application/vnd.google-apps.folder",
          parents: [],
          appProperties: { hubManaged: "true", kind: "root" },
          content: Buffer.alloc(0),
          size: 0,
          trashed: false,
          modifiedTime: new Date().toISOString(),
        });
        rootFolders.set(ownerId, id);
        return id;
      });
    },

    async getOrCreateSubfolder(ownerId, parentId, name) {
      return withLock(`sub:${ownerId}:${parentId}:${name}`, async () => {
        assertOnlineAndValid(ownerId);
        const key = `${ownerId}:${parentId}:${name}`;
        const existingId = subfolders.get(key);
        if (
          existingId &&
          files.get(existingId) &&
          !files.get(existingId).trashed
        ) {
          return existingId;
        }
        const id = `fake-sub-${idSeq++}`;
        files.set(id, {
          id,
          name,
          mimeType: "application/vnd.google-apps.folder",
          parents: [parentId],
          appProperties: { hubManaged: "true", kind: "folder" },
          content: Buffer.alloc(0),
          size: 0,
          trashed: false,
          modifiedTime: new Date().toISOString(),
        });
        subfolders.set(key, id);
        return id;
      });
    },

    async uploadBundle(
      ownerId,
      {
        filePath,
        fileName,
        mimeType = "application/gzip",
        parentFolderId,
        appProperties = {},
        onProgress,
        signal,
      },
    ) {
      assertOnlineAndValid(ownerId);
      if (signal?.aborted) {
        throw Object.assign(new Error("Aborted"), { name: "AbortError" });
      }
      if (uploadDelayMs > 0) {
        await new Promise((resolve, reject) => {
          const t = setTimeout(resolve, uploadDelayMs);
          signal?.addEventListener?.(
            "abort",
            () => {
              clearTimeout(t);
              reject(
                Object.assign(new Error("Aborted"), { name: "AbortError" }),
              );
            },
            { once: true },
          );
        });
      }
      const content = fs.readFileSync(filePath);
      const id = `fake-file-${idSeq++}`;
      const uploadMode =
        content.length <= MULTIPART_THRESHOLD_BYTES ? "multipart" : "resumable";
      files.set(id, {
        id,
        ownerId,
        name: fileName,
        mimeType,
        parents: parentFolderId ? [parentFolderId] : [],
        appProperties: { ...appProperties },
        content,
        size: content.length,
        trashed: false,
        modifiedTime: new Date().toISOString(),
      });
      onProgress?.({
        bytesTransferred: content.length,
        totalBytes: content.length,
      });
      return {
        driveFileId: id,
        size: content.length,
        md5Checksum: "fake-md5",
        uploadMode,
      };
    },

    async downloadStream(ownerId, fileId, { signal } = {}) {
      assertOnlineAndValid(ownerId);
      if (signal?.aborted) {
        throw Object.assign(new Error("Aborted"), { name: "AbortError" });
      }
      const entry = files.get(fileId);
      if (!entry || entry.trashed) {
        const err = new Error("File not found");
        err.status = 404;
        throw err;
      }
      return Readable.from(entry.content);
    },

    async listManifests(ownerId) {
      assertOnlineAndValid(ownerId);
      const out = [];
      for (const f of files.values()) {
        if (
          !f.trashed &&
          f.appProperties?.hubManaged === "true" &&
          f.appProperties?.kind === "manifest"
        ) {
          if (!f.ownerId || f.ownerId === ownerId) {
            out.push({
              id: f.id,
              name: f.name,
              size: String(f.size),
              modifiedTime: f.modifiedTime,
              appProperties: { ...f.appProperties },
            });
          }
        }
      }
      return out.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
    },

    async listManagedFiles(ownerId, { kind = "bundle" } = {}) {
      assertOnlineAndValid(ownerId);
      const out = [];
      for (const f of files.values()) {
        if (
          !f.trashed &&
          f.appProperties?.hubManaged === "true" &&
          (!kind || f.appProperties?.kind === kind)
        ) {
          if (!f.ownerId || f.ownerId === ownerId) {
            out.push({
              id: f.id,
              name: f.name,
              size: String(f.size),
              md5Checksum: "fake-md5",
              trashed: f.trashed,
              appProperties: { ...f.appProperties },
              modifiedTime: f.modifiedTime,
            });
          }
        }
      }
      return out;
    },

    async getFileMetadata(ownerId, fileId) {
      assertOnlineAndValid(ownerId);
      const entry = files.get(fileId);
      if (!entry) return null;
      return {
        id: entry.id,
        name: entry.name,
        size: String(entry.size),
        md5Checksum: "fake-md5",
        trashed: entry.trashed,
        appProperties: { ...entry.appProperties },
        modifiedTime: entry.modifiedTime,
      };
    },

    async verifyFileExists(ownerId, fileId) {
      const meta = await this.getFileMetadata(ownerId, fileId);
      return Boolean(meta && !meta.trashed);
    },

    async deleteFiles(ownerId, fileIds = []) {
      assertOnlineAndValid(ownerId);
      const deleted = [];
      for (const id of fileIds) {
        if (files.delete(id)) deleted.push(id);
      }
      return deleted;
    },

    async getQuota(ownerId) {
      assertOnlineAndValid(ownerId);
      let usedByApp = 0;
      for (const f of files.values()) {
        if (
          !f.trashed &&
          f.appProperties?.hubManaged === "true" &&
          (!f.ownerId || f.ownerId === ownerId)
        ) {
          usedByApp += f.size;
        }
      }
      const custom = quotas.get(ownerId);
      const limit = custom ? custom.limit : 15 * 1024 * 1024 * 1024;
      const usedInDrive = custom ? custom.usedInDrive : usedByApp;
      const remaining =
        limit !== null ? Math.max(0, limit - usedInDrive) : null;
      return {
        usedInDrive,
        usedByApp,
        limit,
        remaining,
      };
    },
  };
}
