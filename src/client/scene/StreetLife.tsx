import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { INNER_HALF, LAWN_HALF, ROAD_TOP, ROAD_WIDTH } from "./board-layout.js";
import { Mini } from "./PrankProp.js";

export function streetPath(distance: number, r: number) {
  const s = ((distance % 4) + 4) % 4,
    i = Math.floor(s),
    a = (i * Math.PI) / 2;
  const x = r * (1 - 2 * (s - i));
  return [
    x * Math.cos(a) - r * Math.sin(a),
    x * Math.sin(a) + r * Math.cos(a),
    Math.PI - a,
  ] as const;
}
export function StreetLife({
  night,
  wet,
  parade,
  flood,
  small,
}: {
  night: boolean;
  wet: boolean;
  parade: boolean;
  flood: boolean;
  small: boolean;
}) {
  const road = useRef<THREE.Group>(null),
    birds = useRef<THREE.Group>(null);
  const lights = useRef<THREE.InstancedMesh>(null),
    rain = useRef<THREE.InstancedMesh>(null);
  const obj = useMemo(() => new THREE.Object3D(), []);
  const time = useRef(0);
  useFrame((_, dt) => {
    time.current += Math.min(dt, 0.1);
    const t = time.current;
    road.current?.children.forEach((g, i) => {
      const [x, z, a] = streetPath(
        t * (parade ? 0.097 : 0.142) - (parade ? i * 0.071 : i * 1.25),
        INNER_HALF - ROAD_WIDTH * 0.26,
      );
      g.position.set(
        x,
        ROAD_TOP + (parade ? 0.045 * Math.abs(Math.sin(t * 8 + i)) : 0),
        z,
      );
      g.rotation.y = a;
      g.rotation.z = parade ? 0.11 * Math.sin(t * 8 + i) : 0;
    });
    birds.current?.children.forEach((bird, i) => {
      const f = ((t + 2) % 23) / 23;
      bird.visible = f < 0.62;
      bird.position.set(
        -8 + 26 * f - i * 0.46,
        1.4 + 0.13 * Math.sin(t * 2 + i),
        -2 + i * 0.37 + Math.sin(t * 0.5),
      );
      bird.children.forEach((wing, j) => {
        wing.rotation.x = (j ? 1 : -1) * (0.32 + 0.69 * Math.sin(t * 10 + i));
      });
    });
    const mesh = rain.current ?? lights.current;
    if (!mesh) return;
    for (let i = 0; i < mesh.count; i++) {
      const phase = t * 1.5 + i * 7.31;
      if (wet) {
        const f = phase % 1,
          [x, z] = streetPath(i * 1.517, INNER_HALF - 0.12 - (i % 4) * 0.12);
        obj.position.set(x, ROAD_TOP + 0.012, z);
        obj.rotation.x = -Math.PI / 2;
        obj.scale.setScalar(0.03 + f * 0.127);
      } else {
        obj.position.set(
          Math.sin(i * 52) * LAWN_HALF + 0.12 * Math.sin(phase),
          0.46 + 0.13 * Math.cos(phase),
          Math.cos(i * 14) * LAWN_HALF + 0.14 * Math.cos(phase),
        );
        obj.scale.setScalar(0.014 + 0.013 * Math.sin(phase * 1.8));
        obj.rotation.x = 0;
      }
      obj.updateMatrix();
      mesh.setMatrixAt(i, obj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      {!flood && (
        <group ref={road}>
          {(parade
            ? ["lion", "visitor:1", "visitor:2", "visitor:3"]
            : ["taxi", "bike:1", "bike:2"]
          )
            .slice(0, small ? 2 : 4)
            .map((kind) => (
              <group key={kind} scale={parade ? 0.82 : 0.66}>
                <Mini kind={kind.split(":")[0]} />
              </group>
            ))}
        </group>
      )}
      {wet ? (
        <instancedMesh
          ref={rain}
          args={[undefined, undefined, small ? 12 : 28]}
          frustumCulled={false}
        >
          <ringGeometry args={[0.86, 1, 14]} />
          <meshBasicMaterial
            transparent
            opacity={0.51}
            color="#d4fbff"
            depthWrite={false}
          />
        </instancedMesh>
      ) : night ? (
        <instancedMesh
          ref={lights}
          args={[undefined, undefined, small ? 12 : 31]}
          frustumCulled={false}
        >
          <octahedronGeometry />
          <meshBasicMaterial color="#ffff72" toneMapped={false} />
        </instancedMesh>
      ) : (
        <group ref={birds}>
          {[0, 1, 2].map((i) => (
            <group key={i}>
              {[-1, 1].map((j) => (
                <group key={j}>
                  <mesh position-z={j * 0.092} rotation-y={j * 0.28}>
                    <boxGeometry args={[0.06, 0.022, 0.195]} />
                    <meshBasicMaterial color="#334967" />
                  </mesh>
                </group>
              ))}
            </group>
          ))}
        </group>
      )}
    </>
  );
}
