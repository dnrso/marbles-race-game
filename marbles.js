(function () {
  "use strict";

  const { Bodies, Body, Composite } = Matter;
  const marbles = [];

  function colorFor(index) {
    const hue = (index * 137.508 + 8) % 360;
    return `hsl(${hue.toFixed(1)} 78% 54%)`;
  }

  function radiusFor(count) {
    return Math.max(5.1, Math.min(9.5, 12 - Math.log10(count) * 2.3));
  }

  function deterministicJitter(index) {
    const value = Math.sin(index * 91.733) * 43758.5453;
    return (value - Math.floor(value) - 0.5) * 0.7;
  }

  function create(count) {
    clear();

    const radius = radiusFor(count);
    const gap = Math.max(1.4, radius * 0.28);
    const spacing = radius * 2 + gap;
    const usableWidth = PinballPhysics.WORLD_WIDTH - 72;
    const columns = Math.max(1, Math.floor(usableWidth / spacing));
    const rows = Math.ceil(count / columns);
    const actualColumns = Math.min(columns, count);
    const gridWidth = (actualColumns - 1) * spacing;
    const startX = (PinballPhysics.WORLD_WIDTH - gridWidth) / 2;
    const startY = Math.max(42, 332 - rows * spacing);

    for (let index = 0; index < count; index += 1) {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = startX + column * spacing + deterministicJitter(index);
      const y = startY + row * spacing + deterministicJitter(index + 500);
      const color = colorFor(index);
      const body = Bodies.circle(x, y, radius, {
        restitution: 0.54,
        friction: 0.015,
        frictionStatic: 0.02,
        frictionAir: 0.0015,
        density: 0.001,
        label: "marble",
        collisionFilter: { category: 0x0001 }
      });

      body.plugin.marbleNumber = index + 1;
      body.plugin.marbleColor = color;
      body.plugin.physicsX = x;
      body.plugin.physicsY = y;
      body.plugin.physicsAngle = 0;
      body.plugin.renderPreviousX = x;
      body.plugin.renderPreviousY = y;
      body.plugin.renderPreviousAngle = 0;
      body.plugin.previousY = y;
      body.plugin.stillTime = 0;

      marbles.push({
        number: index + 1,
        color,
        radius,
        body,
        finished: false
      });
    }

    Composite.add(PinballPhysics.engine().world, marbles.map((marble) => marble.body));
    return marbles;
  }

  function clear() {
    for (const marble of marbles) {
      Composite.remove(PinballPhysics.engine().world, marble.body);
    }
    marbles.length = 0;
  }

  function removeFromWorld(marble) {
    Composite.remove(PinballPhysics.engine().world, marble.body);
  }

  function nudgeStalled(marble, deltaMs) {
    if (marble.finished) return;
    const speed = marble.body.speed;
    const belowStart = marble.body.position.y > 380;

    if (belowStart && speed < 0.22) {
      marble.body.plugin.stillTime += deltaMs;
    } else {
      marble.body.plugin.stillTime = 0;
    }

    if (marble.body.plugin.stillTime > 1300) {
      const direction = marble.number % 2 === 0 ? 1 : -1;
      Body.applyForce(marble.body, marble.body.position, {
        x: direction * marble.body.mass * 0.00035,
        y: marble.body.mass * 0.0014
      });
      marble.body.plugin.stillTime = 0;
    }
  }

  function keepInsideTrack(marble) {
    if (marble.finished) return;
    const { body, radius } = marble;
    const minX = PinballPhysics.TRACK_INSET + radius;
    const maxX = PinballPhysics.WORLD_WIDTH - PinballPhysics.TRACK_INSET - radius;
    let correctedX = body.position.x;
    let correctedVelocityX = body.velocity.x;

    if (body.position.x < minX) {
      correctedX = minX;
      correctedVelocityX = body.velocity.x < 0
        ? -body.velocity.x * 0.35
        : body.velocity.x;
    } else if (body.position.x > maxX) {
      correctedX = maxX;
      correctedVelocityX = body.velocity.x > 0
        ? -body.velocity.x * 0.35
        : body.velocity.x;
    }

    if (correctedX !== body.position.x) {
      Body.setPosition(body, { x: correctedX, y: body.position.y });
      Body.setVelocity(body, {
        x: correctedVelocityX,
        y: body.velocity.y
      });
    }
  }

  window.MarbleManager = {
    create,
    clear,
    all: () => marbles,
    removeFromWorld,
    nudgeStalled,
    keepInsideTrack
  };
})();
