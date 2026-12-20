#!/usr/bin/env python3
"""生成队伍栏详情的静态索引和中、英、日名称。

在项目根目录依次运行
    python scripts/extract_teammate_detail.py -o src/lib/config
    npx prettier --write src/lib/config/teammate_detail.json

数据根目录沿用 game_data_paths.py 的 STAR_RESONANCE_DATA_ROOT。
"""

import argparse
import re
from collections import defaultdict
from pathlib import Path

from extract_talent_icons import (
    IMAGE_URL_PREFIX,
    LANG_DIRS,
    TALENT_IMAGE_DIR,
    icon_files,
    icon_stem,
    load_table,
    spec_stage_ids,
    write_json,
)
from game_data_paths import DATA_ROOT
from localized_names import OfficialNames, add_arguments


RATINGS = {11112, 11122, 11132, 11142, 11152}  # 暴击、急速、幸运、精通、全能


def rating_libraries(ztable: Path) -> dict:
    libraries = defaultdict(list)
    for kind, table in ((1, "EquipAttrLibTable"), (2, "EquipAttrSchoolLibTable")):
        for row in load_table(ztable, table).values():
            libraries[kind, row["AttrLibId"]].append(row)
    return libraries


def stat_profile(refs: list, slot: int, libraries: dict) -> tuple:
    if not refs:
        return ((0, ()),)

    kind, *lib_ids = refs
    by_school = defaultdict(list)
    for lib_id in lib_ids:
        choices = defaultdict(list)
        for row in libraries[kind, lib_id]:
            if slot not in row["AllowPart"] and 0 not in row["AllowPart"]:
                continue
            # 专精库的数组池偏移 0 存的是 [101]（居合），ZTable 将它导成了 []。
            schools = [0] if kind == 1 else row["TalentSchoolId"] or [101]
            ratings = [
                (effect[1], bounds[1])
                for effect, bounds in zip(row["AttrEffect"], row["AttrEffectConfig"], strict=True)
                if effect[0] == 1 and effect[1] in RATINGS
            ]
            for school in schools:
                choices[school].append(ratings)
        for school, options in choices.items():
            # 同一行的多个效果同时生效。多行是随机候选，抓包无法确定选中了哪一行。
            stats = by_school[school]
            if len(options) == 1:
                stats.extend(options[0])
            elif any(options):
                stats.append((0, 0))
    return tuple((school, tuple(stats)) for school, stats in sorted(by_school.items()))


def equipment_catalog(ztable: Path, items: dict) -> tuple[dict, list]:
    libraries = rating_libraries(ztable)
    stages = defaultdict(list)
    for row in load_table(ztable, "EquipBreakThroughTable").values():
        stages[row["EquipId"]].append(row)

    result = {}
    profiles = {}
    for key, row in load_table(ztable, "EquipTable").items():
        # 附近角色只同步装备 ID。按最高突破阶段取属性上限，各阶段不叠加。
        possible = [row, *stages[row["Id"]]]
        highest = max(possible, key=lambda stage: stage["EquipGs"])
        profile = stat_profile(highest["AdvancedAttrLibId"], row["EquipPart"], libraries)
        result[key] = {
            "slot": row["EquipPart"],
            "quality": items[key]["Quality"],
            "minLevel": min(stage["EquipGs"] for stage in possible),
            "maxLevel": highest["EquipGs"],
            "icon": Path(items[key]["Icon"]).stem,
            "stats": profiles.setdefault(profile, len(profiles)),
        }
    return result, [dict(profile) for profile in profiles]


def buff_id(effects: list) -> int | None:
    ids = {effect[1] for effect in effects if effect[0] == 3}
    if len(ids) > 1:
        raise ValueError(f"效果有多个 Buff，需核对识别规则 {ids}")
    return next(iter(ids), None)


def season_factors(ztable: Path, items: dict) -> tuple[dict, dict]:
    factors = {}
    factor_items = {}
    for key, row in load_table(ztable, "SeasonTalentFactorItemTable").items():
        if 4 not in row["SeasonId"] or row["FactorItemTypeId"] not in (2, 3, 4, 7):
            continue
        item = items[key]
        buff = buff_id(row["FactorItemEffect"])
        number = re.search(r"X(\d+)", item["Name"])
        if buff is None or not number:
            raise ValueError(f"无法确定 S4 因子 {key} 的 Buff 或编号")
        # 同一因子的 G1～G3 共用 Buff，只有本人的镶嵌物品 ID 能确定等级。
        factor = {
            "icon": Path(item["Icon"]).stem,
            "type": row["FactorItemTypeId"],
            "index": int(number[1]),
            "classes": row["ProfessionId"],
            "school": row["Build"],
        }
        if factors.setdefault(buff, factor) != factor:
            raise ValueError(f"S4 因子 Buff {buff} 对应多个因子定义")
        factor_items[key] = [buff, row["FactorItemLevel"]]
    return factors, factor_items


def tree_nodes(rows: list, talents: dict, icons: dict) -> list:
    # TalentPosition 的 Y 从根节点向下增大，与 SVG 同向。
    # 每棵专精树在 220×400 区域内等比居中。
    xs, ys = zip(*(r["TalentPosition"] for r in rows))
    scale = min(220 / (max(xs) - min(xs)), 400 / (max(ys) - min(ys)))
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    ids = {r["Id"] for r in rows}
    nodes = []
    for row in sorted(rows, key=lambda r: r["Id"]):
        if not ids.issuperset(row["NextTalent"]):
            raise ValueError(f"天赋节点 {row['Id']} 的连线超出当前树")
        talent = talents[str(row["TalentId"])]
        x, y = row["TalentPosition"]
        nodes.append({
            "id": row["Id"],
            "x": round(120 + (x - cx) * scale, 2),
            "y": round(210 + (y - cy) * scale, 2),
            "type": talent["TalentType"],
            "icon": IMAGE_URL_PREFIX + icons[icon_stem(talent)],
            "buffId": buff_id(talent["TalentEffect"]),
            "next": row["NextTalent"],
        })
    return nodes


def spec_trees(ztable: Path) -> dict:
    talents = load_table(ztable, "TalentTable")
    stages = spec_stage_ids(load_table(ztable, "TalentStageTable"))
    icons = icon_files(TALENT_IMAGE_DIR)
    groups = defaultdict(list)
    for row in load_table(ztable, "TalentTreeTable").values():
        # 第一专精与通用树的 BdType 都为 0，只取专精阶段。
        if row["TalentStage"] == 1:
            groups[row["WeaponType"], row["BdType"]].append(row)

    return {
        stages[class_id, branch]: {
            "classId": class_id,
            "nodes": tree_nodes(rows, talents, icons),
        }
        for (class_id, branch), rows in sorted(groups.items())
    }


def season_roots(ztable: Path, templates: dict) -> dict:
    # 心相仪主类型用根节点的常驻 Buff，同一个 Buff 在不同赛季可代表不同模板。
    effects = defaultdict(list)
    for row in load_table(ztable, "SeasonTalentEffectOrdinaryTable").values():
        effects[row["GroupId"]].extend(row["Effect"])
    roots = defaultdict(dict)
    for row in templates.values():
        if row["EffectiveGameplayType"] or row["EffectiveScene"]:
            continue
        season = roots[row["BelongSeasonId"]]
        buff = buff_id(effects[row["NoteRootId"]])
        if buff is None or buff in season:
            raise ValueError(f"无法确定心相仪模板 {row['Id']} 的根 Buff")
        season[buff] = row["Id"]
    return roots


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    add_arguments(parser)
    parser.add_argument("--ztable", type=Path, default=DATA_ROOT / "ZTable")
    parser.add_argument("-o", "--output", type=Path, help="前端配置目录，默认同 --output-dir")
    args = parser.parse_args()
    output = args.output or args.output_dir

    items = load_table(args.ztable, "ItemTable")
    parts = load_table(args.ztable, "EquipPartTable")
    templates = load_table(args.ztable, "SeasonTalentTemplateTable")
    equipment, profiles = equipment_catalog(args.ztable, items)
    roots = season_roots(args.ztable, templates)
    factors, factor_items = season_factors(args.ztable, items)
    write_json(output / "teammate_detail.json", {
        "equipment": equipment,
        "statProfiles": profiles,
        "partIcons": {key: Path(row["PartIcon"]).stem for key, row in parts.items()},
        "factors": factors,
        "factorItems": factor_items,
        "specs": spec_trees(args.ztable),
        "seasonRoots": roots,
    })

    # 官方映射校验需要完整源表。输出仅保留详情使用的 ID。
    root_ids = sorted({tid for season in roots.values() for tid in season.values()})
    for lang, directory in LANG_DIRS.items():
        names = OfficialNames(lang, args.localization_dir)
        names.bind("ItemTable", "Name", items)
        names.bind("EquipPartTable", "PartName", parts)
        names.bind("SeasonTalentTemplateTable", "TemplateName", templates)
        write_json(output / directory / "teammate_detail_names.json", {
            "equipment": {k: names.resolve("ItemTable", "Name", k) for k in equipment},
            "factors": {k: names.resolve("ItemTable", "Name", k) for k in factor_items},
            "parts": {k: names.resolve("EquipPartTable", "PartName", k) for k in parts},
            "seasonRoots": {
                k: names.resolve("SeasonTalentTemplateTable", "TemplateName", k) for k in root_ids
            },
        })


if __name__ == "__main__":
    main()
