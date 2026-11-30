import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { TokenRevokedError, redactSecrets } from "../../utils/oauth/google.js";
import { clearDriveCredentials } from "./driveAdapter.js";

const TERMINAL_STATUSES = new Set(["completed", "failed", "cancelled"]);

function sanitizeJob(job) {
  return {
    jobId: job.jobId,
    type: job.type,
    ...(job.restoreId ? { restoreId: job.restoreId } : {}),
    status: job.status,
    phase: job.phase,
    completed: job.completed,
    total: job.total,
    skipped: job.skipped,
    uploadedBundles: job.uploadedBundles,
    reusedBundles: job.reusedBundles,
    bytesTransferred: job.bytesTransferred,
    totalBytes: job.totalBytes,
    currentItem: job.currentItem,
    result: job.result,
    error: job.error,
    createdAt: job.createdAt,
    completedAt: job.completedAt,
  };
}

export function createSyncJobManager({ hubDb } = {}) {
  const jobs = new Map();

  function emitSnapshot(job, eventName) {
    const snap = sanitizeJob(job);
    job.emitter.emit("update", { eventName, data: snap });
  }

  function startJob({ ownerId, type = "backup", restoreId = null, runner }) {
    const jobId = `job_${crypto.randomUUID()}`;
    const controller = new AbortController();
    const job = {
      jobId,
      ownerId,
      type,
      restoreId,
      status: "running",
      phase: "initializing",
      completed: 0,
      total: 0,
      skipped: 0,
      uploadedBundles: 0,
      reusedBundles: 0,
      bytesTransferred: 0,
      totalBytes: 0,
      currentItem: null,
      result: null,
      error: null,
      createdAt: new Date().toISOString(),
      completedAt: null,
      controller,
      emitter: new EventEmitter(),
    };
    jobs.set(jobId, job);

    const updateProgress = (patch) => {
      if (TERMINAL_STATUSES.has(job.status)) return;
      Object.assign(job, patch);
      emitSnapshot(job, "progress");
    };

    Promise.resolve()
      .then(() => runner({ signal: controller.signal, updateProgress, jobId }))
      .then((result) => {
        if (controller.signal.aborted || job.status === "cancelled") {
          job.status = "cancelled";
          job.phase = "cancelled";
          job.completedAt = job.completedAt || new Date().toISOString();
          emitSnapshot(job, "cancelled");
          return;
        }
        job.status = "completed";
        job.phase = "completed";
        job.result = result ?? null;
        job.completedAt = new Date().toISOString();
        emitSnapshot(job, "completed");
      })
      .catch((err) => {
        if (err?.name === "AbortError" || controller.signal.aborted) {
          job.status = "cancelled";
          job.phase = "cancelled";
          job.completedAt = new Date().toISOString();
          emitSnapshot(job, "cancelled");
          return;
        }
        if (err instanceof TokenRevokedError && hubDb) {
          try {
            clearDriveCredentials(hubDb, ownerId);
          } catch {}
        }
        job.status = "failed";
        job.phase = "failed";
        const fallbackCode =
          job.type === "restore" ? "RESTORE_FAILED" : "BACKUP_FAILED";
        job.error = {
          code:
            err instanceof TokenRevokedError
              ? "INTEGRATION_ERROR"
              : err?.code || fallbackCode,
          message: redactSecrets(
            err?.message ||
              `${job.type === "restore" ? "Restore" : "Backup"} job failed`,
          ),
          ...(err?.details && typeof err.details === "object"
            ? { details: err.details }
            : {}),
        };
        job.completedAt = new Date().toISOString();
        emitSnapshot(job, "failed");
      });

    return sanitizeJob(job);
  }

  function getJob(ownerId, jobId) {
    const job = jobs.get(jobId);
    if (!job || job.ownerId !== ownerId) return null;
    return sanitizeJob(job);
  }

  function cancelJob(ownerId, jobId) {
    const job = jobs.get(jobId);
    if (!job || job.ownerId !== ownerId) return null;
    if (!TERMINAL_STATUSES.has(job.status)) {
      job.controller.abort();
      job.status = "cancelled";
      job.phase = "cancelled";
      job.completedAt = new Date().toISOString();
      emitSnapshot(job, "cancelled");
    }
    return sanitizeJob(job);
  }

  function subscribe(ownerId, jobId, req, res) {
    const job = jobs.get(jobId);
    if (!job || job.ownerId !== ownerId) {
      return false;
    }

    res.status(200);
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, max-age=0",
      Connection: "keep-alive",
    });
    res.flushHeaders?.();

    const writeEvent = (eventName, data) => {
      if (res.writableEnded) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const initialEvent = TERMINAL_STATUSES.has(job.status)
      ? job.status
      : "progress";
    writeEvent(initialEvent, sanitizeJob(job));

    if (TERMINAL_STATUSES.has(job.status)) {
      res.end();
      return true;
    }

    const onUpdate = ({ eventName, data }) => {
      writeEvent(eventName, data);
      if (TERMINAL_STATUSES.has(data.status)) {
        cleanup();
        res.end();
      }
    };

    const cleanup = () => {
      job.emitter.off("update", onUpdate);
    };

    job.emitter.on("update", onUpdate);
    req.on("close", cleanup);
    return true;
  }

  return {
    startJob,
    getJob,
    cancelJob,
    subscribe,
  };
}
