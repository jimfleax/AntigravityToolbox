import crypto from "node:crypto";
import { createHttpError } from "../../utils/httpError.js";

const DEFAULT_PLAN_TTL_MS = 15 * 60 * 1000;

/**
 * Creates an in-memory, owner-scoped, single-use RestorePlan store with TTL enforcement.
 * Never persists plaintext passphrases.
 */
export function createRestorePlanStore({
  ttlMs = DEFAULT_PLAN_TTL_MS,
  nowFn = Date.now,
} = {}) {
  const plans = new Map();

  function pruneExpired(nowMs = nowFn()) {
    // Keep recently expired plans briefly so callers receive 410 PLAN_EXPIRED instead of 404
    const hardEvictMs = ttlMs * 4;
    for (const [planId, plan] of plans.entries()) {
      if (nowMs - plan.expiresAtMs > hardEvictMs) {
        plans.delete(planId);
      }
    }
  }

  function savePlan(planInput) {
    const nowMs = nowFn();
    pruneExpired(nowMs);
    const planId = planInput.planId || `plan_${crypto.randomUUID()}`;
    const expiresAtMs = nowMs + ttlMs;
    const plan = {
      ...planInput,
      planId,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString(),
      expiresAtMs,
      consumed: false,
      consumedAt: null,
    };
    plans.set(planId, plan);
    return plan;
  }

  function getPlan(ownerId, planId) {
    const plan = plans.get(planId);
    if (!plan || plan.ownerId !== ownerId) {
      return null;
    }
    return plan;
  }

  function consumePlan(ownerId, planId, nowMs = nowFn()) {
    pruneExpired(nowMs);
    const plan = plans.get(planId);
    if (!plan || plan.ownerId !== ownerId) {
      throw createHttpError(
        404,
        "PLAN_NOT_FOUND",
        `Restore plan "${planId}" was not found`,
      );
    }
    if (plan.consumed) {
      throw createHttpError(
        409,
        "PLAN_ALREADY_CONSUMED",
        `Restore plan "${planId}" has already been executed`,
      );
    }
    if (nowMs >= plan.expiresAtMs) {
      throw createHttpError(
        410,
        "PLAN_EXPIRED",
        `Restore plan "${planId}" has expired; run preview again`,
      );
    }
    plan.consumed = true;
    plan.consumedAt = new Date(nowMs).toISOString();
    return plan;
  }

  return {
    savePlan,
    getPlan,
    consumePlan,
    pruneExpired,
  };
}
