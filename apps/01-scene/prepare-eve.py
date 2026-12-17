"""Rebuild the offline aircraft asset from EveAir's 2K Sketchfab GLB.
Usage: python prepare-eve.py path/to/evetol_design_2022.glb
Only the triangle index lists are rearranged. Vertex data and PNG stay intact.
"""
import base64
import gzip
import hashlib
import json
import math
from pathlib import Path
import struct
import sys
from collections import defaultdict

src = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(src).hexdigest() != "dfb4e47b658c23f416cce830dbf369498022f9d9284d7a9a86787cdbb16328ea":
    sys.exit("Expected EVETOL DESIGN 2022, 2K GLB. Verify mesh layout before adapting a new export.")
length = struct.unpack_from("<I", src, 12)[0]
g = json.loads(src[20:20 + length])
binary = bytearray(src[28 + length:])
nodes = g["nodes"]
# Hub centres measured in OBJ coordinates (Z up, -X forward).
axes = [
    (-1.569, 2.026, 2.4578), (2.650, 2.026, 2.4574),
    (-1.295, 4.499, 2.7639), (2.368, 4.499, 2.7639),
    (-1.569, -2.026, 2.4578), (2.650, -2.026, 2.4574),
    (-1.295, -4.485, 2.7491), (2.368, -4.485, 2.7491),
    (5.197, 2.026, 2.219), (5.197, -2.026, 2.219),
]
groups = defaultdict(list)


def read(i, fmt):
    a = g["accessors"][i]
    view = g["bufferViews"][a["bufferView"]]
    start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = view.get("byteStride", struct.calcsize(fmt))
    return [struct.unpack_from(fmt, binary, start + k * stride) for k in range(a["count"])]


def split(node_id):
    prim, = g["meshes"][nodes[node_id]["mesh"]]["primitives"]
    index = g["accessors"][prim["indices"]]
    fmt = {5123: "<H", 5125: "<I"}[index["componentType"]]
    faces = [x for x, in read(prim["indices"], fmt)]
    points = read(prim["attributes"]["POSITION"], "<fff")
    # Weld seam vertices for connectivity only, preserving UVs and normals.
    parent = list(range(len(points)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    seen = {}
    for i, xyz in enumerate(points):
        key = tuple(round(x, 5) for x in xyz)
        parent[i] = seen.setdefault(key, i)
    for a, b, c in zip(*[iter(faces)] * 3):
        parent[root(a)] = root(b)
        parent[root(c)] = root(b)
    islands = defaultdict(list)
    for i in range(len(points)):
        islands[root(i)].append(i)
    target = {}
    for key, ids in islands.items():
        center = [0.5 * (min(col) + max(col)) for col in zip(*(points[i] for i in ids))]
        if node_id in (16, 36):
            target[key] = 8 if center[1] > 0 else 9
        elif node_id == 37 or len(ids) == 1012:  # tip or lift blade in this export
            target[key] = min(range(8), key=lambda r: math.dist(center, axes[r]))
        else:
            target[key] = -1  # fixed hub fairing, motor housing or strut
    by_rotor = defaultdict(list)
    for i in faces:
        by_rotor[target[root(i)]].append(i)
    view = g["bufferViews"][index["bufferView"]]
    start = view.get("byteOffset", 0) + index.get("byteOffset", 0)
    for rotor, ids in by_rotor.items():
        raw = struct.pack("<" + str(len(ids)) + fmt[-1], *ids)
        binary[start:start + len(raw)] = raw
        acc = dict(index, count=len(ids), byteOffset=start - view.get("byteOffset", 0),
                   min=[min(ids)], max=[max(ids)])
        g["accessors"].append(acc)
        groups[rotor].append(dict(prim, indices=len(g["accessors"]) - 1))
        start += len(raw)
    nodes[node_id].pop("mesh")


for obj in [16, 17, 18, 19, 20, 21, 36, 37]:
    split(obj)
assert set(groups) == set(range(-1, 10))
for r, primitives in groups.items():
    g["meshes"].append({"primitives": primitives})
    part = {"mesh": len(g["meshes"]) - 1, "name": "Fixed" if r < 0 else f"Blades{r}"}
    if r >= 0:
        assert {p["material"] for p in primitives} == {7, 12}
        part["translation"] = [-v for v in axes[r]]
        nodes.append(part)
        part = {"name": f"Rotor{r}", "translation": axes[r], "children": [len(nodes) - 1]}
    nodes.append(part)
    nodes[1]["children"].append(len(nodes) - 1)

# Remove the former merged meshes.
refs = [n for n in nodes if "mesh" in n]
g["meshes"] = [g["meshes"][n["mesh"]] for n in refs]
for i, node in enumerate(refs):
    node["mesh"] = i

meta = json.dumps(g, separators=(",", ":")).encode()
meta += b" " * (-len(meta) % 4)
out = struct.pack("<4sIII4s", b"glTF", 2, 28 + len(meta) + len(binary), len(meta), b"JSON")
out += meta + struct.pack("<I4s", len(binary), b"BIN\0") + binary
data = base64.b64encode(gzip.compress(out, compresslevel=6, mtime=0)).decode()
credit = "// EVETOL DESIGN 2022 by EveAir, CC BY 4.0. Split rotors for animation. See ASSETS.md.\n"
Path(__file__).with_name("assets").joinpath("eve.js").write_text(
    credit + 'window.eveData="' + data + '";\n', encoding="ascii", newline="\n")
