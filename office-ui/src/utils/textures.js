import * as THREE from 'three';

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

export function createHardwoodTexture() {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#cfa376';
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 32;
  const tones = ['#d2a77b', '#c99b6d', '#d8b087', '#c49466', '#cfa275'];

  for (let row = 0; row < 512 / plankH; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 96 + ((row * 37) % 60);
    let x = -offset;
    let idx = row;
    while (x < 512) {
      const w = 160 + ((idx * 53) % 80);
      ctx.fillStyle = tones[(row + idx) % tones.length];
      ctx.fillRect(x, y, w, plankH);

      // Subtle wood grain lines
      ctx.strokeStyle = 'rgba(116, 74, 38, 0.11)';
      ctx.lineWidth = 1;
      for (let g = 4; g < plankH; g += 6) {
        ctx.beginPath();
        ctx.moveTo(x + 2, y + g);
        ctx.bezierCurveTo(x + w * 0.3, y + g + 1.5, x + w * 0.7, y + g - 1.2, x + w - 2, y + g);
        ctx.stroke();
      }

      // Plank seams
      ctx.strokeStyle = 'rgba(98, 63, 33, 0.28)';
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, plankH - 1);
      x += w;
      idx++;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createConcreteTexture() {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#dad3c8';
  ctx.fillRect(0, 0, 512, 512);

  // Soft architectural mottling
  for (let i = 0; i < 480; i++) {
    const x = (i * 97) % 512;
    const y = (i * 193) % 512;
    const r = 10 + (i % 26);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 252, 246, 0.09)' : 'rgba(130, 118, 104, 0.06)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle tile joints
  ctx.strokeStyle = 'rgba(128, 118, 106, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createKanbanTexture() {
  const canvas = makeCanvas(768, 384);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fbf8f2';
  ctx.fillRect(0, 0, 768, 384);

  // Header strip
  ctx.fillStyle = '#2d241e';
  ctx.fillRect(0, 0, 768, 56);
  ctx.fillStyle = '#f8f2e9';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('SIMMER & CUT — PRODUCTION PIPELINE', 24, 36);

  const cols = [
    { name: 'IDEAS', color: '#e6b85c', notes: ['RM8 Pasta', '15m Stir Fry', 'Day 1 Story'] },
    { name: 'CUTTING', color: '#d87a56', notes: ['Honey Garlic', '0.5s Sizzle'] },
    { name: 'RENDER', color: '#5c8fc4', notes: ['1080x1920', 'ASMR -20dB'] },
    { name: 'POSTED', color: '#6ba07d', notes: ['Crispy Egg', 'Save 4.8%', 'Playbook +'] },
  ];

  const colW = 176;
  cols.forEach((col, i) => {
    const x = 18 + i * (colW + 10);
    ctx.fillStyle = '#f2ece2';
    ctx.fillRect(x, 72, colW, 294);

    ctx.fillStyle = col.color;
    ctx.fillRect(x, 72, colW, 8);

    ctx.fillStyle = '#4c3e34';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(col.name, x + 12, 102);

    col.notes.forEach((txt, n) => {
      const ny = 120 + n * 76;
      ctx.fillStyle = col.color;
      ctx.globalAlpha = 0.24;
      ctx.fillRect(x + 12, ny, colW - 24, 62);
      ctx.globalAlpha = 1;

      ctx.fillStyle = col.color;
      ctx.fillRect(x + 12, ny, 6, 62);

      ctx.fillStyle = '#2a211b';
      ctx.font = '600 15px sans-serif';
      ctx.fillText(txt, x + 26, ny + 36);
    });
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createArtPrintTexture(variant = 'bowl') {
  const canvas = makeCanvas(256, 320);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f7efe3';
  ctx.fillRect(0, 0, 256, 320);

  if (variant === 'bowl') {
    // Terracotta arch + minimalist ceramic bowl
    ctx.fillStyle = '#e7c8aa';
    ctx.beginPath();
    ctx.arc(128, 130, 82, Math.PI, 0);
    ctx.lineTo(210, 240);
    ctx.lineTo(46, 240);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#c86442';
    ctx.beginPath();
    ctx.arc(128, 178, 54, 0, Math.PI);
    ctx.closePath();
    ctx.fill();

    // Steam curves
    ctx.strokeStyle = '#3b2e26';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    [104, 128, 152].forEach((sx) => {
      ctx.beginPath();
      ctx.moveTo(sx, 160);
      ctx.quadraticCurveTo(sx - 10, 138, sx, 118);
      ctx.stroke();
    });
  } else {
    // Botanical olive & herb geometric print
    ctx.fillStyle = '#d9e0d3';
    ctx.fillRect(28, 28, 200, 224);

    ctx.strokeStyle = '#476b54';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(128, 232);
    ctx.quadraticCurveTo(118, 140, 144, 62);
    ctx.stroke();

    ctx.fillStyle = '#5c8a6d';
    [
      [104, 175, -0.6],
      [152, 152, 0.5],
      [108, 122, -0.5],
      [154, 96, 0.5],
    ].forEach(([lx, ly, rot]) => {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  ctx.fillStyle = '#6f5f52';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(variant === 'bowl' ? 'SIMMER · 01' : 'HERB · 02', 128, 290);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createScreenTexture(kind = 'timeline') {
  const canvas = makeCanvas(512, 256);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1b1d24';
  ctx.fillRect(0, 0, 512, 256);

  if (kind === 'timeline') {
    // Preview viewport + colorful NLE tracks
    ctx.fillStyle = '#2d241f';
    ctx.fillRect(18, 16, 220, 118);
    ctx.fillStyle = '#e59254';
    ctx.beginPath();
    ctx.arc(128, 76, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8d29c';
    ctx.beginPath();
    ctx.arc(118, 68, 14, 0, Math.PI * 2);
    ctx.fill();

    // Waveform / scope panel
    ctx.fillStyle = '#242834';
    ctx.fillRect(252, 16, 242, 118);
    ctx.fillStyle = '#60a5fa';
    for (let i = 0; i < 34; i++) {
      const h = 14 + Math.abs(Math.sin(i * 0.7)) * 72;
      ctx.fillRect(262 + i * 6.6, 122 - h, 4, h);
    }

    // Track bars
    const trackColors = ['#d97757', '#60a5fa', '#5cb88a', '#e8b959'];
    trackColors.forEach((col, row) => {
      const y = 148 + row * 23;
      ctx.fillStyle = '#272b36';
      ctx.fillRect(18, y, 476, 16);
      ctx.fillStyle = col;
      ctx.fillRect(28 + row * 24, y + 2, 140, 12);
      ctx.fillRect(186 + row * 12, y + 2, 165, 12);
      ctx.fillRect(370, y + 2, 92, 12);
    });

    // Playhead
    ctx.fillStyle = '#ff6b4a';
    ctx.fillRect(216, 142, 3, 102);
  } else if (kind === 'analytics') {
    ctx.fillStyle = '#222731';
    ctx.fillRect(16, 16, 480, 224);
    const bars = [45, 72, 66, 98, 124, 152, 138, 174];
    bars.forEach((h, i) => {
      ctx.fillStyle = i >= 6 ? '#6bbf8e' : '#5889c4';
      ctx.fillRect(42 + i * 54, 212 - h, 32, h);
    });
    ctx.fillStyle = '#f2ede4';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('SAVE RATE +38%  ·  REELS INSIGHTS', 32, 46);
  } else if (kind === 'cover') {
    ctx.fillStyle = '#2b221c';
    ctx.fillRect(0, 0, 512, 256);
    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, '#d97548');
    grad.addColorStop(1, '#5b2f21');
    ctx.fillStyle = grad;
    ctx.fillRect(160, 16, 192, 224);
    ctx.fillStyle = '#fff9f0';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RM8 PASTA', 256, 122);
    ctx.fillStyle = '#f7d186';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('15 MIN DINNER', 256, 154);
  } else {
    // Screening room preview
    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, '#3a2a21');
    grad.addColorStop(1, '#1e1918');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#e59c56';
    ctx.beginPath();
    ctx.arc(256, 118, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c85a38';
    ctx.beginPath();
    ctx.arc(256, 118, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f6e7c8';
    ctx.fillRect(40, 208, 432, 12);
    ctx.fillStyle = '#e87c4b';
    ctx.fillRect(40, 208, 185, 12);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
