#!/usr/bin/env python3
"""finish.py <video-with-audio.mp4> <raw-dir> <out.mp4>

Turns a recorded take into a deliverable with no dead air:
  1. starts at the title card (the first card/subtitle mark the recorder logged),
  2. removes every stretch that is both visually frozen and silent (keeps 0.35 s of it),
  3. plays the remaining silent stretches (typing, "thinking" spinners) at 2x,
  4. re-encodes H.264 30 fps + AAC, faststart.
Narrated stretches are never cut or sped up, so voice and picture stay in sync.
"""
import json, os, re, subprocess, sys

FREEZE_NOISE = 0.0002   # low enough that typing counts as motion
MIN_DEAD = 0.9          # frozen + silent longer than this is cut
SPEED_SILENT = 2.0      # silent but moving stretches longer than 2 s play at this speed

def dur(f):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]))

def intervals(log, kind, total):
    s = [float(x) for x in re.findall(kind + r'_start: ([0-9.]+)', log)]
    e = [float(x) for x in re.findall(kind + r'_end: ([0-9.]+)', log)]
    e += [total] * (len(s) - len(e))
    return list(zip(s, e))

def render(src, segs, out):
    fc = ''
    for i, (a, b, k) in enumerate(segs):
        fc += f'[0:v]trim={a:.3f}:{b:.3f},setpts=(PTS-STARTPTS)/{k}[v{i}];'
        fc += f'[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS' + (f',atempo={k}' if k != 1 else '') + f'[a{i}];'
    fc += ''.join(f'[v{i}][a{i}]' for i in range(len(segs))) + f'concat=n={len(segs)}:v=1:a=1[v][a]'
    script = out + '.fc.txt'
    open(script, 'w').write(fc)
    subprocess.check_call(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-filter_complex_script', script,
                           '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30',
                           '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out])
    os.remove(script)

def main(src, raw, out):
    marks = json.load(open(os.path.join(raw, 'subtitulos.json')))
    first = min(m['at'] for m in marks['marcas'])
    start = max(0.0, (first - marks['base']) / 1000 - marks['skip'] - 0.1)
    total = dur(src)
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', src, '-vf', f'freezedetect=n={FREEZE_NOISE}:d=0.8',
                          '-af', 'silencedetect=n=-40dB:d=0.8', '-f', 'null', '-'], capture_output=True, text=True).stderr
    cuts = sorted((max(a, c) + 0.2, min(b, d) - 0.15)
                  for a, b in intervals(log, 'freeze', total) for c, d in intervals(log, 'silence', total)
                  if min(b, d) - max(a, c) > MIN_DEAD)
    keep, t = [], start
    for x, y in cuts:
        if y <= t:
            continue
        if max(x, t) > t:
            keep.append((t, max(x, t), 1))
        t = y
    keep.append((t, total, 1))
    tmp = out + '.pass1.mp4'
    render(src, keep, tmp)
    # pass 2: speed up what is still silent (typing, waiting on the app)
    total = dur(tmp)
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', tmp, '-af', 'silencedetect=n=-40dB:d=2', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    segs, t = [], 0.0
    for a, b in intervals(log, 'silence', total):
        a, b = a + 0.3, b - 0.3
        if b - a < 1.5:
            continue
        if a > t:
            segs.append((t, a, 1))
        segs.append((a, b, SPEED_SILENT))
        t = b
    segs.append((t, total, 1))
    render(tmp, segs, out)
    os.remove(tmp)
    print(f'{out}: {dur(out):.1f}s (from {dur(src):.1f}s)')

if __name__ == '__main__':
    main(*sys.argv[1:4])
