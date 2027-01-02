#!/usr/bin/env python3
"""Generate frontend/public/exercises/ from guided definitions + PLC_ST_Auto benchmark_tasks."""

from __future__ import annotations

import argparse
import csv
import io
import json
import pathlib
import sys
from typing import Any

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
sys.path.insert(0, str(REPO_ROOT / "py_runtime"))

from exercises_extra import build_extra  # noqa: E402
from exercises_guides import GUIDES, check_guide  # noqa: E402
from i18n_exercises import CODE_KEYS, HAN, load_table, strip_comments, translate, units


def _parse_points_csv(csv_text: str) -> list[dict[str, Any]]:
    vars_out: list[dict[str, Any]] = []
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    dir_map = {
        "IN": "VAR_INPUT",
        "OUT": "VAR_OUTPUT",
        "INOUT": "VAR_IN_OUT",
        "VAR": "VAR",
        "CONST": "VAR_CONSTANT",
        "RETAIN": "VAR",
    }
    for row in reader:
        name = (row.get("name") or "").strip()
        if not name:
            continue
        raw_dir = (row.get("direction") or "VAR").strip().upper()
        init_raw = (row.get("init") or "").strip()
        vars_out.append({
            "name": name,
            "type": (row.get("type") or "BOOL").strip().upper(),
            "dir": dir_map.get(raw_dir, "VAR"),
            "retain": raw_dir == "RETAIN",
            "init": init_raw if init_raw else None,
            "comment": (row.get("comment") or "").strip(),
        })
    return vars_out


def _build_g0_exercises() -> list[dict[str, Any]]:
    return [
        {
            "exercise_id": "G0-01",
            "tier": "warmup",
            "tier_label": "入門暖身",
            "difficulty": 1,
            "title": "串並聯燈控（AND / OR 能流直覺）",
            "tags": ["接點", "串聯", "並聯", "能流"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "LD",
            "scan_ms": 100,
            "widget": "io_panel",
            "description": "建立最基本的階梯圖與布林邏輯：透過兩個開關（sw1、sw2）與一個緊急手動鍵（override）控制指示燈 lamp。當「sw1 與 sw2 同時 ON」或「override 為 ON」時，lamp 亮起。",
            "variables": [
                {"name": "sw1", "type": "BOOL", "dir": "VAR_INPUT", "comment": "開關 1 (NO)"},
                {"name": "sw2", "type": "BOOL", "dir": "VAR_INPUT", "comment": "開關 2 (NO)"},
                {"name": "override", "type": "BOOL", "dir": "VAR_INPUT", "comment": "強制點燈鍵 (NO)"},
                {"name": "lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "指示燈"},
            ],
            "starter_ld": {
                "schema_version": 1,
                "program": "AndOrLamp",
                "variables": [
                    {"name": "sw1", "type": "BOOL", "dir": "VAR_INPUT", "comment": "開關 1"},
                    {"name": "sw2", "type": "BOOL", "dir": "VAR_INPUT", "comment": "開關 2"},
                    {"name": "override", "type": "BOOL", "dir": "VAR_INPUT", "comment": "強制點燈鍵"},
                    {"name": "lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "指示燈"},
                ],
                "rungs": [
                    {
                        "id": "r1",
                        "comment": "試著完成 AND / OR 條件",
                        "logic": {"kind": "contact", "id": "n1", "op": "NO", "var": "sw1"},
                        "outputs": [{"kind": "coil", "id": "c1", "op": "NORMAL", "var": "lamp"}],
                    }
                ],
            },
            "reference_st": (
                "PROGRAM AndOrLamp\n"
                "VAR_INPUT\n  sw1 : BOOL;\n  sw2 : BOOL;\n  override : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  lamp : BOOL;\nEND_VAR\n\n"
                "lamp := (sw1 AND sw2) OR override;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：完成串聯（AND）條件",
                    "concept": "兩個接點串聯在同一條線上，代表兩者必須同時為 TRUE 能流才會通過。",
                    "instruction_ld": "按 [[NO]]，新接點選成 `sw2`。",
                    "instruction_st": "寫成 `lamp := sw1 AND sw2;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "只開 sw1 不亮", "set": {"sw1": True, "sw2": False, "override": False}, "expect": {"lamp": False}},
                            {"name": "只開 sw2 不亮", "set": {"sw1": False, "sw2": True, "override": False}, "expect": {"lamp": False}},
                            {"name": "sw1 與 sw2 同開才亮", "set": {"sw1": True, "sw2": True, "override": False}, "expect": {"lamp": True}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：加入並聯（OR）強制點燈",
                    "concept": "並聯分支提供另一條通電路徑，只要任一分支導通，右側線圈就會激磁。",
                    "instruction_ld": "按 [[ORALL]]，新接點選成 `override`。",
                    "instruction_st": "改成 `lamp := (sw1 AND sw2) OR override;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "全關不亮", "set": {"sw1": False, "sw2": False, "override": False}, "expect": {"lamp": False}},
                            {"name": "只按 override 亮起", "set": {"sw1": False, "sw2": False, "override": True}, "expect": {"lamp": True}},
                            {"name": "sw1+sw2 亮起", "set": {"sw1": True, "sw2": True, "override": False}, "expect": {"lamp": True}},
                            {"name": "只有 sw1 不亮", "set": {"sw1": True, "sw2": False, "override": False}, "expect": {"lamp": False}},
                        ],
                    },
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "全關", "set": {"sw1": False, "sw2": False, "override": False}, "expect": {"lamp": False}},
                    {"name": "僅 sw1", "set": {"sw1": True, "sw2": False, "override": False}, "expect": {"lamp": False}},
                    {"name": "僅 sw2", "set": {"sw1": False, "sw2": True, "override": False}, "expect": {"lamp": False}},
                    {"name": "sw1 AND sw2", "set": {"sw1": True, "sw2": True, "override": False}, "expect": {"lamp": True}},
                    {"name": "僅 override", "set": {"sw1": False, "sw2": False, "override": True}, "expect": {"lamp": True}},
                    {"name": "全部開啟", "set": {"sw1": True, "sw2": True, "override": True}, "expect": {"lamp": True}},
                ],
            },
        },
        {
            "exercise_id": "G0-02",
            "tier": "warmup",
            "tier_label": "入門暖身",
            "difficulty": 1,
            "title": "常閉接點與安全允許（NC / NOT）",
            "tags": ["NC常閉", "NOT", "允許條件"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "LD",
            "scan_ms": 100,
            "widget": "io_panel",
            "description": "設備只有在「啟動要求 run_req 為 TRUE」且「沒有按下停止 stop_btn」且「沒有故障 fault」時，輸出 valve 才能打開。請練習使用常閉接點（NC）或 NOT 邏輯。",
            "variables": [
                {"name": "run_req", "type": "BOOL", "dir": "VAR_INPUT", "comment": "運轉要求"},
                {"name": "stop_btn", "type": "BOOL", "dir": "VAR_INPUT", "comment": "停止按鈕（按下為 TRUE）"},
                {"name": "fault", "type": "BOOL", "dir": "VAR_INPUT", "comment": "故障訊號（異常為 TRUE）"},
                {"name": "valve", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "控制閥輸出"},
            ],
            "starter_ld": {
                "schema_version": 1,
                "program": "NcSafetyGate",
                "variables": [
                    {"name": "run_req", "type": "BOOL", "dir": "VAR_INPUT"},
                    {"name": "stop_btn", "type": "BOOL", "dir": "VAR_INPUT"},
                    {"name": "fault", "type": "BOOL", "dir": "VAR_INPUT"},
                    {"name": "valve", "type": "BOOL", "dir": "VAR_OUTPUT"},
                ],
                "rungs": [
                    {
                        "id": "r1",
                        "comment": "把允許與禁止條件串聯在一起",
                        "logic": {"kind": "contact", "id": "n1", "op": "NO", "var": "run_req"},
                        "outputs": [{"kind": "coil", "id": "c1", "op": "NORMAL", "var": "valve"}],
                    }
                ],
            },
            "reference_st": (
                "PROGRAM NcSafetyGate\n"
                "VAR_INPUT\n  run_req : BOOL;\n  stop_btn : BOOL;\n  fault : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  valve : BOOL;\nEND_VAR\n\n"
                "valve := run_req AND NOT stop_btn AND NOT fault;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：串聯 stop_btn 常閉接點（NC）",
                    "concept": "NC 接點在變數為 FALSE 時導通、為 TRUE 時切斷（如同閘門攔住能流）。",
                    "instruction_ld": "點 `run_req` 接點，按 [[NC]]，新接點選成 `stop_btn`。",
                    "instruction_st": "改成 `valve := run_req AND NOT stop_btn;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "invariants": [{"name": "按停止時閥門必關", "expr": "NOT (valve AND stop_btn)"}],
                        "steps": [
                            {"name": "正常啟動", "set": {"run_req": True, "stop_btn": False, "fault": False}, "expect": {"valve": True}},
                            {"name": "按下停止", "set": {"run_req": True, "stop_btn": True, "fault": False}, "expect": {"valve": False}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：補上故障阻斷（NC fault）",
                    "concept": "多個抑制條件一律串聯，只要其中任一異常發生，輸出立刻關閉。",
                    "instruction_ld": "再按一次 [[NC]]，新接點選成 `fault`。",
                    "instruction_st": "補上 `AND NOT fault`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "invariants": [
                            {"name": "按停止時閥門必關", "expr": "NOT (valve AND stop_btn)"},
                            {"name": "故障時閥門必關", "expr": "NOT (valve AND fault)"},
                        ],
                        "steps": [
                            {"name": "正常運轉", "set": {"run_req": True, "stop_btn": False, "fault": False}, "expect": {"valve": True}},
                            {"name": "故障跳脫", "set": {"run_req": True, "stop_btn": False, "fault": True}, "expect": {"valve": False}},
                        ],
                    },
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "invariants": [
                    {"name": "按停止時閥門不得開啟", "expr": "NOT (valve AND stop_btn)"},
                    {"name": "故障時閥門不得開啟", "expr": "NOT (valve AND fault)"},
                ],
                "steps": [
                    {"name": "待機", "set": {"run_req": False, "stop_btn": False, "fault": False}, "expect": {"valve": False}},
                    {"name": "運轉", "set": {"run_req": True, "stop_btn": False, "fault": False}, "expect": {"valve": True}},
                    {"name": "按下停止", "set": {"run_req": True, "stop_btn": True, "fault": False}, "expect": {"valve": False}},
                    {"name": "故障跳脫", "set": {"run_req": True, "stop_btn": False, "fault": True}, "expect": {"valve": False}},
                    {"name": "回復正常", "set": {"run_req": True, "stop_btn": False, "fault": False}, "expect": {"valve": True}},
                ],
            },
        },
        {
            "exercise_id": "G0-03",
            "tier": "warmup",
            "tier_label": "入門暖身",
            "difficulty": 1,
            "title": "除錯體驗：修復「雙線圈覆蓋」Bug",
            "tags": ["雙線圈", "除錯", "LD-W01"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "LD",
            "scan_ms": 100,
            "widget": "motor_panel",
            "description": "這支範例程式故意寫了初學者最常犯的「雙線圈錯誤」：Rung 1 用 btn_a 控制 motor，Rung 2 又用 btn_b 控制 motor。請先執行測試觀察為什麼 btn_a 失靈，再把它修好（兩個按鈕任一按下都讓 motor 運轉，且無雙線圈警告）！",
            "variables": [
                {"name": "btn_a", "type": "BOOL", "dir": "VAR_INPUT", "comment": "現場按鈕 A"},
                {"name": "btn_b", "type": "BOOL", "dir": "VAR_INPUT", "comment": "遠端按鈕 B"},
                {"name": "motor", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "馬達輸出"},
            ],
            "starter_ld": {
                "schema_version": 1,
                "program": "DoubleCoilFix",
                "variables": [
                    {"name": "btn_a", "type": "BOOL", "dir": "VAR_INPUT", "comment": "現場按鈕 A"},
                    {"name": "btn_b", "type": "BOOL", "dir": "VAR_INPUT", "comment": "遠端按鈕 B"},
                    {"name": "motor", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "馬達輸出"},
                ],
                "rungs": [
                    {
                        "id": "r1",
                        "comment": "現場按鈕控制馬達（會被 Rung 2 覆蓋！）",
                        "logic": {"kind": "contact", "id": "n1", "op": "NO", "var": "btn_a"},
                        "outputs": [{"kind": "coil", "id": "c1", "op": "NORMAL", "var": "motor"}],
                    },
                    {
                        "id": "r2",
                        "comment": "遠端按鈕控制馬達（雙線圈衝突！）",
                        "logic": {"kind": "contact", "id": "n2", "op": "NO", "var": "btn_b"},
                        "outputs": [{"kind": "coil", "id": "c2", "op": "NORMAL", "var": "motor"}],
                    },
                ],
            },
            "reference_st": (
                "PROGRAM DoubleCoilFix\n"
                "VAR_INPUT\n  btn_a : BOOL;\n  btn_b : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  motor : BOOL;\nEND_VAR\n\n"
                "motor := btn_a OR btn_b;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：合併雙線圈成並聯分支",
                    "concept": "同一個輸出變數只應由一個一般線圈驅動！多個觸發條件請並聯在同一個 Rung。",
                    "instruction_ld": "點 R02 的空白處，按 [[DEL]] 刪掉整條。回到 R01 點 `btn_a`，按 [[OR]]，新接點選成 `btn_b`。",
                    "instruction_st": "合併成 `motor := btn_a OR btn_b;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "全關", "set": {"btn_a": False, "btn_b": False}, "expect": {"motor": False}},
                            {"name": "只按 btn_a", "set": {"btn_a": True, "btn_b": False}, "expect": {"motor": True}},
                            {"name": "只按 btn_b", "set": {"btn_a": False, "btn_b": True}, "expect": {"motor": True}},
                        ],
                    },
                }
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "全放開", "set": {"btn_a": False, "btn_b": False}, "expect": {"motor": False}},
                    {"name": "只按現場 A", "set": {"btn_a": True, "btn_b": False}, "expect": {"motor": True}},
                    {"name": "只按遠端 B", "set": {"btn_a": False, "btn_b": True}, "expect": {"motor": True}},
                    {"name": "A 與 B 同時按", "set": {"btn_a": True, "btn_b": True}, "expect": {"motor": True}},
                ],
            },
        },
        {
            "exercise_id": "G0-04",
            "tier": "warmup",
            "tier_label": "入門暖身",
            "difficulty": 1,
            "title": "點動與自保持對照（Jog vs Latch）",
            "tags": ["點動", "自保持", "比較"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "LD",
            "scan_ms": 100,
            "widget": "io_panel",
            "description": "比較工業控制最常見的兩種操作模式：`lamp_jog` 為點動燈（按著 `btn_jog` 亮、放開熄滅）；`lamp_latch` 為自保持燈（按一下 `btn_latch` 亮起並保持，按下 `btn_off` 停止）。",
            "variables": [
                {"name": "btn_jog", "type": "BOOL", "dir": "VAR_INPUT", "comment": "點動按鈕（按住 TRUE）"},
                {"name": "btn_latch", "type": "BOOL", "dir": "VAR_INPUT", "comment": "自保持啟動鍵"},
                {"name": "btn_off", "type": "BOOL", "dir": "VAR_INPUT", "comment": "自保持停止鍵"},
                {"name": "lamp_jog", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "點動指示燈"},
                {"name": "lamp_latch", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "自保持指示燈"},
            ],
            "starter_ld": {
                "schema_version": 1,
                "program": "JogVsLatch",
                "variables": [
                    {"name": "btn_jog", "type": "BOOL", "dir": "VAR_INPUT", "comment": "點動按鈕"},
                    {"name": "btn_latch", "type": "BOOL", "dir": "VAR_INPUT", "comment": "自保持啟動"},
                    {"name": "btn_off", "type": "BOOL", "dir": "VAR_INPUT", "comment": "停止鍵"},
                    {"name": "lamp_jog", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "點動燈"},
                    {"name": "lamp_latch", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "自保持燈"},
                ],
                "rungs": [
                    {
                        "id": "r1",
                        "comment": "點動燈：直接由按鈕驅動",
                        "logic": {"kind": "contact", "id": "n1", "op": "NO", "var": "btn_jog"},
                        "outputs": [{"kind": "coil", "id": "c1", "op": "NORMAL", "var": "lamp_jog"}],
                    },
                    {
                        "id": "r2",
                        "comment": "自保持燈：試著加上並聯自保持與停止 NC",
                        "logic": {"kind": "contact", "id": "n2", "op": "NO", "var": "btn_latch"},
                        "outputs": [{"kind": "coil", "id": "c2", "op": "NORMAL", "var": "lamp_latch"}],
                    },
                ],
            },
            "reference_st": (
                "PROGRAM JogVsLatch\n"
                "VAR_INPUT\n  btn_jog : BOOL;\n  btn_latch : BOOL;\n  btn_off : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  lamp_jog : BOOL;\n  lamp_latch : BOOL;\nEND_VAR\n\n"
                "lamp_jog := btn_jog;\n"
                "lamp_latch := (btn_latch OR lamp_latch) AND NOT btn_off;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：完成自保持分支",
                    "concept": "點動只需直接連線；自保持要把輸出線圈自己並聯回啟動鍵。",
                    "instruction_ld": "點 R02 的 `btn_latch`，按 [[OR]]，新接點選成 `lamp_latch`。",
                    "instruction_st": "寫成 `lamp_latch := btn_latch OR lamp_latch;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "按一下自保持啟動", "set": {"btn_latch": True}, "expect": {"lamp_latch": True}},
                            {"name": "放開後仍保持亮起", "set": {"btn_latch": False}, "cycles": 2, "expect": {"lamp_latch": True}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：加入停止鍵（停止優先）",
                    "concept": "停止鍵 NC 放在自保持並聯組的外側，確保按下就能切斷。",
                    "instruction_ld": "點 R02 的空白處，按 [[NC]]，新接點選成 `btn_off`。",
                    "instruction_st": "補上 `AND NOT btn_off`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "啟動保持", "set": {"btn_latch": True, "btn_off": False}, "expect": {"lamp_latch": True}},
                            {"name": "按停止熄滅", "set": {"btn_latch": False, "btn_off": True}, "expect": {"lamp_latch": False}},
                        ],
                    },
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "點動按下", "set": {"btn_jog": True, "btn_latch": False, "btn_off": False}, "expect": {"lamp_jog": True, "lamp_latch": False}},
                    {"name": "點動放開熄滅", "set": {"btn_jog": False}, "expect": {"lamp_jog": False, "lamp_latch": False}},
                    {"name": "自保持啟動", "set": {"btn_latch": True}, "expect": {"lamp_latch": True}},
                    {"name": "自保持放開維持", "set": {"btn_latch": False}, "cycles": 3, "expect": {"lamp_latch": True}},
                    {"name": "停止優先熄滅", "set": {"btn_latch": True, "btn_off": True}, "expect": {"lamp_latch": False}},
                ],
            },
        },
        {
            "exercise_id": "G0-05",
            "tier": "warmup",
            "tier_label": "入門暖身",
            "difficulty": 1,
            "title": "延時啟動計時器（TON 入門）",
            "tags": ["TON", "計時器", "延時啟動"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "LD",
            "scan_ms": 100,
            "widget": "motor_panel",
            "description": "學習 IEC 61131-3 最常用的通電延時計時器 `TON`：當開關 `sw_start` 持續保持 ON 滿 **2 秒（T#2s）**後，風扇馬達 `motor` 才啟動；一旦 `sw_start` 放開，`motor` 立即停止且計時歸零。",
            "variables": [
                {"name": "sw_start", "type": "BOOL", "dir": "VAR_INPUT", "comment": "啟動開關（需持續維持 ON）"},
                {"name": "motor", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "風扇馬達輸出"},
                {"name": "t_delay", "type": "TON", "dir": "VAR", "comment": "2 秒延時計時器"},
            ],
            "starter_ld": {
                "schema_version": 1,
                "program": "TonIntro",
                "variables": [
                    {"name": "sw_start", "type": "BOOL", "dir": "VAR_INPUT", "comment": "啟動開關"},
                    {"name": "motor", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "風扇馬達"},
                    {"name": "t_delay", "type": "TON", "dir": "VAR", "comment": "延時計時器"},
                ],
                "rungs": [
                    {
                        "id": "r1",
                        "comment": "將 sw_start 接到 TON 計時器，滿 2 秒驅動 motor",
                        "logic": {"kind": "contact", "id": "n1", "op": "NO", "var": "sw_start"},
                        "outputs": [
                            {
                                "kind": "fb",
                                "id": "fb1",
                                "fb_type": "TON",
                                "instance": "t_delay",
                                "params": {"PT": "T#2s"},
                                "eno_outputs": [{"kind": "coil", "id": "c1", "op": "NORMAL", "var": "motor"}],
                            }
                        ],
                    }
                ],
            },
            "reference_st": (
                "PROGRAM TonIntro\n"
                "VAR_INPUT\n  sw_start : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  motor : BOOL;\nEND_VAR\n"
                "VAR\n  t_delay : TON;\nEND_VAR\n\n"
                "t_delay(IN := sw_start, PT := T#2s);\n"
                "motor := t_delay.Q;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：觀察 TON 計時行為與 PT 設定",
                    "concept": "TON 在 IN=TRUE 時開始累加 ET，達到 PT（T#2s = 2000ms）後輸出 Q 才變 TRUE；IN=FALSE 立刻歸零。",
                    "instruction_ld": "確認 `t_delay` 的 `PT` 設為 `T#2s` 並串接線圈 `motor`。",
                    "instruction_st": "寫成 `t_delay(IN := sw_start, PT := T#2s); motor := t_delay.Q;`。",
                    "check_scenario": "full",
                }
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "剛按下尚未滿 2s", "set": {"sw_start": True}, "cycles": 5, "expect": {"motor": False}},
                    {"name": "持續維持滿 2s 後啟動", "set": {"sw_start": True}, "cycles": 20, "expect": {"motor": True}},
                    {"name": "放開開關立即停止", "set": {"sw_start": False}, "cycles": 1, "expect": {"motor": False}},
                ],
            },
        },
        {
            "exercise_id": "G0-06",
            "tier": "warmup",
            "tier_label": "入門暖身",
            "difficulty": 1,
            "title": "脈波計數器入門（正緣 P / CTU）",
            "tags": ["CTU", "計數器", "正緣"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "LD",
            "scan_ms": 100,
            "widget": "io_panel",
            "description": "每按一次感測按鈕 `pulse_in`（從 FALSE 變 TRUE 的瞬間），計數值加 1；累計達 **3 次**時點亮完成燈 `done_lamp`。按 `rst` 可歸零重新計數。",
            "variables": [
                {"name": "pulse_in", "type": "BOOL", "dir": "VAR_INPUT", "comment": "計數脈波輸入"},
                {"name": "rst", "type": "BOOL", "dir": "VAR_INPUT", "comment": "計數歸零鍵"},
                {"name": "done_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "達標完成燈"},
                {"name": "cnt", "type": "INT", "dir": "VAR_OUTPUT", "comment": "目前計數值"},
                {"name": "c1", "type": "CTU", "dir": "VAR", "comment": "上數計數器"},
            ],
            "starter_ld": {
                "schema_version": 1,
                "program": "CtuIntro",
                "variables": [
                    {"name": "pulse_in", "type": "BOOL", "dir": "VAR_INPUT", "comment": "脈波輸入"},
                    {"name": "rst", "type": "BOOL", "dir": "VAR_INPUT", "comment": "歸零"},
                    {"name": "done_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "完成燈"},
                    {"name": "cnt", "type": "INT", "dir": "VAR_OUTPUT", "comment": "計數值"},
                    {"name": "c1", "type": "CTU", "dir": "VAR", "comment": "計數器"},
                ],
                "rungs": [
                    {
                        "id": "r1",
                        "comment": "可先用「轉成 ST 編輯」練習 CTU(CU, R, PV) 呼叫",
                        "logic": {"kind": "contact", "id": "n1", "op": "P", "var": "pulse_in"},
                        "outputs": [{"kind": "coil", "id": "c_out", "op": "NORMAL", "var": "done_lamp"}],
                    }
                ],
            },
            "reference_st": (
                "PROGRAM CtuIntro\n"
                "VAR_INPUT\n  pulse_in : BOOL;\n  rst : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  done_lamp : BOOL;\n  cnt : INT;\nEND_VAR\n"
                "VAR\n  c1 : CTU;\nEND_VAR\n\n"
                "c1(CU := pulse_in, R := rst, PV := 3);\n"
                "cnt := c1.CV;\n"
                "done_lamp := c1.Q;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：呼叫 CTU 上數計數器",
                    "concept": "CTU 內建正緣偵測，CU 按住不放只會加 1，必須放開再按才會再加 1。",
                    "instruction_ld": "切換到「ST 碼」以標準寫法呼叫 `c1(CU := pulse_in, R := rst, PV := 3);`。",
                    "instruction_st": "補上 `cnt := c1.CV;` 與 `done_lamp := c1.Q;`。",
                    "check_scenario": "full",
                }
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "第 1 次按壓", "set": {"pulse_in": True, "rst": False}, "cycles": 2, "expect": {"cnt": 1, "done_lamp": False}},
                    {"name": "放開", "set": {"pulse_in": False}, "expect": {"cnt": 1, "done_lamp": False}},
                    {"name": "第 2 次按壓", "set": {"pulse_in": True}, "expect": {"cnt": 2, "done_lamp": False}},
                    {"name": "放開", "set": {"pulse_in": False}, "expect": {"cnt": 2, "done_lamp": False}},
                    {"name": "第 3 次達標亮燈", "set": {"pulse_in": True}, "expect": {"cnt": 3, "done_lamp": True}},
                    {"name": "按 rst 歸零", "set": {"pulse_in": False, "rst": True}, "expect": {"cnt": 0, "done_lamp": False}},
                ],
            },
        },
        {
            "exercise_id": "B-06",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 1,
            "title": "樓梯雙控開關（XOR 走廊燈）",
            "tags": ["生活應用", "XOR", "雙切開關"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "LD",
            "scan_ms": 100,
            "widget": "stairs_light",
            "description": "居家與大樓常見的樓梯雙控燈：樓下開關 `sw_down` 與樓上開關 `sw_up` 狀態**不同**時燈亮（`hall_lamp = TRUE`），狀態**相同**時燈滅。無論人在樓上或樓下，撥動任一開關都能切換電燈！",
            "variables": [
                {"name": "sw_down", "type": "BOOL", "dir": "VAR_INPUT", "comment": "1F 樓下開關"},
                {"name": "sw_up", "type": "BOOL", "dir": "VAR_INPUT", "comment": "2F 樓上開關"},
                {"name": "hall_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "樓梯走廊燈"},
            ],
            "starter_ld": {
                "schema_version": 1,
                "program": "StairsTwoWay",
                "variables": [
                    {"name": "sw_down", "type": "BOOL", "dir": "VAR_INPUT", "comment": "1F 樓下開關"},
                    {"name": "sw_up", "type": "BOOL", "dir": "VAR_INPUT", "comment": "2F 樓上開關"},
                    {"name": "hall_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "樓梯燈"},
                ],
                "rungs": [
                    {
                        "id": "r1",
                        "comment": "提示：(sw_down AND NOT sw_up) OR (NOT sw_down AND sw_up)",
                        "logic": {
                            "kind": "series",
                            "id": "s1",
                            "items": [
                                {"kind": "contact", "id": "n1", "op": "NO", "var": "sw_down"},
                                {"kind": "contact", "id": "n2", "op": "NC", "var": "sw_up"},
                            ],
                        },
                        "outputs": [{"kind": "coil", "id": "c1", "op": "NORMAL", "var": "hall_lamp"}],
                    }
                ],
            },
            "reference_st": (
                "PROGRAM StairsTwoWay\n"
                "VAR_INPUT\n  sw_down : BOOL;\n  sw_up : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  hall_lamp : BOOL;\nEND_VAR\n\n"
                "hall_lamp := sw_down XOR sw_up;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：樓下開關獨立亮燈（sw_down = TRUE）",
                    "concept": "當兩顆開關一開一關時，走廊燈必須導通；先確認樓下單獨開啟會亮燈。",
                    "instruction_ld": "看 R01 的 `sw_down` 常開接點和 `sw_up` 常閉接點：只切樓下的開關時，電直接通到 `hall_lamp`。",
                    "instruction_st": "先寫 `hall_lamp := sw_down AND NOT sw_up;` 並測試樓下開關。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "同為關", "set": {"sw_down": False, "sw_up": False}, "expect": {"hall_lamp": False}},
                            {"name": "樓下切開", "set": {"sw_down": True, "sw_up": False}, "expect": {"hall_lamp": True}},
                            {"name": "上樓後切樓上關燈", "set": {"sw_down": True, "sw_up": True}, "expect": {"hall_lamp": False}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：並聯互補分支完成完整 XOR 雙控",
                    "concept": "雙控（XOR）在階梯圖中有兩條並聯路徑：「樓下ON＋樓上OFF」或「樓下OFF＋樓上ON」。",
                    "instruction_ld": "點 R01 的空白處，按 [[ORALL]]，新接點選成 `sw_down`，按 [[SWAP]] 改成常閉。再按 [[NO]]，選成 `sw_up`。",
                    "instruction_st": "補齊為 `hall_lamp := sw_down XOR sw_up;`（或 `(sw_down AND NOT sw_up) OR (NOT sw_down AND sw_up)`）。",
                    "check_scenario": "full",
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "同為關", "set": {"sw_down": False, "sw_up": False}, "expect": {"hall_lamp": False}},
                    {"name": "樓下切開", "set": {"sw_down": True, "sw_up": False}, "expect": {"hall_lamp": True}},
                    {"name": "上樓後切樓上關燈", "set": {"sw_down": True, "sw_up": True}, "expect": {"hall_lamp": False}},
                    {"name": "樓下切回開燈", "set": {"sw_down": False, "sw_up": True}, "expect": {"hall_lamp": True}},
                ],
            },
        },
        {
            "exercise_id": "L-01",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 2,
            "title": "感應式走廊燈（人體感應＋延時自動關）",
            "tags": ["生活應用", "TOF", "省電照明"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "ST",
            "scan_ms": 100,
            "widget": "stairs_light",
            "description": "大樓玄關與樓梯間常見的省電感應燈：\n- 有人經過（`pir = TRUE`）時，走廊燈 `hall_lamp` 立即亮起。\n- 人離開（`pir = FALSE`）後，燈光需**再維持亮起 3 秒**才自動熄滅（斷電延時 `TOF`）。\n- 任何時候打開手動長亮開關 `manual_on`，燈保持恆亮。",
            "variables": [
                {"name": "pir", "type": "BOOL", "dir": "VAR_INPUT", "comment": "人體紅外線感應器"},
                {"name": "manual_on", "type": "BOOL", "dir": "VAR_INPUT", "comment": "手動常亮開關"},
                {"name": "hall_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "走廊照明燈"},
                {"name": "off_timer", "type": "TOF", "dir": "VAR", "comment": "3 秒延遲關燈計時器"},
            ],
            "starter_ld": None,
            "reference_st": (
                "PROGRAM SensorCorridorLight\n"
                "VAR_INPUT\n  pir : BOOL;\n  manual_on : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  hall_lamp : BOOL;\nEND_VAR\n"
                "VAR\n  off_timer : TOF;\nEND_VAR\n\n"
                "off_timer(IN := pir, PT := T#3s);\n"
                "hall_lamp := off_timer.Q OR manual_on;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：實作 TOF 離開後延時 3 秒關燈",
                    "concept": "TOF（斷電延時）在 IN=TRUE 時 Q 立刻為 TRUE；當 IN 轉為 FALSE 才開始計時 PT，時間到 Q 才變 FALSE。",
                    "instruction_ld": "建議先在 ST 分頁撰寫 `off_timer(IN := pir, PT := T#3s);` 並觀察右側自動生成的階梯圖。",
                    "instruction_st": "寫成 `off_timer(IN := pir, PT := T#3s); hall_lamp := off_timer.Q;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "無人待機", "set": {"pir": False, "manual_on": False}, "expect": {"hall_lamp": False}},
                            {"name": "有人經過立刻亮", "set": {"pir": True}, "expect": {"hall_lamp": True}},
                            {"name": "離開 1 秒仍保持亮", "set": {"pir": False}, "cycles": 10, "expect": {"hall_lamp": True}},
                            {"name": "離開超過 3 秒自動關", "set": {"pir": False}, "cycles": 25, "expect": {"hall_lamp": False}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：並聯手動常亮開關（manual_on）",
                    "concept": "清掃或維修走廊時，需要手動常亮開關繞過感應器計時。",
                    "instruction_ld": "在 `hall_lamp` 迴路中並聯 `manual_on(NO)` 接點。",
                    "instruction_st": "將輸出改為 `hall_lamp := off_timer.Q OR manual_on;`。",
                    "check_scenario": "full",
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "無人待機", "set": {"pir": False, "manual_on": False}, "expect": {"hall_lamp": False}},
                    {"name": "有人經過立刻亮", "set": {"pir": True}, "expect": {"hall_lamp": True}},
                    {"name": "離開 1 秒仍保持亮", "set": {"pir": False}, "cycles": 10, "expect": {"hall_lamp": True}},
                    {"name": "離開超過 3 秒自動關", "set": {"pir": False}, "cycles": 25, "expect": {"hall_lamp": False}},
                    {"name": "手動常亮覆蓋", "set": {"manual_on": True}, "cycles": 2, "expect": {"hall_lamp": True}},
                ],
            },
        },
        {
            "exercise_id": "L-02",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 2,
            "title": "飲料自動販賣機（投幣滿額出料＋退幣）",
            "tags": ["生活應用", "金額累加", "正緣"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "ST",
            "scan_ms": 100,
            "widget": "vending",
            "description": "每罐飲料售價 **30 元**：\n- 投入 10 元（`coin_10` 上緣）餘額 `balance` 加 10；投入 50 元（`coin_50` 上緣）加 50。\n- 當 `balance >= 30` 時點亮可購買燈 `ready_lamp`。\n- 在 `ready_lamp` 亮起時按下購買鍵 `buy_btn`（上緣），出料信號 `dispense` 亮起一拍並扣除 30 元（找零留在 `balance`）。\n- 按下退幣鍵 `refund` 時，餘額 `balance` 歸零且 `dispense` 保持 FALSE。",
            "variables": [
                {"name": "coin_10", "type": "BOOL", "dir": "VAR_INPUT", "comment": "投入 10 元硬幣"},
                {"name": "coin_50", "type": "BOOL", "dir": "VAR_INPUT", "comment": "投入 50 元硬幣"},
                {"name": "buy_btn", "type": "BOOL", "dir": "VAR_INPUT", "comment": "選擇飲料購買鍵"},
                {"name": "refund", "type": "BOOL", "dir": "VAR_INPUT", "comment": "退幣按鈕"},
                {"name": "balance", "type": "INT", "dir": "VAR_OUTPUT", "comment": "目前餘額（元）"},
                {"name": "ready_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "餘額足夠可購買燈"},
                {"name": "dispense", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "飲料出貨動作"},
            ],
            "starter_ld": None,
            "reference_st": (
                "PROGRAM VendingMachine\n"
                "VAR_INPUT\n  coin_10 : BOOL;\n  coin_50 : BOOL;\n  buy_btn : BOOL;\n  refund : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  balance : INT;\n  ready_lamp : BOOL;\n  dispense : BOOL;\nEND_VAR\n"
                "VAR\n  e10 : R_TRIG;\n  e50 : R_TRIG;\n  ebuy : R_TRIG;\nEND_VAR\n\n"
                "e10(CLK := coin_10);\n"
                "e50(CLK := coin_50);\n"
                "ebuy(CLK := buy_btn);\n"
                "dispense := FALSE;\n\n"
                "IF refund THEN\n"
                "  balance := 0;\n"
                "ELSE\n"
                "  IF e10.Q THEN balance := balance + 10; END_IF;\n"
                "  IF e50.Q THEN balance := balance + 50; END_IF;\n"
                "  IF ebuy.Q AND balance >= 30 THEN\n"
                "    balance := balance - 30;\n"
                "    dispense := TRUE;\n"
                "  END_IF;\n"
                "END_IF;\n\n"
                "ready_lamp := balance >= 30;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：用 R_TRIG 偵測投幣累加與滿額指示燈",
                    "concept": "硬幣感測必須用上升緣 R_TRIG，否則感測器維持 TRUE 兩週期就會重複加錢！",
                    "instruction_ld": "切換 ST 分頁宣告 `e10`, `e50 : R_TRIG;` 處理投幣累加。",
                    "instruction_st": "用 `e10.Q` 加 10、`e50.Q` 加 50，並寫 `ready_lamp := balance >= 30;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "初始金額 0", "set": {"coin_10": False, "coin_50": False, "buy_btn": False, "refund": False}, "expect": {"balance": 0, "ready_lamp": False}},
                            {"name": "投 10 元（維持兩週期只加一次）", "set": {"coin_10": True}, "cycles": 2, "expect": {"balance": 10, "ready_lamp": False}},
                            {"name": "放開", "set": {"coin_10": False}, "expect": {"balance": 10}},
                            {"name": "投 50 元累計 60 元可買", "set": {"coin_50": True}, "expect": {"balance": 60, "ready_lamp": True}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：加入購買扣款出料脈波與退幣歸零",
                    "concept": "每掃描週期先歸零 `dispense := FALSE`，僅在 `ebuy.Q AND balance >= 30` 當拍輸出 TRUE 並扣 30 元；`refund` 優先歸零餘額。",
                    "instruction_ld": "在 ST 分頁加入 `ebuy : R_TRIG;` 判斷購買扣款與 `IF refund THEN balance := 0;`。",
                    "instruction_st": "補齊 `IF refund THEN balance := 0; ELSE ... END_IF;` 與 `dispense` 單拍觸發。",
                    "check_scenario": "full",
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "初始金額 0", "set": {"coin_10": False, "coin_50": False, "buy_btn": False, "refund": False}, "expect": {"balance": 0, "ready_lamp": False}},
                    {"name": "投 10 元（維持兩週期只加一次）", "set": {"coin_10": True}, "cycles": 2, "expect": {"balance": 10, "ready_lamp": False}},
                    {"name": "放開", "set": {"coin_10": False}, "expect": {"balance": 10}},
                    {"name": "投 50 元累計 60 元可買", "set": {"coin_50": True}, "expect": {"balance": 60, "ready_lamp": True}},
                    {"name": "購買扣 30 元出料", "set": {"coin_50": False, "buy_btn": True}, "expect": {"balance": 30, "dispense": True, "ready_lamp": True}},
                    {"name": "再買一次餘額歸零", "set": {"buy_btn": False}, "expect": {"dispense": False}},
                    {"name": "退幣歸零", "set": {"refund": True}, "expect": {"balance": 0, "ready_lamp": False}},
                ],
            },
        },
        {
            "exercise_id": "L-03",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 2,
            "title": "產線不良品檢料剔除（高度／重量異常分流）",
            "tags": ["檢料應用", "輸送帶", "不良剔除"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "ST",
            "scan_ms": 100,
            "widget": "conveyor",
            "description": "工廠常見的視覺/感測檢料站：當工件通過檢料口（`part_present` 上緣）時：\n- 若高度超標（`ng_height`）**或**重量異常（`ng_weight`），啟動剔除氣缸 `pusher` 並亮警示燈 `ng_lamp`，不良品數 `ng_count` 加 1。\n- 否則視為良品，良品數 `ok_count` 加 1，且不得啟動剔除推桿。\n- 按 `reset` 清空良品與不良品計數。",
            "variables": [
                {"name": "part_present", "type": "BOOL", "dir": "VAR_INPUT", "comment": "檢料口工件到達光電"},
                {"name": "ng_height", "type": "BOOL", "dir": "VAR_INPUT", "comment": "高度超標異常"},
                {"name": "ng_weight", "type": "BOOL", "dir": "VAR_INPUT", "comment": "重量不足異常"},
                {"name": "reset", "type": "BOOL", "dir": "VAR_INPUT", "comment": "計數歸零鍵"},
                {"name": "pusher", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "不良品剔除氣缸"},
                {"name": "ng_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "NG 警示燈"},
                {"name": "ok_count", "type": "INT", "dir": "VAR_OUTPUT", "comment": "良品累計"},
                {"name": "ng_count", "type": "INT", "dir": "VAR_OUTPUT", "comment": "不良品累計"},
            ],
            "starter_ld": None,
            "reference_st": (
                "PROGRAM QualityRejectLine\n"
                "VAR_INPUT\n  part_present : BOOL;\n  ng_height : BOOL;\n  ng_weight : BOOL;\n  reset : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  pusher : BOOL;\n  ng_lamp : BOOL;\n  ok_count : INT;\n  ng_count : INT;\nEND_VAR\n"
                "VAR\n  p_edge : R_TRIG;\nEND_VAR\n\n"
                "p_edge(CLK := part_present);\n"
                "IF reset THEN\n"
                "  ok_count := 0;\n"
                "  ng_count := 0;\n"
                "  ng_lamp := FALSE;\n"
                "  pusher := FALSE;\n"
                "ELSE\n"
                "  pusher := part_present AND (ng_height OR ng_weight);\n"
                "  ng_lamp := pusher;\n"
                "  IF p_edge.Q THEN\n"
                "    IF ng_height OR ng_weight THEN\n"
                "      ng_count := ng_count + 1;\n"
                "    ELSE\n"
                "      ok_count := ok_count + 1;\n"
                "    END_IF;\n"
                "  END_IF;\n"
                "END_IF;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：不良品推桿與警示燈聯動",
                    "concept": "當工件在檢料口且高度或重量任一異常時，立即驅動剔除推桿與紅燈。",
                    "instruction_ld": "做出 `part_present(NO)` 串聯 `(ng_height OR ng_weight)` 驅動 `pusher` 與 `ng_lamp`。",
                    "instruction_st": "寫成 `pusher := part_present AND (ng_height OR ng_weight); ng_lamp := pusher;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "良品不剔除", "set": {"part_present": True, "ng_height": False, "ng_weight": False, "reset": False}, "expect": {"pusher": False, "ng_lamp": False}},
                            {"name": "高度不良剔除", "set": {"part_present": True, "ng_height": True}, "expect": {"pusher": True, "ng_lamp": True}},
                            {"name": "離開復位", "set": {"part_present": False, "ng_height": False}, "expect": {"pusher": False, "ng_lamp": False}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：正緣分流計數（ok_count / ng_count）與歸零",
                    "concept": "使用 `R_TRIG` 偵測 `part_present` 上升緣，確保同一個工件在光電前停留多個週期只會計數一次。",
                    "instruction_ld": "切換 ST 分頁加入 `p_edge(CLK := part_present)` 計數與 `IF reset THEN` 歸零。",
                    "instruction_st": "在 `IF p_edge.Q THEN` 中區分良品/不良品累加，並處理 `reset` 清零。",
                    "check_scenario": "full",
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "良品通過（不剔除）", "set": {"part_present": True, "ng_height": False, "ng_weight": False, "reset": False}, "cycles": 2, "expect": {"pusher": False, "ok_count": 1, "ng_count": 0}},
                    {"name": "離開", "set": {"part_present": False}, "expect": {"pusher": False}},
                    {"name": "高度不良剔除", "set": {"part_present": True, "ng_height": True}, "expect": {"pusher": True, "ng_lamp": True, "ng_count": 1}},
                    {"name": "離開復位", "set": {"part_present": False, "ng_height": False}, "expect": {"pusher": False, "ng_lamp": False}},
                    {"name": "重量不良剔除", "set": {"part_present": True, "ng_weight": True}, "expect": {"pusher": True, "ng_count": 2, "ok_count": 1}},
                    {"name": "計數歸零", "set": {"part_present": False, "ng_weight": False, "reset": True}, "expect": {"ok_count": 0, "ng_count": 0}},
                ],
            },
        },
        {
            "exercise_id": "L-04",
            "tier": "intermediate",
            "tier_label": "進階控制",
            "difficulty": 3,
            "title": "鐵路平交道警示與柵欄（閃燈警鈴＋延遲放桿）",
            "tags": ["生活應用", "順序控制", "閃爍警示"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "ST",
            "scan_ms": 100,
            "widget": "crossing",
            "description": "經典交通安全控制：\n- 偵測到列車接近 `train_near = TRUE` 時，立即響起警鈴 `bell = TRUE`，並啟動左右雙紅燈交替閃爍（`flash_a` / `flash_b`，每 0.5 秒切換）。\n- 預警持續滿 **2 秒**後才放下柵欄 `gate_down = TRUE`（給路人時間撤離）。\n- 列車完全通過（`train_near = FALSE`）後，柵欄立即升起（`gate_down = FALSE`），雙燈與警鈴停止。",
            "variables": [
                {"name": "train_near", "type": "BOOL", "dir": "VAR_INPUT", "comment": "列車接近軌道感測"},
                {"name": "bell", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "平交道警鈴"},
                {"name": "flash_a", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "左紅警示燈"},
                {"name": "flash_b", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "右紅警示燈"},
                {"name": "gate_down", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "柵欄放下控制"},
            ],
            "starter_ld": None,
            "reference_st": (
                "PROGRAM RailCrossing\n"
                "VAR_INPUT\n  train_near : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  bell : BOOL;\n  flash_a : BOOL;\n  flash_b : BOOL;\n  gate_down : BOOL;\nEND_VAR\n"
                "VAR\n  delay_gate : TON;\n  blink_t : TON;\n  alt : BOOL;\nEND_VAR\n\n"
                "delay_gate(IN := train_near, PT := T#2s);\n"
                "IF train_near THEN\n"
                "  bell := TRUE;\n"
                "  blink_t(IN := NOT blink_t.Q, PT := T#500ms);\n"
                "  IF blink_t.Q THEN\n"
                "    alt := NOT alt;\n"
                "    blink_t(IN := FALSE);\n"
                "  END_IF;\n"
                "  flash_a := alt;\n"
                "  flash_b := NOT alt;\n"
                "  gate_down := delay_gate.Q;\n"
                "ELSE\n"
                "  bell := FALSE;\n"
                "  flash_a := FALSE;\n"
                "  flash_b := FALSE;\n"
                "  gate_down := FALSE;\n"
                "  blink_t(IN := FALSE);\n"
                "  alt := FALSE;\n"
                "END_IF;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：列車接近先響鈴，延時 2 秒再放柵欄",
                    "concept": "先預警再動作（TON 2s），確保行人與車輛有緩衝時間安全退出平交道區。",
                    "instruction_ld": "切換 ST 分頁使用 `delay_gate(IN := train_near, PT := T#2s);`，令 `bell := train_near`、`gate_down := delay_gate.Q`。",
                    "instruction_st": "寫出 `delay_gate` 計時 2 秒，未滿 2 秒前 `bell=TRUE` 但 `gate_down=FALSE`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "平常待機", "set": {"train_near": False}, "expect": {"bell": False, "gate_down": False}},
                            {"name": "預警未滿 2s", "set": {"train_near": True}, "cycles": 6, "expect": {"bell": True, "gate_down": False}},
                            {"name": "滿 2 秒放桿", "set": {"train_near": True}, "cycles": 20, "expect": {"bell": True, "gate_down": True}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：加入 0.5 秒雙紅燈交替閃爍與離站復位",
                    "concept": "用 `blink_t(IN := NOT blink_t.Q, PT := T#500ms)` 產生週期脈波翻轉 `alt`，再輸出互補的 `flash_a` 與 `flash_b`。",
                    "instruction_ld": "在 ST 分頁加入 `blink_t` 交替閃燈與 `ELSE` 全滅復位。",
                    "instruction_st": "補齊雙燈交替閃爍與 `train_near = FALSE` 時警鈴、雙燈、柵欄全數歸零。",
                    "check_scenario": "full",
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "平常待機", "set": {"train_near": False}, "expect": {"bell": False, "gate_down": False, "flash_a": False, "flash_b": False}},
                    {"name": "列車接近先響鈴預警（未滿 2s 柵欄未下）", "set": {"train_near": True}, "cycles": 6, "expect": {"bell": True, "gate_down": False}},
                    {"name": "滿 2 秒柵欄放下", "set": {"train_near": True}, "cycles": 20, "expect": {"bell": True, "gate_down": True}},
                    {"name": "列車通過解除", "set": {"train_near": False}, "cycles": 1, "expect": {"bell": False, "gate_down": False, "flash_a": False, "flash_b": False}},
                ],
            },
        },
        {
            "exercise_id": "L-05",
            "tier": "intermediate",
            "tier_label": "進階控制",
            "difficulty": 3,
            "title": "雙抽水機交替運轉（防磨耗＋備援並聯）",
            "tags": ["生活應用", "台灣工配", "交替運轉", "備援"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "ST",
            "scan_ms": 100,
            "widget": "water_tank",
            "description": "大樓水塔與工業給水最經典的「一主一備交替運轉」：\n- 當水位低請求抽水（`run_req = TRUE`）時，依 `duty_sel` 啟動主泵（`FALSE` 啟 `pump1`，`TRUE` 啟 `pump2`）。\n- 每次抽水結束（`run_req` 下降緣 `F_TRIG`）自動切換 `duty_sel := NOT duty_sel`，讓兩台馬達均勻磨耗。\n- 若主泵發生故障（`p1_fault` / `p2_fault`），立即切換由健康備援泵接手；故障泵嚴禁運轉。\n- 尖峰高負載（`hi_demand = TRUE` 且 `run_req = TRUE`）時，兩台健康泵同時並聯抽水。",
            "variables": [
                {"name": "run_req", "type": "BOOL", "dir": "VAR_INPUT", "comment": "抽水需求訊號"},
                {"name": "hi_demand", "type": "BOOL", "dir": "VAR_INPUT", "comment": "高負載並聯需求"},
                {"name": "p1_fault", "type": "BOOL", "dir": "VAR_INPUT", "comment": "1 號泵過載故障"},
                {"name": "p2_fault", "type": "BOOL", "dir": "VAR_INPUT", "comment": "2 號泵過載故障"},
                {"name": "pump1", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "1 號抽水馬達"},
                {"name": "pump2", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "2 號抽水馬達"},
                {"name": "duty_sel", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "主泵輪替旗標（0=P1, 1=P2）"},
            ],
            "starter_ld": None,
            "reference_st": (
                "PROGRAM DualPumpDutyStandby\n"
                "VAR_INPUT\n  run_req : BOOL;\n  hi_demand : BOOL;\n  p1_fault : BOOL;\n  p2_fault : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  pump1 : BOOL;\n  pump2 : BOOL;\n  duty_sel : BOOL;\nEND_VAR\n"
                "VAR\n  stop_edge : F_TRIG;\nEND_VAR\n\n"
                "stop_edge(CLK := run_req);\n"
                "IF stop_edge.Q THEN\n"
                "  duty_sel := NOT duty_sel;\n"
                "END_IF;\n\n"
                "IF NOT run_req THEN\n"
                "  pump1 := FALSE;\n"
                "  pump2 := FALSE;\n"
                "ELSIF hi_demand THEN\n"
                "  pump1 := NOT p1_fault;\n"
                "  pump2 := NOT p2_fault;\n"
                "ELSIF NOT duty_sel THEN\n"
                "  IF NOT p1_fault THEN\n"
                "    pump1 := TRUE;\n"
                "    pump2 := FALSE;\n"
                "  ELSE\n"
                "    pump1 := FALSE;\n"
                "    pump2 := NOT p2_fault;\n"
                "  END_IF;\n"
                "ELSE\n"
                "  IF NOT p2_fault THEN\n"
                "    pump1 := FALSE;\n"
                "    pump2 := TRUE;\n"
                "  ELSE\n"
                "    pump1 := NOT p1_fault;\n"
                "    pump2 := FALSE;\n"
                "  END_IF;\n"
                "END_IF;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：主泵啟動與故障自動備援",
                    "concept": "平常由 `duty_sel` 決定主泵，但故障保護優先：主泵故障時立即改啟另一台健康泵。",
                    "instruction_ld": "切換 ST 分頁撰寫主泵選擇與 `p1_fault` / `p2_fault` 故障保護。",
                    "instruction_st": "實作 `run_req=TRUE` 時啟動 `pump1`，當 `p1_fault=TRUE` 改啟 `pump2`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "invariants": [
                            {"name": "1號故障不可運轉", "expr": "NOT (pump1 AND p1_fault)"},
                            {"name": "2號故障不可運轉", "expr": "NOT (pump2 AND p2_fault)"},
                        ],
                        "steps": [
                            {"name": "待機", "set": {"run_req": False, "hi_demand": False, "p1_fault": False, "p2_fault": False}, "expect": {"pump1": False, "pump2": False}},
                            {"name": "首次啟動1號主泵", "set": {"run_req": True}, "expect": {"pump1": True, "pump2": False}},
                            {"name": "1號故障切換2號備援", "set": {"p1_fault": True}, "expect": {"pump1": False, "pump2": True}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：加入停機下降緣輪替（F_TRIG）與高負載並聯",
                    "concept": "用 `F_TRIG` 偵測抽水結束瞬間翻轉 `duty_sel`，下次抽水自然換 2 號泵當主泵；尖峰則雙泵齊開。",
                    "instruction_ld": "在 ST 分頁加入 `stop_edge : F_TRIG` 與 `ELSIF hi_demand` 並聯分支。",
                    "instruction_st": "補上 `stop_edge(CLK := run_req); IF stop_edge.Q THEN duty_sel := NOT duty_sel; END_IF;` 與 `hi_demand`。",
                    "check_scenario": "full",
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "invariants": [
                    {"name": "1號故障不可運轉", "expr": "NOT (pump1 AND p1_fault)"},
                    {"name": "2號故障不可運轉", "expr": "NOT (pump2 AND p2_fault)"},
                ],
                "steps": [
                    {"name": "初始待機", "set": {"run_req": False, "hi_demand": False, "p1_fault": False, "p2_fault": False}, "expect": {"pump1": False, "pump2": False, "duty_sel": False}},
                    {"name": "第1輪啟動1號泵", "set": {"run_req": True}, "expect": {"pump1": True, "pump2": False}},
                    {"name": "停機切換輪替旗標", "set": {"run_req": False}, "expect": {"pump1": False, "pump2": False, "duty_sel": True}},
                    {"name": "第2輪改啟動2號泵", "set": {"run_req": True}, "expect": {"pump1": False, "pump2": True}},
                    {"name": "2號故障自動切換1號備援", "set": {"p2_fault": True}, "expect": {"pump1": True, "pump2": False}},
                    {"name": "故障排除且高負載雙泵並聯", "set": {"p2_fault": False, "hi_demand": True}, "expect": {"pump1": True, "pump2": True}},
                ],
            },
        },
        {
            "exercise_id": "L-06",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 2,
            "title": "感應式自動洗手烘手機（防抖延時＋清潔鎖定）",
            "tags": ["生活應用", "TOF", "商場衛浴"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "ST",
            "scan_ms": 100,
            "widget": "auto_door",
            "description": "商場與醫院常見的無接觸感應洗手台：\n- 手伸到水龍頭下方（`hand_wash = TRUE`）立即出水（`water_valve = TRUE`），手移開後延時 **1 秒**（`TOF`）才關水防抖動。\n- 手伸入烘手機（`hand_dry = TRUE`）立即吹熱風（`dryer_fan = TRUE`），手移開後延時 **2 秒**才停機。\n- 當清潔人員打開保養鎖定（`maint_stop = TRUE`）時，水閥與烘手機**必須立即強制關閉**。",
            "variables": [
                {"name": "hand_wash", "type": "BOOL", "dir": "VAR_INPUT", "comment": "水龍頭紅外線感應"},
                {"name": "hand_dry", "type": "BOOL", "dir": "VAR_INPUT", "comment": "烘手機紅外線感應"},
                {"name": "maint_stop", "type": "BOOL", "dir": "VAR_INPUT", "comment": "清潔保養鎖定開關"},
                {"name": "water_valve", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "電磁給水閥"},
                {"name": "dryer_fan", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "熱風烘乾馬達"},
                {"name": "t_water", "type": "TOF", "dir": "VAR", "comment": "給水 1 秒防抖計時"},
                {"name": "t_dry", "type": "TOF", "dir": "VAR", "comment": "烘乾 2 秒延時停機"},
            ],
            "starter_ld": None,
            "reference_st": (
                "PROGRAM SmartWashDryer\n"
                "VAR_INPUT\n  hand_wash : BOOL;\n  hand_dry : BOOL;\n  maint_stop : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  water_valve : BOOL;\n  dryer_fan : BOOL;\nEND_VAR\n"
                "VAR\n  t_water : TOF;\n  t_dry : TOF;\nEND_VAR\n\n"
                "t_water(IN := hand_wash AND NOT maint_stop, PT := T#1s);\n"
                "t_dry(IN := hand_dry AND NOT maint_stop, PT := T#2s);\n"
                "water_valve := t_water.Q AND NOT maint_stop;\n"
                "dryer_fan := t_dry.Q AND NOT maint_stop;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：完成水龍頭 1 秒防抖延時（TOF）",
                    "concept": "使用斷電延時 `TOF(T#1s)`，手部輕微晃動離開感測區瞬間不會立刻斷水。",
                    "instruction_ld": "先在 ST 分頁撰寫 `t_water(IN := hand_wash, PT := T#1s);` 驅動 `water_valve`。",
                    "instruction_st": "寫出 `t_water`（PT 設為 `T#1s`）並輸出到 `water_valve`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "感應出水", "set": {"hand_wash": True, "hand_dry": False, "maint_stop": False}, "expect": {"water_valve": True}},
                            {"name": "離開 0.5s 仍出水", "set": {"hand_wash": False}, "cycles": 5, "expect": {"water_valve": True}},
                            {"name": "離開逾 1s 關水", "set": {"hand_wash": False}, "cycles": 8, "expect": {"water_valve": False}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：加入烘手機 2 秒延時與清潔鎖定（maint_stop）",
                    "concept": "安全鎖定條件必須同時串聯在輸出端 `AND NOT maint_stop`，避免 TOF 倒數中無法立即急停。",
                    "instruction_ld": "補上 `t_dry(T#2s)` 並於兩組輸出皆串聯 `maint_stop` 常閉條件。",
                    "instruction_st": "完成 `t_dry` 並加上 `AND NOT maint_stop` 強制切斷保護。",
                    "check_scenario": "full",
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "invariants": [
                    {"name": "清潔鎖定時不得出水", "expr": "NOT (water_valve AND maint_stop)"},
                    {"name": "清潔鎖定時不得吹風", "expr": "NOT (dryer_fan AND maint_stop)"},
                ],
                "steps": [
                    {"name": "待機全關", "set": {"hand_wash": False, "hand_dry": False, "maint_stop": False}, "expect": {"water_valve": False, "dryer_fan": False}},
                    {"name": "伸手洗手", "set": {"hand_wash": True}, "expect": {"water_valve": True}},
                    {"name": "手離水龍頭 0.5s 延時中", "set": {"hand_wash": False}, "cycles": 5, "expect": {"water_valve": True}},
                    {"name": "滿 1s 停水並伸手烘乾", "set": {"hand_dry": True}, "cycles": 8, "expect": {"water_valve": False, "dryer_fan": True}},
                    {"name": "離開烘手機 1s 仍吹風", "set": {"hand_dry": False}, "cycles": 10, "expect": {"dryer_fan": True}},
                    {"name": "清潔保養鎖定立即強制關閉", "set": {"maint_stop": True}, "cycles": 1, "expect": {"water_valve": False, "dryer_fan": False}},
                ],
            },
        },
        {
            "exercise_id": "L-07",
            "tier": "intermediate",
            "tier_label": "進階控制",
            "difficulty": 3,
            "title": "大樓火警煙霧排風與灑水連動（栓鎖＋消音復歸）",
            "tags": ["生活應用", "防災連鎖", "警報栓鎖"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "ST",
            "scan_ms": 100,
            "widget": "furnace",
            "description": "建築機電防災訓練情境（非真實消防認證控制器）：\n- 偵測到煙霧（`smoke_det`）或高溫（`temp_hi`）任一訊號即鎖存火警狀態 `fire_latched = TRUE`，立即啟動排煙風機 `exhaust_fan = TRUE` 並響警鈴 `alarm_bell = TRUE`。\n- 當高溫偵測 `temp_hi` 觸發時，鎖存啟動自動灑水 `sprinkler = TRUE`。\n- 警衛按下消音鍵 `silence_btn` 可暫時關閉警鈴 `alarm_bell = FALSE`，但**排煙與灑水絕不可停止**。\n- 唯有煙霧與高溫皆解除（皆為 FALSE）時按下復歸鍵 `reset_btn`，才可清除火警、排煙、灑水與消音狀態。",
            "variables": [
                {"name": "smoke_det", "type": "BOOL", "dir": "VAR_INPUT", "comment": "煙霧偵測器"},
                {"name": "temp_hi", "type": "BOOL", "dir": "VAR_INPUT", "comment": "定溫火警偵測器"},
                {"name": "silence_btn", "type": "BOOL", "dir": "VAR_INPUT", "comment": "警鈴消音鍵"},
                {"name": "reset_btn", "type": "BOOL", "dir": "VAR_INPUT", "comment": "火警系統復歸鍵"},
                {"name": "fire_latched", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "火警栓鎖狀態"},
                {"name": "exhaust_fan", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "強制排煙風機"},
                {"name": "sprinkler", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "自動灑水電磁閥"},
                {"name": "alarm_bell", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "火警警鈴"},
            ],
            "starter_ld": None,
            "reference_st": (
                "PROGRAM BuildingFireInterlock\n"
                "VAR_INPUT\n  smoke_det : BOOL;\n  temp_hi : BOOL;\n  silence_btn : BOOL;\n  reset_btn : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  fire_latched : BOOL;\n  exhaust_fan : BOOL;\n  sprinkler : BOOL;\n  alarm_bell : BOOL;\nEND_VAR\n"
                "VAR\n  silenced : BOOL;\nEND_VAR\n\n"
                "IF smoke_det OR temp_hi THEN\n"
                "  fire_latched := TRUE;\n"
                "END_IF;\n"
                "IF temp_hi THEN\n"
                "  sprinkler := TRUE;\n"
                "END_IF;\n"
                "IF fire_latched AND silence_btn THEN\n"
                "  silenced := TRUE;\n"
                "END_IF;\n"
                "IF reset_btn AND NOT smoke_det AND NOT temp_hi THEN\n"
                "  fire_latched := FALSE;\n"
                "  sprinkler := FALSE;\n"
                "  silenced := FALSE;\n"
                "END_IF;\n\n"
                "exhaust_fan := fire_latched;\n"
                "alarm_bell := fire_latched AND NOT silenced;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：煙霧／高溫栓鎖排煙與灑水",
                    "concept": "防災警報一旦觸發就必須栓鎖，即使偵測器短暫回落仍持續排煙直到人工確認復歸。",
                    "instruction_ld": "在 ST 分頁建立 `fire_latched` 與 `sprinkler` 的觸發栓鎖，並令 `exhaust_fan := fire_latched`。",
                    "instruction_st": "寫出煙霧啟動排煙、高溫追加鎖存灑水。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "煙霧觸發排煙不灑水", "set": {"smoke_det": True, "temp_hi": False, "silence_btn": False, "reset_btn": False}, "expect": {"fire_latched": True, "exhaust_fan": True, "sprinkler": False, "alarm_bell": True}},
                            {"name": "高溫追加灑水", "set": {"temp_hi": True}, "expect": {"fire_latched": True, "exhaust_fan": True, "sprinkler": True}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：加入警鈴消音與安全復歸連鎖",
                    "concept": "消音只靜音警鈴；復歸必須確認 `NOT smoke_det AND NOT temp_hi` 才允許解除。",
                    "instruction_ld": "補上 `silenced` 旗標與復歸安全條件。",
                    "instruction_st": "完成 `silence_btn` 靜音與 `reset_btn AND NOT smoke_det AND NOT temp_hi` 復歸邏輯。",
                    "check_scenario": "full",
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "平常正常", "set": {"smoke_det": False, "temp_hi": False, "silence_btn": False, "reset_btn": False}, "expect": {"fire_latched": False, "exhaust_fan": False, "sprinkler": False, "alarm_bell": False}},
                    {"name": "煙霧偵測鎖存排煙與警鈴", "set": {"smoke_det": True}, "expect": {"fire_latched": True, "exhaust_fan": True, "sprinkler": False, "alarm_bell": True}},
                    {"name": "按下消音僅靜音警鈴", "set": {"silence_btn": True}, "expect": {"alarm_bell": False, "exhaust_fan": True, "fire_latched": True}},
                    {"name": "高溫偵測鎖存灑水", "set": {"silence_btn": False, "temp_hi": True}, "expect": {"sprinkler": True, "exhaust_fan": True}},
                    {"name": "警報仍在時按復歸無效", "set": {"reset_btn": True}, "expect": {"fire_latched": True, "sprinkler": True, "exhaust_fan": True}},
                    {"name": "現場排除後復歸歸零", "set": {"smoke_det": False, "temp_hi": False, "reset_btn": True}, "expect": {"fire_latched": False, "exhaust_fan": False, "sprinkler": False, "alarm_bell": False}},
                ],
            },
        },
        {
            "exercise_id": "L-08",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 2,
            "title": "停車場剩餘車位 LED 顯示（加減計數＋滿位禁入）",
            "tags": ["生活應用", "停車場", "加減計數", "正緣"],
            "allowed_modes": ["LD", "ST"],
            "default_mode": "ST",
            "scan_ms": 100,
            "widget": "parking_gate",
            "description": "小型立體停車場總計 **5 格車位**：\n- 初始剩餘車位 `free_spots = 5`（按 `reset_lot = TRUE` 亦重置回 5）。\n- 車輛入場（`car_enter` 上緣）且仍有空位（`free_spots > 0`）時，剩餘車位減 1。\n- 車輛離場（`car_exit` 上緣）且未達上限（`free_spots < 5`）時，剩餘車位加 1。\n- 當 `free_spots = 0` 時亮滿位紅燈 `full_lamp = TRUE`，禁止進場（`gate_allow = FALSE`）；有空位時亮綠燈 `open_lamp = TRUE` 並允許開閘。",
            "variables": [
                {"name": "car_enter", "type": "BOOL", "dir": "VAR_INPUT", "comment": "入口車輛通過感測"},
                {"name": "car_exit", "type": "BOOL", "dir": "VAR_INPUT", "comment": "出口車輛通過感測"},
                {"name": "reset_lot", "type": "BOOL", "dir": "VAR_INPUT", "comment": "重置空車位回 5"},
                {"name": "free_spots", "type": "INT", "dir": "VAR_OUTPUT", "init": 5, "comment": "目前剩餘空車位（0..5）"},
                {"name": "full_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "滿位紅燈"},
                {"name": "open_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "尚有車位綠燈"},
                {"name": "gate_allow", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "允許入口閘門放行"},
            ],
            "starter_ld": None,
            "reference_st": (
                "PROGRAM ParkingFreeCounter\n"
                "VAR_INPUT\n  car_enter : BOOL;\n  car_exit : BOOL;\n  reset_lot : BOOL;\nEND_VAR\n"
                "VAR_OUTPUT\n  free_spots : INT := 5;\n  full_lamp : BOOL;\n  open_lamp : BOOL;\n  gate_allow : BOOL;\nEND_VAR\n"
                "VAR\n  e_in : R_TRIG;\n  e_out : R_TRIG;\nEND_VAR\n\n"
                "e_in(CLK := car_enter);\n"
                "e_out(CLK := car_exit);\n\n"
                "IF reset_lot THEN\n"
                "  free_spots := 5;\n"
                "ELSE\n"
                "  IF e_in.Q AND free_spots > 0 THEN\n"
                "    free_spots := free_spots - 1;\n"
                "  END_IF;\n"
                "  IF e_out.Q AND free_spots < 5 THEN\n"
                "    free_spots := free_spots + 1;\n"
                "  END_IF;\n"
                "END_IF;\n\n"
                "full_lamp := free_spots <= 0;\n"
                "open_lamp := free_spots > 0;\n"
                "gate_allow := open_lamp;\n"
                "END_PROGRAM\n"
            ),
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：用正緣 R_TRIG 完成進出場加減計數與上下限夾鉗",
                    "concept": "入場減 1、離場加 1，並加上 `> 0` 與 `< 5` 邊界保護防止負數或超出總格數。",
                    "instruction_ld": "在 ST 分頁建立 `e_in`, `e_out : R_TRIG;` 控制 `free_spots` 加減。",
                    "instruction_st": "寫出入場減 1（下限 0）、離場加 1（上限 5）。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "初始 5 格", "set": {"car_enter": False, "car_exit": False, "reset_lot": False}, "expect": {"free_spots": 5}},
                            {"name": "1 車入場剩 4 格", "set": {"car_enter": True}, "cycles": 2, "expect": {"free_spots": 4}},
                            {"name": "復位", "set": {"car_enter": False}, "expect": {"free_spots": 4}},
                            {"name": "1 車離場回 5 格", "set": {"car_exit": True}, "expect": {"free_spots": 5}},
                            {"name": "上限保護不超 5", "set": {"car_exit": False}, "expect": {"free_spots": 5}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：補上滿位紅綠燈、禁入聯鎖與重置鍵",
                    "concept": "將數值狀態轉為明確的現場號誌（紅燈滿位禁入／綠燈放行）並保留管理員重置鍵。",
                    "instruction_ld": "補上 `full_lamp`、`open_lamp`、`gate_allow` 與 `reset_lot`。",
                    "instruction_st": "完成滿位鎖閘與 `IF reset_lot THEN free_spots := 5;`。",
                    "check_scenario": "full",
                },
            ],
            "scenario": {
                "scan_ms": 100,
                "steps": [
                    {"name": "初始 5 空位", "set": {"car_enter": False, "car_exit": False, "reset_lot": False}, "expect": {"free_spots": 5, "full_lamp": False, "open_lamp": True, "gate_allow": True}},
                    {"name": "第1車入", "set": {"car_enter": True}, "expect": {"free_spots": 4}},
                    {"name": "離感測1", "set": {"car_enter": False}, "expect": {"free_spots": 4}},
                    {"name": "第2車入", "set": {"car_enter": True}, "expect": {"free_spots": 3}},
                    {"name": "離感測2", "set": {"car_enter": False}, "expect": {"free_spots": 3}},
                    {"name": "第3車入", "set": {"car_enter": True}, "expect": {"free_spots": 2}},
                    {"name": "離感測3", "set": {"car_enter": False}, "expect": {"free_spots": 2}},
                    {"name": "第4車入", "set": {"car_enter": True}, "expect": {"free_spots": 1}},
                    {"name": "離感測4", "set": {"car_enter": False}, "expect": {"free_spots": 1}},
                    {"name": "第5車入滿位紅燈禁入", "set": {"car_enter": True}, "expect": {"free_spots": 0, "full_lamp": True, "open_lamp": False, "gate_allow": False}},
                    {"name": "離感測5", "set": {"car_enter": False}, "expect": {"free_spots": 0}},
                    {"name": "第1車離場恢復綠燈", "set": {"car_exit": True}, "expect": {"free_spots": 1, "full_lamp": False, "open_lamp": True, "gate_allow": True}},
                    {"name": "管理重置回5空位", "set": {"car_exit": False, "reset_lot": True}, "expect": {"free_spots": 5, "full_lamp": False, "gate_allow": True}},
                ],
            },
        },
    ]


def _bm_overrides() -> dict[str, dict[str, Any]]:
    """Rich guided steps + widget metadata for featured Tier 1 exercises."""
    return {
        "01_motor_start_stop": {
            "exercise_id": "B-01",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 1,
            "default_mode": "LD",
            "widget": "motor_panel",
            "starter_ld": {
                "schema_version": 1,
                "program": "MotorStartStop",
                "variables": [
                    {"name": "start", "type": "BOOL", "dir": "VAR_INPUT", "comment": "啟動按鈕"},
                    {"name": "stop", "type": "BOOL", "dir": "VAR_INPUT", "comment": "停止按鈕"},
                    {"name": "overload", "type": "BOOL", "dir": "VAR_INPUT", "comment": "過載跳脫"},
                    {"name": "reset", "type": "BOOL", "dir": "VAR_INPUT", "comment": "故障復歸"},
                    {"name": "motor", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "馬達輸出"},
                    {"name": "fault_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "故障燈"},
                ],
                "rungs": [
                    {
                        "id": "r1",
                        "comment": "試著加上自保持、停止優先與過載故障栓鎖",
                        "logic": {"kind": "contact", "id": "n1", "op": "NO", "var": "start"},
                        "outputs": [{"kind": "coil", "id": "c1", "op": "NORMAL", "var": "motor"}],
                    }
                ],
            },
            "guided_steps": [
                {
                    "id": "s1",
                    "title": "第 1 步：完成馬達自保持",
                    "concept": "按一下啟動按鈕後放開，輸出 motor 要靠自己並聯維持導通。",
                    "instruction_ld": "點 `start` 接點，按 [[OR]]，新接點選成 `motor`。",
                    "instruction_st": "寫成 `motor := start OR motor;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "按啟動", "set": {"start": True}, "expect": {"motor": True}},
                            {"name": "放開仍自保持", "set": {"start": False}, "cycles": 3, "expect": {"motor": True}},
                        ],
                    },
                },
                {
                    "id": "s2",
                    "title": "第 2 步：加入停止優先",
                    "concept": "停止常閉接點必須串聯在自保持群組外側，同時按啟動與停止時才會立即停止。",
                    "instruction_ld": "點 R01 的空白處，按 [[NC]]，新接點選成 `stop`。",
                    "instruction_st": "寫成 `motor := (start OR motor) AND NOT stop;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "invariants": [{"name": "停止按下時馬達不得運轉", "expr": "NOT (motor AND stop)"}],
                        "steps": [
                            {"name": "按啟動", "set": {"start": True}, "expect": {"motor": True}},
                            {"name": "啟動停止同時按", "set": {"start": True, "stop": True}, "expect": {"motor": False}},
                        ],
                    },
                },
                {
                    "id": "s3",
                    "title": "第 3 步：加入過載栓鎖（SET / RESET）",
                    "concept": "過載跳脫時必須鎖住 fault_lamp，且過載仍存在時按下 reset 無效。",
                    "instruction_ld": "按 [[RUNG]]，接點選成 `overload`，線圈選成 `fault_lamp`，線圈點到出現 S。再按一次 [[RUNG]]，接點選成 `reset`，按 [[NC]] 加上 `overload`，線圈選成 `fault_lamp`，點到出現 R。",
                    "instruction_st": "在馬達那一行的前面寫 `IF overload THEN fault_lamp := TRUE; ELSIF reset THEN fault_lamp := FALSE; END_IF;`。",
                    "check_scenario": {
                        "scan_ms": 100,
                        "steps": [
                            {"name": "過載鎖定", "set": {"overload": True}, "expect": {"fault_lamp": True}},
                            {"name": "過載中按復歸無效", "set": {"reset": True}, "expect": {"fault_lamp": True}},
                            {"name": "過載解除後復歸", "set": {"overload": False, "reset": True}, "expect": {"fault_lamp": False}},
                        ],
                    },
                },
                {
                    "id": "s4",
                    "title": "第 4 步：故障聯鎖切斷馬達",
                    "concept": "把 `fault_lamp` 的常閉接點串進馬達迴路，故障時馬達就轉不起來。PLC 由上往下算，所以故障燈要排在馬達前面，過載的那一次掃描馬達才會馬上停。",
                    "instruction_ld": "點 R01 的空白處，按 [[NC]]，新接點選成 `fault_lamp`。再按兩次 [[DOWN]]，把馬達這一條移到最下面。",
                    "instruction_st": "在馬達條件補上 `AND NOT fault_lamp`（或先 `IF stop OR fault_lamp THEN motor := FALSE;`）。",
                    "check_scenario": "full",
                },
            ],
        },
        "02_fwd_rev_interlock": {
            "exercise_id": "B-02",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 2,
            "default_mode": "LD",
            "widget": "motor_panel",
        },
        "10_estop_reset": {
            "exercise_id": "B-03",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 2,
            "default_mode": "LD",
            "widget": "motor_panel",
        },
        "03_star_delta": {
            "exercise_id": "B-04",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 2,
            "default_mode": "LD",
            "widget": "motor_panel",
        },
        "07_parking_counter": {
            "exercise_id": "B-05",
            "tier": "basic",
            "tier_label": "基礎核心",
            "difficulty": 2,
            "default_mode": "ST",
            "widget": "parking_gate",
        },
    }


def _classify_tier(bm_num: int) -> tuple[str, str, int]:
    if bm_num in {1, 2, 3, 7, 10, 20}:
        return "basic", "基礎核心", 2
    if bm_num in {4, 5, 8, 9, 14, 16, 18, 23, 24}:
        return "intermediate", "進階控制", 3
    return "advanced", "實戰挑戰", 4


def _pick_widget(slug: str) -> str:
    if "parking" in slug:
        return "parking_gate"
    if "traffic" in slug:
        return "traffic_light"
    if any(k in slug for k in ("stack_light", "alarm")):
        return "stack_light"
    if any(k in slug for k in ("conveyor", "packing", "weight_grading")):
        return "conveyor"
    if "cylinder" in slug:
        return "pneumatic"
    if "auto_door" in slug:
        return "auto_door"
    if "elevator" in slug:
        return "elevator"
    if "temp" in slug:
        return "furnace"
    if "car_wash" in slug:
        return "car_wash"
    if any(k in slug for k in ("tank", "pump", "mixing", "dosing", "cip", "pi_flow", "manual_auto")):
        return "water_tank"
    if any(k in slug for k in ("motor", "fwd_rev", "star_delta", "estop", "compressor", "winder", "rotary")):
        return "motor_panel"
    return "io_panel"


def opening_diagnostics(ex: dict[str, Any]) -> list[str]:
    """參考解和起始程式一載入就會讓診斷列跳出來的訊息，錯誤和提醒都算。

    學生載入參考解卻看到提醒，會以為是程式有問題。變數取了 IEC 61131-3 的關鍵字（`step`、`action`…）就會這樣。
    用的是工作台編譯時的同一個檢查；呼叫前 plc_st 要已經在 sys.path 上。
    """
    return [
        f"{name}{text}"
        for key, name in (("reference_st", "參考解"), ("starter_st", "起始程式"))
        if ex.get(key)
        for text in code_diagnostics(ex[key])
    ]


def code_diagnostics(code: str) -> list[str]:
    from plc_st.checker import check as check_st

    return [f"第 {issue.line} 行（{issue.severity}）：{issue.msg}" for issue in check_st(code, profile="iec")]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--plc-st-root", type=pathlib.Path, default=REPO_ROOT.parent / "PLC_ST_Auto")
    ap.add_argument("--out", type=pathlib.Path, default=REPO_ROOT / "frontend" / "public" / "exercises")
    ap.add_argument("--verify", action="store_true", help="Verify all reference solutions against scenarios, and that reference and starter programs open without diagnostics")
    args = ap.parse_args()

    out_dir = args.out
    out_dir.mkdir(parents=True, exist_ok=True)

    exercises: list[dict[str, Any]] = []
    exercises.extend(_build_g0_exercises())
    exercises.extend(build_extra())

    overrides = _bm_overrides()
    tasks_dir = args.plc_st_root / "plc_st" / "benchmark_tasks"
    for d in sorted(tasks_dir.iterdir()):
        if not (d / "task.json").exists():
            continue
        meta = json.loads((d / "task.json").read_text(encoding="utf-8"))
        req = (d / "requirement.md").read_text(encoding="utf-8").strip()
        pts_csv = (d / "points.csv").read_text(encoding="utf-8")
        scen = json.loads((d / "scenario.json").read_text(encoding="utf-8"))
        ref_st = (d / "reference.st").read_text(encoding="utf-8")
        bm_id = meta["id"]
        bm_num = int(bm_id.split("-")[1])
        tier, tier_label, diff = _classify_tier(bm_num)

        ov = overrides.get(d.name, {})
        ex_id = ov.get("exercise_id", bm_id)
        variables = _parse_points_csv(pts_csv)

        starter_st = (
            f"PROGRAM {d.name.title().replace('_', '')}\n"
            + "\n".join(
                f"{v['dir']}{' RETAIN' if v.get('retain') else ''}\n  {v['name']} : {v['type']};  (* {v.get('comment','')} *)\nEND_VAR"
                for v in variables[:0]  # placeholder removed below
            )
        )
        # Clean grouped VAR declarations for starter ST
        lines = [f"PROGRAM P_{ex_id.replace('-', '_')}"]
        by_sec: dict[str, list[dict[str, Any]]] = {}
        for v in variables:
            sec = f"{v['dir']} RETAIN" if (v["dir"] == "VAR" and v.get("retain")) else v["dir"]
            by_sec.setdefault(sec, []).append(v)
        for sec in ("VAR_INPUT", "VAR_OUTPUT", "VAR_IN_OUT", "VAR", "VAR RETAIN", "VAR_CONSTANT"):
            items = by_sec.get(sec)
            if not items:
                continue
            lines.append("VAR CONSTANT" if sec == "VAR_CONSTANT" else sec)
            for v in items:
                c = f"  (* {v['comment']} *)" if v.get("comment") else ""
                ini = f" := {v['init']}" if v.get("init") is not None else ""
                lines.append(f"  {v['name']} : {v['type']}{ini};{c}")
            lines.append("END_VAR")
        lines.append("")
        lines.append("(* 在此撰寫控制邏輯 *)")
        lines.append("END_PROGRAM\n")
        starter_st = "\n".join(lines)

        ex: dict[str, Any] = {
            "exercise_id": ex_id,
            "source_task": bm_id,
            "tier": ov.get("tier", tier),
            "tier_label": ov.get("tier_label", tier_label),
            "difficulty": ov.get("difficulty", diff),
            "title": meta["title"],
            "tags": meta.get("tags", []),
            "allowed_modes": ["LD", "ST"],
            "default_mode": ov.get("default_mode", "ST" if bm_num >= 4 and bm_num not in {7, 10} else "LD"),
            "scan_ms": int(scen.get("scan_ms") or 100),
            "widget": ov.get("widget", _pick_widget(d.name)),
            "description": req,
            "variables": variables,
            "starter_ld": GUIDES[ex_id].ladder_ir(ex_id, variables, 0) if ex_id in GUIDES and GUIDES[ex_id].ladder else ov.get("starter_ld"),
            "starter_st": starter_st,
            "reference_st": ref_st,
            "guided_steps": GUIDES[ex_id].build(scen) if ex_id in GUIDES else ov.get("guided_steps", []),
            "scenario": scen,
        }
        # Resolve "full" shortcut in guided_steps
        for gs in ex["guided_steps"]:
            if gs.get("check_scenario") == "full":
                gs["check_scenario"] = scen
        exercises.append(ex)

    # Ensure all custom exercises resolve "full" shortcuts and have clean starter_st
    for ex in exercises:
        for gs in ex.get("guided_steps", []):
            if gs.get("check_scenario") == "full":
                gs["check_scenario"] = ex["scenario"]
        if not ex.get("starter_st"):
            lines = [f"PROGRAM P_{ex['exercise_id'].replace('-', '_')}"]
            by_sec: dict[str, list[dict[str, Any]]] = {}
            for v in ex["variables"]:
                sec = f"{v['dir']} RETAIN" if (v["dir"] == "VAR" and v.get("retain")) else v["dir"]
                by_sec.setdefault(sec, []).append(v)
            for sec in ("VAR_INPUT", "VAR_OUTPUT", "VAR_IN_OUT", "VAR", "VAR RETAIN", "VAR_CONSTANT"):
                items = by_sec.get(sec)
                if not items:
                    continue
                lines.append("VAR CONSTANT" if sec == "VAR_CONSTANT" else sec)
                for v in items:
                    c = f"  (* {v['comment']} *)" if v.get("comment") else ""
                    ini = f" := {v['init']}" if v.get("init") is not None else ""
                    lines.append(f"  {v['name']} : {v['type']}{ini};{c}")
                lines.append("END_VAR")
            lines.append("")
            lines.append("(* 在此撰寫控制邏輯 *)")
            lines.append("END_PROGRAM\n")
            ex["starter_st"] = "\n".join(lines)

    # Sort order: element -> warmup -> basic -> debug -> intermediate -> advanced
    order = {"element": -1, "warmup": 0, "basic": 1, "debug": 2, "intermediate": 3, "advanced": 4}
    exercises.sort(key=lambda e: (order.get(e["tier"], 9), e["difficulty"], e["exercise_id"]))

    # 英文版：同一份題目，文字換成 tools/i18n/exercises_en.json 裡的英文，程式碼只換註解
    table = load_table()
    missing: list[str] = []
    english = [translate(ex, table, missing) for ex in exercises]
    missing = list(dict.fromkeys(missing))
    unused = sorted(set(table) - {zh for ex in exercises for _, zh in units(ex)})

    if args.verify:
        sys.path.insert(0, str(args.plc_st_root))
        from plc_st.scenario import run_scenario_full

        def passes(code: str, scenario: dict[str, Any]) -> bool:
            ran = run_scenario_full(code, scenario, profile="iec", budget_s=3.0).get("steps")
            return bool(ran) and all(s.get("passed") for s in ran)

        if missing:
            raise RuntimeError(f"{len(missing)} 句題庫文字還沒有英文，補到 tools/i18n/exercises_en.json：{missing[:5]}")
        if unused:
            raise RuntimeError(f"exercises_en.json 有 {len(unused)} 句已經沒有題目在用，請刪掉：{unused[:5]}")
        for zh, en in zip(exercises, english):
            left = HAN.search(json.dumps(en, ensure_ascii=False))
            if left:
                raise RuntimeError(f"{en['exercise_id']} 的英文版還有中文或全形標點：{left[0]}")
            for key in CODE_KEYS:
                if strip_comments(zh.get(key) or "") != strip_comments(en.get(key) or ""):
                    raise RuntimeError(f"{en['exercise_id']} 的 {key} 翻譯後程式碼變了，註解以外不能動")
        for label, packs in (("", exercises), (" (English)", english)):
            for ex in packs:
                res = run_scenario_full(ex["reference_st"], ex["scenario"], profile="iec", budget_s=3.0)
                steps = res.get("steps") or []
                if not all(s.get("passed") for s in steps):
                    raise RuntimeError(f"Reference failed for {ex['exercise_id']}{label}: {[s for s in steps if not s.get('passed')]}")
                if ex["tier"] == "debug" and passes(ex["starter_st"], ex["scenario"]):
                    raise RuntimeError(f"{ex['exercise_id']}{label} 是除錯練習，但附的程式沒有錯（情境直接通過），學生沒有東西可以修")
                if ex["exercise_id"] in GUIDES:
                    odd = check_guide(ex, passes, code_diagnostics)
                    if odd:
                        raise RuntimeError(f"{ex['exercise_id']}{label} 的分步引導走不通：{'；'.join(odd)}")
                noisy = opening_diagnostics(ex)
                if noisy:
                    raise RuntimeError(f"{ex['exercise_id']}{label} 一載入診斷列就有訊息，參考解和起始程式都不能有：{'；'.join(noisy)}")
        print(f"Verified all {len(exercises)} reference solutions PASS 100%!")
        print("參考解和起始程式載入時都沒有診斷訊息。")
        print(f"{len(GUIDES)} 題 benchmark 題目的分步引導：照著做到哪一步，就剛好通過到哪一步。")
    elif missing:
        print(f"注意：{len(missing)} 句題庫文字還沒有英文，英文版會顯示中文。")

    write_set(exercises, out_dir)
    write_set(english, out_dir / "en")
    print(f"Generated {len(exercises)} exercises -> {out_dir} (+ en/)")


def write_set(exercises: list[dict[str, Any]], out_dir: pathlib.Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    catalog = []
    for ex in exercises:
        fname = f"{ex['exercise_id'].lower().replace('-', '_')}.json"
        (out_dir / fname).write_text(json.dumps(ex, ensure_ascii=False, indent=2), encoding="utf-8")
        catalog.append({
            "exercise_id": ex["exercise_id"],
            "file": fname,
            "tier": ex["tier"],
            "tier_label": ex["tier_label"],
            "difficulty": ex["difficulty"],
            "title": ex["title"],
            "tags": ex["tags"],
            "default_mode": ex["default_mode"],
            "guided_count": len(ex["guided_steps"]),
            "widget": ex["widget"],
            "source_task": ex.get("source_task"),
        })
    (out_dir / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
