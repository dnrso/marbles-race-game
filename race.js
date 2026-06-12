(function () {
  "use strict";

  let state = "idle";
  let elapsedMs = 0;
  let totalCount = 0;
  let finishLimit = 0;
  const results = [];
  const listeners = new Set();

  function emit(event, payload) {
    for (const listener of listeners) listener(event, payload);
  }

  function prepare(count, requestedFinishLimit) {
    MarbleManager.create(count);
    results.length = 0;
    elapsedMs = 0;
    totalCount = count;
    finishLimit = Math.max(1, Math.min(count, Number(requestedFinishLimit) || count));
    state = "idle";
    PinballPhysics.resetClock();
    emit("prepared", snapshot());
  }

  function start() {
    if (state === "running" || MarbleManager.all().length === 0) return;
    state = "running";
    PinballPhysics.resetClock();
    emit("started", snapshot());
  }

  function stop() {
    if (state !== "running") return;
    state = "stopped";
    emit("stopped", snapshot());
  }

  function finishMarble(marble) {
    marble.finished = true;
    const result = {
      rank: results.length + 1,
      number: marble.number,
      color: marble.color,
      timeMs: elapsedMs
    };
    results.push(result);
    MarbleManager.removeFromWorld(marble);
    emit("finish", result);

    if (results.length >= finishLimit) {
      state = "finished";
      emit("completed", snapshot());
    }
  }

  function update(deltaMs) {
    if (state !== "running") return;
    elapsedMs += deltaMs;

    for (const marble of MarbleManager.all()) {
      if (marble.finished) continue;
      const body = marble.body;
      MarbleManager.keepInsideTrack(marble);
      MarbleManager.nudgeStalled(marble, deltaMs);

      body.plugin.renderPreviousX = body.plugin.physicsX;
      body.plugin.renderPreviousY = body.plugin.physicsY;
      body.plugin.renderPreviousAngle = body.plugin.physicsAngle;
      body.plugin.physicsX = body.position.x;
      body.plugin.physicsY = body.position.y;
      body.plugin.physicsAngle = body.angle;

      if (body.position.y >= PinballPhysics.FINISH_Y) {
        finishMarble(marble);
        if (state !== "running") break;
      }
      body.plugin.previousY = body.position.y;
    }
  }

  function tick(timestamp, speed) {
    if (state !== "running") return;
    PinballPhysics.step(timestamp, speed, update);
  }

  function snapshot() {
    return {
      state,
      elapsedMs,
      totalCount,
      finishLimit,
      finishedCount: results.length,
      results: [...results]
    };
  }

  window.RaceController = {
    prepare,
    start,
    stop,
    tick,
    snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    isRunning: () => state === "running"
  };
})();
