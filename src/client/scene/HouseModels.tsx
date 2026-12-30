import { useThree } from "@react-three/fiber";
import { createContext, useContext, useEffect, useMemo } from "react";
import * as T from "three";
import type { HouseStyle, LobbySeat } from "../../shared/protocol/index.js";
import { type Model, makeHouse, models } from "./house-models.js";
import { Surface } from "./Surface.js";

type Choice = {
  seats?: readonly LobbySeat[];
  preview?: HouseStyle;
  miniature: boolean;
  sites: { index: number; geometry: T.BufferGeometry }[];
};
function buildParts(active: string, night: boolean) {
  return models
    .filter((model) => active.split(",").includes(model))
    .flatMap((model) => {
      return [1, 2, 3].map((level) => ({
        model,
        level,
        ...makeHouse(model, night, level),
      }));
    });
}
const HouseContext = createContext<
  Choice & { parts: ReturnType<typeof buildParts> }
>({ miniature: false, parts: [], sites: [] });

// Use the same geometries for the town centre and the outer properties.
export function HouseProvider({
  value,
  night,
  children,
}: {
  value: Choice;
  night: boolean;
  children: React.ReactNode;
}) {
  const { preview, seats, miniature } = value;
  const mixed =
    miniature &&
    (seats
      ? seats.some((s) => s.control !== null && !s.houseStyle)
      : !preview || preview === "auto");
  const active = models
    .filter(
      (m) => mixed || preview === m || seats?.some((s) => s.houseStyle === m),
    )
    .join(",");
  const parts = useMemo(() => buildParts(active, night), [active, night]);
  useEffect(
    () => () => {
      for (const p of parts) {
        p.body.dispose();
        p.trim.dispose();
      }
    },
    [parts],
  );
  const context = useMemo(() => ({ ...value, parts }), [value, parts]);
  return (
    <HouseContext.Provider value={context}>{children}</HouseContext.Provider>
  );
}

export function useHouseModels() {
  const { seats, preview, miniature, parts, sites } = useContext(HouseContext);
  const invalidate = useThree((state) => state.invalidate);
  const batches = useMemo(
    () =>
      parts.map((p) => ({
        ...p,
        count: 0,
        fixed: null as T.InstancedMesh | null,
        paint: null as T.InstancedMesh | null,
      })),
    [parts],
  );
  return useMemo(() => {
    const color = new T.Color();

    return {
      sites,
      choose(tile: number, owner: number | null | undefined, level: number) {
        if (level < 1 || level >= 4) return null;
        const style =
          owner == null
            ? preview
            : seats?.find((s) => s.seat === owner)?.houseStyle;
        if (style && style !== "auto") return style;
        return miniature
          ? models[(tile + Math.floor(tile / 8)) % models.length]
          : null;
      },
      begin() {
        for (const b of batches) b.count = 0;
      },
      place(model: Model, matrix: T.Matrix4, paint: string, level: number) {
        const b = batches.find(
          (item) => item.model === model && item.level === level,
        );
        if (!b?.fixed || !b.paint) return;
        b.fixed.setMatrixAt(b.count, matrix);
        b.paint.setMatrixAt(b.count, matrix);
        b.paint.setColorAt(b.count++, color.set(paint));
      },
      finish() {
        for (const b of batches)
          for (const mesh of [b.fixed, b.paint]) {
            if (!mesh) continue;
            mesh.count = b.count;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            mesh.computeBoundingSphere();
          }
      },
      meshes: batches.map((b) => (
        <group key={b.model + b.level} name={"houses-" + b.model}>
          <instancedMesh
            ref={(m) => {
              b.fixed = m;
            }}
            args={[b.body, undefined, 48]}
            castShadow
          >
            <Surface illuminated vertexColors roughness={0.89} />
          </instancedMesh>
          <instancedMesh
            ref={(m) => {
              b.paint = m;
            }}
            args={[b.trim, undefined, 48]}
            castShadow
          >
            <Surface illuminated vertexColors roughness={0.72} />
          </instancedMesh>
        </group>
      )),
      invalidate,
    };
  }, [sites, batches, miniature, seats, preview, invalidate]);
}
