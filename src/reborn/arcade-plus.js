/* ==========================================================================
   TechChase Reborn — Arcade+ UX Layer (v0.9.0)
   1. Quick Character Switcher Pill & Portrait Popover on the Arcade Bar
   2. Escalating Combo / Fever Visuals & Rising WebAudio Chime
   3. 1-Tap Training Presets in Settings
   4. Per-Character Personal Best (Streak, Best Score, Best Frames)
   ========================================================================== */

const CHAR_META = {
  fox:           { name: 'Fox',          short: 'Fox',    prefix: 'FOX' },
  falco:         { name: 'Falco',        short: 'Falco',  prefix: 'FALCO' },
  marth:         { name: 'Marth',        short: 'Marth',  prefix: 'MARTH' },
  sheik:         { name: 'Sheik',        short: 'Sheik',  prefix: 'SHEIK' },
  captainFalcon: { name: 'Capt. Falcon', short: 'Falcon', prefix: 'FALCON' },
  peach:         { name: 'Peach',        short: 'Peach',  prefix: 'PEACH' },
  jigglypuff:    { name: 'Jigglypuff',   short: 'Puff',   prefix: 'PUFF' },
  iceClimbers:   { name: 'Ice Climbers', short: 'ICs',    prefix: 'POPO' },
  samus:         { name: 'Samus',        short: 'Samus',  prefix: 'SAMUS' },
  yoshi:         { name: 'Yoshi',        short: 'Yoshi',  prefix: 'YOSHI' },
};

const PB_KEY = 'tc_reborn_pb_per_char_v1';

const PRESETS = [
  {
    id: 'sheik-fox',
    label: 'Sheik vs Fox',
    sub: 'Fox · 18f · 1×',
    char: 'fox',
    target: 18,
    speed: '1x',
    separate: true,
    hide3: false,
    weights: { inPlace: 25, left: 25, right: 25, miss: 25 },
  },
  {
    id: 'falcon-falco',
    label: 'Falcon vs Falco',
    sub: 'Falco · 19f · 1×',
    char: 'falco',
    target: 19,
    speed: '1x',
    separate: true,
    hide3: false,
    weights: { inPlace: 25, left: 25, right: 25, miss: 25 },
  },
  {
    id: 'warmup',
    label: 'Warmup 5/6×',
    sub: 'Keep char · 20f · 5/6×',
    char: null,
    target: 20,
    speed: '5/6',
    separate: true,
    hide3: false,
    weights: { inPlace: 25, left: 25, right: 25, miss: 25 },
  },
  {
    id: 'strict-16',
    label: 'Strict 16f',
    sub: 'Keep char · 16f · 1×',
    char: null,
    target: 16,
    speed: '1x',
    separate: true,
    hide3: false,
    weights: { inPlace: 25, left: 25, right: 25, miss: 25 },
  },
  {
    id: 'roll-drills',
    label: 'Roll Drills',
    sub: '90% L/R Rolls · 20f',
    char: null,
    target: 20,
    speed: '1x',
    separate: true,
    hide3: false,
    weights: { inPlace: 5, left: 45, right: 45, miss: 5 },
  },
];

function loadPBs() {
  try {
    return JSON.parse(localStorage.getItem(PB_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function savePBs(pbs) {
  try {
    localStorage.setItem(PB_KEY, JSON.stringify(pbs));
  } catch {
    // ignore storage quota errors
  }
}

function portraitUrl(charId) {
  const meta = CHAR_META[charId] || CHAR_META.fox;
  return `./portraits/${meta.prefix}.png?v=v7`;
}

// Lightweight WebAudio chime for Fever streak tiers
let audioCtx = null;
function playFeverChime(streak) {
  const muteBtn = document.getElementById('mute-btn');
  if (muteBtn && muteBtn.getAttribute('aria-pressed') === 'true') return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const now = audioCtx.currentTime;
    const notes =
      streak >= 20 ? [587.33, 739.99, 880, 1174.66] :
      streak >= 10 ? [523.25, 659.25, 783.99, 1046.5] :
      streak >= 5  ? [440, 554.37, 659.25] :
                     [392, 493.88];

    notes.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = streak >= 10 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      gain.gain.setValueAtTime(0.0001, now + i * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.075, now + i * 0.045 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 0.18);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.2);
    });
  } catch {
    // ignore audio errors
  }
}

function showToast(msg) {
  let el = document.getElementById('arcade-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'arcade-toast';
    el.className = 'arcade-toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  window.clearTimeout(el._tid);
  el._tid = window.setTimeout(() => el.classList.remove('show'), 1800);
}

function initArcadePlus() {
  const charSelect = document.getElementById('character-select');
  const arcadeBar = document.querySelector('.arcade-bar');
  const stageWrap = document.querySelector('.arcade-col .stage-wrap');
  const stage = document.getElementById('stage');
  const settingsPanel = document.getElementById('techchase-settings');
  const rightPanel = document.querySelector('.right-panel');

  if (!charSelect || !arcadeBar || !stageWrap || !stage) return;

  let pbs = loadPBs();
  let lastStreak = 0;

  // ---- 0. Freeze-Frame Canvas (keeps fighter visible on feedback instead of snapping to empty stage!) ----
  const videoHost = document.getElementById('video-host');
  const freezeCanvas = document.createElement('canvas');
  freezeCanvas.id = 'stage-freeze-canvas';
  freezeCanvas.className = 'stage-freeze-canvas';
  freezeCanvas.width = 1280;
  freezeCanvas.height = 720;
  freezeCanvas.hidden = true;
  if (videoHost && videoHost.parentNode) {
    videoHost.parentNode.insertBefore(freezeCanvas, videoHost);
  }
  const freezeCtx = freezeCanvas.getContext('2d');

  function captureVideoFrame() {
    if (!freezeCtx || !videoHost) return;
    const v = videoHost.querySelector('video');
    if (v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0 && !v.ended) {
      if (freezeCanvas.width !== v.videoWidth || freezeCanvas.height !== v.videoHeight) {
        freezeCanvas.width = v.videoWidth;
        freezeCanvas.height = v.videoHeight;
      }
      try {
        freezeCtx.drawImage(v, 0, 0, freezeCanvas.width, freezeCanvas.height);
        freezeCanvas.hidden = false;
      } catch {
        // ignore transient draw errors
      }
    }
  }

  function clearFreezeFrame() {
    freezeCanvas.hidden = true;
    if (freezeCtx) freezeCtx.clearRect(0, 0, freezeCanvas.width, freezeCanvas.height);
  }

  (function freezeLoop() {
    captureVideoFrame();
    window.requestAnimationFrame(freezeLoop);
  })();

  // Clear freeze frame only when returning to idle/ready or switching characters
  const readyBanner = document.getElementById('stage-ready-banner');
  const startBtn = document.getElementById('start-btn');
  const restartBtn = document.getElementById('restart-btn');
  [startBtn, restartBtn].forEach((b) => b?.addEventListener('click', clearFreezeFrame));
  if (readyBanner) {
    const readyObs = new MutationObserver(() => {
      if (window.getComputedStyle(readyBanner).display !== 'none') {
        clearFreezeFrame();
      }
    });
    readyObs.observe(readyBanner, { attributes: true, attributeFilter: ['hidden', 'style', 'class'] });
  }

  // ---- 1. Fever Streak Pill on Stage ----
  const feverPill = document.createElement('div');
  feverPill.id = 'fever-pill';
  feverPill.className = 'fever-pill';
  feverPill.hidden = true;
  stage.appendChild(feverPill);

  // ---- 2. Quick Character Pill + Popover on Arcade Bar ----
  const quickCharBtn = document.createElement('button');
  quickCharBtn.id = 'quick-char-pill';
  quickCharBtn.type = 'button';
  quickCharBtn.className = 'quick-char-pill';
  quickCharBtn.title = 'Switch character';
  quickCharBtn.innerHTML = `
    <img id="quick-char-img" src="${portraitUrl('fox')}" alt="" />
    <span id="quick-char-name">Fox</span>
    <span class="quick-char-caret">▾</span>
  `;
  arcadeBar.insertBefore(quickCharBtn, arcadeBar.firstChild);

  const popover = document.createElement('div');
  popover.id = 'quick-char-popover';
  popover.className = 'quick-char-popover';
  popover.hidden = true;
  document.body.appendChild(popover);

  function getActiveCharId() {
    const val = charSelect.value;
    if (val && CHAR_META[val]) return val;
    return 'fox';
  }

  function renderQuickChar() {
    const cid = getActiveCharId();
    const meta = CHAR_META[cid] || CHAR_META.fox;
    const img = document.getElementById('quick-char-img');
    const name = document.getElementById('quick-char-name');
    if (img) img.src = portraitUrl(cid);
    if (name) name.textContent = meta.short;
  }

  function renderPopover() {
    const activeId = getActiveCharId();
    const options = Array.from(charSelect.options).filter((o) => CHAR_META[o.value]);
    const list = options.length > 0 ? options.map((o) => o.value) : Object.keys(CHAR_META);

    popover.innerHTML = `
      <div class="qcp-header">
        <span>Choose Fighter</span>
        <button type="button" class="qcp-close" aria-label="Close">✕</button>
      </div>
      <div class="qcp-grid">
        ${list.map((cid) => {
          const meta = CHAR_META[cid];
          const pb = pbs[cid];
          const pbText = pb && pb.bestStreak ? `★ ${pb.bestStreak} streak` : 'No PB yet';
          return `
            <button type="button" class="qcp-item ${cid === activeId ? 'active' : ''}" data-char="${cid}">
              <img src="${portraitUrl(cid)}" alt="${meta.name}" />
              <span class="qcp-name">${meta.short}</span>
              <span class="qcp-pb">${pbText}</span>
            </button>
          `;
        }).join('')}
      </div>
    `;

    popover.querySelector('.qcp-close')?.addEventListener('click', () => {
      popover.hidden = true;
    });

    popover.querySelectorAll('.qcp-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.char;
        if (cid) {
          charSelect.value = cid;
          charSelect.dispatchEvent(new Event('change', { bubbles: true }));
          renderQuickChar();
          renderPBCard();
          showToast(`Fighter: ${CHAR_META[cid]?.name || cid}`);
        }
        popover.hidden = true;
      });
    });
  }

  quickCharBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!popover.hidden) {
      popover.hidden = true;
      return;
    }
    renderPopover();
    popover.hidden = false;
  });

  document.addEventListener('click', (e) => {
    if (!popover.hidden && !popover.contains(e.target) && !quickCharBtn.contains(e.target)) {
      popover.hidden = true;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !popover.hidden) popover.hidden = true;
  });

  charSelect.addEventListener('change', () => {
    clearFreezeFrame();
    renderQuickChar();
    renderPBCard();
  });

  // ---- 3. 1-Tap Training Presets in Settings ----
  if (settingsPanel) {
    const presetSection = document.createElement('div');
    presetSection.className = 'preset-group';
    presetSection.innerHTML = `
      <div class="preset-title">1-Tap Presets</div>
      <div class="preset-grid">
        ${PRESETS.map((p) => `
          <button type="button" class="preset-btn" data-preset="${p.id}">
            <span class="preset-name">${p.label}</span>
            <span class="preset-sub">${p.sub}</span>
          </button>
        `).join('')}
      </div>
    `;
    const titleEl = settingsPanel.querySelector('.panel-title');
    if (titleEl && titleEl.nextSibling) {
      settingsPanel.insertBefore(presetSection, titleEl.nextSibling);
    } else {
      settingsPanel.prepend(presetSection);
    }

    presetSection.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = PRESETS.find((x) => x.id === btn.dataset.preset);
        if (!p) return;

        if (p.char && charSelect.querySelector(`option[value="${p.char}"]`)) {
          charSelect.value = p.char;
          charSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }

        const targetRange = document.getElementById('target-range');
        if (targetRange) {
          targetRange.value = String(p.target);
          targetRange.dispatchEvent(new Event('input', { bubbles: true }));
          targetRange.dispatchEvent(new Event('change', { bubbles: true }));
        }

        const speedSelect = document.getElementById('speed-select');
        if (speedSelect) {
          speedSelect.value = p.speed;
          speedSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }

        const sepToggle = document.getElementById('separate-toggle');
        if (sepToggle && sepToggle.checked !== p.separate) {
          sepToggle.checked = p.separate;
          sepToggle.dispatchEvent(new Event('change', { bubbles: true }));
        }

        const hide3 = document.getElementById('hide-first-three');
        if (hide3 && hide3.checked !== p.hide3) {
          hide3.checked = p.hide3;
          hide3.dispatchEvent(new Event('change', { bubbles: true }));
        }

        Object.entries(p.weights).forEach(([opt, val]) => {
          const inp = document.getElementById(`weight-${opt}`);
          if (inp) {
            inp.value = String(val);
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            inp.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });

        presetSection.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderQuickChar();
        renderPBCard();
        showToast(`Preset loaded: ${p.label}`);
      });
    });
  }

  // ---- 4. Per-Character Personal Bests Card ----
  const pbCard = document.createElement('section');
  pbCard.id = 'char-pb-card';
  pbCard.className = 'panel-card char-pb-card';
  if (rightPanel) {
    rightPanel.appendChild(pbCard);
  }

  function renderPBCard() {
    const cid = getActiveCharId();
    const meta = CHAR_META[cid] || CHAR_META.fox;
    const pb = pbs[cid] || { bestStreak: 0, bestScore: 0, bestFrames: null };
    const ranked = Object.entries(pbs)
      .filter(([, v]) => v && (v.bestStreak > 0 || v.bestScore > 0))
      .sort((a, b) => (b[1].bestScore || 0) - (a[1].bestScore || 0))
      .slice(0, 4);

    pbCard.innerHTML = `
      <h2 class="panel-title">Personal Bests · ${meta.short}</h2>
      <div class="pb-hero">
        <div class="pb-stat">
          <span class="pb-k">Best Streak</span>
          <b class="pb-v">${pb.bestStreak || '–'}</b>
        </div>
        <div class="pb-stat">
          <span class="pb-k">Best Score</span>
          <b class="pb-v pb-gold">${pb.bestScore ? pb.bestScore.toLocaleString() : '–'}</b>
        </div>
        <div class="pb-stat">
          <span class="pb-k">Fastest</span>
          <b class="pb-v pb-cyan">${pb.bestFrames != null ? `${pb.bestFrames}f` : '–'}</b>
        </div>
      </div>
      ${ranked.length > 0 ? `
        <div class="pb-list">
          ${ranked.map(([id, v]) => {
            const m = CHAR_META[id];
            if (!m) return '';
            return `
              <div class="pb-row ${id === cid ? 'current' : ''}">
                <img src="${portraitUrl(id)}" alt="" />
                <span class="pb-row-name">${m.short}</span>
                <span class="pb-row-meta">${v.bestStreak}🔥 · ${v.bestFrames != null ? `${v.bestFrames}f` : '–'} · ${(v.bestScore || 0).toLocaleString()}</span>
              </div>
            `;
          }).join('')}
        </div>
      ` : '<p class="pb-empty">Complete reps to record per-fighter PBs.</p>'}
    `;
  }

  // ---- Observe Streak, Score, and Best Frames for Fever + Per-Char PB ----
  function syncFromStats() {
    const streakEl = document.getElementById('stat-streak');
    const scoreEl = document.getElementById('arcade-score');
    const bestFramesEl = document.getElementById('stat-best');

    const streakMatch = streakEl?.textContent?.match(/^(\d+)/);
    const curStreak = streakMatch ? parseInt(streakMatch[1], 10) : 0;

    const scoreNum = parseInt((scoreEl?.textContent || '0').replace(/[^\d]/g, ''), 10) || 0;
    const bestFMatch = bestFramesEl?.textContent?.match(/(\d+(?:\.\d+)?)\s*f/i);
    const bestF = bestFMatch ? Math.round(parseFloat(bestFMatch[1])) : null;

    // Update Fever Visuals
    stageWrap.classList.remove('fever-warm', 'fever-fire', 'fever-gold', 'fever-godlike');
    if (curStreak >= 20) {
      stageWrap.classList.add('fever-godlike');
      feverPill.textContent = `⚡ GODLIKE · ${curStreak}×`;
      feverPill.className = 'fever-pill tier-godlike';
      feverPill.hidden = false;
    } else if (curStreak >= 10) {
      stageWrap.classList.add('fever-gold');
      feverPill.textContent = `🔥 FEVER · ${curStreak}×`;
      feverPill.className = 'fever-pill tier-gold';
      feverPill.hidden = false;
    } else if (curStreak >= 5) {
      stageWrap.classList.add('fever-fire');
      feverPill.textContent = `🔥 ON FIRE · ${curStreak}×`;
      feverPill.className = 'fever-pill tier-fire';
      feverPill.hidden = false;
    } else if (curStreak >= 3) {
      stageWrap.classList.add('fever-warm');
      feverPill.textContent = `STREAK · ${curStreak}×`;
      feverPill.className = 'fever-pill tier-warm';
      feverPill.hidden = false;
    } else {
      feverPill.hidden = true;
    }

    // Play rising chime when crossing a tier threshold
    if (curStreak > lastStreak && (curStreak === 3 || curStreak === 5 || curStreak === 10 || curStreak === 20)) {
      playFeverChime(curStreak);
    }
    lastStreak = curStreak;

    // Update Per-Character Personal Bests
    const cid = getActiveCharId();
    const prev = pbs[cid] || { bestStreak: 0, bestScore: 0, bestFrames: null };
    let changed = false;
    let newRecordMsg = '';

    if (curStreak > prev.bestStreak) {
      prev.bestStreak = curStreak;
      changed = true;
      if (curStreak >= 5) newRecordMsg = `NEW ${CHAR_META[cid]?.short || cid} STREAK PB: ${curStreak}×!`;
    }
    if (scoreNum > prev.bestScore) {
      prev.bestScore = scoreNum;
      changed = true;
    }
    if (bestF !== null && bestF >= 10 && (prev.bestFrames === null || bestF < prev.bestFrames)) {
      prev.bestFrames = bestF;
      changed = true;
    }

    if (changed) {
      pbs[cid] = prev;
      savePBs(pbs);
      renderPBCard();
      if (newRecordMsg) showToast(newRecordMsg);
    }
  }

  const obs = new MutationObserver(() => syncFromStats());
  ['stat-streak', 'arcade-score', 'stat-best'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) obs.observe(el, { childList: true, characterData: true, subtree: true });
  });

  // Initial render (re-sync slightly after index.js populates characterSelect)
  renderQuickChar();
  renderPBCard();
  window.setTimeout(() => {
    renderQuickChar();
    renderPBCard();
  }, 250);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initArcadePlus);
} else {
  initArcadePlus();
}
