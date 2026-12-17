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
# --- wrap the turnaround art onto the body, legs and arms (the mesh is in A-pose, the art has arms down,
# so arms are mapped along their own axis)
artB=Image.open('/mnt/project-files/characters/aptr-turnaround.png').convert('RGB')
KB=5
AB=np.array(artB.resize((artB.width*KB,artB.height*KB),Image.LANCZOS)).astype(np.float32)
bgB=np.array([225,229,232],np.float32)
tone=lambda a: np.where(a>170,170+(a-170)*0.42,a)
Lm=np.load('labels.npy'); EX=np.load('extent.npy'); PR=M*EX
def sampB(xi,yi):
    xi=np.clip(xi*KB,0,AB.shape[1]-1).astype(int); yi=np.clip(yi*KB,0,AB.shape[0]-1).astype(int); return AB[yi,xi]
hh=PR[...,1]
ymap=np.interp(hh,[0,1.15,1.66,1.744,2.0],[726,345,172,146,42])
cx=EX[0]/2; SX=335*0.93
dxm=PR[...,0]-cx
Fb=sampB(193+dxm*SX,ymap); Bb=sampB(1150-dxm*SX,ymap)
wfb=np.clip((PR[...,2]-0.12)/0.08,0,1)[...,None]
body=((Lm==0)|(Lm==4))&(hh<1.75)
projb=Fb*wfb+Bb*(1-wfb)
badb=((np.abs(Fb-bgB).max(2)<7)&(wfb[...,0]>0.5))|((np.abs(Bb-bgB).max(2)<7)&(wfb[...,0]<=0.5))
mb=(body&~badb)[...,None]
out=np.where(mb,tone(projb),out)
ARMS={1:dict(front=((277,180),(286,455)),back=((1063,180),(1058,455)),sgn=1), 2:dict(front=((112,180),(100,455)),back=((1240,180),(1246,455)),sgn=-1)}
for lab,cfg in ARMS.items():
    m=(Lm==lab); pts=PR[m]; c=pts.mean(0)
    u_,s_,vt=np.linalg.svd(pts-c,full_matrices=False); ax=vt[0]
    if ax[1]>0: ax=-ax
    rel=PR-c; t=rel@ax; tt=t[m]; t0,t1=np.percentile(tt,0.5),np.percentile(tt,99.5)
    tn=np.clip((t-t0)/(t1-t0),0,1)
    perp=np.array([-ax[1],ax[0],0.0]); perp/=np.linalg.norm(perp)
    if perp[0]*cfg['sgn']<0: perp=-perp           # outward from the body
    nrm=np.cross(ax,perp); 
    if nrm[2]<0: nrm=-nrm                           # toward the camera
    v=rel@perp; d=rel@nrm
    SA=270*0.9
    def line(pp,outsign):
        (xa,ya),(xb,yb)=pp
        return xa+(xb-xa)*tn+outsign*v*SA, ya+(yb-ya)*tn
    xf,yf=line(cfg['front'],cfg['sgn']); xb2,yb2=line(cfg['back'],-cfg['sgn'])
    Fa=sampB(xf,yf); Ba=sampB(xb2,yb2)
    wa=np.clip(d/0.03+0.5,0,1)[...,None]
    pa=Fa*wa+Ba*(1-wa)
    bada=((np.abs(Fa-bgB).max(2)<7)&(wa[...,0]>0.5))|((np.abs(Ba-bgB).max(2)<7)&(wa[...,0]<=0.5))
    out=np.where((m&~bada)[...,None],tone(pa),out)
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
