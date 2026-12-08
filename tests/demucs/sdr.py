import numpy as np, onnxruntime as ort
from demucs_proto import *
rng=np.random.default_rng(1)
v=load('voice.wav')[:, :SEG]; v=v/np.abs(v).max()*0.5
t=np.arange(SEG)/SR
def note(f,ph=0): return sum(np.sin(2*np.pi*f*k*t+ph)/k for k in range(1,6))
chord=sum(note(f) for f in (220,277.2,329.6))*0.08*(0.6+0.4*np.sin(2*np.pi*0.5*t))
bass=np.sin(2*np.pi*55*t)*0.25*(np.sin(2*np.pi*2*t)>0)
kick=np.zeros(SEG); 
for s in range(0,SEG,int(SR*0.5)): n=min(6000,SEG-s); kick[s:s+n]+=np.sin(2*np.pi*(120-80*np.arange(n)/n)*np.arange(n)/SR)*np.exp(-np.arange(n)/1500)*0.5
hat=np.zeros(SEG)
for s in range(int(SR*0.25),SEG,int(SR*0.5)): n=min(3000,SEG-s); hat[s:s+n]+=rng.standard_normal(n)*np.exp(-np.arange(n)/500)*0.15
music=np.stack([chord+bass+kick+hat, np.roll(chord,200)+bass+kick+hat*0.8]) 
mix=v+music
def sisdr(est,ref):
    est=est-est.mean(); ref=ref-ref.mean(); a=(est*ref).sum()/(ref*ref).sum(); e=a*ref
    return 10*np.log10((e**2).sum()/(((est-e)**2).sum()+1e-12))
sess=ort.InferenceSession('models/htdemucs_embedded.onnx',providers=['CPUExecutionProvider'])
y=run(sess,mix.astype(np.float32),False)
voc=y[3]; acc=y[:3].sum(0)
mid=(mix[0]+mix[1])/2; side=(mix[0]-mix[1])/2
print('Demucs  vocals SI-SDR  %.1f dB | accompaniment %.1f dB'%(sisdr(voc.ravel(),v.ravel()),sisdr(acc.ravel(),music.ravel())))
print('mix gốc vocals SI-SDR  %.1f dB'%sisdr(mix.ravel(),v.ravel()))
# baseline: giữ kênh giữa (giọng = mid) / bỏ giọng = side
print('Kênh giữa  vocals %.1f dB | accompaniment(side) %.1f dB'%(sisdr(np.stack([mid,mid]).ravel(),v.ravel()),sisdr(np.stack([side,-side]).ravel(),music.ravel())))
