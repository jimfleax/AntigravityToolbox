import fs from "node:fs";
import { encrypt, decrypt } from "../../utils/crypto.js";
import { createHttpError } from "../../utils/httpError.js";
import {
  TokenRevokedError,
  redactSecrets,
  resolveGoogleOAuthConfig,
} from "../../utils/oauth/google.js";

export const ROOT_FOLDER_NAME = "Antigravity Toolbox";
export const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";
export const MULTIPART_THRESHOLD_BYTES = 5 * 1024 * 1024; // 5 MiB
export const RESUMABLE_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MiB
const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);
const TRANSIENT_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENOTFOUND",
  "ECONNREFUSED",
]);

function sleep(ms, signal) {
  if (signal?.aborted) {
    return Promise.reject(
      Object.assign(new Error("Aborted"), { name: "AbortError" }),
    );
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
    };
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

function getErrorStatus(err) {
  return err?.status ?? err?.code ?? err?.response?.status ?? null;
}

function isRevokedError(err) {
  const status = getErrorStatus(err);
  if (status === 401 || status === "401") return true;
  const msg = String(err?.message || "").toLowerCase();
  const dataErr = String(err?.response?.data?.error || "").toLowerCase();
  return msg.includes("invalid_grant") || dataErr === "invalid_grant";
}

function isTransientError(err) {
  const status = getErrorStatus(err);
  if (TRANSIENT_STATUSES.has(Number(status))) return true;
  const code = String(err?.code || err?.cause?.code || "");
  return TRANSIENT_CODES.has(code);
}

function escapeDriveQueryValue(val) {
  return String(val).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function parseRangeCommittedEnd(rangeHeader) {
  if (!rangeHeader || typeof rangeHeader !== "string") return null;
  const match = rangeHeader.match(/bytes=0-(\d+)/i);
  return match ? Number(match[1]) : null;
}

/**
 * Clears Google Drive OAuth credentials and cached folder metadata for an owner.
 * @param {object} hubDb
 * @param {string} ownerId
 */
export function clearDriveCredentials(hubDb, ownerId) {
  if (!hubDb || typeof hubDb.run !== "function" || !ownerId) return;
  hubDb.run(
    "UPDATE users SET drive_refresh_token_enc = NULL, drive_folder_id = NULL, drive_connected_at = NULL, updated_at = ? WHERE owner_id = ?",
    new Date().toISOString(),
    ownerId,
  );
}

/**
 * Credential provider backed by hub.db users table and SecretStore AES-256-GCM encryption.
 */
export function createHubDriveCredentialProvider({ hubDb, secretStore }) {
  return {
    getCredentials(ownerId) {
      const row = hubDb.get(
        "SELECT drive_refresh_token_enc, drive_folder_id FROM users WHERE owner_id = ?",
        ownerId,
      );
      if (!row?.drive_refresh_token_enc) {
        throw createHttpError(
          400,
          "INTEGRATION_NOT_CONNECTED",
          "Google Drive is not connected",
        );
      }
      const refreshToken = decrypt(
        row.drive_refresh_token_enc,
        secretStore.getMasterKey(),
      );
      return {
        refreshToken,
        folderId: row.drive_folder_id || null,
      };
    },

    saveFolderId(ownerId, folderId) {
      hubDb.run(
        "UPDATE users SET drive_folder_id = ?, updated_at = ? WHERE owner_id = ?",
        folderId,
        new Date().toISOString(),
        ownerId,
      );
    },

    saveRefreshToken(ownerId, refreshToken) {
      const enc = encrypt(refreshToken, secretStore.getMasterKey());
      hubDb.run(
        "UPDATE users SET drive_refresh_token_enc = ?, updated_at = ? WHERE owner_id = ?",
        enc,
        new Date().toISOString(),
        ownerId,
      );
    },

    clearCredentials(ownerId) {
      clearDriveCredentials(hubDb, ownerId);
    },
  };
}

/**
 * Creates a Google Drive storage adapter with folderLocks, token rotation persistence,
 * exponential backoff retries, TokenRevokedError conversion, and multipart/resumable uploads.
 */
export function createDriveStorageAdapter({
  credentialProvider,
  hubDb,
  secretStore,
  env = process.env,
  clientFactory,
  fetchFn = globalThis.fetch,
  maxRetries = 4,
  retryBaseMs = 500,
} = {}) {
  const folderLocks = new Map();
  const subfolderLocks = new Map();

  function withLock(lockMap, key, fn) {
    const prev = lockMap.get(key) || Promise.resolve();
    const next = prev.then(fn, fn);
    const settled = next
      .catch(() => {})
      .finally(() => {
        if (lockMap.get(key) === settled) {
          lockMap.delete(key);
        }
      });
    lockMap.set(key, settled);
    return next;
  }

  async function withDriveRetry(ownerId, fn, { signal } = {}) {
    let attempt = 0;
    while (true) {
      if (signal?.aborted) {
        throw Object.assign(new Error("Aborted"), { name: "AbortError" });
      }
      try {
        return await fn();
      } catch (err) {
        if (err?.name === "AbortError") {
          throw err;
        }
        if (isRevokedError(err)) {
          await Promise.resolve(credentialProvider.clearCredentials(ownerId));
          throw new TokenRevokedError(
            "Google Drive authorization was revoked or expired. Please reconnect Drive.",
            { ownerId, cause: err },
          );
        }
        if (isTransientError(err) && attempt < maxRetries) {
          const jitter = Math.floor(
            Math.random() * Math.max(1, Math.floor(retryBaseMs * 0.25)),
          );
          const delayMs = retryBaseMs * 2 ** attempt + jitter;
          attempt += 1;
          await sleep(delayMs, signal);
          continue;
        }
        throw err;
      }
    }
  }

  async function getDriveClient(ownerId) {
    const creds = await Promise.resolve(
      credentialProvider.getCredentials(ownerId),
    );
    let oauth2Client;
    let drive;

    if (clientFactory) {
      const built = await clientFactory({
        refreshToken: creds.refreshToken,
        ownerId,
      });
      oauth2Client = built.oauth2Client;
      drive = built.drive;
    } else {
      const oauthConfig = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
      if (!oauthConfig.configured) {
        throw createHttpError(
          503,
          "OAUTH_NOT_CONFIGURED",
          "Google OAuth credentials are not configured",
        );
      }
      const { google } = await import("googleapis");
      oauth2Client = new google.auth.OAuth2(
        oauthConfig.clientId,
        oauthConfig.clientSecret || undefined,
      );
      oauth2Client.setCredentials({ refresh_token: creds.refreshToken });
      drive = google.drive({ version: "v3", auth: oauth2Client });
    }

    if (oauth2Client && typeof oauth2Client.on === "function") {
      oauth2Client.on("tokens", (tokens) => {
        if (tokens?.refresh_token) {
          Promise.resolve(
            credentialProvider.saveRefreshToken(ownerId, tokens.refresh_token),
          ).catch(() => {});
        }
      });
    }

    return { oauth2Client, drive, creds };
  }

  async function ensureRootFolder(ownerId) {
    return withLock(folderLocks, ownerId, async () => {
      const { drive, creds } = await getDriveClient(ownerId);
      if (creds.folderId) {
        try {
          const existing = await withDriveRetry(ownerId, () =>
            drive.files.get({ fileId: creds.folderId, fields: "id,trashed" }),
          );
          if (existing?.data?.id && !existing.data.trashed) {
            return existing.data.id;
          }
        } catch (err) {
          if (err instanceof TokenRevokedError) throw err;
          if (Number(getErrorStatus(err)) !== 404) throw err;
        }
      }

      const listRes = await withDriveRetry(ownerId, () =>
        drive.files.list({
          q: `name = '${ROOT_FOLDER_NAME}' and mimeType = '${FOLDER_MIME_TYPE}' and trashed = false`,
          spaces: "drive",
          fields: "files(id,name)",
        }),
      );

      const found = listRes?.data?.files?.[0];
      if (found?.id) {
        await Promise.resolve(
          credentialProvider.saveFolderId(ownerId, found.id),
        );
        return found.id;
      }

      const created = await withDriveRetry(ownerId, () =>
        drive.files.create({
          requestBody: {
            name: ROOT_FOLDER_NAME,
            mimeType: FOLDER_MIME_TYPE,
            appProperties: { hubManaged: "true", kind: "root" },
          },
          fields: "id",
        }),
      );

      const newId = created.data.id;
      await Promise.resolve(credentialProvider.saveFolderId(ownerId, newId));
      return newId;
    });
  }

  async function getOrCreateSubfolder(ownerId, parentId, name) {
    const lockKey = `${ownerId}:${parentId}:${name}`;
    return withLock(subfolderLocks, lockKey, async () => {
      const { drive } = await getDriveClient(ownerId);
      const safeName = escapeDriveQueryValue(name);
      const safeParent = escapeDriveQueryValue(parentId);
      const listRes = await withDriveRetry(ownerId, () =>
        drive.files.list({
          q: `name = '${safeName}' and '${safeParent}' in parents and mimeType = '${FOLDER_MIME_TYPE}' and trashed = false`,
          spaces: "drive",
          fields: "files(id,name)",
        }),
      );

      const found = listRes?.data?.files?.[0];
      if (found?.id) {
        return found.id;
      }

      const created = await withDriveRetry(ownerId, () =>
        drive.files.create({
          requestBody: {
            name,
            mimeType: FOLDER_MIME_TYPE,
            parents: [parentId],
            appProperties: { hubManaged: "true", kind: "folder" },
          },
          fields: "id",
        }),
      );

      return created.data.id;
    });
  }

  async function uploadResumable(
    ownerId,
    oauth2Client,
    {
      filePath,
      fileName,
      mimeType,
      parentFolderId,
      appProperties,
      totalBytes,
      onProgress,
      signal,
    },
  ) {
    const accessTokenObj = await withDriveRetry(
      ownerId,
      () => oauth2Client.getAccessToken(),
      { signal },
    );
    const accessToken =
      typeof accessTokenObj === "string"
        ? accessTokenObj
        : accessTokenObj?.token;
    if (!accessToken) {
      throw new Error(
        "Failed to acquire Google Drive access token for resumable upload",
      );
    }

    const initRes = await withDriveRetry(
      ownerId,
      async () => {
        let res;
        try {
          res = await fetchFn(
            "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size,md5Checksum",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json; charset=UTF-8",
                "X-Upload-Content-Type": mimeType,
                "X-Upload-Content-Length": String(totalBytes),
              },
              body: JSON.stringify({
                name: fileName,
                ...(parentFolderId ? { parents: [parentFolderId] } : {}),
                appProperties,
              }),
              signal,
            },
          );
        } catch (err) {
          if (err?.name === "AbortError") throw err;
          const sanitized = new Error(redactSecrets(err, [accessToken]));
          sanitized.code = err?.code;
          sanitized.cause = err?.cause;
          throw sanitized;
        }
        if (!res.ok) {
          const err = new Error(`Resumable upload init failed (${res.status})`);
          err.status = res.status;
          throw err;
        }
        return res;
      },
      { signal },
    );

    const sessionUri = initRes.headers.get("location");
    if (!sessionUri) {
      throw new Error(
        "Google Drive resumable upload did not return a Location header",
      );
    }

    const fd = fs.openSync(filePath, "r");
    try {
      let offset = 0;
      while (offset < totalBytes) {
        if (signal?.aborted) {
          throw Object.assign(new Error("Aborted"), { name: "AbortError" });
        }
        const expectedLen = Math.min(
          RESUMABLE_CHUNK_BYTES,
          totalBytes - offset,
        );
        const buf = Buffer.alloc(expectedLen);
        let chunkLen = 0;
        while (chunkLen < expectedLen) {
          const n = fs.readSync(
            fd,
            buf,
            chunkLen,
            expectedLen - chunkLen,
            offset + chunkLen,
          );
          if (n <= 0) break;
          chunkLen += n;
        }
        if (chunkLen === 0) {
          throw new Error(
            `Unexpected EOF reading "${filePath}" at offset ${offset}`,
          );
        }
        const chunkBody =
          chunkLen === expectedLen ? buf : buf.subarray(0, chunkLen);
        const end = offset + chunkLen - 1;

        let chunkAttempt = 0;
        while (true) {
          try {
            const putRes = await fetchFn(sessionUri, {
              method: "PUT",
              headers: {
                "Content-Range": `bytes ${offset}-${end}/${totalBytes}`,
                "Content-Length": String(chunkLen),
                "Content-Type": mimeType,
              },
              body: chunkBody,
              signal,
            });

            if (putRes.status === 200 || putRes.status === 201) {
              const data = await putRes.json();
              onProgress?.({ bytesTransferred: totalBytes, totalBytes });
              return {
                driveFileId: data.id,
                size: Number(data.size || totalBytes),
                md5Checksum: data.md5Checksum || null,
                uploadMode: "resumable",
              };
            }

            if (putRes.status === 308) {
              const committedEnd = parseRangeCommittedEnd(
                putRes.headers.get("range"),
              );
              offset = committedEnd !== null ? committedEnd + 1 : end + 1;
              onProgress?.({ bytesTransferred: offset, totalBytes });
              break;
            }

            const err = new Error(
              `Resumable chunk PUT failed (${putRes.status})`,
            );
            err.status = putRes.status;
            throw err;
          } catch (err) {
            if (err?.name === "AbortError") throw err;
            if (isRevokedError(err)) {
              await Promise.resolve(
                credentialProvider.clearCredentials(ownerId),
              );
              throw new TokenRevokedError(
                "Google Drive authorization was revoked or expired.",
                { ownerId, cause: err },
              );
            }
            if (isTransientError(err) && chunkAttempt < maxRetries) {
              const delayMs = retryBaseMs * 2 ** chunkAttempt;
              chunkAttempt += 1;
              await sleep(delayMs, signal);

              // Query committed byte offset via Content-Range: bytes */total
              let statusRes;
              try {
                statusRes = await fetchFn(sessionUri, {
                  method: "PUT",
                  headers: {
                    "Content-Range": `bytes */${totalBytes}`,
                    "Content-Length": "0",
                  },
                  signal,
                });
              } catch (probeErr) {
                if (probeErr?.name === "AbortError") throw probeErr;
                continue;
              }
              if (statusRes.status === 401) {
                await Promise.resolve(
                  credentialProvider.clearCredentials(ownerId),
                );
                throw new TokenRevokedError(
                  "Google Drive authorization was revoked or expired.",
                  { ownerId },
                );
              }
              if (statusRes.status === 404 || statusRes.status === 410) {
                const expiredErr = new Error(
                  `Resumable upload session expired (${statusRes.status})`,
                );
                expiredErr.status = statusRes.status;
                throw expiredErr;
              }
              if (statusRes.status === 200 || statusRes.status === 201) {
                const data = await statusRes.json();
                onProgress?.({ bytesTransferred: totalBytes, totalBytes });
                return {
                  driveFileId: data.id,
                  size: Number(data.size || totalBytes),
                  md5Checksum: data.md5Checksum || null,
                  uploadMode: "resumable",
                };
              }
              if (statusRes.status === 308) {
                const committedEnd = parseRangeCommittedEnd(
                  statusRes.headers.get("range"),
                );
                if (committedEnd !== null && committedEnd + 1 > offset) {
                  offset = committedEnd + 1;
                  onProgress?.({ bytesTransferred: offset, totalBytes });
                  break;
                }
              }
              continue;
            }
            throw new Error(redactSecrets(err, [accessToken]), { cause: err });
          }
        }
      }
      throw new Error("Resumable upload ended without completion response");
    } finally {
      fs.closeSync(fd);
    }
  }

  async function uploadBundle(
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
    const { oauth2Client, drive } = await getDriveClient(ownerId);
    const totalBytes = fs.statSync(filePath).size;

    if (totalBytes <= MULTIPART_THRESHOLD_BYTES) {
      const res = await withDriveRetry(
        ownerId,
        () =>
          drive.files.create({
            requestBody: {
              name: fileName,
              parents: parentFolderId ? [parentFolderId] : undefined,
              appProperties,
            },
            media: {
              mimeType,
              body: fs.createReadStream(filePath),
            },
            fields: "id,size,md5Checksum",
          }),
        { signal },
      );
      onProgress?.({ bytesTransferred: totalBytes, totalBytes });
      return {
        driveFileId: res.data.id,
        size: Number(res.data.size || totalBytes),
        md5Checksum: res.data.md5Checksum || null,
        uploadMode: "multipart",
      };
    }

    return uploadResumable(ownerId, oauth2Client, {
      filePath,
      fileName,
      mimeType,
      parentFolderId,
      appProperties,
      totalBytes,
      onProgress,
      signal,
    });
  }

  async function downloadStream(ownerId, fileId, { signal } = {}) {
    const { drive } = await getDriveClient(ownerId);
    const res = await withDriveRetry(
      ownerId,
      () =>
        drive.files.get(
          { fileId, alt: "media" },
          { responseType: "stream", signal },
        ),
      { signal },
    );
    return res.data;
  }

  async function listManifests(ownerId) {
    const { drive } = await getDriveClient(ownerId);
    const files = [];
    let pageToken;
    do {
      const res = await withDriveRetry(ownerId, () =>
        drive.files.list({
          q: "appProperties has { key='hubManaged' and value='true' } and appProperties has { key='kind' and value='manifest' } and trashed = false",
          spaces: "drive",
          orderBy: "modifiedTime desc",
          pageSize: 100,
          ...(pageToken ? { pageToken } : {}),
          fields:
            "nextPageToken,files(id,name,size,modifiedTime,appProperties)",
        }),
      );
      if (Array.isArray(res?.data?.files)) {
        files.push(...res.data.files);
      }
      pageToken = res?.data?.nextPageToken || null;
    } while (pageToken);
    return files;
  }

  async function listManagedFiles(ownerId, { kind = "bundle" } = {}) {
    const { drive } = await getDriveClient(ownerId);
    const files = [];
    let pageToken;
    const qParts = [
      "appProperties has { key='hubManaged' and value='true' }",
      "trashed = false",
    ];
    if (kind) {
      qParts.push(`appProperties has { key='kind' and value='${kind}' }`);
    }
    const q = qParts.join(" and ");
    do {
      const res = await withDriveRetry(ownerId, () =>
        drive.files.list({
          q,
          spaces: "drive",
          pageSize: 1000,
          ...(pageToken ? { pageToken } : {}),
          fields:
            "nextPageToken,files(id,name,size,md5Checksum,trashed,appProperties,modifiedTime)",
        }),
      );
      if (Array.isArray(res?.data?.files)) {
        files.push(...res.data.files);
      }
      pageToken = res?.data?.nextPageToken || null;
    } while (pageToken);
    return files;
  }

  async function getFileMetadata(ownerId, fileId) {
    const { drive } = await getDriveClient(ownerId);
    try {
      const res = await withDriveRetry(ownerId, () =>
        drive.files.get({
          fileId,
          fields: "id,name,size,md5Checksum,trashed,appProperties,modifiedTime",
        }),
      );
      return res?.data || null;
    } catch (err) {
      if (Number(getErrorStatus(err)) === 404) {
        return null;
      }
      throw err;
    }
  }

  async function verifyFileExists(ownerId, fileId) {
    const meta = await getFileMetadata(ownerId, fileId);
    return Boolean(meta && !meta.trashed);
  }

  async function deleteFiles(ownerId, fileIds = []) {
    const { drive } = await getDriveClient(ownerId);
    const deleted = [];
    for (const fileId of fileIds) {
      if (!fileId) continue;
      try {
        await withDriveRetry(ownerId, () => drive.files.delete({ fileId }));
        deleted.push(fileId);
      } catch (err) {
        if (Number(getErrorStatus(err)) !== 404) {
          throw err;
        }
      }
    }
    return deleted;
  }

  async function getQuota(ownerId) {
    const { drive } = await getDriveClient(ownerId);
    const aboutRes = await withDriveRetry(ownerId, () =>
      drive.about.get({
        fields: "storageQuota(limit,usage,usageInDrive,usageInDriveTrash)",
      }),
    );
    const sq = aboutRes?.data?.storageQuota || {};
    const toSafeQuotaNumber = (bigVal) =>
      bigVal <= BigInt(Number.MAX_SAFE_INTEGER)
        ? Number(bigVal)
        : Number(bigVal);
    const hasLimit =
      sq.limit !== undefined &&
      sq.limit !== null &&
      String(sq.limit).trim() !== "";
    const limitBig = hasLimit ? BigInt(String(sq.limit).trim()) : null;
    const usageRaw = sq.usageInDrive ?? sq.usage ?? 0;
    const usedBig = BigInt(String(usageRaw || 0).trim() || "0");
    const remainingBig =
      limitBig !== null ? (limitBig > usedBig ? limitBig - usedBig : 0n) : null;
    const limit = limitBig !== null ? toSafeQuotaNumber(limitBig) : null;
    const usedInDrive = toSafeQuotaNumber(usedBig);
    const remaining =
      remainingBig !== null ? toSafeQuotaNumber(remainingBig) : null;

    let usedByAppBig = 0n;
    try {
      let pageToken;
      do {
        const appFilesRes = await withDriveRetry(ownerId, () =>
          drive.files.list({
            q: "appProperties has { key='hubManaged' and value='true' } and trashed = false",
            spaces: "drive",
            pageSize: 100,
            ...(pageToken ? { pageToken } : {}),
            fields: "nextPageToken,files(size)",
          }),
        );
        for (const f of appFilesRes?.data?.files || []) {
          if (f.size !== undefined && f.size !== null) {
            usedByAppBig += BigInt(String(f.size));
          }
        }
        pageToken = appFilesRes?.data?.nextPageToken || null;
      } while (pageToken);
    } catch {
      usedByAppBig = 0n;
    }
    const usedByApp = toSafeQuotaNumber(usedByAppBig);

    return {
      usedInDrive,
      usedByApp,
      limit,
      remaining,
    };
  }

  return {
    ensureRootFolder,
    getOrCreateSubfolder,
    uploadBundle,
    downloadStream,
    listManifests,
    listManagedFiles,
    getFileMetadata,
    verifyFileExists,
    deleteFiles,
    getQuota,
  };
}
