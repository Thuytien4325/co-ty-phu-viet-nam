import { Canvas, useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  type BoardRule,
  DECISION_TIMING,
  ECONOMY,
  getBoard,
} from "../../shared/board/index.js";
import type {
  GameConfig,
  KeepCard,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import {
  boardRule,
  economyRule,
  getProperty,
  legalActions,
  netWorth,
  propertyRefund,
  propertyRent,
} from "../../shared/engine/index.js";
import type { HouseStyle, LobbySeat } from "../../shared/protocol/index.js";
import { sceneFor, themes } from "../board-themes.js";
import { clampBoardZoom } from "../board-view.js";
import { diceThrow, jolt, lift, travel } from "../dice-throw.js";
import type { AnimationContext } from "../director/director.js";
import { director, useDirector } from "../director/director.js";
import { disasterIcon } from "../disaster.js";
import {
  type CashTransfer,
  cashTransfer,
  siteColor,
} from "../event-effects.js";
import { useLocale } from "../i18n.js";
import { nightAt, useSettings } from "../settings/store.js";
import {
  playFreedomFanfare,
  playPoliceSiren,
  playPrisonClang,
  soundStep,
} from "../sound.js";
import {
  buildingColor,
  displayedPowerCutRemaining,
  isDisplayedPowerCut,
  money,
  PLAYER_COLORS,
  tileName,
  tilePrice,
} from "../ui/board-display.js";
import { useCharacter, useFacePhoto } from "../ui/Characters.js";
import { lineFinishTiles } from "../ui/line-finish.js";
import {
  boardSeason,
  roofSnow,
  type Season,
  type Sky,
  skyFor,
} from "../weather.js";
import { ConcertHost, HOST_BASE } from "./ConcertLights.js";
import { FacePhotoHead } from "./FacePhotoHead.js";
import { Charm, VictoryFlag } from "./FestivalArt.js";
import { GlbCharacter } from "./GlbCharacter.js";
import {
  findGlbCharacter,
  useCustomGlbUrl,
  useGlbCatalog,
  useSeatGlbId,
} from "./glb-registry.js";
import { HouseProvider, useHouseModels } from "./HouseModels.js";
import { LineMoment, Outage, sideLots } from "./LineMoment.js";
import { MiniatureBay } from "./MiniatureBay.js";
import { MoneyMoments } from "./MoneyMoments.js";
import { mascot } from "./mascot.js";
import { litPawns } from "./night.js";
import { PartyPawn } from "./PartyPawn.js";
import { Mini } from "./PrankProp.js";
import { SpaceWhale } from "./SpaceWhale.js";
import { StreetLife } from "./StreetLife.js";
import { Climate, Surface } from "./Surface.js";
import { courtyard, hoiAnHouse, tiledRoof } from "./vietnam-houses.js";
import { siteGeometry } from "./vietnam-sites.js";
import "./BoardScene.css";
import { useAmbientMotion } from "./ambient.js";
import { BoardFrameGuard } from "./BoardFrameGuard.js";
import {
  BOARD_ELEVATION,
  type BoardOrientation,
  type BoardPan,
  boardScreenHit,
  boardViewRotation,
  DEFAULT_BOARD_ORIENTATION,
  frameBoard,
  initializeBoardCamera,
  openingView,
} from "./board-framing.js";
import {
  BOARD_BOTTOM,
  BOARD_HALF,
  BOARD_TOP,
  buildingBandZ,
  CAMERA_OFFSET,
  faceRotation,
  INNER_HALF,
  isCorner,
  LAWN_HALF,
  LAWN_TOP,
  LOT_DEPTH,
  LOT_GAP,
  LOT_TOP,
  LOT_WIDTH,
  passingSpot,
  pawnSpot,
  ROAD_TOP,
  reserveAnchor,
  SIDE_STEPS,
  screenTop,
  setBoardLength,
  sideFrame,
  startBankPoint,
  TOWN_SCALE,
  tileCenter,
  tilePoint,
  tileRotation,
  tileSize,
  visibleFaces,
} from "./board-layout.js";
import {
  boardAmount,
  cornerTexture,
  FESTIVAL_COLORS,
  gainTexture,
  heldCardTexture,
  lawnTexture,
  lotTexture,
  noteTexture,
  powerCutTexture,
  roadTexture,
  scoreTexture,
  shieldTexture,
  weatherEdges,
} from "./board-textures.js";
import { Downtown, type DowntownHandle } from "./Downtown.js";
import { boardDpr, frameBudget } from "./frame-budget.js";
import { BeachUmbrella, bake, Landmarks } from "./Landmarks.js";
import { Fireworks, Transit } from "./Transit.js";
import { monumentFlagSpot } from "./town-layout.js";
import { useBoardView } from "./use-board-view.js";

const DEFAULT_BOARD_ROTATION = new THREE.Quaternion();
type BoardHitTest = (x: number, y: number) => boolean;
export type PrisonMoment =
  | { kind: "caught"; seat: Seat; id: number }
  | {
      kind: "free";
      seat: Seat;
      method: "doubles" | "released" | "paid" | "card";
      id: number;
    };

type BoardProps = {
  houseSeats?: readonly LobbySeat[];
  previewHouse?: HouseStyle;
  state: PublicState | null;
  glbIds?: Partial<Record<Seat, string | null>>;
  customGlbSeats?: readonly Seat[];
  /** Frozen room rules for a lobby preview before the first game snapshot. */
  config?: GameConfig;
  selected: number | null;
  onSelect: (tile: number) => void;
  /** Legal spaces while the player answers a decision by clicking the board. */
  targets?: readonly number[] | null;
  picked?: number | null;
  pickKey?: string;
  viewerSeat?: Seat | null;
  pickSeat?: Seat;
  preview?: boolean;
  zoom?: number;
  onZoom?: (zoom: number) => void;
  viewResetKey?: number;
  interactiveZoom?: boolean;
  viewLocked?: boolean;
  rotation?: THREE.Quaternion;
  onBoardHitTest?: (test: BoardHitTest) => void;
  onWebGlAvailableChange?: (available: boolean) => void;
  pan?: BoardPan;
  lowGraphics?: boolean;
  /** Where the roll button sits on screen, in canvas pixels. */
  onRollAnchor?: (point: { x: number; y: number }) => void;
  saleSeat?: Seat;
  saleSelected?: readonly number[];
  saleBlocked?: boolean;
  onPrisonMoment?: (moment: PrisonMoment) => void;
};

function saleTargets(state: PublicState | null, seat?: Seat): number[] {
  if (seat === undefined || state?.pending?.kind !== "sell") return [];
  return legalActions(state, seat).flatMap((action) =>
    action.type === "Sell" ? [action.tile] : [],
  );
}

/** Null is inspection mode; even an empty array keeps a decision in choice mode. */
function choiceTargets(props: BoardProps): readonly number[] | null {
  if (props.preview) return null;
  if (props.targets != null) return props.targets;
  if (props.saleSeat !== undefined && props.state?.pending?.kind === "sell")
    return saleTargets(props.state, props.saleSeat);
  return null;
}

// THESIS: a printed property board seen from its Start corner, like the classic tabletop.
// OWN-WORLD: ivory lots with colored plots, big printed prices, a mown lawn, toy buildings.
// STORY: roll, travel left from Start, buy, build, collect; the server owns every rule.
// FIRST VIEWPORT: a diamond board between four corner players, the choice below it.
// FORM: large corners (a printed Start, three landmarks), seven deep lots per side, a road.

const PAWN_SCALE = 0.85;
// The pawn base sits this far below the pawn group's origin.
const PAWN_LIFT = 0.03 * PAWN_SCALE;
const DIE_SIZE = 0.6;
const DIE_SCALE = 1.25;
const DIE_REST_Y = LAWN_TOP + (DIE_SIZE * DIE_SCALE) / 2;
const DIE_REST: readonly [number, number, number][] = [
  [-0.56, DIE_REST_Y, 0.56],
  [0.56, DIE_REST_Y, -0.56],
];
// The roll button lies on the lawn between the resting dice and Start.
const ROLL_SPOT: readonly [number, number, number] = [1.05, LAWN_TOP, 1.05];
const DICE_DEFAULT_COLOR = "#d9473a";
function bankPosition() {
  const [BANK_X, BANK_Z] = startBankPoint();
  // Bank money leaves and lands just above the bank printed on Start.
  return [BANK_X, LOT_TOP + 0.12, BANK_Z] as const;
}

function pawnPosition(seat: Seat, tile: number): [number, number, number] {
  const [x, z] = pawnSpot(seat, tile);
  return [x, (isCorner(tile) ? LOT_TOP : ROAD_TOP) + PAWN_LIFT, z];
}

/** Where a walking pawn touches down on a tile it passes without stopping. */
function passingPosition(seat: Seat, tile: number): [number, number, number] {
  const [x, z] = passingSpot(seat, tile);
  return [x, ROAD_TOP + PAWN_LIFT, z];
}

// Falling streaks and expanding impact rings share board-local coordinates.
// A single buffer handles all drops, including when the camera turns.
function Rainfall({
  storm,
  low,
  still,
}: {
  storm: boolean;
  low: boolean;
  still: boolean;
}) {
  const count = (storm ? 560 : 300) / (low ? 2 : 1);
  const data = useMemo(() => {
    const positions = new Float32Array(count * 6);
    const geometry = new THREE.BufferGeometry();
    const attribute = new THREE.BufferAttribute(positions, 3).setUsage(
      THREE.DynamicDrawUsage,
    );
    geometry.setAttribute("position", attribute);
    return { geometry, attribute, positions };
  }, [count]);
  useEffect(() => () => data.geometry.dispose(), [data]);
  useFrame(({ clock }) => {
    const { positions, attribute } = data;
    const time = still ? 0 : clock.elapsedTime;
    const drift = storm ? 0.38 : 0.16;
    const stride = 9;
    for (let i = 0; i < count; i++) {
      const k = i * 6;
      const group = Math.floor(i / stride);
      const impact = group % 6 === 0 && group * stride + stride <= count;
      const seed = impact ? group * stride : i;
      const x =
        (((seed * 0.754877666 + 0.21) % 1) * 2 - 1) * (BOARD_HALF - 0.16);
      const z =
        (((seed * 0.569840291 + 0.37) % 1) * 2 - 1) * (BOARD_HALF - 0.16);
      const t =
        (time * ((storm ? 1.58 : 1.15) + (seed % 7) * 0.054) + seed * 0.61803) %
        1;
      const ground =
        Math.max(Math.abs(x), Math.abs(z)) > INNER_HALF ? LOT_TOP : LAWN_TOP;
      if (impact) {
        const a = ((i % stride) * Math.PI * 2) / stride;
        const b = a + (Math.PI * 2) / stride;
        const r = 0.018 + 0.12 * t;
        positions[k] = x + r * Math.cos(a);
        positions[k + 3] = x + r * Math.cos(b);
        positions[k + 1] = positions[k + 4] = ground + 0.009;
        positions[k + 2] = z + r * Math.sin(a);
        positions[k + 5] = z + r * Math.sin(b);
      } else {
        const y = (1 - t) * 4.8;
        const end = y + (storm ? 0.32 : 0.19);
        positions[k] = x + drift * y;
        positions[k + 3] = x + drift * end;
        positions[k + 1] = ground + y;
        positions[k + 4] = ground + end;
        positions[k + 2] = positions[k + 5] = z;
      }
    }
    attribute.needsUpdate = true;
  });
  return (
    <lineSegments
      geometry={data.geometry}
      frustumCulled={false}
      renderOrder={3}
    >
      <lineBasicMaterial
        transparent
        opacity={storm ? 0.46 : 0.36}
        color="#d7f5ff"
        depthWrite={false}
        toneMapped={false}
      />
    </lineSegments>
  );
}
function SeasonalParticles({
  season,
  still,
  low,
}: {
  season: Season;
  still: boolean;
  low: boolean;
}) {
  const flakes = useRef<THREE.InstancedMesh>(null);
  const winter = season === "winter";
  const count = (winter ? 150 : 94) / (low ? 2 : 1);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const mesh = flakes.current;
    if (!mesh) return;
    const time = still ? 0 : clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const t = (i * 0.618034 + time * (0.105 + (i % 7) * 0.012)) % 1;
      const wave = i * 4.3 + time * 1.7;
      const x = (((i * 0.75487766) % 1) - 0.5) * BOARD_HALF * 2.5;
      const z = (((i * 0.56984029) % 1) - 0.5) * BOARD_HALF * 2.5;
      const r =
        (winter ? 0.021 : 0.048) *
        (0.8 + (i % 5) * 0.11) *
        Math.min(1, t * 12, (1 - t) * 12);
      dummy.position.set(
        x + Math.sin(wave) * 0.23 - 1.1 * t,
        LAWN_TOP + 4.6 * (1 - t),
        z + Math.cos(wave) * 0.26,
      );
      dummy.rotation.set(wave, Math.cos(wave), wave * 0.67);
      dummy.scale.set(r, r * (winter ? 1 : 0.53), r * (winter ? 1 : 0.23));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={flakes}
      args={[undefined, undefined, count]}
      frustumCulled={false}
    >
      <icosahedronGeometry args={[1, 0]} />
      <meshBasicMaterial
        color={winter ? "#ffffff" : season === "spring" ? "#ffb2d7" : "#ea5b19"}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

function flooded(view: PublicState | null | undefined) {
  return (
    view?.status === "active" &&
    view.worldEvent?.kind === "flood" &&
    view.config.partyEffects !== false &&
    view.config.vietnamEvents !== false
  );
}
function BoardBase({
  flood,
  shadows,
  season,
  sky,
  night,
  onRendered,
  boardRule,
}: {
  flood: boolean;
  season: Season;
  sky: Sky;
  night: boolean;
  shadows: boolean;
  onRendered: () => void;
  boardRule: BoardRule;
}) {
  const { boardMap, boardTheme: setting } = useSettings();
  const boardTheme = sceneFor(
    setting,
    boardMap === "vietnam",
    getBoard(boardRule).length,
  );
  const palette = boardTheme && themes[boardTheme];
  const lawn = useMemo(
    () => lawnTexture(boardRule, boardMap === "vietnam", season, palette),
    [boardRule, boardMap, season, palette],
  );
  const road = useMemo(
    () => roadTexture(season, sky, palette, flood),
    [season, sky, palette, flood],
  );
  const wet = sky === "rain" || sky === "storm";
  const lawnTint = night
    ? wet
      ? "#88b5df"
      : "#aec8ec"
    : {
        clear: "#fffbe9",
        cloudy: "#daf1fc",
        rain: "#abdbe9",
        storm: "#92bfdc",
      }[sky];
  useEffect(() => () => lawn.dispose(), [lawn]);
  useEffect(() => () => road.dispose(), [road]);
  // A two-tone edge: a darker base under a lighter rim that frames the lots.
  const lower = BOARD_HALF * 2 + 0.16;
  const upper = BOARD_HALF * 2 + 0.08;
  const seam = 0.1;
  return (
    <group>
      {shadows && (
        <mesh position={[0, BOARD_BOTTOM - 0.002, 0]} receiveShadow>
          <boxGeometry args={[200, 0.002, 200]} />
          <shadowMaterial opacity={0.13} />
        </mesh>
      )}
      <mesh
        position={[0, (BOARD_BOTTOM + seam) / 2, 0]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[lower, seam - BOARD_BOTTOM, lower]} />
        <meshStandardMaterial
          color={palette?.base ?? "#a597ad"}
          roughness={1}
        />
      </mesh>
      <mesh
        position={[0, (seam + BOARD_TOP) / 2, 0]}
        receiveShadow
        castShadow
        onAfterRender={onRendered}
      >
        <boxGeometry args={[upper, BOARD_TOP - seam, upper]} />
        <meshStandardMaterial color={palette?.rim ?? "#e9e3ed"} roughness={1} />
      </mesh>
      <mesh
        position={[0, ROAD_TOP, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[INNER_HALF * 2, INNER_HALF * 2]} />
        <meshBasicMaterial
          map={road}
          color={
            flood
              ? night
                ? "#9dcef3"
                : "#ffffff"
              : wet
                ? "#a6d2f6"
                : night
                  ? "#bbcdec"
                  : "#ffffff"
          }
          toneMapped={false}
        />
      </mesh>
      <mesh
        position={[0, LAWN_TOP, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[LAWN_HALF * 2, LAWN_HALF * 2]} />
        <meshBasicMaterial map={lawn} color={lawnTint} toneMapped={false} />
      </mesh>
    </group>
  );
}

const ROAD_LIFT = 0.36;
function liftAt(state: PublicState | null | undefined, tile: number) {
  return state && getProperty(state, tile)?.roadblock ? ROAD_LIFT : 0;
}
const TileFace = memo(function TileFace({
  lift,
  index,
  amount,
  owner,
  ownerNumber,
  mine,
  salary,
  onSelect,
  preview,
  dimmed,
  pickable,
  forSale,
  boardRule,
  taiXiuTile,
  unpowered,
}: {
  lift: number;
  index: number;
  amount: number | null;
  owner: Seat | null;
  ownerNumber?: number;
  mine: boolean;
  salary: number;
  onSelect: (tile: number) => void;
  preview?: boolean;
  dimmed: boolean;
  /** A Power Cut darkens the lot until its owner's power returns. */
  unpowered: boolean;
  pickable: boolean;
  forSale: boolean;
  boardRule: BoardRule;
  taiXiuTile?: boolean;
}) {
  const { locale } = useLocale();
  const { boardMap } = useSettings();
  const { season, sky } = useContext(Climate);
  const texture = useMemo(
    () =>
      weatherEdges(
        isCorner(index)
          ? cornerTexture(
              index,
              locale,
              salary,
              boardRule,
              boardMap === "vietnam",
            )
          : lotTexture(index, {
              boardMap: boardMap ?? "world",
              amount,
              owner,
              ownerNumber,
              mine,
              locale,
              forSale,
              boardRule,
              taiXiuTile,
            }),
        season,
        sky,
        index,
        forSale ? null : owner,
      ),
    [
      index,
      amount,
      owner,
      ownerNumber,
      mine,
      locale,
      salary,
      forSale,
      boardRule,
      taiXiuTile,
      boardMap,
      season,
      sky,
    ],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  const [x, z] = tileCenter(index);
  const [along, depth] = tileSize(index);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: R3F meshes are inspected with the accessible board controls.
    <mesh
      position={[x, LOT_TOP + lift + 0.0015, z]}
      rotation={[-Math.PI / 2, 0, faceRotation(index)]}
      receiveShadow
      onClick={(event) => {
        if (preview || !pickable) return;
        event.stopPropagation();
        onSelect(index);
      }}
      onPointerOver={(event) => {
        if (!pickable) return;
        event.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        if (pickable) document.body.style.cursor = "";
      }}
    >
      {/* Canvas width runs along play and its height toward the center. */}
      <planeGeometry args={[along - LOT_GAP, depth - LOT_GAP]} />
      {/* Multiplying the print keeps one texture per tile while choices dim others. */}
      <meshBasicMaterial
        map={texture}
        color={dimmed ? "#9d98a4" : unpowered ? "#7f8bab" : "#ffffff"}
        toneMapped={false}
      />
    </mesh>
  );
});

function BoardTiles({
  viewerSeat,
  state,
  config,
  selected,
  onSelect,
  targets,
  preview,
  saleSeat,
  saleBlocked,
}: BoardProps) {
  const boardConfig = state?.config ?? config;
  const rule = boardConfig ? boardRule(boardConfig) : "country";
  const board = getBoard(rule);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const transforms = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const neutral = useMemo(() => new THREE.Color("#ece6ef"), []);
  useEffect(() => {
    if (targets == null || saleBlocked) document.body.style.cursor = "";
  }, [targets, saleBlocked]);
  useEffect(
    () => () => {
      document.body.style.cursor = "";
    },
    [],
  );
  useEffect(() => {
    if (!mesh.current) return;
    for (const tile of board) {
      const [x, z] = tileCenter(tile.index);
      const [along, depth] = tileSize(tile.index);
      const top = LOT_TOP + liftAt(state, tile.index);
      transforms.position.set(x, (BOARD_TOP + top) / 2, z);
      transforms.rotation.set(0, tileRotation(tile.index), 0);
      transforms.scale.set(along - LOT_GAP, top - BOARD_TOP, depth - LOT_GAP);
      transforms.updateMatrix();
      mesh.current.setMatrixAt(tile.index, transforms.matrix);
      const owner = state ? getProperty(state, tile.index)?.owner : null;
      if (targets != null)
        color.set(targets.includes(tile.index) ? "#ffffff" : "#747983");
      else if (tile.index === selected) color.set("#ffd45e");
      else if (owner != null) color.set(PLAYER_COLORS[owner]);
      else color.copy(neutral);
      mesh.current.setColorAt(tile.index, color);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    if (mesh.current.instanceColor)
      mesh.current.instanceColor.needsUpdate = true;
  }, [state, selected, targets, transforms, color, neutral, board]);
  const salary = boardConfig?.startSalary ?? ECONOMY.startSalary;
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: R3F meshes are inspected with the accessible board controls. */}
      <instancedMesh
        ref={mesh}
        args={[undefined, undefined, board.length]}
        receiveShadow
        castShadow
        onClick={(event) => {
          if (
            preview ||
            event.instanceId === undefined ||
            (targets != null &&
              (saleBlocked || !targets.includes(event.instanceId)))
          )
            return;
          event.stopPropagation();
          onSelect(event.instanceId);
        }}
      >
        <boxGeometry />
        <meshStandardMaterial roughness={1} />
      </instancedMesh>
      {board.map((tile) => {
        const property = state ? getProperty(state, tile.index) : null;
        const owner = property?.owner ?? null;
        return (
          <TileFace
            lift={property?.roadblock ? ROAD_LIFT : 0}
            key={tile.index}
            index={tile.index}
            owner={owner}
            mine={owner != null && owner === viewerSeat}
            ownerNumber={
              state && owner != null
                ? state.turnOrder.indexOf(owner) + 1
                : undefined
            }
            salary={salary}
            dimmed={Boolean(targets && !targets.includes(tile.index))}
            unpowered={Boolean(
              state && property && isDisplayedPowerCut(state, property),
            )}
            pickable={
              !preview &&
              (targets == null ||
                (!saleBlocked && targets.includes(tile.index)))
            }
            forSale={
              saleSeat !== undefined && Boolean(targets?.includes(tile.index))
            }
            boardRule={rule}
            taiXiuTile={boardConfig?.taiXiuTile}
            amount={
              owner != null && state
                ? propertyRent(state, tile.index)
                : tilePrice(tile.index, state ?? (config ? { config } : null))
            }
            onSelect={onSelect}
            preview={preview}
          />
        );
      })}
    </>
  );
}

function outlineGeometry(width: number, depth: number, border: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -depth / 2);
  shape.lineTo(width / 2, -depth / 2);
  shape.lineTo(width / 2, depth / 2);
  shape.lineTo(-width / 2, depth / 2);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-width / 2 + border, -depth / 2 + border);
  hole.lineTo(-width / 2 + border, depth / 2 - border);
  hole.lineTo(width / 2 - border, depth / 2 - border);
  hole.lineTo(width / 2 - border, -depth / 2 + border);
  hole.closePath();
  shape.holes.push(hole);
  return new THREE.ShapeGeometry(shape);
}

function EventBorders({
  state,
  geometry,
  animated,
}: {
  state: PublicState;
  geometry: THREE.ShapeGeometry;
  animated: boolean;
}) {
  const mesh =
    useRef<THREE.InstancedMesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>>(
      null,
    );
  const start = useRef(0);
  const invalidate = useThree((s) => s.invalidate);
  const event = state.worldEvent;
  const lots = state.properties;
  useLayoutEffect(() => {
    const marks = mesh.current;
    if (!marks) return;
    const transform = new THREE.Object3D(),
      tint = new THREE.Color();
    let n = 0;
    for (const lot of lots) {
      const color = siteColor(event, lot);
      if (!color) continue;
      const [x, z] = tileCenter(lot.tile);
      transform.position.set(
        x,
        LOT_TOP + 0.009 + (lot.roadblock ? ROAD_LIFT : 0),
        z,
      );
      transform.rotation.set(-Math.PI / 2, 0, tileRotation(lot.tile));
      transform.scale.set(0.87, 0.92, 1);
      transform.updateMatrix();
      marks.setMatrixAt(n, transform.matrix);
      marks.setColorAt(n++, tint.set(color));
    }
    marks.count = n;
    marks.instanceMatrix.needsUpdate = true;
    if (marks.instanceColor) marks.instanceColor.needsUpdate = true;
    invalidate();
  }, [event, lots, invalidate]);
  useLayoutEffect(() => {
    if (event) start.current = performance.now();
  }, [event]);
  useFrame(() => {
    const marks = mesh.current;
    if (!marks?.count) return;
    const t = animated
      ? Math.min(1, (performance.now() - start.current) / 1800)
      : 1;
    marks.material.opacity = 0.78 + 0.22 * Math.cos(6 * Math.PI * t) * (1 - t);
    if (t < 1) invalidate();
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, undefined, lots.length]}
      raycast={() => null}
      frustumCulled={false}
      renderOrder={1}
    >
      <meshBasicMaterial transparent toneMapped={false} depthWrite={false} />
    </instancedMesh>
  );
}

// Only request a frame when the border changes, even on low graphics.
function WinningEdge({
  state,
  tiles,
  outline,
}: {
  state: PublicState | null;
  tiles: Set<number>;
  outline: THREE.ShapeGeometry;
}) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const { reducedMotion } = useDirector();
  useEffect(() => {
    const node = group.current;
    if (!node) return;
    node.visible = true;
    invalidate();
    if (reducedMotion) return;
    const timer = window.setInterval(() => {
      node.visible = !node.visible;
      invalidate();
    }, 650);
    return () => window.clearInterval(timer);
  }, [reducedMotion, invalidate]);
  return (
    <group ref={group}>
      {Array.from(tiles, (tile) => {
        const [x, z] = tileCenter(tile);
        return (
          <mesh
            key={tile}
            geometry={outline}
            position={[x, LOT_TOP + liftAt(state, tile) + 0.009, z]}
            rotation={[-Math.PI / 2, 0, tileRotation(tile)]}
            renderOrder={4}
            raycast={() => null}
          >
            <meshBasicMaterial
              color="#ffce12"
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function TileFocus({
  state,
  selected,
  preview,
  targets,
  ...props
}: BoardProps) {
  const { reducedMotion } = useDirector();
  const near = useMemo(
    () => lineFinishTiles(preview ? null : state),
    [preview, state],
  );
  const finishes = useMemo(() => {
    const tiles = new Set(near);
    if (!preview)
      for (const p of state?.properties ?? [])
        if (p.roadblock) tiles.add(p.tile);
    return tiles;
  }, [preview, state, near]);
  const outlines = useMemo(
    () => ({
      lot: outlineGeometry(LOT_WIDTH, LOT_DEPTH, 0.06),
      corner: outlineGeometry(LOT_DEPTH, LOT_DEPTH, 0.07),
    }),
    [],
  );
  useEffect(
    () => () => {
      outlines.lot.dispose();
      outlines.corner.dispose();
    },
    [outlines],
  );
  if (preview) return null;
  const pending = state?.pending;
  const decisionTile = pending && "tile" in pending ? pending.tile : null;
  const focused = targets != null ? [] : [decisionTile, selected];
  return (
    <>
      {state &&
        state.config.partyEffects !== false &&
        Array.from(near, (tile) => (
          <LineMoment
            key={tile}
            state={state}
            tile={tile}
            lift={liftAt(state, tile)}
            outline={outlines.lot}
            animate={!reducedMotion && !props.lowGraphics}
          />
        ))}
      {finishes.size > 0 && (
        <WinningEdge state={state} tiles={finishes} outline={outlines.lot} />
      )}
      {focused.map((tile, index) => {
        if (tile == null || (index === 1 && tile === decisionTile)) return null;
        const [x, z] = tileCenter(tile);
        return (
          <mesh
            key={tile}
            geometry={isCorner(tile) ? outlines.corner : outlines.lot}
            position={[x, LOT_TOP + liftAt(state, tile) + 0.004, z]}
            rotation={[-Math.PI / 2, 0, tileRotation(tile)]}
            renderOrder={2}
          >
            <meshBasicMaterial
              color={
                index === 0 && pending ? PLAYER_COLORS[pending.seat] : "#e8a321"
              }
              toneMapped={false}
            />
          </mesh>
        );
      })}
    </>
  );
}

/**
 * A construction animating on one tile: its buildings rise with progress.
 * An earthquake also shakes them sideways along the lot.
 */
type Growth = {
  collapse?: readonly number[];
  tile: number;
  progress: number;
  shake?: number;
};
type TownsHandle = {
  draw: (state: PublicState | null, growth: Growth | null) => void;
};
// Each building starts slightly after the previous one, like a crew at work.
const GROWTH_STAGGER = 0.16;
const GROWTH_SPAN = 0.6;
const growthEase = gsap.parseEase("back.out(2.2)");
/** Every small house on the lots, at most three on each of the 32 spaces. */
const HOUSE_CAPACITY = 160;

/** A unit triangular prism, base on y = 0 and centered on z. */
function prism() {
  const triangle = new THREE.Shape();
  triangle.moveTo(-0.5, 0);
  triangle.lineTo(0.5, 0);
  triangle.lineTo(0, 1);
  triangle.closePath();
  const geometry = new THREE.ExtrudeGeometry(triangle, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  });
  return geometry.translate(0, 0, -0.5);
}

/**
 * The one small house of the lots, front door toward local +z. It is baked
 * into two vertex-coloured geometries that share every instance matrix: a
 * fixed body (walls, door, windows, chimney) and a trim (plinth, roof, ridge)
 * whose shades are multiplied by the owner colour. It keeps few, large parts
 * so a full board stays calm.
 */
function houseGeometry(night: boolean) {
  const width = 0.23;
  const depth = 0.26;
  const wall = 0.185;
  const rise = 0.12;
  const eave = 0.02;
  const thickness = 0.022;
  const front = depth / 2;
  const slope = Math.atan2(rise, width / 2);
  const span = width / 2 + eave;
  const ridge = wall + rise + Math.cos(slope) * thickness;
  const chimneyX = 0.058;
  const chimneyBottom = wall + rise - Math.tan(slope) * chimneyX - 0.01;
  const chimneyTop = ridge + 0.03;
  const box = (x: number, y: number, z: number) =>
    new THREE.BoxGeometry(x, y, z);
  const glass = night ? "#ffda78" : "#3d6584";
  const body = bake([
    {
      geometry: box(width, wall, depth),
      color: "#fffaf4",
      position: [0, wall / 2, 0],
    },
    {
      geometry: prism(),
      color: "#fffaf4",
      position: [0, wall, 0],
      scale: [width, rise, depth],
    },
    // A window and an off-centre door on the front, and two windows like it
    // on every other wall, so the house reads from any side.
    ...[-0.055, 0.055].map((x) => ({
      geometry: box(0.05, 0.056, 0.01),
      color: glass,
      position: [x, 0.105, -front - 0.004] as const,
    })),
    {
      geometry: box(0.05, 0.056, 0.01),
      color: glass,
      position: [-0.055, 0.105, front + 0.004],
    },
    {
      geometry: box(0.06, 0.1, 0.012),
      color: "#8b5a3c",
      position: [0.05, 0.08, front + 0.004],
    },
    ...[-1, 1].flatMap((side) =>
      [-0.07, 0.07].map((z) => ({
        geometry: box(0.01, 0.056, 0.05),
        color: glass,
        position: [side * (width / 2 + 0.004), 0.105, z] as const,
      })),
    ),
    // A stone chimney through the right slope.
    {
      geometry: box(0.044, chimneyTop - chimneyBottom, 0.044),
      color: "#cdbca9",
      position: [chimneyX, (chimneyTop + chimneyBottom) / 2, -0.05],
    },
    {
      geometry: box(0.056, 0.018, 0.056),
      color: "#5e5650",
      position: [chimneyX, chimneyTop, -0.05],
    },
  ]);
  const trim = bake([
    {
      geometry: box(width + 0.03, 0.03, depth + 0.03),
      color: "#c8c8c8",
      position: [0, 0.015, 0],
    },
    // Two roof boards resting on the gable, overhanging every wall.
    ...[-1, 1].map((side) => ({
      geometry: box(span / Math.cos(slope), thickness, depth + 0.05),
      color: "#ffffff",
      position: [
        side * (span / 2 + (Math.sin(slope) * thickness) / 2),
        wall +
          rise -
          Math.tan(slope) * (span / 2) +
          (Math.cos(slope) * thickness) / 2,
        0,
      ] as const,
      rotation: [0, 0, -side * slope] as const,
    })),
    // The ridge beam closes the joint between the boards.
    {
      geometry: box(0.04, 0.024, depth + 0.056),
      color: "#b8b8b8",
      position: [0, ridge - 0.006, 0],
    },
  ]);
  return { body, trim };
}

function Towns({
  state,
  config,
  preview,
  handle,
}: Pick<BoardProps, "state" | "preview" | "config"> & {
  handle: { current: TownsHandle | null };
}) {
  const boardConfig = state?.config ?? config;
  const rule = boardConfig ? boardRule(boardConfig) : "country";
  const board = getBoard(rule);
  const maxLevel =
    boardConfig && economyRule(boardConfig) === "prototype" ? 5 : 4;
  const walls = useRef<THREE.InstancedMesh>(null);
  const roofs = useRef<THREE.InstancedMesh>(null);
  const windows = useRef<THREE.InstancedMesh>(null);
  const details = useRef<THREE.InstancedMesh>(null);
  const patios = useRef<THREE.InstancedMesh>(null);
  const trees = useRef<THREE.InstancedMesh>(null);
  const houseBodies = useRef<THREE.InstancedMesh>(null);
  const houseTrims = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const { lighting, boardMap, tetTheme = true } = useSettings();
  const night = nightAt(
    lighting,
    state?.round,
    tetTheme && state?.worldEvent?.midnight,
  );
  const vietnam = boardMap === "vietnam";
  const styles = useHouseModels();
  const monuments = useRef<(THREE.Mesh | null)[]>([]);
  const models = styles.sites;
  const roofGeometry = useMemo(
    () => (vietnam ? tiledRoof() : prism()),
    [vietnam],
  );
  const garden = useMemo(() => courtyard(tetTheme, night), [tetTheme, night]);
  useEffect(
    () => () => {
      garden.paving.dispose();
      garden.tree.dispose();
    },
    [garden],
  );
  const house = useMemo(
    () => (vietnam ? hoiAnHouse(night, tetTheme) : houseGeometry(night)),
    [vietnam, night, tetTheme],
  );
  const draw = useCallback(
    (view: PublicState | null, growth: Growth | null) => {
      if (
        !walls.current ||
        !roofs.current ||
        !windows.current ||
        !details.current ||
        !patios.current ||
        !trees.current ||
        !houseBodies.current ||
        !houseTrims.current
      )
        return;
      let count = 0;
      let roofCount = 0;
      let windowCount = 0;
      let detailCount = 0;
      styles.begin();
      let patioCount = 0,
        treeCount = 0;
      let houseCount = 0;
      for (const tile of board) {
        const resort = tile.kind === "resort";
        if (tile.kind !== "city" && !resort) continue;
        const monument = monuments.current[tile.index];
        if (monument) monument.visible = false;
        const lot = view && getProperty(view, tile.index);
        const lotTop = LOT_TOP + (lot?.roadblock ? ROAD_LIFT : 0);
        const hosting =
          vietnam &&
          !(view && lot && isDisplayedPowerCut(view, lot)) &&
          (view?.championshipHost?.tile === tile.index ||
            (view?.worldEvent?.kind === "concert" &&
              view.worldEvent.tiles.includes(tile.index)));
        const ordinal = growth?.collapse?.indexOf(tile.index) ?? -1;
        const growing =
          growth?.collapse && ordinal >= 0
            ? {
                ...growth,
                progress: THREE.MathUtils.clamp(
                  1 -
                    1.8 * growth.progress +
                    (0.8 * ordinal) / growth.collapse.length,
                  0,
                  1,
                ),
              }
            : growth?.tile === tile.index
              ? growth
              : null;
        let order = 0;
        const property = view ? getProperty(view, tile.index) : null;
        const owner = property?.owner;
        // A beach never builds: it either stands empty or carries the one
        // bungalow that says it has been bought.
        const level = resort
          ? owner != null || preview
            ? 1
            : 0
          : owner != null
            ? (property?.level ?? 0)
            : preview
              ? 1 + (tile.index % maxLevel)
              : 0;
        if (level === 0) {
          if (owner == null || resort || hosting) continue;
          // Bare land carries a little flag on a stand, so a purchase shows
          // before any house rises.
          const rise = growing
            ? growthEase(
                THREE.MathUtils.clamp(growing.progress / GROWTH_SPAN, 0, 1),
              )
            : 1;
          if (rise <= 0) continue;
          const bandZ = buildingBandZ(tile.index);
          const part = (
            localX: number,
            bottom: number,
            size: [number, number, number],
            hex: string,
          ) => {
            const [x, z] = tilePoint(tile.index, localX, bandZ);
            dummy.rotation.set(0, tileRotation(tile.index), 0);
            dummy.position.set(x, lotTop + bottom + size[1] / 2, z);
            dummy.scale.set(...size);
            dummy.updateMatrix();
            details.current?.setMatrixAt(detailCount, dummy.matrix);
            details.current?.setColorAt(detailCount++, color.set(hex));
          };
          const grown = Math.max(0.02, rise);
          const pole = 0.32 * grown;
          part(0, 0, [0.24, 0.05, 0.24], "#fffaf4");
          part(0, 0.05, [0.022, pole, 0.022], "#6d5b4b");
          part(
            0.085,
            0.04 + pole - 0.1 * grown,
            [0.15, 0.1 * grown, 0.014],
            PLAYER_COLORS[owner],
          );
          continue;
        }
        const roofColor = buildingColor(tile.index, owner, { boardRule: rule });
        const angle = tileRotation(tile.index);
        const bandZ = buildingBandZ(tile.index);
        const [faceX, faceZ] = visibleFaces(tile.index);
        if (!hosting && !resort) {
          const rise = growing
            ? growthEase(
                THREE.MathUtils.clamp(growing.progress / GROWTH_SPAN, 0, 1),
              )
            : 1;
          if (rise > 0) {
            const [px, pz] = tilePoint(tile.index, growing?.shake ?? 0, bandZ);
            dummy.rotation.set(0, angle, 0);
            dummy.position.set(px, lotTop, pz);
            dummy.scale.set(1, rise, 1);
            dummy.updateMatrix();
            patios.current.setMatrixAt(patioCount++, dummy.matrix);
            if (level <= 2)
              trees.current.setMatrixAt(treeCount++, dummy.matrix);
          }
        }
        // Width and height scales of the crew's next building, or null
        // before it starts.
        const stage = (): [number, number] | null => {
          if (!growing) return [1, 1];
          const progress = THREE.MathUtils.clamp(
            (growing.progress - order++ * GROWTH_STAGGER) / GROWTH_SPAN,
            0,
            1,
          );
          if (progress === 0) return null;
          // Overshoots, then settles: the building pops out of its plot.
          return [
            0.7 + 0.3 * Math.min(1, progress * 1.6),
            Math.max(0.02, growthEase(progress)),
          ];
        };
        const model = styles.choose(tile.index, owner, level);
        const smallHouse = (plotX: number, widthScale = 1, heightScale = 1) => {
          const scale = stage();
          if (!scale) return;
          const [x, z] = tilePoint(
            tile.index,
            plotX * (hosting ? 0.67 : 1) + (growing?.shake ?? 0),
            bandZ + (hosting ? faceZ * 0.105 : 0),
          );
          // The door turns toward the camera; the side walls are alike.
          dummy.rotation.set(0, faceZ > 0 ? angle : angle + Math.PI, 0);
          dummy.position.set(x, lotTop + (hosting ? HOST_BASE + 0.104 : 0), z);
          dummy.scale
            .set(
              scale[0] * widthScale,
              scale[1] * heightScale,
              scale[0] * widthScale,
            )
            .multiplyScalar(hosting ? 0.65 : 1);
          dummy.updateMatrix();
          if (model) {
            styles.place(model, dummy.matrix, roofColor, level);
            return;
          }
          houseBodies.current?.setMatrixAt(houseCount, dummy.matrix);
          houseTrims.current?.setMatrixAt(houseCount, dummy.matrix);
          houseTrims.current?.setColorAt(houseCount++, color.set(roofColor));
        };
        const building = (
          plotX: number,
          fullWidth: number,
          fullHeight: number,
          depth = 0.28,
          overhang = 0.05,
          roofHeight = level >= 4 ? 0.13 : 0.12,
        ) => {
          const scale = stage();
          if (!scale) return;
          const width = fullWidth * scale[0];
          const height = fullHeight * scale[1];
          const localX = plotX + (growing?.shake ?? 0);
          const [x, z] = tilePoint(tile.index, localX, bandZ);
          const base = lotTop;
          dummy.rotation.set(0, angle, 0);
          dummy.position.set(x, base + height / 2, z);
          dummy.scale.set(width, height, depth);
          dummy.updateMatrix();
          walls.current?.setMatrixAt(count, dummy.matrix);
          walls.current?.setColorAt(
            count,
            color.set(vietnam ? "#ffca5b" : "#fffaf4"),
          );
          dummy.position.y = base + height;
          dummy.scale.set(width + overhang, roofHeight, depth + overhang);
          dummy.updateMatrix();
          roofs.current?.setMatrixAt(roofCount, dummy.matrix);
          roofs.current?.setColorAt(roofCount++, color.set(roofColor));
          if (vietnam) {
            const ledge = (
              y: number,
              w: number,
              h: number,
              d: number,
              hex: string,
            ) => {
              dummy.position.set(x, base + y, z);
              dummy.scale.set(w, h, d);
              dummy.updateMatrix();
              details.current?.setMatrixAt(detailCount, dummy.matrix);
              details.current?.setColorAt(detailCount++, color.set(hex));
            };
            ledge(
              height * 0.95,
              width + 0.025,
              0.028 * scale[1],
              depth + 0.036,
              roofColor,
            );
            ledge(height + roofHeight, width * 0.61, 0.019, 0.025, "#ffc255");
            if (fullHeight > 0.35) {
              for (const floor of [1, 2]) {
                ledge(
                  (height * floor) / 3,
                  width + 0.045,
                  0.028 * scale[1],
                  depth + 0.064,
                  "#74341e",
                );
                ledge(
                  (height * floor) / 3 + 0.018 * scale[1],
                  width + 0.034,
                  0.013 * scale[1],
                  depth + 0.058,
                  "#ffdb85",
                );
              }
              dummy.position.set(x, base + height + roofHeight * 0.78, z);
              dummy.scale.set(width * 0.72, 0.094 * scale[1], depth * 0.78);
              dummy.updateMatrix();
              roofs.current?.setMatrixAt(roofCount, dummy.matrix);
              roofs.current?.setColorAt(roofCount++, color.set("#d44b25"));
            }
          }
          count += 1;
          // An owner-colored footing and windows on the two faces the camera
          // sees: the roof identifies a house, the height a hotel or landmark.
          dummy.position.y = base + 0.018;
          dummy.scale.set(width + 0.03, 0.036, depth + 0.03);
          dummy.updateMatrix();
          details.current?.setMatrixAt(detailCount, dummy.matrix);
          details.current?.setColorAt(detailCount, color.set(roofColor));
          detailCount += 1;
          const rows = fullHeight > 0.35 ? 3 : 1;
          const paneHeight = Math.min(0.07, height * 0.3);
          for (let row = 0; row < rows; row++) {
            const y = base + (height * (row + 0.55)) / rows;
            for (const column of [-1, 1]) {
              const [windowX, windowZ] = tilePoint(
                tile.index,
                localX + column * width * 0.23,
                bandZ + faceZ * (depth / 2 + 0.004),
              );
              dummy.position.set(windowX, y, windowZ);
              dummy.scale.set(width * 0.2, paneHeight, 0.01);
              dummy.updateMatrix();
              windows.current?.setMatrixAt(windowCount++, dummy.matrix);
            }
            const [sideX, sideZ] = tilePoint(
              tile.index,
              localX + faceX * (width / 2 + 0.004),
              bandZ,
            );
            dummy.position.set(sideX, y, sideZ);
            dummy.scale.set(0.01, paneHeight, depth * 0.34);
            dummy.updateMatrix();
            windows.current?.setMatrixAt(windowCount++, dummy.matrix);
          }
        };
        const pennant = (
          side: number,
          hex: string,
          height: number,
          outward = false,
        ) => {
          const [px, pz] = tilePoint(
            tile.index,
            side * (outward ? 0.32 : 0.42) + (growing?.shake ?? 0),
            bandZ,
          );
          const rise = Math.max(0.02, height);
          dummy.rotation.set(0, angle, 0);
          dummy.position.set(px, lotTop + 0.13 * rise, pz);
          dummy.scale.set(0.02, 0.26 * rise, 0.02);
          dummy.updateMatrix();
          details.current?.setMatrixAt(detailCount, dummy.matrix);
          details.current?.setColorAt(detailCount++, color.set("#6d5b4b"));
          dummy.position.set(
            px + Math.cos(angle) * (outward ? side : -side) * 0.07,
            lotTop + 0.22 * rise,
            pz - Math.sin(angle) * (outward ? side : -side) * 0.07,
          );
          dummy.scale.set(0.14, 0.1 * rise, 0.016);
          dummy.updateMatrix();
          details.current?.setMatrixAt(detailCount, dummy.matrix);
          details.current?.setColorAt(detailCount++, color.set(hex));
        };
        if (model && !resort && level >= 1 && level < 4) {
          smallHouse(0);
        } else if (vietnam && monument && (resort || level >= 4)) {
          const scale = stage();
          if (!scale) continue;
          const [x, z] = tilePoint(
            tile.index,
            (resort && !hosting ? 0.18 : 0) + (growing?.shake ?? 0),
            bandZ + (hosting ? faceZ * 0.11 : 0),
          );
          const size = hosting ? 0.49 : resort ? 0.59 : 1;
          monument.position.set(
            x,
            lotTop + (hosting ? HOST_BASE + 0.104 : 0.045) * scale[1],
            z,
          );
          monument.rotation.set(0, faceZ > 0 ? angle : angle + Math.PI, 0);
          monument.scale.set(size * scale[0], size * scale[1], size * scale[0]);
          monument.visible = true;
          // Keep the landmark's architecture intact and paint the plinth even on stage.
          dummy.rotation.set(0, angle, 0);
          dummy.position.set(
            x,
            lotTop + (hosting ? HOST_BASE + 0.084 : 0.023) * scale[1],
            z,
          );
          dummy.scale.set(
            (hosting ? 0.49 : resort ? 0.55 : 0.92) * scale[0],
            0.046 * scale[1],
            (hosting ? 0.26 : 0.45) * scale[0],
          );
          dummy.updateMatrix();
          details.current.setMatrixAt(detailCount, dummy.matrix);
          details.current.setColorAt(detailCount++, color.set(roofColor));
          // The landmark keeps its own palette, so the owner shows on a
          // pennant at each end of the plot and a stripe along its front.
          if (!resort && !hosting) {
            pennant(-1, roofColor, scale[1]);
            pennant(1, roofColor, scale[1]);
          } else if (!preview && owner != null) {
            const { localX, localZ } = monumentFlagSpot(
              tile.index,
              resort,
              hosting,
            );
            const [fx, fz] = tilePoint(
              tile.index,
              localX + (growing?.shake ?? 0),
              localZ,
            );
            const flagScale = scale[1];
            const flagColor = PLAYER_COLORS[owner];
            const pushFlagPart = (
              bottom: number,
              dimensions: [number, number, number],
              hex: string,
              rotY = angle,
            ) => {
              dummy.rotation.set(0, rotY, 0);
              dummy.position.set(fx, LOT_TOP + bottom + dimensions[1] / 2, fz);
              dummy.scale.set(...dimensions);
              dummy.updateMatrix();
              details.current?.setMatrixAt(detailCount, dummy.matrix);
              details.current?.setColorAt(detailCount++, color.set(hex));
            };
            pushFlagPart(
              0,
              [0.08 * scale[0], 0.036 * flagScale, 0.08 * scale[0]],
              "#fffaf4",
            );
            const poleBottom = 0.036 * flagScale;
            const poleHeight = 0.46 * flagScale;
            pushFlagPart(poleBottom, [0.02, poleHeight, 0.02], "#5d4c3e");
            pushFlagPart(
              poleBottom + poleHeight,
              [0.038, 0.038, 0.038],
              "#ffdf70",
            );
            const wingY = poleBottom + poleHeight - 0.11 * flagScale;
            for (const yaw of [-Math.PI / 4, Math.PI / 4]) {
              pushFlagPart(
                wingY,
                [0.16 * scale[0], 0.1 * flagScale, 0.016],
                flagColor,
                angle + yaw,
              );
            }
          }
        } else if (resort) {
          // A low bungalow under a wide thatch roof, beside the parasol.
          building(0.2, 0.36, 0.14, 0.26, 0.1, 0.14);
        } else if (level >= 1 && level <= 3) {
          if (owner != null && !hosting) {
            const rise = growing
              ? growthEase(
                  THREE.MathUtils.clamp(growing.progress / GROWTH_SPAN, 0, 1),
                )
              : 1;
            if (rise > 0)
              pennant(-1, roofColor, rise * (level === 3 ? 1.65 : 1.32), true);
          }
          if (vietnam) {
            if (level === 1) {
              smallHouse(0, 1, 1);
            } else if (level === 2) {
              smallHouse(0, 1.28, 1.38);
            } else {
              smallHouse(-0.31, 0.82, 1.02);
              smallHouse(0.31, 0.82, 1.02);
              smallHouse(0, 1.18, 1.78);
            }
          } else {
            const offsets =
              level === 1 ? [0] : level === 2 ? [-0.2, 0.2] : [-0.3, 0, 0.3];
            for (const x of offsets) smallHouse(x);
          }
        } else if (level === 4) {
          building(0, 0.44, 0.44, 0.32);
          building(-0.34, 0.14, 0.2);
          building(0.34, 0.14, 0.2);
        } else if (level === 5) {
          building(0, 0.52, 0.6, 0.34);
          building(-0.36, 0.12, 0.3);
          building(0.36, 0.12, 0.3);
        }
      }
      patios.current.count = patioCount;
      trees.current.count = treeCount;
      walls.current.count = count;
      roofs.current.count = roofCount;
      windows.current.count = windowCount;
      details.current.count = detailCount;
      styles.finish();
      houseBodies.current.count = houseTrims.current.count = houseCount;
      for (const object of [
        patios.current,
        trees.current,
        walls.current,
        roofs.current,
        windows.current,
        details.current,
        houseBodies.current,
        houseTrims.current,
      ]) {
        object.instanceMatrix.needsUpdate = true;
        if (object.instanceColor) object.instanceColor.needsUpdate = true;
        object.computeBoundingSphere();
      }
    },
    [preview, dummy, color, board, rule, maxLevel, vietnam, styles],
  );
  useEffect(() => {
    handle.current = { draw };
    return () => {
      handle.current = null;
    };
  }, [handle, draw]);
  useEffect(() => {
    draw(state, null);
    styles.invalidate();
  }, [state, draw, styles]);
  useEffect(() => () => roofGeometry.dispose(), [roofGeometry]);
  useEffect(
    () => () => {
      house.body.dispose();
      house.trim.dispose();
    },
    [house],
  );
  return (
    <>
      {styles.meshes}
      {models.map(({ index, geometry }) => (
        <mesh
          key={index}
          ref={(node) => {
            monuments.current[index] = node;
          }}
          geometry={geometry}
          castShadow
        >
          <Surface illuminated vertexColors roughness={0.84} />
        </mesh>
      ))}
      <instancedMesh
        ref={patios}
        geometry={garden.paving}
        args={[undefined, undefined, 48]}
      >
        <Surface vertexColors illuminated roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={trees}
        geometry={garden.tree}
        args={[undefined, undefined, 48]}
      >
        <Surface vertexColors illuminated roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={houseBodies}
        geometry={house.body}
        args={[undefined, undefined, HOUSE_CAPACITY]}
        castShadow
      >
        <Surface illuminated vertexColors roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={houseTrims}
        geometry={house.trim}
        args={[undefined, undefined, HOUSE_CAPACITY]}
        castShadow
      >
        <Surface
          ownershipInk
          roof={vietnam ? "hoiAn" : "gable"}
          illuminated
          vertexColors
          roughness={0.75}
        />
      </instancedMesh>
      <instancedMesh ref={walls} args={[undefined, undefined, 192]} castShadow>
        <boxGeometry />
        <Surface roughness={0.95} />
      </instancedMesh>
      <instancedMesh
        ref={roofs}
        args={[roofGeometry, undefined, 256]}
        castShadow
      >
        <Surface ownershipInk roof="unit" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={windows} args={[undefined, undefined, 1280]}>
        <boxGeometry />
        <meshBasicMaterial
          color={night ? "#ffdc79" : vietnam ? "#174e4a" : "#35546a"}
        />
      </instancedMesh>
      <instancedMesh
        ref={details}
        args={[undefined, undefined, 1536]}
        castShadow
      >
        <boxGeometry />
        <Surface ownershipInk roughness={1} />
      </instancedMesh>
    </>
  );
}

// The parasol keeps its coral canvas on every beach: it says "beach", and the
// bungalow beside it says who bought it.
function ResortProps({
  boardRule,
  state,
}: {
  boardRule: BoardRule;
  state: PublicState | null;
}) {
  return (
    <>
      {getBoard(boardRule)
        .filter((tile) => tile.kind === "resort")
        .map((tile) => {
          const [x, z] = tilePoint(
            tile.index,
            -0.28,
            buildingBandZ(tile.index) + screenTop(tile.index) * 0.04,
          );
          return (
            <BeachUmbrella
              key={tile.index}
              position={[x, LOT_TOP + liftAt(state, tile.index), z]}
              scale={0.8}
            />
          );
        })}
    </>
  );
}

function unitFrameGeometry(inset: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(0.5, 0.5);
  shape.lineTo(-0.5, 0.5);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-inset, -inset);
  hole.lineTo(-inset, inset);
  hole.lineTo(inset, inset);
  hole.lineTo(inset, -inset);
  hole.closePath();
  shape.holes.push(hole);
  return new THREE.ShapeGeometry(shape);
}

/** Legal spaces glow in the chooser's colour; the clicked one carries a pin. */
function PickHighlights({
  state,
  targets,
  picked,
  color,
  lowGraphics = false,
}: {
  state: PublicState | null;
  targets: readonly number[];
  picked: number | null;
  color: string;
  lowGraphics?: boolean;
}) {
  const { reducedMotion } = useDirector();
  const staticHighlights = reducedMotion || lowGraphics;
  const { invalidate } = useThree();
  const frames = useRef<THREE.InstancedMesh>(null);
  const fills = useRef<THREE.InstancedMesh>(null);
  const pin = useRef<THREE.Group>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const frame = useMemo(() => unitFrameGeometry(0.47), []);
  const fillMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      frame.dispose();
      fillMaterial.dispose();
    },
    [frame, fillMaterial],
  );
  useEffect(() => {
    fillMaterial.color.set(color);
    const outlines = frames.current;
    const glow = fills.current;
    if (!outlines || !glow) return;
    targets.forEach((tile, index) => {
      const [x, z] = tileCenter(tile);
      const [along, depth] = tileSize(tile);
      transform.position.set(x, LOT_TOP + liftAt(state, tile) + 0.0045, z);
      transform.rotation.set(-Math.PI / 2, 0, tileRotation(tile));
      transform.scale.set(along - LOT_GAP, depth - LOT_GAP, 1);
      transform.updateMatrix();
      outlines.setMatrixAt(index, transform.matrix);
      transform.position.y = LOT_TOP + liftAt(state, tile) + 0.003;
      transform.updateMatrix();
      glow.setMatrixAt(index, transform.matrix);
    });
    outlines.count = glow.count = targets.length;
    outlines.instanceMatrix.needsUpdate = true;
    glow.instanceMatrix.needsUpdate = true;
    outlines.computeBoundingSphere();
    glow.computeBoundingSphere();
    invalidate();
  }, [state, targets, color, transform, fillMaterial, invalidate]);
  useFrame((frameState) => {
    const time = frameState.clock.elapsedTime;
    fillMaterial.opacity = staticHighlights
      ? 0.14
      : 0.06 + 0.13 * (0.5 + 0.5 * Math.sin(time * 4));
    if (pin.current) {
      pin.current.position.y = staticHighlights ? 0 : Math.sin(time * 3) * 0.06;
      pin.current.rotation.y = staticHighlights ? 0 : time * 1.4;
    }
    // The board renders on demand; keep frames coming only while choosing.
    if (!staticHighlights) frameState.invalidate();
  });
  const [pinX, pinZ] = picked === null ? [0, 0] : tileCenter(picked);
  return (
    <>
      <instancedMesh
        ref={fills}
        args={[undefined, fillMaterial, SIDE_STEPS * 4]}
        frustumCulled={false}
        renderOrder={1}
      >
        <planeGeometry />
      </instancedMesh>
      <instancedMesh
        ref={frames}
        args={[frame, undefined, SIDE_STEPS * 4]}
        frustumCulled={false}
        renderOrder={2}
      >
        <meshBasicMaterial color={color} toneMapped={false} />
      </instancedMesh>
      {picked !== null && (
        <group
          position={[
            pinX,
            LOT_TOP + (picked === null ? 0 : liftAt(state, picked)),
            pinZ,
          ]}
        >
          <group ref={pin}>
            <group position={[0, 0.82, 0]}>
              <mesh
                position={[0, -0.17, 0]}
                rotation={[Math.PI, 0, 0]}
                castShadow
              >
                <coneGeometry args={[0.105, 0.32, 16]} />
                <meshStandardMaterial color={color} roughness={0.55} />
              </mesh>
              <mesh castShadow>
                <sphereGeometry args={[0.15, 18, 14]} />
                <meshStandardMaterial color={color} roughness={0.55} />
              </mesh>
              <mesh>
                <torusGeometry args={[0.152, 0.026, 8, 24]} />
                <meshStandardMaterial color="#fffaf0" roughness={0.6} />
              </mesh>
            </group>
          </group>
        </group>
      )}
    </>
  );
}

function pennantGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0, -1);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

const BUNTING_FLAGS = 7;
const BUNTING_HEIGHT = 0.62;
const BUNTING_SAG = 0.08;
const BUNTING_HALF = 0.46;

/** Tile-local z of a festival garland: the screen-top edge of the plot. */
function buntingZ(index: number) {
  return screenTop(index) * (LOT_DEPTH / 2 - 0.05);
}

/**
 * Festival cities keep their country colour; a garland of vivid pennants between
 * two masts marks the fête, and the championship host adds its searchlights.
 * The rent multiplier lives in the inspector.
 */
/** A small shield floats over each shielded property until an attack breaks it. */
function ShieldMarkers({ state }: { state: PublicState | null }) {
  const texture = useMemo(shieldTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <>
      {state?.properties
        .filter((property) => property.shielded)
        .map((property) => {
          const [x, z] = tileCenter(property.tile);
          return (
            <sprite
              key={property.tile}
              position={[x, LOT_TOP + liftAt(state, property.tile) + 0.8, z]}
              scale={[0.46, 0.52, 1]}
              renderOrder={4}
            >
              <spriteMaterial
                map={texture}
                transparent
                depthTest={false}
                toneMapped={false}
              />
            </sprite>
          );
        })}
    </>
  );
}

function PowerCutMarker({
  tile,
  remaining,
  unit,
  shielded,
}: {
  tile: number;
  remaining: number;
  unit: "round" | "lap";
  shielded: boolean;
}) {
  const { locale } = useLocale();
  const texture = useMemo(
    () => powerCutTexture(remaining, unit, locale),
    [remaining, unit, locale],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  const [x, z] = tileCenter(tile);
  return (
    <sprite
      position={[x, LOT_TOP + (shielded ? 1.16 : 0.72), z]}
      scale={[0.58, 0.29, 1]}
      renderOrder={4}
    >
      <spriteMaterial
        map={texture}
        transparent
        depthTest={false}
        toneMapped={false}
      />
    </sprite>
  );
}

function PowerCutMarkers({ state }: { state: PublicState | null }) {
  if (!state) return null;
  return (
    <>
      {state.properties
        .map((property) => {
          const status = displayedPowerCutRemaining(state, property);
          if (!status) return null;
          return {
            tile: property.tile,
            remaining: status.remaining,
            unit: status.unit,
            shielded: Boolean(property.shielded),
          };
        })
        .filter(
          (
            entry,
          ): entry is {
            tile: number;
            remaining: number;
            unit: "round" | "lap";
            shielded: boolean;
          } => entry !== null,
        )
        .map(({ tile, remaining, unit, shielded }) => (
          <PowerCutMarker
            key={tile}
            tile={tile}
            remaining={remaining}
            unit={unit}
            shielded={shielded}
          />
        ))}
    </>
  );
}

function FestivalMarkers({
  state,
  animated,
}: {
  state: PublicState | null;
  animated: boolean;
}) {
  const vietnam = useSettings().boardMap === "vietnam";
  const powered = (index: number) => {
    const property = state && getProperty(state, index);
    return !state || !property || !isDisplayedPowerCut(state, property);
  };
  const host = state?.championshipHost;
  const concert = vietnam && host && powered(host.tile) ? host : null;
  const guest =
    state?.worldEvent?.kind === "concert" && powered(state.worldEvent.tiles[0])
      ? state.worldEvent.tiles[0]
      : undefined;
  const masts = useRef<THREE.InstancedMesh>(null);
  const cords = useRef<THREE.InstancedMesh>(null);
  const flags = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const pennant = useMemo(pennantGeometry, []);
  const festivalKey = state
    ? [
        ...new Set([
          ...state.festivalTiles.filter(
            (tile) => powered(tile) && tile !== concert?.tile && tile !== guest,
          ),
          ...(!vietnam && guest !== undefined ? [guest] : []),
          ...(!vietnam &&
          state.championshipHost &&
          powered(state.championshipHost.tile)
            ? [state.championshipHost.tile]
            : []),
        ]),
      ].join(",")
    : "";
  const festivals = useMemo(
    () => (festivalKey ? festivalKey.split(",").map(Number) : []),
    [festivalKey],
  );
  const hostTile = host && powered(host.tile) ? host.tile : null;
  const hostSpot =
    hostTile === null ? null : tilePoint(hostTile, 0, buntingZ(hostTile));
  useEffect(() => () => pennant.dispose(), [pennant]);
  useEffect(() => {
    const mastMesh = masts.current;
    const cordMesh = cords.current;
    const flagMesh = flags.current;
    if (!mastMesh || !cordMesh || !flagMesh) return;
    let mastCount = 0;
    let cordCount = 0;
    let flagCount = 0;
    for (const tile of festivals) {
      const angle = tileRotation(tile);
      const z = buntingZ(tile);
      for (const side of [-1, 1]) {
        const [x, worldZ] = tilePoint(tile, side * BUNTING_HALF, z);
        transform.position.set(
          x,
          LOT_TOP + liftAt(state, tile) + BUNTING_HEIGHT / 2,
          worldZ,
        );
        transform.rotation.set(0, 0, 0);
        transform.scale.set(1, BUNTING_HEIGHT, 1);
        transform.updateMatrix();
        mastMesh.setMatrixAt(mastCount++, transform.matrix);
      }
      // Two straight cord halves meet at the sagging middle of the garland.
      for (const side of [-1, 1]) {
        const [x, worldZ] = tilePoint(tile, (side * BUNTING_HALF) / 2, z);
        transform.position.set(
          x,
          LOT_TOP + liftAt(state, tile) + BUNTING_HEIGHT - BUNTING_SAG / 2,
          worldZ,
        );
        transform.rotation.set(
          0,
          angle,
          side * Math.atan2(BUNTING_SAG, BUNTING_HALF),
        );
        transform.scale.set(Math.hypot(BUNTING_HALF, BUNTING_SAG), 1, 1);
        transform.updateMatrix();
        cordMesh.setMatrixAt(cordCount++, transform.matrix);
      }
      for (let flag = 0; flag < BUNTING_FLAGS; flag++) {
        const along =
          -BUNTING_HALF * 0.86 +
          (flag * BUNTING_HALF * 1.72) / (BUNTING_FLAGS - 1);
        const [x, worldZ] = tilePoint(tile, along, z);
        const drop = BUNTING_SAG * (1 - Math.abs(along) / BUNTING_HALF);
        transform.position.set(
          x,
          LOT_TOP + liftAt(state, tile) + BUNTING_HEIGHT - drop,
          worldZ,
        );
        transform.rotation.set(0, angle, 0);
        transform.scale.set(0.085, 0.11, 1);
        transform.updateMatrix();
        flagMesh.setMatrixAt(flagCount, transform.matrix);
        flagMesh.setColorAt(
          flagCount++,
          color.set(FESTIVAL_COLORS[(flag + tile) % FESTIVAL_COLORS.length]),
        );
      }
    }
    mastMesh.count = mastCount;
    cordMesh.count = cordCount;
    flagMesh.count = flagCount;
    for (const mesh of [mastMesh, cordMesh, flagMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [state, festivals, transform, color]);
  return (
    <>
      <instancedMesh ref={masts} args={[undefined, undefined, 80]} castShadow>
        <cylinderGeometry args={[0.012, 0.014, 1, 6]} />
        <meshStandardMaterial color="#b98a3e" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={cords} args={[undefined, undefined, 80]}>
        <boxGeometry args={[1, 0.006, 0.006]} />
        <meshBasicMaterial color="#6d5a3c" />
      </instancedMesh>
      <instancedMesh
        ref={flags}
        args={[pennant, undefined, 40 * BUNTING_FLAGS]}
        castShadow
      >
        <meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
      </instancedMesh>
      {vietnam && guest !== undefined && guest !== concert?.tile && (
        <group position-y={liftAt(state, guest)}>
          <ConcertHost
            color={buildingColor(
              guest,
              state ? getProperty(state, guest)?.owner : null,
              state?.config,
            )}
            empty={!state || !getProperty(state, guest)?.level}
            tile={guest}
            multiplier={2}
            animated={animated}
          />
        </group>
      )}
      {concert ? (
        <group position-y={liftAt(state, concert.tile)}>
          <ConcertHost
            color={buildingColor(
              concert.tile,
              state ? getProperty(state, concert.tile)?.owner : null,
              state?.config,
            )}
            empty={!state || !getProperty(state, concert.tile)?.level}
            tile={concert.tile}
            multiplier={concert.multiplier}
            animated={animated}
          />
        </group>
      ) : (
        hostSpot && (
          <group
            position={[
              hostSpot[0],
              LOT_TOP + (hostTile === null ? 0 : liftAt(state, hostTile)),
              hostSpot[1],
            ]}
          >
            <FestivalBeams />
          </group>
        )
      )}
    </>
  );
}

/** Two crossed searchlights mark the city that a player chose to host. */
function FestivalBeams() {
  return (
    <>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * 0.16, 0.95, 0]}
          rotation={[0, Math.PI / 4, side * -0.32]}
        >
          <cylinderGeometry args={[0.2, 0.025, 1.9, 14, 1, true]} />
          <meshBasicMaterial
            color="#fff1b0"
            transparent
            opacity={0.2}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </>
  );
}

const PIP_COORDINATES: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};
const DIE_FACES: {
  value: number;
  position: [number, number, number];
  rotation: [number, number, number];
}[] = [
  { value: 1, position: [0, 0.302, 0], rotation: [-Math.PI / 2, 0, 0] },
  { value: 6, position: [0, -0.302, 0], rotation: [Math.PI / 2, 0, 0] },
  { value: 2, position: [0, 0, 0.302], rotation: [0, 0, 0] },
  { value: 5, position: [0, 0, -0.302], rotation: [0, Math.PI, 0] },
  { value: 3, position: [0.302, 0, 0], rotation: [0, Math.PI / 2, 0] },
  { value: 4, position: [-0.302, 0, 0], rotation: [0, -Math.PI / 2, 0] },
];
function diceRotation(value: number) {
  if (value === 2) return [-Math.PI / 2, 0, 0];
  if (value === 3) return [0, 0, Math.PI / 2];
  if (value === 4) return [0, 0, -Math.PI / 2];
  if (value === 5) return [Math.PI / 2, 0, 0];
  if (value === 6) return [Math.PI, 0, 0];
  return [0, 0, 0];
}
function Die({
  groupRef,
  materialRef,
  geometry,
  position,
}: {
  groupRef: (group: THREE.Group | null) => void;
  materialRef: (material: THREE.MeshLambertMaterial | null) => void;
  geometry: THREE.BufferGeometry;
  position: readonly [number, number, number];
}) {
  const pips = useRef<THREE.InstancedMesh>(null);
  const { tetTheme = true, boardMap } = useSettings();
  const blossom = useMemo(() => {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 40; i++) {
      const angle = (i * Math.PI) / 20,
        r = 0.049 + 0.009 * Math.sin(5 * angle);
      const x = Math.cos(angle) * r,
        y = Math.sin(angle) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    return shape;
  }, []);
  const pipColor = tetTheme
    ? "#ffdf65"
    : boardMap === "vietnam"
      ? "#ffd34d"
      : "#fffaf0";
  useEffect(() => {
    const mesh = pips.current;
    if (!mesh) return;
    // All 21 pips of a die share one draw call.
    const face = new THREE.Object3D();
    const pip = new THREE.Object3D();
    face.add(pip);
    let count = 0;
    for (const { value, position, rotation } of DIE_FACES) {
      face.position.set(...position);
      face.rotation.set(...rotation);
      for (const [x, y] of PIP_COORDINATES[value]) {
        pip.position.set(x * 0.15, y * 0.15, 0);
        face.updateMatrixWorld(true);
        mesh.setMatrixAt(count++, pip.matrixWorld);
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);
  return (
    <group ref={groupRef} position={[...position]} scale={DIE_SCALE}>
      <mesh geometry={geometry} castShadow>
        <meshLambertMaterial
          ref={materialRef}
          color={DICE_DEFAULT_COLOR}
          emissive={DICE_DEFAULT_COLOR}
          emissiveIntensity={0.48}
          toneMapped={false}
        />
      </mesh>
      <instancedMesh ref={pips} args={[undefined, undefined, 21]}>
        {tetTheme ? (
          <shapeGeometry args={[blossom]} />
        ) : (
          <circleGeometry args={[0.05, 14]} />
        )}
        <meshBasicMaterial color={pipColor} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

function Pawn({
  leader,
  streak,
  poor,
  stars,
  flood,
  expression,
  look,
  glbId,
  customGlbSeats,
  seat,
  night,
  active,
  jailed = false,
  animated = true,
  castShadow = true,
  groupRef,
}: {
  seat: Seat;
  night: boolean;
  active: boolean;
  jailed?: boolean;
  animated?: boolean;
  castShadow?: boolean;
  expression?: number;
  look?: number;
  leader: boolean;
  streak: boolean;
  poor: boolean;
  stars: number;
  flood: boolean;
  glbId?: string | null;
  customGlbSeats?: readonly Seat[];
  groupRef: (group: THREE.Group | null) => void;
}) {
  const {
    kind,
    hat,
    mood: usual,
    outfit,
    tone,
    hair,
  } = useCharacter(seat, look);
  const mood = expression ?? usual;
  const color = PLAYER_COLORS[seat];
  const facePhoto = useFacePhoto(seat);
  const catalog = useGlbCatalog();
  const allowCustom = customGlbSeats
    ? customGlbSeats.includes(seat)
    : glbId === undefined;
  const storedCustomGlbUrl = useCustomGlbUrl(seat);
  const resolvedGlbId = useSeatGlbId(seat, glbId);
  const customGlbUrl =
    allowCustom && !resolvedGlbId ? storedCustomGlbUrl : null;
  const glbEntry = customGlbUrl
    ? null
    : findGlbCharacter(catalog, resolvedGlbId);
  const glbUrl = customGlbUrl ?? glbEntry?.file ?? null;
  const [glbFailedFor, setGlbFailedFor] = useState<string | null>(null);
  const [glbReadyFor, setGlbReadyFor] = useState<string | null>(null);
  useEffect(() => {
    void glbUrl;
    setGlbFailedFor(null);
    setGlbReadyFor(null);
  }, [glbUrl]);
  const useGlb = glbUrl !== null && glbFailedFor !== glbUrl;
  const showMascotFallback = !useGlb || glbReadyFor !== glbUrl;
  const figure = useMemo(
    () =>
      showMascotFallback
        ? mascot(kind, hat, mood, color, outfit, tone, hair, facePhoto !== null)
        : null,
    [showMascotFallback, kind, hat, mood, color, outfit, tone, hair, facePhoto],
  );
  useEffect(() => () => figure?.dispose(), [figure]);
  const mascotNode = figure ? (
    <>
      <mesh geometry={figure} castShadow={castShadow}>
        <meshStandardMaterial
          key={String(night)}
          {...(night ? { onBeforeCompile: litPawns } : {})}
          vertexColors
          roughness={0.68}
        />
      </mesh>
      {facePhoto && <FacePhotoHead photo={facePhoto} rimColor={color} />}
    </>
  ) : null;
  const cageRef = useRef<THREE.Group>(null);
  const cageDrop = useRef(0);
  useEffect(() => {
    if (jailed) cageDrop.current = 1;
  }, [jailed]);
  useFrame(({ clock }, dt) => {
    if (!jailed || !cageRef.current) return;
    if (cageDrop.current > 0) {
      cageDrop.current = Math.max(0, cageDrop.current - dt * 3.2);
    }
    const t = animated ? clock.elapsedTime : 0;
    const rattle = animated && t % 4.5 < 0.45 ? Math.sin(t * 28) * 0.015 : 0;
    cageRef.current.position.set(rattle, cageDrop.current * 0.9, 0);
  });
  return (
    <group ref={groupRef} position={pawnPosition(seat, 0)}>
      <PartyPawn
        seat={seat}
        flood={flood && !jailed}
        leader={leader && !jailed}
        streak={streak && !jailed}
        animated={animated}
        color={color}
        height={
          (SIDE_STEPS === 8 ? PAWN_SCALE : 0.56) *
          (useGlb
            ? (glbEntry?.targetHeight ?? 0.85) + (glbEntry?.offsetY ?? 0.048)
            : 0.93)
        }
        poor={poor && !jailed}
        stars={stars}
      >
        {active && (
          <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.2, 0.245, 24]} />
            <meshBasicMaterial color="#ffcf59" toneMapped={false} />
          </mesh>
        )}
        <group
          rotation={[0, Math.PI / 4, 0]}
          scale={SIDE_STEPS === 8 ? PAWN_SCALE : 0.56}
        >
          {useGlb && glbUrl ? (
            <GlbCharacter
              url={glbUrl}
              color={color}
              targetHeight={glbEntry?.targetHeight}
              rotationY={glbEntry?.rotationY}
              offsetY={glbEntry?.offsetY}
              anchorBone={glbEntry?.anchorBone}
              idleClip={glbEntry?.idleClip}
              night={night}
              animated={animated}
              castShadow={castShadow}
              fallback={mascotNode}
              onReady={() => setGlbReadyFor(glbUrl)}
              onError={() => setGlbFailedFor(glbUrl)}
            />
          ) : (
            mascotNode
          )}
          {jailed && (
            <group>
              {/* Black-and-white striped prison outfit bands */}
              {[0.24, 0.34, 0.44].map((ry, idx) => (
                <mesh key={ry} position={[0, ry, 0]}>
                  <cylinderGeometry args={[0.23, 0.24, 0.055, 14]} />
                  <meshStandardMaterial
                    color={idx % 2 === 0 ? "#1f2226" : "#f2f4f7"}
                    roughness={0.7}
                  />
                </mesh>
              ))}
              {/* Iron ball and chain attached to ankle */}
              <group position={[0.28, 0.08, 0.14]}>
                <mesh castShadow>
                  <sphereGeometry args={[0.09, 10, 8]} />
                  <meshStandardMaterial
                    color="#2c3036"
                    metalness={0.6}
                    roughness={0.35}
                  />
                </mesh>
                <mesh
                  position={[-0.1, 0.02, -0.05]}
                  rotation={[0, -0.45, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.014, 0.014, 0.2, 6]} />
                  <meshStandardMaterial
                    color="#454a52"
                    metalness={0.6}
                    roughness={0.4}
                  />
                </mesh>
              </group>
              {/* Dropping/rattling iron prison cage bars */}
              <group ref={cageRef}>
                {[-0.1, 0.1].map((x) => (
                  <mesh key={x} position={[x, 0.49, 0.33]}>
                    <sphereGeometry args={[0.066, 8, 6]} />
                    <meshStandardMaterial color="#ffbc87" />
                  </mesh>
                ))}
                {[
                  [-0.28, 0.28],
                  [-0.1, 0.32],
                  [0.1, 0.32],
                  [0.28, 0.28],
                  [-0.28, -0.28],
                  [0.28, -0.28],
                ].map(([bx, bz]) => (
                  <mesh key={`${bx}-${bz}`} position={[bx, 0.45, bz]}>
                    <cylinderGeometry args={[0.018, 0.018, 0.9, 6]} />
                    <meshStandardMaterial
                      color="#3a4048"
                      metalness={0.65}
                      roughness={0.32}
                    />
                  </mesh>
                ))}
                <mesh position={[0, 0.88, 0]}>
                  <boxGeometry args={[0.62, 0.035, 0.62]} />
                  <meshStandardMaterial
                    color="#2f353d"
                    metalness={0.6}
                    roughness={0.38}
                  />
                </mesh>
              </group>
            </group>
          )}
        </group>
      </PartyPawn>
    </group>
  );
}

const CASH_BUNDLES_PER_SEAT = 6;
const KEEP_CARDS: readonly KeepCard[] = ["Guardian Angel", "Coupon", "Escape"];
const CASH_TRANSFER_BUNDLES = 3;

function reserveSpot(
  seat: Seat,
  localX: number,
  localZ: number,
  y: number,
): [number, number, number] {
  const { position, rotation } = reserveAnchor(seat);
  return [
    position[0] + localX * Math.cos(rotation) + localZ * Math.sin(rotation),
    y,
    position[1] - localX * Math.sin(rotation) + localZ * Math.cos(rotation),
  ];
}

function cashBundleCount(cash: number) {
  // Visual denomination only; the authoritative amount is shown by the HUD.
  return Math.min(
    CASH_BUNDLES_PER_SEAT,
    Math.ceil(Math.max(0, cash) / 400_000),
  );
}

function CashReserves({ state }: { state: PublicState }) {
  const notes = useRef<THREE.InstancedMesh>(null);
  const faces = useRef<THREE.InstancedMesh>(null);
  const bands = useRef<THREE.InstancedMesh>(null);
  const pageEdges = useRef<THREE.InstancedMesh>(null);
  const coins = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const texture = useMemo(noteTexture, []);
  const { invalidate } = useThree();
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => {
    const body = notes.current;
    const face = faces.current;
    const band = bands.current;
    const edges = pageEdges.current;
    const gold = coins.current;
    if (!body || !face || !band || !edges || !gold) return;
    let count = 0;
    let coinCount = 0;
    let edgeCount = 0;
    for (const player of state.players) {
      if (player.bankrupt || player.cash <= 0) continue;
      const { rotation } = reserveAnchor(player.seat);
      // This is a capped physical illustration, never an alternate cash counter.
      const bundles = cashBundleCount(player.cash);
      color.set(PLAYER_COLORS[player.seat]);
      for (let index = 0; index < bundles; index++) {
        const column = index % 2;
        const layer = Math.floor(index / 2);
        const y = BOARD_BOTTOM + 0.065 + layer * 0.15;
        transform.position.set(
          ...reserveSpot(player.seat, 0, (column - 0.5) * 0.56, y),
        );
        transform.rotation.set(0, rotation + (layer % 2 ? 0.05 : -0.02), 0);
        transform.scale.set(1, 1, 1);
        transform.updateMatrix();
        body.setMatrixAt(count, transform.matrix);
        band.setMatrixAt(count, transform.matrix);
        band.setColorAt(count, color);
        transform.position.y += 0.061;
        transform.updateMatrix();
        face.setMatrixAt(count, transform.matrix);
        for (const offset of [-0.029, 0.006]) {
          transform.position.y = y + offset;
          transform.updateMatrix();
          edges.setMatrixAt(edgeCount++, transform.matrix);
        }
        count += 1;
      }
      const goldCount = Math.min(6, Math.ceil(player.cash / 600_000));
      for (let index = 0; index < goldCount; index++) {
        transform.position.set(
          ...reserveSpot(
            player.seat,
            0.62,
            -0.15 + Math.floor(index / 3) * 0.25,
            BOARD_BOTTOM + 0.035 + (index % 3) * 0.048,
          ),
        );
        transform.rotation.set(0, 0, 0);
        transform.updateMatrix();
        gold.setMatrixAt(coinCount++, transform.matrix);
      }
    }
    body.count = face.count = band.count = count;
    edges.count = edgeCount;
    gold.count = coinCount;
    for (const mesh of [body, face, band, edges, gold]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    invalidate();
  }, [state, transform, color, invalidate]);
  return (
    <group>
      <instancedMesh
        ref={notes}
        args={[undefined, undefined, CASH_BUNDLES_PER_SEAT * 8]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.94, 0.12, 0.48]} />
        <meshStandardMaterial color="#dae4bd" roughness={0.85} />
      </instancedMesh>
      <instancedMesh
        ref={faces}
        args={[undefined, undefined, CASH_BUNDLES_PER_SEAT * 8]}
      >
        <boxGeometry args={[0.95, 0.012, 0.49]} />
        <meshStandardMaterial map={texture} roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={pageEdges}
        args={[undefined, undefined, CASH_BUNDLES_PER_SEAT * 16]}
      >
        <boxGeometry args={[0.948, 0.008, 0.488]} />
        <meshStandardMaterial color="#8da57d" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={bands}
        args={[undefined, undefined, CASH_BUNDLES_PER_SEAT * 8]}
        castShadow
      >
        <boxGeometry args={[0.16, 0.145, 0.51]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={coins} args={[undefined, undefined, 48]} castShadow>
        <cylinderGeometry args={[0.115, 0.115, 0.04, 12]} />
        <meshStandardMaterial
          color="#ffcf59"
          metalness={0.3}
          roughness={0.45}
        />
      </instancedMesh>
    </group>
  );
}

/** Kept Chance cards lie face up beside their holder's cash, one per card. */
function HeldCards({ state, card }: { state: PublicState; card: KeepCard }) {
  const cards = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const texture = useMemo(() => heldCardTexture(card), [card]);
  const { invalidate } = useThree();
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => {
    const mesh = cards.current;
    if (!mesh) return;
    let count = 0;
    for (const player of state.players) {
      const slot = player.heldCards.indexOf(card);
      if (player.bankrupt || slot < 0) continue;
      const { rotation } = reserveAnchor(player.seat);
      transform.position.set(
        ...reserveSpot(
          player.seat,
          -0.86 - slot * 0.14,
          (slot - 0.3) * 0.44,
          BOARD_BOTTOM + 0.008 + slot * 0.006,
        ),
      );
      transform.rotation.set(0, rotation + (slot ? -0.16 : 0.07), 0);
      transform.updateMatrix();
      mesh.setMatrixAt(count++, transform.matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [state, card, transform, invalidate]);
  return (
    <instancedMesh ref={cards} args={[undefined, undefined, 8]} castShadow>
      <boxGeometry args={[0.36, 0.012, 0.5]} />
      <meshStandardMaterial map={texture} roughness={0.55} />
    </instancedMesh>
  );
}

/**
 * Who pays whom. `null` is the bank, unless `tile` is set: property money
 * moves between a player and that lot, not through the bank.
 */
/** The DOM interface zoom set by CSS media steps on large screens. */
function interfaceZoom() {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom"),
  );
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function SceneContent(
  props: BoardProps & { quality: number; onQuality: (level: number) => void },
) {
  const {
    boardMap,
    lighting,
    boardTheme: setting,
    tetTheme = true,
  } = useSettings();
  const night = nightAt(
    lighting,
    props.state?.round,
    tetTheme && props.state?.worldEvent?.midnight,
  );
  const sky = skyFor(props.state);
  const season = boardSeason(props.state);
  const wet = sky === "rain" || sky === "storm";
  const coverage = roofSnow(props.state?.round, season);
  const climate = useMemo(
    () => ({ season, sky, night, coverage }),
    [season, sky, night, coverage],
  );
  const { reducedMotion, busy } = useDirector();
  const { state, preview, zoom = 1, pan, onRollAnchor, onBoardHitTest } = props;
  const leader = useMemo(() => {
    if (!state || preview) return;
    const ranks = state.players
      .filter((p) => !p.bankrupt)
      .map((p) => ({ seat: p.seat, value: netWorth(state, p) }))
      .sort((a, b) => b.value - a.value);
    return ranks.length && ranks[0].value !== ranks[1]?.value
      ? ranks[0].seat
      : undefined;
  }, [state, preview]);
  const rotation = props.rotation ?? DEFAULT_BOARD_ROTATION;
  const boardConfig = state?.config ?? props.config;
  const rule = boardConfig ? boardRule(boardConfig) : "country";
  const boardTheme = sceneFor(
    setting,
    boardMap === "vietnam",
    getBoard(rule).length,
  );
  const sites = useMemo(
    () =>
      boardMap === "vietnam"
        ? getBoard(rule)
            .filter((tile) => tile.kind === "city" || tile.kind === "resort")
            .map((tile) => ({
              index: tile.index,
              geometry: siteGeometry(
                tileName(tile.index, { boardRule: rule }, "vietnam"),
              ),
            }))
        : [],
    [boardMap, rule],
  );
  useEffect(
    () => () => {
      for (const entry of sites) entry.geometry.dispose();
    },
    [sites],
  );
  const houseContext = useMemo(
    () => ({
      sites,
      seats: props.houseSeats,
      preview: props.previewHouse,
      miniature: boardTheme === "miniature",
    }),
    [props.houseSeats, props.previewHouse, boardTheme, sites],
  );
  const chosen =
    props.saleSeat !== undefined ? props.selected : (props.picked ?? null);
  const { camera, invalidate, size, gl, viewport } = useThree();
  const ambient = useAmbientMotion({
    concertPreview: boardMap === "vietnam" && Boolean(preview),
    state,
    preview,
    lowGraphics: props.lowGraphics,
  });
  const sun = useRef<THREE.DirectionalLight>(null);
  const budget = useMemo(frameBudget, []);
  const lastShadow = useRef({ at: -Infinity, frame: 0, state, rotation, busy });
  useFrame(({ clock }, delta) => {
    const light = sun.current;
    if (!document.hidden && (ambient || busy)) {
      const next = budget(delta * 1000);
      if (next !== props.quality) props.onQuality(next);
    }
    if (!light?.castShadow) return;
    const last = lastShadow.current;
    // Redraw immediately on gameplay and camera changes. The idle town can
    // reuse the same depth texture across successive frames.
    last.frame++;
    if (
      !ambient ||
      busy ||
      last.busy ||
      state !== last.state ||
      rotation !== last.rotation ||
      !light.shadow.map ||
      (last.frame >= 3 && clock.elapsedTime - last.at >= 0.12)
    ) {
      light.shadow.needsUpdate = true;
      last.frame = 0;
      last.at = clock.elapsedTime;
      last.state = state;
      last.rotation = rotation;
      last.busy = busy;
    }
  });
  const plane = useRef<THREE.Group>(null);
  const patrol = useRef<THREE.Group>(null);
  const fireworks = useRef<((tile: number) => void) | null>(null);
  const festival =
    state?.config.partyEffects !== false ? state?.worldEvent : null;
  const hazard = state?.worldEvent;
  const celebration = festival?.kind,
    site = festival?.tiles[0];
  useEffect(() => {
    if (
      reducedMotion ||
      (celebration !== "danang" && celebration !== "victory")
    )
      return;
    const timers = (props.lowGraphics ? [0] : [0, 1250, 2500, 3750]).map(
      (delay, i) =>
        setTimeout(
          () =>
            fireworks.current?.(
              celebration === "danang" ? (site ?? 0) : i * SIDE_STEPS,
            ),
          delay,
        ),
    );
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [celebration, site, reducedMotion, props.lowGraphics]);
  const boardView = useRef<THREE.Group>(null);
  const suitcase = useRef<THREE.Group>(null);
  const pawns = useRef<(THREE.Group | null)[]>([]);
  const diceFx = useRef<THREE.InstancedMesh>(null);
  const dice = useRef<(THREE.Group | null)[]>([]);
  const diceMaterials = useRef<(THREE.MeshLambertMaterial | null)[]>([]);
  const score = useRef<THREE.Sprite>(null);
  const scoreTextures = useRef(new Map<string, THREE.Texture>());
  const timelines = useRef(new Map<gsap.core.Timeline, () => void>());
  const towns = useRef<TownsHandle | null>(null);
  const downtown = useRef<DowntownHandle | null>(null);
  const growth = useMemo(() => ({ tile: 0, progress: 0 }), []);
  const pulse = useRef<THREE.Mesh>(null);
  const destination = useRef<THREE.Mesh>(null);
  const destinationOutlines = useMemo(
    () => ({
      lot: outlineGeometry(LOT_WIDTH, LOT_DEPTH, 0.06),
      corner: outlineGeometry(LOT_DEPTH, LOT_DEPTH, 0.07),
    }),
    [],
  );
  useEffect(
    () => () => {
      destinationOutlines.lot.dispose();
      destinationOutlines.corner.dispose();
    },
    [destinationOutlines],
  );
  const sparks = useRef<THREE.InstancedMesh>(null);
  const sparkTransform = useMemo(() => new THREE.Object3D(), []);
  const sparkProgress = useMemo(() => ({ value: 0 }), []);
  const { locale } = useLocale();
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const gain = useRef<THREE.Sprite>(null);
  const cashFlight = useRef<THREE.Group>(null);
  const cashNotes = useRef<THREE.InstancedMesh>(null);
  const cashFaces = useRef<THREE.InstancedMesh>(null);
  const cashBands = useRef<THREE.InstancedMesh>(null);
  const cashTransform = useMemo(() => new THREE.Object3D(), []);
  const cashProgress = useMemo(() => ({ value: 0 }), []);
  const cashColor = useMemo(() => new THREE.Color(), []);
  const cashTexture = useMemo(noteTexture, []);
  const dieGeometry = useMemo(
    () => new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 4, 0.085),
    [],
  );
  const rendered = useRef(false);
  useEffect(
    () => () => {
      cashTexture.dispose();
      dieGeometry.dispose();
      for (const texture of scoreTextures.current.values()) texture.dispose();
      scoreTextures.current.clear();
    },
    [cashTexture, dieGeometry],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: R3F resets the orthographic frustum on DPR changes; restore the board framing.
  useEffect(() => {
    if (camera instanceof THREE.OrthographicCamera)
      frameBoard(
        camera,
        size.width,
        size.height,
        Boolean(preview),
        zoom,
        pan,
        interfaceZoom(),
        rotation,
        preview
          ? undefined
          : boardViewRotation(openingView(size.width, size.height)),
      );
    if (onRollAnchor) {
      const spot = new THREE.Vector3(
        ROLL_SPOT[0] * TOWN_SCALE,
        LAWN_TOP,
        ROLL_SPOT[2] * TOWN_SCALE,
      )
        .applyQuaternion(rotation)
        .project(camera);
      onRollAnchor({
        x: ((spot.x + 1) / 2) * size.width,
        y: ((1 - spot.y) / 2) * size.height,
      });
    }
    invalidate();
  }, [
    camera,
    size.width,
    size.height,
    viewport.dpr,
    zoom,
    pan,
    rotation,
    preview,
    invalidate,
    onRollAnchor,
  ]);

  useEffect(() => {
    if (!onBoardHitTest) return;
    onBoardHitTest((x, y) => {
      const bounds = gl.domElement.getBoundingClientRect();
      return boardScreenHit(
        camera,
        bounds.width,
        bounds.height,
        x - bounds.left,
        y - bounds.top,
        rotation,
      );
    });
    return () => onBoardHitTest(() => false);
  }, [camera, gl, onBoardHitTest, rotation]);
  const onPrisonMomentRef = useRef(props.onPrisonMoment);
  onPrisonMomentRef.current = props.onPrisonMoment;
  useEffect(() => {
    if (preview) return;
    let flightSeat: Seat | null = null;
    let trip = 0;
    function clearTrip() {
      if (boardView.current) {
        boardView.current.position.set(0, 0, 0);
        boardView.current.scale.setScalar(1);
      }
      if (suitcase.current) suitcase.current.visible = false;
      trip++;
      flightSeat = null;
      if (plane.current) plane.current.visible = false;
      if (patrol.current) patrol.current.visible = false;
    }
    let propertyEffectGeneration = 0;
    let cashEffectGeneration = 0;
    function showScore(roll: PublicState["lastRoll"]) {
      const sprite = score.current;
      if (!sprite) return;
      if (!roll) {
        sprite.visible = false;
        return;
      }
      const total = roll.dice[0] + roll.dice[1];
      const double = roll.dice[0] === roll.dice[1];
      const key = `${total}:${double}`;
      let texture = scoreTextures.current.get(key);
      if (!texture) {
        texture = scoreTexture(total, double);
        scoreTextures.current.set(key, texture);
      }
      sprite.material.map = texture;
      sprite.material.needsUpdate = true;
      sprite.scale.set(0.7, 0.7, 1);
      sprite.visible = true;
    }
    function paintDice(seat: Seat | null) {
      const color = tetTheme
        ? "#bd1126"
        : seat == null
          ? DICE_DEFAULT_COLOR
          : PLAYER_COLORS[seat];
      for (const material of diceMaterials.current) {
        if (!material) continue;
        material.color.set(color).lerp(new THREE.Color("#ffffff"), 0.045);
        material.emissive.copy(material.color);
      }
    }
    /** Outlines the space a thrown pawn is about to reach, in the roller's colour. */
    function markDestination(tile: number | null, seat: Seat) {
      const mark = destination.current;
      if (!mark) return;
      mark.visible = tile !== null;
      if (tile !== null) {
        const [x, z] = tileCenter(tile);
        mark.geometry = isCorner(tile)
          ? destinationOutlines.corner
          : destinationOutlines.lot;
        mark.position.set(x, LOT_TOP + 0.004, z);
        mark.rotation.set(-Math.PI / 2, 0, tileRotation(tile));
        if (mark.material instanceof THREE.MeshBasicMaterial)
          mark.material.color.set(PLAYER_COLORS[seat]);
      }
      invalidate();
    }
    function snap(next: PublicState | null) {
      if (diceFx.current) diceFx.current.visible = false;
      clearTrip();
      if (destination.current) destination.current.visible = false;
      if (cashFlight.current) cashFlight.current.visible = false;
      for (const player of next?.players ?? []) {
        const pawn = pawns.current[player.seat];
        if (!pawn) continue;
        pawn.position.set(...pawnPosition(player.seat, player.position));
        pawn.scale.set(1, 1, 1);
        pawn.visible = !player.bankrupt;
      }
      for (let index = 0; index < 2; index++) {
        const die = dice.current[index];
        if (!die) continue;
        const rotation = diceRotation(next?.lastRoll?.dice[index] ?? index + 1);
        die.rotation.set(rotation[0], rotation[1], rotation[2]);
        die.position.set(...DIE_REST[index]);
      }
      paintDice(next?.lastRoll?.seat ?? null);
      showScore(next?.lastRoll ?? null);
      towns.current?.draw(next, null);
      downtown.current?.draw(next, null);
      invalidate();
    }
    function cancel() {
      if (diceFx.current) diceFx.current.visible = false;
      clearTrip();
      propertyEffectGeneration += 1;
      cashEffectGeneration += 1;
      for (const [timeline, done] of timelines.current) {
        timeline.kill();
        done();
      }
      timelines.current.clear();
      if (pulse.current) pulse.current.visible = false;
      if (destination.current) destination.current.visible = false;
      if (sparks.current) sparks.current.visible = false;
      if (cashFlight.current) cashFlight.current.visible = false;
      invalidate();
    }
    function play(
      build: (timeline: gsap.core.Timeline) => void,
      context: AnimationContext,
      clock: "scene" | "elapsed" = "scene",
    ) {
      return new Promise<void>((resolve) => {
        const timeline = gsap.timeline({
          paused: true,
          onUpdate: invalidate,
          onComplete: () => {
            timelines.current.delete(timeline);
            resolve();
          },
        });
        build(timeline);
        if (clock === "elapsed") {
          // GSAP normally smooths long frame gaps. On a slow renderer that can
          // stretch a single throw past the next decision's deadline. Sample
          // this paused timeline by elapsed time and still fire crossed cues.
          const started = performance.now();
          const end = timeline.duration();
          const advance = () => {
            const elapsed =
              ((performance.now() - started) * context.playbackRate) / 1000;
            timeline.totalTime(Math.min(end, elapsed), false);
            if (elapsed >= end) gsap.ticker.remove(advance);
          };
          timelines.current.set(timeline, () => {
            gsap.ticker.remove(advance);
            resolve();
          });
          gsap.ticker.add(advance);
          return;
        }
        timelines.current.set(timeline, resolve);
        timeline.timeScale(context.playbackRate);
        timeline.play();
      });
    }
    /** A "+400K" that floats up from a tile and fades when money is gained there. */
    async function showGain(
      tile: number,
      amount: number,
      context: AnimationContext,
    ) {
      const sprite = gain.current;
      if (!sprite) return;
      const text = `+${boardAmount(amount, localeRef.current)}`;
      const key = `gain:${text}`;
      let texture = scoreTextures.current.get(key);
      if (!texture) {
        texture = gainTexture(text);
        scoreTextures.current.set(key, texture);
      }
      const [x, z] = tileCenter(tile);
      sprite.material.map = texture;
      sprite.material.opacity = 0;
      sprite.material.needsUpdate = true;
      sprite.position.set(x, LOT_TOP + 0.9, z);
      sprite.scale.set(1.4, 0.47, 1);
      sprite.visible = true;
      await play((timeline) => {
        timeline.to(sprite.material, { opacity: 1, duration: 0.12 }, 0);
        timeline.to(
          sprite.position,
          { y: LOT_TOP + 2.3, duration: 1.4, ease: "power1.out" },
          0,
        );
        timeline.to(
          sprite.material,
          { opacity: 0, duration: 0.7, ease: "power1.in" },
          0.7,
        );
      }, context);
      sprite.visible = false;
      invalidate();
    }
    /** Eight sparks fly out of a lot as `sparkProgress` runs from 0 to 1. */
    function drawSparks(x: number, z: number, spread = 0.45, lift = 0.6) {
      const burst = sparks.current;
      if (!burst) return;
      const progress = sparkProgress.value;
      for (let index = 0; index < 8; index++) {
        const angle = (index * Math.PI) / 4;
        const radius = 0.16 + progress * spread;
        sparkTransform.position.set(
          x + Math.cos(angle) * radius,
          LOT_TOP + 0.1 + Math.sin(progress * Math.PI) * lift,
          z + Math.sin(angle) * radius,
        );
        sparkTransform.rotation.set(progress * Math.PI, angle, Math.PI / 4);
        sparkTransform.scale.setScalar(0.08 * (1 - progress));
        sparkTransform.updateMatrix();
        burst.setMatrixAt(index, sparkTransform.matrix);
      }
      burst.instanceMatrix.needsUpdate = true;
    }
    function paintEffect(ringColor: string, sparkColor: string) {
      const ring = pulse.current;
      const burst = sparks.current;
      if (ring?.material instanceof THREE.MeshBasicMaterial)
        ring.material.color.set(ringColor);
      if (burst?.material instanceof THREE.MeshBasicMaterial)
        burst.material.color.set(sparkColor);
    }
    /** A ring and a spark burst on one lot, where a card's effect lands. */
    async function flash(
      tile: number,
      ringColor: string,
      sparkColor: string,
      hold: number,
      context: AnimationContext,
    ) {
      const ring = pulse.current;
      const burst = sparks.current;
      if (!ring || !burst) return;
      const effectGeneration = ++propertyEffectGeneration;
      const [x, z] = tileCenter(tile);
      ring.position.set(x, LOT_TOP + 0.03, z);
      paintEffect(ringColor, sparkColor);
      ring.visible = burst.visible = true;
      await play((timeline) => {
        timeline.fromTo(
          ring.scale,
          { x: 0.1, y: 0.1, z: 0.1 },
          { x: 1.3, y: 1.3, z: 1.3, duration: 0.5, ease: "power2.out" },
        );
        timeline.fromTo(
          sparkProgress,
          { value: 0 },
          {
            value: 1,
            duration: 0.5,
            ease: "power2.out",
            onUpdate: () => drawSparks(x, z),
          },
          0,
        );
        timeline.set({}, {}, hold);
      }, context);
      if (effectGeneration === propertyEffectGeneration) {
        ring.visible = burst.visible = false;
        invalidate();
      }
    }
    async function animateCash(
      transfer: CashTransfer | null,
      context: AnimationContext,
    ) {
      const flight = cashFlight.current;
      const notes = cashNotes.current;
      const faces = cashFaces.current;
      const bands = cashBands.current;
      if (
        !transfer ||
        transfer.amount <= 0 ||
        !flight ||
        !notes ||
        !faces ||
        !bands
      )
        return true;
      const generation = ++cashEffectGeneration;
      const lot = transfer.tile;
      const reserve = (
        seat: Seat | null,
      ): readonly [number, number, number] => {
        if (seat !== null) return reserveSpot(seat, 0, 0, BOARD_BOTTOM + 0.2);
        if (lot === undefined) return bankPosition();
        const [x, z] = tileCenter(lot);
        return [x, LOT_TOP + 0.12, z];
      };
      const from = reserve(transfer.from);
      const to = reserve(transfer.to);
      const count = Math.min(
        CASH_TRANSFER_BUNDLES,
        1 + Math.floor(Math.log10(1 + transfer.amount / 10_000)),
      );
      const identity = transfer.to ?? transfer.from;
      cashColor.set(identity === null ? "#ffcf59" : PLAYER_COLORS[identity]);
      notes.count = faces.count = bands.count = count;
      for (let index = 0; index < count; index++)
        bands.setColorAt(index, cashColor);
      if (bands.instanceColor) bands.instanceColor.needsUpdate = true;
      const updateCash = () => {
        for (let index = 0; index < count; index++) {
          const progress = THREE.MathUtils.clamp(
            (cashProgress.value - index * 0.1) / (1 - (count - 1) * 0.1),
            0,
            1,
          );
          const arc = Math.sin(progress * Math.PI);
          cashTransform.position.set(
            from[0] + (to[0] - from[0]) * progress,
            from[1] + 0.42 + (to[1] - from[1]) * progress + arc * 1.35,
            from[2] + (to[2] - from[2]) * progress,
          );
          cashTransform.rotation.set(
            arc * 0.22,
            progress * Math.PI + index * 0.3,
            0,
          );
          cashTransform.scale.setScalar(0.72 + arc * 0.28);
          cashTransform.updateMatrix();
          notes.setMatrixAt(index, cashTransform.matrix);
          bands.setMatrixAt(index, cashTransform.matrix);
          cashTransform.position.y += 0.066 * cashTransform.scale.y;
          cashTransform.updateMatrix();
          faces.setMatrixAt(index, cashTransform.matrix);
        }
        notes.instanceMatrix.needsUpdate = true;
        faces.instanceMatrix.needsUpdate = true;
        bands.instanceMatrix.needsUpdate = true;
      };
      cashProgress.value = 0;
      updateCash();
      flight.visible = true;
      await play((timeline) => {
        timeline.to(cashProgress, {
          value: 1,
          duration: DECISION_TIMING.moneyAnimation / 1000,
          ease: "power1.inOut",
          onUpdate: updateCash,
        });
      }, context);
      // State recovery can resolve an older timeline after a newer one began.
      if (generation !== cashEffectGeneration) return false;
      flight.visible = false;
      invalidate();
      return true;
    }
    return director.register({
      snap,
      cancel,
      animate: async (event, context) => {
        if (context.reducedMotion) {
          snap(context.next);
          return;
        }
        if (
          event.type === "GameOver" &&
          event.kind === "line-monopoly" &&
          boardView.current &&
          context.next.config.partyEffects !== false
        ) {
          const view = boardView.current;
          const line = [0, 1, 2, 3]
            .map((i) => sideLots(context.next, i * SIDE_STEPS))
            .find(
              (row) => row.length && row.every((l) => l.owner === event.winner),
            );
          if (line) {
            const [x, z] = tileCenter(line[Math.floor(line.length / 2)].tile);
            const target = new THREE.Vector3(x, 0, z).applyQuaternion(
              view.quaternion,
            );
            const zoom = { amount: 0 };
            await play(
              (tl) => {
                line.forEach((p, i) => {
                  tl.call(() => fireworks.current?.(p.tile), [], i * 0.135);
                });
                tl.to(
                  zoom,
                  {
                    amount: props.lowGraphics ? 0 : 0.095,
                    duration: 0.82,
                    repeat: 1,
                    yoyo: true,
                    ease: "sine.inOut",
                    onUpdate: () => {
                      view.scale.setScalar(1 + zoom.amount);
                      view.position
                        .copy(target)
                        .multiplyScalar(-zoom.amount * 1.8);
                    },
                  },
                  0,
                );
              },
              context,
              "elapsed",
            );
            view.scale.setScalar(1);
            view.position.set(0, 0, 0);
          }
        }
        if (event.type === "TravelOptionChanged" && !event.available)
          flightSeat = event.seat;
        if (event.type === "DiceRolled") flightSeat = null;
        if (event.type === "ChampionshipChanged" && event.host)
          fireworks.current?.(event.host.tile);
        if (event.type === "BoughtOut") fireworks.current?.(event.tile);
        if (
          event.type === "PropertyUpgraded" &&
          (getProperty(context.next, event.tile)?.level ?? 0) >= 4
        )
          fireworks.current?.(event.tile);
        if (
          event.type === "RentPaid" &&
          !props.lowGraphics &&
          context.next.config.partyEffects !== false
        ) {
          await play(
            (tl) => {
              tl.set({}, {}, DECISION_TIMING.moneyAnimation / 1000);
            },
            context,
            "elapsed",
          );
        } else if (!(await animateCash(cashTransfer(event), context))) return;
        // The outline of the space ahead stays through the walk and the
        // decision that opens there; any later event clears it.
        if (
          event.type !== "DiceRolled" &&
          event.type !== "PlayerMoved" &&
          event.type !== "SalaryPaid" &&
          event.type !== "TurnPhaseChanged" &&
          event.type !== "DecisionOpened"
        )
          markDestination(null, 0);
        if (event.type === "DiceRolled") {
          markDestination(null, event.seat);
          const arrival = context.upcoming.find(
            (upcoming) =>
              upcoming.type === "PlayerMoved" && upcoming.seat === event.seat,
          );
          const { inward, along } = sideFrame(event.seat % 4);
          const m = diceThrow(event.power);
          const { reveal, duration } = m;
          paintDice(event.seat);
          const sprite = score.current;
          if (sprite) sprite.visible = false;
          const fx = diceFx.current;
          const dot = new THREE.Object3D();
          const clock = { time: 0 };
          const faces = event.dice.map(diceRotation);
          const draw = () => {
            let count = 0;
            const particle = (x: number, y: number, z: number, r: number) => {
              if (!fx || r <= 0) return;
              dot.position.set(x, y, z);
              dot.scale.setScalar(r);
              dot.updateMatrix();
              fx.setMatrixAt(count++, dot.matrix);
            };
            for (let i = 0; i < 2; i++) {
              const die = dice.current[i];
              if (!die) continue;
              const rest = DIE_REST[i],
                face = faces[i];
              const t = THREE.MathUtils.clamp(
                (clock.time - m.windUp - i * m.stagger) / m.flight,
                0,
                1,
              );
              const f = travel(t),
                d = (m.reach + m.landingShift) * f - m.reach;
              const x = rest[0] + inward[0] * d,
                z = rest[2] + inward[1] * d;
              die.position.set(
                x + along[0] * jolt(t, m),
                DIE_REST_Y + lift(t, m),
                z + along[1] * jolt(t, m),
              );
              const spin = 2 * Math.PI * m.turns * f;
              die.rotation.set(
                face[0] * f + spin,
                face[1] * f + i * (1 - f),
                face[2] * f + spin * (i ? 1 : -1),
              );
              if (m.trail && t < 0.88) {
                for (let j = 1; j <= 10; j++) {
                  const past = t - j * 0.026;
                  if (past < 0) break;
                  const back =
                    (m.reach + m.landingShift) * travel(past) - m.reach;
                  particle(
                    rest[0] + inward[0] * back,
                    DIE_REST_Y + lift(past, m),
                    rest[2] + inward[1] * back,
                    0.17 * (1 - j / 11) * Math.min(1, (0.88 - t) * 5),
                  );
                }
              }
              if (m.impact && t > 0.6 && t < 1) {
                const u = (t - 0.6) / 0.4;
                for (let j = 0; j < 12; j++) {
                  const a = (j * Math.PI) / 6 + i,
                    r = 0.24 + u * (0.65 + 0.14 * (j % 3));
                  particle(
                    x + Math.cos(a) * r,
                    LAWN_TOP + 0.08 + u * (1 - u) * (1 + (j % 4)),
                    z + Math.sin(a) * r,
                    0.082 * (1 - u),
                  );
                }
              }
            }
            if (fx) {
              fx.count = count;
              fx.visible = count > 0;
              fx.instanceMatrix.needsUpdate = true;
            }
          };
          draw();
          await play(
            (timeline) => {
              timeline.to(
                clock,
                {
                  time: reveal,
                  duration: reveal,
                  ease: "none",
                  onUpdate: draw,
                },
                0,
              );
              if (arrival?.type === "PlayerMoved")
                timeline.call(
                  () => markDestination(arrival.position, event.seat),
                  [],
                  reveal,
                );
              if (sprite) {
                timeline.call(
                  () => showScore({ seat: event.seat, dice: event.dice }),
                  [],
                  reveal,
                );
                timeline.fromTo(
                  sprite.scale,
                  { x: 0.2, y: 0.2 },
                  {
                    x: 0.7,
                    y: 0.7,
                    duration: 0.3,
                    ease: "back.out(2.6)",
                    immediateRender: false,
                  },
                  reveal,
                );
              }
              if (event.isDouble && !context.reducedMotion) {
                const triple = context.upcoming.some(
                  (u) =>
                    u.type === "SentToIsland" && u.reason === "triple-double",
                );
                timeline.call(
                  () => {
                    const ring = pulse.current;
                    const burst = sparks.current;
                    if (!ring || !burst) return;
                    paintEffect(triple ? "#e8453c" : "#ff7a29", "#ffd45e");
                    ring.position.set(0, DIE_REST_Y + 0.04, 0);
                    ring.scale.setScalar(0.35);
                    ring.visible = true;
                    burst.visible = !props.lowGraphics;
                    sparkProgress.value = 0;
                    drawSparks(0, 0);
                  },
                  [],
                  reveal,
                );
                timeline.to(
                  sparkProgress,
                  {
                    value: 1,
                    duration: 0.45,
                    ease: "power2.out",
                    onUpdate: () => {
                      if (pulse.current)
                        pulse.current.scale.setScalar(
                          0.35 + sparkProgress.value * 1.4,
                        );
                      drawSparks(0, 0);
                    },
                    onComplete: () => {
                      if (pulse.current) pulse.current.visible = false;
                      if (sparks.current) sparks.current.visible = false;
                    },
                  },
                  reveal,
                );
              }
              // Hold the total equally long after a gentle toss or a fast throw.
              timeline.set({}, {}, duration);
            },
            context,
            "elapsed",
          );
        } else if (event.type === "PlayerMoved") {
          const pawn = pawns.current[event.seat];
          if (!pawn) return;
          const before = context.previous?.players.find(
            (player) => player.seat === event.seat,
          );
          const from = event.from ?? before?.position ?? 0;
          const length = getBoard(context.next.config).length;
          const steps =
            event.steps ?? (event.position - from + length) % length;
          // The salary is paid the moment the pawn reaches Start, not when
          // the walk ends.
          const pending: Promise<unknown>[] = [];
          let paid = false;
          const paySalary = () => {
            const salary = context.salary;
            if (!salary || paid) return;
            paid = true;
            salary.settle();
            if (!context.reducedMotion && !props.lowGraphics)
              fireworks.current?.(0);
            pending.push(
              animateCash(cashTransfer(salary.event), context),
              showGain(0, salary.event.amount, context),
            );
          };
          const jet = plane.current;
          if (flightSeat === event.seat && jet) {
            flightSeat = null;
            const generation = ++trip;
            const [x, y, z] = pawnPosition(event.seat, event.position);
            const start = pawn.position.clone(),
              progress = { t: 0 };
            const duration =
              Math.min(
                Math.abs(steps) * DECISION_TIMING.stepAnimation ||
                  DECISION_TIMING.jumpAnimation,
                DECISION_TIMING.walkAnimation,
              ) / 1000;
            jet.rotation.y = Math.atan2(start.z - z, x - start.x);
            jet.position.copy(start);
            jet.visible = true;
            pawn.visible = false;
            await play((timeline) => {
              timeline.to(progress, {
                t: 1,
                duration,
                ease: "sine.inOut",
                onUpdate: () => {
                  const f = progress.t;
                  jet.position.set(
                    start.x + (x - start.x) * f,
                    y + 0.18 + 2.05 * Math.sin(Math.PI * f),
                    start.z + (z - start.z) * f,
                  );
                  jet.rotation.z = 0.3 * Math.cos(f * Math.PI);
                },
              });
              if (context.salary)
                timeline.call(
                  paySalary,
                  [],
                  duration * Math.min(1, (length - from) / Math.max(1, steps)),
                );
            }, context);
            if (generation !== trip) return;
            jet.visible = false;
            pawn.position.set(x, y, z);
            pawn.visible = true;
            invalidate();
          } else if (flooded(context.previous) && !before?.onIsland) {
            const count = Math.max(1, Math.abs(steps));
            const points = [pawn.position.clone()];
            let salaryAt = 0;
            for (let i = 1; i <= count; i++) {
              const last = i === count;
              const tile = last
                ? event.position
                : (((from + i * Math.sign(steps)) % length) + length) % length;
              const position = last
                ? pawnPosition(event.seat, tile)
                : passingPosition(event.seat, tile);
              points.push(new THREE.Vector3(...position));
              if (tile === 0 && !salaryAt) salaryAt = i;
            }
            const route = new THREE.CatmullRomCurve3(points);
            const duration =
              Math.min(
                count * DECISION_TIMING.stepAnimation,
                DECISION_TIMING.walkAnimation,
              ) / 1000;
            const progress = { value: 0 };
            await play((timeline) => {
              timeline.to(progress, {
                value: 1,
                duration,
                ease: "none",
                onUpdate: () => {
                  route.getPoint(progress.value, pawn.position);
                },
              });
              if (salaryAt)
                timeline.call(paySalary, [], (duration * salaryAt) / count);
            }, context);
          } else
            await play((timeline) => {
              if (steps === 0) {
                // A move without a route: one long leap to the destination.
                const [x, y, z] = pawnPosition(event.seat, event.position);
                const half = DECISION_TIMING.jumpAnimation / 2000;
                timeline.to(pawn.position, {
                  x,
                  z,
                  duration: half * 2,
                  ease: "power2.inOut",
                });
                timeline.to(
                  pawn.position,
                  { y: y + 1.6, duration: half, ease: "power2.out" },
                  0,
                );
                timeline.to(
                  pawn.position,
                  { y, duration: half, ease: "bounce.out" },
                  half,
                );
                timeline.call(paySalary, [], half * 2);
              } else {
                // A board-game walk: one hop per tile, a settle on the last.
                // Corners passed on the way are turned on the road. World Tour
                // and card moves follow the same road past Start, hopping
                // faster and lower to fit the longest dice walk.
                const count = Math.abs(steps);
                const pace =
                  Math.min(
                    DECISION_TIMING.stepAnimation,
                    DECISION_TIMING.walkAnimation / count,
                  ) / DECISION_TIMING.stepAnimation;
                const duration = (DECISION_TIMING.stepAnimation / 1000) * pace;
                const lift = 0.5 * pace;
                for (let step = 1; step <= count; step++) {
                  const tile =
                    (((from + step * Math.sign(steps)) % length) + length) %
                    length;
                  const last = step === count;
                  const [x, y, z] = last
                    ? pawnPosition(event.seat, tile)
                    : passingPosition(event.seat, tile);
                  const at = (step - 1) * duration;
                  if (tile === 0)
                    timeline.call(paySalary, [], at + duration * 0.9);
                  timeline.call(
                    () => soundStep(step, count),
                    [],
                    at + duration * 0.42,
                  );
                  timeline.to(
                    pawn.position,
                    { x, z, duration: duration * 0.9, ease: "sine.inOut" },
                    at,
                  );
                  timeline.to(
                    pawn.position,
                    {
                      y: y + lift,
                      duration: duration * 0.42,
                      ease: "power2.out",
                    },
                    at,
                  );
                  timeline.to(
                    pawn.position,
                    {
                      y,
                      duration: duration * 0.58,
                      ease: last ? "bounce.out" : "power2.in",
                    },
                    at + duration * 0.42,
                  );
                  if (last && !context.reducedMotion) {
                    timeline.fromTo(
                      pawn.scale,
                      { y: 0.82, x: 1.12, z: 1.12 },
                      {
                        y: 1,
                        x: 1,
                        z: 1,
                        duration: 0.22,
                        ease: "elastic.out(1, 0.45)",
                        immediateRender: false,
                      },
                      at + duration * 0.82,
                    );
                  }
                }
              }
            }, context);
          paySalary();
          await Promise.all(pending);
        } else if (
          event.type === "SentToIsland" ||
          event.type === "PlayerBankrupt"
        ) {
          const pawn = pawns.current[event.seat];
          if (!pawn) return;
          if (event.type === "PlayerBankrupt") {
            const bx = pawn.position.x;
            const bz = pawn.position.z;
            await play((timeline) => {
              if (!context.reducedMotion) {
                timeline.call(() => {
                  const ring = pulse.current;
                  const burst = sparks.current;
                  if (!ring || !burst) return;
                  paintEffect("#3b444f", "#6c7a89");
                  ring.position.set(bx, LOT_TOP + 0.04, bz);
                  ring.scale.setScalar(0.35);
                  ring.visible = true;
                  burst.visible = !props.lowGraphics;
                  sparkProgress.value = 0;
                  drawSparks(bx, bz);
                });
                timeline.to(
                  sparkProgress,
                  {
                    value: 1,
                    duration: 0.45,
                    ease: "power2.out",
                    onUpdate: () => {
                      if (pulse.current)
                        pulse.current.scale.setScalar(
                          0.35 + sparkProgress.value * 1.4,
                        );
                      drawSparks(bx, bz);
                    },
                    onComplete: () => {
                      if (pulse.current) pulse.current.visible = false;
                      if (sparks.current) sparks.current.visible = false;
                    },
                  },
                  0,
                );
              }
              const duration = DECISION_TIMING.islandAnimation / 1000;
              const bag = suitcase.current;
              const owner = context.previous?.players.find(
                (p) => p.seat === event.seat,
              );
              const collapse: Growth = {
                tile: -1,
                progress: 0,
                collapse: owner?.properties,
              };
              if (bag) bag.visible = true;
              const offset = new THREE.Vector3(0.29, 0.2, 0);
              const exit = new THREE.Vector3(bx, 0, bz)
                .normalize()
                .multiplyScalar(3.3);
              timeline.to(
                collapse,
                {
                  progress: 1,
                  duration,
                  ease: "none",
                  onUpdate: () => {
                    const f = collapse.progress;
                    pawn.position.set(
                      bx + exit.x * f,
                      ROAD_TOP + 0.09 * Math.abs(Math.sin(f * 17)),
                      bz + exit.z * f,
                    );
                    bag?.position.copy(pawn.position).add(offset);
                    if (context.previous && collapse.collapse?.length)
                      towns.current?.draw(context.previous, collapse);
                  },
                  onComplete: () => {
                    if (bag) bag.visible = false;
                    towns.current?.draw(context.next, null);
                  },
                },
                0,
              );
              timeline.to(
                pawn.scale,
                { x: 0, y: 0, z: 0, duration: duration * 0.3 },
                duration * 0.7,
              );
            }, context);
          } else if (patrol.current && boardMap === "vietnam") {
            const car = patrol.current;
            const generation = ++trip;
            const [x, y, z] = pawnPosition(event.seat, SIDE_STEPS);
            playPoliceSiren();
            onPrisonMomentRef.current?.({
              kind: "caught",
              seat: event.seat,
              id: Date.now(),
            });
            car.position.copy(pawn.position);
            if (Math.hypot(x - car.position.x, z - car.position.z) < 0.25)
              car.position.x += 1.3;
            car.rotation.y = Math.atan2(car.position.z - z, x - car.position.x);
            car.visible = true;
            pawn.visible = false;
            const duration = DECISION_TIMING.islandAnimation / 1000;
            await play((timeline) => {
              timeline.to(car.position, {
                x,
                z,
                duration,
                ease: "power2.inOut",
              });
              timeline.to(
                car.position,
                {
                  y: y + 0.3,
                  duration: duration / 2,
                  yoyo: true,
                  repeat: 1,
                  ease: "sine.inOut",
                },
                0,
              );
            }, context);
            if (generation !== trip) return;
            car.visible = false;
            pawn.position.set(x, y, z);
            pawn.visible = true;
            playPrisonClang();
            invalidate();
          } else {
            playPoliceSiren();
            onPrisonMomentRef.current?.({
              kind: "caught",
              seat: event.seat,
              id: Date.now(),
            });
            snap(context.next);
            const landing = pawn.position.y;
            await play((timeline) => {
              timeline.fromTo(
                pawn.position,
                { y: landing + 1.6 },
                {
                  y: landing,
                  duration: DECISION_TIMING.islandAnimation / 1000,
                  ease: "bounce.out",
                },
              );
            }, context);
            playPrisonClang();
          }
        } else if (event.type === "LeftIsland") {
          const pawn = pawns.current[event.seat];
          playFreedomFanfare();
          onPrisonMomentRef.current?.({
            kind: "free",
            seat: event.seat,
            method: event.method,
            id: Date.now(),
          });
          if (pawn && !context.reducedMotion) {
            const baseY = pawn.position.y;
            await play((timeline) => {
              timeline.to(pawn.position, {
                y: baseY + 0.45,
                duration: 0.24,
                yoyo: true,
                repeat: 1,
                ease: "power2.out",
              });
            }, context);
          } else {
            snap(context.next);
          }
        } else if (
          event.type === "PropertyBought" ||
          event.type === "PropertyUpgraded" ||
          event.type === "BoughtOut"
        ) {
          const ring = pulse.current;
          if (!ring) return;
          const effectGeneration = ++propertyEffectGeneration;
          const [x, z] = tileCenter(event.tile);
          ring.position.set(x, LOT_TOP + 0.03, z);
          const owner = getProperty(context.next, event.tile)?.owner;
          paintEffect(
            owner == null ? "#ffda72" : PLAYER_COLORS[owner],
            "#ffcf59",
          );
          ring.visible = true;
          const burst = sparks.current;
          if (burst) burst.visible = true;
          const updateSparks = () => drawSparks(x, z);
          const before = context.previous
            ? getProperty(context.previous, event.tile)
            : null;
          const after = getProperty(context.next, event.tile);
          // New houses rise one after another on their plot, a beach raises
          // its bungalow the moment it is taken, and bare land its flag; the
          // view shows the next state on this tile while it is being built.
          const builds =
            getBoard(context.next.config)[event.tile].kind === "resort"
              ? after?.owner != null
              : event.type !== "BoughtOut" &&
                getBoard(context.next.config)[event.tile].kind === "city" &&
                ((after?.level ?? 0) > (before?.level ?? 0) ||
                  (before?.owner == null && after?.owner != null));
          // A buyout repaints the existing houses as the buyer's ring appears.
          if (event.type === "BoughtOut")
            towns.current?.draw(context.next, null);
          // The town plot answers every change of owner or level.
          const rebuilds =
            before?.owner !== after?.owner || before?.level !== after?.level;
          const drawGrowth = () => {
            if (builds) towns.current?.draw(context.next, growth);
            if (rebuilds) downtown.current?.draw(context.next, growth);
          };
          growth.tile = event.tile;
          growth.progress = 0;
          drawGrowth();
          const budget = DECISION_TIMING.propertyAnimation / 1000;
          await play((timeline) => {
            timeline.fromTo(
              ring.scale,
              { x: 0.1, y: 0.1, z: 0.1 },
              { x: 1.3, y: 1.3, z: 1.3, duration: 0.55, ease: "power2.out" },
            );
            if (builds || rebuilds)
              timeline.to(
                growth,
                {
                  progress: 1,
                  duration: budget * 0.85,
                  ease: "none",
                  onUpdate: drawGrowth,
                },
                0.1,
              );
            timeline.fromTo(
              sparkProgress,
              { value: 0 },
              {
                value: 1,
                duration: 0.6,
                ease: "power2.out",
                onUpdate: updateSparks,
              },
              builds ? 0.35 : 0,
            );
            timeline.set({}, {}, budget);
          }, context);
          // A cancelled handler may resume after the next effect has started.
          if (effectGeneration === propertyEffectGeneration) {
            ring.visible = false;
            if (burst) burst.visible = false;
            invalidate();
          }
        } else if (event.type === "PropertySold") {
          const ring = pulse.current;
          const burst = sparks.current;
          if (ring && burst && !context.reducedMotion) {
            const [sx, sz] = tileCenter(event.tile);
            await play((timeline) => {
              timeline.call(() => {
                paintEffect("#9aa8b2", "#d8d0c2");
                ring.position.set(sx, LOT_TOP + 0.03, sz);
                ring.scale.setScalar(0.35);
                ring.visible = true;
                burst.visible = !props.lowGraphics;
                sparkProgress.value = 0;
                drawSparks(sx, sz);
              });
              timeline.to(
                sparkProgress,
                {
                  value: 1,
                  duration: 0.4,
                  ease: "power2.out",
                  onUpdate: () => {
                    ring.scale.setScalar(0.35 + sparkProgress.value * 1.1);
                    drawSparks(sx, sz);
                  },
                  onComplete: () => {
                    ring.visible = burst.visible = false;
                  },
                },
                0,
              );
            }, context);
          }
        } else if (event.type === "PropertyDowngraded") {
          // Earthquake: the city shakes on its lot, sinks into a cloud of
          // dust, then whatever still stands rises again. The roofs keep the
          // owner's colour, so everyone sees whose city was hit.
          const ring = pulse.current;
          const burst = sparks.current;
          if (!ring || !burst) return;
          const effectGeneration = ++propertyEffectGeneration;
          const [x, z] = tileCenter(event.tile);
          const wreck = { tile: event.tile, progress: 1, shake: 0, time: 0 };
          const drawWreck = () =>
            towns.current?.draw(context.previous ?? context.next, wreck);
          const drawRemains = () => towns.current?.draw(context.next, growth);
          ring.position.set(x, LOT_TOP + 0.03, z);
          paintEffect("#e5533d", "#b9a58b");
          ring.visible = true;
          drawWreck();
          await play((timeline) => {
            timeline.fromTo(
              ring.scale,
              { x: 0.1, y: 0.1, z: 0.1 },
              { x: 1.4, y: 1.4, z: 1.4, duration: 0.7, ease: "power2.out" },
            );
            timeline.to(
              wreck,
              {
                time: 1,
                duration: 0.8,
                ease: "none",
                onUpdate: () => {
                  wreck.shake =
                    Math.sin(wreck.time * Math.PI * 12) *
                    0.06 *
                    (1 - wreck.time);
                  drawWreck();
                },
              },
              0,
            );
            timeline.call(
              () => {
                burst.visible = true;
              },
              [],
              0.8,
            );
            timeline.to(
              wreck,
              {
                progress: 0,
                duration: 0.6,
                ease: "power2.in",
                onUpdate: drawWreck,
              },
              0.8,
            );
            timeline.fromTo(
              sparkProgress,
              { value: 0 },
              {
                value: 1,
                duration: 0.9,
                ease: "power2.out",
                onUpdate: () => drawSparks(x, z, 0.6, 0.3),
              },
              0.8,
            );
            timeline.call(
              () => {
                growth.tile = event.tile;
                growth.progress = 0;
                drawRemains();
              },
              [],
              1.45,
            );
            timeline.to(
              growth,
              {
                progress: 1,
                duration: 0.5,
                ease: "none",
                onUpdate: drawRemains,
              },
              1.45,
            );
            timeline.set({}, {}, DECISION_TIMING.wreckAnimation / 1000);
          }, context);
          if (effectGeneration === propertyEffectGeneration) {
            ring.visible = burst.visible = false;
            invalidate();
          }
        } else if (
          event.type === "ShieldRaised" ||
          event.type === "ShieldBroken"
        ) {
          await flash(
            event.tile,
            "#5cb4e6",
            event.type === "ShieldRaised" ? "#ffffff" : "#bfe3f7",
            DECISION_TIMING.propertyAnimation / 1000,
            context,
          );
        } else if (event.type === "PropertyGiven") {
          towns.current?.draw(context.next, null);
          await flash(
            event.tile,
            PLAYER_COLORS[event.to],
            "#ffcf59",
            DECISION_TIMING.propertyAnimation / 1000,
            context,
          );
        } else if (
          event.type === "PowerCut" ||
          (event.type === "TileSilenced" && event.untilRound > 0)
        ) {
          await flash(
            event.tile,
            "#24435a",
            "#ffd35c",
            DECISION_TIMING.propertyAnimation / 1000,
            context,
          );
        } else if (event.type === "PropertiesSwapped") {
          // Both cities change roofs at once; a ring in each new owner's
          // colour marks one lot after the other.
          towns.current?.draw(context.next, null);
          const half = DECISION_TIMING.propertyAnimation / 2000;
          await flash(
            event.tile,
            PLAYER_COLORS[event.otherSeat],
            "#ffcf59",
            half,
            context,
          );
          await flash(
            event.otherTile,
            PLAYER_COLORS[event.seat],
            "#ffcf59",
            half,
            context,
          );
        }
      },
    });
  }, [
    boardMap,
    tetTheme,
    preview,
    invalidate,
    growth,
    sparkProgress,
    sparkTransform,
    cashProgress,
    cashTransform,
    cashColor,
    destinationOutlines,
    props.lowGraphics,
  ]);

  useEffect(() => {
    if (state || preview) invalidate();
  }, [state, preview, invalidate]);
  useEffect(() => {
    gl.setClearColor("#000000", 0);
  }, [gl]);
  return (
    <>
      <ambientLight
        color={night ? "#b9cdff" : wet ? "#cfe5ff" : "#ffffff"}
        intensity={
          boardTheme === "miniature"
            ? night
              ? 0.93
              : 1.18
            : night
              ? 0.78
              : 0.95
        }
      />
      <hemisphereLight
        args={
          night ? ["#bbc8ff", "#7965a4", 0.56] : ["#eef8ff", "#b3ad92", 0.75]
        }
      />
      <directionalLight
        position={boardTheme === "miniature" ? [-7, 11, 7] : [-6, 11, 4]}
        intensity={
          night
            ? 1.03
            : sky === "storm"
              ? 0.88
              : wet
                ? 1.04
                : sky === "cloudy"
                  ? 1.21
                  : 1.45
        }
        color={
          night
            ? "#bbcfff"
            : wet
              ? "#c9ebff"
              : sky === "cloudy"
                ? "#f4faff"
                : "#fff4dc"
        }
        castShadow={!props.lowGraphics}
        ref={sun}
        shadow-autoUpdate={false}
        shadow-mapSize={
          props.quality > 0 || (size.height <= 500 && size.width <= 900)
            ? [1024, 1024]
            : [2048, 2048]
        }
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-normalBias={0.035}
        shadow-radius={3}
      />
      <Climate.Provider value={climate}>
        <group ref={boardView} name="board-user-view" quaternion={rotation}>
          {!preview && (
            <group ref={suitcase} visible={false}>
              <Mini kind="case" />
            </group>
          )}
          {!preview &&
            state &&
            !reducedMotion &&
            !props.lowGraphics &&
            state.config.partyEffects !== false && (
              <MoneyMoments
                pawns={pawns}
                leader={leader}
                small={size.height < 520}
              />
            )}
          {ambient && !preview && boardMap === "vietnam" && (
            <StreetLife
              wet={wet}
              night={night}
              flood={flooded(state)}
              small={size.height < 520}
              parade={
                celebration === "lion" ||
                celebration === "tet" ||
                (tetTheme && season === "spring")
              }
            />
          )}
          {!preview && season !== "summer" && (
            <SeasonalParticles
              season={season}
              low={!!props.lowGraphics}
              still={reducedMotion || !!props.lowGraphics}
            />
          )}
          {!preview && wet && season !== "winter" && (
            <Rainfall
              storm={sky === "storm"}
              low={!!props.lowGraphics}
              still={reducedMotion || !!props.lowGraphics}
            />
          )}
          {boardTheme === "miniature" && (
            <MiniatureBay
              night={night}
              wet={wet}
              season={season}
              animated={ambient}
            />
          )}
          {!boardTheme && !preview && !props.lowGraphics && (
            <SpaceWhale animated={ambient} />
          )}
          <BoardBase
            flood={flooded(state)}
            shadows={!props.lowGraphics}
            season={season}
            sky={sky}
            night={night}
            boardRule={rule}
            onRendered={() => {
              if (rendered.current) return;
              rendered.current = true;
              gl.domElement.dataset.sceneReady = "true";
              gl.domElement
                .closest(".canvas-layer")
                ?.setAttribute("data-scene-ready", "true");
            }}
          />
          {boardTheme !== "miniature" && !preview && state && (
            <CashReserves state={state} />
          )}
          {!preview &&
            state &&
            KEEP_CARDS.map((card) => (
              <HeldCards key={card} state={state} card={card} />
            ))}
          <BoardTiles {...props} />
          <TileFocus {...props} />
          {!preview && props.targets && (
            <PickHighlights
              state={state}
              key={props.pickKey}
              targets={props.targets}
              picked={
                chosen != null && props.targets.includes(chosen) ? chosen : null
              }
              color={PLAYER_COLORS[props.pickSeat ?? state?.pending?.seat ?? 0]}
              lowGraphics={props.lowGraphics}
            />
          )}
          <HouseProvider value={houseContext} night={night}>
            <Towns
              state={state}
              config={boardConfig}
              preview={preview}
              handle={towns}
            />
            <group scale={TOWN_SCALE} position-y={LAWN_TOP * (1 - TOWN_SCALE)}>
              <Downtown
                state={state}
                config={boardConfig}
                preview={preview}
                animated={ambient}
                handle={downtown}
              />
            </group>
          </HouseProvider>
          <ResortProps state={state} boardRule={rule} />
          <FestivalMarkers state={state} animated={ambient} />
          {!preview && <ShieldMarkers state={state} />}
          {ambient &&
            state &&
            state.config.partyEffects !== false &&
            state.properties
              .filter(
                (p) =>
                  isDisplayedPowerCut(state, p) ||
                  (state.worldEvent?.kind === "blackout" &&
                    state.worldEvent.tiles.includes(p.tile)),
              )
              .map((p) => <Outage tile={p.tile} key={p.tile} />)}
          {!preview && <PowerCutMarkers state={state} />}
          <Landmarks
            boardRule={rule}
            state={state}
            animated={ambient}
            lowGraphics={props.lowGraphics}
          />
          {(state && !preview
            ? state.players.map((player) => player.seat)
            : ([0, 1, 2, 3, 4, 5, 6, 7] as const).slice(0, SIDE_STEPS - 4)
          ).map((seat) => (
            <Pawn
              leader={leader === seat}
              streak={state?.rentRun?.seat === seat && state.rentRun.count >= 3}
              poor={
                !!state?.players.some(
                  (p) => p.seat === seat && !p.bankrupt && p.cash <= 100000,
                )
              }
              stars={state?.wanted?.seat === seat ? state.wanted.stars : 0}
              flood={flooded(state)}
              look={state?.players.find((p) => p.seat === seat)?.character}
              glbId={props.glbIds?.[seat]}
              customGlbSeats={props.customGlbSeats}
              night={night}
              jailed={Boolean(
                !preview &&
                  state?.players.find((p) => p.seat === seat)?.onIsland,
              )}
              animated={ambient}
              castShadow={!props.lowGraphics && props.quality === 0}
              expression={
                state?.players.find((p) => p.seat === seat)?.onIsland
                  ? 3
                  : state?.lastRoll?.seat === seat &&
                      state.lastRoll.dice[0] === state.lastRoll.dice[1]
                    ? 2
                    : undefined
              }
              key={seat}
              seat={seat}
              active={
                !preview &&
                state?.status === "active" &&
                (state.pending?.seat ?? state.activeSeat) === seat
              }
              groupRef={(group) => {
                pawns.current[seat] = group;
              }}
            />
          ))}
          <group scale={TOWN_SCALE} position-y={LAWN_TOP * (1 - TOWN_SCALE)}>
            {!preview && (
              <instancedMesh
                ref={diceFx}
                args={[undefined, undefined, 44]}
                visible={false}
                frustumCulled={false}
              >
                <sphereGeometry args={[1, 7, 5]} />
                <meshBasicMaterial
                  color="#ffd34c"
                  transparent
                  opacity={0.85}
                  toneMapped={false}
                  depthWrite={false}
                />
              </instancedMesh>
            )}
            {!(preview && boardMap === "vietnam") &&
              DIE_REST.map((position, index) => (
                <Die
                  key={position.join(",")}
                  position={position}
                  geometry={dieGeometry}
                  groupRef={(group) => {
                    dice.current[index] = group;
                  }}
                  materialRef={(material) => {
                    diceMaterials.current[index] = material;
                  }}
                />
              ))}
            <sprite
              ref={score}
              visible={false}
              position={[0, DIE_REST_Y + 1.15, 0]}
              scale={[0.7, 0.7, 1]}
              renderOrder={5}
            >
              <spriteMaterial
                depthTest={false}
                transparent
                toneMapped={false}
              />
            </sprite>
          </group>
          <mesh
            ref={destination}
            visible={false}
            geometry={destinationOutlines.lot}
            renderOrder={2}
          >
            <meshBasicMaterial color="#e8a321" toneMapped={false} />
          </mesh>
          <sprite ref={gain} visible={false} renderOrder={6}>
            <spriteMaterial depthTest={false} transparent toneMapped={false} />
          </sprite>
          <mesh ref={pulse} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.42, 0.5, 28]} />
            <meshBasicMaterial
              color="#ffda72"
              transparent
              opacity={0.85}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <instancedMesh
            ref={sparks}
            visible={false}
            args={[undefined, undefined, 8]}
            frustumCulled={false}
          >
            <boxGeometry />
            <meshBasicMaterial color="#ffcf59" toneMapped={false} />
          </instancedMesh>
          {!preview && (
            <>
              <Transit plane={plane} patrol={patrol} />
              {state && festival && (
                <EventBorders
                  state={state}
                  geometry={destinationOutlines.lot}
                  animated={!reducedMotion && !props.lowGraphics}
                />
              )}
              {hazard &&
                disasterIcon(hazard.kind) &&
                hazard.tiles.map((tile) => (
                  <DisasterSite
                    key={state?.round + "-" + tile}
                    tile={tile}
                    kind={hazard.kind}
                    animate={!reducedMotion && !!festival && !props.lowGraphics}
                  />
                ))}
              {state?.wanted && (
                <group position={pawnPosition(0, state.wanted.checkpoint)}>
                  <Charm art="gate" size={0.66} y={0.55} />
                </group>
              )}
              <Fireworks launch={fireworks} />
              {celebration === "victory" &&
                [0, 1, 2, 3].map((n) => (
                  <group key={n} position={pawnPosition(0, n * SIDE_STEPS)}>
                    <VictoryFlag animated={ambient} />
                  </group>
                ))}
              {celebration === "danang" && site !== undefined && (
                <group position={pawnPosition(0, site)}>
                  <Charm art="danang" y={1.25} />
                </group>
              )}
            </>
          )}
          <group ref={cashFlight} visible={false}>
            <instancedMesh
              ref={cashNotes}
              args={[undefined, undefined, CASH_TRANSFER_BUNDLES]}
              frustumCulled={false}
              castShadow
            >
              <boxGeometry args={[0.94, 0.12, 0.48]} />
              <meshStandardMaterial color="#dae4bd" roughness={0.85} />
            </instancedMesh>
            <instancedMesh
              ref={cashFaces}
              args={[undefined, undefined, CASH_TRANSFER_BUNDLES]}
              frustumCulled={false}
            >
              <boxGeometry args={[0.95, 0.012, 0.49]} />
              <meshStandardMaterial map={cashTexture} roughness={0.9} />
            </instancedMesh>
            <instancedMesh
              ref={cashBands}
              args={[undefined, undefined, CASH_TRANSFER_BUNDLES]}
              frustumCulled={false}
            >
              <boxGeometry args={[0.16, 0.145, 0.51]} />
              <meshStandardMaterial roughness={0.7} />
            </instancedMesh>
          </group>
          <FrameMonitor />
        </group>
      </Climate.Provider>
    </>
  );
}

function FrameMonitor() {
  const counters = useRef({ frames: 0, started: 0 });
  useFrame(({ clock, gl }) => {
    counters.current.frames += 1;
    const elapsed = clock.elapsedTime - counters.current.started;
    if (elapsed < 0.5) return;
    const target = document.getElementById("frame-monitor");
    if (target)
      target.textContent = `${Math.round(counters.current.frames / elapsed)} FPS · ${gl.info.render.calls} appels`;
    counters.current.frames = 0;
    counters.current.started = clock.elapsedTime;
  });
  return null;
}

// Quotes live on the actual lots, so mouse and keyboard choose the same city.
// The projection uses the scene's fixed camera and framing, including user zoom.
function SaleLabels({
  state,
  saleSelected,
  onSelect,
  saleSeat,
  saleBlocked,
  zoom = 1,
  pan,
  rotation = DEFAULT_BOARD_ROTATION,
  width,
  height,
}: BoardProps & { width: number; height: number }) {
  const { t } = useLocale();
  const targets = saleTargets(state, saleSeat);
  const camera = useMemo(() => {
    const value = initializeBoardCamera(new THREE.OrthographicCamera());
    frameBoard(
      value,
      width,
      height,
      false,
      zoom,
      pan,
      interfaceZoom(),
      rotation,
      boardViewRotation(openingView(width, height)),
    );
    return value;
  }, [width, height, zoom, pan, rotation]);
  if (!state || !targets.length || !width || !height) return null;
  return (
    <fieldset
      className="sale-labels"
      aria-label={t(
        "Villes à vendre sur le plateau",
        "Cities for sale on the board",
        "Thành phố đang rao bán",
      )}
    >
      {targets.map((tile) => {
        const [x, z] = tilePoint(tile, 0, 0.3);
        const point = new THREE.Vector3(
          x,
          LOT_TOP + liftAt(state, tile) + 0.08,
          z,
        )
          .applyQuaternion(rotation)
          .project(camera);
        const amount = money(propertyRefund(state, tile));
        const chosen = saleSelected?.includes(tile) ?? false;
        return (
          <button
            key={tile}
            type="button"
            className="sale-tile-quote"
            data-tile={tile}
            aria-label={t(
              `Choisir ${tileName(tile, state.config)} à vendre · ${amount}`,
              `Choose ${tileName(tile, state.config)} to sell · ${amount}`,
              `Chọn ${tileName(tile, state.config)} để bán · ${amount}`,
            )}
            aria-pressed={chosen}
            disabled={saleBlocked}
            style={{
              left: ((point.x + 1) * width) / 2,
              top: ((1 - point.y) * height) / 2,
            }}
            onClick={() => onSelect(tile)}
          >
            <span className="sale-tile-check" aria-hidden="true">
              {chosen ? "✓" : ""}
            </span>
            <span>+{amount}</span>
          </button>
        );
      })}
    </fieldset>
  );
}

export default function BoardScene(props: BoardProps) {
  const [quality, setQuality] = useState(0);
  const [failed, setFailed] = useState(false);
  const failFrame = useCallback(() => setFailed(true), []);
  const { lighting, tetTheme = true } = useSettings();
  const night = nightAt(
    lighting,
    props.state?.round,
    tetTheme && props.state?.worldEvent?.midnight,
  );
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const config = props.state?.config ?? props.config;
  setBoardLength(getBoard(config).length);
  const layer = useRef<HTMLElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [orientation, setOrientation] = useState<BoardOrientation>(
    DEFAULT_BOARD_ORIENTATION,
  );
  const opening = useMemo(
    () =>
      props.preview
        ? DEFAULT_BOARD_ORIENTATION
        : openingView(size.width, size.height),
    [size.width, size.height, props.preview],
  );
  const rotation = useMemo(
    () =>
      boardViewRotation({
        yaw: orientation.yaw + opening.yaw,
        pitch: THREE.MathUtils.clamp(
          orientation.pitch + opening.pitch,
          BOARD_ELEVATION.min - BOARD_ELEVATION.default,
          BOARD_ELEVATION.max - BOARD_ELEVATION.default,
        ),
      }),
    [orientation, opening],
  );
  const hitTest = useRef<BoardHitTest>(() => false);
  const setHitTest = useCallback((test: BoardHitTest) => {
    hitTest.current = test;
  }, []);
  const canStartGesture = useCallback(
    (x: number, y: number) => hitTest.current(x, y),
    [],
  );
  const requestedZoom = clampBoardZoom(props.zoom ?? 1);
  const [zoom, setZoom] = useState(requestedZoom);
  const framing = useMemo(
    () =>
      frameBoard(
        initializeBoardCamera(new THREE.OrthographicCamera()),
        size.width,
        size.height,
        Boolean(props.preview),
        zoom,
        undefined,
        interfaceZoom(),
        rotation,
        boardViewRotation(opening),
      ),
    [size.width, size.height, props.preview, zoom, rotation, opening],
  );
  const pan = useBoardView({
    layer,
    enabled: Boolean(
      props.interactiveZoom && !props.preview && size.width && size.height,
    ),
    locked: Boolean(props.viewLocked),
    zoom,
    requestedZoom,
    onViewZoom: setZoom,
    reducedMotion,
    onZoom: props.onZoom,
    resetKey: props.viewResetKey,
    limits: framing.limits,
    unitsPerPixel: framing.unitsPerPixel,
    orientation,
    onOrientation: setOrientation,
    canStartGesture,
  });
  const selectRef = useRef(props.onSelect);
  useLayoutEffect(() => {
    selectRef.current = props.onSelect;
  }, [props.onSelect]);
  const handleSelect = useCallback(
    (index: number) => selectRef.current(index),
    [],
  );
  const resolvedProps = {
    ...props,
    onSelect: handleSelect,
    zoom,
    pan,
    rotation,
    onBoardHitTest: setHitTest,
    targets: choiceTargets(props),
  };
  useEffect(() => {
    const element = layer.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  if (failed) throw new Error("WebGL context stopped rendering the board");
  return (
    <section
      ref={layer}
      data-night={night}
      className="canvas-layer"
      aria-label={t("Plateau de jeu", "Game board", "Bàn cờ")}
      tabIndex={props.interactiveZoom ? 0 : undefined}
      data-board-zoom={zoom}
      data-board-yaw={orientation.yaw}
      data-board-pitch={orientation.pitch}
      data-board-view-locked={Boolean(props.viewLocked)}
      data-board-pan-x={pan.x}
      data-board-pan-y={pan.y}
      data-interactive-zoom={Boolean(
        props.interactiveZoom && !props.preview && !props.viewLocked,
      )}
      data-board-rule={config ? boardRule(config) : "country"}
      data-scene-ready="false"
      data-low-graphics={Boolean(props.lowGraphics)}
      data-sale-active={
        !props.preview && saleTargets(props.state, props.saleSeat).length > 0
      }
    >
      <Canvas
        orthographic
        shadows={props.lowGraphics ? false : { type: THREE.PCFShadowMap }}
        frameloop="demand"
        dpr={boardDpr(window.devicePixelRatio, quality, !!props.lowGraphics)}
        camera={{ position: [...CAMERA_OFFSET], near: 0.1, far: 100, zoom: 1 }}
        gl={{
          antialias: !props.lowGraphics,
          powerPreference: props.lowGraphics ? "default" : "high-performance",
          alpha: true,
          toneMapping: THREE.NeutralToneMapping,
        }}
        onCreated={({ camera }) => {
          initializeBoardCamera(camera);
          props.onWebGlAvailableChange?.(true);
        }}
      >
        <BoardFrameGuard key={props.state?.round} onFailure={failFrame} />
        <SceneContent
          {...resolvedProps}
          quality={quality}
          onQuality={setQuality}
        />
      </Canvas>
      {!props.preview && <SaleLabels {...resolvedProps} {...size} />}
    </section>
  );
}

function DisasterSite({
  tile,
  kind,
  animate,
}: {
  tile: number;
  kind: NonNullable<PublicState["worldEvent"]>["kind"];
  animate: boolean;
}) {
  const [x, z] = tilePoint(tile, 0, buildingBandZ(tile));
  const color =
    kind === "lightning" ? "#ffbf15" : kind === "hail" ? "#5ae8ff" : "#f36236";
  const [active, setActive] = useState(animate);
  const burst = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const g = burst.current;
    if (!animate || !active || !g) return;
    const tl = gsap.timeline({
      onUpdate: () => invalidate(),
      onComplete: () => setActive(false),
    });
    if (kind === "lightning") {
      tl.fromTo(
        g.scale,
        { y: 0.04 },
        { y: 1, duration: 0.14, ease: "power3.out" },
      )
        .to(g.scale, {
          x: 0.72,
          z: 0.72,
          duration: 0.15,
          yoyo: true,
          repeat: 3,
        })
        .to(g.scale, { y: 0.01, duration: 0.22 });
    } else if (kind === "hail") {
      tl.fromTo(
        g.position,
        { y: 1.6 },
        { y: 0, duration: 0.53, repeat: 2, ease: "power2.in" },
      );
    } else {
      tl.fromTo(
        g.scale,
        { x: 0.15, z: 0.15 },
        { x: 1.45, z: 1.45, duration: 0.65, repeat: 1, ease: "power2.out" },
      );
    }
    return () => {
      tl.kill();
    };
  }, [animate, active, invalidate, kind]);
  return (
    <group position={[x, LOT_TOP + 0.018, z]}>
      <mesh rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.44, 0.51, 24]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <Charm art={kind} size={0.72} y={1.45} />
      {animate && active && (
        <group ref={burst}>
          {kind === "lightning" ? (
            <group rotation-y={Math.PI / 4}>
              {[
                [0, 4, -0.34, 2.5],
                [-0.34, 2.5, 0.17, 2.68],
                [0.17, 2.68, -0.15, 1.74],
                [-0.15, 1.74, 0.25, 1.93],
                [0.25, 1.93, 0, 0.38],
              ].map(([a, b, c, d]) => (
                <mesh
                  key={b}
                  position={[(a + c) / 2, (b + d) / 2, 0]}
                  rotation-z={Math.atan2(b - d, c - a) * -1}
                >
                  <boxGeometry
                    args={[Math.hypot(c - a, d - b) + 0.065, 0.105, 0.09]}
                  />
                  <meshBasicMaterial color="#fff8a6" toneMapped={false} />
                </mesh>
              ))}
            </group>
          ) : kind === "hail" ? (
            [0, 1, 2, 3, 4].map((i) => (
              <mesh
                key={i}
                position={[
                  Math.cos(i * 2.4) * 0.36,
                  0.18 + i * 0.19,
                  Math.sin(i * 2.4) * 0.36,
                ]}
              >
                <icosahedronGeometry args={[0.083, 0]} />
                <meshBasicMaterial color="#e7ffff" />
              </mesh>
            ))
          ) : (
            <mesh rotation-x={-Math.PI / 2} position-y={0.045}>
              <ringGeometry args={[0.48, 0.59, 20]} />
              <meshBasicMaterial color={color} />
            </mesh>
          )}
        </group>
      )}
    </group>
  );
}
