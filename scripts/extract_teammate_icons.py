#!/usr/bin/env python3
"""导入队友详情的装备、部位、S4 因子图标和专精树原图。"""

import struct
from pathlib import Path

from extract_talent_icons import load_table
from game_data_paths import DATA_ROOT, PROJECT_ROOT

ZTABLE = DATA_ROOT / "ZTable"
IMAGES = DATA_ROOT / "scripts/exported_images"
OUTPUT = PROJECT_ROOT / "static/images/teammate"


def icon_png(stem: str) -> bytes:
    # 部分武器同时导出了立绘和图标，两者的文件名后缀顺序不固定。
    for name in (f"{stem}.png", f"{stem}_1.png"):
        path = IMAGES / name
        if path.is_file():
            data = path.read_bytes()
            if struct.unpack_from(">II", data, 16) == (256, 256):
                return data
    raise FileNotFoundError(f"未找到 256×256 图标 {stem}")


def main() -> None:
    items = load_table(ZTABLE, "ItemTable")
    equipment = {items[k]["Icon"] for k in load_table(ZTABLE, "EquipTable")}
    parts = {Path(row["PartIcon"]).name for row in load_table(ZTABLE, "EquipPartTable").values()}
    factors = {
        items[k]["Icon"]
        for k, row in load_table(ZTABLE, "SeasonTalentFactorItemTable").items()
        if 4 in row["SeasonId"]
    }
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for stem in sorted(equipment | parts | factors):
        (OUTPUT / f"{stem}.png").write_bytes(icon_png(stem))

    # talent_skill_define.lua 使用通用小圆与六边形，能力节点按职责换底图。
    sprites = IMAGES / "__no_container" / "Sprite"
    for variant in ("active", "genre", "red", "green", "blue"):
        stem = f"talent_icon_{variant}"
        (source,) = sprites.glob(f"{stem}_*.png")
        (OUTPUT / f"{stem}.png").write_bytes(source.read_bytes())
    classes = {
        row["WeaponType"]
        for row in load_table(ZTABLE, "TalentTreeTable").values()
        if row["TalentStage"] == 1
    }
    for class_id in sorted(classes):
        for side in ("left", "right"):
            name = f"talent_bg_{side}_{class_id}.png"
            (OUTPUT / name).write_bytes((IMAGES / name).read_bytes())
    print(f"装备 {len(equipment)}，部位 {len(parts)}，S4 因子 {len(factors)}，职业背景 {len(classes)} 组")


if __name__ == "__main__":
    main()
