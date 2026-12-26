"""Lights and photographs the site written out by export.ts.

    pip install bpy
    python3 scripts/pictures/render.py /tmp/scene.json OUT_FOLDER SHOT[,SHOT] [scale] [samples]

The roads, plots, homes, garages, parked cars and trees are the layout's
own. The countryside round it, the hour and the lamps are made up.
"""
import json, math, random, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

SCENE, OUT, SHOTS = sys.argv[1], sys.argv[2], sys.argv[3].split(",")
SCALE = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
SAMPLES = int(sys.argv[5]) if len(sys.argv) > 5 else 96
site = json.load(open(SCENE))
rng = np.random.default_rng(7)
random.seed(7)
S = bpy.context.scene

# ---------------------------------------------------------------- the hours
# Colours of the sky: at the horizon towards the sun, at the horizon away
# from it, a little way up, and overhead. Then the sun itself.
HOURS = {
    "gold": dict(near=(1.0, 0.60, 0.30), far=(0.50, 0.52, 0.62), mid=(0.36, 0.46, 0.64), top=(0.07, 0.17, 0.40), sky=1.0, sun=7.0, sun_h=9.0, sun_c=(1.0, 0.62, 0.34), lamps=0.0, homes=0.0, exposure=0.1, haze=2600),
    "dusk": dict(near=(1.0, 0.44, 0.22), far=(0.26, 0.30, 0.46), mid=(0.22, 0.28, 0.48), top=(0.03, 0.08, 0.24), sky=0.8, sun=0.0, sun_h=1.0, sun_c=(1, 0.5, 0.2), lamps=0.0, homes=0.0, exposure=0.9, haze=2600),
    "night": dict(near=(0.90, 0.40, 0.24), far=(0.13, 0.18, 0.33), mid=(0.13, 0.20, 0.40), top=(0.018, 0.05, 0.17), sky=0.95, sun=0.0, sun_h=1.0, sun_c=(1, 0.5, 0.2), lamps=1.0, homes=1.0, exposure=1.05, haze=2600),
}
HOURS["over"] = {**HOURS["night"], "sky": 1.5, "exposure": 1.5, "haze": 9000, "lamps": 0.55}
SUN_AZ = math.radians(118)  # which way the sun goes down, anticlockwise from east

# what stands on the land in each picture, when it was taken, and from where
CAMS = {
    # The site sits above the middle, because the words go below it.
    "wide": dict(size=(1600, 900), at=(40, -222, 53), to=(-44, 14, -2.5), mm=24),
    "tall": dict(size=(720, 1440), at=(58, -232, 88), to=(24, -107, 0), mm=33),
    "low-wide": dict(size=(1600, 900), at=(10, -120, 19), to=(-46, 10, 2), mm=27),
    "low-tall": dict(size=(720, 1440), at=(4, -122, 26), to=(-3.8, -87, 0), mm=27),
    "over-wide": dict(size=(1600, 900), at=(-6, -40, 205), to=(-6, 6, 0), mm=38),
    "over-tall": dict(size=(720, 1440), at=(-2, -100, 214), to=(-2, -55, 0), mm=38),
}
SHOT = {}
for shape in ("wide", "tall"):
    SHOT[f"field-{shape}"] = dict(stage="field", hour="gold", cam=shape)
    SHOT[f"plan-{shape}"] = dict(stage="plan", hour="dusk", cam=shape)
    SHOT[f"homes-{shape}"] = dict(stage="homes", hour="night", cam=shape)
    SHOT[f"street-{shape}"] = dict(stage="homes", hour="night", cam=f"low-{shape}")
    SHOT[f"lines-{shape}"] = dict(stage="plan", hour="over", cam=f"over-{shape}")
    SHOT[f"above-{shape}"] = dict(stage="homes", hour="over", cam=f"over-{shape}")

# ---------------------------------------------------------------- helpers
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
groups = {k: bpy.data.collections.new(k) for k in ("land", "grass", "field", "plan", "homes", "kit")}
for g in groups.values():
    S.collection.children.link(g)


def add(name, data, group):
    o = bpy.data.objects.new(name, data)
    groups[group].objects.link(o)
    return o


def mesh_of(name, verts, faces, colours=None, uvs=None, smooth=False):
    """Vertices, faces, and a colour and texture position for each corner of each face."""
    m = bpy.data.meshes.new(name)
    m.from_pydata(np.asarray(verts).tolist(), [], np.asarray(faces).tolist() if not isinstance(faces, list) else faces)
    if colours is not None:
        a = m.color_attributes.new("paint", "FLOAT_COLOR", "CORNER")
        c = np.ones((len(colours), 4), np.float32)
        c[:, :3] = colours
        a.data.foreach_set("color", c.ravel())
    if uvs is not None:
        m.uv_layers.new(name="uv").data.foreach_set("uv", np.asarray(uvs, np.float32).ravel())
    if smooth:
        m.polygons.foreach_set("use_smooth", np.ones(len(m.polygons), bool))
    m.update()
    return m


class Nodes:
    """Short names for the few shader nodes used here."""

    def __init__(self, tree):
        self.t = tree
        tree.nodes.clear()

    def add(self, kind, inputs=None, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, n.inputs[k])
            elif v is not None:
                n.inputs[k].default_value = (*v, 1) if isinstance(v, tuple) and len(v) == 3 and n.inputs[k].type == "RGBA" else v
        return n

    def math(self, op, a, b=0.0, c=None):
        return self.add("ShaderNodeMath", {0: a, 1: b, 2: c}, operation=op).outputs[0]

    def mix(self, f, a, b, kind="MIX"):
        n = self.add("ShaderNodeMix", {0: f, 6: a, 7: b}, data_type="RGBA", blend_type=kind)
        return n.outputs[2]

    def ramp(self, f, stops):
        n = self.add("ShaderNodeValToRGB", {0: f})
        e = n.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for x, (p, c) in zip(e, stops):
            x.position = p
            x.color = (*c, 1) if len(c) == 3 else c
        return n.outputs[0]

    def noise(self, vector, scale, detail=3.0, rough=0.55):
        return self.add("ShaderNodeTexNoise", {"Vector": vector, "Scale": scale, "Detail": detail, "Roughness": rough}).outputs[0]


hour_nodes = {}  # what changes with the hour


def sky_group():
    """The colour of the sky in a direction. The haze is the same colour, or far hills would stand out like card."""
    g = bpy.data.node_groups.new("sky", "ShaderNodeTree")
    g.interface.new_socket("Direction", in_out="INPUT", socket_type="NodeSocketVector")
    g.interface.new_socket("Colour", in_out="OUTPUT", socket_type="NodeSocketColor")
    n = Nodes(g)
    d = n.add("NodeGroupInput").outputs[0]
    xyz = n.add("ShaderNodeSeparateXYZ", {0: d})
    up = n.math("MAXIMUM", xyz.outputs[2], 0.0)
    flat = n.add("ShaderNodeVectorMath", {0: n.add("ShaderNodeCombineXYZ", {0: xyz.outputs[0], 1: xyz.outputs[1]}).outputs[0]}, operation="NORMALIZE").outputs[0]
    facing = n.add("ShaderNodeVectorMath", {0: flat, 1: (math.cos(SUN_AZ), math.sin(SUN_AZ), 0)}, operation="DOT_PRODUCT").outputs[1]
    warm = n.math("POWER", n.math("MAXIMUM", n.math("MULTIPLY_ADD", facing, 0.5, 0.5), 0.0), 5.0)
    cols = {k: n.add("ShaderNodeRGB") for k in ("near", "far", "mid", "top")}
    hour_nodes["sky"] = cols
    c = {k: v.outputs[0] for k, v in cols.items()}
    horizon = n.mix(warm, c["far"], c["near"])
    low = n.mix(n.math("SMOOTH_MIN", n.math("POWER", n.math("DIVIDE", up, 0.20), 0.75), 1.0, 0.1), horizon, c["mid"])
    high = n.mix(n.math("MINIMUM", n.math("POWER", n.math("DIVIDE", n.math("MAXIMUM", n.math("SUBTRACT", up, 0.06), 0.0), 0.6), 0.7), 1.0), low, c["top"])
    n.add("NodeGroupOutput", {0: high})
    return g


SKY = sky_group()


def finish(m, shader):
    """Everything fades into the evening with distance. Done in the paint, so it costs nothing."""
    n = m["n"]
    far = n.add("ShaderNodeCameraData").outputs[2]
    depth = n.add("ShaderNodeValue")
    hour_nodes.setdefault("haze", []).append(depth)
    look = n.add("ShaderNodeVectorMath", {0: n.add("ShaderNodeNewGeometry").outputs["Incoming"]}, operation="SCALE")
    look.inputs["Scale"].default_value = -1
    sep = n.add("ShaderNodeSeparateXYZ", {0: look.outputs[0]})
    level = n.add("ShaderNodeCombineXYZ", {0: sep.outputs[0], 1: sep.outputs[1], 2: 0.015}).outputs[0]
    colour = n.add("ShaderNodeGroup", {0: level}, node_tree=SKY)
    strength = n.add("ShaderNodeValue")
    hour_nodes.setdefault("strength", []).append(strength)
    fog = n.add("ShaderNodeEmission", {0: colour.outputs[0], 1: strength.outputs[0]}).outputs[0]
    thick = n.math("SUBTRACT", 1.0, n.math("EXPONENT", n.math("MULTIPLY", n.math("DIVIDE", n.math("MAXIMUM", n.math("SUBTRACT", far, 180.0), 0.0), depth.outputs[0]), -1.0)))
    seen = n.add("ShaderNodeLightPath").outputs[0]
    n.add("ShaderNodeOutputMaterial", {0: n.add("ShaderNodeMixShader", {0: n.math("MULTIPLY", n.math("MULTIPLY", thick, 0.94), seen), 1: shader, 2: fog}).outputs[0]})
    return m["m"]


def material(name):
    m = bpy.data.materials.new(name)
    return {"m": m, "n": Nodes(m.node_tree)}


def surface(n, colour, rough=0.85, height=None, bump=0.3, dist=0.02, metal=0.0, spec=0.4, coat=0.0):
    normal = n.add("ShaderNodeBump", {"Height": height, "Strength": bump, "Distance": dist}).outputs[0] if height else None
    return n.add("ShaderNodeBsdfPrincipled", {"Base Color": colour, "Roughness": rough, "Metallic": metal, "Specular IOR Level": spec, "Coat Weight": coat, "Normal": normal}).outputs[0]


def place(n):
    return n.add("ShaderNodeNewGeometry").outputs["Position"]


# ---------------------------------------------------------------- materials
def grass_material(name, tint_attr=False, stripes=False, short=False):
    m = material(name)
    n = m["n"]
    p = place(n)
    patch = n.noise(p, 0.035, 4)
    fine = n.noise(p, 1.6 if short else 0.9, 6, 0.7)
    blades = n.noise(p, 14.0, 3, 0.8)
    base = n.ramp(patch, [(0.3, (0.052, 0.088, 0.024)), (0.55, (0.088, 0.125, 0.034)), (0.75, (0.150, 0.158, 0.056))] if not short else [(0.3, (0.060, 0.115, 0.030)), (0.7, (0.090, 0.150, 0.042))])
    c = n.mix(n.math("MULTIPLY", fine, 0.55), base, (0.030, 0.052, 0.014))
    if tint_attr:
        t = n.add("ShaderNodeVertexColor", layer_name="paint").outputs[0]
        c = n.mix(0.85, c, t, "MULTIPLY")
        c = n.mix(1.0, c, (1.5, 1.5, 1.5), "MULTIPLY")
    h = n.math("ADD", n.math("MULTIPLY", fine, 0.7), n.math("MULTIPLY", blades, 0.5))
    return finish(m, surface(n, c, 0.95, h, 0.7, 0.18 if not short else 0.04, spec=0.15))


def painted(name, rough=0.85, bricks=None, spec=0.35, coat=0.0, tint=(1, 1, 1), grey=0.0):
    """Uses the colour the model already has. `bricks`: width, height, joint, and how far apart the colours are."""
    m = material(name)
    n = m["n"]
    c = n.add("ShaderNodeVertexColor", layer_name="paint").outputs[0]
    c = n.mix(1.0, c, tint, "MULTIPLY")
    if grey:
        c = n.add("ShaderNodeHueSaturation", {"Saturation": 1 - grey, "Color": c}).outputs[0]
    height = n.noise(place(n), 9.0, 4)
    if bricks:
        w, h, joint, spread = bricks
        uv = n.add("ShaderNodeUVMap", uv_map="uv").outputs[0]
        b = n.add("ShaderNodeTexBrick", {"Vector": uv, "Color1": (1 - spread,) * 3, "Color2": (1 + spread * 0.4,) * 3, "Mortar": (0.55,) * 3, "Scale": 1.0, "Mortar Size": joint, "Mortar Smooth": 0.2, "Bias": 0.0, "Brick Width": w, "Row Height": h})
        c = n.mix(1.0, c, b.outputs[0], "MULTIPLY")
        height = n.math("SUBTRACT", 1.0, b.outputs[1])
    dirt = n.noise(place(n), 0.7, 5)
    c = n.mix(n.math("MULTIPLY", dirt, 0.35), c, (0.05, 0.045, 0.04))
    return finish(m, surface(n, c, rough, height, 0.35, 0.012, spec=spec, coat=coat))


def plain(name, colour, rough=0.85, scale=6.0, vary=0.35, spec=0.35, bump=0.25, wet=0.0):
    m = material(name)
    n = m["n"]
    p = place(n)
    dark = tuple(x * 0.5 for x in colour)
    c = n.mix(n.math("MULTIPLY", n.noise(p, scale, 6, 0.7), vary), colour, dark)
    r = rough
    if wet:
        r = n.math("SUBTRACT", rough, n.math("MULTIPLY", n.math("GREATER_THAN", n.noise(p, 0.22, 3), 0.56), wet))
    return finish(m, surface(n, c, r, n.noise(p, 40.0, 2), bump, 0.01, spec=spec))


def leaves(name, light, dark):
    m = material(name)
    n = m["n"]
    r = n.add("ShaderNodeObjectInfo").outputs["Random"]
    per = n.add("ShaderNodeNewGeometry").outputs["Random Per Island"]
    c = n.mix(n.math("MULTIPLY_ADD", per, 0.7, n.math("MULTIPLY", r, 0.3)), dark, light)
    d = n.add("ShaderNodeBsdfDiffuse", {0: c}).outputs[0]
    t = n.add("ShaderNodeBsdfTranslucent", {0: n.mix(0.4, c, (0.30, 0.34, 0.06))}).outputs[0]
    return finish(m, n.add("ShaderNodeMixShader", {0: 0.4, 1: d, 2: t}).outputs[0])


def glowing(name, colour, strength, haze=True):
    m = material(name)
    n = m["n"]
    v = n.add("ShaderNodeValue")
    v.outputs[0].default_value = strength
    e = n.add("ShaderNodeEmission", {0: colour, 1: v.outputs[0]}).outputs[0]
    return finish(m, e), v


M = dict(
    meadow=grass_material("meadow", tint_attr=True),
    lawn=grass_material("lawn", short=True),
    render=painted("render", 0.9),
    brick=painted("brick", 0.9, (0.225, 0.075, 0.010, 0.35)),
    roof=painted("roof", 0.72, (0.30, 0.32, 0.018, 0.30), tint=(0.72, 0.66, 0.62), grey=0.45),
    extras=painted("extras", 0.8),
    fence=painted("fence", 0.9, (0.10, 4.0, 0.008, 0.35), tint=(0.8, 0.74, 0.68)),
    frame=painted("frame", 0.45, spec=0.5),
    road=plain("road", (0.045, 0.046, 0.050), 0.82, 1.3, 0.5, wet=0.42),
    pavement=plain("pavement", (0.20, 0.195, 0.185), 0.9, 1.0, 0.4),
    drive=plain("drive", (0.155, 0.125, 0.105), 0.88, 2.2, 0.55),
    path=plain("path", (0.26, 0.245, 0.22), 0.9, 1.6, 0.4),
    mark=plain("mark", (0.62, 0.62, 0.60), 0.7, 3.0, 0.4),
    bark=plain("bark", (0.055, 0.042, 0.032), 0.95, 8.0, 0.6, bump=0.8),
    leaf=leaves("leaf", (0.110, 0.150, 0.034), (0.030, 0.058, 0.014)),
    leaf2=leaves("leaf2", (0.150, 0.150, 0.040), (0.050, 0.066, 0.016)),
    blade=leaves("blade", (0.200, 0.205, 0.075), (0.060, 0.095, 0.024)),
    metal=plain("metal", (0.05, 0.055, 0.06), 0.45, 3, 0.2, spec=0.6),
)
M["red"], RED = glowing("red", (1.0, 0.012, 0.012), 2.4)
M["line"], LINE = glowing("line", (0.80, 0.90, 1.0), 2.4)
M["line2"], LINE2 = glowing("line2", (0.80, 0.90, 1.0), 0.9)
M["bulb"], BULB = glowing("bulb", (1.0, 0.74, 0.46), 60.0)
M["porch"], PORCH = glowing("porch", (1.0, 0.68, 0.36), 26.0)
M["village"], VILLAGE = glowing("village", (1.0, 0.68, 0.36), 9.0)


def glass_material():
    """A window after dark: brightest near the lamp, curtains at the sides, and black where nobody's in."""
    m = material("glass")
    n = m["n"]
    uv = n.add("ShaderNodeSeparateXYZ", {0: n.add("ShaderNodeUVMap", uv_map="uv").outputs[0]})
    lit = n.add("ShaderNodeVertexColor", layer_name="paint").outputs[0]
    up = n.math("MULTIPLY_ADD", uv.outputs[1], 0.75, 0.35)
    side = n.math("SUBTRACT", 1.0, n.math("MULTIPLY", n.math("ABSOLUTE", n.math("SUBTRACT", uv.outputs[0], 0.5)), 0.7))
    inside = n.noise(place(n), 1.7, 2)
    amount = n.math("MULTIPLY", n.math("MULTIPLY", up, side), n.math("MULTIPLY_ADD", inside, 1.1, 0.35))
    v = n.add("ShaderNodeValue")
    hour_nodes["homes"] = v
    room = n.add("ShaderNodeEmission", {0: lit, 1: n.math("MULTIPLY", amount, v.outputs[0])}).outputs[0]
    pane = n.add("ShaderNodeBsdfPrincipled", {"Base Color": (0.012, 0.016, 0.02), "Roughness": 0.06, "Specular IOR Level": 0.7}).outputs[0]
    return finish(m, n.add("ShaderNodeAddShader", {0: pane, 1: room}).outputs[0])


M["glass"] = glass_material()


def water_material():
    m = material("water")
    n = m["n"]
    p = n.add("ShaderNodeVectorMath", {0: place(n), 1: (1.0, 0.35, 1.0)}, operation="MULTIPLY").outputs[0]
    return finish(m, surface(n, (0.012, 0.022, 0.030), 0.10, n.noise(p, 0.35, 4), 0.25, 0.12, spec=0.6))


M["water"] = water_material()


def car_material():
    m = material("car")
    n = m["n"]
    c = n.mix(1.0, n.add("ShaderNodeVertexColor", layer_name="paint").outputs[0], n.add("ShaderNodeObjectInfo").outputs["Color"], "MULTIPLY")
    return finish(m, surface(n, c, 0.32, spec=0.5, coat=0.6))


M["car"] = car_material()

# ---------------------------------------------------------------- the ground
edge = np.array(site["boundary"], float)


def dist_to(ring, pts, closed=True):
    """Metres from each point to a line of points."""
    pts = np.asarray(pts, float)
    best = np.full(len(pts), 1e9)
    k = len(ring) if closed else len(ring) - 1
    for i in range(k):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        ab = b - a
        t = np.clip(((pts - a) @ ab) / (ab @ ab), 0, 1)
        best = np.minimum(best, np.hypot(*(pts - (a + t[:, None] * ab)).T))
    return best


def inside(ring, pts):
    pts = np.asarray(pts, float)
    x, y = pts[:, 0], pts[:, 1]
    hit = np.zeros(len(pts), bool)
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi, xj, yj = *ring[i], *ring[j]
        with np.errstate(divide="ignore", invalid="ignore"):
            hit ^= ((yi > y) != (yj > y)) & (x < (xj - xi) * (y - yi) / (yj - yi) + xi)
        j = i
    return hit


def off_site(pts):
    """Metres outside the red line, negative inside it."""
    d = dist_to(edge, pts)
    return np.where(inside(edge, pts), -d, d)


# The lane past the bottom of the field, meeting the way in.
gate = np.array(site["roads"][0][0], float)
lane = np.array([(-2600, -420), (-1500, -260), (-800, -190), (-420, -128), (-220, -97), (-110, -90.5), (-52, -97.5), (0, -95.5), (18, -92.5), (90, -79.5), (170, -66), (330, -58), (700, -90), (1400, -30), (2600, 60)], float)


def smooth(points, step=6.0):
    out = []
    p = np.vstack([points[0], points, points[-1]])
    for i in range(1, len(p) - 2):
        n = max(2, int(np.hypot(*(p[i + 1] - p[i])) / step))
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * p[i] + (p[i + 1] - p[i - 1]) * t + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t**2 + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t**3))
    return np.array(out + [points[-1]])


lane_fine = smooth(lane)


def waves(x, y, size, seed):
    r = np.random.default_rng(seed)
    z = np.zeros_like(x, float)
    for k in range(7):
        a, ph = r.uniform(0, math.tau, 2)
        f = math.tau / (size * r.uniform(0.6, 1.7))
        z += np.sin((x * math.cos(a) + y * math.sin(a)) * f + ph)
    return z / 7**0.5


step01 = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(v, float) - a) / (b - a), 0, 1))
WATER_Z = -13.0


def ground(pts):
    """Height of the land. Dead level on the site: slope isn't something the layout knows about yet."""
    pts = np.asarray(pts, float)
    x, y = pts[:, 0], pts[:, 1]
    out = np.minimum(off_site(pts), dist_to(lane, pts, False) + 25)
    r = np.hypot(x, y)
    z = step01(out, 25, 320) * (waves(x, y, 520, 3) * 4.5 + waves(x, y, 170, 4) * 1.2)
    # An estuary beyond the fields, and hills on its far side.
    along = x * math.cos(SUN_AZ) + y * math.sin(SUN_AZ)
    across = -x * math.sin(SUN_AZ) + y * math.cos(SUN_AZ)
    bank = 760 + 130 * np.sin(across / 420) + 60 * np.sin(across / 170 + 1)
    far = bank + 520 + 160 * np.sin(across / 600 + 2)
    z -= 24 * step01(along, bank - 300, bank + 40) * (1 - step01(along, far - 60, far + 120))
    z += step01(along, far, far + 1500) * (62 + 34 * waves(x, y, 1500, 8) + 9 * waves(x, y, 420, 9))
    z += step01(r, 1500, 4200) * (1 - step01(along, -500, 900)) * (40 + 30 * waves(x, y, 1700, 12))
    return z


# Field boundaries: a net of lines, pulled about.
LINES_X = [k * 185.0 for k in range(-22, 23)]
warp = lambda p, s: np.column_stack([p[:, 0] + 45 * waves(p[:, 0], p[:, 1], 430, s), p[:, 1] + 45 * waves(p[:, 0], p[:, 1], 390, s + 1)])
# Fine close by and coarse far off.
axis = np.sinh(np.linspace(-3.9, 3.9, 520)) / math.sinh(3.9) * 6500
gx, gy = np.meshgrid(axis, axis)
pts = np.column_stack([gx.ravel(), gy.ravel()])
gz = ground(pts)
N = len(axis)
quad = (np.arange(N - 1)[:, None] * N + np.arange(N - 1)[None, :]).ravel()
faces = np.column_stack([quad, quad + 1, quad + N + 1, quad + N])
cell = np.floor((pts + 45 * np.column_stack([waves(gx.ravel(), gy.ravel(), 430, 20), waves(gx.ravel(), gy.ravel(), 390, 21)]) + 92) / np.array([185.0, 150.0])).astype(int)
crops = np.array([(0.70, 0.95, 0.60), (0.95, 1.00, 0.72), (1.35, 1.12, 0.66), (0.58, 0.82, 0.55), (1.05, 0.78, 0.52), (0.85, 1.05, 0.62)])
which = (cell[:, 0] * 7 + cell[:, 1] * 13 + (cell[:, 0] * cell[:, 1]) % 5) % len(crops)
tint = crops[which]
near_site = off_site(pts) < 16
tint[near_site] = (1.15, 1.22, 0.80)
land = add("land", mesh_of("land", np.column_stack([pts, gz]), faces, tint[faces.ravel()], smooth=True), "land")
land.data.materials.append(M["meadow"])
sea = add("sea", mesh_of("sea", [(-9000, -9000, WATER_Z), (9000, -9000, WATER_Z), (9000, 9000, WATER_Z), (-9000, 9000, WATER_Z)], [[0, 1, 2, 3]]), "land")
sea.data.materials.append(M["water"])


def strip(line, wide, z, follow=True):
    line = np.asarray(line, float)
    d = np.gradient(line, axis=0)
    d /= np.hypot(*d.T)[:, None]
    side = np.column_stack([-d[:, 1], d[:, 0]]) * wide / 2
    l, r = line + side, line - side
    zz = lambda p: (ground(p) if follow else np.zeros(len(p))) + z
    v = np.vstack([np.column_stack([l, zz(line)]), np.column_stack([r, zz(line)])])
    n = len(line)
    return v, [[i, i + n, i + n + 1, i + 1] for i in range(n - 1)]


add("lane", mesh_of("lane", *strip(lane_fine, 5.6, 0.06)), "land").data.materials.append(M["road"])


def flat_shape(name, rings, z, thick, mat, group="homes"):
    c = bpy.data.curves.new(name, "CURVE")
    c.dimensions = "2D"
    c.fill_mode = "BOTH"
    c.extrude = thick / 2
    for r in rings:
        if len(r) < 3:
            continue
        s = c.splines.new("POLY")
        s.points.add(len(r) - 1)
        for p, (x, y) in zip(s.points, r):
            p.co = (x, y, 0, 1)
        s.use_cyclic_u = True
    o = add(name, c, group)
    o.location.z = z - thick / 2
    c.materials.append(M[mat])
    return o


f = site["flat"]
# One object each: a curve takes a ring that overlaps another as a hole in it.
for role, z, thick, mat in (("lawn", 0.05, 0.05, "lawn"), ("front", 0.05, 0.05, "lawn"), ("green", 0.05, 0.05, "lawn"), ("drive", 0.075, 0.05, "drive"), ("path", 0.085, 0.05, "path"), ("patio", 0.085, 0.05, "path"), ("road", 0.035, 0.03, "road")):
    for i, r in enumerate(f[role]):
        flat_shape(f"{role}{i}", [r], z + (0.0008 * i if role in ("road", "green") else 0), thick, mat)
flat_shape("pavement", f["pavement"], 0.125, 0.12, "pavement")
way_in = gate - np.array([np.array(site["roads"][0][1]) - gate])[0] / np.hypot(*(np.array(site["roads"][0][1]) - gate)) * 16
add("bell", mesh_of("bell", *strip([gate + (gate - way_in) * 0.05, way_in], site["roadWidthM"], 0.066, False)), "homes").data.materials.append(M["road"])
for i, (a, b) in enumerate([(m[0], m[-1]) for m in f["roadMarks"]]):
    add(f"mark{i}", mesh_of("mark", *strip([a, b], 0.16, 0.055, False)), "homes").data.materials.append(M["mark"])


# ---------------------------------------------------------------- the homes
def from_scene(v):
    """The 3D view's axes to Blender's: its height is y, and north is minus z."""
    v = np.asarray(v, float).reshape(-1, 3)
    return np.column_stack([v[:, 0], -v[:, 2], v[:, 1]])


def model(name, m, mat, group="homes"):
    v = from_scene(m["at"])
    o = add(name, mesh_of(name, v, np.arange(len(v)).reshape(-1, 3), np.array(m["colour"]).reshape(-1, 3), np.array(m["uv"]).reshape(-1, 2)), group)
    o.data.materials.append(M[mat])
    return o


ms = site["meshes"]
model("render", ms["walls"], "render")
model("brick", ms["brick"], "brick")
model("roofs", ms["roofs"], "roof")
model("extras", ms["extras"], "extras")
model("fences", ms["fences"], "fence")

# Windows come as a frame followed by its panes, so each can be lit or not as one.
v = from_scene(ms["openings"]["at"]).reshape(-1, 3, 3)
c = np.array(ms["openings"]["colour"]).reshape(-1, 3, 3)[:, 0]
is_glass = np.abs(c - np.array([0.0331, 0.0578, 0.0782])).max(1) < 0.01
is_frame = c.min(1) > 0.88
solid_v, solid_c, glass_v, glass_c, glass_uv, porches = [], [], [], [], [], []
now = np.zeros(3)
warmth = [(1.0, 0.60, 0.27), (1.0, 0.68, 0.36), (1.0, 0.76, 0.48), (1.0, 0.54, 0.21)]
for i in range(0, len(v), 2):
    pair = v[i : i + 2].reshape(-1, 3)
    if is_glass[i]:
        glass_v += pair.tolist()
        glass_c += [now.tolist()] * 6
        lo, hi = pair.min(0), pair.max(0)
        along = pair[:, :2] @ ((hi - lo)[:2] / max(1e-6, np.hypot(*(hi - lo)[:2])))
        glass_uv += np.column_stack([(along - along.min()) / max(1e-6, np.ptp(along)), (pair[:, 2] - lo[2]) / max(1e-6, hi[2] - lo[2])]).tolist()
        continue
    solid_v += pair.tolist()
    solid_c += [c[i].tolist()] * 6
    if is_frame[i]:
        low = pair[:, 2].min() < 2.0
        now = np.array(random.choice(warmth)) * random.uniform(0.5, 1.25) if random.random() < (0.66 if low else 0.42) else np.zeros(3)
    elif pair[:, 2].min() < 0.2 and np.ptp(pair[:, 2]) > 1.8 and random.random() < 0.55:
        q = pair.mean(0)
        porches.append((q, np.cross(pair[1] - pair[0], pair[2] - pair[0])))
o = add("frames", mesh_of("frames", solid_v, np.arange(len(solid_v)).reshape(-1, 3), solid_c), "homes")
o.data.materials.append(M["frame"])
o = add("glass", mesh_of("glass", glass_v, np.arange(len(glass_v)).reshape(-1, 3), glass_c, glass_uv), "homes")
o.data.materials.append(M["glass"])

lamp_kit = bpy.data.meshes.new("porch")
import bmesh

bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.075)
bm.to_mesh(lamp_kit)
bm.free()
lamp_kit.materials.append(M["porch"])
houses = np.array([np.mean(p["house"], 0) for p in site["plots"]])
for q, n in porches:
    n = n / np.linalg.norm(n)
    home = houses[np.argmin(np.hypot(*(houses - q[:2]).T))]
    if np.dot(n[:2], q[:2] - home) < 0:
        n = -n
    o = add("porch", lamp_kit, "homes")
    o.location = Vector(q + n * 0.28) + Vector((0, 0, 1.12))

cv = from_scene(site["car"]["at"])
car = mesh_of("car", cv, np.arange(len(cv)).reshape(-1, 3), np.array(site["car"]["colour"]).reshape(-1, 3))
car.materials.append(M["car"])
turn = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
for it in site["cars"]:
    o = add("car", car, "homes")
    e = np.array(it["at"]).reshape(4, 4).T
    o.matrix_world = turn @ Matrix(e.tolist()) @ turn.inverted()
    o.location.z = 0.09
    o.color = (*[max(0.012, x * 0.8) for x in it["paint"]], 1)

# Street lamps, down alternate sides of each road.
pole = bmesh.new()
bmesh.ops.create_cone(pole, segments=8, radius1=0.07, radius2=0.045, depth=5.4, matrix=Matrix.Translation((0, 0, 2.7)))
bmesh.ops.create_cube(pole, size=1, matrix=Matrix.Translation((0.42, 0, 5.42)) @ Matrix.Diagonal((0.95, 0.09, 0.07, 1)))
pm = bpy.data.meshes.new("pole")
pole.to_mesh(pm)
pole.free()
pm.materials.append(M["metal"])
hm = mesh_of("head", [(0.55, -0.1, 5.37), (0.95, -0.1, 5.37), (0.95, 0.1, 5.37), (0.55, 0.1, 5.37)], [[3, 2, 1, 0]])
hm.materials.append(M["bulb"])
lamps = []
plot_mid = np.array([np.mean(p["plot"], 0) for p in site["plots"]])
for line in site["roads"]:
    line = smooth(np.array(line, float), 1.0)
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    side = 1
    for at in np.arange(11, run[-1] - 3, 27):
        i = int(np.searchsorted(run, at))
        d = line[min(i + 1, len(line) - 1)] - line[i - 1]
        d /= np.hypot(*d)
        nrm = np.array([-d[1], d[0]]) * side
        spot = line[i] + nrm * (site["roadWidthM"] / 2 + 1.75)
        side = -side
        if min(dist_to(np.array(l, float), [spot], False)[0] for l in site["roads"]) < site["roadWidthM"] / 2 + 0.4:
            continue
        a = math.atan2(-nrm[1], -nrm[0])
        for me in (pm, hm):
            o = add("lamp", me, "homes")
            o.location, o.rotation_euler = (*spot, 0.1), (0, 0, a)
        l = bpy.data.lights.new("lamp", "SPOT")
        l.spot_size, l.spot_blend, l.shadow_soft_size, l.color = math.radians(140), 0.7, 0.18, (1.0, 0.72, 0.44)
        lamps.append(l)
        o = add("lamplight", l, "homes")
        o.location = (spot[0] + math.cos(a) * 0.75, spot[1] + math.sin(a) * 0.75, 5.35)


# ---------------------------------------------------------------- growing things
def quads(at, size, lean=1.0, tall=1.0):
    """A leaf at each point, facing anywhere."""
    n = len(at)
    a = rng.normal(size=(n, 3))
    a[:, 2] *= lean
    a /= np.linalg.norm(a, axis=1)[:, None]
    b = np.cross(a, rng.normal(size=(n, 3)))
    b /= np.linalg.norm(b, axis=1)[:, None]
    s = (size * rng.uniform(0.7, 1.3, n))[:, None] / 2
    a, b = a * s * tall, b * s * 0.62
    v = np.stack([at - a, at + b, at + a, at - b], 1).reshape(-1, 3)
    return v, np.arange(n * 4).reshape(-1, 4)


def tube(points, radii, sides=6):
    v, fc = [], []
    for k, (p, r) in enumerate(zip(points, radii)):
        d = points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)]
        d = d / np.linalg.norm(d)
        x = np.cross(d, (0.3, 0.9, 0.1))
        x /= np.linalg.norm(x)
        y = np.cross(d, x)
        for j in range(sides):
            a = j / sides * math.tau
            v.append(p + (x * math.cos(a) + y * math.sin(a)) * r)
        if k:
            for j in range(sides):
                fc.append([(k - 1) * sides + j, (k - 1) * sides + (j + 1) % sides, k * sides + (j + 1) % sides, k * sides + j])
    return v, fc


def tree(name, leaf, count, size, tall=2.25, spread=1.0):
    """A broadleaf one metre in radius: limbs, and leaves gathered round the ends of them."""
    v, fc, tips = [], [], []

    def limb(p, d, long, r, depth):
        pts, rs = [p], [r]
        for k in range(4):
            d = d + rng.normal(size=3) * 0.16 + np.array([0, 0, 0.05])
            d /= np.linalg.norm(d)
            p = p + d * long / 4
            pts.append(p)
            rs.append(r * (1 - 0.16 * (k + 1)))
        a, b = tube(pts, rs, 6 if depth < 2 else 4)
        fc.extend([[i + len(v) for i in q] for q in b])
        v.extend(a)
        if depth == 3:
            tips.append(p)
            return
        for k in range(5 if depth == 0 else 4):
            az = k * 2.4 + rng.uniform(0, 1.2)
            out = rng.uniform(0.55, 1.05) * spread
            nd = d * 0.75 + np.array([math.cos(az), math.sin(az), 0.18]) * out
            start = pts[2 + (k % 3)] if depth else pts[3 + (k % 2)]
            limb(start, nd / np.linalg.norm(nd), long * rng.uniform(0.52, 0.72), r * 0.5, depth + 1)

    limb(np.zeros(3), np.array([0.03, 0.02, 1.0]), tall * 0.42, 0.075, 0)
    tips = np.array(tips)
    at = tips[rng.integers(len(tips), size=count)]
    ball = rng.normal(size=(count, 3))
    ball /= np.linalg.norm(ball, axis=1)[:, None]
    at = at + ball * (0.27 * rng.uniform(0, 1, count) ** 0.45)[:, None] * np.array([1, 1, 0.75])
    # Bring it to one metre in radius and the right height.
    k = 1.0 / np.percentile(np.hypot(at[:, 0], at[:, 1]), 97)
    kz = tall / np.percentile(at[:, 2], 99.5)
    at = at * (k, k, kz)
    v = np.array(v) * (k, k, kz)
    lv, lf = quads(at, size)
    m = mesh_of(name, np.vstack([v, lv]), fc + (lf + len(v)).tolist())
    m.materials.append(M["bark"])
    m.materials.append(M[leaf])
    m.polygons.foreach_set("material_index", np.concatenate([np.zeros(len(fc), int), np.ones(len(lf), int)]))
    return m


def kit(name, meshes):
    """A set of things to be copied about, kept out of sight itself."""
    col = bpy.data.collections.new(name)
    for i, m in enumerate(meshes):
        col.objects.link(bpy.data.objects.new(f"{name}{i}", m))
    return col


young = kit("young", [tree(f"young{i}", "leaf" if i % 3 else "leaf2", 5200, 0.105, 2.0 + 0.15 * i) for i in range(4)])
old = kit("old", [tree(f"old{i}", "leaf" if i % 2 else "leaf2", 15000, 0.066, 1.75 + 0.12 * i) for i in range(4)])


def hedge_piece(i):
    n = 5200
    at = np.column_stack([rng.uniform(-2.3, 2.3, n), rng.normal(0, 0.42, n).clip(-0.85, 0.85), rng.uniform(0.02, 1, n) ** 0.7 * 1.7])
    at[:, 2] *= 1 + 0.16 * waves(at[:, 0], at[:, 0] * 0 + i * 9, 2.2, 30 + i)
    at[:, 1] *= 1.05 - 0.28 * (at[:, 2] / 1.9)
    v, fc = quads(at, 0.15)
    m = mesh_of(f"hedge{i}", v, fc)
    m.materials.append(M["leaf" if i % 2 else "leaf2"])
    return m


hedges = kit("hedges", [hedge_piece(i) for i in range(4)])


def tuft(i, tall):
    n = 16
    v, fc = [], []
    for k in range(n):
        a, r = rng.uniform(0, math.tau), rng.uniform(0, 0.16)
        x, y = r * math.cos(a), r * math.sin(a)
        lean, h, b = rng.uniform(0.05, 0.4), tall * rng.uniform(0.55, 1.15), rng.uniform(0, math.tau)
        w = 0.011
        dx, dy = math.cos(b) * w, math.sin(b) * w
        top = (x + math.cos(a) * lean * h, y + math.sin(a) * lean * h)
        mid = (x + math.cos(a) * lean * h * 0.35, y + math.sin(a) * lean * h * 0.35)
        s = len(v)
        v += [(x - dx, y - dy, 0), (x + dx, y + dy, 0), (mid[0] + dx * 0.8, mid[1] + dy * 0.8, h * 0.55), (mid[0] - dx * 0.8, mid[1] - dy * 0.8, h * 0.55), (*top, h)]
        fc += [[s, s + 1, s + 2, s + 3], [s + 3, s + 2, s + 4]]
    m = mesh_of(f"tuft{i}", v, fc)
    m.materials.append(M["blade"])
    return m


tufts = kit("tufts", [tuft(i, 0.42 + 0.07 * i) for i in range(4)])


def copier():
    g = bpy.data.node_groups.new("copies", "GeometryNodeTree")
    g.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    g.interface.new_socket("Kit", in_out="INPUT", socket_type="NodeSocketCollection")
    g.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    n = Nodes(g)
    i = n.add("NodeGroupInput")
    kit_ = n.add("GeometryNodeCollectionInfo", {"Collection": i.outputs[1], "Separate Children": True, "Reset Children": True})
    named = lambda name, kind: n.add("GeometryNodeInputNamedAttribute", {"Name": name}, data_type=kind).outputs[0]
    rot = n.add("FunctionNodeEulerToRotation", {0: named("turn", "FLOAT_VECTOR")}).outputs[0]
    put = n.add("GeometryNodeInstanceOnPoints", {"Points": i.outputs[0], "Instance": kit_.outputs[0], "Pick Instance": True, "Instance Index": named("pick", "INT"), "Rotation": rot, "Scale": named("size", "FLOAT_VECTOR")})
    n.add("NodeGroupOutput", {0: put.outputs[0]})
    return g


COPIES = copier()


def scatter(name, at, size, kit_, group, turn=None):
    at = np.asarray(at, float)
    n = len(at)
    if n == 0:
        return
    m = bpy.data.meshes.new(name)
    m.vertices.add(n)
    m.vertices.foreach_set("co", at.ravel())
    size = np.asarray(size, float)
    size = np.repeat(size[:, None], 3, 1) if size.ndim == 1 else size
    t = np.zeros((n, 3))
    t[:, 2] = rng.uniform(0, math.tau, n) if turn is None else turn
    m.attributes.new("size", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", size.ravel())
    m.attributes.new("turn", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", t.ravel())
    m.attributes.new("pick", "INT", "POINT").data.foreach_set("value", rng.integers(4, size=n).astype(np.int32))
    m.update()
    o = add(name, m, group)
    mod = o.modifiers.new("copies", "NODES")
    mod.node_group = COPIES
    key = [s.identifier for s in COPIES.interface.items_tree if s.name == "Kit"][0]
    getattr(mod.properties.inputs, key).value = kit_


on_land = lambda p, up=0.0: np.column_stack([p, ground(p) + up])


def along(line, step, closed=False):
    line = np.vstack([line, line[:1]]) if closed else np.asarray(line, float)
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    s = np.arange(step / 2, run[-1], step)
    p = np.column_stack([np.interp(s, run, line[:, k]) for k in (0, 1)])
    q = np.column_stack([np.interp(s + 0.5, run, line[:, k]) for k in (0, 1)]) - np.column_stack([np.interp(s - 0.5, run, line[:, k]) for k in (0, 1)])
    return p, np.arctan2(q[:, 1], q[:, 0])


# The hedge round the field, on the outside of the red line, open at the gate.
mid = edge.mean(0)
out = np.array([p + (p - mid) / np.hypot(*(p - mid)) * 1.1 for p in edge])
p, a = along(out, 3.4, True)
ok = np.hypot(*(p - gate).T) > 8.5
scatter("hedge", on_land(p[ok]), np.column_stack([np.ones(ok.sum()), np.ones(ok.sum()), rng.uniform(0.85, 1.2, ok.sum())]), hedges, "land", a[ok])
old_at, old_r = [], []
for q in p[ok][:: 7]:
    if rng.uniform() < 0.32 and np.hypot(*(q - gate)) > 30:
        old_at.append(q + rng.normal(size=2) * 0.6)
        old_r.append(rng.uniform(3.0, 5.2))

# Every other field boundary, and the lane's own hedges.
bits, turns = [], []


def hedge_line(line, step=4.0):
    p, a = along(line, step)
    r = np.hypot(*p.T)
    keep = (off_site(p) > 14) & (dist_to(lane, p, False) > 7) & (r < 2600) & (ground(p) > WATER_Z + 2.5)
    bits.append(p[keep])
    turns.append(a[keep])
    for q in p[keep][:: 5]:
        if rng.uniform() < 0.34:
            old_at.append(q)
            old_r.append(rng.uniform(3.2, 7.0))


grid = np.linspace(-2800, 2800, 500)
unwarp = lambda p: p - 45 * np.column_stack([waves(p[:, 0], p[:, 1], 430, 20), waves(p[:, 0], p[:, 1], 390, 21)])
for k in range(-15, 16):
    hedge_line(unwarp(np.column_stack([np.full(500, k * 185.0 - 92), grid])))
for k in range(-18, 19):
    hedge_line(unwarp(np.column_stack([grid, np.full(500, k * 150.0 - 92)])))
bits, turns = np.vstack(bits), np.concatenate(turns)
scatter("hedges", on_land(bits), np.column_stack([np.full(len(bits), 1.0), np.full(len(bits), 1.2), rng.uniform(0.8, 1.4, len(bits))]), hedges, "land", turns)
for s in (4.6, -4.6):
    d = np.gradient(lane_fine, axis=0)
    d /= np.hypot(*d.T)[:, None]
    side = lane_fine + np.column_stack([-d[:, 1], d[:, 0]]) * s
    p, a = along(side, 3.4)
    ok = (np.hypot(*p.T) < 1500) & (np.hypot(*(p - (gate - (0, 10))).T) > (13 if s > 0 else 0)) & (off_site(p) > 2.0) & (ground(p) > WATER_Z + 2)
    scatter(f"lane{s}", on_land(p[ok]), np.column_stack([np.ones(ok.sum()), np.ones(ok.sum()), rng.uniform(0.6, 0.95, ok.sum())]), hedges, "land", a[ok])
# Copses.
for _ in range(46):
    ang, r = rng.uniform(0, math.tau), rng.uniform(260, 2300)
    c0 = np.array([math.cos(ang), math.sin(ang)]) * r
    k = rng.integers(8, 34)
    q = c0 + rng.normal(size=(k, 2)) * rng.uniform(14, 38)
    q = q[(off_site(q) > 45) & (dist_to(lane, q, False) > 14) & (ground(q) > WATER_Z + 3)]
    old_at += q.tolist()
    old_r += rng.uniform(4.0, 7.5, len(q)).tolist()
old_at = np.array(old_at)
view = np.array(CAMS["wide"]["at"][:2])
clear = (np.hypot(*(old_at - view).T) > 60) & ~((old_at[:, 1] < -96) & (np.abs(old_at[:, 0] - 30) < 95))
scatter("trees", on_land(old_at[clear], -0.1), np.array(old_r)[clear], old, "land")

t = site["siteTrees"] + site["gardenTrees"]
scatter("planted", [(*q["at"], 0.03) for q in t], [q["r"] for q in t], young, "homes")

# Long grass where it can be seen: in the field, and along the verges.
n = 170000
g = rng.uniform((-116, -93), (116, 93), (n, 2))
inside_ = off_site(g)
in_field = g[inside_ < -0.4]
scatter("meadow", on_land(in_field), rng.uniform(0.7, 1.5, len(in_field)), tufts, "field")
spare = in_field[::3]
taken = np.zeros(len(spare), bool)
for pl in site["plots"]:
    taken |= inside(np.array(pl["plot"], float), spare)
for l in site["roads"]:
    taken |= dist_to(np.array(l, float), spare, False) < site["roadWidthM"] / 2 + 2.3
for r in f["pavement"] + f["road"] + f["green"]:
    taken |= inside(np.array(r, float), spare)
scatter("spare", on_land(spare[~taken]), rng.uniform(0.5, 0.9, (~taken).sum()), tufts, "homes")
verge = rng.uniform((-220, -300), (260, -60), (150000, 2))
verge = verge[(off_site(verge) > 1.8) & (dist_to(lane, verge, False) > 3.0)]
scatter("verge", on_land(verge), rng.uniform(0.8, 1.7, len(verge)), tufts, "land")

# Lights across the water.
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.1)
vm = bpy.data.meshes.new("village")
bm.to_mesh(vm)
bm.free()
vm.materials.append(M["village"])
for _ in range(16):
    a, off = rng.uniform(1330, 1900), rng.uniform(-900, 900)
    c0 = np.array([a * math.cos(SUN_AZ) - off * math.sin(SUN_AZ), a * math.sin(SUN_AZ) + off * math.cos(SUN_AZ)])
    for q in c0 + rng.normal(size=(rng.integers(3, 13), 2)) * 48:
        z = ground(q[None])[0]
        if z > WATER_Z + 2:
            o = add("far", vm, "homes")
            o.location = (*q, z + 4)
            o.scale = (rng.uniform(0.5, 1.0),) * 3

# ---------------------------------------------------------------- the lines
def wire(name, rings, z, radius, mat, group, closed=True):
    c = bpy.data.curves.new(name, "CURVE")
    c.dimensions = "3D"
    c.bevel_depth = radius
    c.bevel_resolution = 1
    for r in rings:
        s = c.splines.new("POLY")
        s.points.add(len(r) - 1)
        for p, q in zip(s.points, r):
            p.co = (q[0], q[1], z, 1)
        s.use_cyclic_u = closed
    c.materials.append(M[mat])
    add(name, c, group)


wire("red line", [site["boundary"]], 2.35, 0.26, "red", "field")
wire("red line 2", [site["boundary"]], 2.35, 0.26, "red", "plan")
wire("homes", [p["house"] for p in site["plots"]] + [p["garage"] for p in site["plots"] if p["garage"]], 0.75, 0.10, "line", "plan")
wire("plots", [p["plot"] for p in site["plots"]], 0.70, 0.05, "line2", "plan")
wire("roads", [r for r in f["pavement"]], 0.72, 0.09, "line", "plan")

# ---------------------------------------------------------------- the sky
w = bpy.data.worlds.new("sky")
S.world = w
n = Nodes(w.node_tree)
d = n.add("ShaderNodeTexCoord").outputs["Generated"]
base = n.add("ShaderNodeGroup", {0: d}, node_tree=SKY)
xyz = n.add("ShaderNodeSeparateXYZ", {0: d})
lift = n.math("ADD", n.math("MAXIMUM", xyz.outputs[2], 0.0), 0.10)
plane = n.add("ShaderNodeCombineXYZ", {0: n.math("DIVIDE", xyz.outputs[0], lift), 1: n.math("DIVIDE", xyz.outputs[1], lift)}).outputs[0]
drawn = n.add("ShaderNodeVectorRotate", {"Vector": plane, "Angle": 0.5}, rotation_type="Z_AXIS").outputs[0]
long_ = n.add("ShaderNodeVectorMath", {0: drawn, 1: (0.26, 1.25, 1.0)}, operation="MULTIPLY").outputs[0]
wisps = n.add("ShaderNodeTexNoise", {"Vector": long_, "Scale": 0.85, "Detail": 9.0, "Roughness": 0.62, "Distortion": 0.25}).outputs[0]
cover = n.ramp(wisps, [(0.50, (0, 0, 0)), (0.74, (1, 1, 1))])
cover = n.math("MULTIPLY", n.math("MULTIPLY", cover, 0.55), n.ramp(xyz.outputs[2], [(0.0, (0, 0, 0)), (0.05, (1, 1, 1)), (0.8, (0.5, 0.5, 0.5))]))
face = n.add("ShaderNodeVectorMath", {0: d, 1: (math.cos(SUN_AZ), math.sin(SUN_AZ), 0)}, operation="DOT_PRODUCT").outputs[1]
cloud = n.mix(n.math("MAXIMUM", face, 0.0), (0.30, 0.29, 0.38), (1.0, 0.50, 0.33))
strength = n.add("ShaderNodeValue")
hour_nodes["world"] = strength
bright = n.mix(cover, base.outputs[0], cloud)
n.add("ShaderNodeOutputWorld", {0: n.add("ShaderNodeBackground", {0: bright, 1: strength.outputs[0]}).outputs[0]})
sun = bpy.data.lights.new("sun", "SUN")
sun.angle = math.radians(2.2)
sun_o = bpy.data.objects.new("sun", sun)
S.collection.objects.link(sun_o)

# ---------------------------------------------------------------- the camera
cam = bpy.data.cameras.new("cam")
cam.clip_end = 20000
cam_o = bpy.data.objects.new("cam", cam)
S.collection.objects.link(cam_o)
S.camera = cam_o
S.render.engine = "CYCLES"
cy = S.cycles
cy.device = "CPU"
cy.samples = SAMPLES
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.04
cy.use_denoising = True
cy.denoiser = "OPENIMAGEDENOISE"
cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces, cy.transmission_bounces = 3, 2, 2, 2
cy.caustics_reflective = cy.caustics_refractive = False
cy.sample_clamp_indirect = 4
cy.use_light_tree = True
S.render.use_persistent_data = True
S.view_settings.view_transform = "AgX"
S.view_settings.look = "AgX - Medium High Contrast"
S.render.image_settings.file_format = "PNG"
S.render.image_settings.color_depth = "16"

for name in SHOTS:
    shot = SHOT[name]
    h, k = HOURS[shot["hour"]], CAMS[shot["cam"]]
    for key, node in hour_nodes["sky"].items():
        node.outputs[0].default_value = (*h[key], 1)
    for node in hour_nodes["haze"]:
        node.outputs[0].default_value = h["haze"]
    for node in hour_nodes["strength"] + [hour_nodes["world"]]:
        node.outputs[0].default_value = h["sky"]
    hour_nodes["homes"].outputs[0].default_value = 2.5 * h["homes"]
    sun.energy, sun.color = h["sun"], h["sun_c"]
    e = math.radians(h["sun_h"])
    sun_o.rotation_euler = Vector((math.cos(SUN_AZ) * math.cos(e), math.sin(SUN_AZ) * math.cos(e), math.sin(e))).to_track_quat("Z", "Y").to_euler()
    for l in lamps:
        l.energy = 3300 * h["lamps"]
    show = {"field": ("land", "field"), "plan": ("land", "field", "plan"), "homes": ("land", "homes")}[shot["stage"]]
    for key, g in groups.items():
        g.hide_render = key not in show
    bpy.data.objects["red line"].hide_render = shot["stage"] == "plan"
    S.view_settings.exposure = h["exposure"]
    cam_o.location = k["at"]
    cam_o.rotation_euler = (Vector(k["to"]) - Vector(k["at"])).to_track_quat("-Z", "Y").to_euler()
    cam.lens = k["mm"]
    cam.sensor_fit = "HORIZONTAL" if k["size"][0] > k["size"][1] else "HORIZONTAL"
    S.render.resolution_x, S.render.resolution_y = k["size"]
    S.render.resolution_percentage = round(100 * SCALE)
    S.render.filepath = f"{OUT}/{name}.png"
    bpy.ops.render.render(write_still=True)
    print("DONE", name, flush=True)
