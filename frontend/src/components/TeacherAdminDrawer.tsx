import React, { useMemo, useState } from 'react';
import type { ExerciseCatalogItem, TeacherConfig } from '../types/plc';
import { SCENE_LABELS } from './TwinScenes';

export const DEFAULT_TEACHER_CONFIG: TeacherConfig = {
  enabledTiers: { warmup: true, basic: true, intermediate: true, advanced: true },
  disabledIds: [],
  allowRefPreview: true,
  hideReferenceBtn: false,
  allowModeSwitch: true,
  lockedMode: null,
  pin: '',
};

const TIERS: { key: 'warmup' | 'basic' | 'intermediate' | 'advanced'; label: string }[] = [
  { key: 'warmup', label: '入門暖身' },
  { key: 'basic', label: '基礎核心' },
  { key: 'intermediate', label: '進階控制' },
  { key: 'advanced', label: '實戰挑戰' },
];

export function encodeTeacherConfig(cfg: TeacherConfig): string {
  const safe = {
    t: TIERS.filter((x) => cfg.enabledTiers[x.key]).map((x) => x.key),
    d: cfg.disabledIds,
    rp: cfg.allowRefPreview ? 1 : 0,
    hr: cfg.hideReferenceBtn ? 1 : 0,
    ms: cfg.allowModeSwitch ? 1 : 0,
    lm: cfg.lockedMode || '',
  };
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(safe))));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeTeacherConfig(raw: string): TeacherConfig | null {
  try {
    const padded = raw.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((raw.length + 3) % 4);
    const obj = JSON.parse(decodeURIComponent(escape(atob(padded))));
    if (!obj || typeof obj !== 'object') return null;
    const enabled = new Set<string>(Array.isArray(obj.t) ? obj.t : ['warmup', 'basic', 'intermediate', 'advanced']);
    return {
      enabledTiers: {
        warmup: enabled.has('warmup'),
        basic: enabled.has('basic'),
        intermediate: enabled.has('intermediate'),
        advanced: enabled.has('advanced'),
      },
      disabledIds: Array.isArray(obj.d) ? obj.d.filter((x: unknown) => typeof x === 'string') : [],
      allowRefPreview: obj.rp !== 0,
      hideReferenceBtn: obj.hr === 1,
      allowModeSwitch: obj.ms !== 0,
      lockedMode: obj.lm === 'LD' || obj.lm === 'ST' ? obj.lm : null,
      pin: '',
    };
  } catch {
    return null;
  }
}

interface Props {
  open: boolean;
  catalog: ExerciseCatalogItem[];
  config: TeacherConfig;
  onChange: (next: TeacherConfig) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export const TeacherAdminDrawer: React.FC<Props> = ({
  open,
  catalog,
  config,
  onChange,
  onToast,
  onClose,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [unlocked, setUnlocked] = useState(!config.pin);
  const [newPin, setNewPin] = useState(config.pin || '');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return catalog.filter((it) => {
      if (!ql) return true;
      return it.exercise_id.toLowerCase().includes(ql) || it.title.toLowerCase().includes(ql);
    });
  }, [catalog, q]);

  if (!open) return null;

  const isLockedByPin = Boolean(config.pin) && !unlocked;
  const disabledSet = new Set(config.disabledIds);
  const openCount = catalog.filter(
    (it) => config.enabledTiers[it.tier] && !disabledSet.has(it.exercise_id)
  ).length;

  const toggleExercise = (id: string) => {
    const next = new Set(config.disabledIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ ...config, disabledIds: Array.from(next) });
  };

  const applyPreset = (kind: 'all' | 'intro' | 'quiz') => {
    if (kind === 'all') {
      onChange({ ...DEFAULT_TEACHER_CONFIG, pin: config.pin });
      onToast('已套用「全題庫開放」');
    } else if (kind === 'intro') {
      onChange({
        ...config,
        enabledTiers: { warmup: true, basic: true, intermediate: false, advanced: false },
        disabledIds: [],
        allowRefPreview: true,
        hideReferenceBtn: false,
        allowModeSwitch: true,
        lockedMode: null,
      });
      onToast('已套用「入門課堂（僅暖身＋基礎）」');
    } else {
      onChange({
        ...config,
        allowRefPreview: false,
        hideReferenceBtn: true,
      });
      onToast('已套用「測驗模式（隱藏參考解與示範預覽）」');
    }
  };

  const copyShareUrl = async () => {
    const encoded = encodeTeacherConfig(config);
    const url = `${window.location.origin}${window.location.pathname}?cfg=${encoded}`;
    try {
      await navigator.clipboard.writeText(url);
      onToast('已複製課堂專屬開放連結！傳給學生開啟即可套用');
    } catch {
      window.prompt('請手動複製課堂開放連結：', url);
    }
  };

  const exportCfgJson = () => {
    const blob = new Blob([JSON.stringify({ ...config, pin: '' }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'plcedu-classroom-config.json';
    a.click();
    URL.revokeObjectURL(a.href);
    onToast('已匯出課堂管理設定 JSON');
  };

  const importCfgJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      try {
        const parsed = JSON.parse(txt);
        onChange({
          enabledTiers: {
            warmup: parsed.enabledTiers?.warmup ?? true,
            basic: parsed.enabledTiers?.basic ?? true,
            intermediate: parsed.enabledTiers?.intermediate ?? true,
            advanced: parsed.enabledTiers?.advanced ?? true,
          },
          disabledIds: Array.isArray(parsed.disabledIds) ? parsed.disabledIds : [],
          allowRefPreview: parsed.allowRefPreview !== false,
          hideReferenceBtn: Boolean(parsed.hideReferenceBtn),
          allowModeSwitch: parsed.allowModeSwitch !== false,
          lockedMode: parsed.lockedMode === 'LD' || parsed.lockedMode === 'ST' ? parsed.lockedMode : null,
          pin: config.pin || '',
        });
        onToast('已匯入課堂管理設定！');
      } catch {
        onToast('設定檔格式錯誤，請確認為 JSON。');
      }
    });
    e.target.value = '';
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="drawer-right" style={{ width: 'min(520px, 96vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <span>⚙ 教師管理介面（關卡與題型開放）</span>
          <button className="btn btn-sm" onClick={onClose}>關閉</button>
        </div>

        <div className="drawer-body">
          {isLockedByPin ? (
            <div className="step-card" style={{ marginTop: 12 }}>
              <div className="step-title">🔒 請輸入教師管理 PIN</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="輸入設定的 PIN..."
                  style={{ flex: 1, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)' }}
                />
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    if (pinInput === config.pin) {
                      setUnlocked(true);
                      setPinInput('');
                    } else {
                      onToast('PIN 不正確');
                    }
                  }}
                >
                  解鎖
                </button>
              </div>
              <div style={{ fontSize: 11, color: 'var(--fg-muted)', marginTop: 8 }}>
                ※ 純靜態前端版本，PIN 僅存於本機瀏覽器避免學生誤改。
              </div>
            </div>
          ) : (
            <>
              <div className="step-card" style={{ background: 'var(--ac-bg)', borderColor: 'var(--ac)' }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  目前開放：{openCount} / {catalog.length} 題
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className="btn btn-sm btn-primary" onClick={copyShareUrl}>
                    🔗 複製課堂開放連結
                  </button>
                  <button className="btn btn-sm" onClick={exportCfgJson}>匯出設定</button>
                  <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                    匯入設定
                    <input type="file" accept=".json" hidden onChange={importCfgJson} />
                  </label>
                </div>
                <div style={{ fontSize: 11, color: 'var(--fg-muted)', marginTop: 6 }}>
                  免架伺服器：將「課堂開放連結」貼到 LINE / 教學平台，學生手機開啟即自動套用相同關卡與測驗限制。
                </div>
              </div>

              {/* Presets */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <button className="btn btn-sm" onClick={() => applyPreset('all')}>🌐 全題庫開放</button>
                <button className="btn btn-sm" onClick={() => applyPreset('intro')}>🌱 入門課堂</button>
                <button className="btn btn-sm" onClick={() => applyPreset('quiz')}>📝 測驗鎖定</button>
              </div>

              {/* Tier toggles */}
              <div className="step-card">
                <div className="step-title">開放難度分區</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {TIERS.map((t) => (
                    <label key={t.key} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={config.enabledTiers[t.key]}
                        onChange={(e) =>
                          onChange({
                            ...config,
                            enabledTiers: { ...config.enabledTiers, [t.key]: e.target.checked },
                          })
                        }
                      />
                      {t.label}
                    </label>
                  ))}
                </div>
              </div>

              {/* Mode & Quiz Rules */}
              <div className="step-card">
                <div className="step-title">題型與作答限制</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={!config.hideReferenceBtn}
                      onChange={(e) => onChange({ ...config, hideReferenceBtn: !e.target.checked })}
                    />
                    允許學生點「載入參考解」
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={config.allowRefPreview}
                      onChange={(e) => onChange({ ...config, allowRefPreview: e.target.checked })}
                    />
                    允許未過關前「預覽示範」參考動畫
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>限定題型模式：</span>
                    <select
                      value={config.lockedMode || 'ANY'}
                      onChange={(e) => {
                        const v = e.target.value;
                        onChange({
                          ...config,
                          lockedMode: v === 'LD' || v === 'ST' ? v : null,
                          allowModeSwitch: v === 'ANY',
                        });
                      }}
                      style={{ padding: '3px 6px', borderRadius: 5, border: '1px solid var(--bd)', background: 'var(--surface)' }}
                    >
                      <option value="ANY">自由 LD ⇄ ST 雙向切換</option>
                      <option value="LD">限定 Ladder 階梯圖</option>
                      <option value="ST">限定 ST 程式碼</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Optional local PIN */}
              <div className="step-card">
                <div className="step-title">本機管理 PIN（選填）</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="留空表示不設密碼"
                    style={{ flex: 1, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)' }}
                  />
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      onChange({ ...config, pin: newPin.trim() });
                      setUnlocked(true);
                      onToast(newPin.trim() ? '已設定本機管理 PIN' : '已清除管理 PIN');
                    }}
                  >
                    儲存
                  </button>
                </div>
              </div>

              {/* Per-exercise checkboxes */}
              <div className="step-card">
                <div className="step-title">
                  <span>逐題開放清單</span>
                  <span style={{ display: 'flex', gap: 4 }}>
                    <button className="btn btn-sm" onClick={() => onChange({ ...config, disabledIds: [] })}>全開</button>
                    <button
                      className="btn btn-sm"
                      onClick={() => onChange({ ...config, disabledIds: catalog.map((c) => c.exercise_id) })}
                    >
                      全關
                    </button>
                  </span>
                </div>
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="篩選題號或標題..."
                  style={{ width: '100%', padding: '5px 8px', borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)', marginBottom: 8 }}
                />
                <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {filtered.map((it) => {
                    const tierOn = config.enabledTiers[it.tier];
                    const itemOn = !disabledSet.has(it.exercise_id);
                    return (
                      <label
                        key={it.exercise_id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 6px',
                          borderRadius: 5,
                          background: tierOn && itemOn ? 'var(--surface)' : 'var(--surface-2)',
                          opacity: tierOn ? 1 : 0.55,
                          cursor: 'pointer',
                          fontSize: 11.5,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={itemOn}
                          onChange={() => toggleExercise(it.exercise_id)}
                        />
                        <strong className="mono" style={{ minWidth: 48 }}>{it.exercise_id}</strong>
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
                        <span style={{ fontSize: 10, color: 'var(--fg-muted)' }}>
                          {SCENE_LABELS[it.widget]?.split(' ')[0] || ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
