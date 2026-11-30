import { describe, it, expect } from "vitest";
import {
  createPhysicsWorld,
  PHYSICS_CONSTANTS,
} from "../lib/gravity/physicsEngine.js";

describe("gravity physicsEngine", () => {
  it("accelerates bodies downward under gravity", () => {
    const world = createPhysicsWorld({ width: 1000, height: 800 });
    const body = world.addBody({ x: 200, y: 100, w: 80, h: 40 });

    for (let i = 0; i < 10; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }

    expect(body.vy).toBeGreaterThan(200);
    expect(body.y).toBeGreaterThan(100);
  });

  it("bounces off the floor without tunneling even under a dt=0.2s frame spike", () => {
    const world = createPhysicsWorld({ width: 1000, height: 500 });
    const body = world.addBody({ x: 300, y: 460, w: 60, h: 40, vy: 900 });

    // Large spike should be clamped to MAX_FRAME_DT and never tunnel past floor y=500
    for (let i = 0; i < 20; i += 1) {
      world.step(0.2);
      expect(body.y + body.halfH).toBeLessThanOrEqual(505);
    }

    // Also test a fresh high-speed drop bounces upward off floor
    const bounceWorld = createPhysicsWorld({ width: 1000, height: 500 });
    const drop = bounceWorld.addBody({ x: 300, y: 470, w: 60, h: 40, vy: 600 });
    let sawUpwardBounce = false;
    for (let i = 0; i < 15; i += 1) {
      bounceWorld.step(PHYSICS_CONSTANTS.FIXED_DT);
      if (drop.vy < -50) {
        sawUpwardBounce = true;
        break;
      }
    }
    expect(sawUpwardBounce).toBe(true);
  });

  it("generates angular velocity on offset OBB-OBB and angled floor collisions", () => {
    const world = createPhysicsWorld({ width: 1000, height: 800 });
    const base = world.addBody({ x: 400, y: 760, w: 120, h: 40 });
    const falling = world.addBody({ x: 455, y: 650, w: 100, h: 40, angle: 0.25 });

    let maxAbsOmega = 0;
    for (let i = 0; i < 60; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
      maxAbsOmega = Math.max(
        maxAbsOmega,
        Math.abs(falling.omega),
        Math.abs(base.omega),
      );
    }

    expect(maxAbsOmega).toBeGreaterThan(0.05);
  });

  it("puts settled bodies to sleep and reports allSleeping() === true", () => {
    const world = createPhysicsWorld({ width: 800, height: 400 });
    const box = world.addBody({ x: 400, y: 360, w: 100, h: 40 });

    expect(world.allSleeping()).toBe(false);

    // Step ~4 seconds of simulation time so bounce dampens and sleep timer elapses
    for (let i = 0; i < 240; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }

    expect(box.sleeping).toBe(true);
    expect(box.vx).toBe(0);
    expect(box.vy).toBe(0);
    expect(box.omega).toBe(0);
    expect(world.allSleeping()).toBe(true);
  });

  it("wakes settled bodies on setBounds() + wakeAll() and drops to new floor", () => {
    const world = createPhysicsWorld({ width: 800, height: 400 });
    const box = world.addBody({ x: 400, y: 370, w: 80, h: 40 });

    for (let i = 0; i < 240; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }
    expect(world.allSleeping()).toBe(true);
    const settledY = box.y;

    world.setBounds(800, 700);
    world.wakeAll();

    expect(world.allSleeping()).toBe(false);
    expect(box.sleeping).toBe(false);

    for (let i = 0; i < 60; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }

    expect(box.y).toBeGreaterThan(settledY + 100);
  });

  it("contains bodies within left and right viewport walls", () => {
    const world = createPhysicsWorld({ width: 500, height: 600 });
    const leftMover = world.addBody({ x: 40, y: 200, w: 60, h: 30, vx: -1200 });
    const rightMover = world.addBody({ x: 460, y: 200, w: 60, h: 30, vx: 1200 });

    for (let i = 0; i < 30; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }

    expect(leftMover.x - leftMover.halfW).toBeGreaterThanOrEqual(-5);
    expect(rightMover.x + rightMover.halfW).toBeLessThanOrEqual(505);
  });
});
