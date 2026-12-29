"""Rebuild the three offline display meshes from pinned inputs (see SOURCES.md)."""
import base64
import hashlib
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
import zipfile

import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation
import vsp

WORK = Path("outputs")
DEST = Path("models")
FT = 0.3048
SOURCES = [
    ("EVT-01", "quadrotor-vsp", "quadstiffrpm",
     "fde6075e88c9706c7f46882a9fe9e05414c35929fe39218f61d72602b9fa0a4b"),
    ("EVT-02", "liftpcruisevsp", "liftpcruise",
     "823f2af6da3e71f1c2ac21114131231fab83890513bfb6875ffd29a43db8b312"),
]


def pack(data, dtype):
    return base64.b64encode(np.asarray(data, dtype=dtype).tobytes()).decode("ascii")


def part(name, material, xyz, faces, normals=None, rotor=None):
    # Each part owns only referenced vertices. Indices and floats are little endian.
    used, indices = np.unique(faces.ravel(), return_inverse=True)
    assert len(used) < 65536 and np.isfinite(xyz[used]).all()
    item = dict(name=name, material=material, xyz=pack(xyz[used], "<f4"),
                index=pack(indices, "<u2"), triangles=len(faces))
    if normals is not None:
        item["normal"] = pack(normals[used], "<f4")
    if rotor:
        item["rotor"] = rotor
    return item


def save(code, parts, **extras):
    data = dict(parts=parts, **extras)
    source = "NASA UAM reference vehicles" if code.startswith("EVT") else "MIT (c) 2024 whoenig"
    text = f"// {source} | see SOURCES.md\nwindow.airframes['{code}'] = "
    text += json.dumps(data, indent=2, allow_nan=False) + ";\n"
    (DEST / f"{code}.js").write_text(text, encoding="ascii", newline="\n")
    print(code, len(parts), "parts,", sum(p["triangles"] for p in parts), "triangles")


def stl(path):
    groups = {}
    for name, body in re.findall(r"^solid \d+_(.+?)_S_Surf\d+\n(.*?)^endsolid",
                                 path.read_text("ascii"), re.M | re.S):
        points = np.fromstring(" ".join(re.findall(r"vertex (.*)", body)), sep=" ")
        groups.setdefault(name, []).append(points.reshape(-1, 3, 3))
    return groups


def read_vsp(path, known_links=False):
    vsp.ClearVSPModel()
    vsp.ReadVSPFile(str(path))
    vsp.Update()
    errors = vsp.ErrorMgrSingleton.getInstance()
    messages = [errors.PopLastError().GetErrorString() for _ in range(errors.GetNumTotalErrors())]
    expected = [f"Error: Advanced link output variable 'Pitch{i}' not found." for i in (1, 2, 3)]
    assert sorted(messages) == (expected if known_links else []), messages
    geoms = {}
    for g in vsp.FindGeoms():
        name = vsp.GetGeomName(g)
        show = vsp.GetGeomTypeName(g) not in ("Blank", "Disk") and "FuelTank" not in name
        vsp.SetSetFlag(g, vsp.SET_FIRST_USER, show)
        if show:
            geoms[name] = g
    vehicle = vsp.FindContainer("Vehicle", 0)
    for p in vsp.FindContainerParmIDs(vehicle):
        if vsp.GetParmGroupName(p) == "STLSettings":
            vsp.SetParmVal(p, int(vsp.GetParmName(p) == "MultiSolid"))
    return geoms


def export(path):
    vsp.Update()
    mesh = vsp.ExportFile(str(path), vsp.SET_FIRST_USER, vsp.EXPORT_STL, 0)
    if mesh:
        vsp.DeleteGeom(mesh)
    assert not vsp.ErrorMgrSingleton.getInstance().GetNumTotalErrors()
    return stl(path)


def prop(g):
    def values(group, *keys):
        return np.array([vsp.GetParmVal(g, k, group) for k in keys])

    center = values("XForm", "X_Location", "Y_Location", "Z_Location")
    angles = values("XForm", "X_Rotation", "Y_Rotation", "Z_Rotation")
    # Fixed shaft frame. Blade feather and twist are NOT shaft angles.
    axis = Rotation.from_euler("XYZ", angles, degrees=True).apply([-1., 0., 0.])
    diameter, count, reverse = values("Design", "Diameter", "NumBlade", "ReverseFlag")
    return dict(center=(center * FT).tolist(), axis=axis.round(12).tolist(),
                diameter=diameter * FT, blades=int(count), sign=-1 if reverse else 1)


def verify_rotation(initial, moved, rotors):
    # Compare all 3D blade vertices against OpenVSP's own azimuth change.
    errors = []
    for name, rotor in rotors.items():
        center = np.array(rotor["center"])
        axis = np.array(rotor["axis"])
        old = np.concatenate(initial[name]).reshape(-1, 3) * FT
        new = np.concatenate(moved[name]).reshape(-1, 3) * FT
        assert len(initial[name]) == rotor["blades"] and old.shape == new.shape
        radius = np.linalg.norm(np.cross(old - center, axis), axis=1)
        rotor["sweep"] = float(radius.max() * 2)  # differs from nominal on broad blades
        tree = cKDTree(new)
        rot = Rotation.from_rotvec(axis * np.deg2rad(37) * rotor["sign"])
        err = tree.query(rot.apply(old - center) + center)[0].max()
        errors.append(err)
        print(name, center.round(6), axis.round(6), "radius", radius.max(), "37deg error", err)
    assert max(errors) < 1e-6


def nasa(code, archive, stem, digest):
    path = WORK / (archive + ".zip")
    assert hashlib.sha256(path.read_bytes()).hexdigest() == digest
    with zipfile.ZipFile(path) as z:
        raw = z.read(stem + ".vsp3")
    root = ET.fromstring(raw)
    for group in ("DXFSettings", "IGESSettings", "STEPSettings", "SVGSettings"):
        assert float(root.find(f"Vehicle/ParmContainer/{group}/LenUnit").get("Value")) == vsp.LEN_FT
    source = WORK / (stem + ".vsp3")
    source.write_bytes(raw)
    geoms = read_vsp(source, code == "EVT-02")
    rotors = {n: prop(g) for n, g in geoms.items() if vsp.GetGeomTypeName(g) == "Propeller"}
    assert len(rotors) == (4 if code == "EVT-01" else 9)
    original = WORK / (stem + ".stl")
    groups = export(original)
    assert groups.keys() == geoms.keys()
    for name in rotors:
        g = geoms[name]
        vsp.SetParmVal(g, "Rotate", "Design", vsp.GetParmVal(g, "Rotate", "Design") + 37)
    verify_rotation(groups, export(WORK / (stem + "-rotated.stl")), rotors)
    if code == "EVT-02":
        # Control only. Never substitute this file for the original in the demo.
        links = root.find("AdvLinkMgr")
        assert all(root.find(".//*[@ID='%s']" % x.get("ParmID")) is None
                   for x in links.iter("VarDef"))
        root.remove(links)
        control = WORK / "no-links.vsp3"
        ET.ElementTree(root).write(control, encoding="utf-8", xml_declaration=True)
        read_vsp(control)
        check = WORK / "no-links.stl"
        export(check)
        assert original.read_bytes() == check.read_bytes()
        print("Control with broken pitch links removed: identical STL")

    parts = []
    bounds = []
    for name, surfaces in groups.items():
        triangles = np.concatenate(surfaces) * FT
        xyz, indices = np.unique(triangles.reshape(-1, 3).round(8), axis=0, return_inverse=True)
        bounds.append(xyz)
        kind = next(k for k in ("blades", "wheel", "landinggear", "hub", "support",
                                "wing", "tail", "enginegroup", "fuselage") if k in name.lower())
        parts.append(part(name, kind, xyz, indices.reshape(-1, 3), rotor=rotors.get(name)))
    print(stem, "static extents m", np.ptp(np.concatenate(bounds), axis=0))
    save(code, parts)


def obj(path):
    vertices, normals, faces = [], [], []
    for line in path.read_text("ascii").splitlines():
        if line.startswith("v "):
            vertices.append(line.split()[1:])
        elif line.startswith("vn "):
            normals.append(line.split()[1:])
        elif line.startswith("f "):
            indices = [pair.split("//") for pair in line.split()[1:]]
            assert len(indices) == 3 and all(i == n for i, n in indices)
            faces.append([int(i) - 1 for i, _ in indices])
    return np.array(vertices, float), np.array(normals, float), np.array(faces)


def circle(points):
    xy = np.unique(points[:, :2], axis=0)
    a = np.column_stack([2 * xy, np.ones(len(xy))])
    return np.linalg.lstsq(a, (xy ** 2).sum(axis=1), rcond=None)[0][:2]


def crazyflie():
    folder = WORK / "cf"
    inputs = ["cf2.xml", "LICENSE"] + [f"assets/cf2_{i}.obj" for i in range(7)]
    digest = hashlib.sha256(b"".join((folder / f).read_bytes() for f in inputs)).hexdigest()
    assert digest == "585874fc3661cc1efc7f54a7d0af66f90d759cf4f8053c70e2b1894eaf2e16c4"
    xml = ET.parse(folder / "cf2.xml")
    body = xml.find("worldbody/body")
    assert body.get("pos") == "0 0 0.1" and body.get("quat") is None
    assert float(body.find("inertial").get("mass")) == .027
    meshes = {}
    colors = {}
    for geom in body.findall("geom[@class='visual']"):
        name, mat = geom.get("mesh"), geom.get("material")
        assert not ("pos" in geom.attrib or "quat" in geom.attrib)
        mesh = xml.find(f"asset/mesh[@file='{name}.obj']")
        assert len(mesh.attrib) == 1
        meshes[name] = (mat, *obj(folder / "assets" / mesh.get("file")))
        rgba = xml.find(f"asset/material[@name='{mat}']").get("rgba")
        colors[mat] = list(map(float, rgba.split()))
    assert len(meshes) == 7
    parts = []
    motors = meshes["cf2_4"][1]
    for name, (mat, xyz, normals, faces) in meshes.items():
        if name != "cf2_0":
            parts.append(part(name, mat, xyz, faces, normals))
            continue
        for i, signs in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
            def quadrant(arr):
                return (arr[:, :2] * signs > 0).all(axis=1)

            selection = quadrant(xyz)[faces]
            assert (selection.all(axis=1) == selection.any(axis=1)).all()
            subset = faces[selection.all(axis=1)]
            assert len(subset) == 792
            xy = circle(motors[quadrant(motors)])
            points = xyz[quadrant(xyz)]
            radius = np.linalg.norm(points[:, :2] - xy, axis=1)
            rim = points[(radius > .0018) & (radius < .0021)]
            top = rim[rim[:, 2] == rim[:, 2].max()]
            offset = np.linalg.norm(circle(top) - xy)
            assert offset < .000001
            center = [*xy, (rim[:, 2].min() + rim[:, 2].max()) / 2]
            rotor = dict(center=center, axis=[0, 0, 1], blades=2, sign=(-1)**i,
                         sweep=2 * radius.max())
            print(i, center, "rim offset", offset, "sweep", rotor["sweep"])
            parts.append(part(f"{name}/{i+1}", mat, xyz, subset, normals, rotor))
    assert sum(item["triangles"] for item in parts) == 9434
    print("static extents m", np.ptp(np.concatenate([m[1] for m in meshes.values()]), axis=0))
    (DEST / "Crazyflie-LICENSE.txt").write_bytes((folder / "LICENSE").read_bytes())
    save("UAV-01", parts, colors=colors)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O to enable conversion checks")
    print(vsp.GetVSPVersion())
    assert vsp.GetVSPVersion() == "OpenVSP 3.57.1"
    for source in SOURCES:
        nasa(*source)
    crazyflie()
