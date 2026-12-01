import React, { Component, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";

export type SpatialSceneKey =
  | "crosswalk"
  | "medicine"
  | "low_battery"
  | "exit_sign"
  | "crowded";

export interface SpatialSceneDescriptor {
  id: string;
  key: SpatialSceneKey;
  tag: string;
  shortLabel: string;
  title: string;
  caption: string;
  hudBadge: string;
  latencyLabel: string;
  guidanceCaption: string;
  tone: "emerald" | "amber" | "coral";
}

interface SpatialHero3DProps {
  scene: SpatialSceneDescriptor;
}

class WebGLErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function checkWebGLAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

/* 3D Smart-Glasses Visor with Temple Audio Ripples & Volumetric Vision Cone */
const SmartGlassesRig: React.FC<{ sceneKey: SpatialSceneKey }> = ({ sceneKey }) => {
  const glassesRef = useRef<THREE.Group>(null);
  const ripple1Ref = useRef<THREE.Mesh>(null);
  const ripple2Ref = useRef<THREE.Mesh>(null);
  const sonar1Ref = useRef<THREE.Mesh>(null);
  const sonar2Ref = useRef<THREE.Mesh>(null);
  const scanPulseRef = useRef<THREE.Mesh>(null);

  const isEscalated = sceneKey === "medicine" || sceneKey === "crowded";
  const isCompact = sceneKey === "low_battery";

  const coneColor =
    sceneKey === "medicine" || sceneKey === "low_battery"
      ? "#F59E0B"
      : sceneKey === "crowded"
        ? "#F43F5E"
        : "#10B981";

  const rippleColor = isEscalated ? "#F43F5E" : "#10B981";
  const coneRadius = isCompact ? 0.95 : sceneKey === "medicine" ? 1.15 : 1.55;
  const coneLength = isCompact ? 2.7 : 3.9;
  const coneMidZ = 2.0 - coneLength / 2;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (glassesRef.current) {
      glassesRef.current.position.y = 0.72 + Math.sin(t * 1.4) * 0.04;
    }

    // Expanding temple bone-conduction audio guidance ripples
    const animateRipple = (mesh: THREE.Mesh | null, offset: number) => {
      if (!mesh) return;
      const phase = (t * 0.65 + offset) % 1;
      const scale = 0.85 + phase * 1.55;
      mesh.scale.set(scale, scale, scale);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - phase) * 0.55);
    };
    animateRipple(ripple1Ref.current, 0);
    animateRipple(ripple2Ref.current, 0.5);

    // Forward concentric LiDAR / sonar wave rings pulsing from camera lens
    const animateSonar = (mesh: THREE.Mesh | null, offset: number) => {
      if (!mesh) return;
      const phase = (t * 0.8 + offset) % 1;
      mesh.position.z = 2.05 - phase * (coneLength * 0.78);
      const scale = 0.35 + phase * 1.45;
      mesh.scale.set(scale, scale, 1);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - phase) * 0.55);
    };
    animateSonar(sonar1Ref.current, 0);
    animateSonar(sonar2Ref.current, 0.5);

    if (scanPulseRef.current) {
      const scanPhase = (t * 1.1) % 1;
      scanPulseRef.current.position.z = 1.9 - scanPhase * coneLength;
      const s = 0.28 + scanPhase * (coneRadius * 0.85);
      scanPulseRef.current.scale.set(s, s, 1);
      const mat = scanPulseRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(scanPhase * Math.PI) * 0.45;
    }
  });

  return (
    <group>
      {/* Sculptural 3D Assistive Smart-Glasses / Wearable Camera Headset */}
      <group ref={glassesRef} position={[0, 0.72, 2.25]}>
        {/* Contoured dark-titanium upper brow frame & wraparound visor */}
        <mesh position={[0, 0.17, 0]}>
          <boxGeometry args={[1.56, 0.065, 0.095]} />
          <meshStandardMaterial color="#1E293B" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.205, 0.02]}>
          <boxGeometry args={[1.48, 0.02, 0.06]} />
          <meshBasicMaterial color="#10B981" transparent opacity={0.45} />
        </mesh>

        {/* Left & Right Glowing Optical Lenses */}
        {[-0.37, 0.37].map((xPos, i) => (
          <group key={i} position={[xPos, 0, 0]}>
            <mesh>
              <boxGeometry args={[0.6, 0.29, 0.04]} />
              <meshStandardMaterial
                color="#10B981"
                emissive="#10B981"
                emissiveIntensity={0.68}
                transparent
                opacity={0.34}
              />
            </mesh>
            <mesh>
              <boxGeometry args={[0.62, 0.31, 0.048]} />
              <meshBasicMaterial color="#34D399" wireframe transparent opacity={0.55} />
            </mesh>
          </group>
        ))}

        {/* Sculpted Wearable Optical Camera Module on Right Temple Hinge */}
        <group position={[0.73, 0.14, -0.06]}>
          {/* Camera alloy barrel */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.105, 0.115, 0.22, 24]} />
            <meshStandardMaterial color="#0F172A" metalness={0.9} roughness={0.2} />
          </mesh>
          {/* Metallic outer lens bezel */}
          <mesh position={[0, 0, -0.112]}>
            <torusGeometry args={[0.092, 0.015, 12, 32]} />
            <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.18} />
          </mesh>
          {/* Glowing LiDAR / Optical lens core */}
          <mesh position={[0, 0, -0.108]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.065, 0.065, 0.02, 20]} />
            <meshStandardMaterial
              color="#10B981"
              emissive="#10B981"
              emissiveIntensity={1.6}
            />
          </mesh>
        </group>

        {/* Nose bridge */}
        <mesh position={[0, 0.03, 0.02]}>
          <boxGeometry args={[0.16, 0.08, 0.06]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>

        {/* Sculpted Temple Arms + Bone-Conduction Audio Emitters */}
        {[-0.75, 0.75].map((xPos, i) => (
          <group key={`arm-${i}`} position={[xPos, 0.08, 0.56]}>
            <mesh>
              <boxGeometry args={[0.055, 0.065, 1.14]} />
              <meshStandardMaterial color="#1E293B" metalness={0.86} roughness={0.25} />
            </mesh>
            {/* Audio transducer housing */}
            <mesh position={[xPos > 0 ? -0.035 : 0.035, -0.03, 0.12]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.065, 0.065, 0.05, 16]} />
              <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.25} />
            </mesh>
            {/* Glowing Bone-Conduction Audio Emitter Core */}
            <mesh position={[xPos > 0 ? -0.06 : 0.06, -0.03, 0.12]}>
              <sphereGeometry args={[0.052, 16, 16]} />
              <meshStandardMaterial
                color={rippleColor}
                emissive={rippleColor}
                emissiveIntensity={1.5}
              />
            </mesh>
          </group>
        ))}

        {/* Expanding 3D Audio Guidance Ripples */}
        <mesh ref={ripple1Ref} rotation={[Math.PI / 2, 0, 0]} position={[0, -0.04, 0.28]}>
          <torusGeometry args={[0.92, 0.015, 12, 48]} />
          <meshBasicMaterial color={rippleColor} transparent opacity={0.55} />
        </mesh>
        <mesh ref={ripple2Ref} rotation={[Math.PI / 2, 0, 0]} position={[0, -0.04, 0.28]}>
          <torusGeometry args={[0.92, 0.015, 12, 48]} />
          <meshBasicMaterial color={rippleColor} transparent opacity={0.55} />
        </mesh>
      </group>

      {/* Forward LiDAR / Sonar Wave Rings */}
      <mesh ref={sonar1Ref} position={[0, 0.65, 1.6]}>
        <ringGeometry args={[0.45, 0.49, 40]} />
        <meshBasicMaterial color={coneColor} side={THREE.DoubleSide} transparent opacity={0.5} />
      </mesh>
      <mesh ref={sonar2Ref} position={[0, 0.65, 1.0]}>
        <ringGeometry args={[0.45, 0.49, 40]} />
        <meshBasicMaterial color={coneColor} side={THREE.DoubleSide} transparent opacity={0.5} />
      </mesh>

      {/* Volumetric 3D Vision Cone projecting forward (-Z) */}
      <group position={[0, 0.5, coneMidZ]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[coneRadius, coneLength, 28, 1, true]} />
          <meshBasicMaterial
            color={coneColor}
            transparent
            opacity={sceneKey === "low_battery" ? 0.09 : 0.13}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[coneRadius, coneLength, 12, 1, true]} />
          <meshBasicMaterial color={coneColor} wireframe transparent opacity={0.18} />
        </mesh>
      </group>

      {/* Traveling LiDAR Scan Ring inside cone */}
      <mesh ref={scanPulseRef} position={[0, 0.45, 0.5]}>
        <ringGeometry args={[0.92, 1.0, 32]} />
        <meshBasicMaterial
          color={coneColor}
          side={THREE.DoubleSide}
          transparent
          opacity={0.4}
        />
      </mesh>
    </group>
  );
};

/* Overhead Cloud VLM Node + Conditional Escalation Beam */
const CloudVlmOverheadNode: React.FC<{ sceneKey: SpatialSceneKey }> = ({ sceneKey }) => {
  const coreRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const isEscalated = sceneKey === "medicine" || sceneKey === "crowded";
  const isPruned = sceneKey === "low_battery";

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (coreRef.current) {
      coreRef.current.rotation.y = t * (isEscalated ? 0.9 : 0.25);
      coreRef.current.rotation.x = Math.sin(t * 0.5) * 0.2;
    }
    if (beamRef.current && isEscalated) {
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.28 + Math.sin(t * 5) * 0.14;
    }
  });

  const nodeColor = isEscalated
    ? "#F43F5E"
    : isPruned
      ? "#334155"
      : "#1E293B";

  return (
    <group position={[0, 2.38, -1.5]}>
      {/* Cloud VLM geometric core */}
      <mesh ref={coreRef}>
        <icosahedronGeometry args={[0.36, 0]} />
        <meshStandardMaterial
          color={nodeColor}
          emissive={isEscalated ? "#F43F5E" : "#0F172A"}
          emissiveIntensity={isEscalated ? 1.5 : 0.15}
          transparent
          opacity={isEscalated ? 0.9 : 0.35}
          wireframe={!isEscalated}
        />
      </mesh>

      {/* Outer orbital shell */}
      <mesh rotation={[Math.PI / 3, 0, 0]}>
        <torusGeometry args={[0.56, 0.012, 10, 40]} />
        <meshBasicMaterial
          color={isEscalated ? "#F43F5E" : "#475569"}
          transparent
          opacity={isEscalated ? 0.75 : 0.2}
        />
      </mesh>

      {/* Upward Escalation Laser Beam when triggered (Scenes 02 & 05) */}
      {isEscalated && (
        <mesh ref={beamRef} position={[0, -1.05, 0]}>
          <cylinderGeometry args={[0.04, 0.12, 2.0, 16, 1, true]} />
          <meshBasicMaterial
            color="#F43F5E"
            transparent
            opacity={0.35}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
};

/* Dynamic 3D Target Objects for All 5 Assistive Scenarios */
const DynamicSceneTarget: React.FC<{ sceneKey: SpatialSceneKey }> = ({ sceneKey }) => {
  const groupRef = useRef<THREE.Group>(null);
  const ocrBeamRef = useRef<THREE.Mesh>(null);
  const scatterGroupRef = useRef<THREE.Group>(null);

  const scatteredPoints = useMemo(
    () => [
      { pos: [-0.9, 0.65, 0.25] as [number, number, number], size: 0.35 },
      { pos: [0.85, 0.55, -0.15] as [number, number, number], size: 0.38 },
      { pos: [0.05, 0.95, -0.4] as [number, number, number], size: 0.42 },
      { pos: [-0.35, 0.25, 0.55] as [number, number, number], size: 0.3 },
    ],
    []
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.rotation.y = Math.sin(t * 0.55) * 0.18;
    }
    if (ocrBeamRef.current && sceneKey === "medicine") {
      ocrBeamRef.current.position.y = 0.25 + Math.sin(t * 2.6) * 0.42;
    }
    if (scatterGroupRef.current && sceneKey === "crowded") {
      scatterGroupRef.current.rotation.y = t * 0.35;
    }
  });

  if (sceneKey === "crosswalk") {
    return (
      <group ref={groupRef} position={[0, -0.05, -1.5]}>
        {/* Coral Red 3D Octagonal Stop Sign */}
        <group position={[-0.75, 0.35, 0.2]}>
          <mesh rotation={[Math.PI / 2, 0, Math.PI / 8]}>
            <cylinderGeometry args={[0.58, 0.58, 0.08, 8]} />
            <meshStandardMaterial
              color="#F43F5E"
              emissive="#F43F5E"
              emissiveIntensity={0.65}
              roughness={0.3}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, Math.PI / 8]}>
            <cylinderGeometry args={[0.63, 0.63, 0.09, 8]} />
            <meshBasicMaterial color="#FDA4AF" wireframe />
          </mesh>
          <mesh position={[0, -0.78, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 0.95, 8]} />
            <meshStandardMaterial color="#64748B" />
          </mesh>
        </group>

        {/* Approaching Vehicle Wireframe */}
        <group position={[0.65, 0.12, -0.1]}>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[1.15, 0.48, 1.55]} />
            <meshStandardMaterial
              color="#F43F5E"
              emissive="#F43F5E"
              emissiveIntensity={0.35}
              transparent
              opacity={0.22}
            />
          </mesh>
          <mesh>
            <boxGeometry args={[1.17, 0.5, 1.57]} />
            <meshBasicMaterial color="#F43F5E" wireframe />
          </mesh>
          <mesh position={[0, 0.38, -0.05]}>
            <boxGeometry args={[0.92, 0.34, 0.85]} />
            <meshBasicMaterial color="#F43F5E" wireframe />
          </mesh>
        </group>

        {/* Emerald Local Bounding Ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.78, 0]}>
          <ringGeometry args={[1.35, 1.45, 48]} />
          <meshBasicMaterial color="#10B981" side={THREE.DoubleSide} transparent opacity={0.75} />
        </mesh>
      </group>
    );
  }

  if (sceneKey === "medicine") {
    return (
      <group ref={groupRef} position={[0, 0.05, -1.5]}>
        {/* Floating Prescription Bottle */}
        <mesh position={[0, 0.15, 0]}>
          <cylinderGeometry args={[0.48, 0.48, 1.1, 24]} />
          <meshStandardMaterial
            color="#D97706"
            emissive="#F59E0B"
            emissiveIntensity={0.35}
            transparent
            opacity={0.78}
            roughness={0.2}
          />
        </mesh>
        {/* Bottle Cap */}
        <mesh position={[0, 0.82, 0]}>
          <cylinderGeometry args={[0.4, 0.42, 0.26, 20]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.4} />
        </mesh>
        {/* Prescription Label Band */}
        <mesh position={[0, 0.15, 0]}>
          <cylinderGeometry args={[0.495, 0.495, 0.62, 24, 1, true]} />
          <meshBasicMaterial color="#F8FAFC" transparent opacity={0.85} />
        </mesh>
        {/* Animated Amber Horizontal OCR Scan Laser */}
        <mesh ref={ocrBeamRef} position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.72, 0.72, 0.035, 32]} />
          <meshBasicMaterial color="#F59E0B" transparent opacity={0.9} />
        </mesh>
      </group>
    );
  }

  if (sceneKey === "low_battery") {
    return (
      <group ref={groupRef} position={[0, -0.25, -1.05]}>
        {/* Single Lightweight Obstacle Wireframe under Budget Cap */}
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[0.85, 0.85, 0.85]} />
          <meshStandardMaterial
            color="#F59E0B"
            transparent
            opacity={0.18}
          />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[0.87, 0.87, 0.87]} />
          <meshBasicMaterial color="#F59E0B" wireframe />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.58, 0]}>
          <ringGeometry args={[0.78, 0.86, 36]} />
          <meshBasicMaterial color="#F59E0B" side={THREE.DoubleSide} transparent opacity={0.6} />
        </mesh>
      </group>
    );
  }

  if (sceneKey === "exit_sign") {
    return (
      <group ref={groupRef} position={[0, 0.1, -1.55]}>
        {/* Overhead Glowing Emergency Exit Sign */}
        <group position={[0, 0.95, 0]}>
          <mesh>
            <boxGeometry args={[1.35, 0.5, 0.14]} />
            <meshStandardMaterial
              color="#10B981"
              emissive="#10B981"
              emissiveIntensity={0.85}
            />
          </mesh>
          <mesh>
            <boxGeometry args={[1.4, 0.55, 0.16]} />
            <meshBasicMaterial color="#A7F3D0" wireframe />
          </mesh>
        </group>

        {/* Doorway Corridor Wireframe */}
        <mesh position={[0, -0.05, 0]}>
          <boxGeometry args={[1.2, 1.55, 0.15]} />
          <meshBasicMaterial color="#F59E0B" wireframe transparent opacity={0.65} />
        </mesh>

        {/* Dual Local Ray Indicator Rings */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.92, 0]}>
          <ringGeometry args={[1.05, 1.15, 40]} />
          <meshBasicMaterial color="#10B981" side={THREE.DoubleSide} />
        </mesh>
      </group>
    );
  }

  // Scene 05: Crowded / Unclear Scene — Overlapping Pedestrian Silhouettes + Low-Conf Scatter
  return (
    <group ref={groupRef} position={[0, -0.1, -1.5]}>
      {[
        [-0.75, 0, 0.25],
        [-0.22, 0.05, -0.2],
        [0.32, -0.02, 0.18],
        [0.78, 0.04, -0.12],
      ].map(([px, py, pz], idx) => (
        <group key={idx} position={[px, py, pz]}>
          {/* Pedestrian torso silhouette */}
          <mesh position={[0, -0.08, 0]}>
            <cylinderGeometry args={[0.16, 0.2, 0.85, 12]} />
            <meshStandardMaterial
              color="#334155"
              emissive="#F43F5E"
              emissiveIntensity={0.22}
              transparent
              opacity={0.68}
            />
          </mesh>
          {/* Head */}
          <mesh position={[0, 0.48, 0]}>
            <sphereGeometry args={[0.14, 14, 14]} />
            <meshStandardMaterial color="#475569" transparent opacity={0.75} />
          </mesh>
        </group>
      ))}

      {/* Scattered low-confidence wireframe boxes */}
      <group ref={scatterGroupRef}>
        {scatteredPoints.map((pt, i) => (
          <mesh key={i} position={pt.pos}>
            <boxGeometry args={[pt.size, pt.size * 1.4, pt.size]} />
            <meshBasicMaterial
              color={i % 2 === 0 ? "#F59E0B" : "#F43F5E"}
              wireframe
              transparent
              opacity={0.75}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
};

export const SpatialHero3D: React.FC<SpatialHero3DProps> = ({ scene }) => {
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    setWebglReady(checkWebGLAvailable());
  }, []);

  const badgeToneClass =
    scene.tone === "emerald"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
      : scene.tone === "coral"
        ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
        : "border-amber-500/40 bg-amber-500/15 text-amber-300";

  const fallbackView = (
    <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
      <div className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs text-emerald-400">
        {scene.tag}
      </div>
      <p className="mt-3 font-sans text-base font-semibold text-white">
        {scene.title}
      </p>
      <p className="mt-1 max-w-sm text-xs text-slate-400">{scene.guidanceCaption}</p>
    </div>
  );

  return (
    <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#0B0D13] shadow-2xl shadow-black/50">
      {webglReady ? (
        <WebGLErrorBoundary fallback={fallbackView}>
          <Canvas
            dpr={[1, 1.75]}
            camera={{ position: [3.2, 2.2, 4.4], fov: 44 }}
            gl={{ antialias: true, alpha: true }}
          >
            <color attach="background" args={["#0B0D13"]} />
            <fog attach="fog" args={["#0B0D13", 6, 15]} />

            <ambientLight intensity={0.65} />
            <directionalLight position={[4, 6, 4]} intensity={1.1} color="#F8FAFC" />
            <pointLight position={[0, 2.5, -1.5]} intensity={1.4} color="#10B981" />

            {/* Subtle Emerald Perspective Floor Grid */}
            <gridHelper
              args={[16, 24, "#10B981", "#064E3B"]}
              position={[0, -0.88, 0]}
            />

            <SmartGlassesRig sceneKey={scene.key} />
            <CloudVlmOverheadNode sceneKey={scene.key} />
            <DynamicSceneTarget sceneKey={scene.key} />

            <OrbitControls
              enableZoom={false}
              enablePan={false}
              autoRotate
              autoRotateSpeed={0.95}
              minPolarAngle={Math.PI / 5}
              maxPolarAngle={Math.PI / 2.1}
            />
          </Canvas>
        </WebGLErrorBoundary>
      ) : (
        fallbackView
      )}

      {/* Top Holographic Wearable & Control HUD Bar */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300 backdrop-blur-md">
            ASSISTIVE VISION WEARABLE · HANDS-FREE AUDIO GUIDANCE
          </span>
          <span className="rounded-full border border-white/15 bg-[#08090D]/85 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-300 backdrop-blur-md">
            DRAG TO ROTATE 3D VIEW
          </span>
        </div>

        <span
          className={`rounded-full border px-3 py-1 font-mono text-[11px] font-semibold backdrop-blur-md ${badgeToneClass}`}
        >
          {scene.hudBadge}
        </span>
      </div>

      {/* Bottom Assistive Guidance & Active Pathway Bar */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-xl border border-white/10 bg-[#08090D]/85 p-3 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            {scene.tag} · {scene.title}
          </span>
          <span className="font-mono text-[11px] text-white">{scene.latencyLabel}</span>
        </div>
        <p className="mt-1 font-sans text-xs font-medium text-slate-200">
          &ldquo;{scene.guidanceCaption}&rdquo;
        </p>
      </div>
    </div>
  );
};

