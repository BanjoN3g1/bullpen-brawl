"""Retarget clips from a source rig onto a target (Mixamo-style) rig. Output: local rotations per target bone."""
import numpy as np
from rig import *

TGT_BONES = ['Hips', 'Spine02', 'Spine01', 'Spine', 'neck', 'Head',
             'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
             'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase']
TGT_CHILD = {'Hips': 'Spine02', 'Spine02': 'Spine01', 'Spine01': 'Spine', 'Spine': 'neck', 'neck': 'Head', 'Head': None,
             'LeftShoulder': 'LeftArm', 'LeftArm': 'LeftForeArm', 'LeftForeArm': 'LeftHand', 'LeftHand': 'LeftForeArm^',
             'RightShoulder': 'RightArm', 'RightArm': 'RightForeArm', 'RightForeArm': 'RightHand', 'RightHand': 'RightForeArm^',
             'LeftUpLeg': 'LeftLeg', 'LeftLeg': 'LeftFoot', 'LeftFoot': 'LeftToeBase', 'LeftToeBase': 'LeftFoot^',
             'RightUpLeg': 'RightLeg', 'RightLeg': 'RightFoot', 'RightFoot': 'RightToeBase', 'RightToeBase': 'RightFoot^'}
def canon(b):
    if b in ('Hips', 'Spine02', 'Spine01', 'Spine', 'neck'): return np.array([0, 1.0, 0])
    if b.startswith('Left') and ('Arm' in b or 'Shoulder' in b): return np.array([1.0, 0, 0])
    if b.startswith('Right') and ('Arm' in b or 'Shoulder' in b): return np.array([-1.0, 0, 0])
    if 'UpLeg' in b or b.endswith('Leg'): return np.array([0, -1.0, 0])
    return None  # feet: use the target's own rest direction

KAYKIT = {'ref': 'T-Pose', 'map': {'Hips': 'hips', 'Spine02': 'spine', 'Spine': 'chest', 'Head': 'head',
    'LeftArm': 'upperarm.l', 'LeftForeArm': 'lowerarm.l', 'LeftHand': 'hand.l', 'RightArm': 'upperarm.r', 'RightForeArm': 'lowerarm.r', 'RightHand': 'hand.r',
    'LeftUpLeg': 'upperleg.l', 'LeftLeg': 'lowerleg.l', 'LeftFoot': 'foot.l', 'LeftToeBase': 'toes.l',
    'RightUpLeg': 'upperleg.r', 'RightLeg': 'lowerleg.r', 'RightFoot': 'foot.r', 'RightToeBase': 'toes.r'},
    'child': {'hips': 'spine', 'spine': 'chest', 'chest': 'head', 'upperarm.l': 'lowerarm.l', 'lowerarm.l': 'wrist.l', 'upperarm.r': 'lowerarm.r', 'lowerarm.r': 'wrist.r',
              'upperleg.l': 'lowerleg.l', 'lowerleg.l': 'foot.l', 'foot.l': 'toes.l', 'upperleg.r': 'lowerleg.r', 'lowerleg.r': 'foot.r', 'foot.r': 'toes.r'},
    'hips': 'hips', 'legs': ('upperleg.l', 'foot.l'), 'eff': ['hand.l', 'hand.r', 'toes.l', 'toes.r']}
UAL = {'ref': 'A_TPose', 'map': {'Hips': 'DEF-hips', 'Spine02': 'DEF-spine.001', 'Spine01': 'DEF-spine.002', 'Spine': 'DEF-spine.003', 'neck': 'DEF-neck', 'Head': 'DEF-head',
    'LeftShoulder': 'DEF-shoulder.L', 'LeftArm': 'DEF-upper_arm.L', 'LeftForeArm': 'DEF-forearm.L', 'LeftHand': 'DEF-hand.L',
    'RightShoulder': 'DEF-shoulder.R', 'RightArm': 'DEF-upper_arm.R', 'RightForeArm': 'DEF-forearm.R', 'RightHand': 'DEF-hand.R',
    'LeftUpLeg': 'DEF-thigh.L', 'LeftLeg': 'DEF-shin.L', 'LeftFoot': 'DEF-foot.L', 'LeftToeBase': 'DEF-toe.L',
    'RightUpLeg': 'DEF-thigh.R', 'RightLeg': 'DEF-shin.R', 'RightFoot': 'DEF-foot.R', 'RightToeBase': 'DEF-toe.R'},
    'child': {'DEF-hips': 'DEF-spine.001', 'DEF-spine.001': 'DEF-spine.002', 'DEF-spine.002': 'DEF-spine.003', 'DEF-spine.003': 'DEF-neck', 'DEF-neck': 'DEF-head',
              'DEF-shoulder.L': 'DEF-upper_arm.L', 'DEF-upper_arm.L': 'DEF-forearm.L', 'DEF-forearm.L': 'DEF-hand.L',
              'DEF-shoulder.R': 'DEF-upper_arm.R', 'DEF-upper_arm.R': 'DEF-forearm.R', 'DEF-forearm.R': 'DEF-hand.R',
              'DEF-thigh.L': 'DEF-shin.L', 'DEF-shin.L': 'DEF-foot.L', 'DEF-foot.L': 'DEF-toe.L', 'DEF-thigh.R': 'DEF-shin.R', 'DEF-shin.R': 'DEF-foot.R', 'DEF-foot.R': 'DEF-toe.R'},
    'hips': 'DEF-hips', 'legs': ('DEF-thigh.L', 'DEF-foot.L'), 'eff': ['DEF-hand.L', 'DEF-hand.R', 'DEF-toe.L', 'DEF-toe.R']}

class Retargeter:
    def __init__(self, src, spec, tgt):
        self.src, self.spec, self.tgt = src, spec, tgt
        sR, sT = src.pose(spec['ref'], 0); self.sWR, self.sWP = src.world(sR, sT)
        tR, tT = tgt.pose(None, 0); self.tWR, self.tWP = tgt.world(tR, tT)
        self.C = {}
        A_t_cache, A_s_cache = {}, {}
        for b in TGT_BONES:
            sb = spec['map'].get(b)
            if not sb: continue
            ti, si = tgt.idx[b], src.idx[sb]
            tc = TGT_CHILD[b]; sc = spec['child'].get(sb)
            if tc and tc.endswith('^'):  # inherit the alignment of the parent limb bone
                pb = tc[:-1]; A_t, A_s = A_t_cache.get(pb, np.array([0, 0, 0, 1.0])), A_s_cache.get(pb, np.array([0, 0, 0, 1.0]))
            elif tc and sc:
                td = self.tWP[tgt.idx[tc]] - self.tWP[ti]; sd = self.sWP[src.idx[sc]] - self.sWP[si]
                cv = canon(b)
                if cv is None: cv = td
                A_t, A_s = qarc(td, cv), qarc(sd, cv)
            else:
                A_t = A_s = np.array([0, 0, 0, 1.0])
            A_t_cache[b], A_s_cache[b] = A_t, A_s
            # Wt(t) = Ws(t) * (A_s Ws_ref)^-1 * (A_t Wt_ref)
            self.C[b] = qmul(qinv(qmul(A_s, self.sWR[si])), qmul(A_t, self.tWR[ti]))
        a, b2 = spec['legs']
        sleg = abs(self.sWP[src.idx[a]][1] - self.sWP[src.idx[b2]][1])
        tleg = abs(self.tWP[tgt.idx['LeftUpLeg']][1] - self.tWP[tgt.idx['LeftFoot']][1])
        self.legRatio = tleg / sleg
        self.hip_i = src.idx[spec['hips']]
        hp = tgt.parent[tgt.idx['Hips']]
        # world scale of the hips' parent (to convert world metres to hips-local units)
        s = 1.0; p = hp
        while p >= 0: s *= tgt.restS[p][0]; p = tgt.parent[p]
        self.hipScale = s

    def frame(self, clip, time):
        src, tgt = self.src, self.tgt
        sR, sT = src.pose(clip, time); sWR, sWP = src.world(sR, sT)
        L = tgt.restR.copy(); W = np.zeros((tgt.n, 4))
        for i in tgt.order:
            p = tgt.parent[i]; nm = tgt.names[i]
            if nm in self.C:
                W[i] = qnorm(qmul(sWR[src.idx[self.spec['map'][nm]]], self.C[nm]))
                L[i] = qmul(qinv(W[p]), W[i]) if p >= 0 else W[i]
            else:
                W[i] = qmul(W[p], L[i]) if p >= 0 else L[i]
        d = (sWP[self.hip_i] - self.sWP[self.hip_i]) * self.legRatio
        eff = np.array([sWP[src.idx[e]] for e in self.spec['eff']])
        return np.array([L[tgt.idx[b]] for b in TGT_BONES]), d, eff
