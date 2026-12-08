import numpy as np, onnxruntime as ort, subprocess, sys, time
SR=44100; SEG=343980; NFFT=4096; HL=1024
def load(path):
    raw=subprocess.run(['ffmpeg','-v','error','-i',path,'-f','f32le','-ac','2','-ar','44100','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.float32).reshape(-1,2).T.copy()
win=np.hanning(NFFT+1)[:-1].astype(np.float32)  # periodic hann
def stft(x):  # x: (C,T) -> (C,2048,le) complex, như demucs._spec
    C,T=x.shape; le=int(np.ceil(T/HL)); pad=HL//2*3
    xp=np.pad(x,((0,0),(pad,pad+le*HL-T)),mode='reflect')
    xp=np.pad(xp,((0,0),(NFFT//2,NFFT//2)),mode='reflect')   # center=True
    nfr=1+(xp.shape[1]-NFFT)//HL
    idx=np.arange(NFFT)[None,:]+HL*np.arange(nfr)[:,None]
    fr=xp[:,idx]*win
    z=np.fft.rfft(fr,axis=-1)/np.sqrt(NFFT)        # normalized=True
    z=np.transpose(z,(0,2,1))[:, :-1, :]           # (C,2048,nfr)
    return z[:,:,2:2+le]
def istft(z,length): # z: (S,C,2048,le) complex -> (S,C,length)
    S,C,Fr,le=z.shape
    z=np.pad(z,((0,0),(0,0),(0,1),(2,2)))
    pad=HL//2*3; L=HL*int(np.ceil(length/HL))+2*pad
    nfr=z.shape[-1]
    fr=np.fft.irfft(np.transpose(z,(0,1,3,2))*np.sqrt(NFFT),n=NFFT,axis=-1)*win  # (S,C,nfr,NFFT)
    out=np.zeros((S,C,HL*(nfr-1)+NFFT),np.float32); wsum=np.zeros(out.shape[-1],np.float32)
    for i in range(nfr):
        out[...,i*HL:i*HL+NFFT]+=fr[:,:,i]; wsum[i*HL:i*HL+NFFT]+=win**2
    out=out/np.maximum(wsum,1e-11); out=out[...,NFFT//2:-(NFFT//2)]
    return out[...,pad:pad+length]
def run(sess,seg,norm):
    C,T=seg.shape
    if T<SEG: seg=np.pad(seg,((0,0),(0,SEG-T)))
    z=stft(seg)
    cac=np.stack([z.real,z.imag],-1)                  # (C,Fr,T,2)
    cac=np.transpose(cac,(0,3,1,2)).reshape(1,4,2048,-1).astype(np.float32)
    m=seg
    if norm:
        mean,std=m.mean(),m.std(); m=(m-mean)/(1e-5+std)
        zm,zs=cac.mean(),cac.std(); cac=(cac-zm)/(1e-5+zs)
    out,xt=sess.run(None,{'input':m[None].astype(np.float32),'x':cac})
    S=out.shape[1]
    o=out.reshape(1,S,2,2,2048,-1)  # (B,S,C,2,Fr,T)
    zo=o[0,:,:,0]+1j*o[0,:,:,1]
    if norm: zo=zo*zs+zm
    xs=istft(zo,SEG)
    y=xs+(xt[0]*std+mean if norm else xt[0])
    return y[:,:,:T]
if __name__=='__main__':
    sess=ort.InferenceSession('models/htdemucs_embedded.onnx',providers=['CPUExecutionProvider'])
    x=load(sys.argv[1])[:, :SEG]
    for norm in (False,True):
        t=time.time(); y=run(sess,x,norm); dt=time.time()-t
        rec=y.sum(0); err=np.mean((rec-x[:,:rec.shape[1]])**2)/np.mean(x[:,:rec.shape[1]]**2)
        print('norm',norm,'sec',round(dt,1),'recon err dB',round(10*np.log10(err+1e-12),1),'stem rms',[round(float(np.sqrt((s**2).mean())),4) for s in y])
