import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { createTestHubDb, createTestSecretStore } from "../helpers/testAuth.js";
import { encrypt, decrypt } from "../../src/utils/crypto.js";
import { TokenRevokedError } from "../../src/utils/oauth/google.js";
import {
  createHubDriveCredentialProvider,
  createDriveStorageAdapter,
  MULTIPART_THRESHOLD_BYTES,
  RESUMABLE_CHUNK_BYTES,
} from "../../src/services/drive/driveAdapter.js";
import { createFakeDriveAdapter } from "../helpers/fakeDriveAdapter.js";

function seedConnectedUser(
  hubDb,
  secretStore,
  { ownerId = "owner-1", refreshToken = "rt-initial", folderId = null } = {},
) {
  const now = new Date().toISOString();
  const enc = encrypt(refreshToken, secretStore.getMasterKey());
  hubDb.run(
    `INSERT INTO users (owner_id, email, name, picture, drive_refresh_token_enc, drive_folder_id, drive_connected_at, last_login_at, last_verified_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ownerId,
    `${ownerId}@example.com`,
    "Drive Tester",
    "",
    enc,
    folderId,
    now,
    now,
    now,
    now,
    now,
  );
  return ownerId;
}

function createMockDriveHarness({
  cachedFiles = {},
  aboutQuota = {
    limit: "10737418240",
    usage: "1048576",
    usageInDrive: "1048576",
    usageInDriveTrash: "0",
  },
  createErrorSequence = [],
} = {}) {
  let fileSeq = 1;
  const files = new Map(Object.entries(cachedFiles));
  const oauthClients = [];
  const createCalls = [];
  const getCalls = [];
  const listCalls = [];
  const deleteCalls = [];

  const drive = {
    files: {
      get: vi.fn(async ({ fileId }) => {
        getCalls.push(fileId);
        const entry = files.get(fileId);
        if (!entry) {
          const err = new Error("File not found");
          err.status = 404;
          err.code = 404;
          throw err;
        }
        if (entry._error) {
          throw entry._error;
        }
        return { data: { ...entry } };
      }),
      list: vi.fn(async ({ q }) => {
        listCalls.push(q);
        const matched = [];
        for (const f of files.values()) {
          if (f.trashed) continue;
          if (
            q &&
            (q.includes("kind' in appProperties") ||
              q.includes("key='kind' and value='manifest'")) &&
            f.appProperties?.kind === "manifest"
          ) {
            matched.push({ ...f });
          } else if (
            q &&
            q.includes("key='hubManaged' and value='true'") &&
            !q.includes("key='kind'") &&
            f.appProperties?.hubManaged === "true"
          ) {
            matched.push({ ...f });
          } else if (
            q &&
            q.includes("name = 'Antigravity Toolbox'") &&
            f.name === "Antigravity Toolbox" &&
            f.mimeType === "application/vnd.google-apps.folder"
          ) {
            matched.push({ ...f });
          } else if (
            q &&
            f.mimeType === "application/vnd.google-apps.folder" &&
            q.includes(`'${f.name}'`) &&
            (!f.parents || q.includes(`'${f.parents[0]}' in parents`))
          ) {
            matched.push({ ...f });
          }
        }
        return { data: { files: matched } };
      }),
      create: vi.fn(async ({ requestBody, media }) => {
        createCalls.push({ requestBody, media });
        if (createErrorSequence.length > 0) {
          const nextErr = createErrorSequence.shift();
          if (nextErr) throw nextErr;
        }
        const id = `drive-id-${fileSeq++}`;
        let size = 0;
        if (media?.body) {
          if (Buffer.isBuffer(media.body)) {
            size = media.body.length;
          } else if (typeof media.body.on === "function") {
            const chunks = [];
            for await (const c of media.body) chunks.push(c);
            size = Buffer.concat(chunks).length;
          }
        }
        const record = {
          id,
          name: requestBody.name,
          mimeType: requestBody.mimeType || "application/octet-stream",
          parents: requestBody.parents || [],
          appProperties: requestBody.appProperties || {},
          size: String(size),
          trashed: false,
          modifiedTime: new Date().toISOString(),
        };
        files.set(id, record);
        return { data: { id, size: record.size, md5Checksum: "mock-md5" } };
      }),
      delete: vi.fn(async ({ fileId }) => {
        deleteCalls.push(fileId);
        files.delete(fileId);
        return { data: {} };
      }),
    },
    about: {
      get: vi.fn(async () => ({
        data: { storageQuota: aboutQuota },
      })),
    },
  };

  const clientFactory = vi.fn(({ refreshToken }) => {
    const emitter = new EventEmitter();
    emitter.credentials = {
      refresh_token: refreshToken,
      access_token: "mock-access-token",
    };
    emitter.getAccessToken = vi.fn(async () => ({
      token: "mock-access-token",
    }));
    oauthClients.push(emitter);
    return { oauth2Client: emitter, drive };
  });

  return {
    drive,
    files,
    oauthClients,
    createCalls,
    getCalls,
    listCalls,
    deleteCalls,
    clientFactory,
  };
}

describe("DriveStorageAdapter & FakeDriveAdapter", () => {
  let hubDb;
  let secretStore;
  let tmpDir;

  beforeEach(() => {
    hubDb = createTestHubDb();
    secretStore = createTestSecretStore();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-drive-test-"));
  });

  afterEach(() => {
    try {
      hubDb.close();
    } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("serializes concurrent ensureRootFolder calls per ownerId via folderLocks", async () => {
    const ownerId = seedConnectedUser(hubDb, secretStore);
    const harness = createMockDriveHarness();
    const origCreate = harness.drive.files.create;
    harness.drive.files.create = vi.fn(async (args) => {
      await new Promise((r) => setTimeout(r, 15));
      return origCreate(args);
    });

    const credentialProvider = createHubDriveCredentialProvider({
      hubDb,
      secretStore,
    });
    const adapter = createDriveStorageAdapter({
      credentialProvider,
      clientFactory: harness.clientFactory,
      retryBaseMs: 1,
    });

    const results = await Promise.all([
      adapter.ensureRootFolder(ownerId),
      adapter.ensureRootFolder(ownerId),
      adapter.ensureRootFolder(ownerId),
      adapter.ensureRootFolder(ownerId),
      adapter.ensureRootFolder(ownerId),
    ]);

    expect(new Set(results).size).toBe(1);
    expect(harness.drive.files.create).toHaveBeenCalledTimes(1);
    const userRow = hubDb.get(
      "SELECT drive_folder_id FROM users WHERE owner_id = ?",
      ownerId,
    );
    expect(userRow.drive_folder_id).toBe(results[0]);
  });

  it("invalidates trashed or missing cached drive_folder_id and recreates root folder", async () => {
    const ownerId = seedConnectedUser(hubDb, secretStore, {
      folderId: "stale-trashed-folder",
    });
    const harness = createMockDriveHarness({
      cachedFiles: {
        "stale-trashed-folder": {
          id: "stale-trashed-folder",
          name: "Antigravity Toolbox",
          trashed: true,
        },
      },
    });

    const credentialProvider = createHubDriveCredentialProvider({
      hubDb,
      secretStore,
    });
    const adapter = createDriveStorageAdapter({
      credentialProvider,
      clientFactory: harness.clientFactory,
      retryBaseMs: 1,
    });

    const newFolderId = await adapter.ensureRootFolder(ownerId);
    expect(newFolderId).not.toBe("stale-trashed-folder");
    expect(harness.drive.files.create).toHaveBeenCalledTimes(1);

    const row = hubDb.get(
      "SELECT drive_folder_id FROM users WHERE owner_id = ?",
      ownerId,
    );
    expect(row.drive_folder_id).toBe(newFolderId);
  });

  it("persists rotated refresh_token on oauth2Client tokens event", async () => {
    const ownerId = seedConnectedUser(hubDb, secretStore, {
      refreshToken: "rt-old",
    });
    const harness = createMockDriveHarness();
    const credentialProvider = createHubDriveCredentialProvider({
      hubDb,
      secretStore,
    });
    const adapter = createDriveStorageAdapter({
      credentialProvider,
      clientFactory: harness.clientFactory,
      retryBaseMs: 1,
    });

    await adapter.ensureRootFolder(ownerId);
    expect(harness.oauthClients).toHaveLength(1);

    harness.oauthClients[0].emit("tokens", { refresh_token: "rt-rotated-new" });
    await new Promise((r) => setTimeout(r, 10));

    const row = hubDb.get(
      "SELECT drive_refresh_token_enc FROM users WHERE owner_id = ?",
      ownerId,
    );
    expect(
      decrypt(row.drive_refresh_token_enc, secretStore.getMasterKey()),
    ).toBe("rt-rotated-new");
  });

  it("uses multipart upload for <= 5 MiB and chunked 8 MiB resumable upload with 308 Range recovery for > 5 MiB", async () => {
    const ownerId = seedConnectedUser(hubDb, secretStore);
    const harness = createMockDriveHarness();

    const smallFile = path.join(tmpDir, "small.tar.gz");
    fs.writeFileSync(smallFile, Buffer.alloc(1024, 0x61));

    const largeSize = MULTIPART_THRESHOLD_BYTES + 4 * 1024 * 1024; // 9 MiB (> 5 MiB, > 1 8 MiB chunk)
    const largeFile = path.join(tmpDir, "large.tar.gz");
    fs.writeFileSync(largeFile, Buffer.alloc(largeSize, 0x62));

    let chunk1Attempt = 0;
    let committedEnd = -1;
    const fetchMock = vi.fn(async (url, init = {}) => {
      if (url.includes("uploadType=resumable")) {
        return new Response(null, {
          status: 200,
          headers: { location: "https://upload.example.com/session-1" },
        });
      }
      if (url === "https://upload.example.com/session-1") {
        const range =
          init.headers?.["Content-Range"] ||
          init.headers?.["content-range"] ||
          "";
        if (range.startsWith("bytes */")) {
          return new Response(null, {
            status: 308,
            headers:
              committedEnd >= 0 ? { Range: `bytes=0-${committedEnd}` } : {},
          });
        }
        const match = range.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
        const start = Number(match[1]);
        const end = Number(match[2]);
        const total = Number(match[3]);
        if (start === 0 && chunk1Attempt === 0) {
          chunk1Attempt += 1;
          committedEnd = RESUMABLE_CHUNK_BYTES - 1;
          return new Response("Transient 503", { status: 503 });
        }
        committedEnd = end;
        if (end + 1 < total) {
          return new Response(null, {
            status: 308,
            headers: { Range: `bytes=0-${end}` },
          });
        }
        return new Response(
          JSON.stringify({
            id: "resumable-file-1",
            size: String(total),
            md5Checksum: "abc",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const credentialProvider = createHubDriveCredentialProvider({
      hubDb,
      secretStore,
    });
    const adapter = createDriveStorageAdapter({
      credentialProvider,
      clientFactory: harness.clientFactory,
      fetchFn: fetchMock,
      retryBaseMs: 1,
    });

    const smallRes = await adapter.uploadBundle(ownerId, {
      filePath: smallFile,
      fileName: "small.tar.gz",
      parentFolderId: await adapter.ensureRootFolder(ownerId),
      appProperties: { kind: "bundle" },
    });
    expect(smallRes.uploadMode).toBe("multipart");

    const progressEvents = [];
    const largeRes = await adapter.uploadBundle(ownerId, {
      filePath: largeFile,
      fileName: "large.tar.gz",
      parentFolderId: await adapter.ensureRootFolder(ownerId),
      appProperties: { kind: "bundle" },
      onProgress: (ev) => progressEvents.push(ev.bytesTransferred),
    });

    expect(largeRes.uploadMode).toBe("resumable");
    expect(largeRes.driveFileId).toBe("resumable-file-1");
    expect(progressEvents.length).toBeGreaterThanOrEqual(2);
    expect(progressEvents[progressEvents.length - 1]).toBe(largeSize);
    for (let i = 1; i < progressEvents.length; i += 1) {
      expect(progressEvents[i]).toBeGreaterThanOrEqual(progressEvents[i - 1]);
    }
  });

  it("retries transient 429/503/ECONNRESET up to maxRetries=4 and converts 401/invalid_grant immediately to TokenRevokedError", async () => {
    const err429 = Object.assign(new Error("Rate limit"), { status: 429 });
    const err503 = Object.assign(new Error("Unavailable"), { status: 503 });
    const errConn = Object.assign(new Error("Reset"), { code: "ECONNRESET" });

    const ownerId = seedConnectedUser(hubDb, secretStore);
    const harness = createMockDriveHarness({
      createErrorSequence: [err429, err503, errConn],
    });

    const credentialProvider = createHubDriveCredentialProvider({
      hubDb,
      secretStore,
    });
    const adapter = createDriveStorageAdapter({
      credentialProvider,
      clientFactory: harness.clientFactory,
      retryBaseMs: 1,
    });

    const folderId = await adapter.ensureRootFolder(ownerId);
    expect(folderId).toBeTruthy();
    expect(harness.drive.files.create).toHaveBeenCalledTimes(4);

    // Now test 401 / invalid_grant -> 0 retries, TokenRevokedError, clears DB tokens
    const ownerRevoked = seedConnectedUser(hubDb, secretStore, {
      ownerId: "owner-revoked",
      folderId: "cached-f",
    });
    const revokedHarness = createMockDriveHarness({
      cachedFiles: {
        "cached-f": {
          _error: Object.assign(new Error("invalid_grant"), { status: 401 }),
        },
      },
    });
    const revokedAdapter = createDriveStorageAdapter({
      credentialProvider,
      clientFactory: revokedHarness.clientFactory,
      retryBaseMs: 1,
    });

    await expect(
      revokedAdapter.ensureRootFolder(ownerRevoked),
    ).rejects.toBeInstanceOf(TokenRevokedError);
    expect(revokedHarness.drive.files.get).toHaveBeenCalledTimes(1);
    const row = hubDb.get(
      "SELECT drive_refresh_token_enc, drive_folder_id FROM users WHERE owner_id = ?",
      ownerRevoked,
    );
    expect(row.drive_refresh_token_enc).toBeNull();
    expect(row.drive_folder_id).toBeNull();
  });

  it("getQuota returns null limit/remaining for unlimited Workspace and numeric remaining when bounded", async () => {
    const owner1 = seedConnectedUser(hubDb, secretStore, {
      ownerId: "owner-unlim",
    });
    const unlimitedHarness = createMockDriveHarness({
      aboutQuota: { usageInDrive: "2048" }, // no limit field
    });
    const credentialProvider = createHubDriveCredentialProvider({
      hubDb,
      secretStore,
    });
    const unlimAdapter = createDriveStorageAdapter({
      credentialProvider,
      clientFactory: unlimitedHarness.clientFactory,
      retryBaseMs: 1,
    });
    const q1 = await unlimAdapter.getQuota(owner1);
    expect(q1.limit).toBeNull();
    expect(q1.remaining).toBeNull();
    expect(q1.usedInDrive).toBe(2048);

    const owner2 = seedConnectedUser(hubDb, secretStore, {
      ownerId: "owner-bounded",
    });
    const boundedHarness = createMockDriveHarness({
      aboutQuota: { limit: "10000", usageInDrive: "2500" },
    });
    const boundedAdapter = createDriveStorageAdapter({
      credentialProvider,
      clientFactory: boundedHarness.clientFactory,
      retryBaseMs: 1,
    });
    const q2 = await boundedAdapter.getQuota(owner2);
    expect(q2.limit).toBe(10000);
    expect(q2.usedInDrive).toBe(2500);
    expect(q2.remaining).toBe(7500);
  });

  it("FakeDriveAdapter satisfies the DriveStorageAdapter contract (locks, upload, verify, delete, quota, faults)", async () => {
    const fake = createFakeDriveAdapter();
    const ownerId = "fake-owner";

    const folders = await Promise.all([
      fake.ensureRootFolder(ownerId),
      fake.ensureRootFolder(ownerId),
      fake.ensureRootFolder(ownerId),
    ]);
    expect(new Set(folders).size).toBe(1);

    const sub = await fake.getOrCreateSubfolder(
      ownerId,
      folders[0],
      "snapshots",
    );
    const manifestPath = path.join(tmpDir, "snap.manifest.json");
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({ manifestVersion: 1, snapshotId: "snap-1", items: [] }),
    );

    const uploaded = await fake.uploadBundle(ownerId, {
      filePath: manifestPath,
      fileName: "2026-11-29T00-00-00.000Z_snap-1.manifest.json",
      parentFolderId: sub,
      appProperties: {
        hubManaged: "true",
        kind: "manifest",
        snapshotId: "snap-1",
        schemaVersion: "1",
      },
    });

    expect(await fake.verifyFileExists(ownerId, uploaded.driveFileId)).toBe(
      true,
    );
    const manifests = await fake.listManifests(ownerId);
    expect(manifests).toHaveLength(1);

    fake.trashFile(uploaded.driveFileId);
    expect(await fake.verifyFileExists(ownerId, uploaded.driveFileId)).toBe(
      false,
    );

    const quota = await fake.getQuota(ownerId);
    expect(quota).toHaveProperty("usedInDrive");
    expect(quota).toHaveProperty("limit");

    fake.simulateRevoked(ownerId, true);
    await expect(fake.getQuota(ownerId)).rejects.toBeInstanceOf(
      TokenRevokedError,
    );
  });

  it("paginates listManifests and getQuota().usedByApp across nextPageToken, exercises getOrCreateSubfolder/downloadStream/verifyFileExists/deleteFiles, and redacts Bearer tokens with +/= ~", async () => {
    const ownerId = seedConnectedUser(hubDb, secretStore, {
      ownerId: "owner-pag-1",
    });
    const pages = {
      manifest: [
        {
          nextPageToken: "page-2",
          files: [
            {
              id: "m1",
              name: "snap1.manifest.json",
              size: "100",
              appProperties: { hubManaged: "true", kind: "manifest" },
            },
          ],
        },
        {
          files: [
            {
              id: "m2",
              name: "snap2.manifest.json",
              size: "200",
              appProperties: { hubManaged: "true", kind: "manifest" },
            },
          ],
        },
      ],
      allApp: [
        {
          nextPageToken: "app-page-2",
          files: [{ size: "100" }, { size: "250" }],
        },
        {
          files: [{ size: "50" }],
        },
      ],
    };
    let manifestCall = 0;
    let appCall = 0;

    const mockDrive = {
      about: {
        get: vi.fn(async () => ({
          data: { storageQuota: { limit: "1000", usageInDrive: "400" } },
        })),
      },
      files: {
        get: vi.fn(async ({ fileId, alt }) => {
          if (alt === "media") {
            const { Readable } = await import("node:stream");
            return { data: Readable.from([Buffer.from("hello-stream")]) };
          }
          if (fileId === "missing-id") {
            const err = new Error("Not found");
            err.status = 404;
            throw err;
          }
          return { data: { id: fileId, trashed: false, size: "100" } };
        }),
        list: vi.fn(async ({ q, pageToken }) => {
          if (q?.includes("key='kind' and value='manifest'")) {
            const idx = pageToken ? 1 : manifestCall++;
            return { data: pages.manifest[idx] };
          }
          if (q?.includes("key='hubManaged' and value='true'")) {
            const idx = pageToken ? 1 : appCall++;
            return { data: pages.allApp[idx] };
          }
          if (q?.includes("name = 'snapshots'")) {
            return { data: { files: [] } };
          }
          return { data: { files: [] } };
        }),
        create: vi.fn(async () => ({ data: { id: "sub-snapshots-1" } })),
        delete: vi.fn(async () => ({ data: {} })),
      },
    };

    const credentialProvider = createHubDriveCredentialProvider({
      hubDb,
      secretStore,
    });
    const adapter = createDriveStorageAdapter({
      credentialProvider,
      clientFactory: async () => ({
        oauth2Client: { on: () => {} },
        drive: mockDrive,
      }),
      retryBaseMs: 1,
    });

    const subId = await adapter.getOrCreateSubfolder(
      ownerId,
      "root-1",
      "snapshots",
    );
    expect(subId).toBe("sub-snapshots-1");

    const manifests = await adapter.listManifests(ownerId);
    expect(manifests.map((m) => m.id)).toEqual(["m1", "m2"]);

    const quota = await adapter.getQuota(ownerId);
    expect(quota.usedByApp).toBe(400);

    expect(await adapter.verifyFileExists(ownerId, "m1")).toBe(true);
    expect(await adapter.verifyFileExists(ownerId, "missing-id")).toBe(false);

    const stream = await adapter.downloadStream(ownerId, "m1");
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    expect(Buffer.concat(chunks).toString("utf8")).toBe("hello-stream");

    const deleted = await adapter.deleteFiles(ownerId, ["m1", "m2"]);
    expect(deleted).toEqual(["m1", "m2"]);

    const { redactSecrets } = await import("../../src/utils/oauth/google.js");
    expect(
      redactSecrets("Authorization: Bearer ya29.a0AfB_byC+1/2=3~4 done"),
    ).toBe("Authorization: Bearer [REDACTED] done");
  });
});
