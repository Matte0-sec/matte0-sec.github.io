import { FilesetResolver, HandLandmarker, ObjectDetector } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

const cameraButton = document.querySelector("#cameraButton");
const cameraFeed = document.querySelector("#cameraFeed");
const cameraView = document.querySelector("#cameraView");
const faceOverlay = document.querySelector("#faceOverlay");
const visionState = document.querySelector("#visionState");
const overlayContext = faceOverlay.getContext("2d");

let detector;
let handLandmarker;
let mediaStream;
let animationFrame;
let lastVideoTime = -1;
let lastDetection;
let personDetections = [];
let lastHandLandmarks = null;
let handCursor;
let handPinching = false;
let hologramModel = null;
let hologramDrag = null;
let holoLauncherActive = false;
let holoLauncherHoverIndex = -1;
let holoLauncherPinchLatch = false;
let holoLauncherLastTrigger = 0;
let cameraBlocked = false;
let cameraStarting = false;
let cameraGeneration = 0;
const hologramGlow = "#6bdcff";
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
const HOLO_LAUNCHER_BUTTONS = [
  { label: "VS CODE", action: "vscode" },
  { label: "TEAMS", action: "teams" },
  { label: "WHATSAPP", action: "whatsapp" },
  { label: "DATEIEN", action: "files" },
  { label: "RECHNER", action: "calculator" },
  { label: "SETTINGS", action: "settings" },
];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getCameraStatus() {
  return cameraBlocked
    ? (cameraStarting ? "Gesperrt – Startvorgang ausstehend" : "Gesperrt")
    : (mediaStream ? "Aktiv" : cameraStarting ? "Wird gestartet" : "Inaktiv");
}

function updateCameraStatus() {
  cameraButton.disabled = cameraBlocked || cameraStarting;
  window.dispatchEvent(new CustomEvent("jarvis-camera-status", { detail: getCameraStatus() }));
}

const germanLabels = {
  airplane: "ein Flugzeug", backpack: "einen Rucksack", banana: "eine Banane", baseball_bat: "einen Baseballschläger",
  baseball_glove: "einen Baseballhandschuh", bear: "einen Bären", bed: "ein Bett", bench: "eine Bank", bicycle: "ein Fahrrad",
  bird: "einen Vogel", boat: "ein Boot", book: "ein Buch", bottle: "eine Flasche", bowl: "eine Schüssel", bus: "einen Bus",
  car: "ein Auto", cat: "eine Katze", cell_phone: "ein Handy", chair: "einen Stuhl", clock: "eine Uhr", couch: "ein Sofa",
  cow: "eine Kuh", cup: "eine Tasse", dining_table: "einen Tisch", dog: "einen Hund", elephant: "einen Elefanten",
  fire_hydrant: "einen Hydranten", fork: "eine Gabel", frisbee: "eine Frisbee", giraffe: "eine Giraffe", handbag: "eine Handtasche",
  horse: "ein Pferd", keyboard: "eine Tastatur", kite: "einen Drachen", knife: "ein Messer", laptop: "einen Laptop",
  microwave: "eine Mikrowelle", motorcycle: "ein Motorrad", mouse: "eine Computermaus", orange: "eine Orange", oven: "einen Ofen",
  parking_meter: "eine Parkuhr", person: "eine Person", pizza: "eine Pizza", potted_plant: "eine Zimmerpflanze", refrigerator: "einen Kühlschrank",
  remote: "eine Fernbedienung", sandwich: "ein Sandwich", scissors: "eine Schere", sheep: "ein Schaf", sink: "ein Waschbecken",
  skateboard: "ein Skateboard", skis: "Ski", snowboard: "ein Snowboard", spoon: "einen Löffel", sports_ball: "einen Ball",
  stop_sign: "ein Stoppschild", suitcase: "einen Koffer", surfboard: "ein Surfbrett", teddy_bear: "einen Teddybären", tennis_racket: "einen Tennisschläger",
  tie: "eine Krawatte", toaster: "einen Toaster", toilet: "eine Toilette", toothbrush: "eine Zahnbürste", traffic_light: "eine Ampel",
  train: "einen Zug", truck: "einen Lastwagen", tv: "einen Fernseher", umbrella: "einen Regenschirm", vase: "eine Vase", wine_glass: "ein Weinglas", zebra: "ein Zebra",
};

async function getDetector() {
  if (detector) return detector;
  visionState.textContent = "Modell wird geladen";
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
  );
  const options = {
    baseOptions: {
      modelAssetPath: "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float32/1/efficientdet_lite0.tflite",
    },
    runningMode: "VIDEO",
    scoreThreshold: 0.3,
  };
  try {
    detector = await ObjectDetector.createFromOptions(vision, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: "GPU" },
    });
  } catch {
    detector = await ObjectDetector.createFromOptions(vision, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: "CPU" },
    });
  }
  return detector;
}

async function getHandLandmarker() {
  if (handLandmarker) return handLandmarker;
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
  );
  handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      delegate: "GPU",
    },
    runningMode: "VIDEO",
    numHands: 1,
  });
  return handLandmarker;
}

function getHologramBounds() {
  if (!hologramModel || !faceOverlay.width || !faceOverlay.height) return null;
  const depth = hologramModel.depth || 0;
  const perspectiveScale = clamp(1 - (depth * 0.58), 0.28, 1.9);
  const width = faceOverlay.width * hologramModel.scale * perspectiveScale;
  const height = width * 1.24;
  const centerX = hologramModel.x * faceOverlay.width;
  const centerY = (hologramModel.y - (depth * 0.05)) * faceOverlay.height;
  return {
    centerX,
    centerY,
    width,
    height,
    left: centerX - width / 2,
    right: centerX + width / 2,
    top: centerY - height / 2,
    bottom: centerY + height / 2,
  };
}

function containsPoint(bounds, pointX, pointY) {
  return pointX >= bounds.left && pointX <= bounds.right && pointY >= bounds.top && pointY <= bounds.bottom;
}

function updateHologramManipulation(handLandmarks) {
  handCursor = undefined;
  handPinching = false;
  if (!handLandmarks || !faceOverlay.width || !faceOverlay.height) {
    hologramDrag = null;
    holoLauncherHoverIndex = -1;
    if (!handPinching) holoLauncherPinchLatch = false;
    return;
  }
  const thumb = handLandmarks[4];
  const index = handLandmarks[8];
  if (!thumb || !index) {
    hologramDrag = null;
    holoLauncherHoverIndex = -1;
    if (!handPinching) holoLauncherPinchLatch = false;
    return;
  }
  const cursorX = ((thumb.x + index.x) / 2) * faceOverlay.width;
  const cursorY = ((thumb.y + index.y) / 2) * faceOverlay.height;
  const pinchDistance = Math.hypot((thumb.x - index.x) * faceOverlay.width, (thumb.y - index.y) * faceOverlay.height);
  const pinchZ = (thumb.z + index.z) / 2;
  const pinchThreshold = Math.max(26, faceOverlay.width * 0.045);
  handCursor = { x: cursorX, y: cursorY };
  handPinching = pinchDistance <= pinchThreshold;
  updateHoloLauncherInteraction();

  if (!hologramModel) {
    hologramDrag = null;
    return;
  }
  if (holoLauncherActive && holoLauncherHoverIndex !== -1) {
    hologramDrag = null;
    return;
  }

  if (!handPinching) {
    hologramDrag = null;
    return;
  }
  if (!hologramDrag) {
    const bounds = getHologramBounds();
    if (!bounds || !containsPoint(bounds, cursorX, cursorY)) return;
    hologramDrag = {
      offsetX: bounds.centerX - cursorX,
      offsetY: bounds.centerY - cursorY,
      startPinchZ: pinchZ,
      startDepth: hologramModel.depth || 0,
    };
  }
  const nextDepth = clamp(hologramDrag.startDepth + ((pinchZ - hologramDrag.startPinchZ) * 3.4), -0.48, 0.88);
  const nextX = clamp((cursorX + hologramDrag.offsetX) / faceOverlay.width, 0.04, 0.96);
  const nextY = clamp((cursorY + hologramDrag.offsetY) / faceOverlay.height, 0.08, 0.94);
  hologramModel.x = nextX;
  hologramModel.y = nextY;
  hologramModel.depth = nextDepth;
}

function getHoloLauncherLayout() {
  if (!faceOverlay.width || !faceOverlay.height) return null;
  const width = Math.min(350, faceOverlay.width * 0.46);
  const buttonGap = Math.max(8, width * 0.024);
  const headerHeight = Math.max(32, width * 0.115);
  const buttonHeight = Math.max(36, width * 0.15);
  const buttonWidth = (width - buttonGap * 3) / 2;
  const rows = Math.ceil(HOLO_LAUNCHER_BUTTONS.length / 2);
  const height = headerHeight + buttonGap + rows * buttonHeight + (rows + 1) * buttonGap;
  const left = faceOverlay.width - width - Math.max(24, faceOverlay.width * 0.04);
  const top = Math.max(24, faceOverlay.height * 0.13);
  const buttons = HOLO_LAUNCHER_BUTTONS.map((button, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = left + buttonGap + (column * (buttonWidth + buttonGap));
    const y = top + headerHeight + buttonGap + (row * (buttonHeight + buttonGap));
    return { ...button, x, y, width: buttonWidth, height: buttonHeight };
  });
  return {
    left,
    top,
    width,
    height,
    headerHeight,
    buttons,
  };
}

function updateHoloLauncherInteraction() {
  holoLauncherHoverIndex = -1;
  if (!holoLauncherActive || !handCursor) {
    if (!handPinching) holoLauncherPinchLatch = false;
    return;
  }
  const layout = getHoloLauncherLayout();
  if (!layout) return;
  holoLauncherHoverIndex = layout.buttons.findIndex((button) => containsPoint(button, handCursor.x, handCursor.y));
  if (!handPinching) {
    holoLauncherPinchLatch = false;
    return;
  }
  if (holoLauncherPinchLatch || holoLauncherHoverIndex === -1) return;
  if (Date.now() - holoLauncherLastTrigger < 850) {
    holoLauncherPinchLatch = true;
    return;
  }
  const selectedButton = layout.buttons[holoLauncherHoverIndex];
  holoLauncherPinchLatch = true;
  holoLauncherLastTrigger = Date.now();
  visionState.textContent = `Holo-Launcher startet ${selectedButton.label} ...`;
  window.dispatchEvent(new CustomEvent("jarvis-holo-launcher-action", { detail: selectedButton }));
}

function drawHumanoidCore(bounds) {
  const { centerX, top, width, height } = bounds;
  overlayContext.save();
  overlayContext.strokeStyle = hologramGlow;
  overlayContext.lineWidth = Math.max(2, width / 120);
  overlayContext.shadowColor = hologramGlow;
  overlayContext.shadowBlur = Math.max(8, width / 12);
  overlayContext.globalAlpha = 0.95;
  const bottom = top + height;
  const headRadius = width * 0.15;
  const neckY = top + headRadius * 2.45;
  const shoulderY = neckY + height * 0.08;
  const shoulderHalf = width * 0.4;
  const hipY = top + height * 0.68;
  const hipHalf = width * 0.21;
  const handY = shoulderY + height * 0.23;
  const armReach = width * 0.58;
  const kneeY = top + height * 0.9;
  const footY = bottom - height * 0.03;

  overlayContext.beginPath();
  overlayContext.arc(centerX, top + headRadius * 1.2, headRadius, 0, Math.PI * 2);
  overlayContext.stroke();

  overlayContext.beginPath();
  overlayContext.moveTo(centerX, neckY);
  overlayContext.bezierCurveTo(centerX - shoulderHalf, shoulderY, centerX - hipHalf, hipY, centerX, bottom - height * 0.12);
  overlayContext.bezierCurveTo(centerX + hipHalf, hipY, centerX + shoulderHalf, shoulderY, centerX, neckY);
  overlayContext.stroke();

  overlayContext.beginPath();
  overlayContext.moveTo(centerX - shoulderHalf, shoulderY);
  overlayContext.lineTo(centerX - armReach, handY);
  overlayContext.moveTo(centerX + shoulderHalf, shoulderY);
  overlayContext.lineTo(centerX + armReach, handY);
  overlayContext.stroke();

  overlayContext.beginPath();
  overlayContext.moveTo(centerX, bottom - height * 0.12);
  overlayContext.lineTo(centerX - width * 0.19, kneeY);
  overlayContext.lineTo(centerX - width * 0.16, footY);
  overlayContext.moveTo(centerX, bottom - height * 0.12);
  overlayContext.lineTo(centerX + width * 0.19, kneeY);
  overlayContext.lineTo(centerX + width * 0.16, footY);
  overlayContext.stroke();
  overlayContext.restore();
}

function drawHandMesh(bounds) {
  if (!hologramModel?.mesh?.length) return;
  overlayContext.save();
  overlayContext.strokeStyle = "#9be9ff";
  overlayContext.fillStyle = "#9be9ff";
  overlayContext.lineWidth = Math.max(1.6, bounds.width / 150);
  overlayContext.shadowColor = hologramGlow;
  overlayContext.shadowBlur = Math.max(6, bounds.width / 14);
  const points = hologramModel.mesh.map((point) => ({
    x: bounds.centerX + point.x * bounds.width * 0.82,
    y: bounds.centerY + point.y * bounds.height * 0.82,
  }));
  HAND_CONNECTIONS.forEach(([start, end]) => {
    const from = points[start];
    const to = points[end];
    if (!from || !to) return;
    overlayContext.beginPath();
    overlayContext.moveTo(from.x, from.y);
    overlayContext.lineTo(to.x, to.y);
    overlayContext.stroke();
  });
  points.forEach((point) => {
    overlayContext.beginPath();
    overlayContext.arc(point.x, point.y, Math.max(1.2, bounds.width / 135), 0, Math.PI * 2);
    overlayContext.fill();
  });
  overlayContext.restore();
}

function drawHologramModel() {
  if (!hologramModel) return;
  const bounds = getHologramBounds();
  if (!bounds) return;
  const depth = hologramModel.depth || 0;
  const depthOpacity = clamp(0.95 - (depth * 0.42), 0.38, 0.98);
  overlayContext.save();
  overlayContext.strokeStyle = hologramGlow;
  overlayContext.fillStyle = "rgba(77, 190, 255, 0.08)";
  overlayContext.lineWidth = Math.max(2, bounds.width / 130);
  overlayContext.shadowColor = hologramGlow;
  overlayContext.shadowBlur = Math.max(10, (bounds.width / 9) * (1 - (depth * 0.4)));
  overlayContext.globalAlpha = depthOpacity;

  overlayContext.beginPath();
  overlayContext.roundRect(bounds.left, bounds.top, bounds.width, bounds.height, Math.max(12, bounds.width * 0.08));
  overlayContext.fill();
  overlayContext.stroke();

  overlayContext.globalAlpha = 0.34;
  for (let scanY = bounds.top + 6; scanY < bounds.bottom; scanY += 8) {
    overlayContext.beginPath();
    overlayContext.moveTo(bounds.left + 5, scanY);
    overlayContext.lineTo(bounds.right - 5, scanY);
    overlayContext.stroke();
  }

  overlayContext.globalAlpha = depthOpacity;
  if (hologramModel.texture?.complete) {
    overlayContext.globalCompositeOperation = "screen";
    overlayContext.globalAlpha = clamp(0.34 - (depth * 0.12), 0.14, 0.4);
    overlayContext.drawImage(
      hologramModel.texture,
      bounds.left + bounds.width * 0.1,
      bounds.top + bounds.height * 0.08,
      bounds.width * 0.8,
      bounds.height * 0.84,
    );
    overlayContext.globalCompositeOperation = "source-over";
  }

  drawHumanoidCore(bounds);
  drawHandMesh(bounds);

  overlayContext.globalAlpha = clamp(0.9 - (depth * 0.32), 0.36, 0.92);
  overlayContext.fillStyle = "#c8f6ff";
  overlayContext.font = `${Math.max(14, faceOverlay.width / 48)}px Consolas`;
  overlayContext.fillText(hologramModel.label, bounds.left + 14, Math.max(24, bounds.top - 10));
  overlayContext.restore();
}

function drawHoloLauncher() {
  if (!holoLauncherActive) return;
  const layout = getHoloLauncherLayout();
  if (!layout) return;
  overlayContext.save();
  overlayContext.strokeStyle = "rgba(107, 220, 255, 0.9)";
  overlayContext.fillStyle = "rgba(1, 23, 36, 0.74)";
  overlayContext.shadowColor = "rgba(107, 220, 255, 0.7)";
  overlayContext.shadowBlur = 18;
  overlayContext.lineWidth = 2;
  overlayContext.beginPath();
  overlayContext.roundRect(layout.left, layout.top, layout.width, layout.height, 14);
  overlayContext.fill();
  overlayContext.stroke();

  overlayContext.fillStyle = "#bff7ff";
  overlayContext.font = `${Math.max(13, faceOverlay.width / 60)}px Consolas`;
  overlayContext.fillText("HOLO APP LAUNCHER", layout.left + 14, layout.top + layout.headerHeight * 0.68);

  layout.buttons.forEach((button, index) => {
    const active = index === holoLauncherHoverIndex;
    overlayContext.fillStyle = active ? "rgba(133, 239, 255, 0.32)" : "rgba(8, 51, 74, 0.8)";
    overlayContext.strokeStyle = active ? "#dffcff" : "rgba(107, 220, 255, 0.6)";
    overlayContext.shadowBlur = active ? 16 : 8;
    overlayContext.beginPath();
    overlayContext.roundRect(button.x, button.y, button.width, button.height, 10);
    overlayContext.fill();
    overlayContext.stroke();
    overlayContext.fillStyle = "#d8f8ff";
    overlayContext.font = `${Math.max(12, faceOverlay.width / 65)}px Consolas`;
    overlayContext.textAlign = "center";
    overlayContext.textBaseline = "middle";
    overlayContext.fillText(button.label, button.x + button.width / 2, button.y + button.height / 2);
    overlayContext.textAlign = "start";
    overlayContext.textBaseline = "alphabetic";
  });
  overlayContext.restore();
}

function drawHandCursor() {
  if (!handCursor) return;
  overlayContext.save();
  overlayContext.lineWidth = 2;
  overlayContext.strokeStyle = handPinching ? "#d4feff" : "#6bdcff";
  overlayContext.fillStyle = handPinching ? "rgba(212, 254, 255, 0.35)" : "rgba(107, 220, 255, 0.18)";
  overlayContext.shadowColor = "#8ff2ff";
  overlayContext.shadowBlur = 12;
  const radius = handPinching ? 18 : 13;
  overlayContext.beginPath();
  overlayContext.arc(handCursor.x, handCursor.y, radius, 0, Math.PI * 2);
  overlayContext.fill();
  overlayContext.stroke();
  overlayContext.restore();
}

function drawObjects(detections) {
  faceOverlay.width = cameraFeed.videoWidth;
  faceOverlay.height = cameraFeed.videoHeight;
  overlayContext.clearRect(0, 0, faceOverlay.width, faceOverlay.height);
  overlayContext.strokeStyle = "#52e0c4";
  overlayContext.fillStyle = "#a0f1de";
  overlayContext.lineWidth = Math.max(3, cameraFeed.videoWidth / 350);
  overlayContext.font = `${Math.max(18, cameraFeed.videoWidth / 36)}px Consolas`;

  detections.filter((detection) => detection.categories[0].categoryName !== "person").forEach((detection) => {
    const { originX, originY, width, height } = detection.boundingBox;
    const category = detection.categories[0];
    const className = category.categoryName.replace(/ /g, "_");
    const label = germanLabels[className] || category.categoryName;
    overlayContext.strokeRect(originX, originY, width, height);
    overlayContext.fillText(`${label.toUpperCase()} ${Math.round(category.score * 100)}%`, originX, Math.max(24, originY - 12));
  });
  drawHologramModel();
  drawHoloLauncher();
  drawHandCursor();
}

async function detectObjects() {
  if (!mediaStream || cameraFeed.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    animationFrame = requestAnimationFrame(detectObjects);
    return;
  }
  if (cameraFeed.currentTime !== lastVideoTime) {
    const now = performance.now();
    const result = detector.detectForVideo(cameraFeed, now);
    lastVideoTime = cameraFeed.currentTime;
    personDetections = result.detections.filter((detection) => detection.categories[0].categoryName === "person");
    lastDetection = result.detections.find((detection) => detection.categories[0].categoryName !== "person");
    if (handLandmarker) {
      const handResult = handLandmarker.detectForVideo(cameraFeed, now);
      lastHandLandmarks = handResult.landmarks?.[0] || null;
    } else {
      lastHandLandmarks = null;
    }
    updateHologramManipulation(lastHandLandmarks);
    drawObjects(lastDetection ? [lastDetection] : []);
    visionState.textContent = personDetections.length
      ? "Person wird für Analyse ausgeblendet"
      : holoLauncherActive && handPinching && holoLauncherHoverIndex !== -1 ? "Holo-Launcher: App wird ausgewählt"
      : holoLauncherActive ? "Holo-Launcher aktiv - App per Pinch wählen"
      : hologramDrag ? "Hologramm wird bewegt" : hologramModel
        ? "Hologramm aktiv - Pinch greifen und in Tiefe bewegen"
        : lastDetection ? "Objekt erkannt" : "Suche nach Objekt - Gegenstand näher zeigen";
  }
  animationFrame = requestAnimationFrame(detectObjects);
}

function stopCamera() {
  cameraGeneration += 1;
  cancelAnimationFrame(animationFrame);
  mediaStream?.getTracks().forEach((track) => track.stop());
  mediaStream = undefined;
  cameraFeed.srcObject = null;
  overlayContext.clearRect(0, 0, faceOverlay.width, faceOverlay.height);
  lastDetection = undefined;
  personDetections = [];
  lastHandLandmarks = null;
  handCursor = undefined;
  handPinching = false;
  hologramDrag = null;
  hologramModel = null;
  holoLauncherActive = false;
  holoLauncherHoverIndex = -1;
  holoLauncherPinchLatch = false;
  cameraView.classList.remove("active");
  cameraButton.textContent = "Kamera starten";
  visionState.textContent = cameraBlocked ? "Kamera für Jarvis gesperrt" : "Bereit";
  updateCameraStatus();
}

async function startCamera() {
  if (cameraBlocked || cameraStarting) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    visionState.textContent = "Kamera nicht verfügbar";
    return;
  }

  cameraStarting = true;
  const generation = ++cameraGeneration;
  updateCameraStatus();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    if (generation !== cameraGeneration || cameraBlocked) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    mediaStream = stream;
    stream.getVideoTracks().forEach((track) => {
      track.addEventListener("ended", () => {
        if (mediaStream === stream) {
          stopCamera();
          visionState.textContent = "Kameraverbindung beendet";
        }
      });
    });
    cameraFeed.srcObject = mediaStream;
    updateCameraStatus();
    await cameraFeed.play();
    if (generation !== cameraGeneration || cameraBlocked) return;
    cameraView.classList.add("active");
    cameraButton.textContent = "Kamera stoppen";
    updateCameraStatus();
    await getDetector();
    if (generation !== cameraGeneration || cameraBlocked) return;
    try {
      await getHandLandmarker();
    } catch (error) {
      console.error("Handtracking konnte nicht geladen werden.", error);
    }
    lastVideoTime = -1;
    detectObjects();
  } catch (error) {
    if (generation !== cameraGeneration || cameraBlocked) return;
    if (mediaStream) {
      visionState.textContent = "Kamera aktiv, Objekterkennung konnte nicht geladen werden";
      console.error("Objekterkennung konnte nicht geladen werden.", error);
      return;
    }
    const errorMessages = {
      NotAllowedError: location.protocol === "file:"
        ? "Kamera braucht eine sichere Adresse: GitHub Page oder localhost verwenden"
        : "Kameraberechtigung im Browser oder in Windows erlauben",
      NotFoundError: "Keine verwendbare Kamera gefunden",
      NotReadableError: "Kamera wird bereits von einer anderen App verwendet",
      OverconstrainedError: "Diese Kameraeinstellung wird nicht unterstützt",
      SecurityError: "Kamera wird vom Browser aus Sicherheitsgründen blockiert",
      TypeError: "Kamera braucht eine sichere Adresse: GitHub Page oder localhost verwenden",
    };
    visionState.textContent = errorMessages[error.name] || `Kamera-Fehler: ${error.name || "unbekannt"}`;
    console.error("Kamera oder Objekterkennung konnte nicht gestartet werden.", error);
  } finally {
    cameraStarting = false;
    updateCameraStatus();
  }
}

cameraButton.addEventListener("click", () => {
  if (mediaStream) {
    stopCamera();
  } else {
    startCamera();
  }
});

window.addEventListener("beforeunload", stopCamera);

window.jarvisObjectVision = {
  setBlocked(blocked) {
    cameraBlocked = blocked;
    if (blocked) {
      stopCamera();
    } else {
      visionState.textContent = "Bereit";
      updateCameraStatus();
    }
  },
  getStatus: getCameraStatus,
  capture() {
    if (!mediaStream || !cameraFeed.videoWidth || !cameraFeed.videoHeight) return null;
    const captureCanvas = document.createElement("canvas");
    const maxWidth = 960;
    const scale = Math.min(1, maxWidth / cameraFeed.videoWidth);
    captureCanvas.width = Math.round(cameraFeed.videoWidth * scale);
    captureCanvas.height = Math.round(cameraFeed.videoHeight * scale);
    const captureContext = captureCanvas.getContext("2d");
    captureContext.drawImage(cameraFeed, 0, 0, captureCanvas.width, captureCanvas.height);
    personDetections.forEach((detection) => {
      const { originX, originY, width, height } = detection.boundingBox;
      captureContext.fillStyle = "#000";
      captureContext.fillRect(originX * scale, originY * scale, width * scale, height * scale);
    });
    return captureCanvas.toDataURL("image/jpeg", 0.82);
  },
  createHologramModel(target = "objekt") {
    if (!mediaStream || !cameraFeed.videoWidth || !cameraFeed.videoHeight) {
      return "Die Kamera ist nicht aktiv. Starten Sie zuerst den Objektscanner.";
    }
    const normalizedTarget = String(target || "objekt").trim().toLocaleLowerCase("de-DE");
    const wantsHand = /\b(hand|hände|ha[ae]nde)\b/.test(normalizedTarget);
    let mesh = null;
    if (wantsHand) {
      if (!lastHandLandmarks) {
        return "Ich sehe noch keine Hand klar genug. Halten Sie die Hand ruhig in die Bildmitte und versuchen Sie es erneut.";
      }
      const minX = Math.min(...lastHandLandmarks.map((point) => point.x));
      const maxX = Math.max(...lastHandLandmarks.map((point) => point.x));
      const minY = Math.min(...lastHandLandmarks.map((point) => point.y));
      const maxY = Math.max(...lastHandLandmarks.map((point) => point.y));
      const spanX = Math.max(0.12, maxX - minX);
      const spanY = Math.max(0.12, maxY - minY);
      mesh = lastHandLandmarks.map((point) => ({
        x: ((point.x - minX) / spanX) - 0.5,
        y: ((point.y - minY) / spanY) - 0.5,
      }));
    }

    const snapshot = document.createElement("canvas");
    snapshot.width = Math.min(640, cameraFeed.videoWidth);
    snapshot.height = Math.round(snapshot.width * (cameraFeed.videoHeight / cameraFeed.videoWidth));
    const snapshotContext = snapshot.getContext("2d");
    snapshotContext.drawImage(cameraFeed, 0, 0, snapshot.width, snapshot.height);
    snapshotContext.globalCompositeOperation = "source-atop";
    snapshotContext.fillStyle = "rgba(86, 204, 255, 0.35)";
    snapshotContext.fillRect(0, 0, snapshot.width, snapshot.height);
    const texture = new Image();
    texture.src = snapshot.toDataURL("image/png");

    hologramModel = {
      x: 0.5,
      y: 0.52,
      depth: 0,
      scale: wantsHand ? 0.42 : 0.36,
      label: wantsHand ? "HAND-HOLOGRAMM" : `HOLOGRAMM: ${String(target || "OBJEKT").slice(0, 22).toUpperCase()}`,
      texture,
      mesh,
    };
    hologramDrag = null;
    visionState.textContent = "Hologramm aktiv – mit Pinch greifen und verschieben";
    return wantsHand
      ? "Hand-Hologramm erstellt. Mit Daumen+Zeigefinger greifen, verschieben und durch Vor-/Zurückbewegung in der Tiefe platzieren."
      : "Hologramm erstellt. Mit Daumen+Zeigefinger greifen, verschieben und durch Vor-/Zurückbewegung in der Tiefe platzieren.";
  },
  clearHologramModel() {
    hologramModel = null;
    hologramDrag = null;
    visionState.textContent = mediaStream ? "Bereit" : "Kamera offline";
    return "Hologramm wurde entfernt.";
  },
  openHoloLauncher() {
    if (!mediaStream) return "Die Kamera ist nicht aktiv. Starten Sie zuerst den Objektscanner.";
    holoLauncherActive = true;
    holoLauncherHoverIndex = -1;
    holoLauncherPinchLatch = false;
    visionState.textContent = "Holo-Launcher aktiv - App per Pinch wählen";
    return "Holo App-Launcher aktiviert. Zeigen Sie mit der Hand auf einen Button und greifen Sie per Pinch.";
  },
  closeHoloLauncher() {
    holoLauncherActive = false;
    holoLauncherHoverIndex = -1;
    holoLauncherPinchLatch = false;
    visionState.textContent = mediaStream ? "Bereit" : "Kamera offline";
    return "Holo App-Launcher wurde geschlossen.";
  },
  describe() {
    if (!mediaStream) return null;
    if (personDetections.length && !lastDetection) return "Ich analysiere keine Personen. Zeigen Sie bitte nur den technischen Gegenstand in die Kamera.";
    if (!lastDetection) return "Ich erkenne noch kein Objekt zuverlässig. Halten Sie es näher an die Kamera und sorgen Sie für gutes Licht.";
    const className = lastDetection.categories[0].categoryName.replace(/ /g, "_");
    const object = germanLabels[className] || `ein Objekt der Kategorie ${lastDetection.categories[0].categoryName}`;
    return `Ich erkenne wahrscheinlich ${object}.`;
  },
};
updateCameraStatus();