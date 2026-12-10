# Tempo and key of wav files (mono 22050). Run in Blender's python (has numpy). Prints bpm candidates, root, duration.
import sys, wave, numpy as np
SR = 22050
def load(p):
    w = wave.open(p); n = w.getnframes(); x = np.frombuffer(w.readframes(n), dtype='<i2').astype(np.float32) / 32768
    return x
def bpm(x):
    H = 256; fr = len(x) // H
    # onset envelope: spectral flux on 1024 frames
    win = np.hanning(1024); prev = None; env = []
    for i in range(0, len(x) - 1024, H):
        s = np.abs(np.fft.rfft(x[i:i+1024] * win))
        if prev is not None: env.append(np.maximum(s - prev, 0).sum())
        prev = s
    env = np.array(env); env -= env.mean()
    ac = np.correlate(env, env, 'full')[len(env)-1:]
    fps = SR / H; best = []
    for b in np.arange(60, 180, 0.5):
        lag = fps * 60 / b
        i0 = int(lag); fr_ = lag - i0
        v = ac[i0] * (1-fr_) + ac[i0+1] * fr_
        v += 0.5 * (ac[int(2*lag)] if int(2*lag) < len(ac) else 0) + 0.25 * (ac[int(4*lag)] if int(4*lag) < len(ac) else 0)
        best.append((v / ac[0], b))
    best.sort(reverse=True)
    out = []
    for v, b in best:
        if all(abs(b - o) > 3 for _, o in out): out.append((v, b))
        if len(out) == 3: break
    return out
MAJ = np.array([6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88]); MIN = np.array([6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17])
def key(x):
    N = 8192; chroma = np.zeros(12); win = np.hanning(N)
    fr = np.fft.rfftfreq(N, 1/SR)
    ok = (fr > 65) & (fr < 2000); pc = (np.round(12*np.log2(fr[ok]/261.6256)) % 12).astype(int)
    for i in range(0, len(x) - N, N//2):
        s = np.abs(np.fft.rfft(x[i:i+N] * win))[ok]
        chroma += np.bincount(pc, weights=s**2, minlength=12)
    res = []
    for r in range(12):
        for name, prof in (('maj', MAJ), ('min', MIN)):
            res.append((np.corrcoef(chroma, np.roll(prof, r))[0, 1], r, name))
    res.sort(reverse=True); return res[:3], chroma
for p in sys.argv[sys.argv.index('--')+1:]:
    x = load(p); k, ch = key(x)
    print(p.split('/')[-1], 'sec %.1f' % (len(x)/SR), 'bpm', [(round(b,1), round(float(v),3)) for v, b in bpm(x)], 'key', [(r, n, round(float(v),3)) for v, r, n in k])
