"""
The revolver for the gun (docs/EXPANSION/GUN_PLAN.md): "Detective Special Revolver" by LonesomeDucky (OpenGameArt, CC0), a .blend with four bones
(Hammer, Trigger, Hinge = the crane the cylinder swings out on, Cylinder) and the six cartridges in one mesh. Run with Blender's Python (bpy 4.2):
  python -m pip install bpy==4.2.0   (Python 3.11)
  python tools/assets/revolver.py -- assets-src/opengameart/detective-special/detectivespecial46.blend perf-results/revolver_raw.glb
It separates the six cartridges into their own objects (round_0 at the top, then round by round the way the cylinder turns when the hammer is cocked,
seen from behind: counter-clockwise for a Colt), each parented to the Cylinder bone so they turn and swing out with it, and exports a GLB with the
skin and bones (Blender Z up -> glTF Y up: the barrel ends up along -Z, the top of the gun +Y). tools/assets/process-revolver.mjs takes it from there.
"""
import bpy, bmesh, sys, math
from mathutils import Vector

src, out = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=src)
arm = bpy.data.objects['Armature']; gun = bpy.data.objects['Revolver']
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = gun; gun.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bm = bmesh.from_edit_mesh(gun.data); bm.faces.ensure_lookup_table()
def find_islands(bm):
    """the cartridges: connected groups of faces with the Bullet material, with their middles"""
    bm.faces.ensure_lookup_table(); out, seen = [], set()
    for f in bm.faces:
        if f.material_index != 1 or f.index in seen: continue
        st, comp = [f], []; seen.add(f.index)
        while st:
            g = st.pop(); comp.append(g.index)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen and h.material_index == 1: seen.add(h.index); st.append(h)
        out.append((comp, sum((bm.faces[i].calc_center_median() for i in comp), Vector()) / len(comp)))
    return out
islands = find_islands(bm)
assert len(islands) == 6, f'expected six cartridges, found {len(islands)}'
axis = Vector((0.0, 0.0, 0.0359))     # the cylinder's axis runs along +Y through x 0, z 0.0359 (its bone)
def angle(c): return math.atan2(c.x - axis.x, c.z - axis.z)   # 0 at the top; from behind (looking along +Y) positive is to the shooter's right
order = sorted(islands, key=lambda it: round(math.degrees(angle(it[1]))) % 360)
bpy.ops.object.mode_set(mode='OBJECT')
for k, (comp, c) in enumerate(order):
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = gun; gun.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bm = bmesh.from_edit_mesh(gun.data); bm.faces.ensure_lookup_table()
    for f in bm.faces: f.select = False
    # the island again (indices shift after each separate): the cartridge island whose middle is nearest this one's
    best = min(find_islands(bm), key=lambda it: (it[1] - c).length)
    for i in best[0]: bm.faces[i].select = True
    bmesh.update_edit_mesh(gun.data); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    new = [o for o in bpy.context.selected_objects if o is not gun][0]; new.name = f'round_{k}'; new.data.name = f'round_{k}'
    new.vertex_groups.clear(); [new.modifiers.remove(m) for m in list(new.modifiers)]
    mw = new.matrix_world.copy(); new.parent = arm; new.parent_type = 'BONE'; new.parent_bone = 'Cylinder'; new.matrix_world = mw
    print(f'round_{k}: {len(comp)} faces at angle {math.degrees(angle(c)):.0f}')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=False, export_skins=True, export_animations=False, export_apply=False, export_yup=True, export_image_format='AUTO', export_tangents=False)
print('wrote', out)
