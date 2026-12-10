import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, OrthographicCamera } from '@react-three/drei';
import StudioRoom from './StudioRoom.jsx';
import DepartmentDesks from './DepartmentDesks.jsx';
import AgentCharacter from './AgentCharacter.jsx';
import { AGENT_ORDER } from '../studioData.js';

const DEFAULT_CAM_POS = [18, 16.5, 18];
const DEFAULT_TARGET = [0, 0.7, 0.1];
const DEFAULT_ZOOM = 44;

/**
 * Hard 30 FPS performance guardrail so GPU/CPU stays free for local FFmpeg renders.
 * Combined with frameloop="demand", Three.js renders at most 30 frames/sec.
 */
function FrameRateCap({ fps = 30 }) {
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const intervalMs = Math.round(1000 / fps);
    let rafId = 0;
    let last = 0;
    const tick = (now) => {
      if (now - last >= intervalMs) {
        last = now;
        invalidate();
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [fps, invalidate]);

  return null;
}

const CameraRig = forwardRef(function CameraRig(_, ref) {
  const controlsRef = useRef();
  const camera = useThree((s) => s.camera);

  useImperativeHandle(ref, () => ({
    reset() {
      camera.position.set(...DEFAULT_CAM_POS);
      camera.zoom = DEFAULT_ZOOM;
      camera.updateProjectionMatrix();
      if (controlsRef.current) {
        controlsRef.current.target.set(...DEFAULT_TARGET);
        controlsRef.current.update();
      }
    },
  }));

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={DEFAULT_TARGET}
      enableDamping
      dampingFactor={0.08}
      enablePan
      screenSpacePanning
      minZoom={28}
      maxZoom={84}
      minPolarAngle={Math.PI / 5.5}
      maxPolarAngle={Math.PI / 2.45}
      minAzimuthAngle={-Math.PI / 14}
      maxAzimuthAngle={Math.PI / 1.85}
    />
  );
});

const OfficeScene = forwardRef(function OfficeScene(
  { officeState, selectedAgentId, onSelectAgent },
  ref
) {
  const lowPower = Boolean(officeState?.low_power_mode);

  return (
    <Canvas
      frameloop="demand"
      shadows={!lowPower}
      dpr={lowPower ? 1 : [1, 1.75]}
      gl={{ antialias: !lowPower, powerPreference: lowPower ? 'low-power' : 'default' }}
      onPointerMissed={() => onSelectAgent(null)}
    >
      <FrameRateCap fps={30} />
      <OrthographicCamera
        makeDefault
        position={DEFAULT_CAM_POS}
        zoom={DEFAULT_ZOOM}
        near={-40}
        far={120}
      />
      <CameraRig ref={ref} />

      {/* Warm Daylight Creative Studio Lighting */}
      <hemisphereLight args={['#fff6e8', '#c8b49b', 0.92]} />
      <ambientLight intensity={0.28} color="#fff2de" />

      {/* Main Sunlight through Left Loft Windows */}
      <directionalLight
        position={[-14, 20, 9]}
        intensity={1.55}
        color="#fff0d4"
        castShadow={!lowPower}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-13}
        shadow-camera-right={13}
        shadow-camera-top={13}
        shadow-camera-bottom={-13}
        shadow-bias={-0.0005}
      />

      {/* Soft Cool Architectural Fill from Front-Right */}
      <directionalLight position={[12, 10, 14]} intensity={0.42} color="#dce8f8" />

      {/* Warm Pendant Pool above Coffee Bar */}
      {!lowPower && <pointLight position={[6.1, 3.0, 2.3]} intensity={1.1} distance={7} color="#ffcf8c" />}

      {/* Cutaway Architecture & Decor */}
      <StudioRoom lowPower={lowPower} />

      {/* 5 Department Desks */}
      <DepartmentDesks
        agents={officeState?.agents}
        selectedAgentId={selectedAgentId}
        onSelectAgent={onSelectAgent}
      />

      {/* 5 Animated 3D Corporate Agents */}
      {AGENT_ORDER.map((id) => (
        <AgentCharacter
          key={id}
          agentId={id}
          agentState={officeState?.agents?.[id]}
          selected={selectedAgentId === id}
          onSelect={onSelectAgent}
        />
      ))}
    </Canvas>
  );
});

export default OfficeScene;
