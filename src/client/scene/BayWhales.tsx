import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as T from "three";
import { SpaceWhale } from "./SpaceWhale.js";
import { swimWhale, whalePose } from "./whale-route.js";

const drops = 44;
function Swimmer({
  calf,
  animated,
  clock,
}: {
  calf: boolean;
  animated: boolean;
  clock: { current: number };
}) {
  const root = useRef<T.Group>(null);
  const body = useRef<T.Group>(null);
  const foam = useRef<T.Group>(null);
  const spray = useRef<T.InstancedMesh>(null);
  const pose = useMemo(whalePose, []);
  const matrix = useMemo(() => new T.Matrix4(), []);
  useFrame(() => {
    if (!root.current || !body.current || !foam.current || !spray.current)
      return;
    const {
      position,
      forward,
      pitch,
      roll,
      wake,
      spray: age,
    } = swimWhale(pose, clock.current, calf, animated);
    root.current.position.set(position.x, 0, position.z);
    root.current.rotation.y = Math.atan2(forward.x, forward.z);
    body.current.position.y = position.y / root.current.scale.x;
    body.current.rotation.set(pitch, 0, roll);
    foam.current.visible = wake > 0;
    foam.current.scale.x = wake;
    spray.current.visible = age >= 0;
    if (age < 0) return;
    // Two diverging plumes. Stagger emission and let gravity pull the droplets back.
    for (let i = 0; i < drops; i++) {
      const t = age - Math.floor(i / 2) * 0.033;
      const speed = 3.96 + 0.58 * Math.sin(i * 7.35);
      const x = (i % 2 ? 1 : -1) * t * (0.48 + 0.33 * Math.sin(i * 3.1));
      const y = 0.53 + speed * t - 5.2 * t * t;
      const z = 0.7 - t * (0.64 + 0.39 * Math.cos(i * 1.72));
      const r = t >= 0 && y > 0 ? 0.047 + 0.018 * Math.cos(i) : 0;
      matrix
        .makeScale(r, r * (1 + Math.abs(speed - 10.4 * t) * 0.3), r)
        .setPosition(x, y, z);
      spray.current.setMatrixAt(i, matrix);
    }
    spray.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group
      ref={root}
      scale={calf ? 0.47 : 0.81}
      name={calf ? "whale-calf" : "whale-mother"}
    >
      <group ref={body}>
        <SpaceWhale animated={animated} orbit={false} />
      </group>
      <group ref={foam}>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            rotation-y={side * -0.23}
            position={[side * 0.4, 0.016, -0.24]}
            scale={[0.066, 0.014, 0.87]}
          >
            <sphereGeometry args={[1, 10, 6]} />
            <meshBasicMaterial
              color="#c6ffff"
              transparent
              opacity={0.8}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
      <instancedMesh
        ref={spray}
        args={[undefined, undefined, drops]}
        frustumCulled={false}
        raycast={() => {}}
      >
        <sphereGeometry args={[1, 6, 4]} />
        <meshBasicMaterial color="#dcffff" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

export function BayWhales({ animated }: { animated: boolean }) {
  const clock = useRef(0);
  useFrame((_, delta) => {
    if (animated) clock.current += Math.min(0.1, delta);
  }, -1);
  return (
    <>
      <Swimmer calf={false} animated={animated} clock={clock} />
      <Swimmer calf animated={animated} clock={clock} />
    </>
  );
}
