import React, { useState } from 'react';
import type { CoachHint, Diagnostic, ExercisePack, TestRunResult } from '../types/plc';

interface Props {
  open: boolean;
  exercise: ExercisePack | null;
  mode: string;
  currentSt: string;
  diagnostics: Diagnostic[];
  testResult: TestRunResult | null;
  onAskOfflineCoach: (stage: number) => Promise<CoachHint>;
  onClose: () => void;
}

interface ChatItem {
  role: 'user' | 'bot';
  text: string;
  meta?: string;
}

function hasAnswerLeak(text: string): boolean {
  const up = text.toUpperCase();
  if (up.includes('PROGRAM ') && up.includes('END_PROGRAM')) return true;
  const assignLines = text.split('\n').filter((l) => l.includes(':=')).length;
  return assignLines >= 5;
}

export const TutorDrawer: React.FC<Props> = ({
  open,
  exercise,
  mode,
  currentSt,
  diagnostics,
  testResult,
  onAskOfflineCoach,
  onClose,
}) => {
  const [stage, setStage] = useState(1);
  const [messages, setMessages] = useState<ChatItem[]>([
    {
      role: 'bot',
      text: '你好！我是蘇格拉底式 PLC 引導助教。我不會直接給你完整答案，但會根據編譯警示與測試失敗的週期，陪你一步一步找出原因。',
      meta: '離線規則教練（免金鑰）',
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showByok, setShowByok] = useState(false);
  const [provider, setProvider] = useState<'gemini' | 'openai'>('gemini');
  const [apiKey, setApiKey] = useState(() => {
    try {
      return localStorage.getItem('plcedu.byok.key') || '';
    } catch {
      return '';
    }
  });

  if (!open) return null;

  const saveKey = (k: string) => {
    setApiKey(k);
    try {
      if (k) localStorage.setItem('plcedu.byok.key', k);
      else localStorage.removeItem('plcedu.byok.key');
    } catch {}
  };

  const askOffline = async (nextStage: number) => {
    setBusy(true);
    try {
      const hint = await onAskOfflineCoach(nextStage);
      setStage(Math.min(3, nextStage + 1));
      setMessages((m) => [
        ...m,
        { role: 'user', text: `請給我第 ${nextStage} 階段提示` },
        { role: 'bot', text: `${hint.message}\n\n🤔 ${hint.question}`, meta: `Stage ${hint.stage} · 離線規則教練` },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const askByok = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    setInput('');
    if (!apiKey) {
      setMessages((m) => [...m, { role: 'user', text: q }]);
      await askOffline(stage);
      return;
    }

    setBusy(true);
    setMessages((m) => [...m, { role: 'user', text: q }]);
    const failStep = testResult?.steps.find((s) => !s.passed);
    const sysPrompt =
      '你是大學部 IEC 61131-3 PLC 課程（ST 與 Ladder）的蘇格拉底式教學助教，一律使用繁體中文。' +
      '嚴禁提供完整 PROGRAM...END_PROGRAM 解答或超過 3 行連續程式碼。每次 3~5 句，結尾附一個引導確認問題。';
    const userPayload = JSON.stringify({
      exercise: exercise?.title || '自由沙盒',
      mode,
      question: q,
      hint_stage: stage,
      diagnostics: diagnostics.slice(0, 4),
      failing_step: failStep || null,
      student_code_preview: currentSt.slice(0, 1200),
    });

    try {
      let reply = '';
      if (provider === 'openai') {
        const resp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: userPayload },
            ],
            temperature: 0.4,
          }),
        });
        const j = await resp.json();
        reply = j.choices?.[0]?.message?.content || j.error?.message || '無法取得回應';
      } else {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: sysPrompt }] },
              contents: [{ role: 'user', parts: [{ text: userPayload }] }],
            }),
          }
        );
        const j = await resp.json();
        reply = j.candidates?.[0]?.content?.parts?.[0]?.text || j.error?.message || '無法取得回應';
      }

      if (hasAnswerLeak(reply)) {
        const fallback = await onAskOfflineCoach(stage);
        reply = `（護欄已攔截過度劇透的回覆，改提供引導提示）\n${fallback.message}\n\n🤔 ${fallback.question}`;
      }
      setMessages((m) => [...m, { role: 'bot', text: reply, meta: `${provider.toUpperCase()} BYOK · 護欄已啟用` }]);
      setStage((s) => Math.min(3, s + 1));
    } catch (err: any) {
      setMessages((m) => [...m, { role: 'bot', text: `呼叫 API 失敗：${err?.message || err}（可改用上方免金鑰離線引導）` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="drawer-right" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <span>🤖 引導式 AI 助教（防暴雷）</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn btn-sm" onClick={() => setShowByok((v) => !v)}>
              {showByok ? '隱藏金鑰' : 'BYOK 設定'}
            </button>
            <button className="btn btn-sm" onClick={onClose}>關閉</button>
          </div>
        </div>
        {showByok && (
          <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--bd)', background: 'var(--surface-2)', fontSize: 11.5 }}>
            <div style={{ marginBottom: 5, color: 'var(--fg-muted)' }}>
              選用：填入自己的 API Key（僅儲存於本機瀏覽器 `localStorage`，本純靜態網站不會收集金鑰）。留空時自動使用免費離線規則教練。
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <select value={provider} onChange={(e) => setProvider(e.target.value as 'gemini' | 'openai')} style={{ padding: 4, borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)' }}>
                <option value="gemini">Gemini</option>
                <option value="openai">OpenAI</option>
              </select>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => saveKey(e.target.value)}
                placeholder="輸入 API Key..."
                style={{ flex: 1, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)' }}
              />
            </div>
          </div>
        )}
        <div className="drawer-body">
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            {[1, 2, 3].map((st) => (
              <button key={st} className="btn btn-sm" disabled={busy} onClick={() => askOffline(st)}>
                Stage {st} 提示
              </button>
            ))}
          </div>
          {messages.map((m, i) => (
            <div key={i} className={`chat-msg ${m.role}`}>
              {m.meta && <div style={{ fontSize: 10, color: 'var(--fg-muted)', marginBottom: 3 }}>{m.meta}</div>}
              {m.text}
            </div>
          ))}
        </div>
        <form onSubmit={askByok} style={{ padding: 10, borderTop: '1px solid var(--bd)', display: 'flex', gap: 6 }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={apiKey ? '輸入問題（護欄保護不直接給答案）...' : '輸入問題或直接按上方 Stage 提示...'}
            style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)' }}
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>送出</button>
        </form>
      </div>
    </div>
  );
};

export default TutorDrawer;
