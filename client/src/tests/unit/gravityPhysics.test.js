import { describe, it, expect } from "vitest";
import {
  createPhysicsWorld,
  PHYSICS_CONSTANTS,
} from "../../lib/gravity/physicsEngine.js";

describe("gravity physicsEngine (matter-js)", () => {
  it("accelerates bodies downward under gravity", () => {
    const world = createPhysicsWorld({ width: 1000, height: 800 });
    const body = world.addBody({ x: 200, y: 100, w: 80, h: 40 });

    for (let i = 0; i < 20; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }

    expect(body.vy).toBeGreaterThan(200);
    expect(body.y).toBeGreaterThan(100);
    world.destroy();
  });

  it("bounces off the floor without tunneling even under a dt=0.2s frame spike", () => {
    const world = createPhysicsWorld({ width: 1000, height: 500 });
    const body = world.addBody({ x: 300, y: 460, w: 60, h: 40, vy: 900 });

    for (let i = 0; i < 20; i += 1) {
      world.step(0.2);
      expect(body.y + body.halfH).toBeLessThanOrEqual(505);
    }

    const bounceWorld = createPhysicsWorld({ width: 1000, height: 500 });
    const drop = bounceWorld.addBody({
      x: 300,
      y: 250,
      w: 60,
      h: 40,
      vy: 700,
    });
    let sawUpwardBounce = false;
    for (let i = 0; i < 30; i += 1) {
      bounceWorld.step(PHYSICS_CONSTANTS.FIXED_DT);
      if (drop.vy < -30) {
        sawUpwardBounce = true;
        break;
      }
    }
    expect(sawUpwardBounce).toBe(true);
    world.destroy();
    bounceWorld.destroy();
  });

  it("generates angular velocity on offset box collisions and chamfered pills", () => {
    const world = createPhysicsWorld({ width: 1000, height: 800 });
    world.addBody({ x: 400, y: 760, w: 120, h: 40, borderRadius: 12 });
    const falling = world.addBody({
      x: 455,
      y: 650,
      w: 100,
      h: 40,
      angle: 0.25,
      isRound: true,
    });

    let maxAbsOmega = 0;
    for (let i = 0; i < 60; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
      maxAbsOmega = Math.max(maxAbsOmega, Math.abs(falling.omega));
    }

    expect(maxAbsOmega).toBeGreaterThan(0.05);
    world.destroy();
  });

  it("puts settled bodies to sleep and reports allSleeping() === true", () => {
    const world = createPhysicsWorld({ width: 800, height: 400 });
    const box = world.addBody({ x: 400, y: 360, w: 100, h: 40 });

    expect(world.allSleeping()).toBe(false);

    for (let i = 0; i < 300; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }

    expect(box.sleeping).toBe(true);
    expect(world.allSleeping()).toBe(true);
    world.destroy();
  });

  it("wakes settled bodies on setBounds() + wakeAll() and drops to new floor", () => {
    const world = createPhysicsWorld({ width: 800, height: 400 });
    const box = world.addBody({ x: 400, y: 370, w: 80, h: 40 });

    for (let i = 0; i < 300; i += 1) {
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
    world.destroy();
  });

  it("contains bodies within left, right, and ceiling viewport walls", () => {
    const world = createPhysicsWorld({ width: 500, height: 600 });
    const leftMover = world.addBody({ x: 40, y: 200, w: 60, h: 30, vx: -1200 });
    const rightMover = world.addBody({ x: 460, y: 200, w: 60, h: 30, vx: 1200 });
    const upMover = world.addBody({ x: 250, y: 40, w: 60, h: 30, vy: -1500 });

    for (let i = 0; i < 30; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }

    expect(leftMover.x - leftMover.halfW).toBeGreaterThanOrEqual(-5);
    expect(rightMover.x + rightMover.halfW).toBeLessThanOrEqual(505);
    expect(upMover.y - upMover.halfH).toBeGreaterThanOrEqual(-5);
    world.destroy();
  });

  it("supports grip and throw via findBodyAt, startGrab, updateGrab, and releaseGrab", () => {
    const world = createPhysicsWorld({ width: 1000, height: 600 });
    const box = world.addBody({
      id: "card-1",
      x: 300,
      y: 570,
      w: 120,
      h: 40,
    });

    // Settle onto floor
    for (let i = 0; i < 300; i += 1) {
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }
    expect(box.sleeping).toBe(true);

    const found = world.findBodyAt(box.x, box.y);
    expect(found).toBe(box);

    const grabbed = world.startGrab(found, box.x, box.y);
    expect(grabbed).toBe(box);
    expect(world.allSleeping()).toBe(false);

    // Drag upward & right
    for (let i = 0; i < 20; i += 1) {
      world.updateGrab(300 + i * 10, 560 - i * 15);
      world.step(PHYSICS_CONSTANTS.FIXED_DT);
    }
    expect(box.y).toBeLessThan(480);
    expect(box.x).toBeGreaterThan(330);

    // Release with high throw velocity (clamped to MAX_THROW_SPEED)
    world.releaseGrab(5000, -5000);
    expect(box.vx).toBeGreaterThan(500);
    expect(box.vx).toBeLessThanOrEqual(PHYSICS_CONSTANTS.MAX_THROW_SPEED + 1);
    expect(box.vy).toBeLessThan(-500);

    world.destroy();
  });
});
