(function () {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const context = canvas.getContext("2d", { alpha: false });
  const VIEW_WIDTH = PinballPhysics.WORLD_WIDTH;
  const HANDLE_DISTANCE = 54;
  const RACE_ZOOM = 2;
  let cameraX = 0;
  let cameraY = 0;
  let viewportHeight = 700;
  let cameraZoom = 1;
  let selectedObstacle = null;
  let animationFrame = 0;
  let lastCssWidth = 0;
  let lastCssHeight = 0;
  let onFrame = null;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (rect.width === lastCssWidth && rect.height === lastCssHeight) return;
    lastCssWidth = rect.width;
    lastCssHeight = rect.height;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    viewportHeight = rect.height * VIEW_WIDTH / rect.width;
    cameraX = clampCameraX(cameraX);
    cameraY = clampCamera(cameraY);
  }

  function visibleWidth() {
    return VIEW_WIDTH / cameraZoom;
  }

  function visibleHeight() {
    return viewportHeight / cameraZoom;
  }

  function clampCameraX(value) {
    return Math.max(0, Math.min(VIEW_WIDTH - visibleWidth(), value));
  }

  function clampCamera(value) {
    return Math.max(0, Math.min(PinballPhysics.WORLD_HEIGHT - visibleHeight(), value));
  }

  function setCameraY(value) {
    cameraY = clampCamera(value);
  }

  function worldPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = VIEW_WIDTH / (rect.width * cameraZoom);
    return {
      x: cameraX + (clientX - rect.left) * scale,
      y: cameraY + (clientY - rect.top) * scale
    };
  }

  function isVisible(body, margin = 100) {
    return body.bounds.max.y >= cameraY - margin &&
      body.bounds.min.y <= cameraY + visibleHeight() + margin;
  }

  function renderPose(body) {
    const alpha = RaceController.isRunning()
      ? PinballPhysics.interpolationAlpha()
      : 1;
    const previousX = body.plugin.renderPreviousX;
    const previousY = body.plugin.renderPreviousY;
    const previousAngle = body.plugin.renderPreviousAngle;
    if (![previousX, previousY, previousAngle].every(Number.isFinite)) {
      return { x: body.position.x, y: body.position.y, angle: body.angle };
    }

    let angleDelta = body.angle - previousAngle;
    if (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
    if (angleDelta < -Math.PI) angleDelta += Math.PI * 2;
    return {
      x: previousX + (body.position.x - previousX) * alpha,
      y: previousY + (body.position.y - previousY) * alpha,
      angle: previousAngle + angleDelta * alpha
    };
  }

  function traceBody(body, pose) {
    context.beginPath();
    if (body.circleRadius) {
      context.arc(pose.x, pose.y, body.circleRadius, 0, Math.PI * 2);
      return;
    }

    const angleDelta = pose.angle - body.angle;
    const cosine = Math.cos(angleDelta);
    const sine = Math.sin(angleDelta);
    const vertexAt = (vertex) => {
      const relativeX = vertex.x - body.position.x;
      const relativeY = vertex.y - body.position.y;
      return {
        x: pose.x + relativeX * cosine - relativeY * sine,
        y: pose.y + relativeX * sine + relativeY * cosine
      };
    };

    const first = vertexAt(body.vertices[0]);
    context.moveTo(first.x, first.y);
    for (let i = 1; i < body.vertices.length; i += 1) {
      const vertex = vertexAt(body.vertices[i]);
      context.lineTo(vertex.x, vertex.y);
    }
    context.closePath();
  }

  function drawBackground() {
    const viewWidth = visibleWidth();
    const viewHeight = visibleHeight();
    const gradient = context.createLinearGradient(0, cameraY, 0, cameraY + viewHeight);
    gradient.addColorStop(0, "#081421");
    gradient.addColorStop(1, "#0b1b2b");
    context.fillStyle = gradient;
    context.fillRect(cameraX, cameraY, viewWidth, viewHeight);

    context.strokeStyle = "rgba(91, 139, 181, 0.10)";
    context.lineWidth = 1;
    const firstLine = Math.floor(cameraY / 100) * 100;
    for (let y = firstLine; y < cameraY + viewHeight; y += 100) {
      context.beginPath();
      context.moveTo(cameraX, y);
      context.lineTo(cameraX + viewWidth, y);
      context.stroke();
    }

    const progress = Math.round((cameraY / (PinballPhysics.WORLD_HEIGHT - viewHeight)) * 100);
    context.fillStyle = "rgba(255,255,255,0.22)";
    context.font = "700 13px system-ui";
    context.textAlign = "right";
    context.fillText(
      `TRACK ${Number.isFinite(progress) ? progress : 0}%`,
      cameraX + viewWidth - 18,
      cameraY + 28
    );
  }

  function drawFinishLine() {
    const y = PinballPhysics.FINISH_Y;
    if (y < cameraY - 30 || y > cameraY + visibleHeight() + 30) return;
    const tile = 24;
    for (let x = 0; x < VIEW_WIDTH; x += tile) {
      context.fillStyle = Math.floor(x / tile) % 2 === 0 ? "#f5f7fb" : "#18263a";
      context.fillRect(x, y - 8, tile, 16);
    }
    context.fillStyle = "#ffca58";
    context.font = "900 18px system-ui";
    context.textAlign = "center";
    context.fillText("FINISH", VIEW_WIDTH / 2, y - 18);
  }

  function drawBoundaries() {
    const inset = PinballPhysics.TRACK_INSET;
    context.fillStyle = "#243b56";
    context.fillRect(0, cameraY, inset, visibleHeight());
    context.fillRect(VIEW_WIDTH - inset, cameraY, inset, visibleHeight());
  }

  function drawObstacles() {
    for (const obstacle of PinballPhysics.obstacles()) {
      const body = obstacle.body;
      if (!isVisible(body)) continue;
      const pose = renderPose(body);

      traceBody(body, pose);
      context.fillStyle = obstacle.type === "spinner" ? "#ffb84c" : "#2e9fc6";
      context.fill();
      context.lineWidth = 3;
      context.strokeStyle = obstacle.type === "spinner" ? "#ffe0a6" : "#83dcf3";
      context.stroke();

      if (obstacle.type === "spinner") {
        context.beginPath();
        context.arc(pose.x, pose.y, 7, 0, Math.PI * 2);
        context.fillStyle = "#152238";
        context.fill();
        context.lineWidth = 2;
        context.strokeStyle = "#fff2cf";
        context.stroke();
      }
    }
  }

  function drawMarbles() {
    for (const marble of MarbleManager.all()) {
      if (marble.finished || !isVisible(marble.body, 25)) continue;
      const { body, radius, color, number } = marble;
      const pose = renderPose(body);

      context.beginPath();
      context.arc(pose.x, pose.y, radius, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
      context.lineWidth = Math.max(0.7, radius * 0.12);
      context.strokeStyle = "rgba(255,255,255,0.7)";
      context.stroke();

      context.fillStyle = "#fff";
      context.font = `900 ${Math.max(3.2, radius * 0.83)}px Arial`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(String(number), pose.x, pose.y + 0.25, radius * 1.72);
    }
  }

  function handlePosition(obstacle) {
    const angle = obstacle.body.angle - Math.PI / 2;
    const width = obstacle.body.bounds.max.x - obstacle.body.bounds.min.x;
    const height = obstacle.body.bounds.max.y - obstacle.body.bounds.min.y;
    const distance = Math.max(HANDLE_DISTANCE, Math.min(width, height) / 2 + 28);
    return {
      x: obstacle.body.position.x + Math.cos(angle) * distance,
      y: obstacle.body.position.y + Math.sin(angle) * distance
    };
  }

  function drawSelection() {
    if (!selectedObstacle || RaceController.isRunning()) return;
    const body = selectedObstacle.body;
    if (!isVisible(body)) return;

    context.save();
    context.setLineDash([8, 6]);
    context.lineWidth = 2;
    context.strokeStyle = "#ffdf77";
    context.strokeRect(
      body.bounds.min.x - 8,
      body.bounds.min.y - 8,
      body.bounds.max.x - body.bounds.min.x + 16,
      body.bounds.max.y - body.bounds.min.y + 16
    );
    context.restore();

    if (selectedObstacle.type === "circle") return;
    const handle = handlePosition(selectedObstacle);
    context.beginPath();
    context.moveTo(body.position.x, body.position.y);
    context.lineTo(handle.x, handle.y);
    context.strokeStyle = "#ffdf77";
    context.lineWidth = 2;
    context.stroke();
    context.beginPath();
    context.arc(handle.x, handle.y, 10, 0, Math.PI * 2);
    context.fillStyle = "#ffca58";
    context.fill();
    context.strokeStyle = "#fff3c4";
    context.stroke();
  }

  function followRace() {
    if (!RaceController.isRunning()) {
      cameraZoom += (1 - cameraZoom) * 0.1;
      if (Math.abs(cameraZoom - 1) < 0.001) cameraZoom = 1;
      cameraX += (0 - cameraX) * 0.1;
      cameraX = clampCameraX(cameraX);
      cameraY = clampCamera(cameraY);
      return;
    }

    const active = MarbleManager.all().filter((marble) => !marble.finished);
    if (active.length === 0) {
      setCameraY(PinballPhysics.FINISH_Y - visibleHeight() * 0.72);
      return;
    }

    const leader = active.reduce((currentLeader, marble) =>
      marble.body.position.y > currentLeader.body.position.y ? marble : currentLeader
    );
    cameraZoom += (RACE_ZOOM - cameraZoom) * 0.08;
    const targetX = leader.body.position.x - visibleWidth() / 2;
    const targetY = leader.body.position.y - visibleHeight() * 0.7;
    cameraX += (clampCameraX(targetX) - cameraX) * 0.12;
    cameraY += (clampCamera(targetY) - cameraY) * 0.12;
  }

  function render(timestamp) {
    resize();
    if (onFrame) onFrame(timestamp);
    followRace();

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const scale = lastCssWidth / VIEW_WIDTH * cameraZoom;
    context.setTransform(
      dpr * scale,
      0,
      0,
      dpr * scale,
      -cameraX * dpr * scale,
      -cameraY * dpr * scale
    );

    drawBackground();
    drawFinishLine();
    drawBoundaries();
    drawObstacles();
    drawMarbles();
    drawSelection();

    animationFrame = requestAnimationFrame(render);
  }

  function start(frameCallback) {
    onFrame = frameCallback;
    if (!animationFrame) animationFrame = requestAnimationFrame(render);
  }

  function selectObstacle(obstacle) {
    selectedObstacle = obstacle;
  }

  window.GameRenderer = {
    canvas,
    start,
    setCameraY,
    getCameraY: () => cameraY,
    getViewportHeight: () => visibleHeight(),
    getZoom: () => cameraZoom,
    worldPoint,
    selectObstacle,
    selectedObstacle: () => selectedObstacle,
    handlePosition
  };
})();
