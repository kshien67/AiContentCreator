/**
 * Hybrid Gather.town 2D Top-Down Pixel-Art Studio Map (44 x 28 tiles @ 32px = 1408 x 896).
 * Blends Image 1 (warm hardwood open office, dark diamond-carpet department pods, checkered
 * coffee lounge, pink cherry blossom tree, Mondrian art, bookshelves, ping-pong & foosball)
 * with Image 2 (hex-tile Briefing Boardroom with glowing holographic center table + lush
 * outdoor grass & sparkling blue river courtyard nook with arrow signpost).
 */
import { MAP_COLS, MAP_ROWS, TILE_SIZE } from '../studioData.js';

export const DEPARTMENT_BANNERS = [
  { label: 'Meeting room: Screening', tx: 5.5, ty: 1.1 },
  { label: 'RESEARCH & DIRECTION', tx: 9.5, ty: 3.65, agentIds: ['elena', 'marcus'] },
  { label: 'COFFEE CAFE', tx: 21.0, ty: 3.65 },
  { label: 'EDITING BAY', tx: 34.0, ty: 3.65, agentIds: ['devon'] },
  { label: 'DESIGN & SOCIAL OPS', tx: 19.0, ty: 15.65, agentIds: ['chloe', 'maya'] },
  { label: 'BRIEFING BOARDROOM', tx: 33.5, ty: 14.55 },
];

// Blocked rectangular tile regions [x0, y0, x1, y1] (inclusive) so WASD / click-to-walk feels solid
const SOLID_RECTS = [
  [0, 0, 43, 2],    // Back architectural studio wall & counters
  [4, 5, 14, 6],    // Research & Direction upper desk row
  [4, 9, 8, 10],    // Research lower teammate desks
  [12, 9, 14, 10],  // Pastry side table
  [28, 5, 39, 6],   // Editing Bay upper desk row
  [28, 9, 39, 10],  // Editing Bay lower desk row
  [20, 4, 24, 5],   // Cafe top leather sofa
  [16, 12, 18, 14], // Pink Cherry Blossom Tree trunk
  [20, 13, 22, 14], // Vine trellis divider
  [14, 17, 24, 18], // Design & Social Ops upper desk row
  [14, 22, 24, 23], // Design & Social Ops lower desk row
  [31, 18, 36, 21], // Boardroom central conference table
  [40, 16, 41, 19], // Green Ping-Pong Table
  [40, 22, 41, 24], // Foosball Table
  [1, 18, 10, 19],  // River channel (except stepping-stone bridge at x=5..6!)
];

export function isTileWalkable(tx, ty) {
  if (tx < 1 || tx >= MAP_COLS - 1 || ty < 3 || ty >= MAP_ROWS - 1) return false;
  // Stepping-stone bridge across the outdoor river
  if ((tx === 5 || tx === 6) && (ty === 18 || ty === 19)) return true;
  for (const [x0, y0, x1, y1] of SOLID_RECTS) {
    if (tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1) return false;
  }
  return true;
}

let cachedBaseCanvas = null;

export function getStaticMapCanvas() {
  if (cachedBaseCanvas) return cachedBaseCanvas;
  const canvas = document.createElement('canvas');
  canvas.width = MAP_COLS * TILE_SIZE;
  canvas.height = MAP_ROWS * TILE_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  drawBaseArchitecture(ctx);
  cachedBaseCanvas = canvas;
  return canvas;
}

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawCarpetPod(ctx, tx, ty, tw, th) {
  const x = tx * TILE_SIZE;
  const y = ty * TILE_SIZE;
  const w = tw * TILE_SIZE;
  const h = th * TILE_SIZE;

  // Outer trim
  rect(ctx, x - 2, y - 2, w + 4, h + 4, '#2c3444');
  rect(ctx, x, y, w, h, '#3c475c');

  // Gather-style argyle/diamond pixel weave
  for (let py = y + 4; py < y + h - 6; py += 16) {
    for (let px = x + 4; px < x + w - 6; px += 16) {
      rect(ctx, px + 4, py, 4, 4, '#47556e');
      rect(ctx, px, py + 4, 4, 4, '#47556e');
      rect(ctx, px + 8, py + 4, 4, 4, '#47556e');
      rect(ctx, px + 4, py + 8, 4, 4, '#47556e');
      rect(ctx, px + 4, py + 4, 4, 4, '#333d50');
    }
  }
}

function drawPixelDesk(ctx, tx, ty, wTiles = 3, variant = 'oak', hasDualMonitor = true, chairColor = '#32384a') {
  const x = tx * TILE_SIZE;
  const y = ty * TILE_SIZE;
  const w = wTiles * TILE_SIZE - 4;

  const palette =
    variant === 'white'
      ? { top: '#edeef4', front: '#c2c6d6', leg: '#5a6075' }
      : variant === 'terracotta'
      ? { top: '#c98059', front: '#9c5c3c', leg: '#47332b' }
      : variant === 'dark'
      ? { top: '#575e70', front: '#3d4252', leg: '#232630' }
      : { top: '#cfa375', front: '#a1774d', leg: '#4f3a28' };

  // Drop shadow
  rect(ctx, x + 2, y + 10, w, 34, 'rgba(15, 16, 26, 0.28)');
  // Desk legs
  rect(ctx, x + 4, y + 32, 6, 12, palette.leg);
  rect(ctx, x + w - 10, y + 32, 6, 12, palette.leg);
  // Front skirt (3/4 RPG depth!)
  rect(ctx, x, y + 24, w, 12, '#1d202b');
  rect(ctx, x + 2, y + 25, w - 4, 9, palette.front);
  // Tabletop
  rect(ctx, x, y + 4, w, 21, '#1d202b');
  rect(ctx, x + 2, y + 6, w - 4, 17, palette.top);

  if (hasDualMonitor) {
    // Angled left & right pixel monitors
    const mx = x + Math.round(w * 0.5);
    rect(ctx, mx - 24, y - 4, 21, 15, '#1b1e29');
    rect(ctx, mx - 22, y - 2, 17, 11, '#5899e2');
    rect(ctx, mx + 2, y - 4, 21, 15, '#1b1e29');
    rect(ctx, mx + 4, y - 2, 17, 11, '#6ab3f7');
    // Keyboard & mouse
    rect(ctx, mx - 10, y + 14, 18, 5, '#2b3040');
    rect(ctx, mx + 12, y + 15, 4, 5, '#2b3040');
  }

  // Pixel office chair below desk
  const cx = x + Math.round(w * 0.5) - 10;
  const cy = y + 42;
  rect(ctx, cx + 2, cy + 12, 16, 6, 'rgba(15, 16, 26, 0.28)');
  rect(ctx, cx, cy, 20, 15, '#1a1d28');
  rect(ctx, cx + 2, cy + 2, 16, 11, chairColor);
}

function drawTopiaryPlant(ctx, px, py, potColor = '#c47451', leafColor = '#56ab52') {
  rect(ctx, px - 9, py + 12, 18, 5, 'rgba(0,0,0,0.24)');
  // Pot
  rect(ctx, px - 7, py + 4, 14, 11, '#231f20');
  rect(ctx, px - 5, py + 5, 10, 9, potColor);
  // Stem
  rect(ctx, px - 2, py - 2, 4, 7, '#6b4c35');
  // Round lush pixel bush
  rect(ctx, px - 11, py - 18, 22, 17, '#274d28');
  rect(ctx, px - 9, py - 16, 18, 13, leafColor);
  rect(ctx, px - 6, py - 14, 8, 6, '#7bd46c');
}

function drawCherryBlossomTree(ctx, cx, cy) {
  // Trunk & shadow
  rect(ctx, cx - 28, cy + 20, 56, 16, 'rgba(18, 16, 26, 0.3)');
  rect(ctx, cx - 9, cy - 4, 18, 30, '#4d3328');
  rect(ctx, cx - 6, cy - 4, 10, 28, '#6e493a');

  // Layered fluffy pink pixel canopy (Image 1 centerpiece!)
  const blobs = [
    [0, -34, 76, 40, '#c84b7c'],
    [0, -38, 70, 36, '#ea6c9e'],
    [-16, -28, 36, 26, '#f78bb6'],
    [18, -28, 34, 26, '#f78bb6'],
    [0, -46, 48, 24, '#ffa8cc'],
    [-10, -40, 22, 14, '#ffc4dd'],
  ];
  for (const [bx, by, bw, bh, col] of blobs) {
    rect(ctx, cx + bx - bw / 2, cy + by - bh / 2, bw, bh, col);
  }
}

function drawBaseArchitecture(ctx) {
  const W = MAP_COLS * TILE_SIZE;
  const H = MAP_ROWS * TILE_SIZE;

  // ================= 1. MAIN WARM HARDWOOD PLANK FLOOR (IMAGE 1 PALETTE) =================
  rect(ctx, 0, 0, W, H, '#7f7069');
  for (let y = 0; y < H; y += 16) {
    rect(ctx, 0, y, W, 1, '#6f6059');
    const shift = (y / 16) % 2 === 0 ? 0 : 48;
    for (let x = shift; x < W; x += 96) {
      rect(ctx, x, y, 1, 16, '#6b5c55');
      rect(ctx, x + 4, y + 4, 38, 2, 'rgba(255, 238, 224, 0.04)');
    }
  }

  // ================= 2. BACK ARCHITECTURAL STUDIO WALL (IMAGE 1 TOP EDGE) =================
  // Upper hallway floor glimpse at y = 0
  rect(ctx, 0, 0, W, TILE_SIZE, '#545868');
  // Main dark charcoal studio back wall (y = 1..2.6)
  rect(ctx, 0, 24, W, 64, '#2f3342');
  rect(ctx, 0, 84, W, 8, '#1e212b');
  // Hallway doorway opening in back wall (like Image 1!)
  rect(ctx, 9 * TILE_SIZE, 0, 2.5 * TILE_SIZE, 92, '#c8c3cc');
  for (let hy = 0; hy < 92; hy += 8) {
    rect(ctx, 9 * TILE_SIZE, hy, 2.5 * TILE_SIZE, 1, '#b5afba');
  }

  // Left Back Alcove: Blueprint chart + Watermachine + Blue Folders
  rect(ctx, 32, 34, 34, 40, '#e8ecf5');
  rect(ctx, 36, 38, 26, 32, '#8b9bb8');
  rect(ctx, 82, 36, 36, 48, '#7a9cc6');
  rect(ctx, 86, 40, 28, 22, '#62c4ff');
  // Blue ring binders
  rect(ctx, 130, 56, 8, 22, '#2d7ff9');
  rect(ctx, 140, 56, 8, 22, '#18bfff');
  rect(ctx, 150, 56, 8, 22, '#3b4d7a');

  // Mondrian Red/Yellow/Blue Geometric Pixel Painting (exact prop from Image 1!)
  const mx = 13.5 * TILE_SIZE;
  rect(ctx, mx, 34, 46, 38, '#181a22');
  rect(ctx, mx + 3, 37, 18, 16, '#e63946');
  rect(ctx, mx + 23, 37, 20, 10, '#f4f5f8');
  rect(ctx, mx + 23, 49, 20, 20, '#ffb703');
  rect(ctx, mx + 3, 55, 18, 14, '#2a6fdb');

  // Office Watercooler & Kitchenette Stove Counter (exact Image 1 back-center!)
  rect(ctx, 16 * TILE_SIZE, 38, 22, 48, '#d9e2ec');
  rect(ctx, 16 * TILE_SIZE + 3, 24, 16, 18, '#5bc0ff');
  rect(ctx, 17 * TILE_SIZE, 54, 72, 34, '#e6e8f0');
  rect(ctx, 17 * TILE_SIZE + 4, 50, 64, 8, '#7b4b94'); // purple induction top
  drawTopiaryPlant(ctx, 12.4 * TILE_SIZE, 74);
  drawTopiaryPlant(ctx, 20.2 * TILE_SIZE, 74);

  // Right-Back Wall: Framed Art, Tall Bookcase, Kanban Whiteboard & Cubby Shelf
  rect(ctx, 27.5 * TILE_SIZE, 32, 40, 40, '#d89b5a');
  rect(ctx, 27.5 * TILE_SIZE + 4, 36, 32, 32, '#3b6998');
  // Bookcase
  rect(ctx, 30 * TILE_SIZE, 28, 36, 60, '#5e4332');
  ['#f25c54', '#f7b267', '#4ad991', '#58a6ff'].forEach((bc, r) => {
    rect(ctx, 30 * TILE_SIZE + 4, 34 + r * 13, 28, 9, bc);
  });
  // Wall Kanban Whiteboard
  const kx = 33.5 * TILE_SIZE;
  rect(ctx, kx, 32, 82, 44, '#5c6478');
  rect(ctx, kx + 3, 35, 76, 38, '#f8fafc');
  ['#f59e0b', '#ec4899', '#3b82f6', '#10b981'].forEach((sc, i) => {
    rect(ctx, kx + 8 + i * 18, 40, 14, 10, sc);
    rect(ctx, kx + 8 + i * 18, 54, 14, 10, sc);
  });
  // Far-right white cubby shelf
  rect(ctx, 40.5 * TILE_SIZE, 36, 74, 48, '#e5eaf3');
  for (let cx = 0; cx < 3; cx++) {
    for (let cy = 0; cy < 2; cy++) {
      rect(ctx, 40.5 * TILE_SIZE + 6 + cx * 23, 42 + cy * 20, 18, 14, '#7d92b3');
    }
  }

  // ================= 3. CHECKERED COFFEE CAFE LOUNGE (CENTER, IMAGE 1) =================
  const cafeX = 17 * TILE_SIZE;
  const cafeY = 4 * TILE_SIZE;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 9; c++) {
      rect(
        ctx,
        cafeX + c * TILE_SIZE,
        cafeY + r * TILE_SIZE,
        TILE_SIZE,
        TILE_SIZE,
        (r + c) % 2 === 0 ? '#91939c' : '#6c6e78'
      );
    }
  }
  // Cognac leather couch at top of cafe
  const sofaX = 20.2 * TILE_SIZE;
  const sofaY = 4.2 * TILE_SIZE;
  rect(ctx, sofaX, sofaY, 118, 38, '#2b1b12');
  rect(ctx, sofaX + 3, sofaY + 3, 112, 32, '#b0673c');
  rect(ctx, sofaX + 6, sofaY + 14, 106, 18, '#c7794b');
  for (let s = 1; s < 4; s++) {
    rect(ctx, sofaX + s * 28, sofaY + 6, 2, 26, '#874b28');
  }
  // Round wooden cafe tables + chairs
  [
    [18.6, 5.4],
    [22.3, 6.8],
    [18.8, 9.4],
    [22.6, 9.8],
  ].forEach(([tx, ty]) => {
    const px = tx * TILE_SIZE;
    const py = ty * TILE_SIZE;
    // Side cafe armchairs
    rect(ctx, px - 28, py - 6, 16, 18, '#9e633b');
    rect(ctx, px + 14, py - 6, 16, 18, '#9e633b');
    // Round table
    rect(ctx, px - 15, py - 13, 30, 26, '#4a3020');
    rect(ctx, px - 13, py - 11, 26, 20, '#ba7c4f');
    // Coffee cups
    rect(ctx, px - 6, py - 5, 5, 5, '#ffffff');
    rect(ctx, px + 3, py - 2, 5, 5, '#ffd166');
  });

  // ================= 4. POD 1: RESEARCH & DIRECTION (TOP-LEFT, IMAGE 1) =================
  drawCarpetPod(ctx, 3, 4, 13, 8);
  // Upper row of 4 desks (Elena at [7,7], Marcus at [12,7])
  drawPixelDesk(ctx, 3.4, 4.8, 2.8, 'white', false);
  // Golden pixel parcel on far-left desk (Image 1 Easter egg!)
  rect(ctx, 3.6 * TILE_SIZE, 5.1 * TILE_SIZE, 28, 32, '#e09f3e');
  rect(ctx, 3.6 * TILE_SIZE + 12, 5.1 * TILE_SIZE, 4, 32, '#fff3b0');

  drawPixelDesk(ctx, 6.3, 4.8, 2.8, 'oak', true, '#2d4263');   // Elena's Research Desk
  drawPixelDesk(ctx, 9.2, 4.8, 2.8, 'oak', true, '#3b3532');
  drawPixelDesk(ctx, 12.1, 4.8, 2.8, 'dark', true, '#2d3142'); // Marcus's Direction Desk

  // Lower row teammate desks + yellow cozy couch + snack table (Image 1!)
  drawPixelDesk(ctx, 3.4, 8.8, 2.6, 'oak', true);
  drawPixelDesk(ctx, 6.2, 8.8, 2.6, 'white', true);
  // Bright yellow Gather couch
  const ysX = 9.2 * TILE_SIZE;
  const ysY = 9.6 * TILE_SIZE;
  rect(ctx, ysX, ysY, 76, 36, '#332914');
  rect(ctx, ysX + 3, ysY + 3, 70, 30, '#f4b942');
  rect(ctx, ysX + 10, ysY + 10, 56, 16, '#ffd166');
  // Pastry/snack table
  rect(ctx, 12.3 * TILE_SIZE, 9.1 * TILE_SIZE, 74, 28, '#e8ecf4');
  rect(ctx, 12.6 * TILE_SIZE, 9.2 * TILE_SIZE, 16, 12, '#f59e0b');
  rect(ctx, 13.4 * TILE_SIZE, 9.2 * TILE_SIZE, 18, 12, '#ec4899');
  drawTopiaryPlant(ctx, 11.8 * TILE_SIZE, 8.9 * TILE_SIZE);

  // ================= 5. POD 2: EDITING BAY (TOP-RIGHT, IMAGE 1) =================
  drawCarpetPod(ctx, 27, 4, 14, 8);
  drawPixelDesk(ctx, 27.4, 4.8, 3.1, 'oak', true);
  drawPixelDesk(ctx, 30.7, 4.8, 3.2, 'dark', true, '#3c465c'); // Devon's Dual-Ultrawide Rig
  drawPixelDesk(ctx, 34.1, 4.8, 3.1, 'white', true);
  drawPixelDesk(ctx, 37.4, 4.8, 3.0, 'white', false);

  drawPixelDesk(ctx, 27.4, 8.8, 3.1, 'white', true);
  drawPixelDesk(ctx, 30.7, 8.8, 3.1, 'white', false);
  drawPixelDesk(ctx, 34.1, 8.8, 3.1, 'white', false);
  drawPixelDesk(ctx, 37.4, 8.8, 3.0, 'oak', true);
  drawTopiaryPlant(ctx, 27.6 * TILE_SIZE, 9.8 * TILE_SIZE);
  drawTopiaryPlant(ctx, 37.1 * TILE_SIZE, 8.7 * TILE_SIZE);

  // ================= 6. POD 3: DESIGN & SOCIAL OPS + CHERRY BLOSSOM (BOTTOM-CENTER) =================
  drawCarpetPod(ctx, 13, 16, 13, 9);
  // Vine trellis behind pod
  rect(ctx, 20 * TILE_SIZE, 13.1 * TILE_SIZE, 62, 54, '#8c5a3c');
  for (let vx = 6; vx < 56; vx += 14) {
    rect(ctx, 20 * TILE_SIZE + vx, 13.3 * TILE_SIZE, 8, 42, '#4ea854');
  }

  drawPixelDesk(ctx, 13.5, 16.8, 3.6, 'white', true);
  drawPixelDesk(ctx, 17.4, 16.8, 3.8, 'terracotta', true, '#e0569c'); // Chloe's Design Studio (with pink chair!)
  drawPixelDesk(ctx, 21.5, 16.8, 3.8, 'oak', true, '#3e8a6b');        // Maya's Social Ops Desk

  // Lower creative props: Whiteboard easel, 3-panel folding screen, drafting desk (exact Image 1!)
  rect(ctx, 13.6 * TILE_SIZE, 21.3 * TILE_SIZE, 56, 36, '#f4f6fb');
  // 3-panel wooden folding moodboard screen
  rect(ctx, 17.4 * TILE_SIZE, 21.1 * TILE_SIZE, 64, 34, '#d9ad7c');
  rect(ctx, 17.4 * TILE_SIZE + 20, 21.1 * TILE_SIZE, 2, 34, '#7a5230');
  rect(ctx, 17.4 * TILE_SIZE + 42, 21.1 * TILE_SIZE, 2, 34, '#7a5230');
  drawPixelDesk(ctx, 21.4, 21.6, 3.8, 'oak', true);
  drawTopiaryPlant(ctx, 24.9 * TILE_SIZE, 16.7 * TILE_SIZE);

  // Iconic Pink Cherry Blossom Tree overhanging Design Pod
  drawCherryBlossomTree(ctx, 17.2 * TILE_SIZE, 14.3 * TILE_SIZE);

  // ================= 7. OUTDOOR ZEN GARDEN & SPARKLING RIVER NOOK (BOTTOM-LEFT, IMAGE 2) =================
  const gx = 1 * TILE_SIZE;
  const gy = 14 * TILE_SIZE;
  const gw = 10.5 * TILE_SIZE;
  const gh = 12.5 * TILE_SIZE;
  // Golden wooden boardwalk Deck border (Image 2!)
  rect(ctx, gx - 6, gy - 6, gw + 12, gh + 12, '#9e6637');
  for (let by = gy - 6; by < gy + gh + 6; by += 8) {
    rect(ctx, gx - 6, by, gw + 12, 1, '#784b26');
  }
  // Lush green pixel grass
  rect(ctx, gx + 6, gy + 6, gw - 12, gh - 12, '#4a852b');
  for (let py = gy + 12; py < gy + gh - 14; py += 20) {
    for (let px = gx + 12; px < gx + gw - 16; px += 24) {
      rect(ctx, px, py, 4, 4, '#3d7022');
      if ((px + py) % 7 === 0) rect(ctx, px + 8, py + 4, 3, 3, '#ffd166');
    }
  }
  // Winding Blue Pixel River across the courtyard
  const ry = 18.1 * TILE_SIZE;
  rect(ctx, gx + 6, ry - 3, gw - 12, 42, '#7d6e5d'); // stone bank
  rect(ctx, gx + 6, ry, gw - 12, 36, '#487ed6');
  rect(ctx, gx + 6, ry + 4, gw - 12, 28, '#5992eb');
  // Stepping-stone bridge at x = 5..6
  rect(ctx, 5.2 * TILE_SIZE, ry + 2, 44, 32, '#8b939c');
  rect(ctx, 5.3 * TILE_SIZE, ry + 5, 38, 26, '#aeb6bf');

  // Ornamental outdoor rugs & bonsai reading table + pixel studio cat (Image 2!)
  rect(ctx, 2.3 * TILE_SIZE, 15.0 * TILE_SIZE, 86, 56, '#8f2d38');
  rect(ctx, 2.5 * TILE_SIZE, 15.2 * TILE_SIZE, 74, 44, '#b8404c');
  drawPixelDesk(ctx, 6.8, 15.0, 2.6, 'terracotta', false, '#d96b94');
  // Yellow garden rug below river
  rect(ctx, 2.4 * TILE_SIZE, 21.2 * TILE_SIZE, 88, 66, '#d9a441');
  rect(ctx, 2.6 * TILE_SIZE, 21.4 * TILE_SIZE, 76, 54, '#eab854');
  drawTopiaryPlant(ctx, 9.6 * TILE_SIZE, 23.8 * TILE_SIZE, '#6b4c35', '#3d7a36');

  // Gather-style Grey Pixel Arrow Signpost: "MEETINGS ->" (exact Image 2 detail!)
  const sx = 2.6 * TILE_SIZE;
  const sy = 25.1 * TILE_SIZE;
  rect(ctx, sx, sy, 108, 22, '#252a38');
  rect(ctx, sx + 2, sy + 2, 100, 18, '#7b879e');
  ctx.fillStyle = '#1b2236';
  ctx.font = 'bold 11px Silkscreen, monospace';
  ctx.fillText('BOARDROOM →', sx + 8, sy + 15);

  // ================= 8. BRIEFING BOARDROOM & PING-PONG / FOOSBALL (BOTTOM-RIGHT) =================
  const bx = 28 * TILE_SIZE;
  const by = 15 * TILE_SIZE;
  const bw = 11 * TILE_SIZE;
  const bh = 10.5 * TILE_SIZE;

  // White/slate room partition border with bottom & left doorways
  rect(ctx, bx - 4, by - 4, bw + 8, bh + 8, '#394154');
  rect(ctx, bx, by, bw, bh, '#a5afb8');
  // Hexagonal / honeycomb tech floor pattern (Image 2!)
  for (let hy = by + 6; hy < by + bh - 6; hy += 12) {
    for (let hx = bx + 6; hx < bx + bw - 6; hx += 16) {
      rect(ctx, hx + ((hy / 12) % 2) * 8, hy, 7, 1, '#8c96a1');
      rect(ctx, hx + ((hy / 12) % 2) * 8, hy, 1, 6, '#8c96a1');
    }
  }
  // Doorway openings
  rect(ctx, bx - 4, by + 4 * TILE_SIZE, 8, 2 * TILE_SIZE, '#a5afb8');
  rect(ctx, bx + 4.5 * TILE_SIZE, by + bh - 4, 2 * TILE_SIZE, 8, '#a5afb8');

  // Boardroom top whiteboard
  rect(ctx, bx + 3.5 * TILE_SIZE, by + 8, 86, 26, '#e9eef7');
  rect(ctx, bx + 3.5 * TILE_SIZE + 4, by + 12, 78, 18, '#ffffff');

  // Blue pixel chairs around all 4 sides of central conference table (Image 2!)
  [31.5, 33.2, 34.9].forEach((cx) => {
    rect(ctx, cx * TILE_SIZE, 16.9 * TILE_SIZE, 22, 20, '#3a66db');
    rect(ctx, cx * TILE_SIZE, 22.1 * TILE_SIZE, 22, 20, '#3a66db');
  });
  [18.3, 20.1].forEach((cy) => {
    rect(ctx, 29.9 * TILE_SIZE, cy * TILE_SIZE, 20, 22, '#3a66db');
    rect(ctx, 37.1 * TILE_SIZE, cy * TILE_SIZE, 20, 22, '#3a66db');
  });

  // Big Central Briefing Table with Embedded Glowing Holographic Screen (Image 2!)
  const tblX = 30.8 * TILE_SIZE;
  const tblY = 17.8 * TILE_SIZE;
  const tblW = 6.0 * TILE_SIZE;
  const tblH = 4.0 * TILE_SIZE;
  rect(ctx, tblX, tblY, tblW, tblH, '#363b47');
  rect(ctx, tblX + 3, tblY + 3, tblW - 6, tblH - 6, '#7b808c');
  // Central embedded glass screen
  rect(ctx, tblX + 34, tblY + 22, tblW - 68, tblH - 44, '#1b2b44');
  rect(ctx, tblX + 38, tblY + 26, tblW - 76, tblH - 52, '#285582');

  // Far-Right Game Strip: Green Pixel Ping-Pong Table + Foosball Table (Image 1!)
  const ppX = 40.1 * TILE_SIZE;
  const ppY = 16.2 * TILE_SIZE;
  rect(ctx, ppX - 2, ppY - 2, 58, 92, '#1f3628');
  rect(ctx, ppX, ppY, 54, 88, '#4ba866');
  rect(ctx, ppX + 2, ppY + 2, 50, 2, '#e8f5ec');
  rect(ctx, ppX + 2, ppY + 84, 50, 2, '#e8f5ec');
  rect(ctx, ppX + 26, ppY + 2, 2, 84, '#e8f5ec');
  rect(ctx, ppX - 2, ppY + 43, 58, 3, '#ffffff'); // net

  // Foosball Table below Ping-Pong
  const fbX = 40.1 * TILE_SIZE;
  const fbY = 22.0 * TILE_SIZE;
  rect(ctx, fbX, fbY, 56, 46, '#5c3c28');
  rect(ctx, fbX + 4, fbY + 4, 48, 38, '#52b788');
  for (let rod = 8; rod < 46; rod += 10) {
    rect(ctx, fbX + rod, fbY + 2, 2, 42, '#cbd5e1');
  }
}

/**
 * Animated pixel details overlaid onto the map at 30 FPS (paused in Low-Power Mode!).
 */
export function drawDynamicMapProps(ctx, t, lowPower, officeState) {
  // 1. Central Boardroom Holographic Screen Telemetry (always crisp, animates scanline)
  const holoX = Math.round(30.8 * TILE_SIZE + 42);
  const holoY = Math.round(17.8 * TILE_SIZE + 30);
  ctx.fillStyle = '#4ad991';
  for (let i = 0; i < 5; i++) {
    const bh = 10 + Math.round(Math.abs(Math.sin(t * 1.4 + i)) * 26);
    ctx.fillRect(holoX + 10 + i * 16, holoY + 46 - bh, 10, bh);
  }
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(holoX + 10, holoY + 8, 72, 4);

  // 2. Active Workstation Screen Glows for WORKING agents
  const screenSpots = {
    elena: [7.4 * TILE_SIZE, 4.8 * TILE_SIZE - 2],
    marcus: [13.2 * TILE_SIZE, 4.8 * TILE_SIZE - 2],
    devon: [32.0 * TILE_SIZE, 4.8 * TILE_SIZE - 2],
    chloe: [19.0 * TILE_SIZE, 16.8 * TILE_SIZE - 2],
    maya: [23.1 * TILE_SIZE, 16.8 * TILE_SIZE - 2],
  };
  for (const [id, [sx, sy]] of Object.entries(screenSpots)) {
    const st = officeState?.agents?.[id]?.status;
    if (st === 'WORKING') {
      ctx.fillStyle = Math.sin(t * 6 + sx) > 0 ? '#7dd3fc' : '#38bdf8';
      ctx.fillRect(Math.round(sx - 20), Math.round(sy), 15, 9);
      ctx.fillRect(Math.round(sx + 4), Math.round(sy), 15, 9);
    } else if (st === 'ERROR') {
      ctx.fillStyle = Math.sin(t * 8) > 0 ? '#ff5c5c' : '#991b1b';
      ctx.fillRect(Math.round(sx - 20), Math.round(sy), 15, 9);
      ctx.fillRect(Math.round(sx + 4), Math.round(sy), 15, 9);
    }
  }

  if (lowPower) return;

  // 3. Outdoor River Water Sparkles (paused during Devon FFmpeg Low-Power Mode)
  const ry = Math.round(18.1 * TILE_SIZE);
  ctx.fillStyle = 'rgba(224, 242, 254, 0.78)';
  for (let i = 0; i < 8; i++) {
    if (i === 3 || i === 4) continue; // skip bridge
    const rx = Math.round(1.5 * TILE_SIZE + i * 38 + ((t * 18 + i * 11) % 22));
    const rw = 8 + (i % 3) * 4;
    ctx.fillRect(rx, ry + 8 + ((i * 7) % 18), rw, 2);
  }

  // 4. Drifting Pink Cherry Blossom Petals
  ctx.fillStyle = '#ffb3d1';
  for (let p = 0; p < 7; p++) {
    const px = Math.round(16.0 * TILE_SIZE + ((p * 23 + Math.sin(t * 0.9 + p) * 18) % 92));
    const py = Math.round(13.5 * TILE_SIZE + ((t * 14 + p * 19) % 72));
    ctx.fillRect(px, py, 3, 3);
  }

  // 5. Steaming Cafe Coffee Cups
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  [
    [18.6, 5.4],
    [22.3, 6.8],
  ].forEach(([tx, ty], i) => {
    const sy = Math.round(ty * TILE_SIZE - 10 - ((t * 10 + i * 6) % 10));
    ctx.fillRect(Math.round(tx * TILE_SIZE - 5), sy, 2, 3);
  });
}
