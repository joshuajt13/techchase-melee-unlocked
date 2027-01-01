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
  { id: 'fox',           name: 'Fox',            shortName: 'Fox',    prefix: 'FOX',    cues: { left: 25, right: 25, inPlace: 24, miss: 25 } },
  { id: 'falco',         name: 'Falco',          shortName: 'Falco',  prefix: 'FALCO',  cues: { left: 23, right: 22, inPlace: 22, miss: 22 } },
  { id: 'marth',         name: 'Marth',          shortName: 'Marth',  prefix: 'MARTH',  cues: { left: 21, right: 21, inPlace: 21, miss: 20 } },
  { id: 'sheik',         name: 'Sheik',          shortName: 'Sheik',  prefix: 'SHEIK',  cues: { left: 21, right: 21, inPlace: 21, miss: 21 } },
  { id: 'captainFalcon', name: 'Capt. Falcon',   shortName: 'Falcon', prefix: 'FALCON', cues: { left: 32, right: 32, inPlace: 31, miss: 31 } },
  { id: 'peach',         name: 'Peach',          shortName: 'Peach',  prefix: 'PEACH',  cues: { left: 17, right: 17, inPlace: 17, miss: 17 } },
  { id: 'jigglypuff',    name: 'Jigglypuff',     shortName: 'Puff',   prefix: 'PUFF',   cues: { left: 27, right: 27, inPlace: 27, miss: 27 } },
  { id: 'iceClimbers',   name: 'Ice Climbers',   shortName: 'ICs',    prefix: 'POPO',   cues: { left: 16, right: 16, inPlace: 16, miss: 16 } },
  { id: 'samus',         name: 'Samus',          shortName: 'Samus',  prefix: 'SAMUS',  cues: { left: 21, right: 22, inPlace: 22, miss: 22 } },
  { id: 'yoshi',         name: 'Yoshi',          shortName: 'Yoshi',  prefix: 'YOSHI',  cues: { left: 25, right: 25, inPlace: 25, miss: 25 } },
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

export function getClipUrl(charId: CharacterId, opt: TechOption): string {
  const c = CHAR_MAP[charId] ?? CHAR_MAP.fox;
  return `./clips/${c.prefix}_${CLIP_SUFFIX[opt]}.mp4`;
}

export function getCueFrame(charId: CharacterId, opt: TechOption): number {
  const c = CHAR_MAP[charId] ?? CHAR_MAP.fox;
  return c.cues[opt];
}

export function getPortraitUrl(charId: CharacterId): string {
  const c = CHAR_MAP[charId] ?? CHAR_MAP.fox;
  return `./portraits/${c.prefix}.png`;
}

export function getStageUrl(charId: CharacterId): string {
  const c = CHAR_MAP[charId] ?? CHAR_MAP.fox;
  return `./stages/${c.prefix}_empty.png`;
}
