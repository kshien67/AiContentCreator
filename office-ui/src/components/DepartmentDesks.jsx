import React, { useMemo } from 'react';
import { createScreenTexture } from '../utils/textures.js';

function DeskShell({ position, width = 2.45, depth = 1.15, topColor = '#c89b6e', legColor = '#3a322d', selected = false }) {
  return (
    <group position={position}>
      {/* Tabletop */}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, 0.08, depth]} />
        <meshStandardMaterial color={topColor} roughness={0.62} />
      </mesh>
      {/* Subtle selection floor halo */}
      {selected && (
        <mesh position={[0, 0.05, 0.38]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.22, 1.36, 36]} />
          <meshBasicMaterial color="#c86442" transparent opacity={0.62} />
        </mesh>
      )}
      {/* 4 tapered architectural legs */}
      {[
        [-width / 2 + 0.14, 0.38, -depth / 2 + 0.12],
        [width / 2 - 0.14, 0.38, -depth / 2 + 0.12],
        [-width / 2 + 0.14, 0.38, depth / 2 - 0.12],
        [width / 2 - 0.14, 0.38, depth / 2 - 0.12],
      ].map((p, idx) => (
        <mesh key={idx} position={p} castShadow>
          <boxGeometry args={[0.075, 0.76, 0.075]} />
          <meshStandardMaterial color={legColor} roughness={0.55} />
        </mesh>
      ))}
    </group>
  );
}

function OfficeChair({ position, color = '#4c4540' }) {
  return (
    <group position={position}>
      {/* Base star & stem */}
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.28, 0.3, 0.05, 10]} />
        <meshStandardMaterial color="#342f2c" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.38, 8]} />
        <meshStandardMaterial color="#4a433f" metalness={0.5} roughness={0.4} />
      </mesh>
      {/* Seat */}
      <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.56, 0.09, 0.54]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      {/* Backrest (facing desk at -Z, so backrest is at +Z) */}
      <mesh position={[0, 0.84, 0.24]} castShadow>
        <boxGeometry args={[0.54, 0.64, 0.08]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
    </group>
  );
}

export default function DepartmentDesks({ agents, selectedAgentId, onSelectAgent }) {
  const timelineTex = useMemo(() => createScreenTexture('timeline'), []);
  const analyticsTex = useMemo(() => createScreenTexture('analytics'), []);
  const coverTex = useMemo(() => createScreenTexture('cover'), []);
  const screeningTex = useMemo(() => createScreenTexture('screening'), []);

  const isWorking = (id) => agents?.[id]?.status === 'WORKING';
  const isError = (id) => agents?.[id]?.status === 'ERROR';

  return (
    <group>
      {/* ================= 1. ELENA — RESEARCH LIBRARY ================= */}
      <group onClick={(e) => { e.stopPropagation(); onSelectAgent('elena'); }}>
        <DeskShell
          position={[-5.1, 0, -3.2]}
          topColor="#c89b6e"
          selected={selectedAgentId === 'elena'}
        />
        <OfficeChair position={[-5.1, 0, -2.3]} color="#2f4362" />

        {/* Wall-mounted Corkboard with pinned research cards */}
        <group position={[-5.1, 2.35, -5.9]}>
          <mesh castShadow>
            <boxGeometry args={[2.3, 1.35, 0.07]} />
            <meshStandardMaterial color="#8f6340" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0, 0.04]}>
            <boxGeometry args={[2.12, 1.18, 0.02]} />
            <meshStandardMaterial color="#c99765" roughness={0.95} />
          </mesh>
          {[
            [-0.68, 0.25, '#fff6df', 0.06],
            [-0.12, 0.3, '#f7d6c4', -0.05],
            [0.48, 0.22, '#dcead9', 0.04],
            [-0.45, -0.25, '#dde6f5', -0.04],
            [0.25, -0.22, '#fae3b4', 0.07],
          ].map(([cx, cy, col, rot], idx) => (
            <mesh key={idx} position={[cx, cy, 0.06]} rotation={[0, 0, rot]}>
              <boxGeometry args={[0.42, 0.32, 0.015]} />
              <meshStandardMaterial color={col} roughness={0.8} />
            </mesh>
          ))}
        </group>

        {/* Tall Research Bookshelf */}
        <group position={[-6.85, 0, -4.35]} rotation={[0, 0.45, 0]}>
          <mesh position={[0, 1.3, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.1, 2.6, 0.44]} />
            <meshStandardMaterial color="#9e6f47" roughness={0.72} />
          </mesh>
          {[0.45, 1.05, 1.65, 2.2].map((sy, r) => (
            <group key={r} position={[0, sy, 0.06]}>
              {['#2d4263', '#c86442', '#5c8a6d', '#e4b863', '#7c5c4c'].map((bc, bi) => (
                <mesh key={bi} position={[-0.36 + bi * 0.18, 0.18, 0]} castShadow>
                  <boxGeometry args={[0.13, 0.32 + ((r + bi) % 3) * 0.05, 0.3]} />
                  <meshStandardMaterial color={bc} roughness={0.8} />
                </mesh>
              ))}
            </group>
          ))}
        </group>

        {/* Elena's Laptop + Brass Banker Lamp + Notebook */}
        <group position={[-5.1, 0.82, -3.25]}>
          <mesh position={[0, 0.02, 0.12]} castShadow>
            <boxGeometry args={[0.62, 0.03, 0.42]} />
            <meshStandardMaterial color="#d4d1cb" metalness={0.5} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.22, -0.07]} rotation={[-0.22, 0, 0]} castShadow>
            <boxGeometry args={[0.62, 0.42, 0.03]} />
            <meshStandardMaterial color="#35373d" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.22, -0.05]} rotation={[-0.22, 0, 0]}>
            <planeGeometry args={[0.56, 0.36]} />
            <meshStandardMaterial
              color="#eaf1fb"
              emissive={isWorking('elena') ? '#7da6e0' : '#4a6080'}
              emissiveIntensity={isWorking('elena') ? 0.9 : 0.25}
            />
          </mesh>
          {/* Brass Desk Lamp */}
          <mesh position={[-0.85, 0.04, -0.2]} castShadow>
            <cylinderGeometry args={[0.12, 0.14, 0.05, 12]} />
            <meshStandardMaterial color="#cfa05a" metalness={0.65} roughness={0.3} />
          </mesh>
          <mesh position={[-0.85, 0.26, -0.2]}>
            <cylinderGeometry args={[0.02, 0.02, 0.42, 8]} />
            <meshStandardMaterial color="#cfa05a" metalness={0.65} roughness={0.3} />
          </mesh>
          <mesh position={[-0.82, 0.46, -0.15]} rotation={[0.2, 0, -0.25]} castShadow>
            <coneGeometry args={[0.15, 0.14, 12]} />
            <meshStandardMaterial color="#466e56" roughness={0.45} />
          </mesh>
          {/* Stacked Notebooks */}
          <mesh position={[0.78, 0.03, 0.12]} rotation={[0, -0.2, 0]} castShadow>
            <boxGeometry args={[0.38, 0.05, 0.48]} />
            <meshStandardMaterial color="#2d4263" roughness={0.85} />
          </mesh>
        </group>
      </group>

      {/* ================= 2. MARCUS — SCREENING ROOM ================= */}
      <group onClick={(e) => { e.stopPropagation(); onSelectAgent('marcus'); }}>
        <DeskShell
          position={[-0.5, 0, -3.2]}
          width={2.55}
          topColor="#8d6546"
          legColor="#252120"
          selected={selectedAgentId === 'marcus'}
        />
        <OfficeChair position={[-0.5, 0, -2.3]} color="#2c2827" />

        {/* Large Cinema Screening Monitor */}
        <group position={[-0.5, 0.82, -3.55]}>
          <mesh position={[0, 0.16, 0]}>
            <boxGeometry args={[0.14, 0.34, 0.1]} />
            <meshStandardMaterial color="#252427" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.02, 0]}>
            <boxGeometry args={[0.45, 0.03, 0.28]} />
            <meshStandardMaterial color="#252427" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.56, 0.04]} castShadow>
            <boxGeometry args={[1.52, 0.86, 0.06]} />
            <meshStandardMaterial color="#1f1e21" roughness={0.38} />
          </mesh>
          <mesh position={[0, 0.56, 0.075]}>
            <planeGeometry args={[1.42, 0.76]} />
            <meshStandardMaterial
              map={screeningTex}
              emissive="#ffffff"
              emissiveMap={screeningTex}
              emissiveIntensity={isWorking('marcus') ? 0.85 : 0.35}
            />
          </mesh>
          {/* Director Clapperboard */}
          <group position={[-0.95, 0.14, 0.36]} rotation={[0, 0.35, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.34, 0.26, 0.03]} />
              <meshStandardMaterial color="#252427" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.145, 0]}>
              <boxGeometry args={[0.34, 0.055, 0.032]} />
              <meshStandardMaterial color="#f2eee6" roughness={0.5} />
            </mesh>
          </group>
          {/* Studio Keyboard */}
          <mesh position={[0, 0.02, 0.44]}>
            <boxGeometry args={[0.64, 0.025, 0.22]} />
            <meshStandardMaterial color="#2c2b2f" roughness={0.5} />
          </mesh>
        </group>
      </group>

      {/* ================= 3. DEVON — EDITING BAY ================= */}
      <group onClick={(e) => { e.stopPropagation(); onSelectAgent('devon'); }}>
        <DeskShell
          position={[4.5, 0, -3.1]}
          width={3.1}
          depth={1.3}
          topColor="#5c4738"
          legColor="#222429"
          selected={selectedAgentId === 'devon'}
        />
        <OfficeChair position={[4.5, 0, -2.15]} color="#3b4049" />

        {/* Dual Ultrawide Monitors */}
        <group position={[4.5, 0.82, -3.48]}>
          {/* Left Ultrawide */}
          <group position={[-0.64, 0.52, 0.08]} rotation={[0, 0.2, 0]}>
            <mesh castShadow>
              <boxGeometry args={[1.26, 0.58, 0.055]} />
              <meshStandardMaterial color="#1e2026" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0, 0.032]}>
              <planeGeometry args={[1.18, 0.5]} />
              <meshStandardMaterial
                map={timelineTex}
                emissive="#ffffff"
                emissiveMap={timelineTex}
                emissiveIntensity={isWorking('devon') ? 1.05 : 0.35}
              />
            </mesh>
          </group>
          {/* Right Ultrawide */}
          <group position={[0.64, 0.52, 0.08]} rotation={[0, -0.2, 0]}>
            <mesh castShadow>
              <boxGeometry args={[1.26, 0.58, 0.055]} />
              <meshStandardMaterial color="#1e2026" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0, 0.032]}>
              <planeGeometry args={[1.18, 0.5]} />
              <meshStandardMaterial
                map={timelineTex}
                emissive="#ffffff"
                emissiveMap={timelineTex}
                emissiveIntensity={isWorking('devon') ? 0.95 : 0.32}
              />
            </mesh>
          </group>
          {/* Dual Monitor Stand */}
          <mesh position={[0, 0.24, -0.02]}>
            <boxGeometry args={[0.12, 0.48, 0.1]} />
            <meshStandardMaterial color="#252830" roughness={0.45} />
          </mesh>
          {/* Studio Reference Speakers */}
          {[-1.34, 1.34].map((sx, idx) => (
            <group key={idx} position={[sx, 0.2, 0.14]} rotation={[0, idx === 0 ? 0.28 : -0.28, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.24, 0.38, 0.26]} />
                <meshStandardMaterial color="#292b30" roughness={0.55} />
              </mesh>
              <mesh position={[0, -0.05, 0.135]}>
                <cylinderGeometry args={[0.075, 0.075, 0.02, 12]} rotation={[Math.PI / 2, 0, 0]} />
                <meshStandardMaterial color="#d79b42" roughness={0.5} />
              </mesh>
            </group>
          ))}
          {/* Workstation PC Tower on floor right */}
          <group position={[1.26, -0.52, 0.35]}>
            <mesh castShadow>
              <boxGeometry args={[0.32, 0.62, 0.54]} />
              <meshStandardMaterial color="#23262d" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.18, 0.275]}>
              <boxGeometry args={[0.22, 0.03, 0.015]} />
              <meshStandardMaterial
                color={isWorking('devon') ? '#f59e0b' : '#58a6ff'}
                emissive={isWorking('devon') ? '#f59e0b' : '#58a6ff'}
                emissiveIntensity={isWorking('devon') ? 2.2 : 0.7}
              />
            </mesh>
          </group>
          {/* Editing Keyboard + Jog Wheel */}
          <mesh position={[-0.08, 0.02, 0.54]}>
            <boxGeometry args={[0.7, 0.025, 0.22]} />
            <meshStandardMaterial color="#2b2d34" roughness={0.5} />
          </mesh>
          <mesh position={[0.48, 0.035, 0.54]}>
            <cylinderGeometry args={[0.09, 0.1, 0.04, 14]} />
            <meshStandardMaterial color="#3c404a" metalness={0.5} roughness={0.35} />
          </mesh>
        </group>
      </group>

      {/* ================= 4. CHLOE — DESIGN STUDIO ================= */}
      <group onClick={(e) => { e.stopPropagation(); onSelectAgent('chloe'); }}>
        <DeskShell
          position={[-4.4, 0, 2.35]}
          width={2.5}
          topColor="#d9b28a"
          legColor="#f3ede4"
          selected={selectedAgentId === 'chloe'}
        />
        <OfficeChair position={[-4.4, 0, 3.25]} color="#c86442" />

        {/* Angled Pen Display Drawing Tablet */}
        <group position={[-4.4, 0.82, 2.25]}>
          <group position={[0, 0.18, 0.05]} rotation={[-0.85, 0, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.96, 0.64, 0.045]} />
              <meshStandardMaterial color="#2b2928" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0, 0.026]}>
              <planeGeometry args={[0.88, 0.56]} />
              <meshStandardMaterial
                map={coverTex}
                emissive="#ffffff"
                emissiveMap={coverTex}
                emissiveIntensity={isWorking('chloe') ? 0.95 : 0.35}
              />
            </mesh>
          </group>
          {/* Pantone Color Swatch Board Stand */}
          <group position={[-0.88, 0.28, -0.22]} rotation={[0, 0.32, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.52, 0.56, 0.04]} />
              <meshStandardMaterial color="#f6f1e8" roughness={0.75} />
            </mesh>
            {[
              [-0.14, 0.14, '#c86442'],
              [0.14, 0.14, '#e5b55d'],
              [-0.14, -0.1, '#5c8a6d'],
              [0.14, -0.1, '#2d4263'],
            ].map(([sx, sy, sc], idx) => (
              <mesh key={idx} position={[sx, sy, 0.025]}>
                <boxGeometry args={[0.2, 0.18, 0.01]} />
                <meshStandardMaterial color={sc} roughness={0.6} />
              </mesh>
            ))}
          </group>
          {/* Studio Mini Ring Light */}
          <group position={[0.9, 0.42, -0.22]} rotation={[0, -0.35, 0]}>
            <mesh position={[0, -0.22, 0]}>
              <cylinderGeometry args={[0.022, 0.025, 0.44, 8]} />
              <meshStandardMaterial color="#3c3530" roughness={0.5} />
            </mesh>
            <mesh>
              <torusGeometry args={[0.18, 0.025, 8, 24]} />
              <meshStandardMaterial
                color="#fff6e3"
                emissive="#ffe3ad"
                emissiveIntensity={isWorking('chloe') ? 1.8 : 0.6}
              />
            </mesh>
          </group>
        </group>
      </group>

      {/* ================= 5. MAYA — GROWTH & OPS DESK ================= */}
      <group onClick={(e) => { e.stopPropagation(); onSelectAgent('maya'); }}>
        <DeskShell
          position={[0.3, 0, 2.35]}
          width={2.5}
          topColor="#f5efe6"
          legColor="#b88d60"
          selected={selectedAgentId === 'maya'}
        />
        <OfficeChair position={[0.3, 0, 3.25]} color="#537862" />

        {/* Analytics Monitor + Vertical Reel Preview Display */}
        <group position={[0.3, 0.82, 2.02]}>
          {/* Main Analytics Screen */}
          <group position={[-0.22, 0.44, 0]}>
            <mesh position={[0, -0.28, -0.02]}>
              <boxGeometry args={[0.1, 0.34, 0.08]} />
              <meshStandardMaterial color="#d2ccc2" metalness={0.4} roughness={0.4} />
            </mesh>
            <mesh castShadow>
              <boxGeometry args={[1.08, 0.62, 0.05]} />
              <meshStandardMaterial color="#e8e3da" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0, 0.03]}>
              <planeGeometry args={[1.0, 0.54]} />
              <meshStandardMaterial
                map={analyticsTex}
                emissive="#ffffff"
                emissiveMap={analyticsTex}
                emissiveIntensity={isWorking('maya') ? 0.95 : 0.38}
              />
            </mesh>
          </group>
          {/* Vertical 9:16 Reels Preview Monitor */}
          <group position={[0.68, 0.42, 0.08]} rotation={[0, -0.26, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.42, 0.68, 0.045]} />
              <meshStandardMaterial color="#2a292d" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0, 0.026]}>
              <planeGeometry args={[0.36, 0.6]} />
              <meshStandardMaterial
                map={coverTex}
                emissive={isError('maya') ? '#ff5544' : '#ffffff'}
                emissiveMap={isError('maya') ? undefined : coverTex}
                emissiveIntensity={isError('maya') ? 1.1 : 0.4}
              />
            </mesh>
          </group>
          {/* Small Desk Succulent */}
          <group position={[-0.95, 0.08, 0.25]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.09, 0.075, 0.14, 10]} />
              <meshStandardMaterial color="#d98966" roughness={0.8} />
            </mesh>
            <mesh position={[0, 0.1, 0]}>
              <dodecahedronGeometry args={[0.09, 0]} />
              <meshStandardMaterial color="#5c8a6d" roughness={0.75} />
            </mesh>
          </group>
          {/* Desk Alert Beacon when Maya hits QA Error */}
          {isError('maya') && (
            <mesh position={[0.98, 0.1, 0.35]}>
              <sphereGeometry args={[0.09, 12, 12]} />
              <meshStandardMaterial color="#e0463c" emissive="#ff3b30" emissiveIntensity={2.4} />
            </mesh>
          )}
        </group>
      </group>
    </group>
  );
}
