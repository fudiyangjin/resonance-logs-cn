#!/usr/bin/env python3
"""
从 SkillAoyiTable 提取幻想目录：技能 Id、各改造阶段的冷却与幻想名称。

SkillAoyiTable 的每一行就是一个可装备的幻想，Id 即技能 Id。不按 SkillTable 的
SlotPositionId（7/8）判断：那样会混进几十个怪物/特技变体。

冷却（后端按队友的施放推算幻想 CD）：
- 普通幻想：SkillFightLevelTable[技能Id*100+1].PVECoolTime（幻想只有 1 级），
  减去 SkillAoyiStarTable 该阶段行 TransformationType 8 的毫秒数；
- 充能幻想（SkillTable.MaxEnergyChargeNum > 1）：每层充能时间
  SkillTable.EnergyChargeTime，减去该阶段行 TransformationType 9 的毫秒数；
- 每个阶段行写的是该阶段的总减免（3 阶 20000、4 阶 20000、5 阶 40000），不累加。

幻想名称取玩家装备的物品名 ItemTable[AoyiItemId].Name，去掉“战斗幻想·”这类
前缀（如“战斗幻想·蒂娜”→“蒂娜”），中英日各一份。

输出：
- src-tauri/meter-data/FantasySkillTable.json：按技能 Id 升序，
  [{ "skillId": 3921, "cooldownMs": [阶段0, …, 最高阶段], "maxCharges"?: 2 }]，
  充能幻想的 cooldownMs 是每层时间；后端识别幻想施放、携带、buff 阶段并推算 CD；
- src/lib/config/fantasy_skills.json 及 en-US/、ja-JP/ 下的同名文件：
  [{ "id": 3921, "name": "蒂娜" }, ...]，前端显示幻想名称。

用法:
  python extract_fantasy_skills.py --ztable ../../StarResonanceTool-main/ZTable
英文、日文表默认取同级的 <ztable>_en、<ztable>_jp 目录。
"""

import argparse
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DEFAULT_ZTABLE_DIR = PROJECT_ROOT / "ZTable"
BACKEND_OUTPUT = PROJECT_ROOT / "src-tauri" / "meter-data" / "FantasySkillTable.json"
FRONTEND_CONFIG = PROJECT_ROOT / "src" / "lib" / "config"

# (ZTable 目录后缀, 前端配置子目录, 物品名前缀)
LOCALES = (
    ("", None, "战斗幻想·"),
    ("_en", "en-US", "Battle Imagine - "),
    ("_jp", "ja-JP", "バトルイマジン・"),
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="提取幻想技能目录")
    parser.add_argument(
        "--ztable",
        type=Path,
        default=DEFAULT_ZTABLE_DIR,
        help="中文 ZTable 目录（默认项目根目录下的 ZTable）",
    )
    return parser.parse_args()


def load_table(path: Path) -> dict:
    if not path.exists():
        raise SystemExit(f"错误: 未找到 {path}")
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


REDUCE_COOLDOWN = 8
REDUCE_CHARGE_TIME = 9


def cooldown_rules(aoyi: dict, skills: dict, fight_levels: dict, stars: dict) -> list[dict]:
    base_cooldowns = {
        entry["SkillId"]: round(entry["PVECoolTime"] * 1000)
        for entry in fight_levels.values()
        if str(entry["SkillId"]) in aoyi and entry["Level"] == 1
    }
    reductions: dict[int, dict[int, list[tuple[int, int]]]] = {}
    for star in stars.values():
        if str(star["SkillId"]) in aoyi:
            # TransformationType 每项为 [类型, 技能Id, 数值]。
            entries = [
                (entry[0], entry[2])
                for entry in star["TransformationType"]
                if len(entry) >= 3 and entry[0] in (REDUCE_COOLDOWN, REDUCE_CHARGE_TIME)
            ]
            reductions.setdefault(star["SkillId"], {})[star["Level"]] = entries

    rules = []
    for skill_id in sorted(int(key) for key in aoyi):
        skill = skills[str(skill_id)]
        max_charges = skill.get("MaxEnergyChargeNum") or 0
        charged = max_charges > 1
        if charged:
            base, kind = skill["EnergyChargeTime"], REDUCE_CHARGE_TIME
        else:
            if skill_id not in base_cooldowns:
                raise SystemExit(f"错误: 幻想 {skill_id} 缺少 1 级 PVECoolTime")
            base, kind = base_cooldowns[skill_id], REDUCE_COOLDOWN
        stages = reductions.get(skill_id, {})
        cooldowns = [base]
        for stage in range(1, max(stages, default=0) + 1):
            reduction = 0
            for entry_kind, value in stages.get(stage, []):
                if entry_kind != kind:
                    raise SystemExit(
                        f"错误: 幻想 {skill_id}（充能={charged}）的 {stage} 阶出现减免类型 {entry_kind}"
                    )
                reduction += value
            cooldowns.append(max(base - reduction, 0))
        rule: dict = {"skillId": skill_id, "cooldownMs": cooldowns}
        if charged:
            rule["maxCharges"] = max_charges
        rules.append(rule)
    return rules


def fantasy_names(aoyi: dict, items: dict, prefix: str) -> list[dict]:
    rows = []
    for skill_id in sorted(int(key) for key in aoyi):
        item_id = aoyi[str(skill_id)]["AoyiItemId"]
        name = items.get(str(item_id), {}).get("Name") or ""
        if not name.startswith(prefix) or len(name) == len(prefix):
            raise SystemExit(f"错误: 幻想 {skill_id} 的物品 {item_id} 名称不是“{prefix}…”: {name!r}")
        rows.append({"id": skill_id, "name": name[len(prefix):].strip()})
    return rows


def write_json(path: Path, value: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(value, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"已生成: {path}，共 {len(value)} 个")


def main() -> int:
    args = parse_args()
    aoyi = load_table(args.ztable / "SkillAoyiTable.json")
    rules = cooldown_rules(
        aoyi,
        load_table(args.ztable / "SkillTable.json"),
        load_table(args.ztable / "SkillFightLevelTable.json"),
        load_table(args.ztable / "SkillAoyiStarTable.json"),
    )
    write_json(BACKEND_OUTPUT, rules)
    for suffix, locale_dir, prefix in LOCALES:
        ztable = args.ztable.with_name(args.ztable.name + suffix)
        items = load_table(ztable / "ItemTable.json")
        output_dir = FRONTEND_CONFIG / locale_dir if locale_dir else FRONTEND_CONFIG
        write_json(output_dir / "fantasy_skills.json", fantasy_names(aoyi, items, prefix))
    return 0


if __name__ == "__main__":
    sys.exit(main())
