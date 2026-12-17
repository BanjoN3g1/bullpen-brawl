import json,struct,io,numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
M=np.load('posmap.npy'); T=np.load('tex.npy').astype(np.float32)
L=T.mean(2); h=M[...,1]; z=M[...,2]
r,g,b=T[...,0],T[...,1],T[...,2]
sat=T.max(2)-T.min(2)
out=T.copy()
# shirt -> white
shirt=(b>r+6)&(L>95)&(h>0.45)&(h<0.9)
shirt=ndimage.binary_dilation(shirt,iterations=2)&(b>=r-4)&(L>80)&(h>0.45)&(h<0.9)
Ls=L[shirt]; top=np.percentile(Ls,90)
v=np.clip(196-(top-L)*0.7,110,200)
for c,k in enumerate((0.985,0.99,1.0)): out[...,c]=np.where(shirt,v*k,out[...,c])
# hair -> brown ; glasses frames -> skin
dark=(L<70)&(sat<45)&(h>0.855)
skin=(r>g+15)&(g>b)&(L>120)&(h>0.87)&(h<0.95)&(z>0.6)
sk=np.median(T[skin],axis=0); print('skin',sk)
eyewhite=(L>170)&(sat<40)&(h>0.9)&(h<0.94)&(z>0.7)
near_eye=ndimage.binary_dilation(eyewhite,iterations=5)
frames=dark&(h>0.893)&(h<0.943)&(z>0.55)&~near_eye
frames=ndimage.binary_dilation(frames,iterations=2)&(L<120)&(h>0.893)&(h<0.943)&(z>0.55)&~near_eye
hair=dark&~frames
k=np.clip(L/45,0.35,1.6)
for c,base in enumerate((128,86,54)): out[...,c]=np.where(hair,np.clip(base*k,0,255),out[...,c])
for c in range(3): out[...,c]=np.where(frames,sk[c]*0.97,out[...,c])
# also brown-shift mid-dark hair shading
hair2=(L>=70)&(L<110)&(sat<30)&(h>0.94)
for c,base in enumerate((150,104,68)): out[...,c]=np.where(hair2,np.clip(base*L/90,0,255),out[...,c])
# --- project the turnaround art onto the head: front view on the front half, back view on the back half
art=Image.open('/mnt/project-files/characters/aptr-turnaround.png').convert('RGB')
K=6
A=np.array(art.resize((art.width*K,art.height*K),Image.LANCZOS)).astype(np.float32)
x=M[...,0]
H0,H1=0.872,1.0
head=(h>H0-0.012)
yi=(42+(H1-h)/(H1-H0)*104)*K
u=(x-0.395)/0.208
xf=(152+u*82)*K; xb=(1191-u*81)*K
def samp(xi,yi):
    xi=np.clip(xi,0,A.shape[1]-1).astype(int); yi2=np.clip(yi,0,A.shape[0]-1).astype(int); return A[yi2,xi]
F=samp(xf,yi); B=samp(xb,yi)
bgc=np.array([225,229,232],np.float32)
# where the art shows background (silhouette mismatch) fall back to hair/skin already painted
fb=(np.abs(F-bgc).sum(2)<45); bb=(np.abs(B-bgc).sum(2)<45)
wf=np.clip((z-0.36)/0.14,0,1)  # 1 = front
proj=F*wf[...,None]+B*(1-wf[...,None])
bad=(fb&(wf>0.5))|(bb&(wf<=0.5))
fade=np.clip((h-(H0-0.012))/0.02,0,1)  # blend in above the collar
wgt=(head&~bad).astype(np.float32)*fade
out=out*(1-wgt[...,None])+proj*wgt[...,None]
img=Image.fromarray(out.clip(0,255).astype(np.uint8))
buf=io.BytesIO(); img.save(buf,'JPEG',quality=88); jpg=buf.getvalue()
img.resize((1024,1024)).save('tex_new.jpg')
src='/home/user/bullpen-brawl/public/models/sbh.glb'
bts=open(src,'rb').read(); jl=struct.unpack('<I',bts[12:16])[0]; j=json.loads(bts[20:20+jl]); bin0=20+jl+8; binl=struct.unpack('<I',bts[20+jl:24+jl])[0]; BIN=bts[bin0:bin0+binl]
ib=j['images'][0]['bufferView']; newbin=b''
for i,bv in enumerate(j['bufferViews']):
    data=jpg if i==ib else BIN[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']]
    while len(newbin)%4: newbin+=b'\0'
    bv['byteOffset']=len(newbin); bv['byteLength']=len(data); newbin+=data
while len(newbin)%4: newbin+=b'\0'
j['buffers'][0]['byteLength']=len(newbin)
js=json.dumps(j,separators=(',',':')).encode(); js+=b' '*((4-len(js)%4)%4)
o=b'glTF'+struct.pack('<II',2,12+8+len(js)+8+len(newbin))+struct.pack('<I',len(js))+b'JSON'+js+struct.pack('<I',len(newbin))+b'BIN\0'+newbin
open('/home/user/bullpen-brawl/public/models/aptr.glb','wb').write(o); print(len(o), shirt.sum(), hair.sum(), frames.sum())
