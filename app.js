const faceSelect = document.getElementById('faceSelect');
const faceGrid = document.getElementById('faceGrid');
const faceletInput = document.getElementById('faceletInput');
const solverOutput = document.getElementById('solverOutput');
const status = document.getElementById('status');
const video = document.getElementById('video');
const solverApiUrl = 'http://127.0.0.1:8081/api/solve';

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

function renderFaceGrid() {
  faceGrid.innerHTML = '';
  cubeFaces[currentFace].forEach((value, index) => {
    const button = document.createElement('button');
    button.className = 'face-cell';
    button.style.background = colorMap[value];
    button.title = `${currentFace}${index + 1}`;
    button.addEventListener('click', () => {
      const nextIndex = (colorPalette.indexOf(value) + 1) % colorPalette.length;
      cubeFaces[currentFace][index] = colorPalette[nextIndex];
      renderFaceGrid();
      updateFaceletString();
    });
    faceGrid.appendChild(button);
  });
}

function updateFaceletString() {
  const orderedFaces = ['U', 'R', 'F', 'D', 'L', 'B'];
  const flat = orderedFaces.map((face) => cubeFaces[face].join('')).join('');
  faceletInput.value = flat;
}

faceSelect.addEventListener('change', (event) => {
  currentFace = event.target.value;
  renderFaceGrid();
});

function setStatus(message) {
  status.textContent = message;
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

renderFaceGrid();
updateFaceletString();
