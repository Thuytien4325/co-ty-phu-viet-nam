import type { ReactNode } from "react";
import type { ChanceCard } from "../../shared/engine/index.js";

const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[1, 1]],
  2: [
    [0, 0],
    [2, 2],
  ],
  3: [
    [0, 0],
    [1, 1],
    [2, 2],
  ],
  4: [
    [0, 0],
    [2, 0],
    [0, 2],
    [2, 2],
  ],
  5: [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ],
  6: [
    [0, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [0, 2],
    [2, 2],
  ],
};

/** A die face; the catalogue, which has no roll yet, shows a question mark. */
function Die({ value }: { value?: number }) {
  return (
    <g transform="translate(38 58)">
      <rect width="44" height="44" rx="9" fill="#fffdf6" />
      {value === undefined ? (
        <text
          x="22"
          y="33"
          textAnchor="middle"
          fontSize="30"
          fontWeight="900"
          fill="#24435a"
        >
          ?
        </text>
      ) : (
        PIPS[value]?.map(([column, row]) => (
          <circle
            key={`${column}-${row}`}
            cx={10 + column * 12}
            cy={10 + row * 12}
            r="4.2"
            fill="#24435a"
          />
        ))
      )}
    </g>
  );
}

function House({ x, roof }: { x: number; roof: string }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x="4" y="62" width="28" height="28" fill="#fff8e9" />
      <path d="M0 64 18 46l18 18Z" fill={roof} />
      <rect x="14" y="76" width="8" height="14" fill="#24435a" />
    </g>
  );
}

const ARROW = {
  stroke: "#fffdf6",
  strokeWidth: 7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  fill: "none",
} as const;

/** One flat subject per card on a plain colour, readable at thumbnail size. */
function Gavel() {
  return (
    <g fill="#714637">
      <path d="M22 89h49l5 9H17z" />
      <g transform="rotate(-38 60 55)">
        <rect x="53" y="38" width="10" height="65" rx="5" />
        <rect x="32" y="25" width="52" height="28" rx="6" />
        <path d="M41 25v28m34-28v28" stroke="#ffd36d" strokeWidth="6" />
      </g>
    </g>
  );
}
function Waves() {
  return <path d="M19 85q10 10 20 0t20 0 20 0 20 0" {...ARROW} />;
}
const ART: Record<ChanceCard, (roll?: number) => [string, ReactNode]> = {
  "City Auction": () => [
    "#fac469",
    <>
      <House x={64} roof="#e85947" />
      <Gavel />
    </>,
  ],
  "Beach Auction": () => [
    "#29a7b5",
    <>
      <circle cx="88" cy="31" r="13" fill="#ffdb6e" />
      <Gavel />
      <Waves />
    </>,
  ],
  "Lucky Envelope": (roll) => [
    "#ef9b48",
    <>
      <rect x="31" y="17" width="58" height="84" rx="7" fill="#d0343b" />
      <path d="M31 23l29 26 29-26" fill="#fa6750" />
      <circle cx="60" cy="43" r="10" fill="#ffde72" />
      <Die value={roll} />
    </>,
  ],
  "Night Market": () => [
    "#41558b",
    <>
      <circle cx="83" cy="27" r="11" fill="#ffe488" />
      <path d="M30 48v43h60V48" fill="#fcd283" />
      <path d="M36 56h48v20H36z" fill="#723c4a" />
      <path d="M19 55l12-22h58l12 22Z" fill="#ec5962" />
      <path d="M47 33l-6 22m26-22 6 22" stroke="#fff4c3" strokeWidth="11" />
    </>,
  ],
  "Bank Dividend": () => [
    "#178d85",
    <>
      <path
        d="M17 45 60 19l43 26zm4 40h78v10H21zM30 51h12v28H30zm24 0h12v28H54zm24 0h12v28H78z"
        fill="#fff2ce"
      />
      <circle cx="60" cy="34" r="6" fill="#f9bd45" />
    </>,
  ],
  "Tourist Season": () => [
    "#42bbbd",
    <>
      <circle cx="60" cy="50" r="23" fill="#ffd756" />
      <path
        d="M60 15v5M27 50h-6m78 0h-6M34 24l5 5m42 0 5-5M25 70h70"
        {...ARROW}
      />
      <Waves />
    </>,
  ],
  "Express Train": () => [
    "#4179b7",
    <>
      <path d="M45 76 29 99m46-23 16 23" {...ARROW} />
      <rect x="29" y="19" width="62" height="66" rx="13" fill="#ffce61" />
      <rect x="36" y="30" width="48" height="27" rx="6" fill="#214267" />
      <circle cx="43" cy="71" r="6" fill="#fff" />
      <circle cx="77" cy="71" r="6" fill="#fff" />
    </>,
  ],
  "Beach Break": () => [
    "#4fbed0",
    <>
      <path d="M60 45 49 86" {...ARROW} />
      <path d="M22 42q51-53 77 20Z" fill="#f15f50" />
      <path d="M44 48q8-22 26-24L75 56Z" fill="#ffe39b" />
      <Waves />
    </>,
  ],
  "Heritage Fund": () => [
    "#509a7d",
    <>
      <House x={25} roof="#ffbd54" />
      <path d="M78 85V32M61 49l17-17 17 17" {...ARROW} />
    </>,
  ],
  "Street Repairs": () => [
    "#526d86",
    <>
      <path d="M54 24h12l23 62H31Z" fill="#ff7943" />
      <path d="M47 44h26l5 13H42zM37 70h46l4 11H33Z" fill="#fff" />
      <rect x="22" y="84" width="76" height="11" rx="5" fill="#ff7943" />
    </>,
  ],
  Monsoon: () => [
    "#5271a0",
    <>
      <path
        d="M33 65a17 17 0 0 1 0-34 24 24 0 0 1 45 5 15 15 0 1 1 8 29Z"
        fill="#fff"
      />
      <path
        d="M41 77 32 91m32-14L55 91m32-14L78 91"
        {...ARROW}
        stroke="#95e8ff"
      />
    </>,
  ],
  "Lantern Festival": () => [
    "#613a74",
    <>
      <path d="M60 10v100" stroke="#ffce6c" strokeWidth="5" />
      <ellipse cx="60" cy="56" rx="37" ry="32" fill="#fa534e" />
      <ellipse cx="60" cy="56" rx="17" ry="32" fill="#ff9e4c" />
      <path d="M44 24h32M44 87h32" {...ARROW} stroke="#ffe485" />
    </>,
  ],
  "Grand Tour": () => [
    "#8fd48a",
    <>
      <rect y="92" width="120" height="28" fill="#5fae5b" />
      <rect x="38" y="24" width="6" height="70" rx="3" fill="#7a5233" />
      <path d="M44 26h44l-10 14 10 14H44Z" fill="#ef6f5e" />
      <path d="M60 106h34m-8-7 8 7-8 7" {...ARROW} strokeWidth={5} />
    </>,
  ],
  Stranded: () => [
    "#8fd3f4",
    <>
      <circle cx="94" cy="26" r="11" fill="#ffd35c" />
      <rect y="80" width="120" height="40" fill="#3f9fd0" />
      <ellipse cx="54" cy="82" rx="32" ry="10" fill="#f1d58a" />
      <path
        d="M56 80c-3-16 0-30 9-42"
        stroke="#8a5a3b"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M65 38c-10-8-24-6-30 4 10-4 20-2 30-4Z" fill="#3e9a55" />
      <path d="M65 38c8-10 22-10 28 0-10-3-19-2-28 0Z" fill="#3e9a55" />
      <path d="M65 38c2-10 10-16 20-14-8 3-14 8-20 14Z" fill="#4fb066" />
    </>,
  ],
  "Jet Set": () => [
    "#6fb8ea",
    <>
      <g fill="#fffdf6" opacity=".85">
        <circle cx="26" cy="92" r="10" />
        <circle cx="40" cy="88" r="13" />
        <rect x="16" y="92" width="44" height="10" rx="5" />
        <circle cx="92" cy="30" r="8" />
        <rect x="80" y="30" width="30" height="8" rx="4" />
      </g>
      <g transform="rotate(-28 60 60)">
        <path d="M54 56 40 28h11l23 28Z" fill="#dfe8f2" />
        <path d="M54 64 40 92h11l23-28Z" fill="#dfe8f2" />
        <rect x="20" y="53" width="80" height="14" rx="7" fill="#fffdf6" />
        <path d="M24 55 18 40h9l11 15Z" fill="#ef6f5e" />
        <circle cx="94" cy="60" r="3.5" fill="#24435a" />
      </g>
    </>,
  ],
  "Stadium Call": () => [
    "#f2a65a",
    <>
      <path
        d="M38 34h-9a11 11 0 0 0 12 16m41-16h9a11 11 0 0 1-12 16"
        stroke="#ffcf4a"
        strokeWidth="6"
        fill="none"
      />
      <path d="M38 26h44v16a22 22 0 0 1-44 0Z" fill="#ffcf4a" />
      <path
        d="m60 32 3.5 7 7.5 1-5.5 5 1.5 7.5-7-3.5-7 3.5 1.5-7.5-5.5-5 7.5-1Z"
        fill="#fff6c8"
      />
      <rect x="55" y="63" width="10" height="13" fill="#e0a92e" />
      <rect x="40" y="76" width="40" height="12" rx="4" fill="#8a5a3b" />
    </>,
  ],
  Windfall: () => [
    "#7cc98a",
    <>
      <path d="M48 34h24l-6 16H54Z" fill="#b58c52" />
      <path d="M42 52c-12 14-12 38 18 40 30-2 30-26 18-40Z" fill="#d6b27a" />
      <rect x="49" y="48" width="22" height="6" rx="3" fill="#8a5a3b" />
      <circle cx="60" cy="72" r="10" fill="#ffd35c" />
      <circle cx="60" cy="72" r="5" fill="#e0a92e" />
      <ellipse cx="94" cy="96" rx="11" ry="5" fill="#e0a92e" />
      <ellipse cx="94" cy="91" rx="11" ry="5" fill="#ffd35c" />
      <ellipse cx="24" cy="96" rx="11" ry="5" fill="#ffd35c" />
    </>,
  ],
  "Parking Fine": () => [
    "#c95a4a",
    <>
      <rect x="40" y="56" width="6" height="48" fill="#6b7a86" />
      <rect x="22" y="20" width="42" height="42" rx="8" fill="#2f6fd0" />
      <text
        x="43"
        y="53"
        textAnchor="middle"
        fontSize="32"
        fontWeight="900"
        fill="#fffdf6"
      >
        P
      </text>
      <g transform="rotate(10 84 72)">
        <rect x="66" y="46" width="36" height="52" rx="4" fill="#fff8e9" />
        <path
          d="M73 58h22M73 68h22M73 78h14"
          stroke="#c9b8a0"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
    </>,
  ],
  Birthday: () => [
    "#f2c94c",
    <>
      <ellipse cx="60" cy="92" rx="40" ry="7" fill="#fffdf6" />
      <rect x="30" y="58" width="60" height="32" rx="6" fill="#8a5a3b" />
      <rect x="30" y="56" width="60" height="12" rx="6" fill="#fff8e9" />
      {[42, 58, 74].map((x) => (
        <g key={x}>
          <rect x={x} y="40" width="5" height="16" rx="2" fill="#ef6f5e" />
          <ellipse cx={x + 2.5} cy="35" rx="3.5" ry="5" fill="#fff6c8" />
        </g>
      ))}
      <circle cx="20" cy="28" r="4" fill="#ef6f5e" />
      <circle cx="100" cy="36" r="4" fill="#3f9fd0" />
      <circle cx="96" cy="16" r="3" fill="#5fae5b" />
    </>,
  ],
  Audit: () => [
    "#e7a04f",
    <>
      <rect x="26" y="20" width="50" height="66" rx="5" fill="#fff8e9" />
      <path
        d="M35 34h32M35 45h32M35 56h20"
        stroke="#c9b8a0"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle
        cx="42"
        cy="72"
        r="8"
        fill="none"
        stroke="#d04a3a"
        strokeWidth="3"
      />
      <path
        d="m90 82 13 13"
        stroke="#24435a"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <circle
        cx="78"
        cy="70"
        r="15"
        fill="#cfe9f5"
        stroke="#24435a"
        strokeWidth="5"
      />
    </>,
  ],
  "Guardian Angel": () => [
    "#b9a6e6",
    <>
      <ellipse
        cx="60"
        cy="26"
        rx="18"
        ry="6"
        fill="none"
        stroke="#ffd35c"
        strokeWidth="5"
      />
      <path
        d="M56 64C44 44 24 42 14 54c10-1 14 5 12 10 8-2 14 4 12 10 8-4 16-4 18-10Z"
        fill="#fffdf6"
      />
      <path
        d="M64 64c12-20 32-22 42-10-10-1-14 5-12 10-8-2-14 4-12 10-8-4-16-4-18-10Z"
        fill="#fffdf6"
      />
      <path
        d="M60 92C42 80 36 70 42 62c5-6 13-5 18 2 5-7 13-8 18-2 6 8 0 18-18 30Z"
        fill="#ef6f5e"
      />
    </>,
  ],
  Coupon: () => [
    "#9b7fd1",
    <g key="coupon" transform="rotate(-12 60 60)">
      <path
        d="M18 38h84v14a8 8 0 0 0 0 16v14H18V68a8 8 0 0 0 0-16Z"
        fill="#fff8e9"
      />
      <path
        d="M40 40v40"
        stroke="#c9b8a0"
        strokeWidth="3"
        strokeDasharray="5 4"
      />
      <text
        x="70"
        y="67"
        textAnchor="middle"
        fontSize="20"
        fontWeight="900"
        fill="#d04a3a"
      >
        -50%
      </text>
    </g>,
  ],
  Earthquake: () => [
    "#e0795a",
    <>
      <rect y="90" width="120" height="30" fill="#8a5a3b" />
      <path
        d="m60 90-7 10 8 7-5 13"
        stroke="#3b2a20"
        strokeWidth="5"
        fill="none"
      />
      <g transform="rotate(-8 54 90)">
        <rect x="30" y="60" width="26" height="30" fill="#fff8e9" />
        <path d="M26 62 56 38v24Z" fill="#d04a3a" />
      </g>
      <g transform="rotate(8 66 90)">
        <rect x="64" y="60" width="26" height="30" fill="#fff8e9" />
        <path d="m64 38 30 24H64Z" fill="#d04a3a" />
      </g>
      <path
        d="m14 48-7 5m6 9H5m102-14 7 5m-6 9h8"
        stroke="#fffdf6"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </>,
  ],
  "Land Swap": () => [
    "#5cc0b5",
    <>
      <House x={14} roof="#ef6f5e" />
      <House x={70} roof="#2f6fd0" />
      <path d="M36 36c10-14 38-14 48 0" {...ARROW} strokeWidth={5} />
      <path d="m86 26-1 11-10-3" {...ARROW} strokeWidth={5} />
      <path d="M84 104c-10 12-38 12-48 0" {...ARROW} strokeWidth={5} />
      <path d="m34 114 1-11 10 3" {...ARROW} strokeWidth={5} />
    </>,
  ],
  Detour: (roll) => [
    "#8fc1e8",
    <>
      <path d="M96 32H28m14-14L28 32l14 14" {...ARROW} />
      <Die value={roll} />
    </>,
  ],
  Contractor: () => [
    "#f2c94c",
    <>
      <rect x="32" y="62" width="44" height="30" fill="#fff8e9" />
      <path
        d="m26 66 28-24 28 24"
        stroke="#d04a3a"
        strokeWidth="7"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      />
      <rect x="48" y="74" width="12" height="18" fill="#24435a" />
      <circle cx="88" cy="38" r="16" fill="#5fae5b" />
      <path d="M88 29v18m-9-9h18" {...ARROW} strokeWidth={5} />
    </>,
  ],
  "Rescue Boat": () => [
    "#5cc0b5",
    <>
      <rect y="84" width="120" height="36" fill="#3f9fd0" />
      <ellipse cx="98" cy="84" rx="20" ry="7" fill="#f1d58a" />
      <path
        d="M98 82c-2-9 0-16 5-22"
        stroke="#8a5a3b"
        strokeWidth="4"
        fill="none"
      />
      <path
        d="M103 58c-7-5-16-3-20 3 8-3 14-2 20-3Zm0 0c6-6 15-5 17 1-6-3-11-2-17-1Z"
        fill="#3e9a55"
      />
      <rect x="20" y="48" width="34" height="22" rx="5" fill="#fffdf6" />
      <rect x="26" y="54" width="9" height="9" fill="#8fd3f4" />
      <rect x="39" y="54" width="9" height="9" fill="#8fd3f4" />
      <path d="M8 70h72l-11 22H19Z" fill="#d04a3a" />
      <circle
        cx="66"
        cy="58"
        r="10"
        fill="none"
        stroke="#fffdf6"
        strokeWidth="6"
      />
      <circle
        cx="66"
        cy="58"
        r="10"
        fill="none"
        stroke="#d04a3a"
        strokeWidth="6"
        strokeDasharray="7.85 7.85"
      />
      <path
        d="M86 100h14M76 110h16"
        stroke="#fffdf6"
        strokeWidth="4"
        strokeLinecap="round"
        opacity=".7"
      />
    </>,
  ],
  Escape: () => [
    "#8fd3f4",
    <>
      <rect y="78" width="120" height="42" fill="#3f9fd0" />
      <ellipse cx="20" cy="80" rx="22" ry="7" fill="#f1d58a" />
      <path
        d="M18 78c-1-10 1-18 6-24"
        stroke="#8a5a3b"
        strokeWidth="4"
        fill="none"
      />
      <path
        d="M24 54c-7-4-15-2-19 3 7-2 13-1 19-3Zm0 0c5-6 14-6 18 0-6-2-12-1-18 0Z"
        fill="#3e9a55"
      />
      <path d="M66 22v52" stroke="#8a5a3b" strokeWidth="4" />
      <path d="M68 24 96 70H68Z" fill="#fffdf6" />
      <path d="M64 30 44 70h20Z" fill="#ef6f5e" />
      <path d="M40 76h56l-8 12H48Z" fill="#8a5a3b" />
      <path
        d="M100 96h12M90 106h14"
        stroke="#fffdf6"
        strokeWidth="4"
        strokeLinecap="round"
        opacity=".7"
      />
    </>,
  ],
  Charity: () => [
    "#f29bb0",
    <>
      <path
        d="M60 70C38 56 30 44 36 34c6-8 18-8 24 2 6-10 18-10 24-2 6 10-2 22-24 36Z"
        fill="#ef4f6a"
      />
      <path
        d="M14 92c10-6 24-6 34-2h22c6 0 6 8 0 8H54l18 2 22-10c6-3 10 3 5 7L76 110H38l-24-6Z"
        fill="#f6c39a"
      />
    </>,
  ],
  Tailwind: (roll) => [
    "#9ad48f",
    <>
      <path d="M24 32h68M78 18l14 14-14 14" {...ARROW} />
      <path
        d="M14 50h14M10 64h10M96 70h14"
        stroke="#fffdf6"
        strokeWidth="4"
        strokeLinecap="round"
        opacity=".7"
      />
      <Die value={roll} />
    </>,
  ],
  "Forced Sale": () => [
    "#e58a4e",
    <>
      <House x={18} roof="#2f6fd0" />
      <path d="m50 52 22-10" stroke="#fffdf6" strokeWidth="2" />
      <g transform="rotate(-20 84 40)">
        <path d="M70 30h26l8 10-8 10H70Z" fill="#ef4f4f" />
        <circle cx="76" cy="40" r="3" fill="#fffdf6" />
      </g>
      <path d="M88 66v28m-10-10 10 10 10-10" {...ARROW} strokeWidth={5} />
    </>,
  ],
  Shield: () => [
    "#5cb4e6",
    <>
      <path
        d="M60 16 94 29v27c0 23-15 40-34 48-19-8-34-25-34-48V29Z"
        fill="#2f6fd0"
      />
      <path
        d="M60 27 84 36v20c0 16-10 29-24 36-14-7-24-20-24-36V36Z"
        fill="#bfe3f7"
      />
      <path d="m47 59 9 9 18-20" {...ARROW} stroke="#2f6fd0" strokeWidth={7} />
    </>,
  ],
  Patron: () => [
    "#9b7fd1",
    <>
      <path d="m36 38 2-22 12 11 10-15 10 15 12-11 2 22Z" fill="#ffcf4a" />
      <rect x="36" y="34" width="48" height="8" rx="3" fill="#e0a92e" />
      <House x={42} roof="#ef6f5e" />
      <path d="M98 94V64m-10 10 10-10 10 10" {...ARROW} strokeWidth={5} />
    </>,
  ],
  "Fan Trip": () => [
    "#c95a4a",
    <>
      <path d="M42 18h36v14a18 18 0 0 1-36 0Z" fill="#ffcf4a" />
      <rect x="56" y="48" width="8" height="8" fill="#e0a92e" />
      <rect x="46" y="55" width="28" height="7" rx="3" fill="#8a5a3b" />
      <g transform="rotate(-18 60 86)">
        <rect x="8" y="76" width="104" height="20" fill="#fffdf6" />
        {[16, 40, 64, 88].map((x) => (
          <rect key={x} x={x} y="76" width="12" height="20" fill="#2f6fd0" />
        ))}
      </g>
    </>,
  ],
  Gift: () => [
    "#d9784f",
    <>
      <path
        d="M60 52c-9-14-26-12-22-2 3 6 14 4 22 2Zm0 0c9-14 26-12 22-2-3 6-14 4-22 2Z"
        fill="#ffcf4a"
      />
      <rect x="28" y="60" width="64" height="40" rx="4" fill="#ef6f5e" />
      <rect x="24" y="52" width="72" height="12" rx="3" fill="#d04a3a" />
      <rect x="56" y="52" width="8" height="48" fill="#ffcf4a" />
      <path d="M34 94V80l10-9 10 9v14Z" fill="#fff8e9" />
    </>,
  ],
  "Roll Again": () => [
    "#7cc98a",
    <>
      <path d="M28 52a34 34 0 0 1 60-20" {...ARROW} />
      <path d="m91 16-2 17-16-4" {...ARROW} />
      <Die value={5} />
    </>,
  ],
  "Power Cut": () => [
    "#2b3a55",
    <>
      <path d="M68 14 36 64h22l-8 42 36-56H64Z" fill="#ffd35c" />
      <circle
        cx="60"
        cy="60"
        r="42"
        fill="none"
        stroke="#ef4f4f"
        strokeWidth="8"
      />
      <path
        d="m31 31 58 58"
        stroke="#ef4f4f"
        strokeWidth="8"
        strokeLinecap="round"
      />
    </>,
  ],
  "Milk Tea Mistake": () => [
    "#d97f5c",
    <>
      <rect x="42" y="34" width="36" height="58" rx="6" fill="#fff5e6" />
      <rect x="40" y="28" width="40" height="8" rx="4" fill="#d04a3a" />
      <path d="M60 12v16" stroke="#24435a" strokeWidth="5" />
      <circle cx="52" cy="76" r="4" fill="#3a261e" />
      <circle cx="62" cy="82" r="4" fill="#3a261e" />
      <circle cx="68" cy="74" r="4" fill="#3a261e" />
    </>,
  ],
  "Unread Terms": () => [
    "#c95c5c",
    <>
      <rect x="30" y="20" width="60" height="80" rx="6" fill="#fffdf6" />
      <path d="M40 38h40M40 52h40M40 66h28" stroke="#6c7a89" strokeWidth="5" />
      <path
        d="M46 82l10 10 20-20"
        stroke="#e04f4f"
        strokeWidth="7"
        fill="none"
      />
    </>,
  ],
  "Wrong Restroom": () => [
    "#4f86b5",
    <>
      <path d="M84 60H32" {...ARROW} />
      <path d="m46 42-18 18 18 18" {...ARROW} />
    </>,
  ],
  "Drunk Home": () => [
    "#7a5ba6",
    <>
      <House x={60} roof="#e85947" />
      <path d="M24 90q18-16 36 0t36 0" {...ARROW} />
    </>,
  ],
  "Wrong Boss Text": () => [
    "#3a4f7a",
    <>
      <rect x="26" y="30" width="68" height="48" rx="10" fill="#fffdf6" />
      <path d="M42 54h36" stroke="#e04f4f" strokeWidth="6" />
      <circle cx="88" cy="30" r="14" fill="#e04f4f" />
    </>,
  ],
  "Dawn Karaoke": () => [
    "#e08a3c",
    <>
      <circle cx="48" cy="62" r="18" fill="#24435a" />
      <path d="M74 44a22 22 0 0 1 0 36M86 34a36 36 0 0 1 0 56" {...ARROW} />
    </>,
  ],
  "Neighbor's Kid": () => [
    "#d4a24c",
    <>
      <circle cx="40" cy="48" r="14" fill="#ffd35c" />
      <circle cx="80" cy="72" r="14" fill="#fffdf6" />
      <path d="M52 54l16 12" {...ARROW} />
    </>,
  ],
  "Water Balloon": () => [
    "#3fa9d6",
    <>
      <circle cx="60" cy="64" r="24" fill="#7ad3f6" />
      <path d="M60 30v10" stroke="#fffdf6" strokeWidth="6" />
    </>,
  ],
  "Cursed Photo": () => [
    "#58875a",
    <>
      <rect x="26" y="32" width="68" height="54" rx="8" fill="#fffdf6" />
      <circle cx="60" cy="59" r="14" fill="#24435a" />
      <circle cx="80" cy="42" r="5" fill="#e85947" />
    </>,
  ],
  "Market Debt Call": () => [
    "#5b9e57",
    <>
      <circle cx="60" cy="60" r="30" fill="#ffd35c" />
      <path d="M60 40v40M48 50h24M48 70h24" stroke="#24435a" strokeWidth="6" />
    </>,
  ],
  "Hood Lottery": () => [
    "#d99b38",
    <>
      <circle cx="44" cy="54" r="16" fill="#ffd35c" />
      <circle cx="76" cy="66" r="16" fill="#ff9f43" />
      <circle cx="60" cy="38" r="14" fill="#fffdf6" />
    </>,
  ],
  "Blackout Hood": () => [
    "#232b3b",
    <>
      <path d="M68 16 38 64h20l-8 40 34-54H64Z" fill="#7f8c9a" />
      <path d="m28 28 64 64" stroke="#ef4f4f" strokeWidth="8" />
    </>,
  ],
  "Mass Move": () => [
    "#4780a8",
    <>
      <path d="M30 44h56m-14-14 14 14-14 14" {...ARROW} />
      <path d="M90 76H34m14-14-14 14 14 14" {...ARROW} />
    </>,
  ],
  "Village Wedding": () => [
    "#c9627d",
    <path
      key="heart"
      d="M60 24c16-14 34 0 34 18 0 22-34 46-34 46S26 64 26 42c0-18 18-32 34-18Z"
      fill="#fffdf6"
    />,
  ],
  "Fake Robin Hood": () => [
    "#4c8c5b",
    <>
      <path d="M30 74l30-42 30 42Z" fill="#ffd35c" />
      <path d="M60 44v24" stroke="#24435a" strokeWidth="6" />
    </>,
  ],
  "Found Wallet": () => [
    "#49a078",
    <>
      <rect x="26" y="38" width="68" height="44" rx="8" fill="#8a5a3b" />
      <rect x="64" y="52" width="32" height="16" rx="4" fill="#ffd35c" />
    </>,
  ],
  "Crush Replied": () => [
    "#e06d88",
    <>
      <rect x="26" y="32" width="68" height="48" rx="10" fill="#fffdf6" />
      <path
        d="M60 44c8-8 18 0 18 9 0 12-18 23-18 23S42 65 42 53c0-9 10-17 18-9Z"
        fill="#e85947"
      />
    </>,
  ],
  "Wedding Crasher": () => [
    "#4aa382",
    <>
      <circle
        cx="48"
        cy="60"
        r="18"
        fill="none"
        stroke="#ffd35c"
        strokeWidth="7"
      />
      <circle
        cx="72"
        cy="60"
        r="18"
        fill="none"
        stroke="#fffdf6"
        strokeWidth="7"
      />
    </>,
  ],
  "Scrap Sale": () => [
    "#68a357",
    <>
      <House x={42} roof="#e85947" />
      <circle cx="84" cy="40" r="14" fill="#ffd35c" />
    </>,
  ],
  "Dog Chase": () => [
    "#4d7b86",
    <>
      <path fill="#703b2d" d="M18 70Q0 4 49 29H71Q120 4 102 70Z" />
      <ellipse cx="60" cy="56" rx="36" ry="35" fill="#ffbb64" />
      <path
        stroke="#462b24"
        strokeWidth="8"
        strokeLinecap="round"
        d="M45 46v4m30-4v4"
      />
      <rect x="53" y="69" width="14" height="22" rx="7" fill="#e94955" />
      <ellipse cx="60" cy="66" rx="11" ry="8" fill="#422820" />
    </>,
  ],
  "Cash on Delivery": () => [
    "#9b4254",
    <>
      <path fill="#edb15f" d="M20 29h80v57H20z" />
      <path fill="#fff2b8" d="M49 29h22v24H49z" />
      <text
        x="60"
        y="76"
        fontSize="22"
        textAnchor="middle"
        fontWeight="900"
        fill="#502817"
      >
        COD
      </text>
    </>,
  ],
  "Raise Road": () => [
    "#293b63",
    <>
      <path stroke="#eef2ff" strokeWidth="7" d="M28 42v48M92 42v48" />
      <path fill="#ffc52d" d="M11 37h98v28H11z" />
      <path
        stroke="#372e32"
        strokeWidth="12"
        d="M36 37L20 65M65 37L49 65M94 37L78 65"
      />
    </>,
  ],
  "Land Tour": () => [
    "#32877a",
    <>
      <path fill="#fff6c8" d="M12 37l32-11 32 11 30-11v55L76 92 44 81 12 92z" />
      <path fill="#ed5246" d="M60 78Q19 26 60 15Q101 26 60 78" />
      <circle cx="60" cy="37" r="9" fill="white" />
    </>,
  ],
  "Film Crew": () => [
    "#8e549f",
    <>
      <rect x="17" y="38" width="65" height="46" fill="#ffe6a5" rx="9" />
      <path fill="#fff" d="M84 50L106 36V86L84 72Z" />
      <path fill="#e25246" d="M41 47l22 14-22 14z" />
    </>,
  ],
  "Brick Delivery": () => [
    "#247f70",
    <>
      <path
        fill="#ffac73"
        stroke="#94492c"
        strokeWidth="3"
        d="M20 55h80v32H20zM40 55V39h40v16M20 71h80M60 55v16M40 71v16M80 71v16"
      />
      <path stroke="#fff5be" strokeWidth="8" d="M86 13v28M72 27h28" />
    </>,
  ],
  "Wrong Address": () => [
    "#5263a5",
    <>
      <path fill="#ffe4ac" d="M15 52h38v35H15zM67 52h38v35H67z" />
      <path fill="#ed6d49" d="M9 53l25-21 25 21zM61 53l25-21 25 21z" />
      <path fill="#ffec80" d="M30 17h44V9l17 13-17 13v-8H30z" />
    </>,
  ],
  "Bubble Tea Roof": () => [
    "#b35069",
    <>
      <path fill="#ffe0a8" d="M36 35h48l-6 55H42z" />
      <path stroke="#fff" strokeWidth="6" d="M62 36l9-26M30 35h60" />
      {[49, 60, 71].map((x) => (
        <circle key={x} cx={x} cy="79" r="5" fill="#633f34" />
      ))}
      <path fill="#ff966d" d="M28 32l32-21 32 21z" />
    </>,
  ],
  "Fortune Teller": () => [
    "#6254a3",
    <>
      <circle cx="60" cy="54" r="24" fill="#9dd6f5" />
      <rect x="40" y="80" width="40" height="12" rx="4" fill="#ffd35c" />
      <Die value={6} />
    </>,
  ],
};

/** Original flat card drawings: one subject, one background, no fine detail. */
export default function CardArt({
  card,
  roll,
  className,
}: {
  card: ChanceCard;
  roll?: number;
  className?: string;
}) {
  const [background, subject] = ART[card](roll);
  return (
    <svg
      className={className}
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="120" height="120" rx="16" fill={background} />
      <circle cx="60" cy="60" r="46" fill="#fffdf6" opacity=".16" />
      {subject}
    </svg>
  );
}
