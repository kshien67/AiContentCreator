import React, { useEffect, useRef } from 'react';
import { drawPixelCharacter } from '../pixel/pixelSprites.js';

export default function PixelAvatarIcon({
  sprite,
  size = 28,
  fullBody = false,
  bg = 'rgba(255,255,255,0.08)',
  rounded = true,
}) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;

    if (fullBody) {
      drawPixelCharacter(ctx, Math.round(size * 0.5), size - 1, {
        sprite,
        dir: 'down',
        scale: Math.max(1, Math.floor(size / 22)),
      });
    } else {
      // Bust crop inside circular avatar
      drawPixelCharacter(ctx, Math.round(size * 0.5), Math.round(size * 1.42), {
        sprite,
        dir: 'down',
        scale: Math.max(1, Math.round(size / 15)),
      });
    }
  }, [sprite, size, fullBody]);

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      className="pixel-canvas"
      style={{
        width: size,
        height: size,
        borderRadius: rounded ? '999px' : '6px',
        background: bg,
        flexShrink: 0,
      }}
    />
  );
}
