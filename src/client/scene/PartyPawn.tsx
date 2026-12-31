import { useFrame } from "@react-three/fiber";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { director } from "../director/director.js";
import { playerEffect } from "../event-effects.js";
import {
  impactArt,
  impacts,
  type PartyImpact,
  partyDuration,
} from "../party.js";
import { usePartyHits } from "../usePartyHits.js";
import { Charm, Crown } from "./FestivalArt.js";
import { boatScale, FloodBoat } from "./FloodBoat.js";
import { PrankProp, prankMotion } from "./PrankProp.js";
import { patrolGeometry } from "./Transit.js";
export function PartyPawn({
  leader,
  streak,
  animated,
  color,
  height,
  poor,
  stars,
  seat,
  flood,
  children,
}: {
  seat: number;
  leader: boolean;
  streak: boolean;
  animated: boolean;
  color: string;
  height: number;
  poor: boolean;
  stars: number;
  flood: boolean;
  children: ReactNode;
}) {
  const hits = usePartyHits(seat);
  const frog = hits.some((h) => h.kind === "frog");
  const rig = useRef<THREE.Group>(null);
  const model = useRef<THREE.Group>(null);
  const [reaction, set] = useState<{
    kind: string;
    at: number;
    still: boolean;
  } | null>(null);
  const cash = useRef<THREE.Group>(null);
  useEffect(() => {
    let timer = 0;
    function clear() {
      window.clearTimeout(timer);
      set(null);
    }
    const off = director.registerPresenter({
      cancel: clear,
      snap: clear,
      async animate(e, ctx) {
        let kind: string =
          ctx.next.config.partyEffects === false ? "" : playerEffect(e, seat);
        if (e.type === "RentPaid" && e.owner === seat && e.amount >= 250000)
          kind = "rich";
        if (e.type === "BoughtOut" && e.previousOwner === seat) kind = "angry";
        if (
          (e.type === "PropertySold" ||
            e.type === "PropertyGiven" ||
            e.type === "PlayerBankrupt") &&
          e.seat === seat
        )
          kind = "cry";
        if (e.type === "DiceRolled" && e.seat === seat && e.isDouble)
          kind = "jump";
        if (!kind || ctx.playbackRate > 1) return;
        window.clearTimeout(timer);
        set({ kind, at: performance.now(), still: ctx.reducedMotion });
        timer = window.setTimeout(clear, 2000);
      },
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [seat]);
  const latest = hits.at(-1);
  const mood =
    latest && latest.at > (reaction?.at ?? 0) ? undefined : reaction?.kind;
  useFrame(({ invalidate }) => {
    const g = model.current;
    if (!g) return;
    const now = performance.now();
    g.position.x = g.position.y = g.position.z = 0;
    g.scale.setScalar(1);
    let flip = 0,
      spin = 0,
      lean = 0,
      bounce = 0;
    for (const hit of hits) {
      if (hit.reduced) continue;
      const t = (now - hit.at) / 1000;
      if (hit === latest) prankMotion(g, hit.kind, t);
      switch (hit.kind) {
        case "slipper":
          flip = -1.45 * Math.max(0, Math.min(1, t * 6, (2.6 - t) * 4));
          break;
        case "dance":
          spin = t * 6;
          lean += Math.sin(t * 13) * 0.5;
          bounce += Math.abs(Math.sin(t * 10)) * 0.23;
          break;
        case "bomb":
        case "brick":
        case "bolt":
          lean += Math.sin(t * 34) * Math.exp(-4 * t) * 0.58;
          bounce += Math.max(0, 1 - t * 2) * Math.abs(Math.sin(t * 7)) * 0.4;
          break;
        case "egg":
        case "water":
        case "tomato":
          lean += Math.sin(t * 22) * 0.34 * Math.exp(-3 * t);
          break;
        case "kiss":
        case "flowers":
        case "beer":
          bounce += Math.abs(Math.sin(t * 7)) * 0.13 * Math.max(0, 1 - t);
          break;
      }
    }

    if (reaction) {
      const t = reaction.still ? 0.5 : Math.min(1, (now - reaction.at) / 2000);
      if (!reaction.still && t < 1) invalidate();
      const wave = Math.sin(Math.PI * t);
      if (mood === "cry") {
        g.scale.y = 1 - 0.4 * wave;
        flip += wave * 0.45;
      }
      if (mood === "fine") {
        g.scale.y = 1 - 0.22 * wave;
        lean += 0.17 * Math.sin(t * 26) * wave;
      }
      if (mood === "swap" && !reaction.still) spin += Math.PI * 2 * t;
      if (mood === "angry") {
        bounce += 0.15 * Math.abs(Math.sin(t * 19)) * wave;
        lean += 0.22 * Math.sin(t * 31) * wave;
      }
      if (mood === "jump") {
        bounce += 0.45 * Math.abs(Math.sin(t * Math.PI * 3));
        spin += t * 2 * Math.PI;
      }
      if (cash.current) {
        cash.current.position.y = 0.65 + wave * 0.8;
        cash.current.rotation.y = t * 5;
      }
    }
    g.rotation.set(flip, spin, lean);
    g.position.y += flood ? 0 : bounce;
  });
  return (
    <>
      <group ref={rig} scale={flood ? boatScale() : 1}>
        {flood && <FloodBoat rig={rig} color={color} animated={animated} />}
        <group
          position-y={flood ? 0.083 : 0}
          rotation-y={flood ? -Math.PI / 4 : 0}
          scale={flood ? 0.82 : 1}
        >
          <group ref={model} visible={!frog}>
            {children}
            {leader && !latest && !mood && (
              <group name="leader-crown">
                <Crown color={color} animated={animated} y={height + 0.09} />
              </group>
            )}
            {streak && (
              <group position-x={0.33}>
                <Charm art="land_grab" y={0.22} size={0.32} />
              </group>
            )}
            {poor && (
              <group rotation-y={Math.PI / 4}>
                <mesh position={[0, 0.29, 0]}>
                  <cylinderGeometry args={[0.2, 0.24, 0.24, 7]} />
                  <meshStandardMaterial color="#876044" />
                </mesh>
                {[-1, 1].map((i) => (
                  <mesh
                    key={i}
                    position={[i * 0.123, 0.27, 0.188]}
                    rotation-z={i * 0.4}
                  >
                    <boxGeometry args={[0.11, 0.13, 0.022]} />
                    <meshBasicMaterial
                      color={i === 1 ? "#dfbd81" : "#8195aa"}
                    />
                  </mesh>
                ))}
                <group position={[0.33, 0.14, 0.29]}>
                  <Charm art="ghost" size={0.4} y={0.24} />
                </group>
              </group>
            )}
            {mood === "rich" && (
              <>
                <group position={[0.18, 0, 0.18]}>
                  <Charm art="shades" y={height * 0.78} size={0.52} />
                </group>
                <group ref={cash}>
                  {[-1, 1].map((i) => (
                    <group key={i} position-x={i * 0.45}>
                      <Charm art="coin" size={0.34} y={0} />
                    </group>
                  ))}
                </group>
              </>
            )}
            {mood && mood !== "rich" && (
              <Charm
                art={
                  mood === "bonus"
                    ? "coin"
                    : mood === "fine"
                      ? "angry"
                      : mood === "cry"
                        ? "tears"
                        : mood === "angry"
                          ? "angry"
                          : "spark"
                }
                y={height + 0.28}
                size={0.58}
              />
            )}
          </group>
        </group>
      </group>
      {stars > 0 && (
        <group position-x={-0.55}>
          <Pursuit />
          {stars >= 5 && <Charm art="heli" y={1.25} size={0.65} />}
        </group>
      )}
      {hits.map((hit) => (
        <Impact
          key={`${hit.kind}-${hit.at}`}
          hit={hit}
          height={height}
          show={latest === hit && !mood}
        />
      ))}
    </>
  );
}
function Impact({
  hit,
  height,
  show,
}: {
  hit: PartyImpact;
  height: number;
  show: boolean;
}) {
  const { kind: k } = hit;
  const orbit = useRef<THREE.Group>(null);
  const burst = useRef<THREE.InstancedMesh>(null);
  const badge = useRef<THREE.Group>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const [, a, b] = impacts[k];
  const gift = k === "kiss" || k === "beer" || k === "flowers";
  const splash = k === "water" || k === "egg" || k === "tomato";
  const hard = k === "bomb" || k === "brick" || k === "slipper";
  useEffect(() => {
    const mesh = burst.current;
    if (!mesh) return;
    const color = new THREE.Color();
    for (let i = 0; i < mesh.count; i++)
      mesh.setColorAt(i, color.set(i % 2 ? a : b));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [a, b]);
  useFrame(({ invalidate }) => {
    const t = hit.reduced ? 0 : (performance.now() - hit.at) / 1000;
    if (!hit.reduced && t * 1000 < partyDuration(k)) invalidate();
    if (orbit.current) orbit.current.rotation.y = t * 4;
    if (badge.current) {
      const p = (t * 1000) / partyDuration(k);
      badge.current.position.y = gift ? 0.33 * t : 0.045 * Math.sin(t * 8);
      badge.current.scale.setScalar(
        hit.reduced ? 1 : Math.min(1, 0.45 + t * 6, Math.max(0, (1 - p) * 7)),
      );
    }
    const mesh = burst.current;
    if (!mesh) return;
    const progress = t / (gift ? 1.55 : hard ? 0.85 : splash ? 1.08 : 1.32);
    mesh.visible = progress < 1;
    if (!mesh.visible) return;
    for (let i = 0; i < mesh.count; i++) {
      const p = Math.min(1, progress * (1 + (i % 5) * 0.08));
      const theta = i * 2.39996 + (gift ? t * 0.85 : 0);
      const r = gift ? 0.23 + 0.24 * p : 0.09 + p * (hard ? 0.8 : 0.58);
      const height = gift
        ? 0.35 + p * 1.18
        : 0.45 + p * (1.1 + (i % 4) * 0.35) - p * p * 2.05;
      dummy.position.set(
        Math.cos(theta) * r,
        Math.max(0.04, height),
        Math.sin(theta) * r,
      );
      dummy.rotation.set(t * 8 + i, theta, splash ? 0 : t * 5 + i);
      const size = (1 - p) * (0.046 + 0.012 * (i % 3));
      dummy.scale.set(
        size,
        splash ? size * 2.5 : size,
        hard ? size * 0.6 : size,
      );
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      {!hit.reduced && (
        <instancedMesh
          ref={burst}
          args={[undefined, undefined, hard ? 22 : 14]}
          frustumCulled={false}
        >
          {k === "brick" ? (
            <boxGeometry args={[2, 1, 1]} />
          ) : (
            <octahedronGeometry args={[1, 0]} />
          )}
          <meshBasicMaterial toneMapped={false} />
        </instancedMesh>
      )}
      {k === "frog" && <Charm art="frog" size={0.7} y={0.31} />}
      {k === "ice" && (
        <mesh position-y={0.35}>
          <boxGeometry args={[0.68, 0.83, 0.68]} />
          <meshBasicMaterial
            color="#79edff"
            opacity={0.55}
            transparent
            depthWrite={false}
          />
        </mesh>
      )}
      {k === "shield" && (
        <mesh position-y={0.35}>
          <icosahedronGeometry args={[0.58, 1]} />
          <meshBasicMaterial
            color="#37ceff"
            wireframe
            transparent
            opacity={0.55}
          />
        </mesh>
      )}
      {k === "bolt" && (
        <group position-y={0.38}>
          <mesh>
            <capsuleGeometry args={[0.245, 0.24, 6, 12]} />
            <meshBasicMaterial color="#302738" />
          </mesh>
          {[-2, -1, 0, 1, 2].map((i) => (
            <mesh key={i} position={[i * 0.085, 0.4, 0]} rotation-z={-i * 0.22}>
              <coneGeometry args={[0.09, 0.4, 5]} />
              <meshBasicMaterial color="#22192c" />
            </mesh>
          ))}
        </group>
      )}
      {(k === "chickens" || k === "stink") && (
        <group ref={orbit}>
          {[0, 1, 2, 3, 4].map((i) => (
            <group
              key={i}
              position={[
                Math.cos(i * 1.257) * 0.44,
                0.1,
                Math.sin(i * 1.257) * 0.44,
              ]}
            >
              {k === "chickens" ? (
                <Charm art="chickens" size={0.34} y={0.06} />
              ) : (
                <mesh position-y={i * 0.1}>
                  <sphereGeometry args={[0.25, 10, 8]} />
                  <meshBasicMaterial
                    color="#9dd423"
                    transparent
                    opacity={0.62}
                    depthWrite={false}
                  />
                </mesh>
              )}
            </group>
          ))}
        </group>
      )}
      {show && !hit.reduced && <PrankProp hit={hit} height={height} />}
      {show &&
        (hit.reduced ||
          !["rocket", "bees", "ufo", "pit", "buffalo", "magnet"].includes(k)) &&
        k !== "frog" &&
        k !== "chickens" && (
          <group ref={badge}>
            <Charm art={impactArt(k)} y={height + 0.27} size={0.51} />
          </group>
        )}
    </>
  );
}

function Pursuit() {
  const car = useMemo(patrolGeometry, []);
  useEffect(() => () => car.dispose(), [car]);
  return (
    <mesh geometry={car} rotation-y={-0.55} position-z={0.14} scale={1.1}>
      <meshBasicMaterial vertexColors toneMapped={false} />
    </mesh>
  );
}
