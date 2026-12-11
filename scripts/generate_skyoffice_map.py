"""Generate custom 46x34 Tiled map.json for Simmer & Cut Studio (SkyOffice Phaser 3).

Preserves the exact 8 tileset definitions (including all `collides: true` tile
properties on `FloorAndGround`) from SkyOffice's original `map.json`, and builds
custom-sized rooms for all 5 AI departments + Central Coffee/Game Atrium + Boardroom
using visually verified multi-tile stamps from SkyOffice's LimeZu tilesets.
"""
from __future__ import annotations

import copy
import json
from pathlib import Path

SRC_MAP = Path(
    r"C:\Users\FIN-PART-\.gemini\antigravity\brain\89cf2efc-18b7-4cf3-a5d5-dba9479cf1cf\scratch\SkyOffice\client\public\assets\map\map.json"
)
OUT_MAP = Path(
    r"C:\Users\FIN-PART-\.gemini\antigravity\scratch\simmer-and-cut-studio\office-ui\public\assets\map\map.json"
)

W, H = 58, 34
TILE = 32


def main() -> None:
    src_path = SRC_MAP if SRC_MAP.is_file() else OUT_MAP
    orig = json.loads(src_path.read_text(encoding="utf-8"))
    tilesets = copy.deepcopy(orig["tilesets"])

    ground = [[0 for _ in range(W)] for _ in range(H)]

    def fill(x0: int, y0: int, x1: int, y1: int, gid: int) -> None:
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                ground[y][x] = gid

    # =========================================================================
    # 1. BUILDING OUTER SHELL (x = 2..56, y = 1..32)
    # =========================================================================
    for y in range(2, 32):
        ground[y][2] = 152   # left outer colliding wall
        ground[y][56] = 154  # right outer colliding wall
    ground[1][2] = 88
    ground[1][56] = 90
    ground[32][2] = 216
    for x in range(3, 56):
        ground[32][x] = 217  # smooth continuous bottom outer wall
    ground[32][56] = 218

    # =========================================================================
    # 2. TOP WING: 3 DEPARTMENTS + TEST KITCHEN & PANTRY (y = 1..10)
    #    Room 1 (Elena - Research Library):  x = 3..13  -> dark slate 668
    #    Room 2 (Marcus - Screening Room):   x = 15..25 -> warm lounge 1607
    #    Room 3 (Devon - Editing Bay):       x = 27..42 -> studio tile 412
    #    Room 7 (Test Kitchen & Pantry):     x = 44..55 -> bright kitchen tile 412
    # =========================================================================
    fill(3, 1, 13, 1, 594)
    fill(3, 2, 13, 2, 658)
    ground[1][14] = 29
    ground[2][14] = 92

    fill(15, 1, 25, 1, 546)
    fill(15, 2, 25, 2, 610)
    ground[1][26] = 29
    ground[2][26] = 92

    fill(27, 1, 42, 1, 722)
    fill(27, 2, 42, 2, 786)
    ground[1][43] = 29
    ground[2][43] = 92

    fill(44, 1, 55, 1, 722)
    fill(44, 2, 55, 2, 786)

    # Room 1 floor (Elena)
    fill(3, 3, 13, 10, 668)
    ground[3][3] = 603
    fill(4, 3, 13, 3, 604)
    for y in range(4, 11):
        ground[y][3] = 667

    for y in range(3, 11):
        ground[y][14] = 92

    # Room 2 floor (Marcus)
    fill(15, 3, 25, 10, 1607)

    for y in range(3, 11):
        ground[y][26] = 92

    # Room 3 floor (Devon)
    fill(27, 3, 42, 10, 412)
    ground[3][27] = 347
    fill(28, 3, 42, 3, 348)
    for y in range(4, 11):
        ground[y][27] = 411

    for y in range(3, 11):
        ground[y][43] = 92

    # Test Kitchen & Pantry floor (x = 44..55)
    fill(44, 3, 55, 10, 412)
    ground[3][44] = 347
    fill(45, 3, 55, 3, 348)
    for y in range(4, 11):
        ground[y][44] = 411

    # =========================================================================
    # 3. CENTRAL ATRIUM & EAST BADMINTON WING (y = 13..20, x = 3..55)
    # =========================================================================
    fill(3, 13, 55, 20, 415)
    for y in range(13, 21):
        ground[y][3] = 414

    # Warm inlaid architectural rugs inside the Atrium & East Badminton Hall
    fill(10, 15, 17, 19, 2383)   # Coffee Lounge Carpet
    fill(22, 15, 29, 19, 1607)   # Central Huddle Parquet Rug
    fill(45, 15, 53, 19, 1607)   # Indoor Badminton Court Floor

    top_doors = {8, 9, 19, 20, 33, 34, 49, 50}
    for x in range(3, 56):
        if x in top_doors:
            if x < 14:
                ground[11][x] = 668
            elif x < 26:
                ground[11][x] = 1607
            else:
                ground[11][x] = 412
            ground[12][x] = 415
            ground[13][x] = 352
        else:
            ground[11][x] = 0
            if x in (14, 26, 43):
                ground[11][x] = 92
                ground[12][x] = 724
                ground[13][x] = 351
            elif (x - 1) in top_doors:
                ground[12][x] = 785
                ground[13][x] = 351
            elif (x + 1) in top_doors:
                ground[12][x] = 787
                ground[13][x] = 351
            elif x in (5, 6, 11, 12, 16, 17, 22, 23, 29, 30, 31, 37, 38, 39, 40, 46, 47, 52, 53):
                ground[12][x] = 793
                ground[13][x] = 351
            else:
                ground[12][x] = 786
                ground[13][x] = 351
    ground[13][3] = 350

    # =========================================================================
    # 4. BOTTOM WING: CHLOE, MAYA, BOARDROOM & SNOOKER LOUNGE (y = 21..31)
    # =========================================================================
    fill(3, 23, 14, 31, 668)
    ground[23][3] = 603
    fill(4, 23, 14, 23, 604)
    for y in range(24, 32):
        ground[y][3] = 667

    for y in range(22, 32):
        ground[y][15] = 92

    fill(16, 23, 27, 31, 412)
    ground[23][16] = 347
    fill(17, 23, 27, 23, 348)
    for y in range(24, 32):
        ground[y][16] = 411

    for y in range(22, 32):
        ground[y][28] = 92

    fill(29, 23, 42, 31, 2383)
    fill(29, 23, 42, 23, 2319)

    for y in range(22, 32):
        ground[y][43] = 92

    # Snooker & Hoops Lounge floor (x = 44..55)
    fill(44, 23, 55, 31, 2383)
    fill(44, 23, 55, 23, 2319)

    bot_doors = {8, 9, 21, 22, 35, 36, 49, 50}
    for x in range(3, 56):
        if x in bot_doors:
            ground[21][x] = 415
            if x < 15:
                ground[22][x] = 668
            elif x < 28:
                ground[22][x] = 412
            else:
                ground[22][x] = 2382
            if x >= 29:
                ground[23][x] = 2320
        elif x in (15, 28, 43):
            ground[21][x] = 0
            ground[22][x] = 92
        elif x >= 29:
            ground[21][x] = 0
            if (x + 1) in bot_doors:
                ground[22][x] = 995
            elif (x - 1) in bot_doors:
                ground[22][x] = 993
            else:
                ground[22][x] = 994
        else:
            ground[21][x] = 0
            if (x + 1) in bot_doors:
                ground[22][x] = 787
            elif (x - 1) in bot_doors:
                ground[22][x] = 785
            elif x in (5, 6, 11, 12, 18, 19, 24, 25):
                ground[22][x] = 793
            else:
                ground[22][x] = 786

    # =========================================================================
    # 5. OBJECT LAYERS (VISUALLY VERIFIED LIMEZU MULTI-TILE STAMPS)
    # =========================================================================
    next_obj_id = 1
    layers_dict: dict[str, list[dict]] = {
        "Wall": [],
        "Chair": [],
        "Objects": [],
        "ObjectsOnCollide": [],
        "GenericObjects": [],
        "GenericObjectsOnCollide": [],
        "Computer": [],
        "Whiteboard": [],
        "Basement": [],
        "VendingMachine": [],
    }

    def add_obj(
        layer: str,
        gid: int,
        tx: float,
        ty: float,
        w: int = 32,
        h: int = 32,
        props: dict | None = None,
        name: str = "",
    ) -> None:
        nonlocal next_obj_id
        o: dict = {
            "gid": gid,
            "height": h,
            "id": next_obj_id,
            "name": name,
            "rotation": 0,
            "type": "",
            "visible": True,
            "width": w,
            "x": round(tx * TILE, 2),
            "y": round(ty * TILE, 2),
        }
        if props:
            o["properties"] = [
                {"name": k, "type": "string", "value": str(v)} for k, v in props.items()
            ]
        layers_dict[layer].append(o)
        next_obj_id += 1

    # ---- A. WALL CAPS ON 'Wall' OBJECTGROUP ----
    for x in range(3, 56):
        if x in top_doors or x in (14, 26, 43):
            continue
        gid = 723 if (x + 1) in top_doors else (721 if (x - 1) in top_doors else 722)
        add_obj("Wall", gid, x, 12)

    for x in range(3, 56):
        if x in bot_doors:
            continue
        if x in (15, 28, 43):
            add_obj("Wall", 149, x, 22)
        elif x >= 29:
            gid = 929 if (x - 1) in bot_doors else (931 if (x + 1) in bot_doors else 930)
            add_obj("Wall", gid, x, 22)
        else:
            gid = 723 if (x + 1) in bot_doors else (721 if (x - 1) in bot_doors else 722)
            add_obj("Wall", gid, x, 22)

    # Clean 3-tile Modern Desk + 96x64 Interactive Computer + Swivel Chair
    def stamp_workstation(
        base_tx: int,
        base_ty: int,
        computer_gid: int,
        agent_name: str,
        with_top_chair: bool = False,
    ) -> None:
        desk_collide = [
            (3017, 0, 1), (3018, 1, 1), (3019, 2, 1),
            (3033, 0, 2), (3034, 1, 2), (3035, 2, 2),
            (3039, 0, 1), (3040, 1, 1), (3041, 2, 1),
            (3055, 0, 2), (3056, 1, 2), (3057, 2, 2),
        ]
        for gid, dx, dy in desk_collide:
            add_obj("ObjectsOnCollide", gid, base_tx + dx, base_ty + dy)
        add_obj("Computer", computer_gid, base_tx, base_ty + 2, w=96, h=64, name=agent_name)
        add_obj("Chair", 2572, base_tx + 1, base_ty + 3, w=32, h=64, props={"direction": "up"})
        if with_top_chair:
            add_obj("Chair", 2568, base_tx + 1, base_ty, w=32, h=64, props={"direction": "down"})

    # Visually verified stamps:
    def stamp_potted_plant(tx: int, ty: int) -> None:
        """Lush green leafy office plant in ceramic pot (1x3 tiles)."""
        add_obj("Objects", 2702, tx, ty)
        add_obj("Objects", 2718, tx, ty + 1)
        add_obj("ObjectsOnCollide", 2734, tx, ty + 2)

    def stamp_watercooler(tx: int, ty: int) -> None:
        """Office blue-jug watercooler (1x3 tiles)."""
        add_obj("Objects", 2836, tx, ty)
        add_obj("Objects", 2852, tx, ty + 1)
        add_obj("ObjectsOnCollide", 2868, tx, ty + 2)

    def stamp_storage_rack(tx: int, ty: int) -> None:
        """Modern grey metal shelving / book rack (2x3 tiles)."""
        add_obj("Objects", 2831, tx, ty)
        add_obj("Objects", 2832, tx + 1, ty)
        add_obj("Objects", 2847, tx, ty + 1)
        add_obj("Objects", 2848, tx + 1, ty + 1)
        add_obj("ObjectsOnCollide", 2863, tx, ty + 2)
        add_obj("ObjectsOnCollide", 2864, tx + 1, ty + 2)

    def stamp_window(tx: int, ty: int) -> None:
        """Framed architectural daylight window (2x2 tiles)."""
        add_obj("GenericObjects", 4130, tx, ty)
        add_obj("GenericObjects", 4131, tx + 1, ty)
        add_obj("GenericObjects", 4146, tx, ty + 1)
        add_obj("GenericObjects", 4147, tx + 1, ty + 1)

    def stamp_wood_table(tx: int, ty: int) -> None:
        """Warm wood coffee/side table (2x2 tiles, all solid)."""
        add_obj("ObjectsOnCollide", 2918, tx, ty)
        add_obj("ObjectsOnCollide", 2919, tx + 1, ty)
        add_obj("ObjectsOnCollide", 2934, tx, ty + 1)
        add_obj("ObjectsOnCollide", 2935, tx + 1, ty + 1)

    # =========================================================================
    # ROOM 1: ELENA — RESEARCH LIBRARY (Top-Left, x = 3..13, y = 3..10)
    # =========================================================================
    # Library Bookshelf (left) + Strategy Whiteboard (center) + Window + White Couch (right)
    add_obj("Objects", 2783, 4, 3)
    add_obj("Objects", 2784, 5, 3)
    add_obj("Objects", 2799, 4, 4)
    add_obj("Objects", 2800, 5, 4)
    add_obj("ObjectsOnCollide", 2815, 4, 5)
    add_obj("ObjectsOnCollide", 2816, 5, 5)
    add_obj("Whiteboard", 4686, 7, 3, w=64, h=64, name="research_playbook")
    stamp_window(10, 2)
    add_obj("Chair", 2580, 10, 4, w=32, h=64, props={"direction": "down"})
    add_obj("Chair", 2581, 11, 4, w=32, h=64, props={"direction": "down"})
    add_obj("Chair", 2582, 12, 4, w=32, h=64, props={"direction": "down"})
    # Computer #0: Elena's Research Workstation (tx=4..6, ty=6..9 -> chair at tx=5, ty=9)
    stamp_workstation(4, 6, 4684, "elena")
    stamp_potted_plant(12, 8)

    # =========================================================================
    # ROOM 2: MARCUS — SCREENING ROOM (Top-Center, x = 15..25, y = 3..10)
    # =========================================================================
    # Landscape Cinema Print on back wall + Window
    add_obj("GenericObjects", 3644, 17, 2)
    add_obj("GenericObjects", 3645, 18, 2)
    add_obj("GenericObjects", 3660, 17, 3)
    add_obj("GenericObjects", 3661, 18, 3)
    stamp_window(21, 2)
    # Screening Bar Table + Stools (from SkyOffice Basement lounge!)
    for gid, dx, dy in [
        (5037, 0, 0), (5038, 1, 0),
        (5055, 0, 1), (5039, 1, 1),
        (5053, 0, 2), (5054, 1, 2),
        (5061, 0, 0), (5062, 1, 0),
        (5077, 0, 1), (5078, 1, 1),
    ]:
        add_obj("Basement", gid, 17 + dx, 5 + dy)
    add_obj("Chair", 2583, 16, 5.8, w=32, h=64, props={"direction": "right"})
    add_obj("Chair", 2583, 16, 7.2, w=32, h=64, props={"direction": "right"})
    # Computer #1: Marcus's Creative Direction Workstation (tx=21..23, ty=6..9 -> chair at tx=22, ty=9)
    stamp_workstation(21, 6, 4682, "marcus")
    stamp_potted_plant(24, 3)

    # =========================================================================
    # ROOM 3: DEVON — EDITING BAY (Top-Right, x = 27..42, y = 3..10)
    # =========================================================================
    stamp_window(29, 2)
    stamp_window(34, 2)
    stamp_window(39, 2)
    # Computer #2: Devon's Primary Dual-Ultrawide Editing Rig (tx=29..31, ty=5..8 -> chair at tx=30, ty=8)
    stamp_workstation(29, 5, 4680, "devon", with_top_chair=True)
    # Secondary Render Node Rig right beside Devon
    stamp_workstation(36, 5, 4681, "render_node", with_top_chair=True)
    stamp_potted_plant(27, 8)
    stamp_potted_plant(41, 8)
    stamp_storage_rack(40, 3)

    # =========================================================================
    # CENTRAL ATRIUM & COFFEE BREAK LOUNGE (y = 13..20, x = 3..42)
    # =========================================================================
    # Coffee Vending Machine + Side Drawer + Single Studio Watercooler + Potted Plants
    add_obj("VendingMachine", 5488, 4.8, 15.2, w=48, h=72)
    add_obj("GenericObjects", 4447, 7, 14)
    add_obj("GenericObjectsOnCollide", 4463, 7, 15)
    stamp_watercooler(8, 13)
    stamp_potted_plant(3, 17)
    stamp_potted_plant(41, 13)

    # 1) Left Coffee Lounge Pod (on warm carpet x=10..17, y=15..19)
    for pod_tx in (12, 16):
        add_obj("Objects", 2782, pod_tx, 16)
        add_obj("Objects", 2798, pod_tx, 17)
        add_obj("ObjectsOnCollide", 2814, pod_tx, 18)
        add_obj("Chair", 2574, pod_tx - 1, 17, w=32, h=64, props={"direction": "right"})
        add_obj("Chair", 2573, pod_tx + 1, 17, w=32, h=64, props={"direction": "left"})

    # 2) Central Huddle & Cafe Seating Cluster (on warm parquet rug x=22..29, y=15..19)
    stamp_wood_table(25, 16)
    add_obj("Chair", 2574, 23, 17, w=32, h=64, props={"direction": "right"})
    add_obj("Chair", 2573, 28, 17, w=32, h=64, props={"direction": "left"})
    add_obj("Chair", 2580, 24, 15, w=32, h=64, props={"direction": "down"})
    add_obj("Chair", 2581, 25, 15, w=32, h=64, props={"direction": "down"})
    add_obj("Chair", 2582, 26, 15, w=32, h=64, props={"direction": "down"})
    stamp_potted_plant(22, 14)
    stamp_potted_plant(29, 14)

    # Side Espresso Table + East Atrium Lounge Chairs (Badminton entrance keeps East clear!)
    stamp_wood_table(31, 15)
    add_obj("Chair", 2574, 30, 16, w=32, h=64, props={"direction": "right"})
    add_obj("Chair", 2580, 36, 15, w=32, h=64, props={"direction": "down"})
    add_obj("Chair", 2581, 37, 15, w=32, h=64, props={"direction": "down"})
    add_obj("Chair", 2582, 38, 15, w=32, h=64, props={"direction": "down"})

    # =========================================================================
    # TEST KITCHEN & PANTRY (Top-East, x = 44..55, y = 3..10)
    # =========================================================================
    stamp_window(46, 2)
    stamp_window(51, 2)
    # 6-tile Solid Kitchenette Prep Counter (x = 46..51, y = 5..6)
    for cx in range(46, 52):
        top_gid = 3017 if cx == 46 else (3019 if cx == 51 else 3018)
        bot_gid = 3033 if cx == 46 else (3035 if cx == 51 else 3034)
        add_obj("ObjectsOnCollide", top_gid, cx, 5)
        add_obj("ObjectsOnCollide", bot_gid, cx, 6)
    # Pantry Taste-Test Table + Facing Chairs (left side, leaving center aisle clear)
    stamp_wood_table(45, 8)
    add_obj("Chair", 2574, 44, 9, w=32, h=64, props={"direction": "right"})
    add_obj("Chair", 2573, 47, 9, w=32, h=64, props={"direction": "left"})
    stamp_watercooler(54, 4)
    stamp_potted_plant(44, 7)
    stamp_potted_plant(54, 8)

    # =========================================================================
    # ROOM 4: CHLOE — DESIGN STUDIO (Bottom-Left, x = 3..14, y = 23..31)
    # =========================================================================
    add_obj("Whiteboard", 4685, 4, 23, w=64, h=64, name="design_intake")
    # Warhol 4-Color Pop-Art Painting mounted cleanly on Design Studio wall!
    add_obj("Objects", 2776, 11, 22)
    add_obj("Objects", 2777, 12, 22)
    add_obj("Objects", 2792, 11, 23)
    add_obj("Objects", 2793, 12, 23)
    # Computer #3: Chloe's Art & Thumbnail Studio Workstation (tx=5..7, ty=26..29 -> chair at tx=6, ty=29)
    stamp_workstation(5, 26, 4683, "chloe")
    stamp_storage_rack(12, 29)
    stamp_potted_plant(3, 29)

    # =========================================================================
    # ROOM 5: MAYA — GROWTH & SOCIAL OPS (Bottom-Center, x = 16..27, y = 23..31)
    # =========================================================================
    # Computer #4: Maya's Social Ops & QA Gate Workstation (tx=18..20, ty=26..29 -> chair at tx=19, ty=29)
    stamp_workstation(18, 26, 4682, "maya")
    # Executive Ops Planning Table on right side of Maya's room
    for gid, dx, dy in [
        (3326, 0, 0), (3327, 1, 0),
        (3340, 0, 1),
        (3341, 0, 2),
        (3357, 0, 3), (3358, 1, 3),
    ]:
        add_obj("ObjectsOnCollide", gid, 24 + dx, 25 + dy)
    add_obj("Objects", 3343, 25, 26)
    add_obj("Objects", 3342, 25, 27)
    add_obj("Chair", 2569, 26, 27, w=32, h=64, props={"direction": "left"})
    stamp_potted_plant(16, 29)

    # =========================================================================
    # ROOM 6: BRIEFING & DAILY RETROSPECTIVE BOARDROOM (Bottom-Right, x = 29..42, y = 23..31)
    # =========================================================================
    add_obj("Whiteboard", 4687, 31, 23, w=64, h=64, name="boardroom_sync")
    # 7-Tile Conference Table + 8 Interactive Chairs
    add_obj("Objects", 2595, 32, 26)
    for cx in range(33, 38):
        add_obj("Objects", 2596, cx, 26)
    add_obj("Objects", 2597, 38, 26)

    add_obj("ObjectsOnCollide", 2611, 32, 27)
    for cx in range(33, 38):
        add_obj("ObjectsOnCollide", 2612, cx, 27)
    add_obj("ObjectsOnCollide", 2613, 38, 27)

    add_obj("ObjectsOnCollide", 2627, 32, 28)
    for cx in range(33, 38):
        add_obj("ObjectsOnCollide", 2628, cx, 28)
    add_obj("ObjectsOnCollide", 2629, 38, 28)

    for chair_x in (33, 35, 37):
        add_obj("Chair", 2562, chair_x, 26, w=32, h=64, props={"direction": "down"})
        add_obj("Chair", 2566, chair_x, 29, w=32, h=64, props={"direction": "up"})
    add_obj("Chair", 2564, 31, 28, w=32, h=64, props={"direction": "right"})
    add_obj("Chair", 2563, 39, 28, w=32, h=64, props={"direction": "left"})
    stamp_potted_plant(41, 29)
    stamp_storage_rack(39, 23)

    # =========================================================================
    # ROOM 8: SNOOKER & HOOPS LOUNGE (Bottom-East, x = 44..55, y = 23..31)
    # =========================================================================
    pool_tiles = [
        (5092, 0, 0), (5093, 1, 0), (5094, 2, 0), (5095, 3, 0),
        (5108, 0, 1), (5109, 1, 1), (5110, 2, 1), (5111, 3, 1), (5105, 1, 1),
        (5124, 0, 2), (5125, 1, 2), (5126, 2, 2), (5127, 3, 2),
    ]
    for gid, dx, dy in pool_tiles:
        add_obj("Basement", gid, 47 + dx, 25 + dy)
    stamp_storage_rack(44, 23)
    add_obj("Whiteboard", 4687, 52, 23, w=64, h=64, name="recreation_scoreboard")
    add_obj("Chair", 2580, 48, 29, w=32, h=64, props={"direction": "down"})
    add_obj("Chair", 2581, 49, 29, w=32, h=64, props={"direction": "down"})
    add_obj("Chair", 2582, 50, 29, w=32, h=64, props={"direction": "down"})
    stamp_potted_plant(44, 28)
    stamp_potted_plant(54, 28)

    # =========================================================================
    # 6. ASSEMBLE FINAL TILED JSON
    # =========================================================================
    flat_ground = [gid for row in ground for gid in row]
    tiled_layers = [
        {
            "data": flat_ground,
            "height": H,
            "id": 1,
            "name": "Ground",
            "opacity": 1,
            "type": "tilelayer",
            "visible": True,
            "width": W,
            "x": 0,
            "y": 0,
        }
    ]
    for idx, lname in enumerate(
        [
            "Wall",
            "Chair",
            "Objects",
            "ObjectsOnCollide",
            "GenericObjects",
            "GenericObjectsOnCollide",
            "Computer",
            "Whiteboard",
            "Basement",
            "VendingMachine",
        ],
        start=2,
    ):
        tiled_layers.append(
            {
                "draworder": "topdown",
                "id": idx,
                "name": lname,
                "objects": layers_dict[lname],
                "opacity": 1,
                "type": "objectgroup",
                "visible": True,
                "x": 0,
                "y": 0,
            }
        )

    out_doc = {
        "compressionlevel": -1,
        "height": H,
        "infinite": False,
        "layers": tiled_layers,
        "nextlayerid": len(tiled_layers) + 1,
        "nextobjectid": next_obj_id,
        "orientation": "orthogonal",
        "renderorder": "right-down",
        "tiledversion": "1.8.2",
        "tileheight": TILE,
        "tilesets": tilesets,
        "tilewidth": TILE,
        "type": "map",
        "version": "1.8",
        "width": W,
    }

    OUT_MAP.write_text(json.dumps(out_doc, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {OUT_MAP} ({W}x{H} tiles, {next_obj_id - 1} objects)")


if __name__ == "__main__":
    main()
