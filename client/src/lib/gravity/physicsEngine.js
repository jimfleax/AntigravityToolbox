const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 3;
const SOLVER_ITERATIONS = 4;

const GRAVITY = 1800;
const MAX_SPEED = 2400;
const MAX_OMEGA = 14;
const AIR_DAMPING = 0.008;

const DEFAULT_DENSITY = 0.001;
const DEFAULT_RESTITUTION = 0.28;
const PILL_RESTITUTION = 0.4;
const DEFAULT_FRICTION = 0.45;
const RESTITUTION_VEL_THRESHOLD = 45;

const SLOP = 0.5;
const BAUMGARTE_PERCENT = 0.4;

const SLEEP_LINEAR_SQ = 9;
const SLEEP_ANGULAR_SQ = 0.002;
const SLEEP_TIME_THRESHOLD = 0.45;
const WAKE_IMPACT_SPEED = 18;

const WALL_THICKNESS = 2000;
const CEILING_EXTENSION = 2000;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function dot(ax, ay, bx, by) {
  return ax * bx + ay * by;
}

function cross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

function getBodyAxes(body) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  return {
    ux: cos,
    uy: sin,
    vx: -sin,
    vy: cos,
  };
}

function computeAABB(body) {
  const { ux, uy, vx, vy } = getBodyAxes(body);
  const extX = Math.abs(ux) * body.halfW + Math.abs(vx) * body.halfH;
  const extY = Math.abs(uy) * body.halfW + Math.abs(vy) * body.halfH;
  return {
    minX: body.x - extX,
    minY: body.y - extY,
    maxX: body.x + extX,
    maxY: body.y + extY,
  };
}

function aabbOverlaps(a, b) {
  return (
    a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minY <= b.maxY &&
    a.maxY >= b.minY
  );
}

function clipSegmentToPlane(p1, p2, nx, ny, offset) {
  const out = [];
  const d1 = dot(nx, ny, p1.x, p1.y) - offset;
  const d2 = dot(nx, ny, p2.x, p2.y) - offset;

  if (d1 <= 0) out.push(p1);
  if (d2 <= 0) out.push(p2);

  if (d1 * d2 < 0) {
    const t = d1 / (d1 - d2);
    out.push({
      x: p1.x + (p2.x - p1.x) * t,
      y: p1.y + (p2.y - p1.y) * t,
    });
  }

  return out;
}

function collideOBB(bodyA, bodyB) {
  const axesA = getBodyAxes(bodyA);
  const axesB = getBodyAxes(bodyB);

  const dpx = bodyB.x - bodyA.x;
  const dpy = bodyB.y - bodyA.y;

  const testAxes = [
    { x: axesA.ux, y: axesA.uy, owner: "A", axisIndex: 0 },
    { x: axesA.vx, y: axesA.vy, owner: "A", axisIndex: 1 },
    { x: axesB.ux, y: axesB.uy, owner: "B", axisIndex: 0 },
    { x: axesB.vx, y: axesB.vy, owner: "B", axisIndex: 1 },
  ];

  let minPen = Infinity;
  let bestAxis = null;

  for (let i = 0; i < testAxes.length; i += 1) {
    const axis = testAxes[i];
    const dist = Math.abs(dot(dpx, dpy, axis.x, axis.y));
    const rA =
      bodyA.halfW * Math.abs(dot(axesA.ux, axesA.uy, axis.x, axis.y)) +
      bodyA.halfH * Math.abs(dot(axesA.vx, axesA.vy, axis.x, axis.y));
    const rB =
      bodyB.halfW * Math.abs(dot(axesB.ux, axesB.uy, axis.x, axis.y)) +
      bodyB.halfH * Math.abs(dot(axesB.vx, axesB.vy, axis.x, axis.y));

    const pen = rA + rB - dist;
    if (pen <= 0) {
      return null;
    }

    // Small preference for earlier axes reduces face-flipping jitter
    if (pen < minPen - 0.001) {
      minPen = pen;
      bestAxis = axis;
    }
  }

  if (!bestAxis) {
    return null;
  }

  // Ensure normal points from bodyA to bodyB
  let nx = bestAxis.x;
  let ny = bestAxis.y;
  if (dot(dpx, dpy, nx, ny) < 0) {
    nx = -nx;
    ny = -ny;
  }

  const refIsA = bestAxis.owner === "A";
  const refBody = refIsA ? bodyA : bodyB;
  const incBody = refIsA ? bodyB : bodyA;
  const incAxes = refIsA ? axesB : axesA;

  // Outward normal of reference face pointing toward incident body
  const refNx = refIsA ? nx : -nx;
  const refNy = refIsA ? ny : -ny;
  const refTx = -refNy;
  const refTy = refNx;

  const hRefN = bestAxis.axisIndex === 0 ? refBody.halfW : refBody.halfH;
  const hRefT = bestAxis.axisIndex === 0 ? refBody.halfH : refBody.halfW;

  const faceCenterX = refBody.x + refNx * hRefN;
  const faceCenterY = refBody.y + refNy * hRefN;
  const frontOffset = dot(refNx, refNy, faceCenterX, faceCenterY);
  const centerT = dot(refTx, refTy, refBody.x, refBody.y);

  // Pick incident face most anti-parallel to refNormal
  const incFaces = [
    { nx: incAxes.ux, ny: incAxes.uy, tx: incAxes.vx, ty: incAxes.vy, hn: incBody.halfW, ht: incBody.halfH },
    { nx: -incAxes.ux, ny: -incAxes.uy, tx: incAxes.vx, ty: incAxes.vy, hn: incBody.halfW, ht: incBody.halfH },
    { nx: incAxes.vx, ny: incAxes.vy, tx: incAxes.ux, ty: incAxes.uy, hn: incBody.halfH, ht: incBody.halfW },
    { nx: -incAxes.vx, ny: -incAxes.vy, tx: incAxes.ux, ty: incAxes.uy, hn: incBody.halfH, ht: incBody.halfW },
  ];

  let bestInc = incFaces[0];
  let minDot = dot(bestInc.nx, bestInc.ny, refNx, refNy);
  for (let i = 1; i < incFaces.length; i += 1) {
    const d = dot(incFaces[i].nx, incFaces[i].ny, refNx, refNy);
    if (d < minDot) {
      minDot = d;
      bestInc = incFaces[i];
    }
  }

  const incFaceCx = incBody.x + bestInc.nx * bestInc.hn;
  const incFaceCy = incBody.y + bestInc.ny * bestInc.hn;
  let clipped = [
    { x: incFaceCx - bestInc.tx * bestInc.ht, y: incFaceCy - bestInc.ty * bestInc.ht },
    { x: incFaceCx + bestInc.tx * bestInc.ht, y: incFaceCy + bestInc.ty * bestInc.ht },
  ];

  // Clip incident segment against both side planes of reference face
  clipped = clipSegmentToPlane(clipped[0], clipped[1], refTx, refTy, centerT + hRefT);
  if (clipped.length < 2) {
    return null;
  }

  clipped = clipSegmentToPlane(clipped[0], clipped[1], -refTx, -refTy, -centerT + hRefT);
  if (clipped.length < 2) {
    return null;
  }

  const contacts = [];
  for (let i = 0; i < clipped.length; i += 1) {
    const cp = clipped[i];
    const sep = dot(refNx, refNy, cp.x, cp.y) - frontOffset;
    if (sep <= 0.05) {
      contacts.push({
        x: cp.x,
        y: cp.y,
        penetration: Math.max(0, -sep),
        normalImpulse: 0,
        tangentImpulse: 0,
        restitutionBias: 0,
      });
    }
  }

  if (contacts.length === 0) {
    return null;
  }

  return {
    bodyA,
    bodyB,
    nx,
    ny,
    contacts,
  };
}

function createStaticWall(id, x, y, w, h) {
  const wall = {
    id,
    x,
    y,
    w,
    h,
    halfW: w * 0.5,
    halfH: h * 0.5,
    angle: 0,
    vx: 0,
    vy: 0,
    omega: 0,
    mass: 0,
    invMass: 0,
    inertia: 0,
    invInertia: 0,
    restitution: DEFAULT_RESTITUTION,
    friction: DEFAULT_FRICTION,
    isRound: false,
    isStatic: true,
    sleeping: true,
    sleepTimer: 0,
    aabb: null,
  };
  wall.aabb = computeAABB(wall);
  return wall;
}

function buildWallBounds(width, height) {
  const safeW = Math.max(100, width || 100);
  const safeH = Math.max(100, height || 100);
  const sideHeight = safeH + CEILING_EXTENSION + WALL_THICKNESS;
  const sideCenterY = (safeH - CEILING_EXTENSION + WALL_THICKNESS) * 0.5;

  return [
    createStaticWall(
      "wall-floor",
      safeW * 0.5,
      safeH + WALL_THICKNESS * 0.5,
      safeW + WALL_THICKNESS * 2,
      WALL_THICKNESS,
    ),
    createStaticWall(
      "wall-left",
      -WALL_THICKNESS * 0.5,
      sideCenterY,
      WALL_THICKNESS,
      sideHeight,
    ),
    createStaticWall(
      "wall-right",
      safeW + WALL_THICKNESS * 0.5,
      sideCenterY,
      WALL_THICKNESS,
      sideHeight,
    ),
  ];
}

/**
 * Creates a zero-dependency 2D rigid-body physics world using OBB SAT +
 * 2-point contact manifolds + Sequential Impulse solver.
 */
export function createPhysicsWorld({ width = 1280, height = 800, gravity = GRAVITY } = {}) {
  const bodies = [];
  let walls = buildWallBounds(width, height);
  let accumulator = 0;
  let nextId = 1;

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
    restitution,
    friction = DEFAULT_FRICTION,
  }) {
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    const mass = Math.max(0.2, safeW * safeH * DEFAULT_DENSITY);
    const boxInertia = (mass / 12) * (safeW * safeW + safeH * safeH);
    const inertia = isRound ? Math.max(4, boxInertia * 0.65) : Math.max(4, boxInertia);
    const resolvedRestitution =
      typeof restitution === "number"
        ? restitution
        : isRound
          ? PILL_RESTITUTION
          : DEFAULT_RESTITUTION;

    const body = {
      id: id ?? `body-${nextId++}`,
      x,
      y,
      w: safeW,
      h: safeH,
      halfW: safeW * 0.5,
      halfH: safeH * 0.5,
      angle,
      vx,
      vy,
      omega,
      mass,
      invMass: 1 / mass,
      inertia,
      invInertia: 1 / inertia,
      restitution: resolvedRestitution,
      friction,
      isRound,
      isStatic: false,
      sleeping: false,
      sleepTimer: 0,
      aabb: null,
    };
    body.aabb = computeAABB(body);
    bodies.push(body);
    return body;
  }

  function wakeBody(body) {
    if (!body || body.isStatic) return;
    body.sleeping = false;
    body.sleepTimer = 0;
  }

  function wakeAll() {
    for (let i = 0; i < bodies.length; i += 1) {
      wakeBody(bodies[i]);
    }
  }

  function setBounds(nextWidth, nextHeight) {
    walls = buildWallBounds(nextWidth, nextHeight);
  }

  function allSleeping() {
    if (bodies.length === 0) return true;
    for (let i = 0; i < bodies.length; i += 1) {
      if (!bodies[i].sleeping) return false;
    }
    return true;
  }

  function stepSingleFixed(dt) {
    const linearDamping = Math.max(0, 1 - AIR_DAMPING);

    // 1. Integrate forces & apply damping for awake dynamic bodies
    for (let i = 0; i < bodies.length; i += 1) {
      const b = bodies[i];
      if (b.sleeping) continue;

      b.vy += gravity * dt;
      b.vx *= linearDamping;
      b.vy *= linearDamping;
      b.omega *= linearDamping;

      const speedSq = b.vx * b.vx + b.vy * b.vy;
      if (speedSq > MAX_SPEED * MAX_SPEED) {
        const scale = MAX_SPEED / Math.sqrt(speedSq);
        b.vx *= scale;
        b.vy *= scale;
      }
      b.omega = clamp(b.omega, -MAX_OMEGA, MAX_OMEGA);
      b.aabb = computeAABB(b);
    }

    // 2. Broadphase + Narrowphase manifold generation
    const manifolds = [];
    const totalCount = bodies.length;

    for (let i = 0; i < totalCount; i += 1) {
      const a = bodies[i];

      // Body vs Static Walls
      if (!a.sleeping) {
        for (let w = 0; w < walls.length; w += 1) {
          const wall = walls[w];
          if (!aabbOverlaps(a.aabb, wall.aabb)) continue;
          const m = collideOBB(a, wall);
          if (m) manifolds.push(m);
        }
      }

      // Body vs Body
      for (let j = i + 1; j < totalCount; j += 1) {
        const b = bodies[j];
        if (a.sleeping && b.sleeping) continue;
        if (!aabbOverlaps(a.aabb, b.aabb)) continue;

        const m = collideOBB(a, b);
        if (!m) continue;

        // Wake sleeping partner on meaningful impact or overlap
        if (a.sleeping || b.sleeping) {
          const awake = a.sleeping ? b : a;
          const sleeper = a.sleeping ? a : b;
          const awakeSpeedSq = awake.vx * awake.vx + awake.vy * awake.vy;
          let maxPen = 0;
          for (let c = 0; c < m.contacts.length; c += 1) {
            if (m.contacts[c].penetration > maxPen) {
              maxPen = m.contacts[c].penetration;
            }
          }
          if (awakeSpeedSq > WAKE_IMPACT_SPEED * WAKE_IMPACT_SPEED || maxPen > SLOP * 2) {
            wakeBody(sleeper);
          }
        }

        manifolds.push(m);
      }
    }

    // Precompute restitution bias per contact before iterations
    for (let mIdx = 0; mIdx < manifolds.length; mIdx += 1) {
      const m = manifolds[mIdx];
      const { bodyA: a, bodyB: b, nx, ny, contacts } = m;
      const e = Math.min(a.restitution, b.restitution);

      for (let cIdx = 0; cIdx < contacts.length; cIdx += 1) {
        const c = contacts[cIdx];
        const rAx = c.x - a.x;
        const rAy = c.y - a.y;
        const rBx = c.x - b.x;
        const rBy = c.y - b.y;

        const vAx = a.vx - a.omega * rAy;
        const vAy = a.vy + a.omega * rAx;
        const vBx = b.vx - b.omega * rBy;
        const vBy = b.vy + b.omega * rBx;

        const vn = dot(vBx - vAx, vBy - vAy, nx, ny);
        c.restitutionBias = vn < -RESTITUTION_VEL_THRESHOLD ? -e * vn : 0;
      }
    }

    // 3. Sequential Impulse velocity solver
    for (let iter = 0; iter < SOLVER_ITERATIONS; iter += 1) {
      for (let mIdx = 0; mIdx < manifolds.length; mIdx += 1) {
        const m = manifolds[mIdx];
        const { bodyA: a, bodyB: b, nx, ny, contacts } = m;
        if (a.sleeping && b.sleeping) continue;

        const tx = -ny;
        const ty = nx;
        const mu = Math.sqrt(a.friction * b.friction);

        for (let cIdx = 0; cIdx < contacts.length; cIdx += 1) {
          const c = contacts[cIdx];
          const rAx = c.x - a.x;
          const rAy = c.y - a.y;
          const rBx = c.x - b.x;
          const rBy = c.y - b.y;

          // Normal impulse
          let vAx = a.vx - a.omega * rAy;
          let vAy = a.vy + a.omega * rAx;
          let vBx = b.vx - b.omega * rBy;
          let vBy = b.vy + b.omega * rBx;

          const vn = dot(vBx - vAx, vBy - vAy, nx, ny);
          const rnA = cross(rAx, rAy, nx, ny);
          const rnB = cross(rBx, rBy, nx, ny);
          const kNormal =
            a.invMass +
            b.invMass +
            a.invInertia * rnA * rnA +
            b.invInertia * rnB * rnB;

          if (kNormal > 0) {
            let dJn = (-vn + c.restitutionBias) / kNormal;
            const nextJn = Math.max(c.normalImpulse + dJn, 0);
            dJn = nextJn - c.normalImpulse;
            c.normalImpulse = nextJn;

            const pnx = dJn * nx;
            const pny = dJn * ny;

            if (!a.isStatic) {
              a.vx -= a.invMass * pnx;
              a.vy -= a.invMass * pny;
              a.omega -= a.invInertia * cross(rAx, rAy, pnx, pny);
            }
            if (!b.isStatic) {
              b.vx += b.invMass * pnx;
              b.vy += b.invMass * pny;
              b.omega += b.invInertia * cross(rBx, rBy, pnx, pny);
            }
          }

          // Friction impulse
          vAx = a.vx - a.omega * rAy;
          vAy = a.vy + a.omega * rAx;
          vBx = b.vx - b.omega * rBy;
          vBy = b.vy + b.omega * rBx;

          const vt = dot(vBx - vAx, vBy - vAy, tx, ty);
          const rtA = cross(rAx, rAy, tx, ty);
          const rtB = cross(rBx, rBy, tx, ty);
          const kTangent =
            a.invMass +
            b.invMass +
            a.invInertia * rtA * rtA +
            b.invInertia * rtB * rtB;

          if (kTangent > 0) {
            let dJt = -vt / kTangent;
            const maxJt = mu * c.normalImpulse;
            const nextJt = clamp(c.tangentImpulse + dJt, -maxJt, maxJt);
            dJt = nextJt - c.tangentImpulse;
            c.tangentImpulse = nextJt;

            const ptx = dJt * tx;
            const pty = dJt * ty;

            if (!a.isStatic) {
              a.vx -= a.invMass * ptx;
              a.vy -= a.invMass * pty;
              a.omega -= a.invInertia * cross(rAx, rAy, ptx, pty);
            }
            if (!b.isStatic) {
              b.vx += b.invMass * ptx;
              b.vy += b.invMass * pty;
              b.omega += b.invInertia * cross(rBx, rBy, ptx, pty);
            }
          }
        }
      }
    }

    // 4. Baumgarte positional slop correction (prevents sinking & jitter)
    for (let mIdx = 0; mIdx < manifolds.length; mIdx += 1) {
      const m = manifolds[mIdx];
      const { bodyA: a, bodyB: b, nx, ny, contacts } = m;
      const totalInvMass = a.invMass + b.invMass;
      if (totalInvMass === 0) continue;

      let maxPen = 0;
      for (let cIdx = 0; cIdx < contacts.length; cIdx += 1) {
        if (contacts[cIdx].penetration > maxPen) {
          maxPen = contacts[cIdx].penetration;
        }
      }

      const correction =
        (Math.max(maxPen - SLOP, 0) / totalInvMass) * BAUMGARTE_PERCENT;
      if (correction <= 0) continue;

      const cx = correction * nx;
      const cy = correction * ny;
      if (!a.isStatic) {
        a.x -= a.invMass * cx;
        a.y -= a.invMass * cy;
      }
      if (!b.isStatic) {
        b.x += b.invMass * cx;
        b.y += b.invMass * cy;
      }
    }

    // 5. Integrate positions and update sleep states
    for (let i = 0; i < bodies.length; i += 1) {
      const b = bodies[i];
      if (b.sleeping) continue;

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.omega * dt;
      b.aabb = computeAABB(b);

      const speedSq = b.vx * b.vx + b.vy * b.vy;
      const omegaSq = b.omega * b.omega;
      if (speedSq < SLEEP_LINEAR_SQ && omegaSq < SLEEP_ANGULAR_SQ) {
        b.sleepTimer += dt;
        if (b.sleepTimer >= SLEEP_TIME_THRESHOLD) {
          b.sleeping = true;
          b.vx = 0;
          b.vy = 0;
          b.omega = 0;
        }
      } else {
        b.sleepTimer = 0;
      }
    }
  }

  function step(frameDt) {
    const safeDt = Math.min(Math.max(frameDt || 0, 0), MAX_FRAME_DT);
    if (safeDt === 0) return;

    accumulator += safeDt;
    let substeps = 0;
    while (accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      stepSingleFixed(FIXED_DT);
      accumulator -= FIXED_DT;
      substeps += 1;
    }

    // Prevent runaway backlog if frame rate drops below 20fps
    if (substeps === MAX_SUBSTEPS && accumulator > FIXED_DT) {
      accumulator = 0;
    }
  }

  return {
    bodies,
    addBody,
    step,
    setBounds,
    wakeAll,
    allSleeping,
  };
}

export const PHYSICS_CONSTANTS = {
  FIXED_DT,
  MAX_FRAME_DT,
  MAX_SUBSTEPS,
  SOLVER_ITERATIONS,
  GRAVITY,
  SLEEP_TIME_THRESHOLD,
};
