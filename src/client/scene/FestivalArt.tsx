import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

// One texture per active symbol. Release it after the final wearer disappears.
const textures = new Map<string, { map: THREE.Texture; users: number }>();
export function Charm({
  art,
  size = 0.47,
  y = 0,
}: {
  art: string;
  size?: number;
  y?: number;
}) {
  const material = useRef<THREE.SpriteMaterial>(null);
  useFrame(() => {
    const m = material.current;
    if (m) m.visible = !!m.map?.image;
  });
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const m = material.current;
    if (!m) return;
    let entry = textures.get(art);
    if (!entry) {
      const map = new THREE.TextureLoader().load(
        `/art/party/${art}.svg`,
        invalidateTexture,
      );
      function invalidateTexture() {
        invalidate();
      }
      map.colorSpace = THREE.SRGBColorSpace;
      entry = { map, users: 0 };
      textures.set(art, entry);
    }
    entry.users++;
    m.map = entry.map;
    m.needsUpdate = true;
    return () => {
      if (--entry.users === 0) {
        entry.map.dispose();
        textures.delete(art);
      }
    };
  }, [art, invalidate]);
  return (
    <sprite position-y={y} scale={size} renderOrder={10}>
      <spriteMaterial
        ref={material}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  );
}

// Faceted gold, enamel inlays and beveled rim in one draw call.
function crownMesh(team: string) {
  const positions: number[] = [],
    colors: number[] = [];
  type Point = [number, number, number];
  const v = (i: number, r: number, y: number): Point => [
    Math.cos((i * Math.PI) / 6) * r,
    y,
    Math.sin((i * Math.PI) / 6) * r,
  ];
  function tri(a: Point, b: Point, c: Point, color: string) {
    positions.push(...a, ...b, ...c);
    const rgb = new THREE.Color(color).toArray();
    colors.push(...rgb, ...rgb, ...rgb);
  }
  for (let i = 0; i < 12; i++) {
    const top = (n: number) =>
      v(n, n % 2 ? 0.176 : 0.23, n % 2 ? 0.105 : 0.265);
    const a = v(i, 0.16, 0),
      b = v(i + 1, 0.16, 0),
      c = v(i, 0.18, 0.048),
      d = v(i + 1, 0.18, 0.048);
    tri(a, b, c, "#a54b16");
    tri(b, c, d, "#ffb021");
    tri(c, d, top(i), i % 2 ? "#ffdf54" : "#f48a14");
    tri(top(i), top(i + 1), d, i % 2 ? "#ffc524" : "#fff4a1");
    tri(top(i), top(i + 1), v(i, 0.13, 0.064), "#ffcf3a");
    if (i % 2 === 0) {
      const l = v(i - 0.38, 0.189, 0.112),
        r = v(i + 0.38, 0.189, 0.112),
        u = v(i, 0.212, 0.194),
        bottom = v(i, 0.185, 0.058),
        mid = v(i, 0.221, 0.13);
      tri(l, mid, u, "#fff8d0");
      tri(mid, u, r, team);
      tri(l, mid, bottom, team);
      tri(mid, r, bottom, team);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}
export function Crown({
  color,
  animated,
  y,
}: {
  color: string;
  animated: boolean;
  y: number;
}) {
  const crown = useRef<THREE.Mesh>(null),
    twinkle = useRef<THREE.Group>(null);
  const geometry = useMemo(() => crownMesh(color), [color]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ clock }) => {
    const t = animated ? clock.elapsedTime : 0;
    if (crown.current) {
      crown.current.rotation.y = t * 0.73;
      crown.current.position.y = 0.028 * Math.sin(t * 3);
    }
    twinkle.current?.scale.setScalar(0.8 + 0.22 * Math.sin(6 * t));
  });
  return (
    <group position-y={y}>
      <mesh ref={crown} geometry={geometry} rotation-z={-0.09}>
        <meshBasicMaterial
          side={THREE.DoubleSide}
          vertexColors
          toneMapped={false}
        />
      </mesh>
      <group ref={twinkle} position={[0.21, 0.25, -0.08]}>
        <Charm art="spark" size={0.17} />
      </group>
    </group>
  );
}
export function VictoryFlag({ animated }: { animated: boolean }) {
  const cloth = useRef<THREE.Mesh<THREE.PlaneGeometry>>(null);
  const map = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 192;
    canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    const shade = ctx.createLinearGradient(0, 0, 192, 0);
    shade.addColorStop(0, "#ce0927");
    shade.addColorStop(0.32, "#ff3632");
    shade.addColorStop(0.73, "#d30924");
    shade.addColorStop(1, "#fa3030");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 192, 128);
    ctx.fillStyle = "#ffdf23";
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5,
        r = i % 2 ? 14.7 : 38.4;
      ctx.lineTo(96 + Math.sin(a) * r, 64 - Math.cos(a) * r);
    }
    ctx.fill();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(({ clock, camera }) => {
    const m = cloth.current;
    if (!m) return;
    const t = animated ? clock.elapsedTime * 4 : 0;
    if (m.parent)
      m.parent.rotation.y = Math.atan2(camera.position.x, camera.position.z);
    if (!animated && m.userData.still) return;
    m.userData.still = !animated;
    const a = m.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const u = (i % 13) / 12;
      const ripple = Math.sin(7 * u - t) * u;
      a.setXYZ(
        i,
        0.72 * u,
        (i < 13 ? 1.47 : 0.99) + 0.049 * ripple,
        0.092 * ripple,
      );
    }
    a.needsUpdate = true;
  });
  return (
    <group>
      <mesh position-y={0.77}>
        <cylinderGeometry args={[0.013, 0.021, 1.51, 7]} />
        <meshBasicMaterial color="#ffe39a" />
      </mesh>
      <mesh position-y={1.55}>
        <sphereGeometry args={[0.034, 8, 6]} />
        <meshBasicMaterial color="#ffcd45" />
      </mesh>
      <mesh ref={cloth} frustumCulled={false}>
        <planeGeometry args={[0.72, 0.48, 12, 1]} />
        <meshBasicMaterial
          map={map}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
