"""Capture 60fps TechChase animations, portraits, and stage backgrounds directly
from Melee Unlocked (melee_source.exe) for all 10 fighters.
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(r"C:\Users\joshu\Documents\techchase-melee-unlocked")
MU_DIR = Path(r"C:\Users\joshu\Documents\melee-unlocked\playtest\MeleeUnlocked-1.0.93")
EXE = MU_DIR / "melee_source.exe"
ISO = Path(r"C:\Users\joshu\Downloads\Super Smash Bros. Melee (v1.02).iso")
WORK = ROOT / "_cap_work"

# (id, prefix, Melee CKind)
FIGHTERS = [
    ("fox", "FOX", 2),
    ("falco", "FALCO", 20),
    ("marth", "MARTH", 9),
    ("sheik", "SHEIK", 19),
    ("captainFalcon", "FALCON", 0),
    ("peach", "PEACH", 12),
    ("jigglypuff", "PUFF", 15),
    ("iceClimbers", "POPO", 14),
    ("samus", "SAMUS", 16),
    ("yoshi", "YOSHI", 17),
]


def run_capture(prefix: str, ckind: int) -> Path:
    out_dir = WORK / prefix
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    log_path = out_dir / "run.log"
    env = os.environ.copy()
    env["MELEE_TC_CAPTURE"] = "1"
    cmd = [
        str(EXE),
        "--iso", str(ISO),
        "--match", f"32:{ckind}:2",
        "--window", "1440x1080",
        "--aspect", "4:3",
        "--scale", "4",
        "--ssao", "1",
        "--output-directory", str(out_dir),
        "--dump-unpaced",
        "--hidden",
        "--volume", "0",
        "--frames", "650",
        "--log-file", str(log_path),
        "--sys-dir", str(MU_DIR / "Sys"),
        "--user-dir", str(MU_DIR / "User" / "Slippi"),
        "--card-dir", str(MU_DIR / "User" / "GC" / "CardA"),
    ]
    print(f"[{prefix}] Rendering 60fps from Melee Unlocked (CKind={ckind})...", flush=True)
    proc = subprocess.run(cmd, cwd=str(MU_DIR), env=env, timeout=180)
    avi = out_dir / "framedump0.avi"
    if not avi.exists():
        raise RuntimeError(f"{prefix}: framedump0.avi missing (rc={proc.returncode})")
    return avi


def find_seq30_frame(avi: Path) -> int:
    """Find the exact AVI frame where P1 reappears at center stage (s_seq == 30).
    Uses ffmpeg raw RGB crop of the center box across frames 185..265.
    """
    start_f = 185
    end_f = 265
    # Crop 80x80 right over P1 standing at center stage in Fixed Camera (960x720)
    cmd = [
        "ffmpeg", "-v", "error",
        "-i", str(avi),
        "-vf", f"select='between(n\\,{start_f}\\,{end_f})',crop=80:80:440:420,scale=32:32",
        "-vsync", "0",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ]
    raw = subprocess.check_output(cmd)
    frame_bytes = 32 * 32 * 3
    n_frames = len(raw) // frame_bytes
    if n_frames < 40:
        raise RuntimeError(f"Not enough frames in {avi}: got {n_frames}")

    # Reference empty-stage frame: frame index ~20 (AVI frame ~205, safely inside seq 0..29)
    ref_idx = 20
    ref = raw[ref_idx * frame_bytes : (ref_idx + 1) * frame_bytes]

    # Walk forward from ref_idx + 1 to find the first frame with large pixel diff (P1 appears!)
    for i in range(ref_idx + 1, n_frames):
        cur = raw[i * frame_bytes : (i + 1) * frame_bytes]
        diff = sum(abs(a - b) for a, b in zip(cur, ref)) / frame_bytes
        if diff > 6.0:
            return start_f + i
    raise RuntimeError(f"Could not detect P1 reappear frame in {avi}")


def slice_assets(prefix: str, avi: Path, seq30: int) -> None:
    f0 = seq30 - 30
    print(f"[{prefix}] Detected seq0={f0} (seq30={seq30}), slicing 4 clips + stage + portrait...", flush=True)

    clips_dir = ROOT / "public" / "clips"
    stages_dir = ROOT / "public" / "stages"
    portraits_dir = ROOT / "public" / "portraits"
    clips_dir.mkdir(parents=True, exist_ok=True)
    stages_dir.mkdir(parents=True, exist_ok=True)
    portraits_dir.mkdir(parents=True, exist_ok=True)

    # Resolution-independent 16:9 HUD-free centered crop for Melee's Fixed Camera -> crisp 1280x720 HD!
    # Mathematically centered horizontally: x = (iw - out_w) / 2; y = 0.352*ih..0.752*ih (strictly above HUD)
    STAGE_CROP = "crop=iw*8/15:ih*2/5:(iw-iw*8/15)/2:ih*0.352,scale=1280:720:flags=lanczos"

    # 1. Empty stage (seq 15) — exact same framing as clips, zero HUD
    subprocess.run([
        "ffmpeg", "-y", "-v", "error", "-i", str(avi),
        "-vf", f"select='eq(n\\,{f0 + 15})',{STAGE_CROP}",
        "-frames:v", "1", str(stages_dir / f"{prefix}_empty.png"),
    ], check=True)

    # 2. Character portrait (seq 45, resolution-independent tight square crop around center-stage fighter)
    subprocess.run([
        "ffmpeg", "-y", "-v", "error", "-i", str(avi),
        "-vf", f"select='eq(n\\,{f0 + 45})',crop=iw*0.156:ih*0.208:(iw-iw*0.156)/2:ih*0.535,scale=256:256:flags=lanczos",
        "-frames:v", "1", str(portraits_dir / f"{prefix}.png"),
    ], check=True)

    # 3. Four 60fps max-quality H.264 MP4 clips (90 frames each, cue at exact frame 20!)
    segments = [
        ("INPLACE", f0 + 60, f0 + 149),
        ("LEFT",    f0 + 150, f0 + 239),
        ("RIGHT",   f0 + 240, f0 + 329),
        ("MISTECH", f0 + 330, f0 + 419),
    ]
    for suffix, s_f, e_f in segments:
        out_mp4 = clips_dir / f"{prefix}_{suffix}.mp4"
        subprocess.run([
            "ffmpeg", "-y", "-v", "error", "-i", str(avi),
            "-vf", f"trim=start_frame={s_f}:end_frame={e_f + 1},setpts=PTS-STARTPTS,{STAGE_CROP}",
            "-r", "60",
            "-c:v", "libx264", "-preset", "medium", "-crf", "14",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
            str(out_mp4),
        ], check=True)

    verify_assets(prefix, clips_dir, stages_dir)


def verify_assets(prefix: str, clips_dir: Path, stages_dir: Path) -> None:
    """Automated QA checks on captured outputs:
    1. Verify all 4 MP4s are exactly 1280x720 @ 60fps, 90 frames.
    2. Verify empty stage PNG has no solid-black clamped borders and is horizontally symmetric (centered).
    """
    for suffix in ("INPLACE", "LEFT", "RIGHT", "MISTECH"):
        mp4 = clips_dir / f"{prefix}_{suffix}.mp4"
        info = subprocess.check_output([
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height,r_frame_rate,nb_frames",
            "-of", "csv=p=0", str(mp4),
        ], text=True).strip()
        if info != "1280,720,60/1,90":
            raise RuntimeError(f"QA FAIL [{mp4.name}]: expected 1280,720,60/1,90, got {info}")

    # Sample empty stage PNG at 64x36 RGB to check horizontal symmetry & edge black bars
    stage_png = stages_dir / f"{prefix}_empty.png"
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(stage_png),
        "-vf", "scale=64:36", "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ])
    w, h = 64, 36
    # Check rightmost 3 columns in the stage-floor band (rows 24..34) aren't solid black clamped bars
    right_vals = [
        raw[(y * w + x) * 3 + c]
        for y in range(24, 35) for x in range(w - 3, w) for c in range(3)
    ]
    left_vals = [
        raw[(y * w + x) * 3 + c]
        for y in range(24, 35) for x in range(0, 3) for c in range(3)
    ]
    if sum(right_vals) / len(right_vals) < 8.0 or sum(left_vals) / len(left_vals) < 8.0:
        raise RuntimeError(f"QA FAIL [{stage_png.name}]: detected black clamped border on stage edge!")

    # Check horizontal symmetry of the stage platform band (rows 24..34)
    sym_diff = 0
    count = 0
    for y in range(24, 35):
        for x in range(w // 2):
            mx = w - 1 - x
            for c in range(3):
                sym_diff += abs(raw[(y * w + x) * 3 + c] - raw[(y * w + mx) * 3 + c])
                count += 1
    avg_sym_diff = sym_diff / count
    if avg_sym_diff > 35.0:
        raise RuntimeError(
            f"QA FAIL [{stage_png.name}]: stage looks off-center (left/right symmetry diff={avg_sym_diff:.1f})"
        )
    print(f"[{prefix}] QA PASS (1280x720@60fps, centered sym_diff={avg_sym_diff:.1f})", flush=True)


def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    for cid, prefix, ckind in FIGHTERS:
        if only and prefix not in only and cid not in only:
            continue
        avi = run_capture(prefix, ckind)
        seq30 = 223
        slice_assets(prefix, avi, seq30)
        # Clean up huge raw AVI after slicing
        shutil.rmtree(avi.parent, ignore_errors=True)
    print("ALL MELEE UNLOCKED ASSETS CAPTURED!", flush=True)


if __name__ == "__main__":
    main()
