"""Sons do ELO, sintetizados do zero (sem amostra de terceiros).
Assinatura: ré-lá-mi, duas quintas presas pela mesma nota (o lá), como os dois elos da logo.
Uso: python3 scripts/som/gera.py pasta-de-saida"""
import sys, os, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile

SR = 44100
rng = np.random.default_rng(1207)
N = {n: 440 * 2 ** ((i - 9) / 12) for i, n in enumerate(['C4','C#4','D4','D#4','E4','F4','F#4','G4','G#4','A4','A#4','B4'])}
def hz(n): o = int(n[-1]); return N[n[:-1] + '4'] * 2 ** (o - 4)
def st(a, x, t, pan=0.0, g=1.0):
    """Soma o som mono ou estéreo x em a, no tempo t (s)."""
    i = int(t * SR); x = x if x.ndim == 2 else np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * 1.414
    n = min(len(x), len(a) - i)
    if n > 0: a[i:i + n] += x[:n] * g
def band(x, lo=None, hi=None, o=2):
    if lo: x = sosfilt(butter(o, lo, 'high', fs=SR, output='sos'), x, axis=0)
    if hi: x = sosfilt(butter(o, hi, 'low', fs=SR, output='sos'), x, axis=0)
    return x
def modal(f, dur, ratios, amps, t60, det=0.0, atk=0.0015):
    t = np.arange(int(dur * SR)) / SR; y = np.zeros_like(t)
    for r, a, d in zip(ratios, amps, t60):
        if f * r < 17000: y += a * np.sin(2 * np.pi * f * r * (1 + det) * t + rng.uniform(0, .6)) * 10 ** (-3 * t / d)
    e = np.minimum(1, t / atk); fim = np.minimum(1, (dur - t) / .03)
    return y * e * np.clip(fim, 0, 1)
def baque(f, dur=.012, g=.22):
    """Toque do martelo: chiado curtíssimo que dá corpo ao ataque."""
    n = int(dur * SR); return band(rng.normal(size=n) * np.exp(-np.arange(n) / (n / 5)), 1200, min(9000, f * 6)) * g
def sino(f, dur=2.4, brilho=1.0, g=1.0):
    k = (880 / f) ** .35
    am = [1, .42 * brilho, .26 * brilho, .12 * brilho, .05 * brilho]; d60 = np.array([2.6, 1.7, .9, .42, .2]) * k
    l = modal(f, dur, [1, 2.0, 2.76, 5.40, 8.93], am, d60, -.0006); r = modal(f, dur, [1, 2.0, 2.76, 5.40, 8.93], am, d60, .0006)
    corpo = modal(f / 2, dur, [1], [.16], [1.1 * k]); x = np.stack([l + corpo, r + corpo], 1); h = baque(f); x[:len(h)] += h[:, None]
    return x * .34 * g
def madeira(f, dur=.5, g=1.0):
    x = modal(f, dur, [1, 3.93, 9.2], [1, .24, .07], [.42, .13, .05], atk=.0008); h = baque(f, .006, .3); x[:len(h)] += h; return x * .5 * g
def estalo(f, g=1.0):
    """Estalo do fecho da pulseira: clique seco com um fio de nota."""
    n = int(.075 * SR); t = np.arange(n) / SR
    ch = rng.normal(size=n) * np.exp(-t / .0032); s = band(ch, f * 1.4, min(f * 5, 15000)) * .9
    nota = np.sin(2 * np.pi * (f * t + f * .004 * (1 - np.exp(-t / .004)))) * np.exp(-t / .013)
    ar = np.sin(2 * np.pi * f * 2.71 * t) * np.exp(-t / .006) * .4
    return (s + nota * .75 + ar) * np.minimum(1, t / .0004) * .42 * g
def cama(notas, dur, atk=.25, rel=.7, g=1.0, corte=2200):
    t = np.arange(int(dur * SR)) / SR; out = np.zeros((len(t), 2))
    for i, n in enumerate(notas):
        for c, d in ((0, -.0022), (1, .0022)):
            f = hz(n) * (1 + d + i * .0003); out[:, c] += sum(np.sin(2 * np.pi * f * h * t + i * 1.3 + c) / h ** 1.9 for h in range(1, 7))
    e = np.minimum(1, t / atk) ** 1.5 * np.clip((dur - t) / rel, 0, 1) ** 1.6
    return band(out * e[:, None] / len(notas), 120, corte) * .3 * g
def sala(x, mix=.16, dur=1.3):
    n = int(dur * SR); t = np.arange(n) / SR
    ir = np.stack([band(rng.normal(size=n), 320, 6500) * 10 ** (-3 * t / dur) for _ in (0, 1)], 1); ir[:int(.012 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum(0))
    w = np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], 1); return x + w * mix * 1.6
def novo(d): return np.zeros((int(d * SR), 2))

def assinatura(a, t0, g=1.0, passo=.13):
    """Ré-lá-mi: os dois elos. O lá soa duas vezes, uma em cada elo."""
    st(a, sino(hz('D5'), 2.4), t0, g=.85 * g); st(a, sino(hz('A5'), 2.4), t0 + passo, g=.8 * g)
    st(a, sino(hz('E6'), 2.6, .8), t0 + passo * 2, g=.85 * g); st(a, sino(hz('A5'), 2.4, .5), t0 + passo * 2 + .012, g=.4 * g)

SONS = {}
def som(f): SONS[f.__name__] = f; return f

@som
def abertura():
    a = novo(2.7); st(a, cama(['D3', 'A3', 'E4', 'F#4'], 2.5, .3, 1.4), 0, g=1.0); st(a, estalo(1174), .16, -.35, .8); st(a, estalo(1760), .235, .35, .8); assinatura(a, .3); return sala(a, .2)
@som
def van_saiu():
    a = novo(4.2); esc = ['D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6', 'A6', 'B6', 'D7', 'E7']; t = .04
    for i, n in enumerate(esc):  # doze estalos que aceleram e cruzam da esquerda para a direita
        st(a, estalo(hz(n)), t, -.85 + 1.7 * i / 11, 1.0 + .35 * i / 11); st(a, madeira(hz(n) / 2, .22), t, -.85 + 1.7 * i / 11, .13 + .15 * i / 11); t += .155 * .895 ** i
    b = t + .05; st(a, cama(['D3', 'A3', 'D4', 'F#4', 'A4'], 2.9, .12, 1.9), b - .05, g=1.15); st(a, sino(hz('D6'), 2.8, 1.25), b, g=1.15); st(a, sino(hz('D5'), 2.6), b, g=.7)
    for n, d in (('A5', .36), ('B5', .54), ('E6', .72)): st(a, sino(hz(n), 2.3, .7), b + d, g=.72)
    st(a, sino(hz('A5'), 2.2, .5), b + .735, g=.35); return sala(a, .2)
@som
def chegando():
    a = novo(2.9)
    for k in (0, .62): st(a, sino(hz('E6'), 2, 1.1), .03 + k, -.2, .9); st(a, sino(hz('A5'), 2, .9), .21 + k, .2, .9); st(a, estalo(1320), .03 + k, -.3, .45); st(a, estalo(1760), .21 + k, .3, .45)
    st(a, sino(hz('D6'), 2.0, .8), 1.27, g=.8); st(a, cama(['D4', 'A4'], 1.7, .1, 1.2), .9, g=.7); return sala(a, .17)
@som
def embarcou():
    a = novo(1.7); st(a, estalo(1174), .02, -.25, 1.1); st(a, estalo(1760), .075, .25, 1.2); st(a, sino(hz('A5'), 1.4, .8), .12, g=.85); st(a, sino(hz('E6'), 1.5, .8), .245, g=.95); st(a, madeira(hz('D4'), .5), .12, g=.4); return sala(a, .14)
@som
def desembarcou():
    a = novo(2.2); st(a, sino(hz('E6'), 1.4, .7), .02, g=.8); st(a, sino(hz('A5'), 1.6, .8), .155, g=.85); st(a, sino(hz('D5'), 2.0, .8), .30, g=1); st(a, madeira(hz('D4'), .6), .30, g=.5); st(a, cama(['D4', 'F#4', 'A4'], 1.6, .12, 1.2), .3, g=.75); return sala(a, .17)
@som
def nao_embarcou():
    a = novo(1.8)
    for t, n in ((.02, 'B4'), (.24, 'B4'), (.46, 'G4')): st(a, madeira(hz(n), .6), t, g=1.05); st(a, sino(hz(n), 1.2, .5), t, g=.55)
    return sala(a, .12)
@som
def alerta():
    a = novo(2.6)
    for r in (0, .85):
        for i, n in enumerate(('A5', 'D#6', 'A5', 'D#6')): st(a, sino(hz(n), .7, 1.5), .02 + r + i * .13, g=1.0); st(a, madeira(hz(n) / 2, .25), .02 + r + i * .13, g=.7)
    return sala(a, .08, .7)
@som
def ocorrencia():
    a = novo(1.6); st(a, madeira(hz('F#4'), .5), .02, -.2, .9); st(a, madeira(hz('A4'), .5), .13, .2, .9); st(a, sino(hz('F#5'), 1.3, .6), .26, g=.8); st(a, sino(hz('B5'), 1.3, .5), .265, g=.4); return sala(a, .13)
@som
def encontrada():
    a = novo(2.8)
    for i, n in enumerate(('D5', 'A5', 'E6', 'F#6')): st(a, sino(hz(n), 1.8, .9), .02 + i * .11, g=.85); st(a, estalo(hz(n) * 2 if i < 2 else hz(n)), .02 + i * .11, -.4 + i * .27, .5)
    st(a, sino(hz('A6'), 1.8, .7), .62, g=.7); st(a, sino(hz('A5'), 1.8, .7), .62, g=.6); st(a, cama(['D4', 'A4', 'E5'], 2.2, .1, 1.4), .3, g=.9); return sala(a, .18)
@som
def chamada():
    a = novo(3.2)  # toca em laço
    for r in (0, .72):
        for i, n in enumerate(('D5', 'A5', 'E6', 'A5')): st(a, madeira(hz(n), .45), .02 + r + i * .115, (-.3, .3, -.3, .3)[i], .7); st(a, sino(hz(n), 1.1, .9), .02 + r + i * .115, g=.62)
    st(a, sino(hz('F#6'), 1.5, .8), 1.46, g=.75); st(a, sino(hz('A5'), 1.5, .8), 1.46, g=.6); return sala(a, .14)
@som
def aviso():
    a = novo(1.4); st(a, estalo(1760), .015, 0, .5); st(a, sino(hz('A5'), 1.2, .6), .03, g=.7); st(a, sino(hz('E6'), 1.2, .5), .12, g=.6); return sala(a, .14)
@som
def pagamento():
    a = novo(2.2)
    for i, n in enumerate(('D6', 'F#6', 'A6')): st(a, estalo(hz(n)), .015 + i * .055, -.4 + i * .4, .8)
    st(a, sino(hz('A5'), 1.6, 1), .2, g=.8); st(a, sino(hz('D6'), 1.8, 1), .3, g=.95); st(a, sino(hz('F#6'), 1.6, .7), .3, g=.4); st(a, cama(['D4', 'A4', 'D5'], 1.7, .08, 1.2), .25, g=.8); return sala(a, .16)
@som
def leitura_ok():
    a = novo(.75); st(a, estalo(1760), .008, 0, 1.2); st(a, sino(hz('A5'), .6, 1), .03, g=.95); st(a, sino(hz('E6'), .6, 1), .095, g=1.05); return sala(a, .07, .6)
@som
def leitura_erro():
    a = novo(.8)
    for t in (.01, .15): st(a, madeira(hz('D#4'), .35), t, g=1.2); st(a, madeira(hz('D4'), .35), t, g=1.0)
    return sala(a, .06, .5)
@som
def proxima_parada():
    a = novo(1.5); st(a, sino(hz('D6'), 1.1, .7), .02, g=.75); st(a, sino(hz('A5'), 1.2, .7), .17, g=.8); st(a, madeira(hz('D4'), .4), .17, g=.35); return sala(a, .12)
@som
def chegou_parada():
    a = novo(1.8); st(a, madeira(hz('A4'), .4), .02, g=.6); st(a, sino(hz('A5'), 1.3, .9), .02, g=.8); st(a, sino(hz('D6'), 1.5, .9), .15, g=.95); st(a, sino(hz('F#5'), 1.5, .5), .15, g=.45); return sala(a, .13)
@som
def portaria():
    a = novo(2.4)
    for k in (0, .5): st(a, sino(hz('F#5'), 1.7, 1.1), .02 + k, -.15, .95); st(a, sino(hz('D5'), 1.8, 1.1), .24 + k, .15, 1)
    return sala(a, .16)
@som
def sucesso():
    a = novo(1.2); st(a, estalo(1480), .01, -.2, .6); st(a, madeira(hz('A4'), .3), .02, g=.5); st(a, sino(hz('D6'), 1.0, .6), .08, g=.7); return sala(a, .12)
@som
def toque():
    a = novo(.16); st(a, estalo(1568), .003, 0, .5); return a
@som
def botao():
    a = novo(.2); st(a, estalo(988), .003, 0, .5); st(a, estalo(1480), .036, 0, .4); return a

# volume percebido alvo de cada som (dB RMS da parte mais forte)
ALVO = {'toque': -31, 'botao': -30, 'aviso': -21, 'sucesso': -22, 'alerta': -14, 'chamada': -16, 'van_saiu': -17, 'chegando': -17, 'abertura': -19, 'leitura_ok': -15, 'leitura_erro': -16, 'portaria': -15}
def final(nome, a):
    a = band(a, 70, 16500); w = int(.2 * SR) if len(a) > SR * .3 else int(.03 * SR)
    p = np.convolve((a ** 2).mean(1), np.ones(w) / w, 'valid').max(); a = a * 10 ** ((ALVO.get(nome, -18) - 10 * np.log10(p + 1e-12)) / 20)
    a = np.tanh(a * 1.05) / 1.05 if np.abs(a).max() > .75 else a
    a *= min(1, .89 / np.abs(a).max()); f = int(min(.12, len(a) / SR * .25) * SR); a[-f:] *= np.linspace(1, 0, f)[:, None] ** 2; return a

if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for nome, fn in SONS.items():
        a = final(nome, fn()); wavfile.write(f'{out}/{nome}.wav', SR, (a * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{out}/{nome}.wav', '-c:a', 'libmp3lame', '-q:a', '3', f'{out}/{nome}.mp3'], check=True)
        print(f'{nome:16s} {len(a)/SR:4.2f}s pico {20*np.log10(np.abs(a).max()):6.1f} dB  {os.path.getsize(f"{out}/{nome}.mp3")//1024} KB')
