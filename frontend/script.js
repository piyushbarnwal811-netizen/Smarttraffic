let currentTime = 0;
let totalTime = 0;
let currentLane = "";
let timerInterval = null;
let currentStream = null;
let currentDeviceId = null;
let fpsTimer = null;
let lastFrameTime = null;
let frameCount = 0;
const cameraVideoIds = ["cameraVideo", "cameraVideo2", "cameraVideo3", "cameraVideo4"];
const cameraOverlayIds = ["cameraOverlay", "cameraOverlay2", "cameraOverlay3", "cameraOverlay4"];
const cameraStatusLaneIds = [
  "cameraStatusLane1",
  "cameraStatusLane2",
  "cameraStatusLane3",
  "cameraStatusLane4"
];
const cameraResolutionLaneIds = [
  "cameraResolutionLane1",
  "cameraResolutionLane2",
  "cameraResolutionLane3",
  "cameraResolutionLane4"
];

let mode = "auto";
let emergencyLane = null;
const API_BASE = "http://127.0.0.1:5000";
let voiceEnabled = false;
let lastAnnouncedLane = null;
let speedMultiplier = 1;
let visionMode = false;
let visionInterval = null;
let roiEditing = false;
let roiVisible = true;
let mediaRecorder = null;
let recordedChunks = [];
let recordingStartTime = null;
let recordingTimer = null;
let recorderStartedVision = false;
let roiMap = {
  lane1: [0.0, 0.35, 0.35, 0.65],
  lane2: [0.65, 0.35, 1.0, 0.65],
  lane3: [0.35, 0.0, 0.65, 0.35],
  lane4: [0.35, 0.65, 0.65, 1.0]
};
let roiDragStart = null;

const history = [];
const HISTORY_LIMIT = 60;

let latestData = {
  vehicles: {
    lane1: 0,
    lane2: 0,
    lane3: 0,
    lane4: 0
  },
  signal_time: {
    lane1: 10,
    lane2: 10,
    lane3: 10,
    lane4: 10
  },
  green_signal: "lane1",
  meta: {
    arrivals: {
      lane1: 0,
      lane2: 0,
      lane3: 0,
      lane4: 0
    },
    priority: {
      lane1: 0,
      lane2: 0,
      lane3: 0,
      lane4: 0
    },
    departed: 0,
    total_vehicles: 0,
    cycle_time: 0,
    throughput: 0,
    congestion: 35,
    priority_weight: 4
  }
};

let simTick = 0;
const laneOrder = ["lane1", "lane2", "lane3", "lane4"];

function getVehiclesForLane(laneId) {
  if (laneId === "lane3") return ["\u{1F697}\u2193", "\u{1F3CD}\uFE0F\u2193", "\u{1F69A}\u2193"];
  if (laneId === "lane4") return ["\u{1F697}\u2191", "\u{1F3CD}\uFE0F\u2191", "\u{1F69A}\u2191"];
  if (laneId === "lane1") return ["\u{1F697}\u2192", "\u{1F3CD}\uFE0F\u2192", "\u{1F69A}\u2192"];
  if (laneId === "lane2") return ["\u2190\u{1F697}", "\u2190\u{1F3CD}\uFE0F", "\u2190\u{1F69A}"];
  return ["\u{1F697}"];
}

function getShowCount(count) {
  if (count <= 0) return 0;
  if (count <= 4) return count;
  if (count <= 10) return 4;
  if (count <= 20) return 6;
  if (count <= 40) return 8;
  if (count <= 70) return 10;
  return 12;
}

function getMovingClass(laneId) {
  if (laneId === "lane1") return "move-right";
  if (laneId === "lane2") return "move-left";
  if (laneId === "lane3") return "move-down";
  if (laneId === "lane4") return "move-up";
  return "";
}

function generateVehicleIcons(count, laneId) {
  const container = document.getElementById(`icons-${laneId}`);
  if (!container) return;

  container.innerHTML = "";
  const vehicleTypes = getVehiclesForLane(laneId);
  const showCount = getShowCount(count);
  const movingClass = currentLane === laneId && currentTime > 3 ? getMovingClass(laneId) : "";

  for (let i = 0; i < showCount; i++) {
    const item = document.createElement("div");
    item.className = "vehicle-item";
    if (movingClass) item.classList.add(movingClass);

    item.textContent = vehicleTypes[Math.floor(Math.random() * vehicleTypes.length)];
    item.style.animationDelay = `${i * 0.15}s`;
    container.appendChild(item);
  }
}

const laneDirections = {
  lane1: { in: "right", out: "left" },
  lane2: { in: "left", out: "right" },
  lane3: { in: "down", out: "up" },
  lane4: { in: "up", out: "down" }
};

function getAnimForDirection(direction) {
  if (direction === "right") return "driveRight";
  if (direction === "left") return "driveLeft";
  if (direction === "down") return "driveDown";
  if (direction === "up") return "driveUp";
  return "driveRight";
}

function renderLaneTraffic(containerId, direction, count, isVertical) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = "";
  const colors = ["#0ea5e9", "#22c55e", "#f97316", "#f43f5e", "#a855f7", "#facc15"];
  const types = ["car", "bike", "truck", "bus", "ambulance"];
  const weights = [5, 4, 2, 2, 1];
  const pickType = () => {
    const total = weights.reduce((sum, w) => sum + w, 0);
    let roll = Math.random() * total;
    for (let i = 0; i < types.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return types[i];
    }
    return "car";
  };

  for (let i = 0; i < count; i++) {
    const vehicle = document.createElement("div");
    const type = pickType();
    const color = colors[Math.floor(Math.random() * colors.length)];
    vehicle.className = `vehicle vehicle-${type} ${isVertical ? "vehicle-vertical" : "vehicle-horizontal"}`;
    vehicle.style.setProperty("--vehicle-color", color);
    vehicle.style.setProperty("--car-speed", `${Math.max(3.2, 7.2 - speedMultiplier)}s`);
    vehicle.style.setProperty("--car-anim", getAnimForDirection(direction));
    vehicle.style.animationDelay = `${i * 0.55}s`;

    if (direction === "right") {
      vehicle.style.top = `${8 + (i % 2) * 44}%`;
      vehicle.style.left = "-60px";
    } else if (direction === "left") {
      vehicle.style.top = `${10 + (i % 2) * 44}%`;
      vehicle.style.left = "100%";
    } else if (direction === "down") {
      vehicle.style.left = `${8 + (i % 2) * 44}%`;
      vehicle.style.top = "-70px";
    } else if (direction === "up") {
      vehicle.style.left = `${10 + (i % 2) * 44}%`;
      vehicle.style.top = "100%";
    }

    container.appendChild(vehicle);
  }
}

function renderCarsOnRoad(count, laneId) {
  const isVertical = laneId === "lane3" || laneId === "lane4";
  const totalCount = Math.min(10, Math.max(3, getShowCount(count)));
  const inboundCount = Math.max(1, Math.round(totalCount * 0.55));
  const outboundCount = Math.max(1, totalCount - inboundCount);
  const directions = laneDirections[laneId] || { in: "right", out: "left" };

  renderLaneTraffic(`cars-${laneId}-in`, directions.in, inboundCount, isVertical);
  renderLaneTraffic(`cars-${laneId}-out`, directions.out, outboundCount, isVertical);
}

function updateInfoPanels() {
  document.getElementById("info-lane1").innerHTML =
    `Vehicles: ${latestData.vehicles.lane1}<br>Time: ${latestData.signal_time.lane1} sec`;
  document.getElementById("info-lane2").innerHTML =
    `Vehicles: ${latestData.vehicles.lane2}<br>Time: ${latestData.signal_time.lane2} sec`;
  document.getElementById("info-lane3").innerHTML =
    `Vehicles: ${latestData.vehicles.lane3}<br>Time: ${latestData.signal_time.lane3} sec`;
  document.getElementById("info-lane4").innerHTML =
    `Vehicles: ${latestData.vehicles.lane4}<br>Time: ${latestData.signal_time.lane4} sec`;

  generateVehicleIcons(latestData.vehicles.lane1, "lane1");
  generateVehicleIcons(latestData.vehicles.lane2, "lane2");
  generateVehicleIcons(latestData.vehicles.lane3, "lane3");
  generateVehicleIcons(latestData.vehicles.lane4, "lane4");
  renderCarsOnRoad(latestData.vehicles.lane1, "lane1");
  renderCarsOnRoad(latestData.vehicles.lane2, "lane2");
  renderCarsOnRoad(latestData.vehicles.lane3, "lane3");
  renderCarsOnRoad(latestData.vehicles.lane4, "lane4");

  updateMetrics();
}

function updateMetrics() {
  const counts = latestData.vehicles;
  const lanes = Object.keys(counts);
  const total = lanes.reduce((sum, lane) => sum + counts[lane], 0);
  const busiest = lanes.reduce((a, b) => (counts[a] >= counts[b] ? a : b), lanes[0]);
  const avgSignal = Math.round(
    lanes.reduce((sum, lane) => sum + latestData.signal_time[lane], 0) / lanes.length
  );

  const meta = latestData.meta || {};

  const totalEl = document.getElementById("totalVehicles");
  const busiestEl = document.getElementById("busiestLane");
  const avgEl = document.getElementById("avgSignal");
  const throughputEl = document.getElementById("throughput");

  if (totalEl) totalEl.innerText = total.toString();
  if (busiestEl) busiestEl.innerText = busiest ? busiest.toUpperCase() : "-";
  if (avgEl) avgEl.innerText = `${avgSignal}s`;
  if (throughputEl) throughputEl.innerText = (meta.throughput ?? 0).toString();

  const maxCount = Math.max(1, ...lanes.map(lane => counts[lane]));
  lanes.forEach((lane) => {
    const bar = document.getElementById(`bar-${lane}`);
    const countEl = document.getElementById(`count-${lane}`);
    if (bar) bar.style.width = `${Math.round((counts[lane] / maxCount) * 100)}%`;
    if (countEl) countEl.innerText = counts[lane].toString();
  });

  updateHeatmap(counts, maxCount);
  applyLaneRanks();

  history.push(total);
  if (history.length > HISTORY_LIMIT) history.shift();
  drawTrafficChart();
}

function updateHeatmap(counts, maxCount) {
  const lanes = ["lane1", "lane2", "lane3", "lane4"];
  lanes.forEach((lane) => {
    const el = document.getElementById(lane);
    if (!el) return;
    const ratio = counts[lane] / Math.max(1, maxCount);
    if (ratio < 0.35) {
      el.style.setProperty("--heat-color", "rgba(34,197,94,0.45)");
      el.style.setProperty("--heat-opacity", "0.45");
    } else if (ratio < 0.7) {
      el.style.setProperty("--heat-color", "rgba(250,204,21,0.5)");
      el.style.setProperty("--heat-opacity", "0.5");
    } else {
      el.style.setProperty("--heat-color", "rgba(239,68,68,0.55)");
      el.style.setProperty("--heat-opacity", "0.55");
    }
  });
}

function drawTrafficChart() {
  const canvas = document.getElementById("trafficChart");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = "rgba(14, 165, 233, 0.08)";
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(15, 23, 42, 0.2)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h - 20);
  ctx.lineTo(w, h - 20);
  ctx.stroke();

  const maxValue = Math.max(10, ...history);
  const stepX = w / Math.max(1, HISTORY_LIMIT - 1);

  ctx.beginPath();
  history.forEach((value, index) => {
    const x = index * stepX;
    const y = h - 20 - (value / maxValue) * (h - 40);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#0ea5e9";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.fillStyle = "rgba(14, 165, 233, 0.25)";
  ctx.lineTo(w, h - 20);
  ctx.lineTo(0, h - 20);
  ctx.closePath();
  ctx.fill();
}

function updateWaitingTimes() {
  const lanes = ["lane1", "lane2", "lane3", "lane4"];
  lanes.forEach((lane) => {
    let wait = lane === currentLane ? 0 : currentTime;
    const el = document.getElementById(`wait-${lane}`);
    if (el) el.innerText = `Wait: ${wait}s`;
  });
}

function updateStatusText() {
  document.getElementById("modeStatus").innerText = mode.toUpperCase();
  document.getElementById("emergencyStatus").innerText =
    emergencyLane ? `ON (${emergencyLane.toUpperCase()})` : "OFF";
  document.getElementById("activeLaneText").innerText =
    currentLane ? currentLane.toUpperCase() : "-";
}

function updateProgressBar() {
  const bar = document.getElementById("progressBar");
  if (!bar || totalTime <= 0) return;
  const percent = Math.max(0, (currentTime / totalTime) * 100);
  bar.style.width = `${percent}%`;
}

function reduceVehiclesOnGreenLane() {
  if (!currentLane) return;
  if (currentTime <= 3) return;

  if (latestData.vehicles[currentLane] > 0) {
    latestData.vehicles[currentLane] -= 1;
    if (latestData.vehicles[currentLane] < 0) {
      latestData.vehicles[currentLane] = 0;
    }
  }

  if (latestData.vehicles[currentLane] <= 0 && currentTime > 5) {
    currentTime = 5;
  }

  updateInfoPanels();
}

function getSimulationParams() {
  const congestion = document.getElementById("congestionRange");
  const priority = document.getElementById("priorityToggle");
  const weight = document.getElementById("priorityWeight");

  return {
    congestion: congestion ? congestion.value : 35,
    priority: priority && priority.checked ? 1 : 0,
    priority_weight: weight ? weight.value : 4
  };
}

async function loadTrafficData() {
  if (visionMode) return;
  if (mode !== "auto" && !emergencyLane) return;

  try {
    const params = getSimulationParams();
    const url = new URL(`${API_BASE}/traffic-data`);
    url.searchParams.set("congestion", params.congestion);
    url.searchParams.set("priority", params.priority);
    url.searchParams.set("priority_weight", params.priority_weight);

    const response = await fetch(url.toString());
    if (!response.ok) {
      throw new Error("HTTP error: " + response.status);
    }

    latestData = await response.json();

    if (emergencyLane) {
      currentLane = emergencyLane;
      totalTime = 15;
      currentTime = 15;
    } else {
      currentLane = latestData.green_signal;
      totalTime = latestData.signal_time[currentLane];
      currentTime = totalTime;
    }

    updateInfoPanels();
    updateTrafficLights();
    updateWaitingTimes();
    updateStatusText();
    updateProgressBar();

    if (timerInterval) clearInterval(timerInterval);
    startTimer();
  } catch (error) {
    console.log("Frontend error:", error);
    latestData = simulateTrafficData();
    currentLane = latestData.green_signal;
    totalTime = latestData.signal_time[currentLane];
    currentTime = totalTime;
    updateInfoPanels();
    updateTrafficLights();
    updateWaitingTimes();
    updateStatusText();
    updateProgressBar();
    const signal = document.getElementById("currentSignal");
    if (signal) {
      signal.innerText = "Current Signal: Simulated mode (backend offline)";
    }
    if (timerInterval) clearInterval(timerInterval);
    startTimer();
  }
}

async function requestVisionOnce(resetTimer) {
  const video = document.getElementById("cameraVideo");
  const canvas = document.getElementById("canvas");
  if (!video || !canvas) return;
  if (!video.srcObject) return;

  canvas.width = video.videoWidth || 640;
  canvas.height = video.videoHeight || 360;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL("image/jpeg", 0.6);
  const response = await fetch(`${API_BASE}/vision-data`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: dataUrl })
  });

  if (!response.ok) return;
  const data = await response.json();
  updateFromVision(data, resetTimer);
}

function updateFromVision(data, resetTimer) {
  latestData = data;
  if (data.meta && data.meta.roi) {
    roiMap = data.meta.roi;
    drawRois();
  }

  if (resetTimer) {
    currentLane = latestData.green_signal;
    totalTime = latestData.signal_time[currentLane];
    currentTime = totalTime;
  }

  updateInfoPanels();
  updateTrafficLights();
  updateWaitingTimes();
  updateStatusText();
  updateProgressBar();

  if (resetTimer) {
    if (timerInterval) clearInterval(timerInterval);
    startTimer();
  }
}

function getCanvasSize() {
  const video = document.getElementById("cameraVideo");
  const roiCanvas = document.getElementById("roiCanvas");
  if (!video || !roiCanvas) return null;
  const rect = video.getBoundingClientRect();
  roiCanvas.width = rect.width;
  roiCanvas.height = rect.height;
  return { width: rect.width, height: rect.height };
}

function drawRois(tempRect) {
  const roiCanvas = document.getElementById("roiCanvas");
  if (!roiCanvas || !roiVisible) return;
  const size = getCanvasSize();
  if (!size) return;
  const ctx = roiCanvas.getContext("2d");
  ctx.clearRect(0, 0, roiCanvas.width, roiCanvas.height);

  const laneColors = {
    lane1: "rgba(14,165,233,0.8)",
    lane2: "rgba(34,197,94,0.8)",
    lane3: "rgba(250,204,21,0.9)",
    lane4: "rgba(239,68,68,0.8)"
  };

  Object.entries(roiMap).forEach(([lane, box]) => {
    const [x1, y1, x2, y2] = box;
    const x = x1 * roiCanvas.width;
    const y = y1 * roiCanvas.height;
    const w = (x2 - x1) * roiCanvas.width;
    const h = (y2 - y1) * roiCanvas.height;
    ctx.strokeStyle = laneColors[lane] || "rgba(255,255,255,0.8)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = "12px sans-serif";
    ctx.fillText(lane.toUpperCase(), x + 6, y + 16);
  });

  if (tempRect) {
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(tempRect.x, tempRect.y, tempRect.w, tempRect.h);
    ctx.setLineDash([]);
  }
}

function normalizeRect(rect, size) {
  const x1 = Math.min(rect.x, rect.x + rect.w) / size.width;
  const y1 = Math.min(rect.y, rect.y + rect.h) / size.height;
  const x2 = Math.max(rect.x, rect.x + rect.w) / size.width;
  const y2 = Math.max(rect.y, rect.y + rect.h) / size.height;
  return [x1, y1, x2, y2];
}

function initRoiControls() {
  const roiCanvas = document.getElementById("roiCanvas");
  const editBtn = document.getElementById("roiEdit");
  const saveBtn = document.getElementById("roiSave");
  const resetBtn = document.getElementById("roiReset");
  const toggleBtn = document.getElementById("roiToggle");
  const laneSelect = document.getElementById("roiLane");
  const activeLane = document.getElementById("roiActiveLane");

  if (!roiCanvas) return;
  roiCanvas.style.pointerEvents = "none";

  const refreshCanvas = () => {
    drawRois();
  };

  window.addEventListener("resize", refreshCanvas);

  editBtn?.addEventListener("click", () => {
    roiEditing = !roiEditing;
    roiCanvas.style.pointerEvents = roiEditing ? "auto" : "none";
    editBtn.innerText = roiEditing ? "Stop Edit" : "Edit ROI";
    drawRois();
  });

  toggleBtn?.addEventListener("click", () => {
    roiVisible = !roiVisible;
    drawRois();
  });

  resetBtn?.addEventListener("click", async () => {
    await fetch(`${API_BASE}/roi/reset`, { method: "POST" });
    const response = await fetch(`${API_BASE}/roi`);
    if (response.ok) {
      const data = await response.json();
      roiMap = data.roi;
      drawRois();
    }
  });

  saveBtn?.addEventListener("click", async () => {
    await fetch(`${API_BASE}/roi`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roi: roiMap })
    });
  });

  laneSelect?.addEventListener("change", () => {
    if (activeLane) {
      activeLane.innerText = laneSelect.value.replace("lane", "Lane ");
    }
  });
  if (activeLane && laneSelect) {
    activeLane.innerText = laneSelect.value.replace("lane", "Lane ");
  }

  let tempRect = null;

  roiCanvas.addEventListener("mousedown", (event) => {
    if (!roiEditing) return;
    const rect = roiCanvas.getBoundingClientRect();
    roiDragStart = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  });

  roiCanvas.addEventListener("mousemove", (event) => {
    if (!roiEditing || !roiDragStart) return;
    const rect = roiCanvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    tempRect = { x: roiDragStart.x, y: roiDragStart.y, w: x - roiDragStart.x, h: y - roiDragStart.y };
    drawRois(tempRect);
  });

  roiCanvas.addEventListener("mouseup", () => {
    if (!roiEditing || !roiDragStart || !tempRect) return;
    const size = getCanvasSize();
    if (!size) return;
    const lane = laneSelect?.value || "lane1";
    roiMap[lane] = normalizeRect(tempRect, size);
    roiDragStart = null;
    tempRect = null;
    drawRois();
  });

  const video = document.getElementById("cameraVideo");
  video?.addEventListener("loadedmetadata", () => {
    drawRois();
    updateCameraMetaAll();
  });
}
function resetAllLights() {
  document.querySelectorAll(".red-light").forEach(light => {
    light.classList.remove("red-on");
  });
  document.querySelectorAll(".yellow-light").forEach(light => {
    light.classList.remove("yellow-on");
  });
  document.querySelectorAll(".green-light").forEach(light => {
    light.classList.remove("green-on");
  });
}

function updateTrafficLights() {
  resetAllLights();

  const lanes = ["lane1", "lane2", "lane3", "lane4"];

  lanes.forEach(lane => {
    const red = document.querySelector(`#${lane} .red-light`);
    if (red) red.classList.add("red-on");
  });

  const activeRed = document.querySelector(`#${currentLane} .red-light`);
  if (activeRed) activeRed.classList.remove("red-on");

  if (currentTime > 3) {
    const activeGreen = document.querySelector(`#${currentLane} .green-light`);
    if (activeGreen) activeGreen.classList.add("green-on");

    document.getElementById("currentSignal").innerText =
      emergencyLane
        ? `🚑 EMERGENCY: ${currentLane.toUpperCase()} GREEN (${currentTime}s)`
        : `Current Signal: ${currentLane.toUpperCase()} GREEN (${currentTime}s)`;

    announceLaneIfNeeded(currentLane);
  } else if (currentTime > 0) {
    const activeYellow = document.querySelector(`#${currentLane} .yellow-light`);
    if (activeYellow) activeYellow.classList.add("yellow-on");

    document.getElementById("currentSignal").innerText =
      emergencyLane
        ? `🚑 EMERGENCY: ${currentLane.toUpperCase()} YELLOW (${currentTime}s)`
        : `Current Signal: ${currentLane.toUpperCase()} YELLOW (${currentTime}s)`;
  } else {
    document.getElementById("currentSignal").innerText =
      "Current Signal: Switching...";
  }
}

function startTimer() {
  timerInterval = setInterval(() => {
    if (currentTime <= 0) {
      clearInterval(timerInterval);

      if (emergencyLane) {
        currentTime = 0;
        updateProgressBar();
        updateWaitingTimes();
        updateStatusText();
        return;
      }

      if (visionMode) {
        requestVisionOnce(true);
      } else if (mode === "auto") {
        loadTrafficData();
      }
      return;
    }

    reduceVehiclesOnGreenLane();
    updateTrafficLights();
    updateWaitingTimes();
    updateStatusText();
    updateProgressBar();
    currentTime--;
  }, Math.max(300, 1000 / Math.max(0.5, speedMultiplier)));
}

function setMode(newMode) {
  mode = newMode;
  emergencyLane = null;

  if (timerInterval) clearInterval(timerInterval);

  if (mode === "auto") {
    loadTrafficData();
  } else {
    updateStatusText();
    document.getElementById("currentSignal").innerText =
      "Manual Mode Active: Select a lane";
  }
}

function manualSelectLane(lane) {
  if (mode !== "manual") return;

  currentLane = lane;
  totalTime = 12;
  currentTime = 12;

  if (timerInterval) clearInterval(timerInterval);

  updateInfoPanels();
  updateTrafficLights();
  updateWaitingTimes();
  updateStatusText();
  updateProgressBar();
  startTimer();
}

function activateEmergency(lane) {
  emergencyLane = lane;
  currentLane = lane;
  totalTime = 15;
  currentTime = 15;

  if (timerInterval) clearInterval(timerInterval);

  updateInfoPanels();
  updateStatusText();
  updateTrafficLights();
  updateWaitingTimes();
  updateProgressBar();
  startTimer();
}

function clearEmergency() {
  emergencyLane = null;
  updateStatusText();

  if (mode === "auto") {
    loadTrafficData();
  } else {
    if (timerInterval) clearInterval(timerInterval);
    document.getElementById("currentSignal").innerText =
      "Emergency cleared. Manual Mode Active.";
  }
}

async function startCamera() {
  try {
    if (currentStream) {
      currentStream.getTracks().forEach(track => track.stop());
    }

    const constraints = currentDeviceId
      ? { video: { deviceId: { exact: currentDeviceId } } }
      : { video: true };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);

    currentStream = stream;
    const videos = getCameraVideos();
    videos.forEach(video => {
      video.srcObject = stream;
    });
    setTimeout(drawRois, 300);
    updateCameraStatus("Live");
    showCameraOverlay(false);
    initFpsMeter();
    updateCameraMetaAll();
    return stream;
  } catch (error) {
    console.log("Camera error:", error);
    updateCameraStatus("Permission Denied");
    showCameraOverlay(true, "Camera Access Needed", "Allow camera permissions and try again");
    return null;
  }
}

function stopCamera() {
  if (currentStream) {
    currentStream.getTracks().forEach(track => track.stop());
  }
  currentStream = null;
  getCameraVideos().forEach(video => {
    video.srcObject = null;
  });
  if (visionMode) stopVision();
  if (mediaRecorder && mediaRecorder.state === "recording") {
    stopRecording();
  }
  updateCameraStatus("Stopped");
  showCameraOverlay(true, "Camera Stopped", "Click Start Camera to begin");
  resetFpsMeter();
  updateCameraMetaAll();
}

async function switchCamera() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter(device => device.kind === "videoinput");
    if (cameras.length <= 1) return;

    const currentIndex = cameras.findIndex(cam => cam.deviceId === currentDeviceId);
    const nextIndex = (currentIndex + 1) % cameras.length;
    currentDeviceId = cameras[nextIndex].deviceId;
    await startCamera();
  } catch (error) {
    console.log("Switch camera error:", error);
  }
}

function showCameraOverlay(show, title, subtitle) {
  cameraOverlayIds.forEach((id) => {
    const overlay = document.getElementById(id);
    if (!overlay) return;
    if (title) overlay.querySelector(".overlay-title").innerText = title;
    if (subtitle) overlay.querySelector(".overlay-sub").innerText = subtitle;
    overlay.classList.toggle("show", show);
  });
}

function updateCameraStatus(text) {
  const status = document.getElementById("cameraStatus");
  if (status) status.innerText = text;
  cameraStatusLaneIds.forEach((id) => {
    const laneStatus = document.getElementById(id);
    if (laneStatus) laneStatus.innerText = text;
  });
}

function updateCameraMetaAll() {
  const videos = getCameraVideos();
  const mainRes = document.getElementById("cameraResolutionMain");
  const primary = document.getElementById("cameraVideo");

  cameraResolutionLaneIds.forEach((id, index) => {
    const res = document.getElementById(id);
    const video = videos[index];
    if (!res) return;
    if (video && video.videoWidth && video.videoHeight) {
      res.innerText = `${video.videoWidth}x${video.videoHeight}`;
    } else {
      res.innerText = "--";
    }
  });

  if (mainRes) {
    if (primary && primary.videoWidth && primary.videoHeight) {
      mainRes.innerText = `${primary.videoWidth}x${primary.videoHeight}`;
    } else {
      mainRes.innerText = "--";
    }
  }
}

function setRecordingStatus(text, live) {
  const status = document.getElementById("recordingStatus");
  if (!status) return;
  status.innerText = text;
  status.classList.toggle("status-live", !!live);
  status.classList.toggle("status-idle", !live);
}

function setRecordingTimeText(text) {
  const timeEl = document.getElementById("recordingTime");
  if (timeEl) timeEl.innerText = text;
}

function formatRecordTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function getBestRecordingMimeType() {
  const types = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ];
  if (!("MediaRecorder" in window)) return "";
  return types.find(type => MediaRecorder.isTypeSupported(type)) || "";
}

function downloadRecording(blob) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  link.href = url;
  link.download = `traffic-recording-${stamp}.webm`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function startRecording() {
  if (!("MediaRecorder" in window)) {
    alert("Recording not supported in this browser.");
    return;
  }

  if (!currentStream) {
    const stream = await startCamera();
    if (!stream) return;
  }

  if (mediaRecorder && mediaRecorder.state === "recording") return;

  if (!visionMode) {
    startVision();
    recorderStartedVision = true;
  } else {
    recorderStartedVision = false;
  }

  recordedChunks = [];
  const mimeType = getBestRecordingMimeType();
  try {
    mediaRecorder = mimeType ? new MediaRecorder(currentStream, { mimeType }) : new MediaRecorder(currentStream);
  } catch (error) {
    console.log("Recorder error:", error);
    alert("Unable to start recording. Try another browser.");
    return;
  }

  mediaRecorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      recordedChunks.push(event.data);
    }
  };

  mediaRecorder.onstop = () => {
    if (!recordedChunks.length) {
      setRecordingStatus("Off", false);
      setRecordingTimeText("00:00");
      return;
    }
    const blob = new Blob(recordedChunks, { type: mimeType || "video/webm" });
    downloadRecording(blob);
    setRecordingStatus("Saved", false);
    setRecordingTimeText("00:00");
    recordedChunks = [];
  };

  mediaRecorder.start(1000);
  recordingStartTime = Date.now();
  setRecordingStatus("Recording", true);
  setRecordingTimeText("00:00");
  if (recordingTimer) clearInterval(recordingTimer);
  recordingTimer = setInterval(() => {
    if (!recordingStartTime) return;
    const elapsed = Date.now() - recordingStartTime;
    setRecordingTimeText(formatRecordTime(elapsed));
  }, 500);
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
  }
  if (recordingTimer) clearInterval(recordingTimer);
  recordingTimer = null;
  recordingStartTime = null;

  if (recorderStartedVision) {
    stopVision();
    recorderStartedVision = false;
  }
}

function initFpsMeter() {
  resetFpsMeter();
  const fpsEl = document.getElementById("cameraFps");
  const loop = () => {
    if (!currentStream) return;
    const now = performance.now();
    if (lastFrameTime) {
      frameCount++;
      const diff = now - lastFrameTime;
      if (diff >= 1000) {
        const fps = Math.round((frameCount * 1000) / diff);
        if (fpsEl) fpsEl.innerText = `${fps} fps`;
        lastFrameTime = now;
        frameCount = 0;
      }
    } else {
      lastFrameTime = now;
    }
    fpsTimer = requestAnimationFrame(loop);
  };
  fpsTimer = requestAnimationFrame(loop);
}

function resetFpsMeter() {
  if (fpsTimer) cancelAnimationFrame(fpsTimer);
  fpsTimer = null;
  lastFrameTime = null;
  frameCount = 0;
  const fpsEl = document.getElementById("cameraFps");
  if (fpsEl) fpsEl.innerText = "--";
}

function capturePhoto() {
  const video = document.getElementById("cameraVideo");
  const canvas = document.getElementById("canvas");

  if (!video.srcObject) {
    alert("Please start camera first");
    return;
  }

  canvas.style.display = "block";
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL("image/png");
  const gallery = document.getElementById("gallery");
  const emptyState = document.getElementById("galleryEmpty");
  if (gallery) {
    const img = document.createElement("img");
    img.src = dataUrl;
    img.alt = "Traffic snapshot";
    gallery.prepend(img);
    if (emptyState) emptyState.style.display = "none";
  }

  updateSnapshotCount();
  updateCameraStatus("Snapshot Captured");
}

function startVision() {
  visionMode = true;
  const status = document.getElementById("visionStatus");
  if (status) status.innerText = "On";
  if (visionInterval) clearInterval(visionInterval);

  requestVisionOnce(true);
  visionInterval = setInterval(() => {
    requestVisionOnce(false);
  }, 1500);
}

function stopVision() {
  visionMode = false;
  const status = document.getElementById("visionStatus");
  if (status) status.innerText = "Off";
  if (visionInterval) clearInterval(visionInterval);
}

function initVisionControls() {
  const startBtn = document.getElementById("visionStart");
  const stopBtn = document.getElementById("visionStop");
  if (startBtn) startBtn.addEventListener("click", startVision);
  if (stopBtn) stopBtn.addEventListener("click", stopVision);
}

function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === "dark") {
    root.setAttribute("data-theme", "dark");
  } else {
    root.removeAttribute("data-theme");
  }

  const toggle = document.getElementById("themeToggle");
  if (toggle) {
    toggle.innerText = theme === "dark" ? "Light Mode" : "Dark Mode";
  }
}

function initThemeToggle() {
  const saved = localStorage.getItem("traffic-theme");
  const theme = saved === "dark" ? "dark" : "light";
  applyTheme(theme);

  const toggle = document.getElementById("themeToggle");
  if (toggle) {
    toggle.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark"
        ? "light"
        : "dark";
      localStorage.setItem("traffic-theme", next);
      applyTheme(next);
    });
  }
}

function updateClock() {
  const now = new Date();
  const time = now.toLocaleTimeString();
  const date = now.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric"
  });

  const timeEl = document.getElementById("clockTime");
  const dateEl = document.getElementById("clockDate");
  if (timeEl) timeEl.innerText = time;
  if (dateEl) dateEl.innerText = date;

  const autoToggle = document.getElementById("autoThemeToggle");
  if (autoToggle && autoToggle.checked) {
    const hour = now.getHours();
    const autoTheme = hour >= 7 && hour < 18 ? "light" : "dark";
    applyTheme(autoTheme);
  }
}

function initAutoTheme() {
  const autoToggle = document.getElementById("autoThemeToggle");
  const saved = localStorage.getItem("traffic-auto-theme");
  if (autoToggle) {
    autoToggle.checked = saved === "on";
    autoToggle.addEventListener("change", () => {
      localStorage.setItem("traffic-auto-theme", autoToggle.checked ? "on" : "off");
      updateClock();
    });
  }
}

function initSimulationControls() {
  const slider = document.getElementById("congestionRange");
  const value = document.getElementById("congestionValue");
  const speed = document.getElementById("speedRange");
  const speedValue = document.getElementById("speedValue");

  if (slider && value) {
    value.innerText = `${slider.value}%`;
    slider.addEventListener("input", () => {
      value.innerText = `${slider.value}%`;
    });
  }

  if (speed && speedValue) {
    speedValue.innerText = `${Number(speed.value).toFixed(1)}x`;
    speedMultiplier = Number(speed.value);
    speed.addEventListener("input", () => {
      speedValue.innerText = `${Number(speed.value).toFixed(1)}x`;
      speedMultiplier = Number(speed.value);
      if (timerInterval) {
        clearInterval(timerInterval);
        startTimer();
      }
    });
  }
}

function initIncidentControls() {
  const trigger = document.getElementById("incidentTrigger");
  const clear = document.getElementById("incidentClear");
  const lane = document.getElementById("incidentLane");
  const severity = document.getElementById("incidentSeverity");
  const banner = document.getElementById("incidentBanner");
  const text = document.getElementById("incidentText");

  if (trigger) {
    trigger.addEventListener("click", () => {
      if (!banner || !text) return;
      banner.classList.add("alert");
      const selectedLane = lane ? lane.value : "Lane 1";
      const selectedSeverity = severity ? severity.value : "Medium";
      text.innerText = `Incident reported near ${selectedLane}. Severity: ${selectedSeverity}.`;
    });
  }

  if (clear) {
    clear.addEventListener("click", () => {
      if (!banner || !text) return;
      banner.classList.remove("alert");
      text.innerText = "All clear. No active incidents.";
    });
  }
}

function applyLaneRanks() {
  const lanes = ["lane1", "lane2", "lane3", "lane4"];
  const entries = lanes.map((lane) => ({ lane, count: latestData.vehicles[lane] || 0 }));
  entries.sort((a, b) => b.count - a.count);

  entries.forEach((entry, index) => {
    const laneEl = document.getElementById(entry.lane);
    if (!laneEl) return;
    let badge = laneEl.querySelector(".lane-rank");
    if (!badge) {
      badge = document.createElement("div");
      badge.className = "lane-rank";
      laneEl.appendChild(badge);
    }
    badge.innerText = `#${index + 1}`;
  });
}

function announceLaneIfNeeded(lane) {
  if (!voiceEnabled) return;
  if (lane === lastAnnouncedLane) return;
  if (!("speechSynthesis" in window)) return;

  const utterance = new SpeechSynthesisUtterance(
    `Green signal for ${lane.replace("lane", "Lane ")}.`
  );
  utterance.rate = 1;
  utterance.pitch = 1;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  lastAnnouncedLane = lane;
}

function initVoiceControls() {
  const toggle = document.getElementById("voiceToggle");
  const test = document.getElementById("voiceTest");

  if (toggle) {
    toggle.addEventListener("click", () => {
      voiceEnabled = !voiceEnabled;
      toggle.innerText = voiceEnabled ? "Voice: On" : "Voice: Off";
      if (!voiceEnabled) {
        window.speechSynthesis.cancel();
      }
    });
  }

  if (test) {
    test.addEventListener("click", () => {
      if (!("speechSynthesis" in window)) return;
      const utterance = new SpeechSynthesisUtterance("Traffic control voice system online.");
      utterance.rate = 1;
      utterance.pitch = 1;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    });
  }
}

function initIncidentBanner() {
  const banner = document.getElementById("incidentBanner");
  const text = document.getElementById("incidentText");
  if (!banner || !text) return;

  setInterval(() => {
    const chance = Math.random();
    if (chance > 0.85) {
      banner.classList.add("alert");
      const lanes = ["Lane 1", "Lane 2", "Lane 3", "Lane 4"];
      const selected = lanes[Math.floor(Math.random() * lanes.length)];
      text.innerText = `Incident reported near ${selected}. Expect delays.`;
    } else {
      banner.classList.remove("alert");
      text.innerText = "All clear. No active incidents.";
    }
  }, 8000);
}

function simulateTrafficData() {
  const params = getSimulationParams();
  const congestion = Number(params.congestion || 35);
  const base = Math.max(6, Math.round(congestion / 5));

  const vehicles = laneOrder.reduce((acc, lane) => {
    const variance = Math.max(2, Math.round(base * 0.6));
    acc[lane] = Math.max(0, base + Math.floor(Math.random() * variance) - Math.floor(variance / 2));
    return acc;
  }, {});

  const busiest = laneOrder.reduce((a, b) => (vehicles[a] >= vehicles[b] ? a : b), laneOrder[0]);
  const green_signal = laneOrder[simTick % laneOrder.length] || busiest;
  simTick += 1;

  const signal_time = laneOrder.reduce((acc, lane) => {
    const weight = vehicles[lane] + 4;
    acc[lane] = Math.min(22, Math.max(8, Math.round(weight)));
    return acc;
  }, {});

  const total_vehicles = laneOrder.reduce((sum, lane) => sum + vehicles[lane], 0);
  return {
    vehicles,
    signal_time,
    green_signal,
    meta: {
      arrivals: vehicles,
      priority: {
        lane1: 0,
        lane2: 0,
        lane3: 0,
        lane4: 0
      },
      departed: Math.max(0, total_vehicles - base),
      total_vehicles,
      cycle_time: laneOrder.reduce((sum, lane) => sum + signal_time[lane], 0),
      throughput: Math.max(1, Math.round(total_vehicles / 3)),
      congestion,
      priority_weight: Number(params.priority_weight || 4)
    }
  };
}

function updateSnapshotCount() {
  const gallery = document.getElementById("gallery");
  const countEl = document.getElementById("snapshotCount");
  if (!gallery || !countEl) return;
  countEl.innerText = gallery.querySelectorAll("img").length.toString();
}

function clearGallery() {
  const gallery = document.getElementById("gallery");
  const emptyState = document.getElementById("galleryEmpty");
  if (gallery) gallery.innerHTML = "";
  if (emptyState) emptyState.style.display = "block";
  updateSnapshotCount();
}

function initCameraControls() {
  const startBtn = document.getElementById("cameraStart");
  const stopBtn = document.getElementById("cameraStop");
  const switchBtn = document.getElementById("switchCamera");
  const recordStart = document.getElementById("recordStart");
  const recordStop = document.getElementById("recordStop");
  const mirrorToggle = document.getElementById("mirrorToggle");
  const autoStart = document.getElementById("cameraAutoStart");
  const galleryClear = document.getElementById("galleryClear");
  const videos = getCameraVideos();

  videos.forEach(video => {
    video.addEventListener("loadedmetadata", updateCameraMetaAll);
  });

  startBtn?.addEventListener("click", startCamera);
  stopBtn?.addEventListener("click", stopCamera);
  switchBtn?.addEventListener("click", switchCamera);
  recordStart?.addEventListener("click", startRecording);
  recordStop?.addEventListener("click", stopRecording);
  galleryClear?.addEventListener("click", clearGallery);

  mirrorToggle?.addEventListener("change", () => {
    if (!videos.length) return;
    videos.forEach(video => {
      video.classList.toggle("mirror-video", mirrorToggle.checked);
    });
  });

  const savedAuto = localStorage.getItem("traffic-camera-auto");
  if (autoStart) {
    autoStart.checked = savedAuto === "on";
    autoStart.addEventListener("change", () => {
      localStorage.setItem("traffic-camera-auto", autoStart.checked ? "on" : "off");
    });
  }

  if (autoStart?.checked) {
    startCamera();
  } else {
    showCameraOverlay(true, "Camera Ready", "Click Start Camera to begin");
    updateCameraStatus("Idle");
  }
  setRecordingStatus("Off", false);
  setRecordingTimeText("00:00");
}

function getCameraVideos() {
  return cameraVideoIds
    .map(id => document.getElementById(id))
    .filter(Boolean);
}

window.onload = function () {
  initThemeToggle();
  initAutoTheme();
  initSimulationControls();
  initIncidentControls();
  initVoiceControls();
  initIncidentBanner();
  initRoiControls();
  initVisionControls();
  initCameraControls();
  updateClock();
  setInterval(updateClock, 1000);
  loadTrafficData();
  updateSnapshotCount();
};
