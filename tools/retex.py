import json,struct,sys,io
import numpy as np
from PIL import Image
from scipy import ndimage
src='/home/user/bullpen-brawl/public/models/sbh.glb'
b=open(src,'rb').read()
jl=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+jl]); bin0=20+jl+8; binl=struct.unpack('<I',b[20+jl:24+jl])[0]
BIN=b[bin0:bin0+binl]
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def acc(i):
    a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]; dt=CT[a['componentType']]; n=NC[a['type']]
    off=bv.get('byteOffset',0)+a.get('byteOffset',0); st=bv.get('byteStride',0)
    if st and st!=np.dtype(dt).itemsize*n:
        raw=np.frombuffer(BIN,np.uint8,st*a['count'],off).reshape(a['count'],st)[:, :np.dtype(dt).itemsize*n]
        arr=np.frombuffer(raw.tobytes(),dt).reshape(a['count'],n)
    else: arr=np.frombuffer(BIN,dt,a['count']*n,off).reshape(a['count'],n)
    arr=arr.astype(np.float64)
    if a.get('normalized'): arr/=np.iinfo(dt).max
    return arr
p=j['meshes'][0]['primitives'][0]
P=acc(p['attributes']['POSITION']); UV=acc(p['attributes']['TEXCOORD_0']); I=acc(p['indices']).astype(int).reshape(-1,3)
print(P.min(0),P.max(0),UV.min(0),UV.max(0),len(I))
# texture transform?
print(j['materials'][0], j.get('textures'), [n for n in j['nodes'] if 'mesh' in n])
im_i=j['images'][0]; bv=j['bufferViews'][im_i['bufferView']]
tex=np.array(Image.open(io.BytesIO(BIN[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']])).convert('RGB')); S=tex.shape[0]
# normalise position 0..1
Pn=(P-P.min(0))/(P.max(0)-P.min(0))
# sample points per triangle
ws=[]
for a in np.linspace(0,1,7):
    for c in np.linspace(0,1-a,max(1,int(round((1-a)*6))+1)): ws.append((a,c,1-a-c))
ws=np.array(ws)
tu=UV[I]; tp=Pn[I]
uv=np.einsum('kw,twc->tkc',ws,tu).reshape(-1,2); pp=np.einsum('kw,twc->tkc',ws,tp).reshape(-1,3)
x=np.clip((uv[:,0]*S).astype(int),0,S-1); y=np.clip((uv[:,1]*S).astype(int),0,S-1)
M=np.full((S,S,3),np.nan); M[y,x]=pp
mask=np.isnan(M[...,0]); idx=ndimage.distance_transform_edt(mask,return_distances=False,return_indices=True)
M=M[idx[0],idx[1]]
# dominant bone per vertex -> part label per texel
skin=j['skins'][0]; names=[j['nodes'][n].get('name','') for n in skin['joints']]
J=acc(p['attributes']['JOINTS_0']).astype(int); Wt=acc(p['attributes']['WEIGHTS_0'])
dom=J[np.arange(len(J)),Wt.argmax(1)]
def part(n):
    if n.startswith('Left') and any(k in n for k in ('Arm','Hand')): return 1
    if n.startswith('Right') and any(k in n for k in ('Arm','Hand')): return 2
    if n in ('Head','neck'): return 3
    if any(k in n for k in ('UpLeg','Leg','Foot','Toe')): return 4
    return 0
plab=np.array([part(names[d]) for d in dom])
print('names',names); print('counts',np.bincount(plab))
# a triangle takes the label of its first vertex; shoulders (clavicle bone) count as torso unless far out
lab_s=np.repeat(plab[I][:,0],len(ws))
Lm=np.full((S,S),-1,np.int16); Lm[y,x]=lab_s
Lm=Lm[idx[0],idx[1]]
np.save('labels.npy',Lm); np.save('extent.npy',P.max(0)-P.min(0))
np.save('posmap.npy',M.astype(np.float32)); np.save('tex.npy',tex)
print('axis extents',P.max(0)-P.min(0))
