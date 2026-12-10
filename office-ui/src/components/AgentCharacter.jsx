import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { AGENT_PROFILES, STATUS_META } from '../studioData.js';

function ProgressRing({ pct = 0, color = '#3c6ea8' }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct ?? 0));
  const offset = c - (clamped / 100) * c;
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r={r} fill="none" stroke="rgba(42,33,27,0.12)" strokeWidth="2.6" />
      <circle
        cx="12"
        cy="12"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}

export default function AgentCharacter({ agentId, agentState, selected, onSelect }) {
  const profile = AGENT_PROFILES[agentId];
  const rootRef = useRef();
  const bodyRef = useRef();
  const headRef = useRef();
  const leftArmRef = useRef();
  const rightArmRef = useRef();
  const leftLegRef = useRef();
  const rightLegRef = useRef();

  const status = agentState?.status || 'IDLE';
  const [hovered, setHovered] = useState(false);

  // Track DONE celebratory phase so they bounce happily
  const doneStartedAt = useRef(0);
  useEffect(() => {
    if (status === 'DONE') {
      doneStartedAt.current = performance.now();
    }
  }, [status]);

  const currentPos = useRef(new THREE.Vector3(...profile.chairPos));
  const targetPos = useRef(new THREE.Vector3(...profile.chairPos));

  useFrame(({ clock }, rawDelta) => {
    if (!rootRef.current) return;
    const dt = Math.min(rawDelta, 0.1);
    const t = clock.getElapsedTime();
    const phase = agentId.charCodeAt(0) * 0.7;

    // Determine whether this agent strolls to the coffee bar/lounge when IDLE
    const shouldLounge = status === 'IDLE' && profile.idleBehavior === 'lounge_walk';
    if (shouldLounge) {
      targetPos.current.set(...profile.loungePos);
    } else {
      targetPos.current.set(...profile.chairPos);
    }

    const dist = currentPos.current.distanceTo(targetPos.current);
    const walking = dist > 0.06;

    if (walking) {
      const dir = targetPos.current.clone().sub(currentPos.current);
      const step = Math.min(dist, dt * 1.9);
      dir.normalize();
      currentPos.current.addScaledVector(dir, step);
      const desiredRot = Math.atan2(dir.x, dir.z);
      rootRef.current.rotation.y = THREE.MathUtils.lerp(rootRef.current.rotation.y, desiredRot, Math.min(1, dt * 8));
    } else {
      const desiredRot = shouldLounge ? profile.loungeRotY : profile.chairRotY;
      rootRef.current.rotation.y = THREE.MathUtils.lerp(rootRef.current.rotation.y, desiredRot, Math.min(1, dt * 6));
    }

    rootRef.current.position.copy(currentPos.current);

    // Posture height: seated at desk vs standing in lounge
    const standing = walking || shouldLounge;
    const baseY = standing ? 0.0 : -0.14;
    let bounceY = 0;

    if (walking) {
      bounceY = Math.abs(Math.sin(t * 9)) * 0.055;
    } else if (status === 'DONE') {
      const elapsedDone = (performance.now() - doneStartedAt.current) / 1000;
      bounceY = elapsedDone < 2.2 ? Math.abs(Math.sin(t * 7)) * 0.14 : Math.sin(t * 2.2 + phase) * 0.02;
    } else if (status === 'WORKING') {
      bounceY = Math.sin(t * 3.8 + phase) * 0.012;
    } else {
      bounceY = Math.sin(t * 1.8 + phase) * 0.015;
    }

    if (bodyRef.current) {
      bodyRef.current.position.y = baseY + bounceY;
    }

    // Head look-around / focus
    if (headRef.current) {
      if (status === 'WORKING') {
        headRef.current.rotation.y = Math.sin(t * 1.3 + phase) * 0.16;
        headRef.current.rotation.x = 0.09 + Math.sin(t * 2.6) * 0.03;
      } else if (status === 'ERROR') {
        headRef.current.rotation.y = Math.sin(t * 5.5) * 0.22;
        headRef.current.rotation.x = -0.04;
      } else {
        headRef.current.rotation.y = Math.sin(t * 0.85 + phase) * 0.34;
        headRef.current.rotation.x = Math.sin(t * 0.6 + phase) * 0.05;
      }
    }

    // Arms animation
    if (leftArmRef.current && rightArmRef.current) {
      if (walking) {
        leftArmRef.current.rotation.x = Math.sin(t * 9) * 0.5;
        rightArmRef.current.rotation.x = -Math.sin(t * 9) * 0.5;
      } else if (status === 'WORKING') {
        // Typing / sketching / directing
        leftArmRef.current.rotation.x = -1.08 + Math.sin(t * 11 + phase) * 0.12;
        rightArmRef.current.rotation.x = -1.08 + Math.cos(t * 12 + phase) * 0.12;
      } else if (status === 'DONE') {
        // Brief celebratory raised arms
        leftArmRef.current.rotation.x = -2.2 + Math.sin(t * 6) * 0.15;
        rightArmRef.current.rotation.x = -2.2 - Math.sin(t * 6) * 0.15;
      } else if (profile.idleBehavior === 'desk_coffee' || shouldLounge) {
        // Sipping coffee mug periodically with right arm
        const sip = Math.max(0, Math.sin(t * 1.1 + phase));
        leftArmRef.current.rotation.x = -0.3;
        rightArmRef.current.rotation.x = -0.7 - sip * 0.55;
      } else {
        leftArmRef.current.rotation.x = -0.45;
        rightArmRef.current.rotation.x = -0.45;
      }
    }

    // Legs animation (walking vs seated)
    if (leftLegRef.current && rightLegRef.current) {
      if (walking) {
        leftLegRef.current.rotation.x = -Math.sin(t * 9) * 0.55;
        rightLegRef.current.rotation.x = Math.sin(t * 9) * 0.55;
      } else if (standing) {
        leftLegRef.current.rotation.x = 0;
        rightLegRef.current.rotation.x = 0;
      } else {
        // Seated knees bent forward
        leftLegRef.current.rotation.x = -1.25;
        rightLegRef.current.rotation.x = -1.25;
      }
    }
  });

  const { outfit } = profile;
  const statusMeta = STATUS_META[status] || STATUS_META.IDLE;
  const showMug =
    status === 'IDLE' && (profile.idleBehavior === 'desk_coffee' || profile.idleBehavior === 'lounge_walk');

  const shortTask =
    agentState?.task_summary && agentState.task_summary.length > 30
      ? agentState.task_summary.slice(0, 29) + '…'
      : agentState?.task_summary || profile.zone;

  return (
    <group
      ref={rootRef}
      position={profile.chairPos}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(agentId);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      <group ref={bodyRef}>
        {/* Legs */}
        <group ref={leftLegRef} position={[-0.12, 0.44, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <boxGeometry args={[0.14, 0.44, 0.15]} />
            <meshStandardMaterial color={outfit.pants} roughness={0.82} />
          </mesh>
          <mesh position={[0, -0.43, 0.04]} castShadow>
            <boxGeometry args={[0.15, 0.08, 0.22]} />
            <meshStandardMaterial color="#2f2926" roughness={0.6} />
          </mesh>
        </group>
        <group ref={rightLegRef} position={[0.12, 0.44, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <boxGeometry args={[0.14, 0.44, 0.15]} />
            <meshStandardMaterial color={outfit.pants} roughness={0.82} />
          </mesh>
          <mesh position={[0, -0.43, 0.04]} castShadow>
            <boxGeometry args={[0.15, 0.08, 0.22]} />
            <meshStandardMaterial color="#2f2926" roughness={0.6} />
          </mesh>
        </group>

        {/* Torso / Signature Outfit */}
        <mesh position={[0, 0.78, 0]} castShadow>
          <boxGeometry args={[0.42, 0.54, 0.24]} />
          <meshStandardMaterial color={outfit.top} roughness={0.78} />
        </mesh>
        {/* Inner shirt / collar accent */}
        <mesh position={[0, 0.82, 0.115]}>
          <boxGeometry args={[0.14, 0.42, 0.03]} />
          <meshStandardMaterial color={outfit.inner} roughness={0.75} />
        </mesh>
        {/* Hoodie collar for Devon */}
        {outfit.accessory === 'hoodie' && (
          <mesh position={[0, 1.03, -0.06]} castShadow>
            <boxGeometry args={[0.38, 0.14, 0.22]} />
            <meshStandardMaterial color="#383c45" roughness={0.85} />
          </mesh>
        )}

        {/* Left Arm */}
        <group ref={leftArmRef} position={[-0.27, 0.96, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <boxGeometry args={[0.12, 0.4, 0.12]} />
            <meshStandardMaterial color={outfit.top} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.4, 0]}>
            <sphereGeometry args={[0.062, 8, 8]} />
            <meshStandardMaterial color={outfit.skin} roughness={0.7} />
          </mesh>
        </group>

        {/* Right Arm (+ optional coffee mug when idle) */}
        <group ref={rightArmRef} position={[0.27, 0.96, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <boxGeometry args={[0.12, 0.4, 0.12]} />
            <meshStandardMaterial color={outfit.top} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.4, 0]}>
            <sphereGeometry args={[0.062, 8, 8]} />
            <meshStandardMaterial color={outfit.skin} roughness={0.7} />
          </mesh>
          {showMug && (
            <mesh position={[0, -0.42, 0.08]} castShadow>
              <cylinderGeometry args={[0.055, 0.05, 0.11, 10]} />
              <meshStandardMaterial color="#f5efe6" roughness={0.4} />
            </mesh>
          )}
        </group>

        {/* Head + Hair + Accessories */}
        <group ref={headRef} position={[0, 1.24, 0]}>
          {/* Face */}
          <mesh castShadow>
            <boxGeometry args={[0.32, 0.34, 0.32]} />
            <meshStandardMaterial color={outfit.skin} roughness={0.72} />
          </mesh>
          {/* Minimal expressive eyes */}
          <mesh position={[-0.075, 0.02, 0.165]}>
            <sphereGeometry args={[0.022, 8, 8]} />
            <meshStandardMaterial color="#251f1c" />
          </mesh>
          <mesh position={[0.075, 0.02, 0.165]}>
            <sphereGeometry args={[0.022, 8, 8]} />
            <meshStandardMaterial color="#251f1c" />
          </mesh>

          {/* Hair crown */}
          <mesh position={[0, 0.14, -0.01]} castShadow>
            <boxGeometry args={[0.35, 0.14, 0.35]} />
            <meshStandardMaterial color={outfit.hair} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.02, -0.15]} castShadow>
            <boxGeometry args={[0.34, 0.28, 0.08]} />
            <meshStandardMaterial color={outfit.hair} roughness={0.85} />
          </mesh>
          {outfit.hairStyle === 'bun' && (
            <mesh position={[0, 0.21, -0.15]} castShadow>
              <sphereGeometry args={[0.1, 10, 10]} />
              <meshStandardMaterial color={outfit.hair} roughness={0.85} />
            </mesh>
          )}
          {(outfit.hairStyle === 'bob' || outfit.hairStyle === 'long') && (
            <>
              <mesh position={[-0.17, -0.04, -0.02]}>
                <boxGeometry args={[0.06, outfit.hairStyle === 'long' ? 0.34 : 0.22, 0.28]} />
                <meshStandardMaterial color={outfit.hair} roughness={0.85} />
              </mesh>
              <mesh position={[0.17, -0.04, -0.02]}>
                <boxGeometry args={[0.06, outfit.hairStyle === 'long' ? 0.34 : 0.22, 0.28]} />
                <meshStandardMaterial color={outfit.hair} roughness={0.85} />
              </mesh>
            </>
          )}

          {/* Elena's Glasses */}
          {outfit.accessory === 'glasses' && (
            <group position={[0, 0.02, 0.175]}>
              <mesh position={[-0.075, 0, 0]}>
                <torusGeometry args={[0.052, 0.009, 6, 16]} />
                <meshStandardMaterial color="#2a2420" metalness={0.5} roughness={0.3} />
              </mesh>
              <mesh position={[0.075, 0, 0]}>
                <torusGeometry args={[0.052, 0.009, 6, 16]} />
                <meshStandardMaterial color="#2a2420" metalness={0.5} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, 0]}>
                <boxGeometry args={[0.045, 0.012, 0.01]} />
                <meshStandardMaterial color="#2a2420" />
              </mesh>
            </group>
          )}

          {/* Marcus's Studio Headphones */}
          {outfit.accessory === 'headphones' && (
            <group>
              <mesh position={[0, 0.16, 0]}>
                <torusGeometry args={[0.185, 0.022, 8, 20, Math.PI]} />
                <meshStandardMaterial color="#252324" roughness={0.4} />
              </mesh>
              <mesh position={[-0.185, 0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.075, 0.075, 0.055, 12]} />
                <meshStandardMaterial color="#c86442" roughness={0.45} />
              </mesh>
              <mesh position={[0.185, 0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.075, 0.075, 0.055, 12]} />
                <meshStandardMaterial color="#c86442" roughness={0.45} />
              </mesh>
            </group>
          )}

          {/* Maya's Comms Headset */}
          {outfit.accessory === 'headset' && (
            <group>
              <mesh position={[0.175, 0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.045, 0.045, 0.035, 10]} />
                <meshStandardMaterial color="#2c3038" roughness={0.4} />
              </mesh>
              <mesh position={[0.12, -0.05, 0.14]} rotation={[0, -0.5, 0]}>
                <boxGeometry args={[0.15, 0.014, 0.014]} />
                <meshStandardMaterial color="#2c3038" roughness={0.4} />
              </mesh>
            </group>
          )}
        </group>

        {/* Selection Plumbob-Inspired Subtle Studio Diamond (when selected/hovered) */}
        {(selected || hovered) && (
          <mesh position={[0, 1.82, 0]} rotation={[0, Math.PI / 4, 0]}>
            <octahedronGeometry args={[0.11, 0]} />
            <meshStandardMaterial
              color={statusMeta.color}
              emissive={statusMeta.color}
              emissiveIntensity={0.85}
              roughness={0.25}
            />
          </mesh>
        )}
      </group>

      {/* Floating Status Pill / Progress Ring / Alert Badge */}
      <Html
        position={[0, status === 'IDLE' ? 2.15 : 2.32, 0]}
        center
        distanceFactor={15}
        style={{ pointerEvents: 'none' }}
      >
        {status === 'WORKING' ? (
          <div
            className="agent-float-pill working"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(agentId);
            }}
          >
            <ProgressRing pct={agentState?.progress_pct ?? 0} color={statusMeta.color} />
            <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#2a211b', lineHeight: 1.1 }}>
                {profile.name}{' '}
                <span className="mono" style={{ color: '#3c6ea8', fontWeight: 600 }}>
                  {Math.round(agentState?.progress_pct ?? 0)}%
                </span>
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  color: '#6f5f52',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {shortTask}
              </span>
            </div>
          </div>
        ) : status === 'DONE' ? (
          <div
            className="agent-float-pill done"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(agentId);
            }}
          >
            <span
              style={{
                width: 20,
                height: 20,
                borderRadius: 999,
                background: '#2e8b57',
                color: '#fff',
                display: 'grid',
                placeItems: 'center',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              ✓
            </span>
            <span>{profile.name} · Done</span>
          </div>
        ) : status === 'ERROR' ? (
          <div
            className="agent-float-pill error"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(agentId);
            }}
          >
            <span
              style={{
                width: 20,
                height: 20,
                borderRadius: 999,
                background: '#c6453d',
                color: '#fff',
                display: 'grid',
                placeItems: 'center',
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              !
            </span>
            <span>{profile.name} · Alert</span>
          </div>
        ) : (
          <div
            className="agent-float-pill"
            style={{
              opacity: hovered || selected ? 1 : 0.78,
              padding: '4px 10px',
              fontSize: 11,
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(agentId);
            }}
          >
            <span className="status-dot" style={{ background: statusMeta.color }} />
            <span>{profile.name}</span>
          </div>
        )}
      </Html>
    </group>
  );
}
