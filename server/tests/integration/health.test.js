import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";

describe("Server Health API", () => {
  it("GET /api/health should return status ok", async () => {
    const app = createApp();
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("status", "ok");
    expect(res.body).toHaveProperty(
      "service",
      "antigravity-conversations-server",
    );
    expect(res.body).toHaveProperty("timestamp");
  });
});
