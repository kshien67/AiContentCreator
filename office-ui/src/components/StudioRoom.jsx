import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createArtPrintTexture,
  createConcreteTexture,
  createHardwoodTexture,
  createKanbanTexture,
} from '../utils/textures.js';

function PottedPlant({ position, scale = 1, variant = 'fiddle' }) {
  const leafColor = variant === 'fiddle' ? '#4a7554' : '#5e8c66';
  const leafDark = variant === 'fiddle' ? '#3a5f43' : '#4a7352';

  return (
    <group position={position} scale={scale}>
      {/* Terracotta planter */}
      <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.34, 0.25, 0.68, 12]} />
        <meshStandardMaterial color="#c46b4b" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.67, 0]} castShadow>
        <cylinderGeometry args={[0.36, 0.34, 0.08, 12]} />
        <meshStandardMaterial color="#d07857" roughness={0.82} />
      </mesh>
      {/* Soil */}
      <mesh position={[0, 0.65, 0]}>
        <cylinderGeometry args={[0.3, 0.3, 0.04, 12]} />
        <meshStandardMaterial color="#4c382c" roughness={1} />
      </mesh>

      {variant === 'fiddle' ? (
        <group>
          <mesh position={[0, 1.15, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.06, 1.0, 6]} />
            <meshStandardMaterial color="#6a4d3b" roughness={0.9} />
          </mesh>
          {[
            [0, 1.75, 0, 0.34, leafColor],
            [0.24, 1.5, 0.14, 0.28, leafDark],
            [-0.24, 1.55, -0.1, 0.27, leafColor],
            [0.08, 1.38, -0.24, 0.24, leafDark],
            [-0.14, 1.32, 0.22, 0.25, leafColor],
          ].map(([x, y, z, r, c], idx) => (
            <mesh key={idx} position={[x, y, z]} castShadow>
              <dodecahedronGeometry args={[r, 0]} />
              <meshStandardMaterial color={c} roughness={0.75} />
            </mesh>
          ))}
        </group>
      ) : (
        <group>
          {[
            [0, 0.98, 0, 0.1, 0.62, 0],
            [0.14, 0.95, 0.08, 0.1, 0.56, -0.25],
            [-0.13, 0.96, 0.06, 0.1, 0.58, 0.22],
            [0.05, 0.92, -0.13, 0.1, 0.52, 0.15],
            [-0.08, 0.9, -0.1, 0.1, 0.5, -0.18],
          ].map(([x, y, z, w, h, rot], idx) => (
            <mesh key={idx} position={[x, y, z]} rotation={[rot * 0.6, idx * 1.1, rot]} castShadow>
              <coneGeometry args={[w, h, 5]} />
              <meshStandardMaterial color={idx % 2 === 0 ? leafColor : leafDark} roughness={0.72} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

function PendantLamp({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.65, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 1.3, 6]} />
        <meshStandardMaterial color="#3c322c" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0, 0]} castShadow>
        <coneGeometry args={[0.34, 0.28, 16, 1, true]} />
        <meshStandardMaterial color="#d49f59" metalness={0.55} roughness={0.35} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -0.06, 0]}>
        <sphereGeometry args={[0.09, 10, 10]} />
        <meshStandardMaterial color="#fff4d6" emissive="#ffd996" emissiveIntensity={1.6} />
      </mesh>
    </group>
  );
}

function AmbientParticles({ paused }) {
  const groupRef = useRef();
  const steamRef = useRef();

  const dustCoords = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 24; i++) {
      arr.push({
        x: -6.5 + ((i * 1.93) % 12.5),
        y: 0.8 + ((i * 0.71) % 3.1),
        z: -4.6 + ((i * 1.37) % 9.2),
        speed: 0.35 + (i % 5) * 0.12,
        phase: i * 0.8,
      });
    }
    return arr;
  }, []);

  useFrame(({ clock }) => {
    if (paused) return;
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.children.forEach((mesh, idx) => {
        const d = dustCoords[idx];
        mesh.position.y = d.y + Math.sin(t * d.speed + d.phase) * 0.22;
        mesh.position.x = d.x + Math.cos(t * 0.25 + d.phase) * 0.16;
      });
    }
    if (steamRef.current) {
      steamRef.current.children.forEach((mesh, idx) => {
        const p = (t * 0.55 + idx * 0.33) % 1;
        mesh.position.y = 1.48 + p * 0.65;
        mesh.position.x = 6.2 + Math.sin(t * 1.5 + idx) * 0.05;
        const s = 0.06 + p * 0.1;
        mesh.scale.set(s, s, s);
        mesh.material.opacity = (1 - p) * 0.35;
      });
    }
  });

  if (paused) return null;

  return (
    <>
      <group ref={groupRef}>
        {dustCoords.map((d, i) => (
          <mesh key={i} position={[d.x, d.y, d.z]}>
            <sphereGeometry args={[0.028, 6, 6]} />
            <meshBasicMaterial color="#fff3d1" transparent opacity={0.45} />
          </mesh>
        ))}
      </group>
      {/* Espresso steam wisps */}
      <group ref={steamRef}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[6.2, 1.5 + i * 0.18, 2.35]}>
            <sphereGeometry args={[1, 8, 8]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.28} />
          </mesh>
        ))}
      </group>
    </>
  );
}

export default function StudioRoom({ lowPower }) {
  const hardwoodTex = useMemo(() => createHardwoodTexture(), []);
  const concreteTex = useMemo(() => createConcreteTexture(), []);
  const kanbanTex = useMemo(() => createKanbanTexture(), []);
  const bowlArtTex = useMemo(() => createArtPrintTexture('bowl'), []);
  const herbArtTex = useMemo(() => createArtPrintTexture('herb'), []);

  return (
    <group>
      {/* Architectural Diorama Plinth */}
      <mesh position={[0, -0.34, 0]} receiveShadow>
        <boxGeometry args={[16.5, 0.56, 12.5]} />
        <meshStandardMaterial color="#d8cbb9" roughness={0.9} />
      </mesh>
      <mesh position={[0, -0.66, 0]}>
        <boxGeometry args={[16.1, 0.12, 12.1]} />
        <meshStandardMaterial color="#8b7a68" roughness={0.85} />
      </mesh>

      {/* Hardwood Floor (Creative Studio Left Zone) */}
      <mesh position={[-2.7, -0.02, 0]} receiveShadow>
        <boxGeometry args={[10.6, 0.08, 12.0]} />
        <meshStandardMaterial map={hardwoodTex} roughness={0.68} metalness={0.04} />
      </mesh>

      {/* Honed Micro-Cement Concrete Floor (Editing Bay + Coffee Bar Right Zone) */}
      <mesh position={[5.3, -0.02, 0]} receiveShadow>
        <boxGeometry args={[5.4, 0.08, 12.0]} />
        <meshStandardMaterial map={concreteTex} roughness={0.78} metalness={0.05} />
      </mesh>

      {/* Warm Brass Floor Transition Strip */}
      <mesh position={[2.6, 0.025, 0]}>
        <boxGeometry args={[0.07, 0.015, 11.96]} />
        <meshStandardMaterial color="#cfa05a" metalness={0.65} roughness={0.32} />
      </mesh>

      {/* Woven Rugs */}
      {/* Screening Room Rug */}
      <mesh position={[-0.5, 0.03, -2.5]} receiveShadow>
        <boxGeometry args={[3.7, 0.025, 3.0]} />
        <meshStandardMaterial color="#e5dac8" roughness={0.96} />
      </mesh>
      <mesh position={[-0.5, 0.034, -2.5]}>
        <boxGeometry args={[3.4, 0.025, 2.7]} />
        <meshStandardMaterial color="#d5946d" roughness={0.95} />
      </mesh>
      <mesh position={[-0.5, 0.036, -2.5]}>
        <boxGeometry args={[3.2, 0.025, 2.5]} />
        <meshStandardMaterial color="#ebe1d2" roughness={0.96} />
      </mesh>

      {/* Lounge Circular Rug */}
      <mesh position={[4.5, 0.03, 3.2]} receiveShadow>
        <cylinderGeometry args={[2.1, 2.1, 0.025, 32]} />
        <meshStandardMaterial color="#dce1d6" roughness={0.96} />
      </mesh>
      <mesh position={[4.5, 0.034, 3.2]}>
        <cylinderGeometry args={[1.65, 1.65, 0.025, 32]} />
        <meshStandardMaterial color="#c9d3c3" roughness={0.96} />
      </mesh>

      {/* ================= BACK WALL (-Z) ================= */}
      <mesh position={[0, 2.25, -6.12]} receiveShadow castShadow>
        <boxGeometry args={[16.5, 4.6, 0.28]} />
        <meshStandardMaterial color="#f2eadf" roughness={0.92} />
      </mesh>
      {/* Oak Baseboard Back */}
      <mesh position={[0, 0.16, -5.96]}>
        <boxGeometry args={[16.0, 0.24, 0.06]} />
        <meshStandardMaterial color="#b98d61" roughness={0.7} />
      </mesh>

      {/* Architectural Wood Slat Feature Wall (Center Back) */}
      <group position={[-0.5, 2.3, -5.95]}>
        {Array.from({ length: 19 }).map((_, i) => (
          <mesh key={i} position={[-2.25 + i * 0.25, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.12, 4.1, 0.07]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#c39467' : '#b78658'} roughness={0.72} />
          </mesh>
        ))}
      </group>

      {/* Wall-Mounted Kanban Board */}
      <group position={[-0.5, 2.45, -5.84]}>
        <mesh castShadow>
          <boxGeometry args={[3.76, 1.94, 0.08]} />
          <meshStandardMaterial color="#8f6542" roughness={0.65} />
        </mesh>
        <mesh position={[0, 0, 0.045]}>
          <planeGeometry args={[3.56, 1.74]} />
          <meshStandardMaterial map={kanbanTex} roughness={0.45} />
        </mesh>
      </group>

      {/* Brand Brass Accent Bar Above Kanban */}
      <mesh position={[-0.5, 3.72, -5.87]}>
        <boxGeometry args={[2.6, 0.22, 0.05]} />
        <meshStandardMaterial color="#2f251f" roughness={0.5} />
      </mesh>
      <mesh position={[-0.5, 3.72, -5.83]}>
        <boxGeometry args={[2.3, 0.04, 0.03]} />
        <meshStandardMaterial color="#dda961" metalness={0.7} roughness={0.28} />
      </mesh>

      {/* Framed Culinary Art Prints (Right-Back Wall above Editing Bay) */}
      <group position={[4.1, 2.65, -5.94]}>
        <mesh castShadow>
          <boxGeometry args={[1.15, 1.42, 0.06]} />
          <meshStandardMaterial color="#3c2f27" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.035]}>
          <planeGeometry args={[1.0, 1.26]} />
          <meshStandardMaterial map={bowlArtTex} roughness={0.6} />
        </mesh>
      </group>
      <group position={[5.55, 2.65, -5.94]}>
        <mesh castShadow>
          <boxGeometry args={[1.15, 1.42, 0.06]} />
          <meshStandardMaterial color="#3c2f27" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.035]}>
          <planeGeometry args={[1.0, 1.26]} />
          <meshStandardMaterial map={herbArtTex} roughness={0.6} />
        </mesh>
      </group>

      {/* ================= LEFT WALL (-X) WITH LOFT WINDOWS ================= */}
      {/* Lower wall below windows */}
      <mesh position={[-8.12, 0.65, 0]} receiveShadow castShadow>
        <boxGeometry args={[0.28, 1.4, 12.24]} />
        <meshStandardMaterial color="#efe6d9" roughness={0.92} />
      </mesh>
      {/* Upper header above windows */}
      <mesh position={[-8.12, 4.15, 0]} receiveShadow castShadow>
        <boxGeometry args={[0.28, 0.8, 12.24]} />
        <meshStandardMaterial color="#efe6d9" roughness={0.92} />
      </mesh>
      {/* Wall piers */}
      <mesh position={[-8.12, 2.55, -5.15]} receiveShadow castShadow>
        <boxGeometry args={[0.28, 2.4, 1.9]} />
        <meshStandardMaterial color="#efe6d9" roughness={0.92} />
      </mesh>
      <mesh position={[-8.12, 2.55, -0.35]} receiveShadow castShadow>
        <boxGeometry args={[0.28, 2.4, 1.1]} />
        <meshStandardMaterial color="#efe6d9" roughness={0.92} />
      </mesh>
      <mesh position={[-8.12, 2.55, 4.75]} receiveShadow castShadow>
        <boxGeometry args={[0.28, 2.4, 2.7]} />
        <meshStandardMaterial color="#efe6d9" roughness={0.92} />
      </mesh>
      {/* Oak Baseboard Left */}
      <mesh position={[-7.96, 0.16, 0]}>
        <boxGeometry args={[0.06, 0.24, 12.0]} />
        <meshStandardMaterial color="#b98d61" roughness={0.7} />
      </mesh>

      {/* Industrial Black-Mullioned Loft Windows + Daylight Glow */}
      {[-2.55, 1.8].map((wz, idx) => (
        <group key={idx} position={[-8.06, 2.55, wz]}>
          {/* Bright daylight pane */}
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[3.2, 2.3]} />
            <meshBasicMaterial color="#fff7e6" transparent opacity={0.88} />
          </mesh>
          {/* Frame & Mullions */}
          <mesh position={[0.06, 1.15, 0]}>
            <boxGeometry args={[0.1, 0.08, 3.3]} />
            <meshStandardMaterial color="#342d29" roughness={0.5} />
          </mesh>
          <mesh position={[0.06, -1.15, 0]}>
            <boxGeometry args={[0.14, 0.09, 3.3]} />
            <meshStandardMaterial color="#342d29" roughness={0.5} />
          </mesh>
          <mesh position={[0.06, 0, 0]}>
            <boxGeometry args={[0.08, 0.06, 3.25]} />
            <meshStandardMaterial color="#342d29" roughness={0.5} />
          </mesh>
          {[-1.6, -0.55, 0.55, 1.6].map((mz, j) => (
            <mesh key={j} position={[0.06, 0, mz]}>
              <boxGeometry args={[0.08, 2.34, 0.06]} />
              <meshStandardMaterial color="#342d29" roughness={0.5} />
            </mesh>
          ))}
          {/* Subtle warm sunbeam carpet on floor */}
          <mesh position={[2.2, -2.51, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[3.4, 2.9]} />
            <meshBasicMaterial color="#ffe9bc" transparent opacity={0.14} depthWrite={false} />
          </mesh>
        </group>
      ))}

      {/* Cutaway Low Rim on Front/Right Edges (Architectural Cross-Section Feel) */}
      <mesh position={[0, 0.08, 6.04]} receiveShadow>
        <boxGeometry args={[16.2, 0.16, 0.14]} />
        <meshStandardMaterial color="#dfd3c3" roughness={0.85} />
      </mesh>
      <mesh position={[8.04, 0.08, 0]} receiveShadow>
        <boxGeometry args={[0.14, 0.16, 12.2]} />
        <meshStandardMaterial color="#dfd3c3" roughness={0.85} />
      </mesh>

      {/* ================= STUDIO COFFEE BAR & LOUNGE (RIGHT FRONT) ================= */}
      <group position={[6.15, 0, 2.4]}>
        {/* Fluted Oak Counter Base */}
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.25, 1.04, 3.4]} />
          <meshStandardMaterial color="#b48356" roughness={0.72} />
        </mesh>
        {/* Decorative wooden slats on front of bar */}
        {Array.from({ length: 13 }).map((_, i) => (
          <mesh key={i} position={[-0.64, 0.52, -1.5 + i * 0.25]}>
            <boxGeometry args={[0.04, 0.96, 0.11]} />
            <meshStandardMaterial color="#9e6f45" roughness={0.75} />
          </mesh>
        ))}
        {/* Cream Marble Countertop */}
        <mesh position={[0, 1.08, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.4, 0.09, 3.55]} />
          <meshStandardMaterial color="#f5f0e8" roughness={0.35} metalness={0.05} />
        </mesh>

        {/* Brushed Steel Espresso Machine */}
        <group position={[0.05, 1.13, -0.1]}>
          <mesh position={[0, 0.26, 0]} castShadow>
            <boxGeometry args={[0.56, 0.52, 0.72]} />
            <meshStandardMaterial color="#d4cfc7" metalness={0.62} roughness={0.28} />
          </mesh>
          <mesh position={[-0.24, 0.34, 0]}>
            <boxGeometry args={[0.14, 0.2, 0.62]} />
            <meshStandardMaterial color="#2d2927" roughness={0.4} />
          </mesh>
          {/* Warm power light */}
          <mesh position={[-0.29, 0.44, 0.2]}>
            <sphereGeometry args={[0.025, 8, 8]} />
            <meshStandardMaterial color="#ff9d47" emissive="#ff8c2b" emissiveIntensity={2} />
          </mesh>
          {/* Ceramic Mug on Drip Tray */}
          <mesh position={[-0.22, 0.09, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.055, 0.13, 10]} />
            <meshStandardMaterial color="#c86442" roughness={0.5} />
          </mesh>
        </group>

        {/* Coffee Grinder */}
        <mesh position={[0.06, 1.32, 0.75]} castShadow>
          <cylinderGeometry args={[0.13, 0.16, 0.38, 10]} />
          <meshStandardMaterial color="#2c2928" roughness={0.45} />
        </mesh>
        <mesh position={[0.06, 1.56, 0.75]}>
          <coneGeometry args={[0.16, 0.18, 10]} />
          <meshStandardMaterial color="#594030" transparent opacity={0.72} roughness={0.2} />
        </mesh>

        {/* Stacked Ceramic Mugs */}
        {[
          [-0.1, 1.19, -0.95, '#f4efe6'],
          [0.14, 1.19, -1.08, '#5c8a6d'],
          [0.02, 1.31, -1.01, '#d89b52'],
        ].map(([mx, my, mz, mc], idx) => (
          <mesh key={idx} position={[mx, my, mz]} castShadow>
            <cylinderGeometry args={[0.065, 0.06, 0.12, 10]} />
            <meshStandardMaterial color={mc} roughness={0.45} />
          </mesh>
        ))}

        {/* Pastry Cloche */}
        <mesh position={[-0.08, 1.16, 1.25]} castShadow>
          <cylinderGeometry args={[0.24, 0.24, 0.04, 16]} />
          <meshStandardMaterial color="#ba8c5e" roughness={0.65} />
        </mesh>
        <mesh position={[-0.08, 1.28, 1.25]}>
          <sphereGeometry args={[0.21, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.32} roughness={0.1} />
        </mesh>
      </group>

      {/* Cozy Lounge Armchair & Round Coffee Table */}
      <group position={[3.8, 0, 4.3]} rotation={[0, -2.55, 0]}>
        {/* Legs */}
        {[
          [-0.36, 0.18, -0.32],
          [0.36, 0.18, -0.32],
          [-0.36, 0.18, 0.32],
          [0.36, 0.18, 0.32],
        ].map((p, i) => (
          <mesh key={i} position={p} castShadow>
            <cylinderGeometry args={[0.035, 0.025, 0.36, 8]} />
            <meshStandardMaterial color="#7d593c" roughness={0.7} />
          </mesh>
        ))}
        {/* Sage Upholstered Seat & Back */}
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.92, 0.2, 0.84]} />
          <meshStandardMaterial color="#6d8f75" roughness={0.92} />
        </mesh>
        <mesh position={[0, 0.78, -0.34]} castShadow>
          <boxGeometry args={[0.92, 0.62, 0.18]} />
          <meshStandardMaterial color="#64866c" roughness={0.92} />
        </mesh>
        <mesh position={[-0.41, 0.62, 0.04]} castShadow>
          <boxGeometry args={[0.14, 0.32, 0.72]} />
          <meshStandardMaterial color="#64866c" roughness={0.92} />
        </mesh>
        <mesh position={[0.41, 0.62, 0.04]} castShadow>
          <boxGeometry args={[0.14, 0.32, 0.72]} />
          <meshStandardMaterial color="#64866c" roughness={0.92} />
        </mesh>
        {/* Terracotta Throw Pillow */}
        <mesh position={[0.16, 0.66, -0.16]} rotation={[0.18, -0.25, 0.12]} castShadow>
          <boxGeometry args={[0.32, 0.28, 0.11]} />
          <meshStandardMaterial color="#d2734f" roughness={0.95} />
        </mesh>
      </group>

      {/* Round Side Table */}
      <group position={[4.85, 0, 3.65]}>
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.46, 0.46, 0.06, 20]} />
          <meshStandardMaterial color="#9c6e46" roughness={0.62} />
        </mesh>
        <mesh position={[0, 0.26, 0]} castShadow>
          <cylinderGeometry args={[0.055, 0.08, 0.52, 10]} />
          <meshStandardMaterial color="#3c322c" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.28, 0.3, 0.04, 16]} />
          <meshStandardMaterial color="#3c322c" roughness={0.5} />
        </mesh>
        {/* Magazine on table */}
        <mesh position={[0.06, 0.565, -0.04]} rotation={[0, 0.3, 0]}>
          <boxGeometry args={[0.3, 0.02, 0.22]} />
          <meshStandardMaterial color="#f5ece0" roughness={0.7} />
        </mesh>
      </group>

      {/* Hanging Pendant Lamps */}
      <PendantLamp position={[6.1, 3.4, 2.3]} />
      <PendantLamp position={[-0.5, 3.55, -2.9]} />

      {/* Lush Architectural Plants */}
      <PottedPlant position={[-7.25, 0, -5.1]} scale={1.15} variant="fiddle" />
      <PottedPlant position={[7.15, 0, -5.05]} scale={1.08} variant="fiddle" />
      <PottedPlant position={[-7.25, 0, 4.95]} scale={1.05} variant="snake" />
      <PottedPlant position={[7.0, 0, 4.85]} scale={0.95} variant="snake" />
      <PottedPlant position={[2.25, 0, -5.2]} scale={0.85} variant="snake" />

      {/* Ambient Daylight Motes & Espresso Steam (paused in Low-Power Mode) */}
      <AmbientParticles paused={lowPower} />
    </group>
  );
}
