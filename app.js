const faceGrid = document.getElementById('faceGrid');
const faceletInput = document.getElementById('faceletInput');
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

const cubeFaces = {
  U: Array(16).fill('U'),
  R: Array(16).fill('R'),
  F: Array(16).fill('F'),
  D: Array(16).fill('D'),
  L: Array(16).fill('L'),
  B: Array(16).fill('B')
};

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
      updateFaceletString();
    });
    button.addEventListener('pointerenter', () => {
      if (!isPainting) return;
      cubeFaces[currentFace][index] = currentPaint;
      renderFaceGrid();
      updateFaceletString();
    });
    faceGrid.appendChild(button);
  });
  renderCubeNet();
}

// Stop painting when pointer released anywhere
window.addEventListener('pointerup', () => { isPainting = false; });

function updateFaceletString() {
  const orderedFaces = ['U', 'R', 'F', 'D', 'L', 'B'];
  const flat = orderedFaces.map((face) => cubeFaces[face].join('')).join('');
  faceletInput.value = flat;
}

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
    facelets: faceletInput.value.trim(),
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

    solverOutput.textContent = result.solution || 'No solution returned.';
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
updateFaceletString();
updateSerialUi(false);
renderPalette();
