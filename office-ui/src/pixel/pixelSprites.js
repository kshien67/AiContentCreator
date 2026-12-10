/**
 * Crisp 16-bit / 32-bit Gather.town RPG pixel-art character & desk-cam renderer.
 * Every rectangle is snapped to integer pixel coordinates with `imageSmoothingEnabled = false`.
 */

function px(ctx, x, y, w, h, color, scale = 2) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x * scale), Math.round(y * scale), Math.round(w * scale), Math.round(h * scale));
}

/**
 * Draw a 16x22 logical-pixel Gather chibi sprite centered horizontally at (cx, footY).
 * `scale = 2` renders a crisp 32x44 pixel-art character.
 */
export function drawPixelCharacter(ctx, cx, footY, opts = {}) {
  const {
    sprite,
    dir = 'down', // down | up | left | right
    frame = 0,    // walk frame 0..3
    walking = false,
    seated = false,
    working = false,
    done = false,
    holdingMug = false,
    scale = 2,
    blink = false,
  } = opts;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  const bob = walking
    ? frame % 2 === 1
      ? -1
      : 0
    : done
    ? Math.sin(performance.now() * 0.012) > 0
      ? -2
      : 0
    : working
    ? Math.sin(performance.now() * 0.01) > 0.3
      ? -0.5
      : 0
    : 0;

  // Logical origin: 16 wide, 22 tall
  const ox = Math.round(cx / scale) - 8;
  const oy = Math.round(footY / scale) - (seated ? 19 : 22) + bob;

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 16, 26, 0.34)';
  ctx.fillRect(Math.round((ox + 2) * scale), Math.round((footY / scale - 2) * scale), 12 * scale, 3 * scale);

  const skin = sprite?.skin || '#f0c5a4';
  const hair = sprite?.hair || '#2b211c';
  const top = sprite?.top || '#3b4d7a';
  const jacket = sprite?.jacket || top;
  const pants = sprite?.pants || '#252938';
  const outline = '#171924';

  // ---- LEGS / FEET ----
  if (!seated) {
    const leftStep = walking ? (frame === 1 ? -1 : frame === 3 ? 1 : 0) : 0;
    const rightStep = walking ? (frame === 1 ? 1 : frame === 3 ? -1 : 0) : 0;
    // Left leg
    px(ctx, ox + 4, oy + 17 + leftStep, 3, 4, outline, scale);
    px(ctx, ox + 5, oy + 17 + leftStep, 2, 3, pants, scale);
    px(ctx, ox + 4, oy + 20 + leftStep, 3, 2, '#1f1c24', scale);
    // Right leg
    px(ctx, ox + 9, oy + 17 + rightStep, 3, 4, outline, scale);
    px(ctx, ox + 9, oy + 17 + rightStep, 2, 3, pants, scale);
    px(ctx, ox + 9, oy + 20 + rightStep, 3, 2, '#1f1c24', scale);
  } else {
    // Seated knees tucked
    px(ctx, ox + 4, oy + 16, 8, 3, pants, scale);
  }

  // ---- TORSO & JACKET ----
  px(ctx, ox + 3, oy + 10, 10, 8, outline, scale);
  px(ctx, ox + 4, oy + 11, 8, 6, jacket, scale);
  if (dir !== 'up') {
    px(ctx, ox + 6, oy + 11, 4, 6, top, scale);
  }

  // ---- ARMS ----
  const armSwing = walking ? (frame === 1 ? 1 : frame === 3 ? -1 : 0) : 0;
  const armRaise = done ? -4 : working ? -1 : 0;
  // Left arm
  px(ctx, ox + 1, oy + 11 + armSwing + armRaise, 3, 5, outline, scale);
  px(ctx, ox + 2, oy + 11 + armSwing + armRaise, 2, 3, jacket, scale);
  px(ctx, ox + 2, oy + 14 + armSwing + armRaise, 2, 2, skin, scale);
  // Right arm
  px(ctx, ox + 12, oy + 11 - armSwing + armRaise, 3, 5, outline, scale);
  px(ctx, ox + 12, oy + 11 - armSwing + armRaise, 2, 3, jacket, scale);
  px(ctx, ox + 12, oy + 14 - armSwing + armRaise, 2, 2, skin, scale);

  // Optional pixel coffee mug
  if (holdingMug && !working) {
    px(ctx, ox + 13, oy + 12, 3, 4, '#ffffff', scale);
    px(ctx, ox + 14, oy + 13, 2, 2, '#c86442', scale);
  }

  // ---- HEAD ----
  px(ctx, ox + 2, oy + 1, 12, 10, outline, scale);
  px(ctx, ox + 3, oy + 2, 10, 8, skin, scale);

  // Hair back / sides
  if (sprite?.hairStyle === 'long') {
    px(ctx, ox + 2, oy + 4, 2, 8, hair, scale);
    px(ctx, ox + 12, oy + 4, 2, 8, hair, scale);
  } else if (sprite?.hairStyle === 'bob') {
    px(ctx, ox + 2, oy + 4, 2, 6, hair, scale);
    px(ctx, ox + 12, oy + 4, 2, 6, hair, scale);
  }

  // Hair top
  if (sprite?.hairStyle === 'cap') {
    const cap = sprite.capColor || '#e56b4e';
    px(ctx, ox + 2, oy + 1, 12, 4, cap, scale);
    px(ctx, ox + (dir === 'left' ? 0 : 3), oy + 3, 11, 1, '#c44d34', scale);
  } else {
    px(ctx, ox + 3, oy + 1, 10, 3, hair, scale);
    px(ctx, ox + 2, oy + 2, 2, 3, hair, scale);
    px(ctx, ox + 12, oy + 2, 2, 3, hair, scale);
    if (sprite?.hairStyle === 'bun') {
      px(ctx, ox + 6, oy - 1, 4, 2, hair, scale);
    } else if (sprite?.hairStyle === 'wavy') {
      px(ctx, ox + 4, oy + 4, 3, 1, hair, scale);
      px(ctx, ox + 10, oy + 4, 2, 1, hair, scale);
    }
  }

  if (sprite?.accessory === 'beret') {
    px(ctx, ox + 3, oy + 0, 10, 3, '#c86442', scale);
    px(ctx, ox + 7, oy - 1, 2, 1, '#8c3b22', scale);
  }

  // ---- FACE DETAILS ----
  if (dir === 'up') {
    px(ctx, ox + 3, oy + 2, 10, 8, hair, scale);
  } else {
    const eyeShift = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    if (!blink) {
      px(ctx, ox + 5 + eyeShift, oy + 6, 2, 2, '#1a1924', scale);
      px(ctx, ox + 9 + eyeShift, oy + 6, 2, 2, '#1a1924', scale);
      // Tiny eye shine
      px(ctx, ox + 5 + eyeShift, oy + 6, 1, 1, '#ffffff', scale);
      px(ctx, ox + 9 + eyeShift, oy + 6, 1, 1, '#ffffff', scale);
    } else {
      px(ctx, ox + 5 + eyeShift, oy + 7, 2, 1, '#1a1924', scale);
      px(ctx, ox + 9 + eyeShift, oy + 7, 2, 1, '#1a1924', scale);
    }
    // Rosy pixel cheeks
    px(ctx, ox + 4 + eyeShift, oy + 8, 1, 1, '#e8968a', scale);
    px(ctx, ox + 11 + eyeShift, oy + 8, 1, 1, '#e8968a', scale);

    // Glasses (Elena)
    if (sprite?.accessory === 'glasses') {
      px(ctx, ox + 4 + eyeShift, oy + 5, 4, 1, '#262b3d', scale);
      px(ctx, ox + 8 + eyeShift, oy + 5, 4, 1, '#262b3d', scale);
      px(ctx, ox + 4 + eyeShift, oy + 8, 4, 1, '#262b3d', scale);
      px(ctx, ox + 8 + eyeShift, oy + 8, 4, 1, '#262b3d', scale);
    }
  }

  // Studio Headphones (Marcus)
  if (sprite?.accessory === 'headphones') {
    px(ctx, ox + 1, oy + 5, 2, 4, '#e07a5f', scale);
    px(ctx, ox + 13, oy + 5, 2, 4, '#e07a5f', scale);
    px(ctx, ox + 2, oy + 0, 12, 1, '#2a2a35', scale);
  }

  // Comms Headset (Maya)
  if (sprite?.accessory === 'headset') {
    px(ctx, ox + 13, oy + 5, 2, 3, '#2d3348', scale);
    if (dir !== 'up') {
      px(ctx, ox + 10, oy + 8, 3, 1, '#2d3348', scale);
    }
  }

  ctx.restore();
}

/**
 * Draw cozy webcam-style pixel portrait inside top Desk-Cam cards (Image 2 style).
 */
export function drawDeskCamFrame(ctx, w, h, profile, status, t) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Room backdrop per department
  const bgMap = {
    library: ['#493d38', '#635147'],
    screening: ['#2c2936', '#3d374a'],
    editing: ['#242b3d', '#313d57'],
    design: ['#57413c', '#73564e'],
    ops: ['#33424d', '#445966'],
  };
  const [c1, c2] = bgMap[profile.camBg] || ['#2e3348', '#3c425e'];
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = c2;
  ctx.fillRect(0, 0, w, Math.round(h * 0.72));

  // Pixel background props behind character (bookshelves, monitors, framed posters)
  if (profile.camBg === 'library') {
    // Bookshelf + Corkboard notes
    ctx.fillStyle = '#7c5338';
    ctx.fillRect(12, 14, 54, 52);
    ['#e07a5f', '#f2cc8f', '#81b29a', '#4da6ff'].forEach((bc, i) => {
      ctx.fillStyle = bc;
      ctx.fillRect(16 + i * 11, 20, 8, 18);
      ctx.fillRect(16 + i * 11, 44, 9, 16);
    });
    ctx.fillStyle = '#c69463';
    ctx.fillRect(122, 16, 48, 36);
    ctx.fillStyle = '#fff5d6';
    ctx.fillRect(128, 22, 14, 10);
    ctx.fillStyle = '#ffd6e0';
    ctx.fillRect(148, 26, 14, 12);
  } else if (profile.camBg === 'editing') {
    // Glowing NLE monitors behind Devon
    ctx.fillStyle = '#161925';
    ctx.fillRect(14, 22, 62, 36);
    ctx.fillRect(112, 22, 58, 36);
    ctx.fillStyle = status === 'WORKING' ? '#38bdf8' : '#3b5278';
    ctx.fillRect(18, 26, 54, 12);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(18, 42, 38, 6);
    ctx.fillStyle = '#4ad991';
    ctx.fillRect(116, 28, 48, 8);
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(116, 40, 34, 8);
  } else if (profile.camBg === 'screening') {
    // Acoustic panels + film clapper
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#23202b' : '#322e3d';
      ctx.fillRect(16 + i * 20, 18, 16, 36);
    }
    ctx.fillStyle = '#f4ede2';
    ctx.fillRect(128, 18, 38, 44);
    ctx.fillStyle = '#e07a5f';
    ctx.fillRect(134, 26, 26, 20);
  } else if (profile.camBg === 'design') {
    // Framed art prints & color swatches (very Gather webcam room!)
    ctx.fillStyle = '#f7efe4';
    ctx.fillRect(16, 14, 34, 42);
    ctx.fillStyle = '#e07a5f';
    ctx.fillRect(22, 22, 22, 24);
    ctx.fillStyle = '#f7efe4';
    ctx.fillRect(126, 16, 40, 36);
    ctx.fillStyle = '#5c8a6d';
    ctx.fillRect(132, 22, 28, 22);
  } else {
    // Ops charts & wall plant
    ctx.fillStyle = '#f4f6fb';
    ctx.fillRect(16, 16, 52, 36);
    [14, 22, 18, 28].forEach((bh, i) => {
      ctx.fillStyle = i === 3 ? '#4ad991' : '#4da6ff';
      ctx.fillRect(22 + i * 10, 46 - bh, 7, bh);
    });
    ctx.fillStyle = '#4ea868';
    ctx.fillRect(138, 24, 22, 22);
    ctx.fillStyle = '#c46b4b';
    ctx.fillRect(142, 46, 14, 14);
  }

  // Desk edge at bottom
  ctx.fillStyle = '#8d6446';
  ctx.fillRect(0, h - 22, w, 22);

  // Close-up animated pixel character bust in center
  const blink = Math.floor(t * 2.3 + profile.name.length) % 11 === 0;
  drawPixelCharacter(ctx, Math.round(w * 0.5), h + 14, {
    sprite: profile.sprite,
    dir: 'down',
    seated: true,
    working: status === 'WORKING',
    done: status === 'DONE',
    holdingMug: status === 'IDLE',
    scale: 3,
    blink,
  });

  // Progress bar along bottom edge when WORKING
  if (status === 'WORKING') {
    ctx.fillStyle = 'rgba(77, 166, 255, 0.28)';
    ctx.fillRect(0, h - 4, w, 4);
  }

  ctx.restore();
}
