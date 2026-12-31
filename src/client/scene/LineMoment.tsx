import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import type { PublicState } from "../../shared/engine/index.js";
import {
  LOT_TOP,
  pawnSpot,
  SIDE_STEPS,
  tileCenter,
  tileRotation,
} from "./board-layout.js";
import { Charm } from "./FestivalArt.js";
export function sideLots(state: PublicState, index: number) {
  return state.properties.filter(
    (lot) =>
      Math.floor(lot.tile / SIDE_STEPS) === Math.floor(index / SIDE_STEPS),
  );
}
export function LineMoment({
  state,
  tile,
  outline,
  animate,
  lift,
}: {
  state: PublicState;
  tile: number;
  outline: THREE.ShapeGeometry;
  animate: boolean;
  lift: number;
}) {
  const start = useRef(performance.now());
  const sweep = useRef<THREE.Group>(null),
    faces = useRef<THREE.Group>(null);
  const [x, z] = tileCenter(tile);
  const owned = sideLots(state, tile).filter((p) => p.tile !== tile);
  useFrame(({ invalidate }) => {
    const t = (performance.now() - start.current) / 1000;
    if (!animate || t > 2.9) {
      if (faces.current) faces.current.visible = false;
      if (sweep.current) sweep.current.visible = false;
      return;
    }
    if (sweep.current)
      sweep.current.children.forEach((child, i) => {
        const age = t - i * 0.13;
        child.visible = age >= 0 && age < 0.86;
      });
    if (faces.current) {
      faces.current.visible = t < 1.85;
      faces.current.position.y = 0.08 * Math.sin(16 * t);
    }
    invalidate();
  });
  return (
    <>
      <mesh position={[x, LOT_TOP + lift + 0.68, z]} raycast={() => null}>
        <cylinderGeometry args={[0.16, 0.38, 1.32, 16, 1, true]} />
        <meshBasicMaterial
          color="#ffda34"
          transparent
          opacity={0.28}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      {animate && (
        <>
          <group ref={sweep}>
            {owned.map((p) => {
              const [a, b] = tileCenter(p.tile);
              return (
                <mesh
                  key={p.tile}
                  position={[a, LOT_TOP + 0.018, b]}
                  geometry={outline}
                  rotation={[-Math.PI / 2, 0, tileRotation(p.tile)]}
                >
                  <meshBasicMaterial color="#fff462" toneMapped={false} />
                </mesh>
              );
            })}
          </group>
          <group ref={faces}>
            {state.players
              .filter((p) => !p.bankrupt && p.seat !== owned[0]?.owner)
              .map((p) => {
                const [a, b] = pawnSpot(p.seat, p.position);
                return (
                  <group key={p.seat} position={[a, 1.54, b]}>
                    <Charm art="panic" size={0.49} />
                  </group>
                );
              })}
          </group>
        </>
      )}
    </>
  );
}

export function Outage({ tile }: { tile: number }) {
  const puffs = useRef<THREE.Group>(null),
    start = useRef(performance.now());
  const [x, z] = tileCenter(tile);
  useFrame(({ invalidate }) => {
    const g = puffs.current;
    if (!g) return;
    const t = (performance.now() - start.current) / 1000;
    g.visible = t < 1.65;
    if (!g.visible) return;
    g.children.forEach((child, i) => {
      if (!i) {
        child.visible = t < 0.12 || (t > 0.24 && t < 0.37);
        return;
      }
      const f = Math.min(1, Math.max(0, (t - 0.135 * i) / 1.08));
      child.position.set(0.21 * Math.sin(f * 2 + i * 0.4), 0.28 + f * 0.87, 0);
      child.scale.setScalar(0.128 * Math.sin(f * Math.PI));
    });
    invalidate();
  });
  return (
    <group position={[x, LOT_TOP, z]} ref={puffs}>
      <mesh position-y={0.33}>
        <sphereGeometry args={[0.39, 10, 6]} />
        <meshBasicMaterial
          color="#ffec70"
          transparent
          opacity={0.52}
          depthWrite={false}
        />
      </mesh>
      {[1, 2, 3, 4].map((i) => (
        <mesh key={i}>
          <icosahedronGeometry args={[1, 0]} />
          <meshBasicMaterial
            color="#586471"
            transparent
            opacity={0.7}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}
