const CARD_BG = [
  "#e0f2fe",
  "#fce7f3",
  "#fef9c3",
  "#ffedd5",
  "#ede9fe",
  "#dcfce7",
  "#e0e7ff",
  "#ffe4e6",
  "#fef3c7",
  "#dbeafe",
  "#ccfbf1",
  "#f1f5f9",
  "#ffebcf",
  "#e1ebfe",
  "#d2f4f2",
] as const;

export function SkillCardArt({ index }: { index: number }) {
  const bg = CARD_BG[index] ?? "#e0f2fe";
  return (
    <svg
      className="skill-art"
      viewBox="0 0 64 64"
      width="54"
      height="54"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="60" height="60" rx="16" fill={bg} />
      {index === 0 ? (
        // 0: Ba hang xom muon muoi (salt shaker + sneaky hand)
        <>
          <rect
            x="22"
            y="20"
            width="20"
            height="28"
            rx="5"
            fill="#fff"
            stroke="#0284c7"
            strokeWidth="2.5"
          />
          <path d="M24 20Q32 12 40 20Z" fill="#94a3b8" />
          <circle cx="29" cy="17" r="1.3" fill="#fff" />
          <circle cx="32" cy="16" r="1.3" fill="#fff" />
          <circle cx="35" cy="17" r="1.3" fill="#fff" />
          <path d="M25 42v-5l4-2 4 1 6-4v10z" fill="#bae6fd" />
          <path
            d="M32 25v8m-4-4h8m-7-3 6 6m0-6-6 6"
            stroke="#0284c7"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      ) : index === 1 ? (
        // 1: Dam cuoi nguoi yeu cu (pink wedding envelope + heart)
        <>
          <rect x="13" y="20" width="38" height="26" rx="4" fill="#f43f5e" />
          <path
            d="M13 20L32 35L51 20"
            fill="none"
            stroke="#fff1f2"
            strokeWidth="2.5"
          />
          <circle cx="32" cy="34" r="6" fill="#fde047" />
          <path
            d="M29 33A2 2 0 0 1 32 32A2 2 0 0 1 35 33C35 36 32 38 32 38C32 38 29 36 29 33Z"
            fill="#e11d48"
          />
        </>
      ) : index === 2 ? (
        // 2: Trung so doc dac (gia) (lottery ticket + dice 50/50)
        <>
          <rect
            x="12"
            y="22"
            width="40"
            height="22"
            rx="4"
            fill="#eab308"
            stroke="#a16207"
            strokeWidth="2"
          />
          <circle cx="22" cy="33" r="6" fill="#fff" />
          <text
            x="22"
            y="36"
            textAnchor="middle"
            fontSize="8"
            fontWeight="900"
            fill="#16a34a"
          >
            +
          </text>
          <circle cx="42" cy="33" r="6" fill="#fff" />
          <text
            x="42"
            y="36"
            textAnchor="middle"
            fontSize="8"
            fontWeight="900"
            fill="#dc2626"
          >
            -
          </text>
        </>
      ) : index === 3 ? (
        // 3: Shipper bom hang (parcel + COD bomb)
        <>
          <rect x="14" y="24" width="26" height="24" rx="4" fill="#d97706" />
          <path d="M14 24L27 18 40 24 27 30Z" fill="#f59e0b" />
          <circle cx="45" cy="38" r="10" fill="#1e293b" />
          <path
            d="M45 28Q48 22 53 23"
            fill="none"
            stroke="#ef4444"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle cx="53" cy="23" r="2.5" fill="#facc15" />
        </>
      ) : index === 4 ? (
        // 4: Cung co hon (incense bowl + shield)
        <>
          <path d="M18 36H46L42 48H22Z" fill="#7c3aed" />
          <line
            x1="27"
            y1="36"
            x2="25"
            y2="20"
            stroke="#f59e0b"
            strokeWidth="2.5"
          />
          <line
            x1="32"
            y1="36"
            x2="32"
            y2="17"
            stroke="#f59e0b"
            strokeWidth="2.5"
          />
          <line
            x1="37"
            y1="36"
            x2="39"
            y2="20"
            stroke="#f59e0b"
            strokeWidth="2.5"
          />
          <circle cx="25" cy="19" r="2" fill="#ef4444" />
          <circle cx="32" cy="16" r="2" fill="#ef4444" />
          <circle cx="39" cy="19" r="2" fill="#ef4444" />
        </>
      ) : index === 5 ? (
        // 5: Grab di lac (green helmet + wrong-way u-turn arrow)
        <>
          <path d="M16 32A14 14 0 1 1 44 32V38H16Z" fill="#16a34a" />
          <rect x="24" y="25" width="18" height="8" rx="3" fill="#0f172a" />
          <path
            d="M46 44H24L29 39M24 44L29 49"
            fill="none"
            stroke="#dc2626"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : index === 6 ? (
        // 6: Doi dep nham (two mismatched flip-flops + swap arrows)
        <>
          <ellipse
            cx="22"
            cy="34"
            rx="7"
            ry="13"
            fill="#4f46e5"
            transform="rotate(-12 22 34)"
          />
          <ellipse
            cx="42"
            cy="34"
            rx="7"
            ry="13"
            fill="#ec4899"
            transform="rotate(12 42 34)"
          />
          <path
            d="M27 16H37L34 13M37 48H27L30 51"
            fill="none"
            stroke="#1e293b"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </>
      ) : index === 7 ? (
        // 7: Karaoke xom (microphone + loud sound waves + muted house)
        <>
          <circle cx="25" cy="24" r="8" fill="#475569" />
          <rect x="22" y="31" width="6" height="16" rx="2" fill="#1e293b" />
          <path
            d="M37 20Q44 26 37 32M43 16Q52 26 43 36"
            fill="none"
            stroke="#e11d48"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      ) : index === 8 ? (
        // 8: Hang gia (price tag +25%)
        <>
          <path d="M16 26L30 14H48V32L34 46Z" fill="#f59e0b" />
          <circle cx="42" cy="20" r="3" fill="#fff" />
          <text
            x="30"
            y="35"
            textAnchor="middle"
            fontSize="10"
            fontWeight="900"
            fill="#78350f"
          >
            +25%
          </text>
        </>
      ) : index === 9 ? (
        // 9: Me goi ve an com (rice bowl + chopsticks + skip icon)
        <>
          <path d="M16 34H48Q46 49 32 49Q18 49 16 34Z" fill="#2563eb" />
          <path d="M18 34Q32 22 46 34Z" fill="#fff" />
          <line
            x1="28"
            y1="14"
            x2="42"
            y2="27"
            stroke="#92400e"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <line
            x1="34"
            y1="12"
            x2="46"
            y2="25"
            stroke="#92400e"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      ) : index === 10 ? (
        // 10: Xin via (sparkling copy cards)
        <>
          <rect
            x="15"
            y="20"
            width="22"
            height="28"
            rx="4"
            fill="#99f6e4"
            stroke="#0d9488"
            strokeWidth="2"
          />
          <rect
            x="27"
            y="16"
            width="22"
            height="28"
            rx="4"
            fill="#fff"
            stroke="#0f766e"
            strokeWidth="2.5"
          />
          <path
            d="M38 23L40 28L45 30L40 32L38 37L36 32L31 30L36 28Z"
            fill="#eab308"
          />
        </>
      ) : index === 12 ? (
        <>
          <path stroke="#553544" strokeWidth="5" d="M33 24L40 8" />
          <path fill="#db864c" d="M16 20h32l-5 35H21z" />
          <path stroke="#ffffff" strokeWidth="6" d="M13 20h38" />
          {[26, 33, 40].map((x) => (
            <circle key={x} cx={x} cy="46" r="3" fill="#593037" />
          ))}
        </>
      ) : index === 13 ? (
        <>
          <path
            fill="#ffb947"
            stroke="#773e20"
            strokeWidth="2"
            d="M20 35L12 14Q14 6 21 11L31 29L41 10Q50 7 49 16L41 33Q52 33 47 48Q42 59 27 54Q10 49 15 35Z"
          />
          <path
            stroke="#773e20"
            strokeWidth="3"
            fill="none"
            d="M15 35Q29 27 34 39L25 44M40 33L38 40"
          />
        </>
      ) : index === 14 ? (
        <>
          <circle
            cx="27"
            cy="37"
            r="17"
            fill="none"
            stroke="#135869"
            strokeWidth="7"
          />
          <path
            stroke="#df4c2a"
            strokeLinecap="round"
            strokeWidth="5"
            d="M48 33V9M39 18l9-9 9 9"
          />
          <path stroke="#19879d" strokeWidth="3" d="M27 21v32M11 37h32" />
        </>
      ) : (
        // 11: Gia ngheo (empty pocket / patched coin 10k)
        <>
          <circle cx="32" cy="32" r="16" fill="#64748b" />
          <circle cx="32" cy="32" r="12" fill="#e2e8f0" />
          <text
            x="32"
            y="36"
            textAnchor="middle"
            fontSize="10"
            fontWeight="900"
            fill="#1e293b"
          >
            30%
          </text>
        </>
      )}
    </svg>
  );
}
