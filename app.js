const faceGrid = document.getElementById('faceGrid');
const solverOutput = document.getElementById('solverOutput');
const status = document.getElementById('status');
const video = document.getElementById('video');
const solverApiUrl = 'http://127.0.0.1:8081/api/solve';
const connectSerialButton = document.getElementById('connectSerial');
const sendSerialButton = document.getElementById('sendSerial');
const serialCommandInput = document.getElementById('serialCommand');
const serialLog = document.getElementById('serialLog');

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
  } catch (error) {
    setStatus(`Camera error: ${error.message}`);
  }
}

function captureFace() {
  const canvas = document.getElementById('captureCanvas');
  const context = canvas.getContext('2d');
  canvas.width = video.videoWidth || 320;
  canvas.height = video.videoHeight || 240;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  setStatus(`Captured a frame for ${currentFace}.`);
}

async function solveCube() {
  const payload = {
    facelets: getFaceletString(),
    source: 'cube-solver-webapp'
  };

  solverOutput.textContent = `Sending request to ${solverApiUrl}...`;

  try {
    const response = await fetch(solverApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      mode: 'cors'
    });

    const result = await response.json();
    if (!response.ok) {
      solverOutput.textContent = result.error || `Request failed with status ${response.status}.`;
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
