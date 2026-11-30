import Matter from "matter-js";

const FIXED_DT_SEC = 1 / 60;
const FIXED_DT_MS = 1000 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 3;

const DEFAULT_GRAVITY = 0.95;
const DEFAULT_RESTITUTION = 0.68;
const PILL_RESTITUTION = 0.78;
const DEFAULT_FRICTION = 0.55;
const DEFAULT_FRICTION_STATIC = 0.8;
const DEFAULT_FRICTION_AIR = 0.018;
const DEFAULT_SLOP = 0.02;
const SLEEP_THRESHOLD = 35;

const MAX_THROW_SPEED = 2200;
const WALL_THICKNESS = 2000;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function buildStaticWalls(width, height) {
  const safeW = Math.max(100, width || 100);
  const safeH = Math.max(100, height || 100);
  const sideHeight = safeH + WALL_THICKNESS * 2;
  const sideCenterY = safeH * 0.5;
  const horizontalWidth = safeW + WALL_THICKNESS * 2;

  const wallOptions = {
    isStatic: true,
    restitution: 0.3,
    friction: 0.6,
    frictionStatic: 0.9,
    slop: DEFAULT_SLOP,
  };

  return {
    floor: Matter.Bodies.rectangle(
      safeW * 0.5,
      safeH + WALL_THICKNESS * 0.5,
      horizontalWidth,
      WALL_THICKNESS,
      { ...wallOptions, label: "wall-floor" },
    ),
    ceiling: Matter.Bodies.rectangle(
      safeW * 0.5,
      -WALL_THICKNESS * 0.5,
      horizontalWidth,
      WALL_THICKNESS,
      { ...wallOptions, label: "wall-ceiling" },
    ),
    left: Matter.Bodies.rectangle(
      -WALL_THICKNESS * 0.5,
      sideCenterY,
      WALL_THICKNESS,
      sideHeight,
      { ...wallOptions, label: "wall-left" },
    ),
    right: Matter.Bodies.rectangle(
      safeW + WALL_THICKNESS * 0.5,
      sideCenterY,
      WALL_THICKNESS,
      sideHeight,
      { ...wallOptions, label: "wall-right" },
    ),
  };
}

function wrapBody(matterBody, { id, w, h, isRound }) {
  return {
    id,
    w,
    h,
    halfW: w * 0.5,
    halfH: h * 0.5,
    isRound,
    _matter: matterBody,
    get x() {
      return matterBody.position.x;
    },
    get y() {
      return matterBody.position.y;
    },
    get angle() {
      return matterBody.angle;
    },
    get vx() {
      return matterBody.velocity.x / FIXED_DT_SEC;
    },
    get vy() {
      return matterBody.velocity.y / FIXED_DT_SEC;
    },
    get omega() {
      return matterBody.angularVelocity / FIXED_DT_SEC;
    },
    get sleeping() {
      return matterBody.isSleeping;
    },
  };
}

/**
 * Creates a Matter.js-backed 2D rigid-body physics world with fixed-timestep
 * stepping, chamfered card/pill bodies, sleeping idle optimization, and
 * pointer spring constraint support for grip & throw interactions.
 */
export function createPhysicsWorld({
  width = 1280,
  height = 800,
  gravity = DEFAULT_GRAVITY,
} = {}) {
  let boundsWidth = Math.max(100, width || 100);
  let boundsHeight = Math.max(100, height || 100);

  const engine = Matter.Engine.create({
    enableSleeping: true,
    positionIterations: 10,
    velocityIterations: 8,
    constraintIterations: 4,
  });
  engine.gravity.x = 0;
  engine.gravity.y = gravity;
  engine.gravity.scale = 0.001;

  let walls = buildStaticWalls(boundsWidth, boundsHeight);
  Matter.Composite.add(engine.world, [
    walls.floor,
    walls.ceiling,
    walls.left,
    walls.right,
  ]);

  const bodies = [];
  const bodyByMatterId = new Map();
  const bodyById = new Map();
  let accumulator = 0;
  let nextId = 1;
  let activeGrab = null;

  function addBody({
    id,
    x,
    y,
    w,
    h,
    angle = 0,
    vx = 0,
    vy = 0,
    omega = 0,
    isRound = false,
    borderRadius = 0,
    restitution,
    friction = DEFAULT_FRICTION,
  }) {
    const safeW = Math.max(8, w);
    const safeH = Math.max(8, h);
    // Subtle 0.75px inset prevents touching adjacent DOM siblings from popping on frame 1
    const physW = Math.max(6, safeW - 1.5);
    const physH = Math.max(6, safeH - 1.5);

    const maxChamfer = Math.min(physW, physH) * 0.45;
    const rawRadius = isRound
      ? maxChamfer
      : Math.min(Math.max(0, borderRadius), maxChamfer);

    const bodyOptions = {
      angle,
      restitution:
        typeof restitution === "number"
          ? restitution
          : isRound
            ? PILL_RESTITUTION
            : DEFAULT_RESTITUTION,
      friction,
      frictionStatic: DEFAULT_FRICTION_STATIC,
      frictionAir: DEFAULT_FRICTION_AIR,
      slop: DEFAULT_SLOP,
      sleepThreshold: SLEEP_THRESHOLD,
      density: 0.0015,
    };

    if (rawRadius >= 2 && physW >= 12 && physH >= 12) {
      bodyOptions.chamfer = { radius: rawRadius };
    }

    const matterBody = Matter.Bodies.rectangle(x, y, physW, physH, bodyOptions);

    if (vx !== 0 || vy !== 0) {
      Matter.Body.setVelocity(matterBody, {
        x: vx * FIXED_DT_SEC,
        y: vy * FIXED_DT_SEC,
      });
    }
    if (omega !== 0) {
      Matter.Body.setAngularVelocity(matterBody, omega * FIXED_DT_SEC);
    }

    const bodyId = id ?? `body-${nextId++}`;
    matterBody.label = bodyId;

    Matter.Composite.add(engine.world, matterBody);

    const wrapped = wrapBody(matterBody, {
      id: bodyId,
      w: safeW,
      h: safeH,
      isRound,
    });
    bodies.push(wrapped);
    bodyByMatterId.set(matterBody.id, wrapped);
    bodyById.set(bodyId, wrapped);
    return wrapped;
  }

  function wakeBody(body) {
    if (!body?._matter) return;
    Matter.Sleeping.set(body._matter, false);
  }

  function wakeAll() {
    for (let i = 0; i < bodies.length; i += 1) {
      Matter.Sleeping.set(bodies[i]._matter, false);
    }
  }

  function setBounds(nextWidth, nextHeight) {
    boundsWidth = Math.max(100, nextWidth || 100);
    boundsHeight = Math.max(100, nextHeight || 100);

    Matter.Composite.remove(engine.world, [
      walls.floor,
      walls.ceiling,
      walls.left,
      walls.right,
    ]);
    walls = buildStaticWalls(boundsWidth, boundsHeight);
    Matter.Composite.add(engine.world, [
      walls.floor,
      walls.ceiling,
      walls.left,
      walls.right,
    ]);

    // Clamp any resting/fallen bodies that fell outside shrunken viewport
    for (let i = 0; i < bodies.length; i += 1) {
      const b = bodies[i];
      const m = b._matter;
      const clampedX = clamp(
        m.position.x,
        b.halfW,
        Math.max(b.halfW, boundsWidth - b.halfW),
      );
      const clampedY = clamp(
        m.position.y,
        b.halfH,
        Math.max(b.halfH, boundsHeight - b.halfH),
      );
      if (clampedX !== m.position.x || clampedY !== m.position.y) {
        Matter.Body.setPosition(m, { x: clampedX, y: clampedY });
      }
      Matter.Sleeping.set(m, false);
    }
  }

  function findBodyAt(x, y) {
    const matterBodies = [];
    for (let i = 0; i < bodies.length; i += 1) {
      matterBodies.push(bodies[i]._matter);
    }
    const hits = Matter.Query.point(matterBodies, { x, y });
    if (hits.length === 0) return null;
    // Prefer highest-index (topmost visual) body
    const topMatter = hits[hits.length - 1];
    return bodyByMatterId.get(topMatter.id) ?? null;
  }

  function getBodyById(id) {
    return bodyById.get(id) ?? null;
  }

  function startGrab(target, x, y) {
    releaseGrab(0, 0);

    const body =
      typeof target === "string"
        ? getBodyById(target)
        : target?._matter
          ? target
          : null;
    if (!body) return null;

    wakeAll();

    const m = body._matter;
    const localPoint = {
      x: clamp(x - m.position.x, -body.halfW, body.halfW),
      y: clamp(y - m.position.y, -body.halfH, body.halfH),
    };

    const constraint = Matter.Constraint.create({
      pointA: { x, y },
      bodyB: m,
      pointB: localPoint,
      stiffness: 0.24,
      damping: 0.18,
      length: 0,
    });

    Matter.Composite.add(engine.world, constraint);
    activeGrab = { body, constraint };
    return body;
  }

  function updateGrab(x, y) {
    if (!activeGrab) return;
    activeGrab.constraint.pointA.x = clamp(x, 0, boundsWidth);
    activeGrab.constraint.pointA.y = clamp(y, 0, boundsHeight);
    Matter.Sleeping.set(activeGrab.body._matter, false);
  }

  function releaseGrab(vxPxPerSec = 0, vyPxPerSec = 0) {
    if (!activeGrab) return null;
    const { body, constraint } = activeGrab;
    activeGrab = null;

    Matter.Composite.remove(engine.world, constraint);
    Matter.Sleeping.set(body._matter, false);

    const speedSq = vxPxPerSec * vxPxPerSec + vyPxPerSec * vyPxPerSec;
    if (speedSq > 1) {
      let clampedVx = vxPxPerSec;
      let clampedVy = vyPxPerSec;
      if (speedSq > MAX_THROW_SPEED * MAX_THROW_SPEED) {
        const scale = MAX_THROW_SPEED / Math.sqrt(speedSq);
        clampedVx *= scale;
        clampedVy *= scale;
      }
      Matter.Body.setVelocity(body._matter, {
        x: clampedVx * FIXED_DT_SEC,
        y: clampedVy * FIXED_DT_SEC,
      });
    }

    return body;
  }

  function allSleeping() {
    if (activeGrab) return false;
    if (bodies.length === 0) return true;
    for (let i = 0; i < bodies.length; i += 1) {
      if (!bodies[i]._matter.isSleeping) return false;
    }
    return true;
  }

  function step(frameDt) {
    const safeDt = Math.min(Math.max(frameDt || 0, 0), MAX_FRAME_DT);
    if (safeDt === 0) return;

    accumulator += safeDt;
    let substeps = 0;
    while (accumulator >= FIXED_DT_SEC && substeps < MAX_SUBSTEPS) {
      Matter.Engine.update(engine, FIXED_DT_MS);
      accumulator -= FIXED_DT_SEC;
      substeps += 1;
    }

    if (substeps === MAX_SUBSTEPS && accumulator > FIXED_DT_SEC) {
      accumulator = 0;
    }
  }

  function destroy() {
    releaseGrab(0, 0);
    Matter.Composite.clear(engine.world, false);
    Matter.Engine.clear(engine);
    bodies.length = 0;
    bodyByMatterId.clear();
    bodyById.clear();
  }

  return {
    bodies,
    addBody,
    step,
    setBounds,
    wakeBody,
    wakeAll,
    allSleeping,
    findBodyAt,
    getBodyById,
    startGrab,
    updateGrab,
    releaseGrab,
    destroy,
  };
}

export const PHYSICS_CONSTANTS = {
  FIXED_DT: FIXED_DT_SEC,
  FIXED_DT_MS,
  MAX_FRAME_DT,
  MAX_SUBSTEPS,
  MAX_THROW_SPEED,
  DEFAULT_GRAVITY,
};
