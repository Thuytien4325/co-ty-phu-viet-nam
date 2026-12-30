import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as T from "three";
import { fishCount, fishPose, perSchool, schools, swim } from "./bay-fish.js";
import { bake } from "./Landmarks.js";

function fishBody() {
  const parts: Array<Parameters<typeof bake>[0][number]> = [
    {
      geometry: new T.SphereGeometry(1, 10, 6),
      scale: [0.105, 0.112, 0.226],
      color: "#ffffff",
    },
    {
      geometry: new T.SphereGeometry(1, 8, 4),
      scale: [0.109, 0.116, 0.047],
      position: [0, 0, 0.057],
      color: "#875944",
    },
    {
      geometry: new T.SphereGeometry(1, 8, 4),
      scale: [0.094, 0.1, 0.042],
      position: [0, 0, -0.103],
      color: "#94523a",
    },
  ];
  for (const side of [-1, 1]) {
    parts.push(
      {
        geometry: new T.SphereGeometry(0.023, 6, 5),
        position: [side * 0.072, 0.043, 0.132],
        color: "#101322",
      },
      {
        geometry: new T.SphereGeometry(1, 6, 4),
        position: [side * 0.107, -0.025, -0.024],
        scale: [0.052, 0.024, 0.084],
        rotation: [0, -side * 0.63, 0],
        color: "#ffc96a",
      },
    );
  }
  return bake(parts);
}

export function BayFish({ animated }: { animated: boolean }) {
  const bodies = useRef<T.InstancedMesh>(null);
  const tails = useRef<T.InstancedMesh>(null);
  const shadows = useRef<T.InstancedMesh>(null);
  const rings = useRef<T.InstancedMesh>(null);
  const body = useMemo(fishBody, []);
  const elapsed = useRef(0);
  const tmp = useMemo(
    () => ({ obj: new T.Object3D(), pose: fishPose(), color: new T.Color() }),
    [],
  );
  useEffect(() => () => body.dispose(), [body]);
  useEffect(() => {
    for (let i = 0; i < fishCount; i++) {
      tmp.color.set(schools[Math.floor(i / perSchool)].color);
      bodies.current?.setColorAt(i, tmp.color);
      tails.current?.setColorAt(i, tmp.color);
    }
  }, [tmp]);
  useFrame((_, delta) => {
    if (!bodies.current || !tails.current || !shadows.current || !rings.current)
      return;
    if (animated) elapsed.current += Math.min(0.1, delta);
    const { obj, pose } = tmp;
    for (let i = 0; i < fishCount; i++) {
      const { x, y, z, size, yaw, pitch, tail, splash } = swim(
        pose,
        i,
        elapsed.current,
        animated,
      );
      obj.position.set(x, y, z);
      obj.rotation.set(pitch, yaw, 0, "YXZ");
      obj.scale.setScalar(size);
      obj.updateMatrix();
      bodies.current.setMatrixAt(i, obj.matrix);
      obj.translateZ(-0.167 * size);
      obj.rotateY(tail);
      obj.rotateX(-Math.PI / 2);
      obj.translateY(0.092 * size);
      obj.scale.set(0.125 * size, size, 0.055 * size);
      obj.updateMatrix();
      tails.current.setMatrixAt(i, obj.matrix);
      obj.position.set(x, 0.006, z);
      obj.rotation.set(-Math.PI / 2, yaw, 0, "YXZ");
      obj.scale.set(0.14 * size, 0.3 * size, 1);
      obj.updateMatrix();
      shadows.current.setMatrixAt(i, obj.matrix);
      if (i % perSchool === 0) {
        if (splash > 0) swim(pose, i, elapsed.current - splash * 0.55, true);
        obj.position.set(pose.x, 0.017, pose.z);
        obj.scale.setScalar(splash > 0 ? 0.1 + 0.39 * splash : 0);
        obj.updateMatrix();
        rings.current.setMatrixAt(i / perSchool, obj.matrix);
      }
    }
    for (const mesh of [
      bodies.current,
      tails.current,
      shadows.current,
      rings.current,
    ])
      mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <group name="bay-fish">
      <instancedMesh
        ref={bodies}
        args={[body, undefined, fishCount]}
        frustumCulled={false}
        raycast={() => {}}
      >
        <meshBasicMaterial vertexColors toneMapped={false} />
      </instancedMesh>
      <instancedMesh
        ref={tails}
        args={[undefined, undefined, fishCount]}
        frustumCulled={false}
        raycast={() => {}}
      >
        <cylinderGeometry args={[1, 0.21, 0.185, 5]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh
        ref={shadows}
        args={[undefined, undefined, fishCount]}
        frustumCulled={false}
        raycast={() => {}}
      >
        <circleGeometry args={[1, 12]} />
        <meshBasicMaterial
          color="#003c4e"
          transparent
          opacity={0.42}
          depthWrite={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={rings}
        args={[undefined, undefined, schools.length]}
        frustumCulled={false}
        raycast={() => {}}
      >
        <ringGeometry args={[0.9, 1, 24]} />
        <meshBasicMaterial
          color="#dafff9"
          transparent
          opacity={0.76}
          depthWrite={false}
        />
      </instancedMesh>
    </group>
  );
}
