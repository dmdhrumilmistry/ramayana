"""Bodies and heads sculpted as distance fields around a skeleton.

Every form is placed from the rig's own joints, so the mesh fits the
motion-capture skeleton exactly in its rest pose. Proportions come from a
few build parameters per role:

  bulk    muscle definition and girth, 0 slight .. 1 heroic
  fat     softness, 0 lean .. 1 heavy
  female  0 male .. 1 female
  face    'human' | 'vanara' | 'rakshasa'

Coordinates are Blender's: Z up, the figure facing -Y.
"""

import numpy as np
import sdf
from sdf import Field, ellipsoid, round_cone, capsule, sphere, box, frame

FRONT = np.array([0.0, -1.0, 0.0])
UP = np.array([0.0, 0.0, 1.0])


class Joints:
    def __init__(self, heads, tails):
        self.h = {k: np.asarray(v, dtype=np.float64) for k, v in heads.items()}
        self.t = {k: np.asarray(v, dtype=np.float64) for k, v in tails.items()}

    def __getitem__(self, k):
        return self.h[k]

    def has(self, k):
        return k in self.h

    def mirror(self, side, k):
        return self.h[f'{side}{k}']


def lerp(a, b, t):
    return a + (b - a) * t


# The face in cross-section, from the point between the eyes, in metres for
# an adult man: height, half-width, front and back of the head. Taken from
# Avard Fairbanks' measured head-proportion drawings (Wikimedia Commons,
# "Male Head proportions"), scaled so eye-to-crown matches the rigs: brow
# 2.4 cm above the eyes, nose base 4.4 cm below, the mouth 6.8, the fold
# under the lower lip 8.9, the chin 12.3; 16.4 cm across the temples, 14.4
# at the cheekbones, 13 at the jaw and 4 at the chin; 22 cm front to back.
# The front of each section is a flatter curve than the back.
CRANIUM = (np.array([0.0, 0.083, 0.03]), np.array([0.08, 0.108, 0.095]))

FACE = np.array([
    # z      half-w  front   back   front-n
    [0.024,  0.08,  -0.025,  0.19,  2.6],
    [0.012,  0.078, -0.023,  0.189, 2.6],
    [0.0,    0.075, -0.021,  0.185, 2.7],
    [-0.022, 0.072, -0.021,  0.172, 2.7],
    [-0.044, 0.069, -0.027,  0.15,  2.7],
    [-0.068, 0.065, -0.031,  0.112, 2.7],
    [-0.0885, 0.06, -0.027,  0.09,  2.8],
    [-0.104, 0.05,  -0.031,  0.068, 3.0],
    [-0.115, 0.037, -0.03,   0.046, 3.0],
    [-0.124, 0.02,  -0.024,  0.022, 2.8],
])


def face_loft(M, s, fem, kind='human'):
    tb = FACE.copy()
    z = tb[:, 0]
    # Women: a narrower jaw and a smaller, rounder chin, a flatter brow ridge,
    # a slightly narrower skull.
    tb[:, 1] *= 1 - fem * (0.03 + 0.1 * np.clip((-0.03 - z) / 0.05, 0, 1))
    tb[:, 2] += fem * 0.004 * np.exp(-((z - 0.018) / 0.014) ** 2)
    tb[:, 2] += fem * 0.003 * (z < -0.1)
    if kind == 'rakshasa':
        tb[:, 1] *= 1 + 0.06 * np.clip((-0.04 - z) / 0.04, 0, 1)
    yc = 0.07
    from scipy.interpolate import PchipInterpolator
    cols = [PchipInterpolator(z[::-1], tb[::-1, i]) for i in range(1, 5)]
    lo = M + np.array([-0.08, -0.06, -0.13]) * s
    hi = M + np.array([0.09, 0.2, 0.135]) * s
    cc, cr = CRANIUM[0], CRANIUM[1] - np.array([0.003 * fem, 0, 0])

    def fn(X, Y, Z):
        x = (X - M[0]) / s
        y = (Y - M[1]) / s
        zz = (Z - M[2]) / s
        zc = np.clip(zz, tb[-1, 0], tb[0, 0])
        a, f0, b0, nf = (cols[i](zc) for i in range(4))
        fr = yc - f0
        bk = b0 - yc
        n = np.where(y < yc, nf, 2.0)
        xp = np.abs(x) / a
        yp = np.abs(y - yc) / np.where(y < yc, fr, bk)
        r = (xp ** n + yp ** n) ** (1 / n)
        rho = np.sqrt(x * x + (y - yc) ** 2)
        d = rho * (1 - 1 / np.maximum(r, 1e-6))
        # Capped below by the plane under the jaw and above where the cranium takes over.
        under = -((zz + 0.125) * 0.92 - (y + 0.022) * 0.39)
        d = sdf.smax(d, under, 0.008)
        # Above the brow the face gives way to the cranium: blend the two
        # shapes (they agree where they meet) rather than join them.
        px, py, pz = x / cr[0], (y - cc[1]) / cr[1], (zz - cc[2]) / cr[2]
        k0 = np.sqrt(px * px + py * py + pz * pz)
        k1 = np.sqrt((px / cr[0]) ** 2 + (py / cr[1]) ** 2 + (pz / cr[2]) ** 2)
        dc = k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        w = np.clip((zz + 0.006) / 0.034, 0, 1)
        w = w * w * (3 - 2 * w)
        d = d * (1 - w) + dc * w
        return d * s

    return sdf.custom(fn, lo, hi)


class Body:
    """Builds the skin field of a figure."""

    def __init__(self, J, build, step=0.003):
        # Every figure is sculpted at the size of a 1.75 m person and scaled to
        # its skeleton, so the giants are as solidly built as the rest.
        self.g = J['Hips'][2] / 0.95
        self.Jw = J
        self.J = Joints({k: v / self.g for k, v in J.h.items()}, {k: v / self.g for k, v in J.t.items()})
        self.b = dict(bulk=0.5, fat=0.3, female=0.0, face='human', head_scale=1.0)
        self.b.update(build)
        top = J['HeadTop_End'][2]  # (world units, for the field's bounds)
        span = max(abs(J['LeftHandMiddle4'][0]), abs(J['RightHandMiddle4'][0])) + 0.08
        self.field = Field((-span, -0.42, -0.05), (span, 0.32, top + 0.04), step)
        self.marks = {}  # named points for painting

    # -- helpers -------------------------------------------------------------
    def _world(self, shape):
        f, lo, hi = shape
        g = self.g
        return (lambda X, Y, Z: f(X / g, Y / g, Z / g) * g), np.asarray(lo) * g, np.asarray(hi) * g

    def add(self, shape, k):
        f, lo, hi = self._world(shape)
        self.field.apply(f, lo, hi, k * self.g)

    def cut(self, shape, k):
        f, lo, hi = self._world(shape)
        self.field.apply(f, lo, hi, k * self.g, op='subtract')

    def _world_marks(self):
        g = self.g

        def conv(v):
            if callable(v):
                return lambda *a, **k: v(*a, **k) * g
            if isinstance(v, (list, tuple)):
                return type(v)(conv(x) for x in v)
            return v * g
        self.marks = {k: conv(v) for k, v in self.marks.items()}

    # -- the figure ----------------------------------------------------------
    def build(self):
        self.torso()
        for side in ('Left', 'Right'):
            self.arm(side)
            self.hand(side)
            self.leg(side)
            self.foot(side)
        self.neck()
        self.head()
        self._world_marks()
        self.J = self.Jw  # dressing works in world units
        return self.field

    def torso(self):
        J, b = self.J, self.b
        bulk, fat, fem = b['bulk'], b['fat'], b['female']
        H, N = J['Hips'], J['Neck']
        T = lambda t, y=0.0: lerp(H, N, t) + np.array([0, y, 0])  # noqa: E731
        span = N[2] - H[2]
        hipL, hipR = J['LeftUpLeg'], J['RightUpLeg']
        shL, shR = J['LeftArm'], J['RightArm']
        hipw = abs(hipL[0] - hipR[0])
        shw = abs(shL[0] - shR[0])
        # Pelvis and hips: wider for women.
        pel = T(-0.03, 0.005)
        self.add(ellipsoid(pel, [hipw * (0.66 + 0.16 * fem + 0.06 * fat), 0.1 + 0.02 * fat + 0.01 * fem, 0.13 + 0.02 * fem]), 0.05)
        # Waist and belly.
        waist = T(0.3, -0.004)
        self.add(ellipsoid(waist, [0.122 + 0.012 * bulk + 0.03 * fat - 0.024 * fem, 0.088 + 0.03 * fat - 0.006 * fem, 0.12]), 0.06)
        # Ribcage, a tapered egg wider at the top.
        rib = T(0.62, 0.0)
        rw = shw * (0.37 + 0.07 * bulk - 0.05 * fem)
        self.add(ellipsoid(rib, [rw, 0.1 + 0.022 * bulk, span * 0.3]), 0.05)
        self.add(ellipsoid(T(0.78, 0.01), [rw * 1.04, 0.085 + 0.02 * bulk, span * 0.14]), 0.05)
        # Shoulder girdle: the top of the chest out to the shoulder joints.
        up = T(0.9, -0.004)
        self.add(ellipsoid(up, [shw * (0.41 + 0.07 * bulk), 0.07 + 0.012 * bulk, 0.06]), 0.05)
        # Back: lats fanning from the armpits to the waist, and the shoulder blades.
        for s in (-1, 1):
            lat = np.array([s * rw * 0.74, rib[1] + 0.03, rib[2] + 0.02])
            self.add(ellipsoid(lat, [0.04 + 0.03 * bulk, 0.06, 0.11], frame(UP + s * np.array([0.4, 0, 0]))), 0.05)
            self.add(ellipsoid(np.array([s * shw * 0.2, rib[1] + 0.085, T(0.8)[2]]), [0.06, 0.03, 0.08]), 0.05)
        # Chest: pectorals for men, breasts for women.
        for s in (-1, 1):
            if fem > 0.5:
                bc = np.array([s * shw * 0.19, rib[1] - 0.085, T(0.66)[2]])
                self.add(ellipsoid(bc, [0.055 + 0.01 * fat, 0.045 + 0.01 * fat, 0.05 + 0.01 * fat]), 0.05)
                self.add(sphere(bc + np.array([s * 0.004, -0.02, -0.012]), 0.034 + 0.008 * fat), 0.035)
            else:
                pc = np.array([s * shw * 0.18, rib[1] - 0.07 - 0.01 * bulk, T(0.8)[2]])
                fr = frame(-FRONT, UP + s * np.array([0.25, 0, 0]))[[0, 2, 1]]
                self.add(ellipsoid(pc, [0.07 + 0.01 * bulk, 0.02 + 0.012 * bulk, 0.05 + 0.006 * bulk], fr), 0.025)
        # Abdomen: the rectus in front, with a soft six-pack on the heroic.
        ab = T(0.3, -0.075 - 0.02 * fat + 0.012 * fem)
        self.add(ellipsoid(ab, [0.08, 0.035 + 0.02 * fat - 0.008 * fem, span * 0.26]), 0.06)
        if bulk > 0.6 and fat < 0.4 and fem < 0.5:
            for row in range(3):
                for s in (-1, 1):
                    c = T(0.44 - row * 0.1, -0.098) + np.array([s * 0.03, 0, 0])
                    self.add(ellipsoid(c, [0.026, 0.012, 0.025]), 0.02)
        # Obliques over the hips.
        for s in (-1, 1) if fem < 0.5 else ():
            ob = np.array([s * hipw * 0.6, waist[1] - 0.01, T(0.12)[2]])
            self.add(ellipsoid(ob, [0.035, 0.05, 0.06]), 0.08)
        # Glutes.
        for s in (-1, 1):
            gl = np.array([s * hipw * 0.38, pel[1] + 0.055, pel[2] - 0.05])
            self.add(ellipsoid(gl, [0.072 + 0.01 * fem, 0.052 + 0.012 * fem + 0.008 * fat, 0.085]), 0.05)
        # Collarbones and the trapezius sloping to the shoulders.
        for s in (-1, 1):
            sh = J['LeftArm' if s > 0 else 'RightArm']
            self.add(capsule(N + np.array([s * 0.02, -0.05, -0.06]), sh + np.array([-s * 0.02, -0.03, 0.015]), 0.012), 0.03)
            self.add(round_cone(N + np.array([s * 0.025, 0.025, -0.03 - 0.012 * fem]), sh + np.array([-s * 0.04, 0.02, 0.02 - 0.015 * fem]), 0.034 + 0.012 * bulk - 0.01 * fem, 0.032 - 0.006 * fem), 0.05)
        self.marks.update(navel=T(0.2, -0.105 - 0.02 * fat), chest=T(0.76, -0.105 - 0.03 * bulk * (1 - fem)), shw=shw, hipw=hipw, T=T, rib_w=rw)

    def neck(self):
        J, b = self.J, self.b
        N, Hd = J['Neck'], J['Head']
        r = 0.05 + 0.012 * b['bulk'] - 0.008 * b['female']
        self.add(round_cone(N + np.array([0, 0.005, -0.03]), Hd + np.array([0, -0.004, 0.0]), r, r * 0.86), 0.018)
        # Sternocleidomastoid: the neck's two diagonal cords.
        for s in (-1, 1):
            self.add(capsule(Hd + np.array([s * 0.035, 0.0, 0.0]), N + np.array([s * 0.012, -0.045, -0.04]), 0.012), 0.02)

    def arm(self, side):
        J, b = self.J, self.b
        bulk, fem = b['bulk'], b['female']
        s = 1 if side == 'Left' else -1
        A, E, W = J[f'{side}Arm'], J[f'{side}ForeArm'], J[f'{side}Hand']
        ax = (E - A) / np.linalg.norm(E - A)
        out = np.array([s, 0, 0])
        # Deltoid cap.
        dc = A + out * 0.012 + np.array([0, -0.004, 0.01]) + ax * 0.03
        self.add(ellipsoid(dc, [0.042 + 0.018 * bulk - 0.01 * fem, 0.042 + 0.014 * bulk - 0.006 * fem, 0.062 + 0.01 * bulk], frame(ax)), 0.04)
        # Upper arm, then biceps in front and triceps behind.
        ru = 0.042 + 0.024 * bulk - 0.01 * fem
        self.add(round_cone(A + ax * 0.02, E, ru, ru * 0.78), 0.025)
        fr = frame(ax, -FRONT)
        mid = lerp(A, E, 0.55)
        self.add(ellipsoid(mid + fr[1] * (ru * 0.45), [ru * 0.75, ru * 0.62, 0.075 + 0.01 * bulk], fr), 0.02)
        self.add(ellipsoid(lerp(A, E, 0.42) - fr[1] * (ru * 0.4), [ru * 0.8, ru * 0.6, 0.085], fr), 0.025)
        # Elbow.
        self.add(sphere(E + np.array([0, 0.008, 0]), ru * 0.72), 0.02)
        # Forearm: fuller near the elbow, slim at the wrist.
        af = (W - E) / np.linalg.norm(W - E)
        rf = 0.035 + 0.016 * bulk - 0.008 * fem
        self.add(round_cone(E, W - af * 0.01, rf, rf * 0.62), 0.02)
        self.add(ellipsoid(lerp(E, W, 0.28) + out * 0.006, [rf * 0.95, rf * 0.8, 0.07], frame(af)), 0.025)
        self.marks[f'{side}wrist'] = W
        self.marks[f'{side}ru'] = ru
        self.marks[f'{side}rf'] = rf

    def hand(self, side):
        J, b = self.J, self.b
        fem = b['female']
        W = J[f'{side}Hand']
        base = {f: J[f'{side}Hand{f}1'] for f in ('Index', 'Middle', 'Ring', 'Pinky')}
        mid = (base['Index'] + base['Pinky']) / 2
        ax = (J[f'{side}HandMiddle1'] - W)
        L = np.linalg.norm(ax)
        ax = ax / L
        across = base['Index'] - base['Pinky']
        width = np.linalg.norm(across)
        fr = frame(ax, np.cross(ax, across))
        # Palm: a rounded slab from the wrist to the knuckles.
        pc = lerp(W, mid, 0.55)
        self.add(box(pc, [width * 0.55 + 0.004, 0.012 - 0.002 * fem, L * 0.5], fr, 0.011), 0.012)
        # Fingers: tapered segments along each joint chain, kept apart.
        rad = {'Index': 0.0088, 'Middle': 0.009, 'Ring': 0.0085, 'Pinky': 0.0075, 'Thumb': 0.0105}
        for f, r0 in rad.items():
            r0 *= (1 - 0.12 * fem)
            pts = [J[f'{side}Hand{f}{i}'] for i in range(1, 5) if J.has(f'{side}Hand{f}{i}')]
            if f == 'Thumb':
                pts = [lerp(W, pts[0], 0.6)] + pts
            for i in range(len(pts) - 1):
                k = 0.006 if i == 0 else 0.003
                self.add(round_cone(pts[i], pts[i + 1], r0 * (1 - 0.1 * i), r0 * (1 - 0.1 * (i + 1))), k)
        # The thumb's muscle at the base of the palm.
        th = J[f'{side}HandThumb1']
        self.add(ellipsoid(lerp(W, th, 0.7), [0.015, 0.012, 0.022], frame(th - W)), 0.012)

    def leg(self, side):
        J, b = self.J, self.b
        bulk, fat, fem = b['bulk'], b['fat'], b['female']
        s = 1 if side == 'Left' else -1
        Hp, K, A = J[f'{side}UpLeg'], J[f'{side}Leg'], J[f'{side}Foot']
        ax = (K - Hp) / np.linalg.norm(K - Hp)
        fr = frame(ax, -FRONT)
        rt = 0.078 + 0.03 * bulk + 0.01 * fat + 0.004 * fem
        self.marks[f'{side}rt'] = rt
        # Thigh, quadriceps in front, inner thigh, hamstrings behind.
        # (The rigs' hip joints sit wide; women's thighs start a little inward.)
        self.add(round_cone(Hp + ax * 0.05 + np.array([-s * 0.014 * fem, 0, 0]), K, rt * 0.94 - 0.006 * fem, rt * 0.66), 0.07)
        self.add(ellipsoid(lerp(Hp, K, 0.55) + fr[1] * rt * 0.35, [rt * 0.78, rt * 0.66, 0.19], fr), 0.04)
        self.add(ellipsoid(lerp(Hp, K, 0.8) + fr[1] * rt * 0.25 + np.array([-s * rt * 0.3, 0, 0]), [rt * 0.5, rt * 0.5, 0.07], fr), 0.03)
        self.add(ellipsoid(lerp(Hp, K, 0.35) + np.array([-s * rt * 0.4, 0, 0]), [rt * 0.55, rt * 0.6, 0.14], fr), 0.04)
        self.add(ellipsoid(lerp(Hp, K, 0.5) - fr[1] * rt * 0.3, [rt * 0.65, rt * 0.55, 0.15], fr), 0.04)
        # Knee.
        self.add(sphere(K + np.array([0, -0.012, 0.0]), rt * 0.56), 0.025)
        self.add(sphere(K + np.array([0, -0.035, 0.01]), 0.022), 0.02)  # kneecap
        # Shin and calf.
        al = (A - K) / np.linalg.norm(A - K)
        frl = frame(al, -FRONT)
        rs = 0.048 + 0.02 * bulk + 0.004 * fat - 0.004 * fem
        self.marks[f'{side}rs'] = rs
        self.add(round_cone(K, A + np.array([0, 0, 0.01]), rs, rs * 0.55), 0.03)
        self.add(ellipsoid(lerp(K, A, 0.28) - frl[1] * rs * 0.45, [rs * 1.0, rs * 0.85, 0.12], frl), 0.035)
        # Ankle bones.
        for d in (-1, 1):
            self.add(sphere(A + np.array([d * 0.022, 0.0, 0.012]), 0.014), 0.012)

    def foot(self, side):
        J = self.J
        fem = self.b['female']
        A, B, T = J[f'{side}Foot'], J[f'{side}ToeBase'], J[f'{side}Toe_End']
        ground = 0.0
        # Heel, arch and the ball of the foot.
        heel = np.array([A[0], A[1] + 0.03, ground + 0.032])
        self.add(sphere(heel, 0.032 - 0.004 * fem), 0.02)
        ball = np.array([B[0], B[1], ground + 0.024])
        self.add(round_cone(heel + np.array([0, -0.01, 0.01]), ball, 0.03, 0.03 - 0.003 * fem), 0.025)
        self.add(round_cone(A + np.array([0, -0.01, 0.0]), ball + np.array([0, 0.0, 0.012]), 0.028, 0.018), 0.02)
        # Toes, the big toe largest.
        fwd = T - B
        fwd[2] = 0
        fwd = fwd / np.linalg.norm(fwd)
        across = np.cross(UP, fwd)
        s = 1 if side == 'Left' else -1
        length = np.linalg.norm(T - B) * 0.5
        for i, (off, r, l) in enumerate([(-0.022, 0.0115, 1.0), (-0.004, 0.0085, 0.9), (0.01, 0.008, 0.82), (0.022, 0.0075, 0.72), (0.033, 0.007, 0.6)]):
            o = across * off * s * (1 - 0.1 * fem)
            a = ball + o + np.array([0, 0, -0.004])
            self.add(round_cone(a, a + fwd * (length * l + 0.012) + np.array([0, 0, -0.008]), r, r * 0.85), 0.006 if i else 0.01)

    # -- the head -------------------------------------------------------------
    def head(self):
        J, b = self.J, self.b
        fem, face = b['female'], b['face']
        Hd, top = J['Head'], J['HeadTop_End']
        eL, eR = J['LeftEye'], J['RightEye']
        M = (eL + eR) / 2  # between the eyes; the head is laid out from here
        s = (top[2] - M[2]) / 0.123 * b['head_scale']
        V = lambda x, y, z: M + np.array([x, y, z]) * s  # noqa: E731
        male = 1 - fem
        self.marks.update(M=M, s=s)
        # The skull: the cranium above, and below it the face lofted through
        # measured cross-sections, so the forehead, cheeks, jaw and chin have
        # a true profile rather than being stacked from blobs.
        self.add(ellipsoid(V(0, 0.11, -0.045), np.array([0.055, 0.05, 0.05]) * s), 0.03 * s)
        self.add(face_loft(M, s, fem, face), 0.007 * s)
        if male > 0.5:
            self.add(ellipsoid(V(0, -0.026, -0.109), np.array([0.019, 0.01, 0.011]) * s), 0.012 * s)

        if face == 'vanara':
            self.vanara(V, s)
        else:
            self.nose_mouth(V, s, fem)
        self.ears(V, s, face)

        # Eyes last, so nothing above fills them: a socket, the lid over the
        # eyeball, then an almond opening through the lid.
        re = 0.013 * s
        self.marks['eye_r'] = re
        for e, d in ((eL, 1), (eR, -1)):
            c = e + np.array([0, 0.002, 0]) * s
            self.marks[f'eye{d}'] = c
            # A shallow orbit above the cheek, the lid over the eyeball, and the
            # fold of the upper lid.
            self.cut(ellipsoid(c + np.array([0, -0.016, 0.004]) * s, np.array([0.02, 0.008, 0.012]) * s), 0.01 * s)
            self.add(sphere(c, re + 0.0016 * s), 0.004 * s)
            self.cut(ellipsoid(c + np.array([d * 0.004, -0.0105, 0.0105]) * s, np.array([0.0115, 0.0018, 0.0013]) * s, frame(FRONT, UP + np.array([-0.1 * d, 0, 0]))), 0.0015 * s)
            tilt = -0.1 * d if face != 'rakshasa' else -0.3 * d
            fr = frame(FRONT, UP + np.array([tilt, 0, 0]))
            half = np.array([0.0165 + 0.001 * fem, 0.0057 + 0.0006 * fem, 0.012]) * s
            self.cut(ellipsoid(c + np.array([0, -re, -0.0006 * s]), half, fr), 0.0012 * s)

    def nose_mouth(self, V, s, fem):
        male = 1 - fem
        # Nose: a straight bridge to a rounded tip, and the wings either side
        # (nostrils are painted).
        tip = V(0, -0.032 - 0.005 * male, -0.038)
        self.add(round_cone(V(0, -0.017, -0.004), tip, 0.0052 * s, (0.0066 + 0.0012 * male) * s), 0.007 * s)
        for d in (-1, 1):
            self.add(sphere(V(d * (0.0095 + 0.002 * male), -0.023, -0.0415), (0.0054 + 0.0012 * male) * s), 0.006 * s)
        # The mouth sits on the curve of the teeth: a barrel, then the lips.
        self.add(ellipsoid(V(0, -0.013, -0.0628), np.array([0.024, 0.0245, 0.0052]) * s), 0.007 * s)
        self.add(ellipsoid(V(0, -0.0115, -0.0738), np.array([0.019, 0.0225, 0.0058 + 0.001 * fem]) * s), 0.007 * s)
        # The line of the lips, its corners turned up a touch.
        line, lo_, hi_ = ellipsoid(V(0, -0.04, -0.068), np.array([0.0265, 0.013, 0.0007]) * s)
        cx = V(0, 0, 0)[0]
        bend = 4.0 / s
        self.cut(sdf.custom(lambda X, Y, Z: line(X, Y, Z - bend * (X - cx) ** 2), lo_ - 0.01, hi_ + 0.01), 0.0)
        # The philtrum.
        self.cut(capsule(V(0, -0.0335, -0.05), V(0, -0.0345, -0.0575), 0.0018 * s), 0.003 * s)
        self.marks.update(lips=V(0, -0.031, -0.068), mouthw=0.026 * s, lipz=(V(0, 0, -0.0575)[2], V(0, 0, -0.08)[2]),
                          nostrils=[V(d * 0.0078, -0.031, -0.0455) for d in (-1, 1)])

    def vanara(self, V, s):
        """Hanumān: a short muzzle ("hanu" is the jaw), a broad flat nose, a strong brow."""
        self.add(ellipsoid(V(0, -0.004, -0.064), np.array([0.03, 0.026, 0.028]) * s), 0.025 * s)
        self.add(ellipsoid(V(0, 0.004, -0.088), np.array([0.024, 0.024, 0.016]) * s), 0.02 * s)
        # A broad nose with a soft bridge, nostrils flared to the sides.
        self.add(round_cone(V(0, -0.012, -0.006), V(0, -0.034, -0.036), 0.007 * s, 0.011 * s), 0.01 * s)
        for d in (-1, 1):
            self.add(sphere(V(d * 0.013, -0.028, -0.04), 0.0085 * s), 0.008 * s)
            self.cut(sphere(V(d * 0.008, -0.035, -0.044), 0.0034 * s), 0.003 * s)
        # Lips on the front of the muzzle.
        self.add(ellipsoid(V(0, -0.03, -0.063), np.array([0.023, 0.008, 0.006]) * s), 0.006 * s)
        self.add(ellipsoid(V(0, -0.027, -0.0735), np.array([0.02, 0.0085, 0.0068]) * s), 0.006 * s)
        self.cut(ellipsoid(V(0, -0.037, -0.0685), np.array([0.025, 0.012, 0.001]) * s), 0.0018 * s)
        self.marks.update(lips=V(0, -0.031, -0.068), mouthw=0.025 * s, lipz=(V(0, 0, -0.057)[2], V(0, 0, -0.082)[2]), muzzle=V(0, -0.03, -0.065))

    def ears(self, V, s, face):
        big = 1.25 if face == 'vanara' else 1.0
        pointed = face == 'rakshasa'
        for d in (-1, 1):
            c = V(d * 0.076, 0.085, -0.012 + (0.006 if face == 'vanara' else 0))
            fr = frame(np.array([0.0, 0.35, 1.0]), np.array([d, -0.3, 0]))
            self.add(ellipsoid(c, np.array([0.017 * big, 0.0075, 0.033 * big]) * s, fr), 0.008)
            if pointed:
                self.add(round_cone(c + np.array([0, 0.004, 0.02]) * s, c + np.array([d * 0.006, 0.02, 0.05]) * s, 0.009 * s, 0.002 * s), 0.008)
            self.cut(sphere(c + np.array([d * 0.009, -0.004, 0.002]) * s, 0.011 * big * s), 0.004)
            self.marks[f'ear{d}'] = c
