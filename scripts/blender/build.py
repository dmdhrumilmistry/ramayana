"""Build a character in Blender on MakeHuman's base body and a mocap skeleton.

    python build.py <name> <rig.glb> <out.glb>

The rig supplies the bones, the clips and MakeHuman's skin (mhbody.py). The
hair, costume and jewellery are sculpted here as distance fields fitted to
that skin (costume.py), meshed, skinned to the skeleton and exported as glTF.
"""

import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402
import bltools as bt  # noqa: E402
import roles  # noqa: E402


def main(name, rig, out):
    t0 = time.time()
    bt.reset()
    arm, mh = bt.import_rig(rig)
    heads, tails = bt.joints(arm)
    role = dict(roles.ROLES[name], name=name)
    parts = roles.build(role, heads, tails, mh, log=lambda m: print(f'[{name} {time.time() - t0:5.1f}s] {m}', flush=True))
    roles.to_blender(parts, arm, role, log=lambda m: print(f'[{name} {time.time() - t0:5.1f}s] {m}', flush=True))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    bt.export(out)
    print(f'[{name}] wrote {out} in {time.time() - t0:.1f}s', flush=True)


if __name__ == '__main__':
    main(*sys.argv[1:4])
