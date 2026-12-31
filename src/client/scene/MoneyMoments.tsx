import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Seat } from "../../shared/engine/index.js";
import { director } from "../director/director.js";
import { cashTransfer } from "../event-effects.js";
import { Crown } from "./FestivalArt.js";

type Trip = {
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  duration: number;
};
export function MoneyMoments({
  pawns,
  leader,
  small,
}: {
  pawns: RefObject<(THREE.Group | null)[]>;
  leader?: Seat;
  small: boolean;
}) {
  const coins = useRef<THREE.InstancedMesh>(null),
    notes = useRef<THREE.InstancedMesh>(null),
    shards = useRef<THREE.InstancedMesh>(null);
  const crown = useRef<THREE.Group>(null),
    safe = useRef<THREE.Group>(null);
  const previous = useRef(leader),
    flights = useRef(new Map<string, Trip>());
  const obj = useMemo(() => new THREE.Object3D(), []);
  const invalidate = useThree((s) => s.invalidate);
  const launch = useMemo(
    () => (key: string, from: number, to: number, duration: number) => {
      const a = pawns.current[from],
        b = pawns.current[to];
      if (!a || !b) return;
      flights.current.set(key, {
        from: a.position.clone(),
        to: b.position.clone(),
        start: performance.now(),
        duration,
      });
      invalidate();
    },
    [pawns, invalidate],
  );
  useEffect(() => {
    if (leader === undefined) return;
    if (previous.current !== undefined && previous.current !== leader)
      launch("crown", previous.current, leader, 980);
    previous.current = leader;
  }, [leader, launch]);
  useEffect(() => {
    const reset = () => {
      flights.current.clear();
      invalidate();
    };
    const receive = (e: Event) => {
      const d = (
        e as CustomEvent<{
          kind: string;
          seat: number;
          source: number;
          reduced: boolean;
        }>
      ).detail;
      if (d.kind === "magnet" && !d.reduced)
        launch("coins", d.seat, d.source, 1440);
    };
    window.addEventListener("party-hit", receive);
    const off = director.registerPresenter({
      cancel: reset,
      snap: reset,
      async animate(e, ctx) {
        if (ctx.reducedMotion || ctx.playbackRate > 1) return;
        const payment = cashTransfer(e);
        if (!payment || payment.amount <= 0) return;
        const { from, to, amount } = payment;
        if (e.type === "RentPaid" && from !== null && to !== null)
          launch("coins", from, to, 760);
        if (amount > 500000 && to !== null) launch("notes", to, to, 1550);
        if (amount > 1000000 && from !== null) launch("safe", from, from, 1280);
      },
    });
    return () => {
      for (const pawn of pawns.current) {
        const worn = pawn?.getObjectByName("leader-crown");
        if (worn) worn.visible = true;
      }
      off();
      window.removeEventListener("party-hit", receive);
    };
  }, [launch, invalidate, pawns]);
  useFrame(() => {
    const now = performance.now();
    for (const [key, ref] of [
      ["coins", coins],
      ["notes", notes],
      ["safe", shards],
      ["crown", crown],
    ] as const) {
      const group = ref.current;
      if (!group) continue;
      const trip = flights.current.get(key);
      group.visible = !!trip && now - trip.start < trip.duration;
      if (key === "safe" && safe.current) safe.current.visible = group.visible;
      if (key === "crown" && leader !== undefined) {
        const worn = pawns.current[leader]?.getObjectByName("leader-crown");
        if (worn) worn.visible = !group.visible;
      }
      if (!trip || !group.visible) continue;
      invalidate();
      const f = (now - trip.start) / trip.duration;
      if (key === "crown") {
        group.position.lerpVectors(trip.from, trip.to, f);
        group.position.y += 0.9 + Math.sin(Math.PI * f) * 1.45;
        group.rotation.y = f * 6.28;
        continue;
      }
      if (key === "safe" && safe.current) {
        const vault = safe.current;
        vault.position.copy(trip.from);
        vault.position.y += 0.91;
        vault.scale.setScalar(Math.min(1, (1 - f) * 4));
        vault.children.forEach((c, i) => {
          c.position.x = (i ? 1 : -1) * (0.13 + 0.44 * f);
          c.rotation.z = (i ? -1 : 1) * f * 1.8;
        });
      }
      if (!(group instanceof THREE.InstancedMesh)) continue;
      for (let i = 0; i < group.count; i++) {
        const p = THREE.MathUtils.clamp(
            f * 1.45 - (i / group.count) * 0.45,
            0,
            1,
          ),
          a = i * 2.4;
        obj.position.lerpVectors(trip.from, trip.to, p);
        if (key === "coins")
          obj.position.y += 0.43 + 1.15 * Math.sin(Math.PI * p);
        else {
          const radius = key === "safe" ? p * 0.97 : 0.3 + (0.3 * (i % 3)) / 3;
          obj.position.x += Math.cos(a + p) * radius;
          obj.position.z += Math.sin(a + p) * radius;
          obj.position.y +=
            key === "safe" ? 0.86 + 2 * p - 2.82 * p * p : 1.92 - p * 1.83;
        }
        obj.rotation.set(1 + p * 7, a + p * 4, p * 3);
        obj.scale.setScalar(Math.min(1, Math.sin(p * Math.PI) * 4));
        obj.updateMatrix();
        group.setMatrixAt(i, obj.matrix);
      }
      group.instanceMatrix.needsUpdate = true;
    }
  });
  return (
    <>
      <group ref={crown} visible={false}>
        <Crown color="#ffcd35" animated y={0} />
      </group>
      <group ref={safe} visible={false}>
        {[-1, 1].map((i) => (
          <group key={i}>
            <mesh>
              <boxGeometry args={[0.25, 0.46, 0.32]} />
              <meshStandardMaterial color="#46526b" />
            </mesh>
            <mesh position={[0, 0, 0.17]}>
              <boxGeometry args={[0.204, 0.38, 0.024]} />
              <meshBasicMaterial color="#a7c5d9" />
            </mesh>
            <mesh position={[0, 0, 0.2]}>
              <sphereGeometry args={[0.055, 8, 6]} />
              <meshBasicMaterial color="#ffbf32" />
            </mesh>
          </group>
        ))}
      </group>
      <instancedMesh
        ref={coins}
        visible={false}
        frustumCulled={false}
        args={[undefined, undefined, small ? 4 : 7]}
      >
        <cylinderGeometry args={[0.105, 0.105, 0.039, 14]} />
        <meshBasicMaterial color="#ffbf1c" toneMapped={false} />
      </instancedMesh>
      <instancedMesh
        ref={notes}
        visible={false}
        frustumCulled={false}
        args={[undefined, undefined, small ? 7 : 15]}
      >
        <boxGeometry args={[0.21, 0.015, 0.105]} />
        <meshBasicMaterial color="#89fa58" toneMapped={false} />
      </instancedMesh>
      <instancedMesh
        ref={shards}
        visible={false}
        frustumCulled={false}
        args={[undefined, undefined, small ? 6 : 13]}
      >
        <boxGeometry args={[0.17, 0.018, 0.095]} />
        <meshBasicMaterial color="#ffcd36" toneMapped={false} />
      </instancedMesh>
    </>
  );
}
