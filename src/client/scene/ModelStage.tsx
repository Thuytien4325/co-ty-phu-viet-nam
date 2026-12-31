import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { useResolvedReducedMotion } from "../settings/store.js";
import { PLAYER_COLORS } from "../ui/board-display.js";
import { Portrait, useCharacter, useFacePhoto } from "../ui/Characters.js";
import { ConcertLights, StageShow } from "./ConcertLights.js";
import { FacePhotoHead } from "./FacePhotoHead.js";
import { GlbCharacter } from "./GlbCharacter.js";
import {
  findGlbCharacter,
  rememberPortrait,
  useCustomGlbUrl,
  useGlbCatalog,
  useSeatGlbId,
} from "./glb-registry.js";
import { mascot } from "./mascot.js";
import { siteGeometry } from "./vietnam-sites.js";

function CaptureLocalPortrait({ url }: { url: string }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const source = gl.domElement;
        const size = Math.min(source.width, source.height);
        if (!size || gl.getContext().isContextLost()) return;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 192;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        gl.render(scene, camera);
        ctx.drawImage(
          source,
          (source.width - size) / 2,
          (source.height - size) / 2,
          size,
          size,
          0,
          0,
          192,
          192,
        );
        rememberPortrait(url, canvas.toDataURL("image/webp", 0.9));
      } catch {
        /* Keep the standard avatar if the preview cannot be read. */
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [url, gl, scene, camera]);
  return null;
}
export default function ModelStage({
  place,
  angle,
  zoom,
  seat,
  look,
  color,
  glbId,
  allowCustom,
  customGlbUrl: customGlbUrlOverride,
  onGlbError,
}: {
  place: string;
  angle: number;
  zoom: number;
  seat?: Seat;
  look?: number;
  color?: string;
  glbId?: string | null;
  allowCustom?: boolean;
  customGlbUrl?: string | null;
  onGlbError?: (url: string) => void;
}) {
  const { t } = useLocale();
  const concert = seat === undefined && place === "Concert";
  const reducedMotion = useResolvedReducedMotion();
  const { kind, hat, mood, outfit, tone, hair } = useCharacter(seat ?? 0, look);
  const facePhoto = useFacePhoto(seat ?? 0);
  const showFacePhoto = seat !== undefined && facePhoto !== null;
  const seatColor =
    color ?? (seat === undefined ? "#1264ce" : PLAYER_COLORS[seat]);

  const catalog = useGlbCatalog();
  const resolvedAllowCustom = allowCustom ?? glbId === undefined;
  const storedCustomGlbUrl = useCustomGlbUrl(seat ?? 0);
  const resolvedGlbId = useSeatGlbId(seat ?? 0, glbId);
  const customGlbUrl =
    seat === undefined
      ? null
      : customGlbUrlOverride !== undefined
        ? customGlbUrlOverride
        : resolvedAllowCustom && !resolvedGlbId
          ? storedCustomGlbUrl
          : null;
  const glbEntry =
    seat !== undefined && !customGlbUrl
      ? findGlbCharacter(catalog, resolvedGlbId)
      : null;
  const glbUrl =
    seat !== undefined ? (customGlbUrl ?? glbEntry?.file ?? null) : null;

  const [glbFailedFor, setGlbFailedFor] = useState<string | null>(null);
  const [glbReadyFor, setGlbReadyFor] = useState<string | null>(null);
  const [glbAnimatedFor, setGlbAnimatedFor] = useState<string | null>(null);

  useEffect(() => {
    void glbUrl;
    setGlbFailedFor(null);
    setGlbReadyFor(null);
    setGlbAnimatedFor(null);
  }, [glbUrl]);

  const useGlb =
    seat !== undefined && glbUrl !== null && glbFailedFor !== glbUrl;
  const showProceduralFallback =
    seat === undefined || !useGlb || glbReadyFor !== glbUrl;
  const animated =
    !reducedMotion && (concert || (useGlb && glbAnimatedFor === glbUrl));

  const { geometry, scale, offset } = useMemo(() => {
    if (!showProceduralFallback) {
      return {
        geometry: null,
        scale: 1,
        offset: [0, 0, 0] as [number, number, number],
      };
    }
    const model =
      seat === undefined
        ? siteGeometry(concert ? "ConcertHost" : place)
        : mascot(kind, hat, mood, seatColor, outfit, tone, hair, showFacePhoto);
    model.computeBoundingBox();
    const bounds = model.boundingBox;
    if (bounds && !concert) {
      const minY = showFacePhoto ? Math.min(bounds.min.y, 0.33) : bounds.min.y;
      const maxY = showFacePhoto ? Math.max(bounds.max.y, 0.75) : bounds.max.y;
      const minX = showFacePhoto ? Math.min(bounds.min.x, -0.21) : bounds.min.x;
      const maxX = showFacePhoto ? Math.max(bounds.max.x, 0.21) : bounds.max.x;
      const s =
        0.89 / Math.max(maxX - minX, maxY - minY, bounds.max.z - bounds.min.z);
      const off: [number, number, number] = [
        -(minX + maxX) / 2,
        -(minY + maxY) / 2,
        -(bounds.min.z + bounds.max.z) / 2,
      ];
      return { geometry: model, scale: s, offset: off };
    }
    return {
      geometry: model,
      scale: 1,
      offset: [0, 0, 0] as [number, number, number],
    };
  }, [
    showProceduralFallback,
    concert,
    place,
    seat,
    seatColor,
    kind,
    hat,
    mood,
    outfit,
    tone,
    hair,
    showFacePhoto,
  ]);
  useEffect(() => () => geometry?.dispose(), [geometry]);

  const proceduralNode = geometry ? (
    <group scale={scale}>
      <group position={offset}>
        <mesh castShadow receiveShadow geometry={geometry}>
          <meshStandardMaterial vertexColors roughness={0.78} />
        </mesh>
        {showFacePhoto && facePhoto && (
          <FacePhotoHead photo={facePhoto} rimColor={seatColor} />
        )}
      </group>
    </group>
  ) : null;

  return (
    <Canvas
      frameloop={animated ? "always" : "demand"}
      shadows
      dpr={[1, 2]}
      camera={{ position: [0, seat === undefined ? 1.05 : 0.4, 2.8], fov: 24 }}
      fallback={
        seat !== undefined ? (
          <Portrait
            seat={seat}
            kind={kind}
            hat={hat}
            mood={mood}
            outfit={outfit}
            tone={tone}
            hair={hair}
            previewColor={seatColor}
            glbId={glbId}
            allowCustom={
              resolvedAllowCustom && customGlbUrlOverride === undefined
            }
          />
        ) : (
          <p>
            {t(
              "WebGL 2 requis pour l’aperçu 3D.",
              "WebGL 2 is required for the 3D preview.",
              "Cần WebGL 2 để xem trước mô hình 3D.",
            )}
          </p>
        )
      }
    >
      {customGlbUrl && glbReadyFor === customGlbUrl && (
        <CaptureLocalPortrait url={customGlbUrl} />
      )}
      <hemisphereLight args={["#fff7ed", "#d5e6ff", 1.45]} />
      <directionalLight
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-1.2}
        shadow-camera-right={1.2}
        shadow-camera-top={1.2}
        shadow-camera-bottom={-1.2}
        shadow-normalBias={0.002}
        shadow-bias={-0.0003}
        position={[3, 5, 3]}
        intensity={2.4}
      />
      <directionalLight position={[-3, 2, -2]} intensity={1.35} />
      <group rotation={[0, (angle * Math.PI) / 180, 0]} scale={zoom}>
        <group position={[0, concert ? -0.32 : 0, 0]}>
          {concert && (
            <>
              <StageShow animated={animated} singer />
              <group position={[0, 0.35, 0]}>
                <ConcertLights animated={animated} compact />
              </group>
            </>
          )}
          {useGlb && glbUrl && (
            <group scale={0.89 / 0.926}>
              <group position={[0, -0.435, 0]}>
                <GlbCharacter
                  url={glbUrl}
                  color={seatColor}
                  targetHeight={glbEntry?.targetHeight}
                  rotationY={glbEntry?.rotationY}
                  offsetY={glbEntry?.offsetY}
                  anchorBone={glbEntry?.anchorBone}
                  idleClip={glbEntry?.idleClip}
                  animated={!reducedMotion}
                  fallback={null}
                  onReady={(hasAnims) => {
                    setGlbReadyFor(glbUrl);
                    if (hasAnims) setGlbAnimatedFor(glbUrl);
                  }}
                  onError={() => {
                    setGlbFailedFor(glbUrl);
                    onGlbError?.(glbUrl);
                  }}
                />
              </group>
            </group>
          )}
          {showProceduralFallback && proceduralNode}
        </group>
      </group>
    </Canvas>
  );
}
