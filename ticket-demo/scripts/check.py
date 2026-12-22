#!/usr/bin/env python3
"""check.py <final.mp4> [sheet.png]: reports dead stretches left and writes a contact sheet (one frame every 2 s)."""
import re, subprocess, sys
src = sys.argv[1]; sheet = sys.argv[2] if len(sys.argv) > 2 else src.rsplit('.', 1)[0] + '-sheet.png'
log = subprocess.run(['ffmpeg', '-hide_banner', '-i', src, '-vf', 'freezedetect=n=0.0002:d=1.2', '-af', 'silencedetect=n=-40dB:d=1.2',
                      '-f', 'null', '-'], capture_output=True, text=True).stderr
def iv(k):
    s = [float(x) for x in re.findall(k + r'_start: ([0-9.]+)', log)]; e = [float(x) for x in re.findall(k + r'_end: ([0-9.]+)', log)]
    e += [1e9] * (len(s) - len(e)); return list(zip(s, e))
dead = [(round(max(a, c), 1), round(min(b, d), 1)) for a, b in iv('freeze') for c, d in iv('silence') if min(b, d) - max(a, c) > 1.2]
print('frozen and silent > 1.2 s:', dead or 'none')
subprocess.check_call(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-vf', 'fps=1/2,scale=560:-1,tile=6x8', '-frames:v', '1', sheet])
print(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration,size:stream=codec_name,width,height',
                               '-of', 'default=nw=1', src]).decode().strip())
print('contact sheet:', sheet)
