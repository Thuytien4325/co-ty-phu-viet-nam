import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { buildingBandZ, LOT_TOP, tilePoint } from "./board-layout.js";
import { bake, planeGeometry } from "./Landmarks.js";

export function patrolGeometry() {
  const parts: Parameters<typeof bake>[0][number][] = [];
  const block = (
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) =>
    parts.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      position: [x, y, z],
      color,
    });
  block("#153f78", 0, 0.114, 0, 0.56, 0.112, 0.25);
  block("#fff9e4", 0, 0.174, 0, 0.55, 0.066, 0.249);
  block("#244765", -0.025, 0.247, 0, 0.325, 0.098, 0.21);
  block("#f6f2ea", -0.025, 0.306, 0, 0.34, 0.028, 0.228);
  block("#fff9e4", -0.05, 0.25, 0, 0.025, 0.1, 0.22);
  for (const side of [-1, 1]) {
    block(
      side === 1 ? "#ff3b42" : "#137aff",
      -0.025,
      0.345,
      side * 0.05,
      0.065,
      0.047,
      0.095,
    );
    block("#ffe395", 0.28, 0.174, side * 0.079, 0.012, 0.045, 0.052);
    for (const x of [-0.172, 0.172]) {
      for (const r of [0.068, 0.033])
        parts.push({
          geometry: new THREE.CylinderGeometry(
            r,
            r,
            r > 0.05 ? 0.045 : 0.05,
            14,
          ),
          rotation: [Math.PI / 2, 0, 0],
          position: [x, 0.068, side * 0.124],
          color: r > 0.05 ? "#22253b" : "#bcccd5",
        });
    }
  }
  return bake(parts);
}
export function Transit({
  plane,
  patrol,
}: {
  plane: RefObject<THREE.Group | null>;
  patrol: RefObject<THREE.Group | null>;
}) {
  const jet = useMemo(planeGeometry, []),
    car = useMemo(patrolGeometry, []);
  const redBeacon = useRef<THREE.MeshBasicMaterial>(null);
  const blueBeacon = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (!patrol.current?.visible) return;
    const flash = Math.sin(clock.elapsedTime * 18) >= 0;
    if (redBeacon.current)
      redBeacon.current.color.set(flash ? "#ff2a2a" : "#4a1111");
    if (blueBeacon.current)
      blueBeacon.current.color.set(flash ? "#11224a" : "#2a8cff");
  });
  useEffect(
    () => () => {
      jet.dispose();
      car.dispose();
    },
    [jet, car],
  );
  return (
    <>
      <group ref={plane} visible={false}>
        <mesh geometry={jet} scale={1.68} castShadow>
          <meshStandardMaterial vertexColors roughness={0.35} />
        </mesh>
      </group>
      <group ref={patrol} visible={false}>
        <mesh geometry={car} scale={1.22} castShadow>
          <meshStandardMaterial vertexColors />
        </mesh>
        {/* Flashing red and blue police siren lights on the roof */}
        <mesh position={[-0.03, 0.25, -0.055]}>
          <sphereGeometry args={[0.045, 8, 6]} />
          <meshBasicMaterial
            ref={redBeacon}
            color="#ff2a2a"
            toneMapped={false}
          />
        </mesh>
        <mesh position={[-0.03, 0.25, 0.055]}>
          <sphereGeometry args={[0.045, 8, 6]} />
          <meshBasicMaterial
            ref={blueBeacon}
            color="#2a8cff"
            toneMapped={false}
          />
        </mesh>
      </group>
    </>
  );
}

// Short, local bursts share one instanced draw and never hold up a decision.
export function Fireworks({
  launch,
}: {
  launch: RefObject<((tile: number) => void) | null>;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const launches = useRef<{ x: number; z: number; age: number }[]>([]),
    dummy = useMemo(() => new THREE.Object3D(), []);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const colors = ["#ffbf32", "#f586ca", "#81fff3", "#fff6b1"];
    for (let i = 0; i < 240; i++)
      mesh.setColorAt(i, new THREE.Color(colors[i % 4]));
    launch.current = (tile) => {
      const [x, z] = tilePoint(tile, 0, buildingBandZ(tile));
      const queue = launches.current;
      if (queue.length >= 12) queue.shift();
      queue.push({ x, z, age: 0 });
      mesh.visible = true;
      invalidate();
    };
    return () => {
      launch.current = null;
    };
  }, [launch, invalidate]);
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh?.visible) return;
    const queue = launches.current;
    let count = 0;
    for (const blast of queue) {
      blast.age += Math.min(dt, 0.09);
      for (let i = 0; i < 20; i++) {
        const angle = i * Math.PI * 0.1;
        const f = Math.min(1, blast.age / (0.72 + (i % 3) * 0.13));
        const r = 0.57 * (1 - (1 - f) ** 3);
        dummy.position.set(
          blast.x + Math.cos(angle) * r,
          LOT_TOP + 1 + Math.sin(angle) * r - 0.38 * f * f,
          blast.z + Math.sin(3 * angle) * r * 0.61,
        );
        dummy.rotation.set(angle, angle, f * 5);
        dummy.scale.setScalar(0.052 * Math.sin(Math.PI * f) ** 0.45);
        dummy.updateMatrix();
        mesh.setMatrixAt(count++, dummy.matrix);
      }
    }
    while (queue.length && queue[0].age >= 1) queue.shift();
    mesh.count = count;
    mesh.visible = queue.length > 0;
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  });
  return (
    <instancedMesh
      visible={false}
      ref={ref}
      args={[undefined, undefined, 240]}
      frustumCulled={false}
    >
      <octahedronGeometry />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}
