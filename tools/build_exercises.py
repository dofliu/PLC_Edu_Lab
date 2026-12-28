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
                    "instruction_ld": "在 Rung 1 的 sw1 右側點擊「＋串聯 NO」，選擇 sw2。",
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
                    "instruction_ld": "先確認目標是「整條迴路」，按下 Rung 1 下方藍色按鈕「＋並聯整條 (OR)」，再將新出現的接點選為 `override`（NO）。",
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
            "hints": [
                "先確認 sw1 與 sw2 是串聯（AND），再把 override 並聯（OR）在整組串聯外面。",
                "試著切換成 ST 檢視，看看並聯群組是如何對應括號與 OR 的。",
            ],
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
                    "instruction_ld": "在 run_req 右側串聯一個 NC 接點並選擇 stop_btn。",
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
                    "instruction_ld": "再串聯一個 NC 接點並選擇 fault。",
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
            "hints": [
                "禁止條件（stop_btn、fault）都要用常閉接點 NC（對應 ST 的 NOT）。",
            ],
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
                    "instruction_ld": "刪除 Rung 2，回到 Rung 1 點擊 `btn_a` 後按「＋與「btn_a」並聯」（或直接按「＋並聯整條 (OR)」），將新接點選為 `btn_b`（NO）。",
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
            "hints": [
                "注意右側的黃色警告 LD-W01：Rung 2 把 Rung 1 的結果覆蓋成 FALSE 了！",
                "把 Rung 2 刪掉，將 btn_b 並聯到 Rung 1 的 btn_a 上即可解決。",
            ],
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
                    "instruction_ld": "點擊 Rung 1 的 `start` 接點後按「＋與「start」並聯」（或點接點右上角的 `∥`），將新接點改選為 `motor`（NO）。",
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
                    "instruction_ld": "先確認目標是「整條迴路」（點擊 Rung 1 空白處），按「＋串聯 NC」，將新接點改選為 `stop`。",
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
                    "instruction_ld": "新增 Rung：overload(NO) → SET fault_lamp；再新增 Rung：reset(NO) + overload(NC) → RESET fault_lamp。",
                    "instruction_st": "寫 `IF overload THEN fault_lamp := TRUE; ELSIF reset THEN fault_lamp := FALSE; END_IF;`。",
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
                    "concept": "將 fault_lamp 的常閉接點串聯進馬達迴路，完成完整保護。",
                    "instruction_ld": "在馬達 Rung 串聯 fault_lamp 常閉接點（NC）。",
                    "instruction_st": "在馬達條件補上 `AND NOT fault_lamp`（或先 `IF stop OR fault_lamp THEN motor := FALSE;`）。",
                    "check_scenario": "full",
                },
            ],
            "hints": [
                "馬達自保持需要把 motor(NO) 並聯在 start(NO) 上，再把 stop(NC) 與 fault_lamp(NC) 串聯在右側。",
                "故障栓鎖可用 SET/RESET，或 ST 的 `IF overload THEN ... ELSIF reset THEN ...`（自動確保 overload 優先！）。",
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
            "default_mode": "LD",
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


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--plc-st-root", type=pathlib.Path, default=REPO_ROOT.parent / "PLC_ST_Auto")
    ap.add_argument("--out", type=pathlib.Path, default=REPO_ROOT / "frontend" / "public" / "exercises")
    ap.add_argument("--verify", action="store_true", help="Verify all reference solutions against scenarios")
    args = ap.parse_args()

    out_dir = args.out
    out_dir.mkdir(parents=True, exist_ok=True)

    exercises: list[dict[str, Any]] = []
    exercises.extend(_build_g0_exercises())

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
            "default_mode": ov.get("default_mode", "ST" if bm_num >= 4 and bm_num not in {7, 10, 20} else "LD"),
            "scan_ms": int(scen.get("scan_ms") or 100),
            "widget": ov.get("widget", _pick_widget(d.name)),
            "description": req,
            "variables": variables,
            "starter_ld": ov.get("starter_ld"),
            "starter_st": starter_st,
            "reference_st": ref_st,
            "guided_steps": ov.get("guided_steps", []),
            "scenario": scen,
            "hints": ov.get("hints", [
                f"先核對點位表與需求條件，建議標籤概念：{'、'.join(meta.get('tags', []))}。",
                "執行即時測試後，觀察第一個 FAIL 的步驟與掃描週期，搭配「+1 掃描」確認狀態變化。",
            ]),
        }
        # Resolve "full" shortcut in guided_steps
        for gs in ex["guided_steps"]:
            if gs.get("check_scenario") == "full":
                gs["check_scenario"] = scen
        exercises.append(ex)

    # Sort order: warmup -> basic -> intermediate -> advanced
    order = {"warmup": 0, "basic": 1, "intermediate": 2, "advanced": 3}
    exercises.sort(key=lambda e: (order.get(e["tier"], 9), e["difficulty"], e["exercise_id"]))

    if args.verify:
        sys.path.insert(0, str(args.plc_st_root))
        from plc_st.scenario import run_scenario_full

        for ex in exercises:
            res = run_scenario_full(ex["reference_st"], ex["scenario"], profile="iec", budget_s=3.0)
            steps = res.get("steps") or []
            if not all(s.get("passed") for s in steps):
                raise RuntimeError(f"Reference failed for {ex['exercise_id']}: {[s for s in steps if not s.get('passed')]}")
        print(f"Verified all {len(exercises)} reference solutions PASS 100%!")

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
    print(f"Generated {len(catalog)} exercises -> {out_dir}")


if __name__ == "__main__":
    main()
