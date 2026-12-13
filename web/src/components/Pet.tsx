// Your focus buddy: a small character that grows as you unlock achievements. Drawn here as SVG.
export type Species = 'fox' | 'owl' | 'sprout';

export const SPECIES: { id: Species; name: string; stages: string[] }[] = [
  { id: 'fox', name: 'Fox', stages: ['Egg', 'Cub', 'Young fox', 'Explorer', 'Champion', 'Legend'] },
  { id: 'owl', name: 'Owl', stages: ['Egg', 'Owlet', 'Young owl', 'Night scholar', 'Champion', 'Legend'] },
  { id: 'sprout', name: 'Sprout', stages: ['Seed', 'Sprout', 'Seedling', 'Plant', 'In bloom', 'Legend'] },
];

/** Unlocked achievements needed for each stage. */
export const STAGE_AT = [0, 3, 6, 10, 15, 21];

export function stageFor(unlocked: number): number {
  let s = 0;
  STAGE_AT.forEach((n, i) => unlocked >= n && (s = i));
  return s;
}

const GOLD = '#f2b81c';
const SCALE = [0, 0.74, 0.84, 0.92, 1, 1];

function Egg({ species }: { species: Species }) {
  const spot = species === 'fox' ? '#f08a3c' : '#a77b55';
  return (
    <g>
      <ellipse cx="100" cy="126" rx="42" ry="54" fill="#fbf3e4" stroke="#121212" stroke-width="3" />
      <circle cx="84" cy="110" r="7" fill={spot} />
      <circle cx="112" cy="96" r="5" fill={spot} />
      <circle cx="114" cy="140" r="8" fill={spot} />
      <circle cx="88" cy="150" r="4" fill={spot} />
    </g>
  );
}

function Fox() {
  return (
    <g stroke="#121212" stroke-width="3" stroke-linejoin="round">
      <path d="M132 150 C 172 150 178 104 160 92 C 170 120 150 138 128 136 Z" fill="#f08a3c" />
      <path d="M160 92 C 166 100 168 108 166 114 C 160 110 156 104 160 92 Z" fill="#fff6ea" />
      <ellipse cx="100" cy="142" rx="38" ry="34" fill="#f08a3c" />
      <ellipse cx="100" cy="150" rx="22" ry="20" fill="#fff6ea" stroke="none" />
      <path d="M68 74 L74 38 L94 62 Z" fill="#f08a3c" />
      <path d="M132 74 L126 38 L106 62 Z" fill="#f08a3c" />
      <path d="M74 66 L77 48 L87 60 Z" fill="#7a3510" stroke="none" />
      <path d="M126 66 L123 48 L113 60 Z" fill="#7a3510" stroke="none" />
      <circle cx="100" cy="92" r="36" fill="#f08a3c" />
      <path d="M66 98 C 76 120 92 122 100 112 C 108 122 124 120 134 98 C 120 108 110 104 100 104 C 90 104 80 108 66 98 Z" fill="#fff6ea" stroke="none" />
      <circle cx="87" cy="90" r="4.5" fill="#121212" stroke="none" />
      <circle cx="113" cy="90" r="4.5" fill="#121212" stroke="none" />
      <circle cx="88.5" cy="88.5" r="1.4" fill="#fff" stroke="none" />
      <circle cx="114.5" cy="88.5" r="1.4" fill="#fff" stroke="none" />
      <circle cx="100" cy="104" r="4" fill="#121212" stroke="none" />
      <ellipse cx="84" cy="176" rx="10" ry="5" fill="#3b2418" />
      <ellipse cx="116" cy="176" rx="10" ry="5" fill="#3b2418" />
    </g>
  );
}

function Owl() {
  return (
    <g stroke="#121212" stroke-width="3" stroke-linejoin="round">
      <path d="M62 66 L70 38 L86 56 Z" fill="#8b5e3c" />
      <path d="M138 66 L130 38 L114 56 Z" fill="#8b5e3c" />
      <ellipse cx="100" cy="122" rx="48" ry="58" fill="#8b5e3c" />
      <ellipse cx="58" cy="132" rx="12" ry="28" fill="#6f4a2f" transform="rotate(12 58 132)" />
      <ellipse cx="142" cy="132" rx="12" ry="28" fill="#6f4a2f" transform="rotate(-12 142 132)" />
      <ellipse cx="100" cy="142" rx="30" ry="34" fill="#ecd7bc" stroke="none" />
      <path d="M88 136 l6 6 l6 -6 M100 136 l6 6 l6 -6 M94 150 l6 6 l6 -6" fill="none" stroke="#b08a63" stroke-width="2.5" />
      <circle cx="82" cy="98" r="17" fill="#fff" />
      <circle cx="118" cy="98" r="17" fill="#fff" />
      <circle cx="84" cy="100" r="7.5" fill="#121212" stroke="none" />
      <circle cx="116" cy="100" r="7.5" fill="#121212" stroke="none" />
      <circle cx="86.5" cy="97.5" r="2.2" fill="#fff" stroke="none" />
      <circle cx="118.5" cy="97.5" r="2.2" fill="#fff" stroke="none" />
      <path d="M93 114 L107 114 L100 126 Z" fill="#f2a541" />
      <path d="M84 180 l-4 -6 M88 180 v-7 M92 180 l4 -6 M108 180 l-4 -6 M112 180 v-7 M116 180 l4 -6" stroke="#f2a541" stroke-width="3" fill="none" stroke-linecap="round" />
    </g>
  );
}

function Sprout({ stage }: { stage: number }) {
  return (
    <g stroke="#121212" stroke-width="3" stroke-linejoin="round">
      <path d="M100 132 C 100 112 100 92 100 70" fill="none" stroke="#2f7d3a" stroke-width="5" stroke-linecap="round" />
      <path d="M100 104 C 80 104 66 92 64 78 C 84 76 98 88 100 104 Z" fill="#53b35f" />
      <path d="M100 96 C 120 96 134 84 136 70 C 116 68 102 80 100 96 Z" fill="#53b35f" />
      {stage >= 3 && <path d="M100 82 C 86 78 80 64 82 54 C 96 58 102 70 100 82 Z" fill="#6cc777" />}
      {stage >= 3 && <path d="M100 76 C 114 72 120 58 118 48 C 104 52 98 64 100 76 Z" fill="#6cc777" />}
      {stage >= 4 && (
        <g>
          <circle cx="100" cy="58" r="9" fill="#f2b81c" />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <ellipse cx="100" cy="42" rx="7" ry="11" fill="#ff8d57" transform={`rotate(${a} 100 58)`} />
          ))}
          <circle cx="100" cy="58" r="8" fill="#f2b81c" />
        </g>
      )}
      <rect x="60" y="128" width="80" height="14" rx="4" fill="#d9774a" />
      <path d="M66 142 L134 142 L126 184 L74 184 Z" fill="#c86b3c" />
      <circle cx="88" cy="158" r="3.5" fill="#121212" stroke="none" />
      <circle cx="112" cy="158" r="3.5" fill="#121212" stroke="none" />
      <path d="M92 168 C 96 173 104 173 108 168" fill="none" stroke-width="2.5" stroke-linecap="round" />
    </g>
  );
}

function Extras({ stage, species }: { stage: number; species: Species }) {
  const neckY = species === 'owl' ? 118 : species === 'fox' ? 122 : 0;
  return (
    <g stroke="#121212" stroke-width="3" stroke-linejoin="round">
      {stage >= 3 && species !== 'sprout' && <path d={`M72 ${neckY} C 88 ${neckY + 10} 112 ${neckY + 10} 128 ${neckY} L128 ${neckY + 9} C 112 ${neckY + 19} 88 ${neckY + 19} 72 ${neckY + 9} Z`} fill="#e0472b" />}
      {stage >= 4 && species !== 'sprout' && (
        <g>
          <path d={`M100 ${neckY + 14} L94 ${neckY + 26} M100 ${neckY + 14} L106 ${neckY + 26}`} stroke="#2a6fdb" stroke-width="4" />
          <circle cx="100" cy={neckY + 32} r="8" fill={GOLD} />
        </g>
      )}
      {stage >= 5 && (
        <g>
          <path d={species === 'sprout' ? 'M84 30 L88 16 L96 26 L100 12 L104 26 L112 16 L116 30 Z' : 'M80 60 L84 42 L93 54 L100 38 L107 54 L116 42 L120 60 Z'} fill={GOLD} />
          <path d="M40 60 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 Z" fill={GOLD} stroke-width="2" />
          <path d="M160 40 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 Z" fill={GOLD} stroke-width="2" />
        </g>
      )}
    </g>
  );
}

export function Pet({ species, stage, size = 160 }: { species: Species; stage: number; size?: number }) {
  const s = SCALE[stage] ?? 1;
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" role="img" aria-label={`${SPECIES.find((x) => x.id === species)?.name}, stage ${stage + 1}`}>
      <ellipse cx="100" cy="186" rx="52" ry="7" fill="rgba(0,0,0,0.12)" />
      {stage === 0 && species !== 'sprout' ? (
        <Egg species={species} />
      ) : (
        <g transform={`translate(100 186) scale(${species === 'sprout' && stage === 0 ? 0.5 : s || 0.5}) translate(-100 -186)`}>
          {species === 'fox' && <Fox />}
          {species === 'owl' && <Owl />}
          {species === 'sprout' && <Sprout stage={stage} />}
          <Extras stage={stage} species={species} />
        </g>
      )}
    </svg>
  );
}
