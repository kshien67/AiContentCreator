import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  AGENT_ORDER,
  AGENT_PROFILES,
  MAP_COLS,
  MAP_ROWS,
  PRODUCER_PROFILE,
  STATUS_META,
  TILE_SIZE,
} from '../studioData.js';
import {
  DEPARTMENT_BANNERS,
  drawDynamicMapProps,
  getStaticMapCanvas,
  isTileWalkable,
} from '../pixel/gatherMap.js';
import { drawPixelCharacter } from '../pixel/pixelSprites.js';

const WORLD_W = MAP_COLS * TILE_SIZE;
const WORLD_H = MAP_ROWS * TILE_SIZE;

function drawRoundedPill(ctx, x, y, w, h, r, fill, stroke = null) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

const GatherCanvas = forwardRef(function GatherCanvas(
  {
    officeState,
    selectedAgentId,
    onSelectAgent,
    onNearbyChange,
    playerEmote,
    showMinimap,
  },
  ref
) {
  const canvasRef = useRef(null);
  const stateRef = useRef(officeState);
  const selectedRef = useRef(selectedAgentId);
  const emoteRef = useRef(playerEmote);
  const minimapRef = useRef(showMinimap);

  stateRef.current = officeState;
  selectedRef.current = selectedAgentId;
  emoteRef.current = playerEmote;
  minimapRef.current = showMinimap;

  // Player & Agent world positions (in tile units, e.g. 20.5)
  const playerRef = useRef({
    tx: PRODUCER_PROFILE.spawnTile[0] + 0.5,
    ty: PRODUCER_PROFILE.spawnTile[1] + 0.5,
    dir: 'down',
    walking: false,
    targetTx: null,
    targetTy: null,
    frame: 0,
    stepAccum: 0,
  });

  const agentsPosRef = useRef(
    Object.fromEntries(
      AGENT_ORDER.map((id) => {
        const p = AGENT_PROFILES[id];
        const start = p.idleSpot === 'cafe' ? p.cafeTile : p.deskTile;
        return [
          id,
          {
            tx: start[0] + 0.5,
            ty: start[1] + 0.5,
            dir: 'down',
            walking: false,
            frame: 0,
            stepAccum: 0,
          },
        ];
      })
    )
  );

  // Camera state (world center + zoom)
  const camRef = useRef({
    wx: WORLD_W * 0.5,
    wy: WORLD_H * 0.48,
    zoom: 1.05,
    followPlayer: false,
    dragging: false,
    dragMoved: false,
    lastMouseX: 0,
    lastMouseY: 0,
  });

  const keysRef = useRef(new Set());
  const lastNearbyRef = useRef(null);

  useImperativeHandle(ref, () => ({
    fitMap() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const zx = canvas.clientWidth / (WORLD_W + 48);
      const zy = canvas.clientHeight / (WORLD_H + 64);
      camRef.current.zoom = Math.max(0.55, Math.min(1.6, Math.min(zx, zy)));
      camRef.current.wx = WORLD_W * 0.5;
      camRef.current.wy = WORLD_H * 0.47;
      camRef.current.followPlayer = false;
    },
    teleportToAgent(agentId) {
      const agPos = agentsPosRef.current[agentId];
      if (!agPos) return;
      // Place player one walkable tile below/beside the agent
      const candidates = [
        [Math.floor(agPos.tx), Math.floor(agPos.ty) + 1],
        [Math.floor(agPos.tx) - 1, Math.floor(agPos.ty) + 1],
        [Math.floor(agPos.tx) + 1, Math.floor(agPos.ty) + 1],
        [Math.floor(agPos.tx), Math.floor(agPos.ty) - 1],
      ];
      for (const [cx, cy] of candidates) {
        if (isTileWalkable(cx, cy)) {
          playerRef.current.tx = cx + 0.5;
          playerRef.current.ty = cy + 0.5;
          playerRef.current.targetTx = null;
          playerRef.current.targetTy = null;
          playerRef.current.dir = 'up';
          break;
        }
      }
      camRef.current.wx = agPos.tx * TILE_SIZE;
      camRef.current.wy = agPos.ty * TILE_SIZE;
      camRef.current.zoom = Math.max(camRef.current.zoom, 1.15);
    },
  }));

  // Initial fit on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const zx = canvas.clientWidth / (WORLD_W + 40);
    const zy = canvas.clientHeight / (WORLD_H + 80);
    camRef.current.zoom = Math.max(0.62, Math.min(1.35, Math.min(zx, zy)));
  }, []);

  // Keyboard WASD / Arrow listeners
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
        keysRef.current.add(k);
        playerRef.current.targetTx = null;
        playerRef.current.targetTy = null;
        camRef.current.followPlayer = true;
      } else if (k === 'e' && lastNearbyRef.current) {
        onSelectAgent(lastNearbyRef.current);
      }
    };
    const onKeyUp = (e) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onSelectAgent]);

  // Main 30 FPS Gather Render & Simulation Loop
  useEffect(() => {
    const baseCanvas = getStaticMapCanvas();
    let rafId = 0;
    let lastTime = 0;

    const screenToWorld = (sx, sy, canvas) => {
      const cam = camRef.current;
      const wx = (sx - canvas.clientWidth * 0.5) / cam.zoom + cam.wx;
      const wy = (sy - canvas.clientHeight * 0.5) / cam.zoom + cam.wy;
      return [wx, wy];
    };

    const canvas = canvasRef.current;

    const onWheel = (e) => {
      e.preventDefault();
      const cam = camRef.current;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      cam.zoom = Math.max(0.55, Math.min(2.4, cam.zoom * factor));
    };

    const onMouseDown = (e) => {
      if (e.button !== 0) return;
      camRef.current.dragging = true;
      camRef.current.dragMoved = false;
      camRef.current.lastMouseX = e.clientX;
      camRef.current.lastMouseY = e.clientY;
    };

    const onMouseMove = (e) => {
      const cam = camRef.current;
      if (!cam.dragging) return;
      const dx = e.clientX - cam.lastMouseX;
      const dy = e.clientY - cam.lastMouseY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        cam.dragMoved = true;
        cam.followPlayer = false;
      }
      cam.wx -= dx / cam.zoom;
      cam.wy -= dy / cam.zoom;
      cam.lastMouseX = e.clientX;
      cam.lastMouseY = e.clientY;
    };

    const onMouseUp = (e) => {
      const cam = camRef.current;
      const wasDrag = cam.dragMoved;
      cam.dragging = false;
      if (wasDrag || !canvas) return;

      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const [wx, wy] = screenToWorld(sx, sy, canvas);

      // 1. Did user click directly on one of the 5 AI agents?
      for (const id of AGENT_ORDER) {
        const ap = agentsPosRef.current[id];
        const ax = ap.tx * TILE_SIZE;
        const ay = ap.ty * TILE_SIZE;
        if (Math.abs(wx - ax) <= 22 && wy >= ay - 46 && wy <= ay + 14) {
          onSelectAgent(id);
          return;
        }
      }

      // 2. Otherwise Click-to-Walk to that floor tile if walkable!
      const clickedTx = Math.floor(wx / TILE_SIZE);
      const clickedTy = Math.floor(wy / TILE_SIZE);
      if (isTileWalkable(clickedTx, clickedTy)) {
        playerRef.current.targetTx = clickedTx + 0.5;
        playerRef.current.targetTy = clickedTy + 0.5;
      }
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    const loop = (now) => {
      rafId = requestAnimationFrame(loop);
      // Strict 30 FPS Performance Guardrail (33.3 ms frame budget)
      if (now - lastTime < 33) return;
      const dt = Math.min(0.08, (now - lastTime) / 1000);
      lastTime = now;
      const t = now / 1000;

      const st = stateRef.current;
      const lowPower = Boolean(st?.low_power_mode);

      // ---- 1. UPDATE PLAYER MOVEMENT ----
      const pl = playerRef.current;
      const keys = keysRef.current;
      let vx = 0;
      let vy = 0;
      if (keys.has('w') || keys.has('arrowup')) vy -= 1;
      if (keys.has('s') || keys.has('arrowdown')) vy += 1;
      if (keys.has('a') || keys.has('arrowleft')) vx -= 1;
      if (keys.has('d') || keys.has('arrowright')) vx += 1;

      const speed = 5.2; // tiles/sec
      if (vx !== 0 || vy !== 0) {
        const len = Math.hypot(vx, vy);
        vx /= len;
        vy /= len;
        if (Math.abs(vx) > Math.abs(vy)) pl.dir = vx < 0 ? 'left' : 'right';
        else pl.dir = vy < 0 ? 'up' : 'down';

        const nextX = pl.tx + vx * speed * dt;
        const nextY = pl.ty + vy * speed * dt;
        if (isTileWalkable(Math.floor(nextX), Math.floor(pl.ty))) pl.tx = nextX;
        if (isTileWalkable(Math.floor(pl.tx), Math.floor(nextY))) pl.ty = nextY;
        pl.walking = true;
      } else if (pl.targetTx != null && pl.targetTy != null) {
        const dx = pl.targetTx - pl.tx;
        const dy = pl.targetTy - pl.ty;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.09) {
          pl.tx = pl.targetTx;
          pl.ty = pl.targetTy;
          pl.targetTx = null;
          pl.targetTy = null;
          pl.walking = false;
        } else {
          const step = Math.min(dist, speed * dt);
          const nx = pl.tx + (dx / dist) * step;
          const ny = pl.ty + (dy / dist) * step;
          if (Math.abs(dx) > Math.abs(dy)) pl.dir = dx < 0 ? 'left' : 'right';
          else pl.dir = dy < 0 ? 'up' : 'down';

          let moved = false;
          if (isTileWalkable(Math.floor(nx), Math.floor(pl.ty))) {
            pl.tx = nx;
            moved = true;
          }
          if (isTileWalkable(Math.floor(pl.tx), Math.floor(ny))) {
            pl.ty = ny;
            moved = true;
          }
          if (!moved) {
            pl.targetTx = null;
            pl.targetTy = null;
            pl.walking = false;
          } else {
            pl.walking = true;
          }
        }
      } else {
        pl.walking = false;
      }

      if (pl.walking) {
        pl.stepAccum += dt * 9;
        pl.frame = Math.floor(pl.stepAccum) % 4;
      } else {
        pl.frame = 0;
      }

      if (camRef.current.followPlayer) {
        camRef.current.wx += (pl.tx * TILE_SIZE - camRef.current.wx) * Math.min(1, dt * 6);
        camRef.current.wy += (pl.ty * TILE_SIZE - camRef.current.wy) * Math.min(1, dt * 6);
      }

      // ---- 2. UPDATE 5 AI AGENTS (WALK BETWEEN DESK & COFFEE CAFE) ----
      let closestAgent = null;
      let closestDist = 3.25; // Gather proximity radius in tiles

      for (const id of AGENT_ORDER) {
        const prof = AGENT_PROFILES[id];
        const agState = st?.agents?.[id];
        const status = agState?.status || 'IDLE';
        const ap = agentsPosRef.current[id];

        const goalTile =
          status === 'IDLE' && prof.idleSpot === 'cafe' ? prof.cafeTile : prof.deskTile;
        const gx = goalTile[0] + 0.5;
        const gy = goalTile[1] + 0.5;
        const dx = gx - ap.tx;
        const dy = gy - ap.ty;
        const d = Math.hypot(dx, dy);

        if (d > 0.08) {
          const step = Math.min(d, 2.7 * dt);
          ap.tx += (dx / d) * step;
          ap.ty += (dy / d) * step;
          ap.walking = true;
          ap.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
          ap.stepAccum += dt * 7;
          ap.frame = Math.floor(ap.stepAccum) % 4;
        } else {
          ap.tx = gx;
          ap.ty = gy;
          ap.walking = false;
          ap.frame = 0;
          // Face monitors ('up') when at desk, face forward ('down') when at cafe
          ap.dir = goalTile === prof.deskTile && status === 'WORKING' ? 'up' : 'down';
        }

        const pDist = Math.hypot(pl.tx - ap.tx, pl.ty - ap.ty);
        if (pDist < closestDist) {
          closestDist = pDist;
          closestAgent = id;
        }
      }

      if (closestAgent !== lastNearbyRef.current) {
        lastNearbyRef.current = closestAgent;
        onNearbyChange(closestAgent);
      }

      // ---- 3. RENDER 2D PIXEL WORLD ----
      const dpr = lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;

      // Studio dark surround outside map
      ctx.fillStyle = '#1b1d2b';
      ctx.fillRect(0, 0, cw, ch);

      const cam = camRef.current;
      ctx.save();
      ctx.translate(Math.round(cw * 0.5), Math.round(ch * 0.5));
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-Math.round(cam.wx), -Math.round(cam.wy));

      // Draw cached static pixel architecture & furniture
      ctx.drawImage(baseCanvas, 0, 0);

      // Draw animated screens, river sparkles, petals & coffee steam
      drawDynamicMapProps(ctx, t, lowPower, st);

      // Click-to-walk target tile ring
      if (pl.targetTx != null && pl.targetTy != null) {
        const rx = pl.targetTx * TILE_SIZE;
        const ry = pl.targetTy * TILE_SIZE;
        ctx.strokeStyle = 'rgba(74, 217, 145, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rx, ry, 10 + Math.sin(t * 6) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Gather Proximity Spotlight Ring when standing near an agent!
      if (closestAgent) {
        const ap = agentsPosRef.current[closestAgent];
        ctx.strokeStyle = 'rgba(74, 217, 145, 0.55)';
        ctx.fillStyle = 'rgba(74, 217, 145, 0.09)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ap.tx * TILE_SIZE, ap.ty * TILE_SIZE - 6, 46, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Y-sorted characters (5 Agents + Producer You)
      const entities = [
        {
          id: 'producer',
          isPlayer: true,
          name: 'Producer (You)',
          tx: pl.tx,
          ty: pl.ty,
          dir: pl.dir,
          walking: pl.walking,
          frame: pl.frame,
          sprite: PRODUCER_PROFILE.sprite,
          status: 'IDLE',
          emote: emoteRef.current,
        },
        ...AGENT_ORDER.map((id) => {
          const prof = AGENT_PROFILES[id];
          const ap = agentsPosRef.current[id];
          const agState = st?.agents?.[id];
          const status = agState?.status || 'IDLE';
          const atDesk = !ap.walking && Math.hypot(ap.tx - (prof.deskTile[0] + 0.5), ap.ty - (prof.deskTile[1] + 0.5)) < 0.2;
          return {
            id,
            isPlayer: false,
            name: prof.name,
            tx: ap.tx,
            ty: ap.ty,
            dir: ap.dir,
            walking: ap.walking,
            frame: ap.frame,
            seated: atDesk,
            sprite: prof.sprite,
            status,
            pct: agState?.progress_pct,
          };
        }),
      ];

      entities.sort((a, b) => a.ty - b.ty);

      for (const ent of entities) {
        const wx = Math.round(ent.tx * TILE_SIZE);
        const wy = Math.round(ent.ty * TILE_SIZE + 8);
        const isSelected = !ent.isPlayer && selectedRef.current === ent.id;

        if (isSelected) {
          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(wx, wy - 3, 18, 9, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        const blink = Math.floor(t * 2.1 + ent.name.length * 3) % 13 === 0;
        drawPixelCharacter(ctx, wx, wy, {
          sprite: ent.sprite,
          dir: ent.dir,
          frame: ent.frame,
          walking: ent.walking,
          seated: ent.seated,
          working: ent.status === 'WORKING',
          done: ent.status === 'DONE',
          holdingMug: !ent.isPlayer && ent.status === 'IDLE' && !ent.seated,
          scale: 2,
          blink,
        });

        // ---- GATHER FLOATING DARK NAME PILL (IMAGE 1 & IMAGE 2!) ----
        const meta = STATUS_META[ent.status] || STATUS_META.IDLE;
        const label =
          ent.status === 'WORKING' && ent.pct != null
            ? `${ent.name} · ${Math.round(ent.pct)}%`
            : ent.name;

        ctx.font = '600 11px Inter, system-ui, sans-serif';
        const tw = ctx.measureText(label).width;
        const pw = tw + 22;
        const ph = 19;
        const px = Math.round(wx - pw * 0.5);
        const py = Math.round(wy - (ent.seated ? 54 : 60));

        drawRoundedPill(
          ctx,
          px,
          py,
          pw,
          ph,
          6,
          ent.isPlayer ? 'rgba(30, 38, 72, 0.92)' : 'rgba(18, 20, 30, 0.88)',
          isSelected ? '#f472b6' : ent.status === 'ERROR' ? '#f25757' : 'rgba(255,255,255,0.14)'
        );

        // Status dot inside left of pill
        ctx.fillStyle = ent.isPlayer ? '#4ad991' : meta.dot;
        ctx.beginPath();
        ctx.arc(px + 8, py + ph * 0.5, 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, px + 15, py + 13.5);

        // ---- FLOATING SPEECH / EMOTE / ALERT BUBBLES (IMAGE 2!) ----
        if (ent.emote) {
          drawRoundedPill(ctx, wx - 14, py - 26, 28, 22, 8, '#ffffff', '#1e2238');
          ctx.font = '13px sans-serif';
          ctx.fillText(ent.emote, wx - 8, py - 11);
        } else if (ent.status === 'ERROR') {
          // Iconic Gather Red [X] / [!] Alert Tile from Image 2!
          const pulse = Math.sin(t * 7) * 2;
          drawRoundedPill(ctx, wx - 12, py - 26 + pulse, 24, 22, 5, '#ffffff', '#f25757');
          ctx.fillStyle = '#e11d48';
          ctx.font = 'bold 14px Inter, sans-serif';
          ctx.fillText('✕', wx - 6, py - 10 + pulse);
        } else if (ent.status === 'DONE') {
          drawRoundedPill(ctx, wx - 12, py - 25, 24, 20, 7, '#ecfdf5', '#10b981');
          ctx.fillStyle = '#059669';
          ctx.font = 'bold 12px Inter, sans-serif';
          ctx.fillText('✓', wx - 5, py - 11);
        }
      }

      // ---- GATHER DEPARTMENT HEADER BANNERS (IMAGE 1!) ----
      for (const b of DEPARTMENT_BANNERS) {
        const bx = Math.round(b.tx * TILE_SIZE);
        const by = Math.round(b.ty * TILE_SIZE);
        ctx.font = '600 10.5px Inter, system-ui, sans-serif';
        const tw = ctx.measureText(b.label).width;
        const pw = tw + 18;
        drawRoundedPill(ctx, bx - pw * 0.5, by - 10, pw, 19, 6, 'rgba(26, 28, 38, 0.78)', 'rgba(255,255,255,0.1)');
        ctx.fillStyle = '#e5e7f0';
        ctx.fillText(b.label, bx - tw * 0.5, by + 3);
      }

      ctx.restore();

      // ---- OPTIONAL MINIMAP OVERLAY (TOGGLED FROM BOTTOM BAR MAP ICON) ----
      if (minimapRef.current) {
        const mw = 176;
        const mh = 112;
        const mx = 16;
        const my = ch - mh - 66;
        drawRoundedPill(ctx, mx - 4, my - 4, mw + 8, mh + 8, 10, 'rgba(24, 28, 48, 0.92)', 'rgba(255,255,255,0.2)');
        ctx.drawImage(baseCanvas, mx, my, mw, mh);
        // Agent dots
        for (const id of AGENT_ORDER) {
          const ap = agentsPosRef.current[id];
          const stAg = st?.agents?.[id]?.status || 'IDLE';
          ctx.fillStyle = (STATUS_META[stAg] || STATUS_META.IDLE).dot;
          ctx.fillRect(
            mx + (ap.tx / MAP_COLS) * mw - 2,
            my + (ap.ty / MAP_ROWS) * mh - 2,
            5,
            5
          );
        }
        // Player dot
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(
          mx + (pl.tx / MAP_COLS) * mw - 3,
          my + (pl.ty / MAP_ROWS) * mh - 3,
          6,
          6
        );
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [onNearbyChange, onSelectAgent]);

  return (
    <canvas
      ref={canvasRef}
      className="pixel-canvas"
      style={{ width: '100%', height: '100%', display: 'block', cursor: 'grab' }}
    />
  );
});

export default GatherCanvas;
