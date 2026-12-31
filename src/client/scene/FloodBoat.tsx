import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { SIDE_STEPS } from "./board-layout.js";
import { bake } from "./Landmarks.js";
import { Mini } from "./PrankProp.js";

function sampan(color: string) {
  const parts: Parameters<typeof bake>[0][number][] = [];
  // Raised tips and a hollow interior, with a painted stripe around the hull.
  const outline = (width: number, y: number) =>
    Array.from({ length: 25 }, (_, i) => {
      const a = (i * Math.PI) / 12,
        z = Math.cos(a);
      return new THREE.Vector3(
        width * Math.sin(a),
        y + 0.079 * z ** 4,
        0.46 * z,
      );
    });
  for (const [bottom, top, low, high, paint] of [
    [-0.055, 0.05, 0.134, 0.213, "#89432c"],
    [0.05, 0.092, 0.213, 0.23, color],
    [0.092, 0.112, 0.23, 0.234, "#ffdb7c"],
    [0.112, 0.112, 0.234, 0.208, "#ffdc98"],
    [0.112, 0.024, 0.208, 0.165, "#ac6236"],
  ] as const) {
    const a = outline(low, bottom),
      b = outline(high, top),
      positions: number[] = [];
    for (let i = 0; i < 24; i++)
      for (const v of [a[i], a[i + 1], b[i], b[i], a[i + 1], b[i + 1]])
        positions.push(v.x, v.y, v.z);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    parts.push({ geometry: g, color: paint });
  }
  parts.push({
    geometry: new THREE.SphereGeometry(1, 16, 6),
    scale: [0.184, 0.043, 0.427],
    position: [0, 0.017, 0],
    color: "#bc763a",
  });
  for (const z of [-0.26, 0, 0.26])
    parts.push({
      geometry: new THREE.BoxGeometry(z === 0 ? 0.39 : 0.315, 0.03, 0.12),
      position: [0, 0.073, z],
      color: "#f6b959",
    });
  return bake(parts);
}

export function FloodBoat({
  rig,
  color,
  animated,
}: {
  rig: RefObject<THREE.Group | null>;
  color: string;
  animated: boolean;
}) {
  const croc = useRef<THREE.Group>(null);
  const hull = useMemo(() => sampan(color), [color]);
  const oar = useRef<THREE.Group>(null),
    foam = useRef<THREE.Mesh>(null);
  const previous = useRef(new THREE.Vector3()),
    initialized = useRef(false),
    phase = useRef(0),
    speed = useRef(0);
  useEffect(() => () => hull.dispose(), [hull]);
  useEffect(() => {
    const group = rig.current;
    return () => {
      if (group) {
        group.rotation.set(0, 0, 0);
        group.position.y = 0;
        group.scale.setScalar(1);
      }
    };
  }, [rig]);
  useFrame(({ invalidate }, dt) => {
    const group = rig.current,
      pos = group?.parent?.position;
    if (!group || !pos || !oar.current || !foam.current) return;
    if (!initialized.current) {
      previous.current.copy(pos);
      initialized.current = true;
      group.rotation.y = Math.PI / 3;
    }
    const dx = pos.x - previous.current.x,
      dz = pos.z - previous.current.z;
    previous.current.copy(pos);
    const distance = Math.hypot(dx, dz);
    const moving = distance > 0.0001 && distance < 2;
    if (moving) {
      const delta = Math.atan2(dx, dz) - group.rotation.y;
      group.rotation.y +=
        Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 19);
      phase.current += distance * 4.7;
    }
    speed.current =
      animated && moving ? 1 : Math.max(0, speed.current - dt * 5);
    const power = speed.current,
      t = phase.current;
    if (power > 0 && !moving) invalidate();
    group.rotation.z = 0.042 * power * Math.sin(t);
    group.position.y = 0.008 * power * Math.sin(t * 2);
    oar.current.rotation.x = -0.12 + 0.83 * power * Math.cos(t);
    oar.current.rotation.z = 0.51 + 0.22 * power * Math.sin(t);
    if (croc.current) {
      croc.current.visible = power > 0.02;
      croc.current.position.set(
        0.12 * Math.sin(t),
        0.013,
        -0.91 - 0.08 * Math.cos(t),
      );
      croc.current.rotation.y = 0.18 * Math.sin(2 * t);
      croc.current.scale.setScalar(0.77 * power);
    }
    foam.current.visible = power > 0.01;
    foam.current.scale.set(0.96 + 0.06 * Math.cos(t), 1, power);
  });
  return (
    <>
      {animated && (
        <group ref={croc} visible={false}>
          <Mini kind="croc" />
        </group>
      )}
      <mesh geometry={hull}>
        <meshStandardMaterial
          vertexColors
          side={THREE.DoubleSide}
          roughness={0.72}
        />
      </mesh>
      <group ref={oar} position={[0.14, 0.302, 0]} rotation-z={0.51}>
        <mesh position-y={-0.095}>
          <cylinderGeometry args={[0.012, 0.014, 0.53, 6]} />
          <meshBasicMaterial color="#ffd181" />
        </mesh>
        <mesh position-y={-0.335} scale={[0.023, 0.114, 0.057]}>
          <sphereGeometry args={[1, 8, 5]} />
          <meshBasicMaterial color="#bd642b" />
        </mesh>
      </group>
      <mesh ref={foam} visible={false} position={[0, -0.012, -0.21]}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[
              new Float32Array([
                -0.18, 0, 0.29, -0.23, 0, -0.05, -0.37, 0, -0.47, 0.18, 0, 0.29,
                0.23, 0, -0.05, 0.37, 0, -0.47, -0.19, 0, 0.03, -0.16, 0, 0.03,
                -0.28, 0, -0.45, 0.19, 0, 0.03, 0.16, 0, 0.03, 0.28, 0, -0.45,
              ]),
              3,
            ]}
          />
        </bufferGeometry>
        <meshBasicMaterial
          color="#e1ffff"
          transparent
          opacity={0.88}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </>
  );
}
export function boatScale() {
  return SIDE_STEPS === 8 ? 1 : 0.74;
}
