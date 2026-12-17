"""Minimal glTF reader + pose maths for retargeting animation clips. Quaternions are [x, y, z, w]."""
import json, struct, base64, os
import numpy as np

def qmul(a, b):
    ax, ay, az, aw = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    bx, by, bz, bw = b[..., 0], b[..., 1], b[..., 2], b[..., 3]
    return np.stack([aw*bx + ax*bw + ay*bz - az*by, aw*by - ax*bz + ay*bw + az*bx,
                     aw*bz + ax*by - ay*bx + az*bw, aw*bw - ax*bx - ay*by - az*bz], -1)
def qinv(a): return a * np.array([-1, -1, -1, 1.0])
def qnorm(a): return a / np.linalg.norm(a, axis=-1, keepdims=True)
def qrot(q, v):
    qv = np.concatenate([v, np.zeros(v.shape[:-1] + (1,))], -1)
    return qmul(qmul(q, qv), qinv(q))[..., :3]
def qarc(u, v):
    """shortest rotation taking unit vector u to unit vector v"""
    u = u / np.linalg.norm(u); v = v / np.linalg.norm(v)
    d = float(np.dot(u, v))
    if d > 0.999999: return np.array([0, 0, 0, 1.0])
    if d < -0.999999:
        ax = np.cross(u, [1, 0, 0])
        if np.linalg.norm(ax) < 1e-4: ax = np.cross(u, [0, 1, 0])
        ax /= np.linalg.norm(ax); return np.array([ax[0], ax[1], ax[2], 0.0])
    c = np.cross(u, v)
    return qnorm(np.array([c[0], c[1], c[2], 1 + d]))
def slerp(a, b, t):
    d = np.sum(a * b, -1, keepdims=True)
    b = np.where(d < 0, -b, b); d = np.abs(d)
    d = np.clip(d, -1, 1); th = np.arccos(d); s = np.sin(th)
    t = np.asarray(t)[..., None] if np.ndim(t) else t
    w1 = np.where(s < 1e-5, 1 - t, np.sin((1 - t) * th) / np.where(s < 1e-5, 1, s))
    w2 = np.where(s < 1e-5, t, np.sin(t * th) / np.where(s < 1e-5, 1, s))
    return qnorm(a * w1 + b * w2)

CT = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

class Rig:
    def __init__(self, path):
        raw = open(path, 'rb').read()
        if raw[:4] == b'glTF':
            n = struct.unpack('<I', raw[12:16])[0]
            self.g = json.loads(raw[20:20 + n])
            off = 20 + n
            m = struct.unpack('<I', raw[off:off + 4])[0]
            self.bins = [raw[off + 8: off + 8 + m]]
        else:
            self.g = json.loads(raw)
            self.bins = []
            for b in self.g['buffers']:
                u = b['uri']
                self.bins.append(base64.b64decode(u.split(',', 1)[1]) if u.startswith('data:') else open(os.path.join(os.path.dirname(path), u), 'rb').read())
        N = self.g['nodes']; self.n = len(N)
        self.names = [nd.get('name', str(i)) for i, nd in enumerate(N)]
        self.idx = {nm: i for i, nm in enumerate(self.names)}
        self.parent = [-1] * self.n
        for i, nd in enumerate(N):
            for c in nd.get('children', []): self.parent[c] = i
        self.restT = np.array([nd.get('translation', [0, 0, 0]) for nd in N], float)
        self.restR = np.array([nd.get('rotation', [0, 0, 0, 1]) for nd in N], float)
        self.restS = np.array([nd.get('scale', [1, 1, 1]) for nd in N], float)
        # topological order
        self.order = []
        def visit(i):
            self.order.append(i)
            for c in N[i].get('children', []): visit(c)
        for i in range(self.n):
            if self.parent[i] < 0: visit(i)
        self.anims = {a.get('name', str(i)): a for i, a in enumerate(self.g.get('animations', []))}

    def acc(self, i):
        a = self.g['accessors'][i]; bv = self.g['bufferViews'][a['bufferView']]
        fmt, sz = CT[a['componentType']]; nc = NC[a['type']]
        start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = bv.get('byteStride', sz * nc)
        buf = self.bins[bv['buffer']]
        if stride == sz * nc:
            arr = np.frombuffer(buf, dtype='<' + fmt, count=a['count'] * nc, offset=start).reshape(a['count'], nc)
        else:
            arr = np.array([struct.unpack_from('<' + fmt * nc, buf, start + k * stride) for k in range(a['count'])])
        arr = arr.astype(float)
        if a.get('normalized'):
            arr = arr / {5120: 127, 5121: 255, 5122: 32767, 5123: 65535}[a['componentType']]
        return arr

    def duration(self, name):
        a = self.anims[name]
        return max(self.g['accessors'][s['input']]['max'][0] for s in a['samplers'])

    def channels(self, name):
        """node -> path -> (times, values, interp), cached"""
        if not hasattr(self, '_ch'): self._ch = {}
        if name in self._ch: return self._ch[name]
        a = self.anims[name]; out = {}
        for ch in a['channels']:
            s = a['samplers'][ch['sampler']]; node = ch['target'].get('node')
            if node is None: continue
            t = self.acc(s['input'])[:, 0]; v = self.acc(s['output']); interp = s.get('interpolation', 'LINEAR')
            if interp == 'CUBICSPLINE': v = v.reshape(len(t), 3, -1)[:, 1, :]
            out.setdefault(node, {})[ch['target']['path']] = (t, v, interp)
        self._ch[name] = out
        return out

    def pose(self, name, time):
        """local rotations and translations at a time"""
        R = self.restR.copy(); T = self.restT.copy()
        if name is None: return R, T
        for node, paths in self.channels(name).items():
            for path, (t, v, interp) in paths.items():
                if path == 'scale' or path == 'weights': continue
                if len(t) == 1 or time <= t[0]: val = v[0]
                elif time >= t[-1]: val = v[-1]
                else:
                    k = int(np.searchsorted(t, time, side='right') - 1)
                    u = 0 if interp == 'STEP' else (time - t[k]) / max(1e-9, t[k + 1] - t[k])
                    val = slerp(qnorm(v[k]), qnorm(v[k + 1]), u) if path == 'rotation' else v[k] * (1 - u) + v[k + 1] * u
                if path == 'rotation': R[node] = qnorm(val)
                else: T[node] = val
        return R, T

    def world(self, R, T):
        WR = np.zeros((self.n, 4)); WP = np.zeros((self.n, 3)); WS = np.ones(self.n)
        for i in self.order:
            p = self.parent[i]
            if p < 0: WR[i] = R[i]; WP[i] = T[i]; WS[i] = self.restS[i][0]
            else:
                WR[i] = qmul(WR[p], R[i]); WP[i] = WP[p] + qrot(WR[p], T[i] * WS[p]); WS[i] = WS[p] * self.restS[i][0]
        return WR, WP
