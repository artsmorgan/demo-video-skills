#!/usr/bin/env python3
"""prep <src.json> <out.json> <audiodir>: one spoken clip per subtitle/narration, each held for its length.
   mux <crudo-dir> <video.mp4> <out.mp4>: lays the clips over the video at the moment each one started."""
import json, subprocess, sys, os, hashlib
VOICE, RATE = 'Samantha', '178'
def dur(f):
    return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f]).strip())
def clip(adir, spoken):
    wav = os.path.join(adir, hashlib.md5((VOICE+RATE+spoken).encode()).hexdigest()[:12] + '.wav')
    if not os.path.exists(wav):
        aiff = wav[:-4] + '.aiff'
        subprocess.check_call(['say','-v',VOICE,'-r',RATE,'-o',aiff,spoken])
        subprocess.check_call(['ffmpeg','-y','-loglevel','error','-i',aiff,'-ar','44100','-ac','2',wav]); os.remove(aiff)
    return wav
def prep(src, out, adir):
    os.makedirs(adir, exist_ok=True)
    g = json.load(open(src))
    for p in g['pasos']:
        d = p.get('dictar')
        if d:
            wav = os.path.join(adir, 'mic-' + hashlib.md5(d['texto'].encode()).hexdigest()[:12] + '.wav')
            if not os.path.exists(wav):
                subprocess.check_call(['say','-v','Daniel','-r','165','-o',wav[:-4]+'.aiff',d['texto']])
                subprocess.check_call(['ffmpeg','-y','-loglevel','error','-i',wav[:-4]+'.aiff','-ar','44100','-ac','1',wav]); os.remove(wav[:-4]+'.aiff')
            d['audio'] = wav; d['durMs'] = int(dur(wav)*1000)
        if p.get('narrar'):
            wav = clip(adir, p['narrar']); p['audio'] = wav; p.setdefault('ms', int(dur(wav)*1000) + 450)
        t = p.get('subtitulo')
        if not t: continue
        wav = clip(adir, p.pop('voz', t))
        p['audio'] = wav
        p.setdefault('ms', int(dur(wav)*1000) + 450)
    json.dump(g, open(out,'w'), indent=1)
    print('narration clips:', sum(1 for p in g['pasos'] if p.get('audio')))
def mux(crudo, video, out):
    m = json.load(open(os.path.join(crudo,'subtitulos.json')))
    clips = [(max(0,(x['at']-m['base'])/1000 - m['skip']), x['audio']) for x in m['marcas'] if x.get('audio')]
    args = ['ffmpeg','-y','-loglevel','error','-i',video]
    for _, f in clips: args += ['-i', f]
    fc = ';'.join(f'[{i+1}:a]adelay={int(t*1000)}:all=1[a{i}]' for i,(t,_) in enumerate(clips))
    fc += ';' + ''.join(f'[a{i}]' for i in range(len(clips))) + f'amix=inputs={len(clips)}:normalize=0:dropout_transition=0,apad[a]'
    args += ['-filter_complex', fc, '-map','0:v','-map','[a]','-c:v','copy','-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart', out]
    subprocess.check_call(args); print('muxed', out, 'clips', len(clips))
if __name__ == '__main__':
    {'prep': prep, 'mux': mux}[sys.argv[1]](*sys.argv[2:])
