import type { ThreeElements } from "@react-three/fiber";
import { createContext, useContext, useLayoutEffect, useMemo } from "react";
import type { MeshStandardMaterial } from "three";
import type { Season, Sky } from "../weather.js";
import { litFacades } from "./night.js";

export const Climate = createContext<{
  season: Season;
  sky: Sky;
  night: boolean;
  coverage: number;
}>({ season: "spring", sky: "clear", night: false, coverage: 0 });

// Sample the local mesh so the coating follows a growing building and never
// slides when the player turns the camera. Facade walls retain ownership ink.
export function Surface({
  illuminated = false,
  ownershipInk = false,
  roof,
  ...props
}: ThreeElements["meshStandardMaterial"] & {
  illuminated?: boolean;
  ownershipInk?: boolean;
  roof?: "unit" | "hoiAn" | "gable";
}) {
  const { season, sky, night, coverage } = useContext(Climate);
  const depth = useMemo(() => ({ value: 0 }), []);
  useLayoutEffect(() => {
    depth.value = coverage;
  }, [coverage, depth]);
  const profile = season === "winter" ? roof : undefined;
  const wet = season !== "winter" && (sky === "storm" || sky === "rain");
  const preserveInk = ownershipInk && season === "winter";
  const variant = [season, sky, night, illuminated, preserveInk, profile].join(
    "-",
  );
  const compile = useMemo<MeshStandardMaterial["onBeforeCompile"]>(
    () => (shader, renderer) => {
      if (illuminated && night) litFacades(shader, renderer);
      shader.vertexShader =
        "varying vec3 roofPoint;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nroofPoint = position;",
        );
      // Local height stays fixed through growth and camera rotation.
      const rise =
        profile === "hoiAn"
          ? "(roofPoint.y-.221)/.117"
          : profile === "gable"
            ? "(roofPoint.y-.18)/.14"
            : "roofPoint.y";
      if (season === "winter") shader.uniforms.roofCoverage = depth;
      const coating =
        season === "winter"
          ? `
      float snow = smoothstep(.17,.62,upward + .14 * grain);
      vec3 ice = mix(vec3(.53,.72,.89),vec3(.99,1.,1.),.62*upward+.38*grain);
      ${preserveInk ? "outgoingLight = max(outgoingLight, diffuseColor.rgb * .68);" : ""}
      ${
        profile
          ? `
      float ridge = ${rise};
      float edge = 1. - roofCoverage + .16 * (grain-.5);
      float cap = smoothstep(edge-.045,edge+.045,ridge);
      float flecks = smoothstep(.78,.98,grain) * smoothstep(.15,.4,ridge);
      float dust = snow * max(cap, flecks * roofCoverage);
      outgoingLight = mix(outgoingLight, ice*NIGHT_FACTOR, dust*.99);`
          : preserveInk
            ? ""
            : "outgoingLight = mix(outgoingLight,ice*NIGHT_FACTOR,snow*(.16+.74*roofCoverage));"
      }
    `
          : `
      float top = smoothstep(.18,.7,upward);
      outgoingLight *= mix(vec3(1.),WEATHER_TINT,top);
      SEASON_MARKS
      RAIN_GLOSS
    `;
      const effects = coating
        .replace("NIGHT_FACTOR", night ? "0.74" : "1.0")
        .replace(
          "WEATHER_TINT",
          wet
            ? "vec3(.59,.75,.88)"
            : sky === "cloudy" || night
              ? "vec3(.87,.94,1.)"
              : "vec3(1.13,1.04,.91)",
        )
        .replace(
          "SEASON_MARKS",
          season === "summer"
            ? ""
            : `
        vec2 cell=roofPoint.xz*13.;
        float id=fract(sin(dot(floor(cell),vec2(41.2,73.8)))*1437.);
        vec2 p=fract(cell)-.5;
        float flake=(1.-smoothstep(.17,.29,length(p*vec2(1.,1.6))))*step(.57,id);
        outgoingLight=mix(outgoingLight,LEAF,top*flake*.92);
      `.replace(
                "LEAF",
                season === "spring" ? "vec3(1.,.57,.76)" : "vec3(1.,.39,.015)",
              ),
        )
        .replace(
          "RAIN_GLOSS",
          wet
            ? `
        float gleam=pow(max(0.,dot(normal,normalize(vec3(-.24,.63,.74)))),10.);
        outgoingLight += top*(.06+.38*gleam)*vec3(.49,.78,1.);
      `
            : "",
        );
      shader.fragmentShader =
        (season === "winter" ? "uniform float roofCoverage;\n" : "") +
        "varying vec3 roofPoint;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
      float upward=clamp((vec4(normal,0.)*viewMatrix).y,0.,1.);
      float grain=.5+.5*sin(roofPoint.x*38.+sin(roofPoint.z*30.))*cos(roofPoint.z*21.);
    ` +
            effects +
            "\n#include <opaque_fragment>",
        );
    },
    [illuminated, night, season, sky, wet, preserveInk, profile, depth],
  );
  return (
    <meshStandardMaterial
      {...props}
      key={variant}
      roughness={wet ? 0.28 : props.roughness}
      onBeforeCompile={compile}
      customProgramCacheKey={() => variant}
    />
  );
}
