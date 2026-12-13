// Your focus buddy: a small character that grows as you unlock achievements, and wears what you've earned.
export type Species = 'fox' | 'owl' | 'sprout';
export type Hat = 'none' | 'cap' | 'beanie' | 'headphones' | 'party' | 'laurel' | 'crown';
export type Neck = 'none' | 'scarf' | 'star' | 'bowtie' | 'medal' | 'cape';
export type Face = 'none' | 'glasses' | 'shades';
export interface Outfit {
  hat: Hat;
  neck: Neck;
  face: Face;
}

export const SPECIES: { id: Species; name: string; stages: string[] }[] = [
  { id: 'fox', name: 'Fox', stages: ['Egg', 'Cub', 'Young fox', 'Explorer', 'Champion', 'Legend'] },
  { id: 'owl', name: 'Owl', stages: ['Egg', 'Owlet', 'Young owl', 'Night scholar', 'Champion', 'Legend'] },
  { id: 'sprout', name: 'Sprout', stages: ['Seed', 'Sprout', 'Seedling', 'Plant', 'In bloom', 'Legend'] },
];

/** Unlocked achievements needed for each stage (about 45 achievements in all). */
export const STAGE_AT = [0, 4, 9, 15, 23, 32];

export function stageFor(unlocked: number): number {
  let s = 0;
  STAGE_AT.forEach((n, i) => unlocked >= n && (s = i));
  return s;
}

/** Wardrobe: each item is earned by one achievement (by its title). */
export const WARDROBE: { slot: keyof Outfit; id: string; name: string; unlock: string }[] = [
  { slot: 'hat', id: 'cap', name: 'Cap', unlock: '25 sessions' },
  { slot: 'hat', id: 'beanie', name: 'Beanie', unlock: 'Daily goal' },
  { slot: 'hat', id: 'headphones', name: 'Headphones', unlock: 'Four-session day' },
  { slot: 'hat', id: 'party', name: 'Party hat', unlock: 'On the podium' },
  { slot: 'hat', id: 'laurel', name: 'Laurel wreath', unlock: 'Monthly challenge' },
  { slot: 'hat', id: 'crown', name: 'Crown', unlock: 'Day winner' },
  { slot: 'neck', id: 'scarf', name: 'Scarf', unlock: '250 sessions' },
  { slot: 'neck', id: 'star', name: 'Star badge', unlock: 'Weekly goal' },
  { slot: 'neck', id: 'bowtie', name: 'Bow tie', unlock: 'Week podium' },
  { slot: 'neck', id: 'medal', name: 'Gold medal', unlock: 'Week winner' },
  { slot: 'neck', id: 'cape', name: 'Cape', unlock: 'Month winner' },
  { slot: 'face', id: 'glasses', name: 'Glasses', unlock: '1,000 sessions' },
  { slot: 'face', id: 'shades', name: 'Sunglasses', unlock: 'Back to back' },
];

const GOLD = '#f2b81c';
const SCALE = [0, 0.74, 0.84, 0.92, 1, 1];

interface Anchors {
  hatY: number;
  eyeY: number;
  eyeDX: number;
  eyeR: number;
  neckY: number;
}

function anchors(species: Species, stage: number): Anchors {
  if (species === 'owl') return { hatY: 66, eyeY: 98, eyeDX: 18, eyeR: 19, neckY: 118 };
  if (species === 'sprout') return { hatY: stage >= 4 ? 32 : stage >= 3 ? 48 : 66, eyeY: 158, eyeDX: 12, eyeR: 7, neckY: 128 };
  return { hatY: 58, eyeY: 90, eyeDX: 13, eyeR: 9, neckY: 122 };
}

function Egg({ species }: { species: Species | null }) {
  const spot = species === 'fox' ? '#f08a3c' : species === 'owl' ? '#a77b55' : species === 'sprout' ? '#53b35f' : '#c9b79a';
  return (
    <g>
      <ellipse cx="100" cy="126" rx="42" ry="54" fill="#fbf3e4" stroke="#121212" stroke-width="3" />
      <circle cx="84" cy="110" r="7" fill={spot} />
      <circle cx="112" cy="96" r="5" fill={spot} />
      <circle cx="114" cy="140" r="8" fill={spot} />
      <circle cx="88" cy="150" r="4" fill={spot} />
      {!species && (
        <text x="100" y="138" text-anchor="middle" font-size="34" font-weight="800" fill="#121212" font-family="Archivo Variable, sans-serif">
          ?
        </text>
      )}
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
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <ellipse cx="100" cy="42" rx="7" ry="11" fill="#ff8d57" transform={`rotate(${a} 100 58)`} />
          ))}
          <circle cx="100" cy="58" r="8" fill={GOLD} />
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

function Cape({ y }: { y: number }) {
  return <path d={`M74 ${y} C 58 ${y + 30} 56 160 64 182 L136 182 C 144 160 142 ${y + 30} 126 ${y} Z`} fill="#7b2cbf" stroke="#121212" stroke-width="3" stroke-linejoin="round" />;
}

function HatPart({ kind, a }: { kind: Hat; a: Anchors }) {
  const y = a.hatY;
  if (kind === 'cap')
    return (
      <g>
        <path d={`M72 ${y + 6} C 74 ${y - 24} 126 ${y - 24} 128 ${y + 6} Z`} fill="#2a6fdb" />
        <path d={`M120 ${y + 1} L150 ${y + 6} L124 ${y + 10} Z`} fill="#1d4fa3" />
        <circle cx="100" cy={y - 16} r="3" fill="#fff" />
      </g>
    );
  if (kind === 'party')
    return (
      <g>
        <path d={`M84 ${y + 6} L100 ${y - 34} L116 ${y + 6} Z`} fill="#ff8d57" />
        <path d={`M89 ${y - 6} L110 ${y - 2} M94 ${y - 20} L106 ${y - 17}`} stroke="#fff" stroke-width="3" fill="none" />
        <circle cx="100" cy={y - 37} r="5" fill={GOLD} />
      </g>
    );
  if (kind === 'beanie')
    return (
      <g>
        <path d={`M70 ${y + 8} C 70 ${y - 28} 130 ${y - 28} 130 ${y + 8} Z`} fill="#2f8f6b" />
        <rect x="68" y={y + 2} width="64" height="10" rx="4" fill="#24704f" />
        <circle cx="100" cy={y - 22} r="7" fill="#fff6ea" />
      </g>
    );
  if (kind === 'laurel')
    return (
      <g fill="#53b35f">
        {[0, 1, 2, 3].map((i) => (
          <>
            <ellipse cx={78 + i * 4} cy={y + 2 - i * 7} rx="5" ry="9" transform={`rotate(${-50 + i * 12} ${78 + i * 4} ${y + 2 - i * 7})`} />
            <ellipse cx={122 - i * 4} cy={y + 2 - i * 7} rx="5" ry="9" transform={`rotate(${50 - i * 12} ${122 - i * 4} ${y + 2 - i * 7})`} />
          </>
        ))}
      </g>
    );
  if (kind === 'crown') return <path d={`M78 ${y + 6} L82 ${y - 14} L92 ${y - 2} L100 ${y - 20} L108 ${y - 2} L118 ${y - 14} L122 ${y + 6} Z`} fill={GOLD} />;
  if (kind === 'headphones')
    return (
      <g>
        <path d={`M66 ${a.eyeY + 4} C 64 ${y - 30} 136 ${y - 30} 134 ${a.eyeY + 4}`} fill="none" stroke="#121212" stroke-width="7" />
        <rect x="56" y={a.eyeY - 8} width="16" height="24" rx="6" fill="#2b2b2e" />
        <rect x="128" y={a.eyeY - 8} width="16" height="24" rx="6" fill="#2b2b2e" />
      </g>
    );
  return null;
}

function NeckPart({ kind, y }: { kind: Neck; y: number }) {
  if (kind === 'scarf')
    return <path d={`M72 ${y} C 88 ${y + 10} 112 ${y + 10} 128 ${y} L128 ${y + 9} C 112 ${y + 19} 88 ${y + 19} 72 ${y + 9} Z`} fill="#e0472b" />;
  if (kind === 'star')
    return (
      <path
        d={`M100 ${y + 4} l4 9 l10 1 l-7.5 6.5 l2.5 10 l-9 -5.5 l-9 5.5 l2.5 -10 l-7.5 -6.5 l10 -1 Z`}
        fill="#f2b81c"
      />
    );
  if (kind === 'bowtie')
    return (
      <g>
        <path d={`M100 ${y + 7} L84 ${y - 1} L84 ${y + 15} Z M100 ${y + 7} L116 ${y - 1} L116 ${y + 15} Z`} fill="#e0472b" />
        <circle cx="100" cy={y + 7} r="4" fill="#b8321c" />
      </g>
    );
  if (kind === 'medal')
    return (
      <g>
        <path d={`M90 ${y} L100 ${y + 18} L110 ${y}`} fill="none" stroke="#2a6fdb" stroke-width="5" />
        <circle cx="100" cy={y + 26} r="9" fill={GOLD} />
      </g>
    );
  return null;
}

function FacePart({ kind, a }: { kind: Face; a: Anchors }) {
  if (kind === 'none') return null;
  const dark = kind === 'shades';
  return (
    <g>
      <circle cx={100 - a.eyeDX} cy={a.eyeY} r={a.eyeR} fill={dark ? '#121212' : 'rgba(255,255,255,0.18)'} />
      <circle cx={100 + a.eyeDX} cy={a.eyeY} r={a.eyeR} fill={dark ? '#121212' : 'rgba(255,255,255,0.18)'} />
      <path d={`M${100 - a.eyeDX + a.eyeR} ${a.eyeY} L${100 + a.eyeDX - a.eyeR} ${a.eyeY}`} fill="none" />
    </g>
  );
}

const NO_OUTFIT: Outfit = { hat: 'none', neck: 'none', face: 'none' };

/** species null = an egg that hasn't been given a buddy yet. */
export function Pet({ species, stage, outfit = NO_OUTFIT, size = 160 }: { species: Species | null; stage: number; outfit?: Outfit; size?: number }) {
  if (!species)
    return (
      <svg width={size} height={size} viewBox="0 0 200 200" role="img" aria-label="An egg waiting to hatch">
        <ellipse cx="100" cy="186" rx="52" ry="7" fill="rgba(0,0,0,0.12)" />
        <Egg species={null} />
      </svg>
    );
  const s = SCALE[stage] || 0.5;
  const a = anchors(species, stage);
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" role="img" aria-label={`${SPECIES.find((x) => x.id === species)?.name}, stage ${stage + 1}`}>
      <ellipse cx="100" cy="186" rx="52" ry="7" fill="rgba(0,0,0,0.12)" />
      {stage === 0 ? (
        <Egg species={species} />
      ) : (
        <g transform={`translate(100 186) scale(${s}) translate(-100 -186)`}>
          {outfit.neck === 'cape' && species !== 'sprout' && <Cape y={a.neckY} />}
          {species === 'fox' && <Fox />}
          {species === 'owl' && <Owl />}
          {species === 'sprout' && <Sprout stage={stage} />}
          <g stroke="#121212" stroke-width="3" stroke-linejoin="round">
            <NeckPart kind={outfit.neck} y={a.neckY} />
            <FacePart kind={outfit.face} a={a} />
            <HatPart kind={outfit.hat} a={a} />
          </g>
        </g>
      )}
      {stage >= 5 && (
        <g stroke="#121212" stroke-width="2" stroke-linejoin="round" fill={GOLD}>
          <path d="M34 60 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 Z" />
          <path d="M164 40 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 Z" />
          <path d="M160 120 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 Z" />
        </g>
      )}
    </svg>
  );
}
