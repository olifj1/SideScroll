#!/usr/bin/env python3
"""Bake exports from the phone into SideScroll's built-in content (publishing).

Usage (run from the repo root, by a Claude session or on a desktop):
    python3 tools/bake_project.py FILE [FILE ...]

Each FILE can be:
  - a Project Backup export (SS-PROJECT-SNAPSHOT-....json): rebuilds the whole
    built-in content from it;
  - a character export (SS-CHARACTER-....json) or "Export all characters" file
    (SS-CHARACTERS-ALL-....json): publishes those characters on top;
  - a Publish Lab package (SS-PUBLISH-....json): publishes the ticked content
    areas (whole keys) and characters on top of the current built-in content.
With only character files, the current built-in content is the starting point,
so a single character can be published without a full backup.

Writes:
  project-defaults-data.js  built-in content, read by project-defaults.js whenever
                            a device has no saved value for a key
  design-doc.json           the Design Lab working document (Project Backup only)
  assets/char-<id>-<hash>.png
                            imported character artwork, so published characters
                            work on every device; their atlas documents are
                            switched to {kind:'bundled', file}. The content hash
                            gives changed art a new file name (art is cached by
                            exact URL); older files for that character are removed.

Projects (docs/PROJECTS_PLAN.md stage 4): a file made inside a project other than
Woodland records it (`project: {id, name}`). Such files are baked into that
project's own folder instead — projects/<id>/defaults-data.js (with `project` and
`assets`, the list of its published files) and projects/<id>/assets/ — and
projects/published.json gets the project's version. Woodland's files are never
touched by a project's bake, and all files in one run must be from one project.

Inputs in an older saved-data format (e.g. character IDs original / alternate /
fox, rig families human / fox) are upgraded first by saved_data_migrations.py,
the mirror of saved-data-migrations.js, so built-in content is always current.

What is built in comes from storage-catalogue.json: keys with scope "content"
or "migration" are built in; everything else (local settings, play progress,
transient state, backups, stale keys) is left out. A key the catalogue does not
know is left out with a warning: classify it there first.
"""
import base64
import hashlib
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from saved_data_migrations import IDS, js_json, migrate_raw, upgrade_package  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT / 'project-defaults-data.js'
ASSETS_DIR = ROOT / 'assets'
PROJECT = None  # None = Woodland; else the project id being baked (set by main)
PROJECT_ID = re.compile(r'^[a-z0-9][a-z0-9-]{0,39}$')

SNAPSHOT_SCHEMA = 'sidescroll.project-snapshot.v1'
PACKAGE_SCHEMA = 'sidescroll.character-package.v1'
COLLECTION_SCHEMA = 'sidescroll.character-collection.v1'
PUBLISH_SCHEMA = 'sidescroll.publish-package.v1'
DESIGN_DOC_KEY = 'sidescroll-design-doc-working-v2'
ATLAS_KEY = 'sidescroll.animlab.atlas-docs.v1'
LIBRARY_KEY = 'sidescroll.animlab.character-library.v1'
PUBLISHED_SCOPES = {'content', 'migration'}
ROLES_AREA = 'CharacterRoles'  # Publish Lab area id for the registry's roles & categories
CHARACTER_ID = re.compile(r'^(char-[1-3]|user-[a-z0-9-]{5,40})$')
ASSET_LIBRARY_KEY = 'sidescroll.asset-library.v1'  # imported assets (asset-library.js)
ASSET_NAME = re.compile(r'^asset-[a-z0-9]+-[a-z0-9]+$')
TERRAIN_SURFACES_KEY = 'sidescroll.terrain-surfaces.v1'  # terrain surfaces, incl. imported textures (World Lab)
EVENTS_KEY = 'sidescroll.story.events.v1'  # the events library; Narration steps hold a voice clip (narration.js)
NARRATION_FILE = re.compile(r'^narration-[0-9a-f]{10}\.(?:m4a|mp3|wav|ogg|aac|webm)$')
NARRATION_TYPES = {'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3',
                   'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/ogg': 'ogg', 'audio/webm': 'webm'}
ASSET_FILE = re.compile(r'^(asset-[a-z0-9]+-[a-z0-9]+)-[0-9a-f]{10}\.(?:png|glb)$')
EMPTY = {
    LIBRARY_KEY: lambda: {'schema': 'animlab.character-library.v1', 'entries': []},
    ATLAS_KEY: lambda: {'schema': 'animlab.atlas-map.v1', 'characters': {}},
    'sidescroll.animlab.setup.v1': dict,
    'sidescroll.animlab.sparse.clips.v1': lambda: {'schema': 'animlab.sparse.v1', 'sampleCount': 16, 'families': {}},
    'sidescroll.animlab.static-reference.v1': lambda: {'schema': 'animlab.static-reference.v1', 'contexts': {}},
    'sidescroll.animlab.reference.settings.v1': lambda: {'schema': 'animlab.reference.settings.v1', 'contexts': {}},
    'sidescroll.characters.registry.v1': lambda: {'schema': 'sidescroll.character-registry.v1', 'characters': {}},
    'sidescroll.rig-templates.v1': lambda: {'schema': 'sidescroll.rig-templates.v1', 'templates': {}, 'order': []},
    'sidescroll.animation-templates.v1': lambda: {'schema': 'sidescroll.animation-templates.v1', 'templates': {}, 'order': []},
    'sidescroll.action-slots.v1': lambda: {'schema': 'sidescroll.action-slots.v1', 'slots': {}, 'order': []},
    'sidescroll.animlab.character-clips.v1': lambda: {'schema': 'sidescroll.character-clips.v1', 'characters': {}},
}


def compact(value):
    # Exactly as the browser writes it (see saved_data_migrations.js_json).
    return js_json(value)


def load_current():
    if not DATA_FILE.exists():  # a project's first publish
        return None, {}, []
    text = DATA_FILE.read_text(encoding='utf-8')
    data = json.loads(text[text.index('{'):text.rindex('}') + 1])
    return data.get('exportedAt'), dict(data.get('storage', {})), list(data.get('characters', []))


def write_design_doc(doc, report):
    """Writes the Design Lab document to design-doc.json, unless it is in an older
    layout (schemaVersion) than the one already published: a device that has not
    opened Design Lab since a rewrite still holds the old document."""
    doc.pop('workingUpdated', None)
    if PROJECT:
        report['skipped'].append((DESIGN_DOC_KEY, 'a project\'s Design Lab document is not published yet (design-doc.json is Woodland\'s)'))
        return
    try:
        current = json.loads((ROOT / 'design-doc.json').read_text(encoding='utf-8')).get('schemaVersion', 1)
    except (OSError, ValueError):
        current = 0
    if (doc.get('schemaVersion') or 1) < current:
        report['skipped'].append((DESIGN_DOC_KEY, f'older design document layout (schema {doc.get("schemaVersion") or 1} < {current}), not published'))
        return
    (ROOT / 'design-doc.json').write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    report['design'] = True


def bake_publish_areas(storage, pkg, catalogue, report):
    """Whole content keys from a Publish Lab package, on top of the built-in content."""
    for key, value in sorted((pkg.get('storage') or {}).items()):
        info = catalogue.get(key)
        if info is None:
            report['unknown'].append(key)
        elif key == DESIGN_DOC_KEY:
            write_design_doc(json.loads(value) if isinstance(value, str) else value, report)
        elif info['scope'] not in PUBLISHED_SCOPES:
            sys.exit(f'Publish package contains {key}, which is not published content ({info["scope"]}).')
        else:
            storage[key] = value if isinstance(value, str) else json.dumps(value)
    report['areas'].extend('Start screen' if a == 'Listing' else a for a in (pkg.get('areas') or []) if a != ROLES_AREA)
    shared = pkg.get('registryShared')
    if isinstance(shared, dict):
        # Character roles & categories: project-wide lists in the registry, kept
        # apart from each character's own entry (which character packages publish).
        key = 'sidescroll.characters.registry.v1'
        reg = json.loads(storage[key]) if isinstance(storage.get(key), str) else EMPTY[key]()
        for field in ('roles', 'categories'):
            if isinstance(shared.get(field), list):
                reg[field] = shared[field]
        reg.setdefault('schema', 'sidescroll.character-registry.v1')
        reg.setdefault('characters', {})
        storage[key] = compact(reg)
        report['areas'].append('Character roles & categories')


def bake_snapshot(snapshot, catalogue, report):
    storage = {}
    for entry in sorted(snapshot['storage']['localStorage'], key=lambda e: e['key']):
        key, value = entry['key'], entry['value']
        info = catalogue.get(key)
        if info is None:
            report['unknown'].append(key)
        elif key == DESIGN_DOC_KEY:
            report['skipped'].append((key, 'written to design-doc.json instead'))
            write_design_doc(json.loads(value) if isinstance(value, str) else value, report)
        elif info['scope'] not in PUBLISHED_SCOPES:
            report['skipped'].append((key, info['scope']))
        else:
            storage[key] = value if isinstance(value, str) else json.dumps(value)
    return storage


# ---- character packages (same semantics as character-packages.js "Replace") ----
def read_json(storage, key):
    raw = storage.get(key)
    return json.loads(raw) if raw else EMPTY.get(key, dict)()


def apply_slice(storage, s, catalogue):
    key = s['key']
    if catalogue.get(key, {}).get('scope') != 'content':
        sys.exit(f'Character file touches {key}, which is not published content.')
    if 'entry' in s:
        root = read_json(storage, key)
        entries = [e for e in root.get('entries', []) if e.get('id') != s['entry']]
        index = next((i for i, e in enumerate(root.get('entries', [])) if e.get('id') == s['entry']), len(entries))
        if s.get('present'):
            entries.insert(min(index, len(entries)), s['value'])
        root['entries'] = entries
        storage[key] = compact(root)
    elif 'prefix' in s:
        root = read_json(storage, key)
        contexts = {k: v for k, v in root.get('contexts', {}).items() if not k.startswith(s['prefix'])}
        contexts.update(s.get('value') or {})
        root['contexts'] = contexts
        storage[key] = compact(root)
    elif s.get('path') is None:
        if s.get('present'):
            storage[key] = s['value']
        else:
            storage.pop(key, None)
    else:
        if not s.get('present') and key not in storage:
            return
        root = read_json(storage, key)
        node = root
        for part in s['path'][:-1]:
            node = node.setdefault(part, {})
        if s.get('present'):
            node[s['path'][-1]] = s['value']
        else:
            node.pop(s['path'][-1], None)
        storage[key] = compact(root)


def publish_artwork(storage, cid, artwork, report):
    """Move an IndexedDB atlas image into assets/ and point the atlas at it."""
    atlas_map = read_json(storage, ATLAS_KEY)
    doc = atlas_map.get('characters', {}).get(cid)
    atlas = (doc or {}).get('atlas') or {}
    if atlas.get('kind') != 'indexeddb':
        return
    art = (artwork or {}).get(atlas.get('id'))
    if not art:
        report['warnings'].append(f'{cid}: atlas image {atlas.get("id")} is not in this file; it stays phone-only.')
        return
    header, b64 = art['dataUrl'].split(',', 1)
    if header != 'data:image/png;base64':
        sys.exit(f'{cid}: artwork is not a PNG.')
    png = base64.b64decode(b64)
    name = f'char-{cid}-{hashlib.sha256(png).hexdigest()[:10]}.png'
    (ASSETS_DIR / name).write_bytes(png)
    for old in ASSETS_DIR.glob(f'char-{cid}-*.png'):
        if old.name != name:
            old.unlink()
            report['removed'].append(old.name)
    doc['atlas'] = {'kind': 'bundled', 'file': name, 'name': atlas.get('name', ''),
                    'width': atlas.get('width'), 'height': atlas.get('height'), 'bytes': len(png)}
    atlas_map['characters'][cid] = doc
    storage[ATLAS_KEY] = compact(atlas_map)
    report['art'].append(f'{name} ({len(png):,} bytes)')


SETUP_KEY = 'sidescroll.animlab.setup.v1'
TEXTURE_FILE = re.compile(r'^tex-(.+)-[0-9a-f]{10}\.png$')
MODEL_FILE = re.compile(r'^mdl-(.+)-[0-9a-f]{10}\.glb$')
GLB_MAGIC = b'glTF'


def body3d_setups(storage, cid):
    """(key, root, setup) for the character's setup holding a 3D body: its library entry's, or the original characters'."""
    lib = read_json(storage, LIBRARY_KEY)
    for entry in lib.get('entries') or []:
        if entry.get('id') == cid and isinstance(entry.get('setup'), dict):
            yield LIBRARY_KEY, lib, entry['setup']
    setups = read_json(storage, SETUP_KEY)
    if isinstance(setups.get(cid), dict):
        yield SETUP_KEY, setups, setups[cid]


def body3d_parts(setup):
    """Every part of a setup's 3D body: its own, and its clothes' (body3d.wardrobe, wardrobe.js)."""
    body = setup.get('body3d') or {}
    yield from body.get('parts') or []
    for item in (body.get('wardrobe') or {}).get('items') or []:
        yield from item.get('parts') or []


def publish_body3d_textures(storage, cid, artwork, report):
    """Move the pictures on a character's 3D body parts (setup.body3d, shapes3d.js) from IndexedDB into
    tex-<character id>-<hash>.png beside its other art, and point the parts at them; old ones are removed."""
    used, used_models = set(), set()
    for key, root, setup in body3d_setups(storage, cid):
        changed = False
        for part in body3d_parts(setup):
            # A made model (models3d.js): the whole .glb as mdl-<character id>-<hash>.glb.
            model = part.get('model') or {}
            if part.get('shape') == 'model' and model.get('kind') == 'bundled':
                used_models.add(model.get('file'))
            elif part.get('shape') == 'model' and model.get('kind') == 'indexeddb':
                art = (artwork or {}).get(model.get('id'))
                if not art:
                    report['warnings'].append(f'{cid}: a 3D model ({model.get("id")}) is not in this file; it stays phone-only.')
                else:
                    header, b64 = art['dataUrl'].split(',', 1)
                    glb = base64.b64decode(b64)
                    if header != 'data:model/gltf-binary;base64' or glb[:4] != GLB_MAGIC:
                        sys.exit(f'{cid}: a 3D model is not a .glb file.')
                    name = f'mdl-{cid}-{hashlib.sha256(glb).hexdigest()[:10]}.glb'
                    if not (ASSETS_DIR / name).exists():
                        (ASSETS_DIR / name).write_bytes(glb)
                        report['art'].append(f'{name} ({len(glb):,} bytes) · 3D model')
                    part['model'] = {'kind': 'bundled', 'file': name}
                    used_models.add(name)
                    changed = True
            tex = part.get('texture') or {}
            if tex.get('kind') == 'bundled':
                used.add(tex.get('file'))
                continue
            if tex.get('kind') != 'indexeddb':
                continue
            art = (artwork or {}).get(tex.get('id'))
            if not art:
                report['warnings'].append(f'{cid}: a 3D body picture ({tex.get("id")}) is not in this file; it stays phone-only.')
                continue
            header, b64 = art['dataUrl'].split(',', 1)
            if header != 'data:image/png;base64':
                sys.exit(f'{cid}: a 3D body picture is not a PNG.')
            png = base64.b64decode(b64)
            name = f'tex-{cid}-{hashlib.sha256(png).hexdigest()[:10]}.png'
            (ASSETS_DIR / name).write_bytes(png)
            part['texture'] = {'kind': 'bundled', 'file': name}
            used.add(name)
            changed = True
            report['art'].append(f'{name} ({len(png):,} bytes) · 3D body picture')
        if changed:
            storage[key] = compact(root)
    for old in ASSETS_DIR.glob(f'tex-{cid}-*.png'):
        if old.name not in used and TEXTURE_FILE.match(old.name):
            old.unlink()
            report['removed'].append(old.name)
    for old in ASSETS_DIR.glob(f'mdl-{cid}-*.glb'):
        if old.name not in used_models and MODEL_FILE.match(old.name):
            old.unlink()
            report['removed'].append(old.name)


def bake_characters(storage, packages, catalogue, report):
    published = []
    for pkg in packages:
        cid = pkg.get('character', {}).get('id', '')
        if not CHARACTER_ID.match(cid):
            sys.exit(f'Character file has an invalid character ID: {cid!r}')
        for s in pkg.get('slices', []):
            apply_slice(storage, s, catalogue)
        publish_artwork(storage, cid, pkg.get('artwork'), report)
        publish_body3d_textures(storage, cid, pkg.get('artwork'), report)
        published.append({'id': cid, 'name': pkg['character'].get('name', cid), 'exportedAt': pkg.get('exportedAt')})
        report['characters'].append(pkg['character'].get('name', cid))
    return published


def warn_phone_only_art(storage, report):
    for cid, doc in read_json(storage, ATLAS_KEY).get('characters', {}).items():
        if (doc.get('atlas') or {}).get('kind') == 'indexeddb':
            report['warnings'].append(f'{cid}: artwork is still phone-only (IndexedDB). '
                                      'Export the character in Character Lab and bake that file too.')
    ids = [e.get('id') for e in read_json(storage, LIBRARY_KEY).get('entries') or []] + list(read_json(storage, SETUP_KEY))
    for cid in ids:
        for _, _, setup in body3d_setups(storage, cid):
            if any((p.get('texture') or {}).get('kind') == 'indexeddb' or (p.get('model') or {}).get('kind') == 'indexeddb'
                   for p in body3d_parts(setup)):
                report['warnings'].append(f'{cid}: pictures or models on its 3D body are still phone-only. '
                                          'Export the character in Character Lab and bake that file too.')


def publish_terrain_art(storage, art_map, report):
    """Move imported terrain textures' IndexedDB pictures (carried in a publish package's assetArt)
    into assets/terrain-<surface id>-<hash>.png and point each surface at that file."""
    surfaces = read_json(storage, TERRAIN_SURFACES_KEY)
    changed = False
    for sid, d in (surfaces.get('defs') or {}).items():
        art = d.get('art') or {}
        if art.get('kind') != 'indexeddb':
            continue
        if not re.match(r'^custom-[a-z0-9]+-[a-z0-9]+$', sid):
            sys.exit(f'Terrain texture has an invalid id: {sid!r}')
        data = (art_map or {}).get(art.get('id'))
        if not data:
            continue
        header, b64 = data.split(',', 1)
        if header != 'data:image/png;base64':
            sys.exit(f'{d.get("label", sid)}: texture is not a PNG.')
        png = base64.b64decode(b64)
        file = f'terrain-{sid}-{hashlib.sha256(png).hexdigest()[:10]}.png'
        (ASSETS_DIR / file).write_bytes(png)
        d['art'] = {'kind': 'bundled', 'file': file, 'width': art.get('width'), 'height': art.get('height')}
        report['art'].append(f'{file} ({len(png):,} bytes) · {d.get("label", sid)}')
        changed = True
    if changed:
        storage[TERRAIN_SURFACES_KEY] = compact(surfaces)


def tidy_terrain_art(storage, report):
    """Remove published terrain textures nothing refers to any more; note ones still phone-only."""
    defs = (read_json(storage, TERRAIN_SURFACES_KEY).get('defs') or {}).values()
    used = {d['art']['file'] for d in defs if (d.get('art') or {}).get('kind') == 'bundled'}
    for path in ASSETS_DIR.glob('terrain-custom-*.png'):
        if path.name not in used:
            path.unlink()
            report['removed'].append(path.name)
    for d in defs:
        if (d.get('art') or {}).get('kind') == 'indexeddb':
            report['warnings'].append(f'Terrain texture "{d.get("label", d.get("id"))}": picture is still phone-only. '
                                      'Publish the World area from Publish Lab on the phone that imported it.')


def narration_steps(events):
    return [st for e in events.get('events') or [] for st in e.get('steps') or [] if st.get('type') == 'narrate' and isinstance(st.get('clip'), dict)]


def publish_narration(storage, art_map, report):
    """Move Narration steps' voice clips (IndexedDB, carried in a publish package's assetArt) into
    assets/narration-<hash>.<ext> and point each step at that file."""
    events = read_json(storage, EVENTS_KEY)
    changed = False
    for st in narration_steps(events):
        clip = st['clip']
        if clip.get('kind') != 'indexeddb':
            continue
        data = (art_map or {}).get(clip.get('id'))
        if not data:
            continue
        header, b64 = data.split(',', 1)
        mime = header[5:].split(';')[0] if header.startswith('data:') else ''
        ext = NARRATION_TYPES.get(mime)
        if not ext or not header.endswith(';base64'):
            sys.exit(f'Narration clip "{clip.get("name", "")}" is not an audio file I know ({mime or "no type"}).')
        audio = base64.b64decode(b64)
        file = f'narration-{hashlib.sha256(audio).hexdigest()[:10]}.{ext}'
        (ASSETS_DIR / file).write_bytes(audio)
        st['clip'] = {'kind': 'bundled', 'file': file, 'name': clip.get('name', 'Narration'), 'seconds': clip.get('seconds', 1)}
        line = f'{file} ({len(audio):,} bytes) · narration "{clip.get("name", "")}"'
        if line not in report['art']:
            report['art'].append(line)
        changed = True
    if changed:
        storage[EVENTS_KEY] = compact(events)


def tidy_narration(storage, report):
    """Remove published voice clips no Narration step uses any more; note ones still phone-only."""
    steps = narration_steps(read_json(storage, EVENTS_KEY))
    used = {st['clip'].get('file') for st in steps if st['clip'].get('kind') == 'bundled'}
    for path in ASSETS_DIR.glob('narration-*'):
        if NARRATION_FILE.match(path.name) and path.name not in used:
            path.unlink()
            report['removed'].append(path.name)
    for st in steps:
        if st['clip'].get('kind') == 'indexeddb':
            report['warnings'].append(f'Narration clip "{st["clip"].get("name", "")}": audio is still phone-only. '
                                      'Publish the Story area from Publish Lab on the phone that imported it.')


def publish_asset_art(storage, art_map, report):
    """Move imported assets' IndexedDB art (carried in a publish package's
    assetArt) into assets/<asset name>-<hash>.png and point each entry at it."""
    lib = read_json(storage, ASSET_LIBRARY_KEY)
    changed = False
    for entry in lib.get('assets') or []:
        art = entry.get('art') or {}
        if art.get('kind') == 'shapes3d':
            changed = publish_object3d_pictures(entry, art_map, report) or changed
            continue
        if art.get('kind') != 'indexeddb':
            continue
        name = entry.get('name', '')
        if not ASSET_NAME.match(name):
            sys.exit(f'Imported asset has an invalid name: {name!r}')
        data = (art_map or {}).get(art.get('id'))
        if not data:
            continue
        header, b64 = data.split(',', 1)
        if header != 'data:image/png;base64':
            sys.exit(f'{entry.get("label", name)}: artwork is not a PNG.')
        png = base64.b64decode(b64)
        file = f'{name}-{hashlib.sha256(png).hexdigest()[:10]}.png'
        (ASSETS_DIR / file).write_bytes(png)
        entry['art'] = {'kind': 'bundled', 'file': file, 'width': art.get('width'), 'height': art.get('height'),
                        'bytes': len(png), 'name': art.get('name', '')}
        report['art'].append(f'{file} ({len(png):,} bytes) · {entry.get("label", name)}')
        changed = True
    if changed:
        storage[ASSET_LIBRARY_KEY] = compact(lib)


def publish_object3d_pictures(entry, art_map, report):
    """A 3D object's pictures (on its shapes) and models carried in assetArt: write each to
    assets/<asset name>-<hash>.png / .glb and point the part at it."""
    name = entry.get('name', '')
    if not ASSET_NAME.match(name):
        sys.exit(f'Imported asset has an invalid name: {name!r}')
    changed = False
    art = entry.get('art') or {}
    # The collision model (art.collision) is published like a part's model.
    for part in [*(art.get('parts') or []), *([art['collision']] if isinstance(art.get('collision'), dict) else [])]:
        model = part.get('model') or {}
        data = (art_map or {}).get(model.get('id')) if model.get('kind') == 'indexeddb' else None
        if data:
            header, b64 = data.split(',', 1)
            glb = base64.b64decode(b64)
            if not header.endswith(';base64') or glb[:4] != b'glTF':
                sys.exit(f'{entry.get("label", name)}: its 3D model is not a .glb file.')
            file = f'{name}-{hashlib.sha256(glb).hexdigest()[:10]}.glb'
            (ASSETS_DIR / file).write_bytes(glb)
            part['model'] = {'kind': 'bundled', 'file': file}
            report['art'].append(f'{file} ({len(glb):,} bytes) · {entry.get("label", name)} (3D model)')
            changed = True
        # A shape's picture and a model part's baked light map (Light Lab) are both PNGs by image id.
        for key, label in (('texture', '3D picture'), ('lightmap', '3D light map')):
            tex = part.get(key) or {}
            if tex.get('kind') != 'indexeddb':
                continue
            data = (art_map or {}).get(tex.get('id'))
            if not data:
                continue
            header, b64 = data.split(',', 1)
            if header != 'data:image/png;base64':
                sys.exit(f'{entry.get("label", name)}: its {label} is not a PNG.')
            png = base64.b64decode(b64)
            file = f'{name}-{hashlib.sha256(png).hexdigest()[:10]}.png'
            (ASSETS_DIR / file).write_bytes(png)
            part[key] = {'kind': 'bundled', 'file': file}
            report['art'].append(f'{file} ({len(png):,} bytes) · {entry.get("label", name)} ({label})')
            changed = True
    return changed


def asset_art_files(entry):
    """Every published file an imported asset uses: its picture, or its 3D shapes' pictures."""
    art = entry.get('art') or {}
    files = {art.get('file')}
    for part in art.get('parts') or []:
        files.add((part.get('texture') or {}).get('file'))
        files.add((part.get('lightmap') or {}).get('file'))
        files.add((part.get('model') or {}).get('file'))
    files.add(((art.get('collision') or {}).get('model') or {}).get('file'))
    return files - {None}


def asset_phone_only(entry):
    art = entry.get('art') or {}
    if art.get('kind') == 'indexeddb':
        return True
    return any((p.get(k) or {}).get('kind') == 'indexeddb' for p in [*(art.get('parts') or []), *([art['collision']] if isinstance(art.get('collision'), dict) else [])] for k in ('texture', 'lightmap', 'model'))


def tidy_asset_art(storage, report):
    """Remove published asset art nothing refers to any more (replaced or deleted
    assets), and note imported assets whose art is still only on a phone."""
    entries = read_json(storage, ASSET_LIBRARY_KEY).get('assets') or []
    used = set().union(*(asset_art_files(e) for e in entries)) if entries else set()
    for path in [*ASSETS_DIR.glob('asset-*.png'), *ASSETS_DIR.glob('asset-*.glb')]:
        if ASSET_FILE.match(path.name) and path.name not in used:
            path.unlink()
            report['removed'].append(path.name)
    for e in entries:
        if asset_phone_only(e):
            report['warnings'].append(f'Imported asset "{e.get("label", e.get("name"))}": artwork is still phone-only. '
                                      'Publish the Assets area from Publish Lab on the phone that imported it.')


def rename_keys(storage, renamed):
    for old, new in renamed.items():
        if old in storage:
            value = storage.pop(old)
            storage.setdefault(new, value)


def project_of(data):
    """The project a file was made in: None for Woodland (no record, or 'main')."""
    pid = (data.get('project') or {}).get('id')
    if pid in (None, '', 'main'):
        return None
    if not PROJECT_ID.match(str(pid)):
        sys.exit(f'Invalid project id in file: {pid!r}')
    return pid


def use_project(pid):
    global DATA_FILE, ASSETS_DIR, PROJECT
    PROJECT = pid
    if pid:
        DATA_FILE = ROOT / 'projects' / pid / 'defaults-data.js'
        ASSETS_DIR = ROOT / 'projects' / pid / 'assets'
        ASSETS_DIR.mkdir(parents=True, exist_ok=True)


LISTING_AREA = 'Listing'  # Publish Lab area id for the start screen's name and splash
SPLASH_FILE = re.compile(r'^splash-[0-9a-f]{10}\.(?:jpg|png|webp)$')
SPLASH_TYPES = {'data:image/jpeg;base64': ('jpg', b'\xff\xd8\xff'), 'data:image/png;base64': ('png', b'\x89PNG'),
                'data:image/webp;base64': ('webp', b'RIFF')}


def publish_listing(name, publishes, report):
    """projects/list.json: what the start screen lists on every device (start-screen.js). A project's entry
    is its name and splash picture; Woodland ('main') has only a splash, and only once one is published."""
    splash = None
    for pkg in publishes:
        splash = (pkg.get('listing') or {}).get('splash') or splash
    if not PROJECT and not splash:
        return
    index_file = ROOT / 'projects' / 'list.json'
    try:
        index = json.loads(index_file.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        index = {}
    key = PROJECT or 'main'
    entry = dict(index.get(key) or {})
    if PROJECT:
        entry['name'] = name or entry.get('name') or PROJECT
    if splash:
        header, _, b64 = str(splash).partition(',')
        kind = SPLASH_TYPES.get(header)
        picture = base64.b64decode(b64) if kind else b''
        if not kind or not picture.startswith(kind[1]):
            sys.exit('The splash picture is not a JPEG, PNG or WebP image.')
        file = f'splash-{hashlib.sha256(picture).hexdigest()[:10]}.{kind[0]}'
        (ASSETS_DIR / file).write_bytes(picture)
        for old in ASSETS_DIR.glob('splash-*'):
            if old.name != file and SPLASH_FILE.match(old.name):
                old.unlink()
                report['removed'].append(old.name)
        entry['splash'] = (ASSETS_DIR / file).relative_to(ROOT).as_posix()
        report['art'].append(f'{file} ({len(picture):,} bytes) · splash picture')
    index[key] = entry
    index_file.parent.mkdir(exist_ok=True)
    index_file.write_text(json.dumps(dict(sorted(index.items())), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main(paths):
    catalogue_file = json.loads((ROOT / 'storage-catalogue.json').read_text(encoding='utf-8'))
    catalogue, renamed = catalogue_file['keys'], catalogue_file.get('renamed', {})
    report = {'skipped': [], 'unknown': [], 'warnings': [], 'art': [], 'removed': [], 'characters': [], 'design': False, 'areas': []}
    snapshots, packages, publishes = [], [], []
    projects = set()
    project_name = None
    for path in paths:
        data = json.loads(Path(path).read_text(encoding='utf-8'))
        schema = data.get('schema')
        projects.add(project_of(data))
        project_name = (data.get('project') or {}).get('name') or project_name
        for character in data.get('characters', []) if schema == COLLECTION_SCHEMA else []:
            projects.add(project_of(character) or project_of(data))
        if schema == SNAPSHOT_SCHEMA:
            for entry in data['storage']['localStorage']:
                entry['key'] = renamed.get(entry['key'], entry['key'])
            snapshots.append(data)
        elif schema == PACKAGE_SCHEMA:
            packages.append(data)
        elif schema == COLLECTION_SCHEMA:
            packages.extend(data.get('characters', []))
        elif schema == PUBLISH_SCHEMA:
            data['storage'] = {renamed.get(k, k): v for k, v in (data.get('storage') or {}).items()}
            publishes.append(data)
            packages.extend(data.get('characters', []))
        else:
            sys.exit(f'{path}: not a Project Backup, character export or Publish Lab package ({schema!r}).')
    if len(snapshots) > 1:
        sys.exit('Give at most one Project Backup export.')
    if len(projects) > 1:
        names = ', '.join(sorted(p or 'Woodland' for p in projects))
        sys.exit(f'These files come from different projects ({names}); bake each project on its own.')
    use_project(next(iter(projects)) if projects else None)

    if snapshots:
        exported_at = snapshots[0].get('exportedAt')
        storage = bake_snapshot(snapshots[0], catalogue, report)
        previous_characters = []
    else:
        exported_at, storage, previous_characters = load_current()
    if exported_at is None:  # a project's first publish
        exported_at = next((f.get('exportedAt') for f in publishes + packages if f.get('exportedAt')), None)
    for pkg in publishes:
        bake_publish_areas(storage, pkg, catalogue, report)
        publish_asset_art(storage, pkg.get('assetArt'), report)
        publish_terrain_art(storage, pkg.get('assetArt'), report)
        publish_narration(storage, pkg.get('assetArt'), report)
    rename_keys(storage, renamed)
    for key in list(storage):
        storage[key] = migrate_raw(key, storage[key])
    for pkg in packages:
        for s in pkg.get('slices', []):
            s['key'] = renamed.get(s['key'], s['key'])
        upgrade_package(pkg)
    published = bake_characters(storage, packages, catalogue, report)
    previous_characters = [dict(c, id=IDS.get(c.get('id'), c.get('id'))) for c in previous_characters]
    characters = [c for c in previous_characters if c['id'] not in {p['id'] for p in published}] + published
    warn_phone_only_art(storage, report)
    tidy_asset_art(storage, report)
    tidy_terrain_art(storage, report)
    tidy_narration(storage, report)
    publish_listing(project_name, publishes, report)

    data = {'schema': 'sidescroll.project-defaults.v1', 'exportedAt': exported_at,
            'characters': characters, 'renamedKeys': renamed, 'storage': dict(sorted(storage.items()))}
    if PROJECT:
        data['project'] = PROJECT
        data['assets'] = sorted(path.name for path in ASSETS_DIR.iterdir() if path.suffix in ('.png', '.glb', '.m4a', '.mp3', '.wav', '.ogg', '.aac', '.webm'))
    text = ('/* GENERATED by tools/bake_project.py from phone exports. Do not edit.\n'
            ' * Built-in content: project-defaults.js returns these values when a device has\n'
            ' * no saved value of its own for the key. */\n'
            'window.SIDESCROLL_PROJECT_DEFAULTS = ' + json.dumps(data, ensure_ascii=False) + ';\n')
    DATA_FILE.write_text(text, encoding='utf-8')
    if PROJECT:
        index_file = ROOT / 'projects' / 'published.json'
        try:
            index = json.loads(index_file.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            index = {}
        index[PROJECT] = hashlib.sha256(text.encode('utf-8')).hexdigest()[:12]
        index_file.write_text(json.dumps(dict(sorted(index.items())), indent=2) + '\n', encoding='utf-8')
        print(f'Project {PROJECT}: projects/{PROJECT}/defaults-data.js (version {index[PROJECT]})')

    print(f'Built in {len(storage)} keys ({sum(len(v) for v in storage.values()):,} chars)'
          + (f' from the {exported_at} backup' if snapshots else ' (starting from the current built-in content)'))
    if report['skipped']:
        print(f'Left out {len(report["skipped"])} keys:')
        for key, why in report['skipped']:
            print(f'  - {key}  ({why})')
    print('design-doc.json', 'updated' if report['design'] else 'not changed')
    if report['areas']:
        print('Published areas:', ', '.join(report['areas']))
    if report['characters']:
        print('Published characters:', ', '.join(report['characters']))
    for line in report['art']:
        print(f'  + {ASSETS_DIR.relative_to(ROOT)}/' + line)
    for name in report['removed']:
        print(f'  - removed old {ASSETS_DIR.relative_to(ROOT)}/' + name)
    for line in report['warnings']:
        print('NOTE:', line)
    if report['unknown']:
        print(f'WARNING: {len(report["unknown"])} keys are not in storage-catalogue.json and were left out.')
        print('Classify them in the catalogue, then run this again:')
        for key in report['unknown']:
            print('  ?', key)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1:])
