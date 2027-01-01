export type TechOption = 'left' | 'right' | 'inPlace' | 'miss';

export type CharacterId =
  | 'fox'
  | 'falco'
  | 'marth'
  | 'sheik'
  | 'captainFalcon'
  | 'peach'
  | 'jigglypuff'
  | 'iceClimbers'
  | 'samus'
  | 'yoshi';

export interface CharacterDef {
  id: CharacterId;
  name: string;
  shortName: string;
  prefix: string;
  /** Exact 60fps clip frame where the tech animation cue starts. */
  cues: Record<TechOption, number>;
}

export const TECH_OPTIONS: TechOption[] = ['left', 'right', 'inPlace', 'miss'];

export const TECH_LABELS: Record<TechOption, string> = {
  left: 'Tech Left',
  right: 'Tech Right',
  inPlace: 'Tech In Place',
  miss: 'Missed Tech',
};

export const TECH_SHORT: Record<TechOption, string> = {
  left: 'LEFT',
  right: 'RIGHT',
  inPlace: 'IN PLACE',
  miss: 'MISS TECH',
};

export const CHARACTERS: CharacterDef[] = [
  { id: 'fox',           name: 'Fox',            shortName: 'Fox',    prefix: 'FOX',    cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
  { id: 'falco',         name: 'Falco',          shortName: 'Falco',  prefix: 'FALCO',  cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
  { id: 'marth',         name: 'Marth',          shortName: 'Marth',  prefix: 'MARTH',  cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
  { id: 'sheik',         name: 'Sheik',          shortName: 'Sheik',  prefix: 'SHEIK',  cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
  { id: 'captainFalcon', name: 'Capt. Falcon',   shortName: 'Falcon', prefix: 'FALCON', cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
  { id: 'peach',         name: 'Peach',          shortName: 'Peach',  prefix: 'PEACH',  cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
  { id: 'jigglypuff',    name: 'Jigglypuff',     shortName: 'Puff',   prefix: 'PUFF',   cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
  { id: 'iceClimbers',   name: 'Ice Climbers',   shortName: 'ICs',    prefix: 'POPO',   cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
  { id: 'samus',         name: 'Samus',          shortName: 'Samus',  prefix: 'SAMUS',  cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
  { id: 'yoshi',         name: 'Yoshi',          shortName: 'Yoshi',  prefix: 'YOSHI',  cues: { left: 20, right: 20, inPlace: 20, miss: 20 } },
];

export const CHAR_MAP: Record<CharacterId, CharacterDef> = Object.fromEntries(
  CHARACTERS.map((c) => [c.id, c])
) as Record<CharacterId, CharacterDef>;

const CLIP_SUFFIX: Record<TechOption, string> = {
  left: 'LEFT',
  right: 'RIGHT',
  inPlace: 'INPLACE',
  miss: 'MISTECH',
};

export const BUILD_LABEL = 'v6 · All 10 @ 4x Ultra HD';
const ASSET_VERSION = 'v6';

export function getClipUrl(charId: CharacterId, opt: TechOption): string {
  const c = CHAR_MAP[charId] ?? CHAR_MAP.fox;
  return `./clips/${c.prefix}_${CLIP_SUFFIX[opt]}.mp4?v=${ASSET_VERSION}`;
}

export function getCueFrame(charId: CharacterId, opt: TechOption): number {
  const c = CHAR_MAP[charId] ?? CHAR_MAP.fox;
  return c.cues[opt];
}

export function getPortraitUrl(charId: CharacterId): string {
  const c = CHAR_MAP[charId] ?? CHAR_MAP.fox;
  return `./portraits/${c.prefix}.png?v=${ASSET_VERSION}`;
}

export function getStageUrl(charId: CharacterId): string {
  const c = CHAR_MAP[charId] ?? CHAR_MAP.fox;
  return `./stages/${c.prefix}_empty.png?v=${ASSET_VERSION}`;
}
