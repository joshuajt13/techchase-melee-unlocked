import type { CharacterId, TechOption } from './data/characters';

export type RoundOutcome = 'godlike' | 'hit' | 'late' | 'wrong' | 'early' | 'timeout';

export interface TrialRecord {
  id: number;
  charId: CharacterId;
  expected: TechOption;
  chosen: TechOption | null;
  reactionFrames: number | null;
  reactionMs: number | null;
  outcome: RoundOutcome;
}

export type PaceMode = 'fast' | 'normal' | 'manual';
export type ButtonLayout = 'grid' | 'cross';

export interface TrainerSettings {
  selectedChar: CharacterId | 'mix';
  weights: Record<TechOption, number>;
  speed: number;               // 1, 5/6, 2/3, 1/2
  targetFrames: number;        // cutoff for Tech Rolls Left/Right (default 24f = 400ms)
  targetInPlaceFrames: number; // cutoff for Tech In Place (default 19f = 317ms)
  targetMissFrames: number;    // cutoff for Missed Tech (default 26f = 433ms; ~22f optimal)
  buttonLayout: ButtonLayout;  // 'grid' (default 2x2) or 'cross' (classic Melee pill cross)
  pace: PaceMode;              // auto-advance speed
  soundOn: boolean;
  hapticsOn: boolean;
  showFrameOsd: boolean;
  flashCue: boolean;           // subtle visual pulse at cue frame (optional training wheel)
}

export const DEFAULT_SETTINGS: TrainerSettings = {
  selectedChar: 'fox',
  weights: { left: 25, right: 25, inPlace: 25, miss: 25 },
  speed: 1,
  targetFrames: 24,
  targetInPlaceFrames: 19,
  targetMissFrames: 26,
  buttonLayout: 'grid',
  pace: 'fast',
  soundOn: true,
  hapticsOn: true,
  showFrameOsd: true,
  flashCue: false,
};
