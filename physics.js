(function () {
  "use strict";

  const { Engine, Bodies, Body, Composite, Constraint } = Matter;

  const WORLD_WIDTH = 900;
  const WORLD_HEIGHT = 3600;
  const FINISH_Y = 3370;
  const WALL_THICKNESS = 42;
  const TRACK_INSET = 16;
  const FIXED_STEP = 1000 / 60;
  const BASE_GRAVITY_SCALE = 0.001;

  let engine;
  let accumulator = 0;
  let lastTimestamp = 0;
  let interpolationAlpha = 1;
  let nextObstacleId = 1;
  const obstacles = [];
  const boundaries = [];

  function createEngine() {
    engine = Engine.create({
      positionIterations: 10,
      velocityIterations: 6,
      constraintIterations: 2,
      enableSleeping: false
    });
    engine.gravity.y = 1;
    engine.gravity.scale = BASE_GRAVITY_SCALE;
  }

  function setGravity(multiplier) {
    const safeMultiplier = Math.max(0.1, Math.min(2, Number(multiplier) || 0.4));
    engine.gravity.scale = BASE_GRAVITY_SCALE * safeMultiplier;
  }

  function addBoundaries() {
    const options = {
      isStatic: true,
      friction: 0.15,
      restitution: 0.45,
      label: "boundary",
      collisionFilter: { category: 0x0002 }
    };

    boundaries.push(
      Bodies.rectangle(TRACK_INSET - WALL_THICKNESS / 2, WORLD_HEIGHT / 2, WALL_THICKNESS, WORLD_HEIGHT, options),
      Bodies.rectangle(WORLD_WIDTH - TRACK_INSET + WALL_THICKNESS / 2, WORLD_HEIGHT / 2, WALL_THICKNESS, WORLD_HEIGHT, options),
      Bodies.rectangle(WORLD_WIDTH / 2, -WALL_THICKNESS / 2, WORLD_WIDTH, WALL_THICKNESS, options),
      Bodies.rectangle(WORLD_WIDTH / 2, WORLD_HEIGHT + WALL_THICKNESS / 2, WORLD_WIDTH, WALL_THICKNESS, options)
    );

    Composite.add(engine.world, boundaries);
  }

  function obstacleOptions(type) {
    return {
      isStatic: type !== "spinner",
      friction: 0.08,
      frictionStatic: 0.15,
      frictionAir: type === "spinner" ? 0.012 : 0,
      restitution: 0.72,
      density: 0.004,
      label: `obstacle:${type}`,
      collisionFilter: { category: 0x0004 }
    };
  }

  function makeObstacleBody(type, x, y, angle) {
    let body;
    if (type === "circle") {
      body = Bodies.circle(x, y, 28, obstacleOptions(type));
    } else if (type === "box") {
      body = Bodies.rectangle(x, y, 68, 68, obstacleOptions(type));
    } else {
      const width = type === "spinner" ? 150 : 132;
      const height = type === "spinner" ? 10 : 12;
      body = Bodies.rectangle(x, y, width, height, obstacleOptions(type));
    }
    Body.setAngle(body, angle || 0);
    return body;
  }

  function addObstacle(type, x, y, angle = 0) {
    const safeX = Math.max(55, Math.min(WORLD_WIDTH - 55, x));
    const safeY = Math.max(410, Math.min(FINISH_Y - 90, y));
    const body = makeObstacleBody(type, safeX, safeY, angle);
    const obstacle = {
      id: nextObstacleId++,
      type,
      body,
      constraint: null,
      scale: 1
    };

    body.plugin.obstacleId = obstacle.id;

    if (type === "spinner") {
      obstacle.constraint = Constraint.create({
        pointA: { x: safeX, y: safeY },
        bodyB: body,
        pointB: { x: 0, y: 0 },
        stiffness: 1,
        damping: 0.08,
        length: 0
      });
      Composite.add(engine.world, [body, obstacle.constraint]);
    } else {
      Composite.add(engine.world, body);
    }

    obstacles.push(obstacle);
    return obstacle;
  }

  function removeObstacle(obstacle) {
    const index = obstacles.indexOf(obstacle);
    if (index < 0) return;
    Composite.remove(engine.world, obstacle.body);
    if (obstacle.constraint) Composite.remove(engine.world, obstacle.constraint);
    obstacles.splice(index, 1);
  }

  function clearObstacles() {
    [...obstacles].forEach(removeObstacle);
  }

  function moveObstacle(obstacle, x, y) {
    const safeX = Math.max(45, Math.min(WORLD_WIDTH - 45, x));
    const safeY = Math.max(390, Math.min(FINISH_Y - 70, y));
    Body.setPosition(obstacle.body, { x: safeX, y: safeY });
    Body.setVelocity(obstacle.body, { x: 0, y: 0 });
    if (obstacle.constraint) {
      obstacle.constraint.pointA.x = safeX;
      obstacle.constraint.pointA.y = safeY;
    }
  }

  function rotateObstacle(obstacle, angle) {
    Body.setAngle(obstacle.body, angle);
    Body.setAngularVelocity(obstacle.body, 0);
  }

  function setObstacleScale(obstacle, scale) {
    if (!obstacle || !obstacles.includes(obstacle)) return;
    const targetScale = Math.max(0.5, Math.min(2, Number(scale) || 1));
    const factor = targetScale / obstacle.scale;
    Body.scale(obstacle.body, factor, factor);
    obstacle.scale = targetScale;
    Body.setVelocity(obstacle.body, { x: 0, y: 0 });
    Body.setAngularVelocity(obstacle.body, 0);
  }

  function mirrorObstacle(obstacle) {
    if (!obstacle || !obstacles.includes(obstacle)) return null;
    const mirrored = addObstacle(
      obstacle.type,
      WORLD_WIDTH - obstacle.body.position.x,
      obstacle.body.position.y,
      -obstacle.body.angle
    );
    setObstacleScale(mirrored, obstacle.scale);
    return mirrored;
  }

  function serializeTrack(name) {
    return {
      version: 1,
      name: String(name || "Untitled Track").trim() || "Untitled Track",
      world: {
        width: WORLD_WIDTH,
        height: WORLD_HEIGHT,
        finishY: FINISH_Y
      },
      obstacles: obstacles.map((obstacle) => ({
        type: obstacle.type,
        x: Number(obstacle.body.position.x.toFixed(3)),
        y: Number(obstacle.body.position.y.toFixed(3)),
        angle: Number(obstacle.body.angle.toFixed(6)),
        scale: Number(obstacle.scale.toFixed(2))
      }))
    };
  }

  function validateTrack(data) {
    const allowedTypes = new Set(["bar", "circle", "box", "spinner"]);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("트랙 JSON의 최상위 값은 객체여야 합니다.");
    }
    if (data.version !== 1) {
      throw new Error("지원하지 않는 트랙 버전입니다.");
    }
    if (data.world && (
      Number(data.world.width) !== WORLD_WIDTH ||
      Number(data.world.height) !== WORLD_HEIGHT ||
      Number(data.world.finishY) !== FINISH_Y
    )) {
      throw new Error("현재 게임 크기와 호환되지 않는 트랙입니다.");
    }
    if (!Array.isArray(data.obstacles)) {
      throw new Error("obstacles 배열이 없습니다.");
    }
    if (data.obstacles.length > 5000) {
      throw new Error("장애물은 최대 5,000개까지 불러올 수 있습니다.");
    }

    const normalized = data.obstacles.map((item, index) => {
      if (!item || typeof item !== "object" || !allowedTypes.has(item.type)) {
        throw new Error(`${index + 1}번 장애물 유형이 올바르지 않습니다.`);
      }
      const x = Number(item.x);
      const y = Number(item.y);
      const angle = Number(item.angle || 0);
      const scale = Number(item.scale || 1);
      if (![x, y, angle, scale].every(Number.isFinite)) {
        throw new Error(`${index + 1}번 장애물 값이 숫자가 아닙니다.`);
      }
      if (x < 0 || x > WORLD_WIDTH || y < 0 || y > WORLD_HEIGHT) {
        throw new Error(`${index + 1}번 장애물 좌표가 트랙 범위를 벗어났습니다.`);
      }
      if (scale < 0.5 || scale > 2) {
        throw new Error(`${index + 1}번 장애물 크기는 0.5~2 사이여야 합니다.`);
      }
      return { type: item.type, x, y, angle, scale };
    });

    return {
      version: 1,
      name: typeof data.name === "string" && data.name.trim()
        ? data.name.trim().slice(0, 100)
        : "Untitled Track",
      obstacles: normalized
    };
  }

  function loadTrack(data) {
    const track = validateTrack(data);
    clearObstacles();
    for (const item of track.obstacles) {
      const obstacle = addObstacle(item.type, item.x, item.y, item.angle);
      setObstacleScale(obstacle, item.scale);
    }
    return track;
  }

  function updateSpinners() {
    for (const obstacle of obstacles) {
      if (obstacle.type !== "spinner") continue;
      const body = obstacle.body;
      body.plugin.renderPreviousX = body.position.x;
      body.plugin.renderPreviousY = body.position.y;
      body.plugin.renderPreviousAngle = body.angle;
      Body.setAngularVelocity(obstacle.body, 0.055);
    }
  }

  function step(timestamp, speed, afterStep) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const frameDelta = Math.min(50, timestamp - lastTimestamp);
    lastTimestamp = timestamp;
    accumulator += frameDelta * speed;

    let steps = 0;
    while (accumulator >= FIXED_STEP && steps < 8) {
      updateSpinners();
      Engine.update(engine, FIXED_STEP);
      if (afterStep) afterStep(FIXED_STEP);
      accumulator -= FIXED_STEP;
      steps += 1;
    }

    if (steps === 8) accumulator = 0;
    interpolationAlpha = Math.max(0, Math.min(1, accumulator / FIXED_STEP));
  }

  function resetClock() {
    accumulator = 0;
    lastTimestamp = 0;
    interpolationAlpha = 1;
  }

  function initialize() {
    createEngine();
    addBoundaries();
  }

  initialize();

  window.PinballPhysics = {
    WORLD_WIDTH,
    WORLD_HEIGHT,
    FINISH_Y,
    TRACK_INSET,
    engine: () => engine,
    obstacles: () => obstacles,
    boundaries: () => boundaries,
    addObstacle,
    removeObstacle,
    clearObstacles,
    moveObstacle,
    rotateObstacle,
    setObstacleScale,
    mirrorObstacle,
    serializeTrack,
    validateTrack,
    loadTrack,
    setGravity,
    gravity: () => engine.gravity.scale / BASE_GRAVITY_SCALE,
    interpolationAlpha: () => interpolationAlpha,
    step,
    resetClock
  };
})();
