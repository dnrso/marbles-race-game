(function () {
  "use strict";

  const { Query } = Matter;
  const canvas = GameRenderer.canvas;
  const marbleCount = document.getElementById("marbleCount");
  const finishLimit = document.getElementById("finishLimit");
  const speedControl = document.getElementById("speedControl");
  const speedValue = document.getElementById("speedValue");
  const gravityControl = document.getElementById("gravityControl");
  const gravityValue = document.getElementById("gravityValue");
  const startButton = document.getElementById("startButton");
  const stopButton = document.getElementById("stopButton");
  const resetButton = document.getElementById("resetButton");
  const obstacleSize = document.getElementById("obstacleSize");
  const obstacleSizeValue = document.getElementById("obstacleSizeValue");
  const mirrorButton = document.getElementById("mirrorButton");
  const deleteButton = document.getElementById("deleteButton");
  const clearButton = document.getElementById("clearButton");
  const defaultTrackButton = document.getElementById("defaultTrackButton");
  const mapSelect = document.getElementById("mapSelect");
  const loadMapButton = document.getElementById("loadMapButton");
  const mapFileName = document.getElementById("mapFileName");
  const exportMapButton = document.getElementById("exportMapButton");
  const importMapButton = document.getElementById("importMapButton");
  const importMapFile = document.getElementById("importMapFile");
  const mapStatus = document.getElementById("mapStatus");
  const trackPosition = document.getElementById("trackPosition");
  const trackPositionValue = document.getElementById("trackPositionValue");
  const resultList = document.getElementById("resultList");
  const finishCount = document.getElementById("finishCount");
  const copyResultsButton = document.getElementById("copyResultsButton");
  const status = document.getElementById("status");
  const statusText = document.getElementById("statusText");
  const obstacleTools = [...document.querySelectorAll(".obstacle-tool")];

  let editMode = null;
  let dragOffset = { x: 0, y: 0 };
  let draggedToolType = null;
  let raceInputTimer = 0;

  function countValue() {
    return Math.max(10, Math.min(1000, Math.round(Number(marbleCount.value) || 100)));
  }

  function finishLimitValue() {
    return Math.max(1, Math.min(countValue(), Math.round(Number(finishLimit.value) || 1)));
  }

  function normalizeRaceInputs() {
    marbleCount.value = String(countValue());
    finishLimit.max = String(countValue());
    finishLimit.value = String(finishLimitValue());
  }

  function speedValueNumber() {
    return Number(speedControl.value);
  }

  function gravityValueNumber() {
    return Number(gravityControl.value);
  }

  function setStatus(text, stateName = "") {
    statusText.textContent = text;
    status.className = `status ${stateName}`.trim();
  }

  function setEditorEnabled(enabled) {
    const hasSelection = Boolean(GameRenderer.selectedObstacle());
    obstacleTools.forEach((button) => {
      button.disabled = !enabled;
      button.draggable = enabled;
    });
    clearButton.disabled = !enabled;
    defaultTrackButton.disabled = !enabled;
    mapSelect.disabled = !enabled || mapSelect.options.length <= 1;
    loadMapButton.disabled = !enabled || !mapSelect.value;
    mapFileName.disabled = !enabled;
    exportMapButton.disabled = !enabled;
    importMapButton.disabled = !enabled;
    trackPosition.disabled = !enabled;
    obstacleSize.disabled = !enabled || !hasSelection;
    mirrorButton.disabled = !enabled || !hasSelection;
    deleteButton.disabled = !enabled || !hasSelection;
  }

  function selectObstacle(obstacle) {
    GameRenderer.selectObstacle(obstacle);
    const enabled = !RaceController.isRunning() && Boolean(obstacle);
    obstacleSize.disabled = !enabled;
    mirrorButton.disabled = !enabled;
    deleteButton.disabled = !enabled;
    obstacleSize.value = obstacle ? String(Math.round(obstacle.scale * 100)) : "100";
    obstacleSizeValue.textContent = `${obstacleSize.value}%`;
  }

  function clearResults() {
    resultList.innerHTML = '<li class="empty-results">레이스를 시작하면<br>결승선 통과 순서가 기록됩니다.</li>';
    copyResultsButton.disabled = true;
    copyResultsButton.textContent = "완주 번호 복사";
  }

  function setMapStatus(message, isError = false) {
    mapStatus.textContent = message;
    mapStatus.style.color = isError ? "var(--danger)" : "var(--muted)";
  }

  function safeFileName(value) {
    const cleaned = String(value || "")
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
      .replace(/[. ]+$/g, "")
      .slice(0, 80);
    return cleaned || "my-track";
  }

  function applyTrack(data, sourceLabel) {
    const track = PinballPhysics.loadTrack(data);
    mapFileName.value = safeFileName(track.name);
    prepareRace();
    setStatus(`트랙을 불러왔습니다: ${track.name}`);
    setMapStatus(`${sourceLabel} · 장애물 ${track.obstacles.length}개`);
  }

  async function loadTrackUrl(url, sourceLabel) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`파일을 읽을 수 없습니다. (${response.status})`);
    applyTrack(await response.json(), sourceLabel);
  }

  async function loadDefaultTrack() {
    setMapStatus("maps/default.json을 불러오는 중...");
    await loadTrackUrl("maps/default.json", "default.json");
  }

  async function loadMapManifest() {
    try {
      const response = await fetch("maps/index.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`목록 응답 오류 (${response.status})`);
      const manifest = await response.json();
      if (!Array.isArray(manifest.maps)) throw new Error("maps 배열이 없습니다.");

      const entries = manifest.maps.filter((entry) =>
        entry &&
        typeof entry.name === "string" &&
        typeof entry.file === "string" &&
        /^[^/\\]+\.json$/i.test(entry.file)
      );
      mapSelect.innerHTML = '<option value="">맵을 선택하세요</option>';
      for (const entry of entries) {
        const option = document.createElement("option");
        option.value = entry.file;
        option.textContent = entry.name;
        mapSelect.appendChild(option);
      }
      mapSelect.disabled = RaceController.isRunning() || entries.length === 0;
      loadMapButton.disabled = true;
      setMapStatus(`맵 ${entries.length}개를 찾았습니다.`);
    } catch (error) {
      mapSelect.innerHTML = '<option value="">맵 목록을 불러올 수 없음</option>';
      mapSelect.disabled = true;
      setMapStatus("맵 목록은 로컬 HTTP 서버 실행 시 사용할 수 있습니다. 직접 가져오기는 계속 사용할 수 있습니다.", true);
    }
  }

  function updateSummary() {
    const snapshot = RaceController.snapshot();
    finishCount.textContent = `${snapshot.finishedCount} / ${snapshot.finishLimit}`;
  }

  function appendResult(result) {
    const empty = resultList.querySelector(".empty-results");
    if (empty) empty.remove();

    const item = document.createElement("li");
    item.className = "result-item";
    item.innerHTML = [
      `<span class="rank">${result.rank}위</span>`,
      `<span class="color-chip" style="background:${result.color}"></span>`,
      `<span class="marble-number">구슬 ${result.number}</span>`,
      `<span class="finish-time">${(result.timeMs / 1000).toFixed(2)}s</span>`
    ].join("");
    resultList.appendChild(item);
    if (result.rank <= 20) resultList.scrollTop = resultList.scrollHeight;
  }

  function prepareRace() {
    normalizeRaceInputs();
    RaceController.prepare(countValue(), finishLimitValue());
    GameRenderer.setCameraY(0);
    selectObstacle(null);
    clearResults();
    updateSummary();
    startButton.disabled = false;
    stopButton.disabled = true;
    marbleCount.disabled = false;
    finishLimit.disabled = false;
    setEditorEnabled(true);
    setStatus("트랙을 편집하고 시작하세요");
    syncTrackSlider();
  }

  function startRace() {
    clearTimeout(raceInputTimer);
    normalizeRaceInputs();
    const snapshot = RaceController.snapshot();
    if (
      snapshot.totalCount !== countValue() ||
      snapshot.finishLimit !== finishLimitValue()
    ) {
      prepareRace();
    }
    selectObstacle(null);
    RaceController.start();
    startButton.disabled = true;
    stopButton.disabled = false;
    marbleCount.disabled = true;
    finishLimit.disabled = true;
    setEditorEnabled(false);
    setStatus(`${countValue()}개 구슬이 경주 중입니다`, "running");
  }

  function stopRace() {
    RaceController.stop();
    stopButton.disabled = true;
    startButton.disabled = true;
    setStatus("레이스가 중단되었습니다. 리셋하여 다시 시작하세요");
  }

  function syncTrackSlider() {
    const maxCamera = PinballPhysics.WORLD_HEIGHT - GameRenderer.getViewportHeight();
    const percent = maxCamera > 0 ? Math.round(GameRenderer.getCameraY() / maxCamera * 100) : 0;
    trackPosition.value = String(percent);
    trackPositionValue.textContent = `${percent}%`;
  }

  function addObstacleAt(type, point) {
    if (RaceController.isRunning()) return;
    const obstacle = PinballPhysics.addObstacle(type, point.x, point.y);
    selectObstacle(obstacle);
  }

  function findObstacle(point) {
    const bodies = PinballPhysics.obstacles().map((obstacle) => obstacle.body);
    const hit = Query.point(bodies, point)[0];
    if (!hit) return null;
    return PinballPhysics.obstacles().find((obstacle) => obstacle.body === hit) || null;
  }

  function isOnRotateHandle(obstacle, point) {
    if (!obstacle || obstacle.type === "circle") return false;
    const handle = GameRenderer.handlePosition(obstacle);
    return Math.hypot(point.x - handle.x, point.y - handle.y) <= 18;
  }

  function pointerDown(event) {
    if (RaceController.isRunning()) return;
    const point = GameRenderer.worldPoint(event.clientX, event.clientY);
    const selected = GameRenderer.selectedObstacle();

    if (isOnRotateHandle(selected, point)) {
      editMode = "rotate";
      canvas.setPointerCapture(event.pointerId);
      return;
    }

    const obstacle = findObstacle(point);
    selectObstacle(obstacle);
    if (!obstacle) return;

    editMode = "move";
    dragOffset = {
      x: point.x - obstacle.body.position.x,
      y: point.y - obstacle.body.position.y
    };
    canvas.setPointerCapture(event.pointerId);
  }

  function pointerMove(event) {
    if (!editMode || RaceController.isRunning()) return;
    const selected = GameRenderer.selectedObstacle();
    if (!selected) return;
    const point = GameRenderer.worldPoint(event.clientX, event.clientY);

    if (editMode === "move") {
      PinballPhysics.moveObstacle(selected, point.x - dragOffset.x, point.y - dragOffset.y);
    } else if (editMode === "rotate") {
      const angle = Math.atan2(
        point.y - selected.body.position.y,
        point.x - selected.body.position.x
      ) + Math.PI / 2;
      PinballPhysics.rotateObstacle(selected, angle);
    }
  }

  function pointerUp(event) {
    editMode = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  }

  function deleteSelected() {
    if (RaceController.isRunning()) return;
    const obstacle = GameRenderer.selectedObstacle();
    if (!obstacle) return;
    PinballPhysics.removeObstacle(obstacle);
    selectObstacle(null);
  }

  function applyRaceInputs() {
    clearTimeout(raceInputTimer);
    normalizeRaceInputs();
    prepareRace();
  }

  function scheduleRaceInputs() {
    clearTimeout(raceInputTimer);
    raceInputTimer = setTimeout(applyRaceInputs, 250);
  }

  marbleCount.addEventListener("input", scheduleRaceInputs);
  finishLimit.addEventListener("input", scheduleRaceInputs);
  marbleCount.addEventListener("change", applyRaceInputs);
  finishLimit.addEventListener("change", applyRaceInputs);

  [marbleCount, finishLimit].forEach((input) => {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") applyRaceInputs();
    });
  });

  speedControl.addEventListener("input", () => {
    speedValue.textContent = `${speedValueNumber().toFixed(2)}×`;
  });

  gravityControl.addEventListener("input", () => {
    gravityValue.textContent = `${gravityValueNumber().toFixed(1)}×`;
    PinballPhysics.setGravity(gravityValueNumber());
  });

  startButton.addEventListener("click", startRace);
  stopButton.addEventListener("click", stopRace);
  resetButton.addEventListener("click", prepareRace);
  deleteButton.addEventListener("click", deleteSelected);

  copyResultsButton.addEventListener("click", async () => {
    const numbers = RaceController.snapshot().results.map((result) => result.number).join(", ");
    if (!numbers) return;
    try {
      await navigator.clipboard.writeText(numbers);
    } catch (error) {
      const textarea = document.createElement("textarea");
      textarea.value = numbers;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
    copyResultsButton.textContent = "복사 완료";
    setTimeout(() => {
      copyResultsButton.textContent = "완주 번호 복사";
    }, 1200);
  });

  obstacleSize.addEventListener("input", () => {
    const obstacle = GameRenderer.selectedObstacle();
    obstacleSizeValue.textContent = `${obstacleSize.value}%`;
    if (obstacle) PinballPhysics.setObstacleScale(obstacle, Number(obstacleSize.value) / 100);
  });

  mirrorButton.addEventListener("click", () => {
    const obstacle = GameRenderer.selectedObstacle();
    if (!obstacle || RaceController.isRunning()) return;
    selectObstacle(PinballPhysics.mirrorObstacle(obstacle));
  });

  clearButton.addEventListener("click", () => {
    PinballPhysics.clearObstacles();
    selectObstacle(null);
  });

  defaultTrackButton.addEventListener("click", async () => {
    if (RaceController.isRunning()) return;
    defaultTrackButton.disabled = true;
    try {
      await loadDefaultTrack();
    } catch (error) {
      setMapStatus(`기본 트랙 불러오기 실패: ${error.message}`, true);
    } finally {
      defaultTrackButton.disabled = RaceController.isRunning();
    }
  });

  mapSelect.addEventListener("change", () => {
    loadMapButton.disabled = RaceController.isRunning() || !mapSelect.value;
  });

  loadMapButton.addEventListener("click", async () => {
    if (!mapSelect.value || RaceController.isRunning()) return;
    loadMapButton.disabled = true;
    setMapStatus("선택한 맵을 불러오는 중...");
    try {
      await loadTrackUrl(`maps/${encodeURIComponent(mapSelect.value)}`, mapSelect.options[mapSelect.selectedIndex].text);
    } catch (error) {
      setMapStatus(`맵 불러오기 실패: ${error.message}`, true);
    } finally {
      loadMapButton.disabled = RaceController.isRunning() || !mapSelect.value;
    }
  });

  exportMapButton.addEventListener("click", () => {
    if (RaceController.isRunning()) return;
    const fileName = safeFileName(mapFileName.value);
    mapFileName.value = fileName;
    const track = PinballPhysics.serializeTrack(fileName);
    const blob = new Blob([`${JSON.stringify(track, null, 2)}\n`], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileName}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMapStatus(`${fileName}.json 다운로드를 시작했습니다.`);
  });

  importMapButton.addEventListener("click", () => {
    if (!RaceController.isRunning()) importMapFile.click();
  });

  importMapFile.addEventListener("change", async () => {
    const file = importMapFile.files && importMapFile.files[0];
    if (!file) return;
    try {
      applyTrack(JSON.parse(await file.text()), file.name);
    } catch (error) {
      setMapStatus(`JSON 가져오기 실패: ${error.message}`, true);
    } finally {
      importMapFile.value = "";
    }
  });

  obstacleTools.forEach((button) => {
    button.addEventListener("click", () => {
      addObstacleAt(button.dataset.obstacle, {
        x: PinballPhysics.WORLD_WIDTH / 2,
        y: GameRenderer.getCameraY() + GameRenderer.getViewportHeight() / 2
      });
    });
    button.addEventListener("dragstart", (event) => {
      draggedToolType = button.dataset.obstacle;
      event.dataTransfer.setData("text/plain", draggedToolType);
      event.dataTransfer.effectAllowed = "copy";
    });
    button.addEventListener("dragend", () => {
      draggedToolType = null;
    });
  });

  canvas.addEventListener("dragover", (event) => {
    if (!RaceController.isRunning()) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  });

  canvas.addEventListener("drop", (event) => {
    event.preventDefault();
    const type = event.dataTransfer.getData("text/plain") || draggedToolType;
    if (type) addObstacleAt(type, GameRenderer.worldPoint(event.clientX, event.clientY));
  });

  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("pointermove", pointerMove);
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("pointercancel", pointerUp);

  canvas.addEventListener("wheel", (event) => {
    if (RaceController.isRunning()) return;
    event.preventDefault();
    GameRenderer.setCameraY(GameRenderer.getCameraY() + event.deltaY * 0.8);
    syncTrackSlider();
  }, { passive: false });

  trackPosition.addEventListener("input", () => {
    const maxCamera = PinballPhysics.WORLD_HEIGHT - GameRenderer.getViewportHeight();
    GameRenderer.setCameraY(maxCamera * Number(trackPosition.value) / 100);
    trackPositionValue.textContent = `${trackPosition.value}%`;
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Delete" || event.key === "Backspace") deleteSelected();
  });

  RaceController.subscribe((event, payload) => {
    if (event === "finish") {
      appendResult(payload);
      updateSummary();
      copyResultsButton.disabled = false;
    } else if (event === "completed") {
      stopButton.disabled = true;
      setStatus(
        `${payload.finishLimit}개 완주 · 1위 구슬 ${payload.results[0].number}`,
        "finished"
      );
    }
  });

  GameRenderer.start((timestamp) => {
    RaceController.tick(timestamp, speedValueNumber());
    if (RaceController.isRunning()) syncTrackSlider();
  });

  async function initialize() {
    PinballPhysics.setGravity(gravityValueNumber());
    startButton.disabled = true;
    stopButton.disabled = true;
    marbleCount.disabled = true;
    finishLimit.disabled = true;
    setEditorEnabled(false);
    setStatus("기본 트랙을 불러오는 중...");
    try {
      await loadDefaultTrack();
    } catch (error) {
      setStatus("기본 트랙을 불러오지 못했습니다");
      setMapStatus(`기본 트랙 불러오기 실패: ${error.message}`, true);
      startButton.disabled = true;
      marbleCount.disabled = false;
      finishLimit.disabled = false;
      setEditorEnabled(true);
    }
    await loadMapManifest();
  }

  initialize();
})();
