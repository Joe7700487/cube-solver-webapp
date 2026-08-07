const faceGrid = document.getElementById('faceGrid');
const solverOutput = document.getElementById('solverOutput');
const status = document.getElementById('status');
const video = document.getElementById('video');
const videoOverlay = document.getElementById('videoOverlay');
const solverApiUrl = 'http://127.0.0.1:8081/api/solve';
const connectSerialButton = document.getElementById('connectSerial');
const sendSerialButton = document.getElementById('sendSerial');
const serialCommandInput = document.getElementById('serialCommand');
const serialLog = document.getElementById('serialLog');
const calibrateButton = document.getElementById('calibrateButton');

let serialPort = null;
let serialWriter = null;
let serialReader = null;
let serialReadableStream = null;

const colorPalette = ['U', 'R', 'F', 'D', 'L', 'B'];
const colorMap = {
  U: '#f8fafc',
  D: '#facc15',
  L: '#fb923c',
  R: '#ef4444',
  F: '#22c55e',
  B: '#3b82f6'
};

// ---------- MoveConverter (ported from MoveConverter.py) ----------
const MOVE_RE = /^([RUFDLB])(w?)(2|'?)$/;

function parseMove(move) {
  const m = MOVE_RE.exec(move);
  if (!m) throw new Error(`Invalid move: ${move}`);
  const base = m[1];
  const wide = !!m[2];
  const suffix = m[3] || '';
  return { base, wide, suffix };
}

function buildMove(base, wide, suffix) {
  return base + (wide ? 'w' : '') + (suffix || '');
}

const SINGLE_MAPS = {
  L: { U: 'B', B: 'D', D: 'F', F: 'U' },
  F: { U: 'L', L: 'D', D: 'R', R: 'U' },
  D: { F: 'L', L: 'B', B: 'R', R: 'F' },
};

const DOUBLE_MAPS = {
  L: { U: 'D', D: 'U', F: 'B', B: 'F' },
  F: { U: 'D', D: 'U', R: 'L', L: 'R' },
  D: { F: 'B', B: 'F', R: 'L', L: 'R' },
};

const FINAL_CONVERSION = { L: '3Rw', D: '3Uw', F: '3Bw' };
const WIDE_CONVERSION = { L: 'R', F: 'B', D: 'U' };

function invertMap(map) {
  const inv = {};
  for (const k in map) inv[map[k]] = k;
  return inv;
}

function applyMapping(base, mapping) {
  return mapping[base] || base;
}

function processMoves(moveString) {
  if (!moveString || !moveString.trim()) return '';
  const moves = moveString.trim().split(/\s+/);
  const parsed = moves.map((m) => parseMove(m));

  for (let i = 0; i < parsed.length; i++) {
    let { base, wide, suffix } = parsed[i];
    if (!['L', 'F', 'D'].includes(base)) continue;

    // Choose mapping
    const mapping = (suffix === '2') ? DOUBLE_MAPS[base] : SINGLE_MAPS[base];
    let mapToUse = mapping;
    // Reverse mapping if '
    if (suffix === "'") {
      mapToUse = invertMap(mapping);
    }

    // Apply mapping to all following moves
    for (let j = i + 1; j < parsed.length; j++) {
      const p = parsed[j];
      p.base = applyMapping(p.base, mapToUse);
    }

    // Convert wide L/F/D to R/B/U preserving suffix
    if (wide) {
      base = WIDE_CONVERSION[base];
      parsed[i].base = base;
      parsed[i].wide = true;
      parsed[i].suffix = suffix;
    }
  }

  // Build properly from parsed objects
  const out = parsed.map((p) => {
    if (FINAL_CONVERSION[p.base]) {
      // FINAL_CONVERSION already includes the wide marker (like '3Rw'), but we must preserve any wide or suffix
      return FINAL_CONVERSION[p.base] + (p.wide ? 'w' : '') + (p.suffix || '');
    }
    return buildMove(p.base, p.wide, p.suffix);
  });

  return out.join(' ');
}
// ---------- end MoveConverter ----------

const cubeFaces = {
  U: Array(16).fill('U'),
  R: Array(16).fill('R'),
  F: Array(16).fill('F'),
  D: Array(16).fill('D'),
  L: Array(16).fill('L'),
  B: Array(16).fill('B')
};

function getFaceletString() {
  const orderedFaces = ['U', 'R', 'F', 'D', 'L', 'B'];
  return orderedFaces.map((face) => cubeFaces[face].join('')).join('');
}

let currentFace = 'U';

// Painting state
let currentPaint = 'U';
let isPainting = false;
const paintPaletteEl = document.getElementById('paintPalette');

function renderPalette() {
  if (!paintPaletteEl) return;
  paintPaletteEl.innerHTML = '';
  colorPalette.forEach((key) => {
    const btn = document.createElement('button');
    btn.className = 'palette-button';
    btn.style.background = colorMap[key];
    btn.title = key;
    btn.dataset.color = key;
    if (key === currentPaint) btn.classList.add('selected');
    btn.addEventListener('click', () => {
      currentPaint = key;
      document.querySelectorAll('.palette-button').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
    paintPaletteEl.appendChild(btn);
  });
}

const cubeNetFaces = ['U','L','F','R','B','D'];

function renderCubeNet() {
  cubeNetFaces.forEach((face) => {
    const container = document.getElementById(`face-${face}`);
    if (!container) return;
    // Clear existing
    container.innerHTML = '';
    container.classList.toggle('selected', currentFace === face);
    // Create 16 mini-cells
    for (let i = 0; i < 16; i++) {
      const c = document.createElement('div');
      c.className = 'mini-cell';
      const colorKey = cubeFaces[face][i];
      c.style.background = colorMap[colorKey] || '#334155';
      container.appendChild(c);
    }
    // Click to select face
    container.onclick = () => {
      currentFace = face;
      renderFaceGrid();
      renderCubeNet();
    };
  });
}

function renderFaceGrid() {
  faceGrid.innerHTML = '';
  cubeFaces[currentFace].forEach((value, index) => {
    const button = document.createElement('button');
    button.className = 'face-cell';
    button.style.background = colorMap[value];
    button.title = `${currentFace}${index + 1}`;
    // Paint on click/drag with the selected color
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      isPainting = true;
      cubeFaces[currentFace][index] = currentPaint;
      renderFaceGrid();
      // facelet string is generated on demand now; no UI textarea
    });
    button.addEventListener('pointerenter', () => {
      if (!isPainting) return;
      cubeFaces[currentFace][index] = currentPaint;
      renderFaceGrid();
      // facelet string is generated on demand now; no UI textarea
    });
    faceGrid.appendChild(button);
  });
  renderCubeNet();
}

// Stop painting when pointer released anywhere
window.addEventListener('pointerup', () => { isPainting = false; });

// Facelet string is produced with `getFaceletString()` when needed.

// `faceSelect` was replaced by the cube net UI; no-op placeholder kept for compatibility.

function setStatus(message) {
  status.textContent = message;
}

function setSerialLog(message) {
  serialLog.textContent = message;
}

function appendSerialLog(message) {
  const current = serialLog.textContent.trim();
  serialLog.textContent = current && current !== 'Serial disconnected.' ? `${current}\n${message}` : message;
}

function updateSerialUi(connected) {
  sendSerialButton.disabled = !connected;
  connectSerialButton.textContent = connected ? 'Disconnect ESP32' : 'Connect ESP32';
}

async function connectSerial() {
  if (!('serial' in navigator)) {
    setSerialLog('WebSerial is not available in this browser. Use Chrome or Edge over localhost/HTTPS.');
    return;
  }

  if (serialPort) {
    await disconnectSerial();
    return;
  }

  try {
    serialPort = await navigator.serial.requestPort();
    await serialPort.open({ baudRate: 115200 });

    serialWriter = serialPort.writable.getWriter();
    serialReadableStream = serialPort.readable.getReader();
    updateSerialUi(true);
    setSerialLog('Connected to ESP32 at 115200 baud.');
    readSerialLoop();
  } catch (error) {
    serialPort = null;
    serialWriter = null;
    serialReadableStream = null;
    setSerialLog(`Serial connection failed: ${error.message}`);
    updateSerialUi(false);
  }
}

async function disconnectSerial() {
  try {
    if (serialReader) {
      await serialReader.cancel();
      serialReader.releaseLock();
      serialReader = null;
    }
    if (serialWriter) {
      serialWriter.releaseLock();
      serialWriter = null;
    }
    if (serialPort) {
      await serialPort.close();
    }
  } catch (error) {
    appendSerialLog(`Disconnect error: ${error.message}`);
  } finally {
    serialPort = null;
    serialReadableStream = null;
    updateSerialUi(false);
    setSerialLog('Serial disconnected.');
  }
}

async function readSerialLoop() {
  if (!serialReadableStream) {
    return;
  }

  const decoder = new TextDecoder();
  let buffer = '';

  serialReader = serialReadableStream;
  try {
    while (serialPort && serialPort.readable) {
      const { value, done } = await serialReader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      lines.filter(Boolean).forEach((line) => appendSerialLog(`ESP32: ${line}`));
    }
  } catch (error) {
    appendSerialLog(`Read error: ${error.message}`);
  } finally {
    if (serialReader) {
      try {
        serialReader.releaseLock();
      } catch (error) {
        appendSerialLog(`Reader release error: ${error.message}`);
      }
      serialReader = null;
    }
  }
}

async function sendSerialCommand() {
  if (!serialWriter) {
    setSerialLog('Connect to the ESP32 first.');
    return;
  }

  const command = serialCommandInput.value.trim();
  if (!command) {
    return;
  }

  try {
    const encoder = new TextEncoder();
    await serialWriter.write(encoder.encode(`${command}\n`));
    appendSerialLog(`You: ${command}`);
    serialCommandInput.value = '';
  } catch (error) {
    appendSerialLog(`Send error: ${error.message}`);
  }
}

async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
    video.srcObject = stream;
    setStatus('Camera ready.');

    // Start overlay rendering loop when video plays
    video.addEventListener('play', () => {
      function loop() {
        if (video.paused || video.ended) return;
        drawOverlay();
        requestAnimationFrame(loop);
      }
      requestAnimationFrame(loop);
    });
    // ensure one draw immediately
    drawOverlay();
  } catch (error) {
    setStatus(`Camera error: ${error.message}`);
  }
}

function captureFace() {
  const canvas = document.getElementById('captureCanvas');
  const context = canvas.getContext('2d');
  canvas.width = video.videoWidth || 320;
  canvas.height = video.videoHeight || 240;
  // Draw the frame unmirrored into the capture canvas (we keep the preview mirrored)
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  try {
    detectColorsFromCanvas(canvas, currentFace);
    // Unmirror the detected face so the unfolded cube shows the correct left-right orientation
    if (cubeFaces[currentFace] && cubeFaces[currentFace].length === 16) {
      cubeFaces[currentFace] = unmirrorFaceArray(cubeFaces[currentFace]);
    }
    renderFaceGrid();
    setStatus(`Auto-detected colors for ${currentFace}.`);
  } catch (err) {
    setStatus(`Capture error: ${err.message}`);
  }
}

function unmirrorFaceArray(arr) {
  // arr is length 16 row-major; reverse each row to unmirror horizontally
  const out = new Array(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      out[r * 4 + c] = arr[r * 4 + (3 - c)];
    }
  }
  return out;
}

function drawOverlay() {
  if (!videoOverlay || !video) return;
  const canvas = videoOverlay;
  const ctx = canvas.getContext('2d');
  const ratio = window.devicePixelRatio || 1;
  const w = Math.max(2, Math.round(video.clientWidth));
  const h = Math.max(2, Math.round(video.clientHeight));
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  } else {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  // clear
  ctx.clearRect(0, 0, w, h);

  // compute centered square and grid
  const size = Math.min(w, h) * 0.65;
  const startX = (w - size) / 2;
  const startY = (h - size) / 2;

  // shaded outside
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 0, w, h);
  ctx.clearRect(startX, startY, size, size);

  // border
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(startX + 0.5, startY + 0.5, size - 1, size - 1);

  // grid lines (4x4)
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  const cell = size / 4;
  for (let i = 1; i < 4; i++) {
    const x = startX + i * cell;
    ctx.beginPath(); ctx.moveTo(x + 0.5, startY); ctx.lineTo(x + 0.5, startY + size); ctx.stroke();
    const y = startY + i * cell;
    ctx.beginPath(); ctx.moveTo(startX, y + 0.5); ctx.lineTo(startX + size, y + 0.5); ctx.stroke();
  }

  // center dot
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(w / 2, h / 2, 3, 0, Math.PI * 2); ctx.fill();
}

// --- Automatic color detection helpers ---
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return {
    r: parseInt(h.substring(0, 2), 16),
    g: parseInt(h.substring(2, 4), 16),
    b: parseInt(h.substring(4, 6), 16)
  };
}

function colorDistance(a, b) {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function nearestPaletteKey(rgb) {
  let best = null;
  let bestDist = Infinity;
  for (const key of Object.keys(colorMap)) {
    const paletteRgb = hexToRgb(colorMap[key]);
    const d = colorDistance(rgb, paletteRgb);
    if (d < bestDist) {
      bestDist = d;
      best = key;
    }
  }
  return best;
}

function detectColorsFromCanvas(canvas, face) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const size = Math.min(w, h) * 0.65; // region to inspect (centered square)
  const startX = Math.round((w - size) / 2);
  const startY = Math.round((h - size) / 2);
  const cell = size / 4;
  const detected = [];

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      // capture canvas is unmirrored; the preview/overlay is mirrored, so flip columns
      const sx = Math.round(startX + (3 - col) * cell);
      const sy = Math.round(startY + row * cell);
      const sw = Math.max(1, Math.round(cell));
      const sh = Math.max(1, Math.round(cell));
      const data = ctx.getImageData(sx, sy, sw, sh).data;
      let r = 0, g = 0, b = 0, count = 0;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
        count++;
      }
      if (count === 0) throw new Error('No image data available for detection.');
      const avg = { r: Math.round(r / count), g: Math.round(g / count), b: Math.round(b / count) };
      const key = nearestPaletteKey(avg) || 'U';
      detected.push(key);
    }
  }

  if (detected.length !== 16) throw new Error('Detection failed');
  cubeFaces[face] = detected;
}
// --- end detection helpers ---

// --- Color calibration flow ---
let calibrating = false;
function rgbToHex(rgb) {
  const toHex = (v) => v.toString(16).padStart(2, '0');
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

async function startCalibration() {
  if (!videoOverlay) {
    setStatus('Calibration not available (no overlay).');
    return;
  }
  calibrating = true;
  const facesOrder = ['U','R','F','D','L','B'];
  let idx = 0;

  if (videoOverlay) {
    videoOverlay.style.pointerEvents = 'auto';
    videoOverlay.style.cursor = 'crosshair';
  }

  setStatus(`Calibration: click the color for face ${facesOrder[idx]} (1/${facesOrder.length}).`);

  const canvas = document.getElementById('captureCanvas');

  const onClick = async (ev) => {
    if (!calibrating) return;
    // draw the current video frame unmirrored into the capture canvas
    const ctx = canvas.getContext('2d');
    canvas.width = video.videoWidth || 320;
    canvas.height = video.videoHeight || 240;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const rect = videoOverlay.getBoundingClientRect();
    const cssX = ev.clientX - rect.left;
    const cssY = ev.clientY - rect.top;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    // overlay and preview are mirrored; map click X to unmirrored canvas X
    const x = Math.round((rect.width - cssX) * scaleX);
    const y = Math.round(cssY * scaleY);

    const sampleSize = 8;
    const sx = Math.max(0, x - Math.floor(sampleSize / 2));
    const sy = Math.max(0, y - Math.floor(sampleSize / 2));
    const sw = Math.min(sampleSize, canvas.width - sx);
    const sh = Math.min(sampleSize, canvas.height - sy);
    try {
      const data = ctx.getImageData(sx, sy, sw, sh).data;
      let r = 0, g = 0, b = 0, count = 0;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i]; g += data[i + 1]; b += data[i + 2]; count++;
      }
      if (count === 0) throw new Error('No sample data');
      const avg = { r: Math.round(r / count), g: Math.round(g / count), b: Math.round(b / count) };
      const hex = rgbToHex(avg);
      const face = facesOrder[idx];
      colorMap[face] = hex;
      renderPalette();
      renderFaceGrid();
      idx++;
      if (idx >= facesOrder.length) {
        setStatus(`Calibrated ${face} => ${hex}. All faces calibrated.`);
        stopCalibration();
      } else {
        setStatus(`Calibrated ${face} => ${hex}. Click color for ${facesOrder[idx]} (${idx + 1}/${facesOrder.length}).`);
      }
    } catch (err) {
      setStatus(`Sampling error: ${err.message}`);
    }
  };

  videoOverlay.addEventListener('click', onClick);

  // store cancel function on overlay for stopCalibration to remove
  videoOverlay._calOnClick = onClick;
}

function stopCalibration() {
  calibrating = false;
  if (videoOverlay && videoOverlay._calOnClick) {
    videoOverlay.removeEventListener('click', videoOverlay._calOnClick);
    delete videoOverlay._calOnClick;
  }
  if (videoOverlay) {
    videoOverlay.style.pointerEvents = 'none';
    videoOverlay.style.cursor = 'default';
  }
  setStatus('Calibration complete.');
}

calibrateButton.addEventListener('click', () => {
  if (calibrating) {
    stopCalibration();
  } else {
    startCalibration();
  }
});
// --- end calibration flow ---

async function solveCube() {
  const payload = {
    facelets: getFaceletString(),
    source: 'cube-solver-webapp'
  };

  // Basic client-side validation
  const facelets = (payload.facelets || '').trim();
  if (!facelets) {
    solverOutput.textContent = 'Facelet string is empty. Build the cube first.';
    return;
  }
  if (facelets.length !== 96) {
    solverOutput.textContent = `Facelet string length is ${facelets.length} (expected 96).`;
    return;
  }

  solverOutput.textContent = `Sending request to ${solverApiUrl}...`;
  console.log('Solver payload:', payload);

  try {
    const response = await fetch(solverApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      mode: 'cors'
    });

    let result = null;
    let bodyText = null;
    try {
      result = await response.json();
    } catch (e) {
      bodyText = await response.text();
    }

    if (!response.ok) {
      const errMsg = result && result.error ? result.error : bodyText || `Request failed with status ${response.status}.`;
      solverOutput.textContent = errMsg;
      console.error('Solver error response:', response.status, bodyText, result);
      return;
    }

    const sol = (result.solution || '').trim();
    if (!sol) {
      solverOutput.textContent = 'No solution returned.';
      return;
    }

    // Run the MoveConverter on the returned solution and display both
    let converted = '';
    try {
      converted = processMoves(sol);
    } catch (e) {
      converted = `Conversion error: ${e.message}`;
    }

    solverOutput.textContent = `Original: ${sol}\nConverted: ${converted}`;
  } catch (error) {
    solverOutput.textContent = `Request failed: ${error.message}`;
  }
}

document.getElementById('startCamera').addEventListener('click', startCamera);
document.getElementById('captureFace').addEventListener('click', captureFace);
document.getElementById('solveButton').addEventListener('click', solveCube);
connectSerialButton.addEventListener('click', connectSerial);
sendSerialButton.addEventListener('click', sendSerialCommand);
serialCommandInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    sendSerialCommand();
  }
});

if ('serial' in navigator) {
  navigator.serial.addEventListener('disconnect', () => {
    disconnectSerial();
  });
}

renderFaceGrid();
// facelet textarea removed; facelet string computed on demand via getFaceletString()
updateSerialUi(false);
renderPalette();
