import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILD_LABEL,
  CHAR_MAP,
  CHARACTERS,
  TECH_LABELS,
  TECH_OPTIONS,
  TECH_SHORT,
  getClipUrl,
  getCueFrame,
  getPortraitUrl,
  getStageUrl,
  type CharacterId,
  type TechOption,
} from './data/characters';
import { playEarlySfx, playHitSfx, playMissSfx, playTickSfx, unlockAudio } from './audio/sfx';
import {
  DEFAULT_SETTINGS,
  type RoundOutcome,
  type TrainerSettings,
  type TrialRecord,
} from './types';

type RoundPhase = 'idle' | 'waiting' | 'active' | 'feedback';
type SheetTab = 'chars' | 'settings' | 'stats' | null;

const SETTINGS_KEY = 'techchase_mobile_settings_v1';
const MISS_CUTOFF_MIGRATED_KEY = 'techchase_mobile_miss_cutoff_v6';

function loadSettings(): TrainerSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const merged: TrainerSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    if (!localStorage.getItem(MISS_CUTOFF_MIGRATED_KEY)) {
      if (merged.targetMissFrames === 20) {
        merged.targetMissFrames = DEFAULT_SETTINGS.targetMissFrames;
      }
      localStorage.setItem(MISS_CUTOFF_MIGRATED_KEY, '1');
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function pickWeightedOption(weights: Record<TechOption, number>): TechOption {
  const entries = TECH_OPTIONS.map((opt) => ({ opt, w: Math.max(0, weights[opt] ?? 0) }));
  const total = entries.reduce((sum, e) => sum + e.w, 0);
  if (total <= 0) return TECH_OPTIONS[Math.floor(Math.random() * TECH_OPTIONS.length)];
  let r = Math.random() * total;
  for (const e of entries) {
    r -= e.w;
    if (r <= 0) return e.opt;
  }
  return entries[entries.length - 1].opt;
}

function pickCharacter(selected: CharacterId | 'mix'): CharacterId {
  if (selected !== 'mix') return selected;
  return CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id;
}

function gradeLabel(outcome: RoundOutcome): string {
  switch (outcome) {
    case 'godlike': return 'GODLIKE';
    case 'hit': return 'CLEAN';
    case 'late': return 'LATE';
    case 'wrong': return 'WRONG';
    case 'early': return 'TOO EARLY';
    case 'timeout': return 'TIMEOUT';
  }
}

export default function App() {
  const [settings, setSettings] = useState<TrainerSettings>(loadSettings);
  const [phase, setPhase] = useState<RoundPhase>('idle');
  const [running, setRunning] = useState(false);
  const [sheet, setSheet] = useState<SheetTab>(null);

  const [roundChar, setRoundChar] = useState<CharacterId>(
    settings.selectedChar === 'mix' ? 'fox' : settings.selectedChar
  );
  const [roundOpt, setRoundOpt] = useState<TechOption>('inPlace');
  const [videoVisible, setVideoVisible] = useState(false);
  const [cueFlashed, setCueFlashed] = useState(false);
  const [pressedOpt, setPressedOpt] = useState<TechOption | null>(null);
  const [lastTrial, setLastTrial] = useState<TrialRecord | null>(null);
  const [history, setHistory] = useState<TrialRecord[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const phaseRef = useRef<RoundPhase>('idle');
  const roundCharRef = useRef<CharacterId>(roundChar);
  const roundOptRef = useRef<TechOption>('inPlace');
  const cueFrameRef = useRef<number>(24);
  const playStartPerfRef = useRef<number>(0);
  const lastMediaTimeRef = useRef<number>(0);
  const timersRef = useRef<number[]>([]);
  const trialIdRef = useRef<number>(1);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const runningRef = useRef<boolean>(false);

  phaseRef.current = phase;
  roundCharRef.current = roundChar;
  roundOptRef.current = roundOpt;
  runningRef.current = running;

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const vibrate = useCallback(
    (pattern: number | number[]) => {
      if (settings.hapticsOn && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(pattern);
        } catch {
          // ignore
        }
      }
    },
    [settings.hapticsOn]
  );

  // Preload all 4 clips for the active single character so transitions are instant on mobile.
  const preloadUrls = useMemo(() => {
    if (settings.selectedChar === 'mix') return [];
    return TECH_OPTIONS.map((opt) => getClipUrl(settings.selectedChar as CharacterId, opt));
  }, [settings.selectedChar]);

  const finishRound = useCallback(
    (chosen: TechOption | null, outcome: RoundOutcome, reactionFrames: number | null, reactionMs: number | null) => {
      clearTimers();
      setPhase('feedback');
      phaseRef.current = 'feedback';

      const rec: TrialRecord = {
        id: trialIdRef.current++,
        charId: roundCharRef.current,
        expected: roundOptRef.current,
        chosen,
        reactionFrames,
        reactionMs,
        outcome,
      };
      setLastTrial(rec);
      setHistory((prev) => [rec, ...prev].slice(0, 120));

      if (settings.soundOn) {
        if (outcome === 'godlike' || outcome === 'hit') playHitSfx(outcome === 'godlike');
        else if (outcome === 'early') playEarlySfx();
        else playMissSfx();
      }
      if (outcome === 'godlike' || outcome === 'hit') vibrate(16);
      else vibrate([24, 30, 24]);

      if (runningRef.current && settings.pace !== 'manual') {
        const delayMs = settings.pace === 'fast' ? 680 : 1150;
        const tid = window.setTimeout(() => {
          if (runningRef.current) {
            startNextRoundRef.current();
          }
        }, delayMs);
        timersRef.current.push(tid);
      }
    },
    [clearTimers, settings.pace, settings.soundOn, vibrate]
  );

  const startNextRound = useCallback(() => {
    clearTimers();
    const charId = pickCharacter(settings.selectedChar);
    const opt = pickWeightedOption(settings.weights);
    const cueFrame = getCueFrame(charId, opt);
    const url = getClipUrl(charId, opt);

    setRoundChar(charId);
    setRoundOpt(opt);
    roundCharRef.current = charId;
    roundOptRef.current = opt;
    cueFrameRef.current = cueFrame;
    setPressedOpt(null);
    setCueFlashed(false);
    setVideoVisible(false);
    setPhase('waiting');
    phaseRef.current = 'waiting';

    const v = videoRef.current;
    if (v) {
      v.pause();
      if (v.getAttribute('data-src') !== url) {
        v.src = url;
        v.setAttribute('data-src', url);
        v.load();
      } else {
        v.currentTime = 0;
      }
      v.playbackRate = settings.speed;
    }

    // Randomized pre-delay (320ms..820ms) so the player reacts to the animation, not a metronome.
    const preDelay = 320 + Math.floor(Math.random() * 500);
    const tid = window.setTimeout(() => {
      if (!runningRef.current) return;
      const vid = videoRef.current;
      if (!vid) return;
      vid.currentTime = 0;
      vid.playbackRate = settings.speed;
      lastMediaTimeRef.current = 0;
      playStartPerfRef.current = performance.now();
      setVideoVisible(true);
      setPhase('active');
      phaseRef.current = 'active';
      if (settings.soundOn) playTickSfx();

      const playPromise = vid.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Mobile autoplay fallback: keep going cleanly
        });
      }

      // Optional visual cue flash right on the cue frame
      if (settings.flashCue) {
        const cueMs = (cueFrame / 60) * 1000 / settings.speed;
        const fid = window.setTimeout(() => {
          if (phaseRef.current === 'active') setCueFlashed(true);
        }, Math.max(0, cueMs));
        timersRef.current.push(fid);
      }

      // Timeout after cue + 1350ms
      const timeoutMs = ((cueFrame / 60) * 1000 + 1350) / settings.speed;
      const toid = window.setTimeout(() => {
        if (phaseRef.current === 'active') {
          finishRound(null, 'timeout', null, null);
        }
      }, timeoutMs);
      timersRef.current.push(toid);
    }, preDelay);

    timersRef.current.push(tid);
  }, [clearTimers, finishRound, settings.flashCue, settings.selectedChar, settings.soundOn, settings.speed, settings.weights]);

  const startNextRoundRef = useRef(startNextRound);
  startNextRoundRef.current = startNextRound;

  // Track exact video frame time via requestVideoFrameCallback when supported
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let rafHandle = 0;
    const anyV = v as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    };
    if (typeof anyV.requestVideoFrameCallback === 'function') {
      const onFrame = (_now: number, meta: { mediaTime: number }) => {
        lastMediaTimeRef.current = meta.mediaTime;
        rafHandle = anyV.requestVideoFrameCallback!(onFrame);
      };
      rafHandle = anyV.requestVideoFrameCallback(onFrame);
      return () => {
        if (typeof anyV.cancelVideoFrameCallback === 'function') {
          anyV.cancelVideoFrameCallback(rafHandle);
        }
      };
    }
  }, []);

  const handleStartTraining = useCallback(() => {
    unlockAudio();
    // Prime video playback on user gesture for iOS Safari / Android Chrome
    const v = videoRef.current;
    if (v) {
      v.muted = true;
      v.playsInline = true;
    }
    setRunning(true);
    runningRef.current = true;
    startNextRound();
  }, [startNextRound]);

  const handleTogglePause = useCallback(() => {
    if (runningRef.current) {
      clearTimers();
      videoRef.current?.pause();
      setRunning(false);
      runningRef.current = false;
      setPhase('idle');
      phaseRef.current = 'idle';
      setVideoVisible(false);
    } else {
      handleStartTraining();
    }
  }, [clearTimers, handleStartTraining]);

  const handleInput = useCallback(
    (opt: TechOption) => {
      unlockAudio();
      setPressedOpt(opt);
      window.setTimeout(() => setPressedOpt((cur) => (cur === opt ? null : cur)), 130);

      if (!runningRef.current) {
        return;
      }
      if (phaseRef.current === 'waiting') {
        finishRound(opt, 'early', null, null);
        return;
      }
      if (phaseRef.current === 'feedback') {
        if (settings.pace === 'manual') {
          startNextRoundRef.current();
        }
        return;
      }
      if (phaseRef.current !== 'active') return;

      const v = videoRef.current;
      const elapsedSec =
        v && v.currentTime > 0
          ? Math.max(v.currentTime, lastMediaTimeRef.current)
          : ((performance.now() - playStartPerfRef.current) / 1000) * settings.speed;

      const curFrame = Math.round(elapsedSec * 60);
      const reactionFrames = curFrame - cueFrameRef.current;
      const reactionMs = Math.round((reactionFrames / 60) * 1000);

      if (reactionFrames < 10) {
        finishRound(opt, 'early', reactionFrames, reactionMs);
        return;
      }

      if (opt !== roundOptRef.current) {
        finishRound(opt, 'wrong', reactionFrames, reactionMs);
        return;
      }

      const optCutoff =
        roundOptRef.current === 'inPlace'
          ? settings.targetInPlaceFrames
          : roundOptRef.current === 'miss'
          ? settings.targetMissFrames
          : settings.targetFrames;

      if (reactionFrames <= 16) {
        finishRound(opt, 'godlike', reactionFrames, reactionMs);
      } else if (reactionFrames <= optCutoff) {
        finishRound(opt, 'hit', reactionFrames, reactionMs);
      } else {
        finishRound(opt, 'late', reactionFrames, reactionMs);
      }
    },
    [
      finishRound,
      settings.pace,
      settings.speed,
      settings.targetFrames,
      settings.targetInPlaceFrames,
      settings.targetMissFrames,
    ]
  );

  // Desktop keyboard support (Arrow keys / WASD + Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (sheet !== null) return;
      if (e.repeat) return;
      switch (e.key) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          e.preventDefault();
          handleInput('left');
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          e.preventDefault();
          handleInput('right');
          break;
        case 'ArrowUp':
        case 'w':
        case 'W':
          e.preventDefault();
          handleInput('inPlace');
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          e.preventDefault();
          handleInput('miss');
          break;
        case ' ':
        case 'Enter':
          e.preventDefault();
          if (!runningRef.current) handleStartTraining();
          else if (phaseRef.current === 'feedback') startNextRoundRef.current();
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleInput, handleStartTraining, sheet]);

  // Gamepad / GameCube controller polling
  useEffect(() => {
    let raf = 0;
    let prevDir: TechOption | null = null;
    const poll = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads[0];
      if (pad && runningRef.current && sheet === null) {
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        let cur: TechOption | null = null;
        if (pad.buttons[14]?.pressed || ax < -0.55) cur = 'left';
        else if (pad.buttons[15]?.pressed || ax > 0.55) cur = 'right';
        else if (pad.buttons[12]?.pressed || ay < -0.55 || pad.buttons[0]?.pressed) cur = 'inPlace';
        else if (pad.buttons[13]?.pressed || ay > 0.55 || pad.buttons[1]?.pressed) cur = 'miss';

        if (cur && cur !== prevDir) {
          handleInput(cur);
        }
        prevDir = cur;
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [handleInput, sheet]);

  // Cleanup timers on unmount
  useEffect(() => () => clearTimers(), [clearTimers]);

  // Derived Session Stats
  const stats = useMemo(() => {
    const total = history.length;
    const hits = history.filter((t) => t.outcome === 'godlike' || t.outcome === 'hit');
    const correctWithFrames = history.filter(
      (t) => (t.outcome === 'godlike' || t.outcome === 'hit' || t.outcome === 'late') && t.reactionFrames !== null
    );
    const avgFrames =
      correctWithFrames.length > 0
        ? correctWithFrames.reduce((s, t) => s + (t.reactionFrames ?? 0), 0) / correctWithFrames.length
        : null;
    const bestFrames =
      correctWithFrames.length > 0
        ? Math.min(...correctWithFrames.map((t) => t.reactionFrames ?? 999))
        : null;

    let streak = 0;
    for (const t of history) {
      if (t.outcome === 'godlike' || t.outcome === 'hit') streak++;
      else break;
    }

    const byOption = TECH_OPTIONS.map((opt) => {
      const items = history.filter((t) => t.expected === opt);
      const ok = items.filter((t) => t.outcome === 'godlike' || t.outcome === 'hit');
      const withF = items.filter(
        (t) => (t.outcome === 'godlike' || t.outcome === 'hit' || t.outcome === 'late') && t.reactionFrames !== null
      );
      return {
        opt,
        count: items.length,
        acc: items.length > 0 ? Math.round((ok.length / items.length) * 100) : null,
        avgF: withF.length > 0 ? (withF.reduce((s, t) => s + (t.reactionFrames ?? 0), 0) / withF.length).toFixed(1) : '—',
      };
    });

    return {
      total,
      acc: total > 0 ? Math.round((hits.length / total) * 100) : null,
      avgFrames,
      bestFrames,
      streak,
      byOption,
    };
  }, [history]);

  const activeCharDef = CHAR_MAP[roundChar] ?? CHAR_MAP.fox;

  const stageOutcomeClass =
    phase === 'feedback' && lastTrial ? `outcome-${lastTrial.outcome}` : '';

  const buttonHighlight = (opt: TechOption) => {
    if (phase !== 'feedback' || !lastTrial) return '';
    if (opt === lastTrial.expected) return 'highlight-correct';
    if (opt === lastTrial.chosen && opt !== lastTrial.expected) return 'highlight-wrong';
    return '';
  };

  return (
    <div className="app-shell">
      {/* Hidden preload links for zero-lag mobile switching */}
      <div style={{ display: 'none' }} aria-hidden="true">
        {preloadUrls.map((u) => (
          <video key={u} src={u} preload="auto" muted playsInline />
        ))}
      </div>

      {/* Top Bar */}
      <header className="top-bar">
        <button
          type="button"
          className="char-pill"
          onClick={() => setSheet('chars')}
          aria-label="Choose Character"
        >
          <img src={getPortraitUrl(roundChar)} alt={activeCharDef.name} />
          <span>{settings.selectedChar === 'mix' ? `MIX · ${activeCharDef.shortName}` : activeCharDef.shortName}</span>
          <span className="chevron">▾</span>
        </button>

        <div className="hud-pills" onClick={() => setSheet('stats')} role="button" tabIndex={0}>
          <div className="stat-chip streak">
            <span className="k">Streak</span>
            <span className="v">{stats.streak}</span>
          </div>
          <div className="stat-chip">
            <span className="k">Hit %</span>
            <span className="v">{stats.acc !== null ? `${stats.acc}%` : '—'}</span>
          </div>
          <div className="stat-chip avg">
            <span className="k">Avg</span>
            <span className="v">{stats.avgFrames !== null ? `${stats.avgFrames.toFixed(1)}f` : '—'}</span>
          </div>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={() => setSheet('settings')}
          aria-label="Settings"
        >
          <img src="./ui/ico_options.png" alt="Settings" />
        </button>
      </header>

      {/* 60fps Melee Stage Viewport */}
      <section
        className={`stage-wrap ${stageOutcomeClass}`}
        onPointerDown={(e) => {
          swipeStartRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const st = swipeStartRef.current;
          swipeStartRef.current = null;
          if (!st || !running) return;
          const dx = e.clientX - st.x;
          const dy = e.clientY - st.y;
          if (Math.hypot(dx, dy) < 28) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            handleInput(dx < 0 ? 'left' : 'right');
          } else {
            handleInput(dy < 0 ? 'inPlace' : 'miss');
          }
        }}
      >
        <img className="mu-corner tl" src="./ui/frame_corner_tl.png" alt="" />
        <img className="mu-corner tr" src="./ui/frame_corner_tr.png" alt="" />
        <img className="mu-corner bl" src="./ui/frame_corner_bl.png" alt="" />
        <img className="mu-corner br" src="./ui/frame_corner_br.png" alt="" />

        <img className="stage-poster" src={getStageUrl(roundChar)} alt="Melee Stage" />
        <video
          ref={videoRef}
          className={`stage-video ${videoVisible ? 'visible' : ''}`}
          muted
          playsInline
          preload="auto"
        />

        {cueFlashed && <div className="cue-flash" />}

        {/* Reaction Frame OSD */}
        {settings.showFrameOsd && phase === 'feedback' && lastTrial && (
          <div className="osd-pill">
            <span className={`osd-grade ${lastTrial.outcome}`}>{gradeLabel(lastTrial.outcome)}</span>
            {lastTrial.reactionFrames !== null && (
              <span className="osd-frames">{lastTrial.reactionFrames}f</span>
            )}
            {lastTrial.reactionMs !== null && (
              <span className="osd-meta">{lastTrial.reactionMs}ms</span>
            )}
          </div>
        )}

        {phase === 'feedback' && lastTrial && (
          <div className="stage-badge-bottom">
            <span />
            <span className="cue-answer-tag">{TECH_LABELS[lastTrial.expected]}</span>
          </div>
        )}

        {/* Start Overlay */}
        {!running && (
          <div className="start-overlay">
            <div className="start-title">TECHCHASE · MELEE UNLOCKED</div>
            <div className="start-sub">
              100% captured from Melee Unlocked at 60fps — react with thumbs, swipes, keyboard, or controller.
            </div>
            <button type="button" className="start-btn" onClick={handleStartTraining}>
              <img src="./ui/glyph_a.png" alt="" />
              <span>Start Drill</span>
            </button>
          </div>
        )}
      </section>

      {/* Recent Trial Chips + Pause */}
      <div className="history-strip">
        <div className="recent-chips">
          {history.length === 0 ? (
            <span className="trial-chip">Tap a tech option as soon as you see it</span>
          ) : (
            history.slice(0, 10).map((t) => (
              <span key={t.id} className={`trial-chip ${t.outcome}`}>
                {t.reactionFrames !== null ? `${t.reactionFrames}f` : gradeLabel(t.outcome)}
              </span>
            ))
          )}
        </div>
        {running && (
          <button type="button" className="pause-chip-btn" onClick={handleTogglePause}>
            Stop
          </button>
        )}
      </div>

      {/* Ergonomic Mobile Thumb Deck (2x2 Grid default or Classic Melee Cross) */}
      {settings.buttonLayout === 'cross' ? (
        <main className="thumb-deck layout-cross">
          <div className="cross-row cross-top">
            <button
              type="button"
              className={`cross-btn opt-inPlace ${pressedOpt === 'inPlace' ? 'pressed' : ''} ${buttonHighlight('inPlace')}`}
              onPointerDown={(e) => {
                e.preventDefault();
                handleInput('inPlace');
              }}
            >
              <span className="cross-inner">In Place</span>
            </button>
          </div>

          <div className="cross-row cross-mid">
            <button
              type="button"
              className={`cross-btn opt-left ${pressedOpt === 'left' ? 'pressed' : ''} ${buttonHighlight('left')}`}
              onPointerDown={(e) => {
                e.preventDefault();
                handleInput('left');
              }}
            >
              <span className="cross-inner">Left</span>
            </button>
            <button
              type="button"
              className={`cross-btn opt-right ${pressedOpt === 'right' ? 'pressed' : ''} ${buttonHighlight('right')}`}
              onPointerDown={(e) => {
                e.preventDefault();
                handleInput('right');
              }}
            >
              <span className="cross-inner">Right</span>
            </button>
          </div>

          <div className="cross-row cross-bot">
            <button
              type="button"
              className={`cross-btn opt-miss ${pressedOpt === 'miss' ? 'pressed' : ''} ${buttonHighlight('miss')}`}
              onPointerDown={(e) => {
                e.preventDefault();
                handleInput('miss');
              }}
            >
              <span className="cross-inner">Miss</span>
            </button>
          </div>
        </main>
      ) : (
        <main className="thumb-deck">
          <button
            type="button"
            className={`tech-btn opt-inPlace ${pressedOpt === 'inPlace' ? 'pressed' : ''} ${buttonHighlight('inPlace')}`}
            onPointerDown={(e) => {
              e.preventDefault();
              handleInput('inPlace');
            }}
          >
            <img className="btn-glyph" src="./ui/glyph_a.png" alt="" />
            <span className="btn-arrow">▲</span>
            <span className="btn-label">{TECH_SHORT.inPlace}</span>
            <span className="btn-hint">Up / W</span>
          </button>

          <button
            type="button"
            className={`tech-btn opt-miss ${pressedOpt === 'miss' ? 'pressed' : ''} ${buttonHighlight('miss')}`}
            onPointerDown={(e) => {
              e.preventDefault();
              handleInput('miss');
            }}
          >
            <img className="btn-glyph" src="./ui/glyph_b.png" alt="" />
            <span className="btn-arrow">▼</span>
            <span className="btn-label">{TECH_SHORT.miss}</span>
            <span className="btn-hint">Down / S</span>
          </button>

          <button
            type="button"
            className={`tech-btn opt-left ${pressedOpt === 'left' ? 'pressed' : ''} ${buttonHighlight('left')}`}
            onPointerDown={(e) => {
              e.preventDefault();
              handleInput('left');
            }}
          >
            <span className="btn-arrow">◀</span>
            <span className="btn-label">{TECH_SHORT.left}</span>
            <span className="btn-hint">Left / A</span>
          </button>

          <button
            type="button"
            className={`tech-btn opt-right ${pressedOpt === 'right' ? 'pressed' : ''} ${buttonHighlight('right')}`}
            onPointerDown={(e) => {
              e.preventDefault();
              handleInput('right');
            }}
          >
            <span className="btn-arrow">▶</span>
            <span className="btn-label">{TECH_SHORT.right}</span>
            <span className="btn-hint">Right / D</span>
          </button>
        </main>
      )}

      {running && settings.pace === 'manual' && phase === 'feedback' && (
        <div className="manual-next-bar">
          <button type="button" className="manual-next-btn" onPointerDown={() => startNextRound()}>
            Next Rep →
          </button>
        </div>
      )}

      {/* Mobile Bottom Sheet: Characters / Settings / Stats */}
      {sheet !== null && (
        <div className="sheet-backdrop" onClick={() => setSheet(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-header">
              <div className="sheet-tabs">
                <button
                  type="button"
                  className={`sheet-tab ${sheet === 'chars' ? 'active' : ''}`}
                  onClick={() => setSheet('chars')}
                >
                  Fighters
                </button>
                <button
                  type="button"
                  className={`sheet-tab ${sheet === 'settings' ? 'active' : ''}`}
                  onClick={() => setSheet('settings')}
                >
                  Drill
                </button>
                <button
                  type="button"
                  className={`sheet-tab ${sheet === 'stats' ? 'active' : ''}`}
                  onClick={() => setSheet('stats')}
                >
                  Stats
                </button>
              </div>
              <button type="button" className="sheet-close" onClick={() => setSheet(null)}>
                Done
              </button>
            </div>

            {sheet === 'chars' && (
              <div className="char-grid">
                <button
                  type="button"
                  className={`char-card mix-card ${settings.selectedChar === 'mix' ? 'selected' : ''}`}
                  onClick={() => {
                    setSettings((s) => ({ ...s, selectedChar: 'mix' }));
                    setSheet(null);
                  }}
                >
                  <span>★ ALL 10 CHARACTERS (RANDOM MIX)</span>
                </button>
                {CHARACTERS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`char-card ${settings.selectedChar === c.id ? 'selected' : ''}`}
                    onClick={() => {
                      setSettings((s) => ({ ...s, selectedChar: c.id }));
                      setRoundChar(c.id);
                      setSheet(null);
                    }}
                  >
                    <img src={getPortraitUrl(c.id)} alt={c.name} />
                    <span>{c.shortName}</span>
                  </button>
                ))}
              </div>
            )}

            {sheet === 'settings' && (
              <>
                <div className="setting-group">
                  <div className="setting-title">Game Speed (UnclePunch TM-CE)</div>
                  <div className="seg-row">
                    {[
                      { label: '1x', val: 1 },
                      { label: '5/6', val: 5 / 6 },
                      { label: '2/3', val: 2 / 3 },
                      { label: '1/2', val: 0.5 },
                    ].map((sp) => (
                      <button
                        key={sp.label}
                        type="button"
                        className={`seg-btn ${Math.abs(settings.speed - sp.val) < 0.01 ? 'active' : ''}`}
                        onClick={() => setSettings((s) => ({ ...s, speed: sp.val }))}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-group">
                  <div className="setting-title">Auto-Next Pace</div>
                  <div className="seg-row">
                    {(['fast', 'normal', 'manual'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={`seg-btn ${settings.pace === p ? 'active' : ''}`}
                        onClick={() => setSettings((s) => ({ ...s, pace: p }))}
                      >
                        {p.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-group">
                  <div className="setting-title">Button Layout</div>
                  <div className="seg-row">
                    <button
                      type="button"
                      className={`seg-btn ${settings.buttonLayout === 'grid' ? 'active' : ''}`}
                      onClick={() => setSettings((s) => ({ ...s, buttonLayout: 'grid' }))}
                    >
                      2×2 Grid
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${settings.buttonLayout === 'cross' ? 'active' : ''}`}
                      onClick={() => setSettings((s) => ({ ...s, buttonLayout: 'cross' }))}
                    >
                      Classic Cross
                    </button>
                  </div>
                </div>

                <div className="setting-group">
                  <div className="setting-title">Reaction Cutoffs (&lt;10f = Too Early · 10–16f = Godlike)</div>
                  <div className="slider-row">
                    <span style={{ width: 92 }}>Rolls (L/R)</span>
                    <input
                      type="range"
                      min={14}
                      max={34}
                      value={settings.targetFrames}
                      onChange={(e) => setSettings((s) => ({ ...s, targetFrames: Number(e.target.value) }))}
                    />
                    <span style={{ width: 42, textAlign: 'right' }}>≤{settings.targetFrames}f</span>
                  </div>
                  <div className="slider-row">
                    <span style={{ width: 92 }}>In Place</span>
                    <input
                      type="range"
                      min={14}
                      max={34}
                      value={settings.targetInPlaceFrames}
                      onChange={(e) => setSettings((s) => ({ ...s, targetInPlaceFrames: Number(e.target.value) }))}
                    />
                    <span style={{ width: 42, textAlign: 'right' }}>≤{settings.targetInPlaceFrames}f</span>
                  </div>
                  <div className="slider-row">
                    <span style={{ width: 92 }}>Miss Tech</span>
                    <input
                      type="range"
                      min={14}
                      max={34}
                      value={settings.targetMissFrames}
                      onChange={(e) => setSettings((s) => ({ ...s, targetMissFrames: Number(e.target.value) }))}
                    />
                    <span style={{ width: 42, textAlign: 'right' }}>≤{settings.targetMissFrames}f</span>
                  </div>
                </div>

                <div className="setting-group">
                  <div className="setting-title">Tech Option Chances</div>
                  {TECH_OPTIONS.map((opt) => (
                    <div key={opt} className="slider-row">
                      <span style={{ width: 92 }}>{TECH_LABELS[opt]}</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={settings.weights[opt]}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            weights: { ...s.weights, [opt]: Number(e.target.value) },
                          }))
                        }
                      />
                      <span style={{ width: 34, textAlign: 'right' }}>{settings.weights[opt]}</span>
                    </div>
                  ))}
                </div>

                <div className="setting-group">
                  <div className="toggle-row">
                    <span>Sound Effects</span>
                    <button
                      type="button"
                      className={`toggle-pill ${settings.soundOn ? 'on' : ''}`}
                      onClick={() => setSettings((s) => ({ ...s, soundOn: !s.soundOn }))}
                    >
                      {settings.soundOn ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="toggle-row">
                    <span>Haptic Vibration</span>
                    <button
                      type="button"
                      className={`toggle-pill ${settings.hapticsOn ? 'on' : ''}`}
                      onClick={() => setSettings((s) => ({ ...s, hapticsOn: !s.hapticsOn }))}
                    >
                      {settings.hapticsOn ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="toggle-row">
                    <span>Cue Frame Flash (Helper)</span>
                    <button
                      type="button"
                      className={`toggle-pill ${settings.flashCue ? 'on' : ''}`}
                      onClick={() => setSettings((s) => ({ ...s, flashCue: !s.flashCue }))}
                    >
                      {settings.flashCue ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                <div className="setting-group">
                  <div className="setting-title">Build &amp; Playback Info</div>
                  <div className="settings-build-pill">
                    {settings.speed === 1 ? '60 FPS' : `${Math.round(settings.speed * 100)}% SPD`} · Rolls ≤{settings.targetFrames}f · In Place ≤{settings.targetInPlaceFrames}f · Miss ≤{settings.targetMissFrames}f · {BUILD_LABEL}
                  </div>
                </div>
              </>
            )}

            {sheet === 'stats' && (
              <>
                <div className="setting-group">
                  <div className="setting-title">Session Summary ({stats.total} reps)</div>
                  <div className="seg-row">
                    <div className="stat-chip">
                      <span className="k">Hit Rate</span>
                      <span className="v">{stats.acc !== null ? `${stats.acc}%` : '—'}</span>
                    </div>
                    <div className="stat-chip avg">
                      <span className="k">Avg</span>
                      <span className="v">{stats.avgFrames !== null ? `${stats.avgFrames.toFixed(1)}f` : '—'}</span>
                    </div>
                    <div className="stat-chip streak">
                      <span className="k">Best</span>
                      <span className="v">{stats.bestFrames !== null ? `${stats.bestFrames}f` : '—'}</span>
                    </div>
                  </div>
                </div>

                <div className="stats-table">
                  <div className="stats-row head">
                    <span>Option</span>
                    <span>Reps</span>
                    <span>Hit %</span>
                    <span>Avg</span>
                  </div>
                  {stats.byOption.map((row) => (
                    <div key={row.opt} className="stats-row">
                      <span>{TECH_LABELS[row.opt]}</span>
                      <span>{row.count}</span>
                      <span>{row.acc !== null ? `${row.acc}%` : '—'}</span>
                      <span style={{ color: 'var(--cyan)' }}>{row.avgF === '—' ? '—' : `${row.avgF}f`}</span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="danger-btn"
                  onClick={() => {
                    setHistory([]);
                    setLastTrial(null);
                  }}
                >
                  Reset Session Stats
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
