import { useFrame, useThree } from "@react-three/fiber";
import { Component, type ReactNode, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { BOARD_HALF } from "./board-layout.js";
import { loadGltf, loadGltfModules } from "./GlbCharacter.js";

export const SPACE_WHALE_URL = "/models/ambient/space_whale.glb";
export const SPACE_WHALE_TARGET_LENGTH = 2.6;
export const SPACE_WHALE_ORBIT_MARGIN = 2.2;
export const SPACE_WHALE_ALTITUDE = 0.5;
export const SPACE_WHALE_BOB_AMPLITUDE = 0.36;
export const SPACE_WHALE_ORBIT_SPEED = 0.14;
export const SPACE_WHALE_BOB_SPEED = 0.78;
export const SPACE_WHALE_SWAY_SPEED = 1.15;
export const SPACE_WHALE_SWAY_AMPLITUDE = 0.055;
export const SPACE_WHALE_BANK_ANGLE = 0.15;
export const SPACE_WHALE_BANK_SWAY = 0.065;
export const SPACE_WHALE_PITCH_AMPLITUDE = 0.13;
// Static posed angle (~153 deg): serene upper-left sky outside the board diamond.
export const SPACE_WHALE_STATIC_TIME =
  (Math.PI * 0.85) / SPACE_WHALE_ORBIT_SPEED;

export const SPACE_WHALE_SWIM_CACHE_KEY = "space-whale-swim-v1";
export const SPACE_WHALE_STATIC_SWIM_TIME = 1.15;

export type SpaceWhaleSwimBounds = {
  minZ: number;
  maxZ: number;
  maxAbsX: number;
};

export const SPACE_WHALE_SWIM_PARAMS = {
  headAnchor: 0.68,
  tailFreq: 2.0,
  tailWaveNum: 3.2,
  tailAmpY: 0.09,
  swayFreq: 1.15,
  swayWaveNum: 2.1,
  swayPhaseOffset: 0.7,
  tailAmpX: 0.022,
  finZStartIn: 0.54,
  finZStartOut: 0.64,
  finZEndIn: 0.83,
  finZEndOut: 0.91,
  finXStart: 0.38,
  finXCurveBase: 0.3,
  finPhaseLag: 0.55,
  finAmpY: 0.058,
} as const;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Pure reference math for the GPU procedural swimming deformation in
 * SpaceWhale-local space (nose along +Z, tail along -Z, dorsal along +Y).
 */
export function spaceWhaleSwimOffset(
  x: number,
  _y: number,
  z: number,
  time: number,
  bounds: SpaceWhaleSwimBounds,
): readonly [number, number, number] {
  const p = SPACE_WHALE_SWIM_PARAMS;
  const zSpan = Math.max(bounds.maxZ - bounds.minZ, 1e-4);
  const zNorm = (z - bounds.minZ) / zSpan;
  const xAbsNorm = Math.abs(x) / Math.max(bounds.maxAbsX, 1e-4);

  const tailT = clamp01((p.headAnchor - zNorm) / p.headAnchor);
  const tailBend = tailT * tailT;

  const wavePhase = time * p.tailFreq - tailT * p.tailWaveNum;
  const tailY = Math.sin(wavePhase) * (p.tailAmpY * zSpan) * tailBend;
  const tailX =
    Math.sin(time * p.swayFreq - tailT * p.swayWaveNum + p.swayPhaseOffset) *
    (p.tailAmpX * zSpan) *
    tailBend;

  const finZMask =
    smoothstep(p.finZStartIn, p.finZStartOut, zNorm) *
    (1 - smoothstep(p.finZEndIn, p.finZEndOut, zNorm));
  const finX = clamp01((xAbsNorm - p.finXStart) / (1 - p.finXStart));
  const finXMask = finX * (p.finXCurveBase + (1 - p.finXCurveBase) * finX);
  const finY =
    Math.sin(time * p.tailFreq - p.finPhaseLag) *
    (p.finAmpY * zSpan) *
    finZMask *
    finXMask;

  return [tailX + 0, tailY + finY + 0, 0];
}

export type SpaceWhalePose = {
  position: readonly [number, number, number];
  rotation: readonly [number, number, number];
  radius: number;
  theta: number;
};

/** Computes the whale orbit radius strictly outside the square board corners. */
export function spaceWhaleOrbitRadius(boardHalf: number): number {
  return boardHalf * Math.SQRT2 + SPACE_WHALE_ORBIT_MARGIN;
}

/**
 * Computes the whale world-space pose at elapsed time `t` (seconds).
 * The baked GLB faces +Z (nose), tail along -Z, dorsal along +Y.
 * With YXZ Euler order:
 * - rotation.y = -theta + sway (nose-first counter-clockwise tangent)
 * - rotation.x = pitch (negative lifts nose +Z toward +Y while climbing)
 * - rotation.z = bank/roll (positive tilts dorsal +Y inward toward board center)
 */
export type MutableSpaceWhalePose = {
  position: [number, number, number];
  rotation: [number, number, number];
  radius: number;
  theta: number;
};

/** Writes the whale pose into a reusable object with zero allocations per frame. */
export function writeSpaceWhalePose(
  time: number,
  boardHalf: number,
  out: MutableSpaceWhalePose,
): MutableSpaceWhalePose {
  const radius = spaceWhaleOrbitRadius(boardHalf);
  const theta = time * SPACE_WHALE_ORBIT_SPEED;
  const bobPhase = time * SPACE_WHALE_BOB_SPEED;
  const sway =
    Math.sin(time * SPACE_WHALE_SWAY_SPEED) * SPACE_WHALE_SWAY_AMPLITUDE;
  out.position[0] = Math.cos(theta) * radius;
  out.position[1] =
    SPACE_WHALE_ALTITUDE + Math.sin(bobPhase) * SPACE_WHALE_BOB_AMPLITUDE;
  out.position[2] = Math.sin(theta) * radius;
  out.rotation[0] = -Math.cos(bobPhase) * SPACE_WHALE_PITCH_AMPLITUDE;
  out.rotation[1] = -theta + sway;
  out.rotation[2] =
    SPACE_WHALE_BANK_ANGLE + Math.sin(time * 0.45) * SPACE_WHALE_BANK_SWAY;
  out.radius = radius;
  out.theta = theta;
  return out;
}

export function spaceWhalePose(
  time: number,
  boardHalf: number = BOARD_HALF,
): SpaceWhalePose {
  return writeSpaceWhalePose(time, boardHalf, {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    radius: 0,
    theta: 0,
  });
}

class SpaceWhaleErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

type SwimSharedUniforms = {
  uSwimTime: { value: number };
  uWhaleMinZ: { value: number };
  uWhaleMaxZ: { value: number };
  uWhaleMaxAbsX: { value: number };
};

function applySwimShader(
  material: THREE.Material,
  sharedUniforms: SwimSharedUniforms,
  nodeScale: THREE.Vector3,
  nodeOffset: THREE.Vector3,
): void {
  const p = SPACE_WHALE_SWIM_PARAMS;
  material.customProgramCacheKey = () => SPACE_WHALE_SWIM_CACHE_KEY;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwimTime = sharedUniforms.uSwimTime;
    shader.uniforms.uWhaleMinZ = sharedUniforms.uWhaleMinZ;
    shader.uniforms.uWhaleMaxZ = sharedUniforms.uWhaleMaxZ;
    shader.uniforms.uWhaleMaxAbsX = sharedUniforms.uWhaleMaxAbsX;
    shader.uniforms.uNodeScale = { value: nodeScale.clone() };
    shader.uniforms.uNodeOffset = { value: nodeOffset.clone() };

    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      `#include <common>
uniform float uSwimTime;
uniform float uWhaleMinZ;
uniform float uWhaleMaxZ;
uniform float uWhaleMaxAbsX;
uniform vec3 uNodeScale;
uniform vec3 uNodeOffset;`,
    );

    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
{
  vec3 safeScale = max(abs(uNodeScale), vec3(1e-4));
  vec3 whalePos = position * uNodeScale + uNodeOffset;
  float zSpan = max(uWhaleMaxZ - uWhaleMinZ, 1e-4);
  float zNorm = (whalePos.z - uWhaleMinZ) / zSpan;
  float xAbsNorm = abs(whalePos.x) / max(uWhaleMaxAbsX, 1e-4);

  float headAnchor = ${p.headAnchor.toFixed(4)};
  float tailT = clamp((headAnchor - zNorm) / headAnchor, 0.0, 1.0);
  float tailBend = tailT * tailT;

  float wavePhase = uSwimTime * ${p.tailFreq.toFixed(4)} - tailT * ${p.tailWaveNum.toFixed(4)};
  float tailY = sin(wavePhase) * (${p.tailAmpY.toFixed(4)} * zSpan) * tailBend;
  float tailX = sin(uSwimTime * ${p.swayFreq.toFixed(4)} - tailT * ${p.swayWaveNum.toFixed(4)} + ${p.swayPhaseOffset.toFixed(4)}) * (${p.tailAmpX.toFixed(4)} * zSpan) * tailBend;

  float finZMask = smoothstep(${p.finZStartIn.toFixed(4)}, ${p.finZStartOut.toFixed(4)}, zNorm) * (1.0 - smoothstep(${p.finZEndIn.toFixed(4)}, ${p.finZEndOut.toFixed(4)}, zNorm));
  float finX = clamp((xAbsNorm - ${p.finXStart.toFixed(4)}) / (1.0 - ${p.finXStart.toFixed(4)}), 0.0, 1.0);
  float finXMask = finX * mix(${p.finXCurveBase.toFixed(4)}, 1.0, finX);
  float finY = sin(uSwimTime * ${p.tailFreq.toFixed(4)} - ${p.finPhaseLag.toFixed(4)}) * (${p.finAmpY.toFixed(4)} * zSpan) * finZMask * finXMask;

  vec3 swimDelta = vec3(tailX, tailY + finY, 0.0);
  transformed += swimDelta / safeScale;
}`,
    );
  };
  material.needsUpdate = true;
}

function SpaceWhaleInner({
  animated,
  boardHalf,
  orbit,
}: {
  animated: boolean;
  boardHalf: number;
  orbit: boolean;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const groupRef = useRef<THREE.Group>(null);
  const timeRef = useRef(SPACE_WHALE_STATIC_TIME);
  const swimTimeRef = useRef(SPACE_WHALE_STATIC_SWIM_TIME);
  const poseRef = useRef<MutableSpaceWhalePose>({
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    radius: 0,
    theta: 0,
  });
  const swimUniformsRef = useRef<SwimSharedUniforms | null>(null);
  const animatedRef = useRef(animated);
  animatedRef.current = animated;
  const [wrapper, setWrapper] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let cancelled = false;
    const ownedMaterials: THREE.Material[] = [];

    void Promise.all([loadGltf(SPACE_WHALE_URL), loadGltfModules()])
      .then(([gltf, [, SkeletonUtils]]) => {
        if (cancelled) return;

        // SkeletonUtils.clone shares cached geometries/materials/textures;
        // never dispose shared GLTF cache entries on unmount.
        const cloned = SkeletonUtils.clone(gltf.scene);
        cloned.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(cloned);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const valid =
          !box.isEmpty() && Number.isFinite(size.z) && size.z > 0.001;
        const scale = valid ? SPACE_WHALE_TARGET_LENGTH / size.z : 1;

        const container = new THREE.Group();
        container.name = "space-whale-model";
        container.add(cloned);
        container.scale.setScalar(scale);
        if (valid) {
          container.position.set(
            -center.x * scale,
            -center.y * scale,
            -center.z * scale,
          );
        }

        const clonedInv = new THREE.Matrix4().copy(cloned.matrixWorld).invert();
        const meshes: THREE.Mesh[] = [];
        cloned.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            meshes.push(obj);
          }
        });

        // Compute bounds from WhaleBody in SpaceWhale space so WhaleBody and
        // WhaleOutline deform coherently despite distinct node scales/offsets.
        const bodyMesh = meshes.find((mesh) => mesh.name === "WhaleBody");
        const relMatrix = new THREE.Matrix4();
        const bodyBox = new THREE.Box3();
        if (bodyMesh) {
          if (!bodyMesh.geometry.boundingBox) {
            bodyMesh.geometry.computeBoundingBox();
          }
          if (bodyMesh.geometry.boundingBox) {
            relMatrix.multiplyMatrices(clonedInv, bodyMesh.matrixWorld);
            bodyBox.copy(bodyMesh.geometry.boundingBox).applyMatrix4(relMatrix);
          }
        }
        const sourceBox = !bodyBox.isEmpty() ? bodyBox : box;
        const swimBounds: SpaceWhaleSwimBounds = !sourceBox.isEmpty()
          ? {
              minZ: sourceBox.min.z,
              maxZ: sourceBox.max.z,
              maxAbsX: Math.max(
                Math.abs(sourceBox.min.x),
                Math.abs(sourceBox.max.x),
              ),
            }
          : { minZ: -1, maxZ: 1, maxAbsX: 1 };

        const initialSwimTime = animatedRef.current
          ? swimTimeRef.current
          : SPACE_WHALE_STATIC_SWIM_TIME;
        const sharedUniforms: SwimSharedUniforms = {
          uSwimTime: { value: initialSwimTime },
          uWhaleMinZ: { value: swimBounds.minZ },
          uWhaleMaxZ: { value: swimBounds.maxZ },
          uWhaleMaxAbsX: { value: swimBounds.maxAbsX },
        };
        swimUniformsRef.current = sharedUniforms;

        const nodeOffset = new THREE.Vector3();
        const nodeQuat = new THREE.Quaternion();
        const nodeScale = new THREE.Vector3();

        for (const obj of meshes) {
          obj.castShadow = false;
          obj.receiveShadow = false;

          relMatrix.multiplyMatrices(clonedInv, obj.matrixWorld);
          relMatrix.decompose(nodeOffset, nodeQuat, nodeScale);
          const meshNodeScale = nodeScale.clone();
          const meshNodeOffset = nodeOffset.clone();

          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map((mat) => {
              const clonedMat = mat.clone();
              ownedMaterials.push(clonedMat);
              applySwimShader(
                clonedMat,
                sharedUniforms,
                meshNodeScale,
                meshNodeOffset,
              );
              return clonedMat;
            });
          } else if (obj.material) {
            // The stock sky whale is unlit. Give its body local lighting on water.
            const clonedMat =
              !orbit &&
              obj.name === "WhaleBody" &&
              obj.material instanceof THREE.MeshBasicMaterial
                ? new THREE.MeshStandardMaterial({
                    map: obj.material.map,
                    color: "#58bce2",
                    roughness: 0.52,
                  })
                : obj.material.clone();
            ownedMaterials.push(clonedMat);
            applySwimShader(
              clonedMat,
              sharedUniforms,
              meshNodeScale,
              meshNodeOffset,
            );
            obj.material = clonedMat;
          }
        }

        setWrapper(container);
        invalidate();
      })
      .catch(() => {
        if (!cancelled) {
          setWrapper(null);
        }
      });

    return () => {
      cancelled = true;
      swimUniformsRef.current = null;
      for (const mat of ownedMaterials) {
        mat.dispose();
      }
    };
  }, [invalidate, orbit]);

  useEffect(() => {
    if (swimUniformsRef.current) {
      swimUniformsRef.current.uSwimTime.value = animated
        ? swimTimeRef.current
        : SPACE_WHALE_STATIC_SWIM_TIME;
    }
    const group = groupRef.current;
    if (!group || !wrapper) return;
    if (!orbit) return;
    const pose = writeSpaceWhalePose(
      timeRef.current,
      boardHalf,
      poseRef.current,
    );
    group.rotation.order = "YXZ";
    group.position.set(pose.position[0], pose.position[1], pose.position[2]);
    group.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);
    invalidate();
  }, [wrapper, animated, boardHalf, invalidate, orbit]);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group || !wrapper || !animated) return;
    const dt = Math.min(delta, 0.1);
    timeRef.current += dt;
    swimTimeRef.current += dt;
    if (swimUniformsRef.current) {
      swimUniformsRef.current.uSwimTime.value = swimTimeRef.current;
    }
    if (!orbit) return;
    const pose = writeSpaceWhalePose(
      timeRef.current,
      boardHalf,
      poseRef.current,
    );
    group.rotation.order = "YXZ";
    group.position.set(pose.position[0], pose.position[1], pose.position[2]);
    group.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);
  });

  if (!wrapper) return null;

  return (
    <group ref={groupRef} name="space-whale-orbit">
      <primitive object={wrapper} />
      {!orbit &&
        [-1, 1].map((side) => (
          <group key={side} position={[side * 0.304, 0.12, 0.94]}>
            <mesh>
              <sphereGeometry args={[0.063, 10, 7]} />
              <meshBasicMaterial color="#142b47" />
            </mesh>
            <mesh position={[side * 0.046, 0.034, 0.015]}>
              <sphereGeometry args={[0.019, 7, 5]} />
              <meshBasicMaterial color="white" />
            </mesh>
          </group>
        ))}
    </group>
  );
}

export function SpaceWhale({
  animated,
  boardHalf = BOARD_HALF,
  orbit = true,
}: {
  animated: boolean;
  boardHalf?: number;
  /** Disable the sky orbit when a parent supplies a swimming path. */
  orbit?: boolean;
}) {
  return (
    <SpaceWhaleErrorBoundary>
      <SpaceWhaleInner
        orbit={orbit}
        animated={animated}
        boardHalf={boardHalf}
      />
    </SpaceWhaleErrorBoundary>
  );
}
