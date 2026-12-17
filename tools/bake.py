"""Bake retargeted animation clips for each fighter model into public/anim/<id>.json.
Sources (both CC0): KayKit Character Animations 1.1 and Quaternius Universal Animation Library (standard)."""
import sys, json, base64, os
import numpy as np
from rig import *
from retarget import *

KDIR = os.environ.get('KAYKIT', '/home/user/georgeqle/assets-kaykit-3d-characters/assets/kaykit/character-animations-1.1/Animations/gltf/Rig_Medium/')
UPATH = os.environ.get('UAL', '/home/user/j-ponzo/gltf-universal-animation-library/glTF/AnimationLibrary_Godot_Standard.gltf')
FPS = 30

# out name: (source file, clip, optional (t0, t1) trim)
K = lambda f, c, tr=None: ('K', f, c, tr)
U = lambda c, tr=None: ('U', None, c, tr)
CLIPS = {
    'idle': K('CombatMelee', 'Melee_Unarmed_Idle'), 'idleA': K('General', 'Idle_A'), 'idleB': K('General', 'Idle_B'),
    'walk': K('MovementBasic', 'Walking_A'), 'run': K('MovementBasic', 'Running_A'), 'runB': K('MovementBasic', 'Running_B'),
    'jumpStart': K('MovementBasic', 'Jump_Start'), 'jumpIdle': K('MovementBasic', 'Jump_Idle'), 'land': K('MovementBasic', 'Jump_Land'),
    'punch': K('CombatMelee', 'Melee_Unarmed_Attack_Punch_A'), 'kick': K('CombatMelee', 'Melee_Unarmed_Attack_Kick'),
    'chop1h': K('CombatMelee', 'Melee_1H_Attack_Chop'), 'jumpChop': K('CombatMelee', 'Melee_1H_Attack_Jump_Chop'),
    'sliceDiag': K('CombatMelee', 'Melee_1H_Attack_Slice_Diagonal'), 'sliceHoriz': K('CombatMelee', 'Melee_1H_Attack_Slice_Horizontal'),
    'stab1h': K('CombatMelee', 'Melee_1H_Attack_Stab'), 'chop2h': K('CombatMelee', 'Melee_2H_Attack_Chop'),
    'slice2h': K('CombatMelee', 'Melee_2H_Attack_Slice'), 'spin2h': K('CombatMelee', 'Melee_2H_Attack_Spin'),
    'spinning': K('CombatMelee', 'Melee_2H_Attack_Spinning'), 'stab2h': K('CombatMelee', 'Melee_2H_Attack_Stab'),
    'dwChop': K('CombatMelee', 'Melee_Dualwield_Attack_Chop'), 'dwSlice': K('CombatMelee', 'Melee_Dualwield_Attack_Slice'), 'dwStab': K('CombatMelee', 'Melee_Dualwield_Attack_Stab'),
    'block': K('CombatMelee', 'Melee_Blocking'), 'blockHit': K('CombatMelee', 'Melee_Block_Hit'), 'blockAtk': K('CombatMelee', 'Melee_Block_Attack'),
    'hitA': K('General', 'Hit_A'), 'hitB': K('General', 'Hit_B'), 'deathA': K('General', 'Death_A'), 'deathB': K('General', 'Death_B'),
    'throw': K('General', 'Throw'), 'useItem': K('General', 'Use_Item'), 'pickup': K('General', 'PickUp'), 'interact': K('General', 'Interact'),
    'dodgeF': K('MovementAdvanced', 'Dodge_Forward'), 'dodgeB': K('MovementAdvanced', 'Dodge_Backward'), 'crouch': K('MovementAdvanced', 'Crouching'),
    'magicShoot': K('CombatRanged', 'Ranged_Magic_Shoot'), 'magicCast': K('CombatRanged', 'Ranged_Magic_Spellcasting'),
    'magicRaise': K('CombatRanged', 'Ranged_Magic_Raise'), 'magicSummon': K('CombatRanged', 'Ranged_Magic_Summon', (0, 2.6)),
    'bowUp': K('CombatRanged', 'Ranged_Bow_Release_Up'), 'shoot1h': K('CombatRanged', 'Ranged_1H_Shoot'),
    'cheer': K('Simulation', 'Cheering'), 'wave': K('Simulation', 'Waving'), 'sitDown': K('Simulation', 'Sit_Floor_Down'),
    'lieDown': K('Simulation', 'Lie_Down'), 'pushups': K('Simulation', 'Push_Ups'), 'standUp': K('Simulation', 'Lie_StandUp'),
    'uIdle': U('Idle_Loop'), 'uJog': U('Jog_Fwd_Loop'), 'uSprint': U('Sprint_Loop'), 'uJab': U('Punch_Jab'), 'uCross': U('Punch_Cross'),
    'uPunchEnter': U('Punch_Enter'), 'uRoll': U('Roll'), 'uHitChest': U('Hit_Chest'), 'uHitHead': U('Hit_Head'), 'uSword': U('Sword_Attack'),
    'uSpell': U('Spell_Simple_Shoot'), 'uSpellEnter': U('Spell_Simple_Enter'), 'uJumpStart': U('Jump_Start'), 'uJumpLoop': U('Jump_Loop'),
    'uJumpLand': U('Jump_Land'), 'uCrouch': U('Crouch_Idle_Loop'), 'uDeath': U('Death01'), 'uDance': U('Dance_Loop'), 'uPistol': U('Pistol_Shoot'),
    'uTalk': U('Idle_Talking_Loop'), 'uPickup': U('PickUp_Table'),
}
ONLY = os.environ.get('ONLY')

def b64(a): return base64.b64encode(a.tobytes()).decode()

def bake(model_path, out_path):
    tgt = Rig(model_path)
    srcs, rts = {}, {}
    out = {'fps': FPS, 'bones': TGT_BONES, 'clips': {}}
    for name, (kind, f, clip, trim) in CLIPS.items():
        if ONLY and name not in ONLY.split(','): continue
        key = kind + (f or '')
        if key not in srcs:
            srcs[key] = Rig(KDIR + 'Rig_Medium_%s.glb' % f) if kind == 'K' else Rig(UPATH)
            rts[key] = Retargeter(srcs[key], KAYKIT if kind == 'K' else UAL, tgt)
        src, rt = srcs[key], rts[key]
        if clip not in src.anims: print('missing', clip); continue
        t0, t1 = trim or (0, src.duration(clip))
        n = max(2, int(round((t1 - t0) * FPS)) + 1)
        rot = np.zeros((n, len(TGT_BONES), 4)); hip = np.zeros((n, 3))
        for k in range(n):
            L, d, _ = rt.frame(clip, t0 + k / FPS)
            if k:  # keep quaternion signs continuous for clean interpolation
                flip = np.sum(L * rot[k - 1], -1) < 0
                L[flip] *= -1
            rot[k] = L; hip[k] = d
        out['clips'][name] = {'n': n, 'rot': b64(np.round(rot * 32767).astype('<i2')), 'hip': b64(hip.astype('<f4'))}
    # synthetic clip: hanging from a ledge, both arms reaching up
    R0, T0 = tgt.pose(None, 0); W0, P0 = tgt.world(R0, T0)
    L = np.array([R0[tgt.idx[b]] for b in TGT_BONES])
    for side in ('Left', 'Right'):
        a, fa = tgt.idx[side + 'Arm'], tgt.idx[side + 'ForeArm']
        d = P0[fa] - P0[a]
        Aq = qarc(d, np.array([0.12 if side == 'Left' else -0.12, 0.95, 0.3]))
        Wa = qmul(Aq, W0[a])
        L[TGT_BONES.index(side + 'Arm')] = qmul(qinv(W0[tgt.parent[a]]), Wa)
    rot = np.stack([L, L])
    out['clips']['ledge'] = {'n': 2, 'rot': b64(np.round(rot * 32767).astype('<i2')), 'hip': b64(np.zeros((2, 3), '<f4'))}
    out['hipScale'] = rts[next(iter(rts))].hipScale
    json.dump(out, open(out_path, 'w'), separators=(',', ':'))
    print(out_path, os.path.getsize(out_path) // 1024, 'KB', len(out['clips']), 'clips')

if __name__ == '__main__':
    root = os.path.join(os.path.dirname(__file__), '..', 'public')
    os.makedirs(os.path.join(root, 'anim'), exist_ok=True)
    for cid in ['sbh', 'agr']:
        bake(os.path.join(root, 'models', cid + '.glb'), os.path.join(root, 'anim', cid + '.json'))
