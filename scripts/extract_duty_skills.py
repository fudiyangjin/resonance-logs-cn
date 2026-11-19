#!/usr/bin/env python3
"""
从 SkillDutyTable / SkillTable / SkillFightLevelTable 提取职责技能的冷却规则，
供后端按队友的施放推算职责技能 CD。

职责技能都带效果标签 103（不受冷却加减影响），CD 只由技能和等级决定：
- cooldownMs：按等级 1、2…排列，取 SkillFightLevelTable[技能Id*100+等级].PVECoolTime；
- charges：MaxEnergyChargeNum > 1 时的充能层数与每层时间（SkillTable.EnergyChargeTime）。

输出 JSON：[{ "skillId": 3011, "cooldownMs": [15000] }, ...]，按技能 Id 升序。

用法:
  python extract_duty_skills.py --ztable ../../StarResonanceTool-main/ZTable
  python extract_duty_skills.py --ztable <ZTable> -o custom_output.json
"""

import argparse
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DEFAULT_ZTABLE_DIR = PROJECT_ROOT / "ZTable"
OUTPUT_PATH = PROJECT_ROOT / "src-tauri" / "meter-data" / "DutySkillTable.json"


def load_table(ztable: Path, name: str) -> dict:
    with open(ztable / f"{name}.json", "r", encoding="utf-8") as f:
        return json.load(f)


def build_rules(duty: dict, skills: dict, fight_levels: dict) -> list[dict]:
    cooldowns: dict[int, dict[int, int]] = {}
    for entry in fight_levels.values():
        skill_id = entry.get("SkillId")
        if str(skill_id) in duty:
            level = int(entry["Level"])
            cooldowns.setdefault(skill_id, {})[level] = round(entry["PVECoolTime"] * 1000)

    rules = []
    for skill_id in sorted(int(key) for key in duty):
        levels = cooldowns.get(skill_id)
        if not levels or sorted(levels) != list(range(1, len(levels) + 1)):
            raise ValueError(f"技能 {skill_id} 的战斗等级不连续: {levels}")
        rule: dict = {
            "skillId": skill_id,
            "cooldownMs": [levels[level] for level in sorted(levels)],
        }
        skill = skills[str(skill_id)]
        max_charges = skill.get("MaxEnergyChargeNum") or 0
        if max_charges > 1:
            rule["charges"] = {
                "max": max_charges,
                "perChargeMs": skill["EnergyChargeTime"],
            }
        rules.append(rule)
    return rules


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="提取职责技能冷却规则")
    parser.add_argument(
        "--ztable",
        type=Path,
        default=DEFAULT_ZTABLE_DIR,
        help="ZTable 目录（默认项目根目录下的 ZTable）",
    )
    parser.add_argument(
        "-o", "--output",
        type=Path,
        default=OUTPUT_PATH,
        help="输出 JSON 路径（默认 src-tauri/meter-data/DutySkillTable.json）",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    names = ("SkillDutyTable", "SkillTable", "SkillFightLevelTable")
    for name in names:
        if not (args.ztable / f"{name}.json").exists():
            print(f"错误: 未找到 {args.ztable / name}.json", file=sys.stderr)
            return 1
    duty, skills, fight_levels = (load_table(args.ztable, name) for name in names)
    rules = build_rules(duty, skills, fight_levels)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(rules, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"已生成: {args.output}，共 {len(rules)} 条")
    return 0


if __name__ == "__main__":
    sys.exit(main())
