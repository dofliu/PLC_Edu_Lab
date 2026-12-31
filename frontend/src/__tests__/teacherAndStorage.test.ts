import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEACHER_CONFIG,
  decodeTeacherConfig,
  describeRules,
  encodeTeacherConfig,
  getDueDateBadge,
} from '../utils/teacherConfig';
import { LocalStorageAdapter, type KeyValueStore } from '../utils/storageAdapter';
import {
  UTF8_BOM,
  buildPrintablePortfolioHtml,
  buildRosterGradebook,
  buildRosterGradebookCsv,
  buildSampleRosterCsv,
  buildStudentPortfolio,
  escapeCsvCell,
  mergeImportedSubmissions,
  parseRosterCsv,
  parseSubmissionPayload,
} from '../utils/portfolio';
import type { ExerciseCatalogItem } from '../types/plc';

function createMemoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const SAMPLE_CATALOG: ExerciseCatalogItem[] = [
  {
    exercise_id: 'B-01',
    file: 'b_01.json',
    tier: 'basic',
    tier_label: '基礎核心',
    difficulty: 1,
    title: '馬達啟停自保持',
    tags: ['自保持'],
    default_mode: 'LD',
    guided_count: 4,
    widget: 'motor_panel',
  },
  {
    exercise_id: 'L-02',
    file: 'l_02.json',
    tier: 'basic',
    tier_label: '基礎核心',
    difficulty: 2,
    title: '飲料自動販賣機',
    tags: ['生活應用'],
    default_mode: 'ST',
    guided_count: 2,
    widget: 'vending',
  },
];

describe('teacherConfig URL codec & due-date badge', () => {
  it('round-trips full TeacherConfig including Chinese courseName, assignmentNote and dueDate without leaking PIN', () => {
    const encoded = encodeTeacherConfig({
      ...DEFAULT_TEACHER_CONFIG,
      enabledTiers: { element: false, warmup: true, basic: true, debug: false, intermediate: false, advanced: false },
      disabledIds: ['BM-10'],
      allowRefPreview: false,
      hideReferenceBtn: true,
      allowModeSwitch: false,
      lockedMode: 'LD',
      pin: 'secret-999',
      courseName: '機電整合實習 A 班',
      assignmentNote: '請完成 B-01 與 L-02 後繳交歷程包',
      dueDate: '2027-01-15',
    });

    const decoded = decodeTeacherConfig(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.enabledTiers).toEqual({
      element: false,
      warmup: true,
      basic: true,
      debug: false,
      intermediate: false,
      advanced: false,
    });
    expect(decoded?.disabledIds).toEqual(['BM-10']);
    expect(decoded?.allowRefPreview).toBe(false);
    expect(decoded?.hideReferenceBtn).toBe(true);
    expect(decoded?.lockedMode).toBe('LD');
    expect(decoded?.pin).toBe(''); // PIN must NEVER be encoded into share URLs
    expect(decoded?.courseName).toBe('機電整合實習 A 班');
    expect(decoded?.assignmentNote).toBe('請完成 B-01 與 L-02 後繳交歷程包');
    expect(decoded?.dueDate).toBe('2027-01-15');
  });

  it('舊的分享連結沒有「元件練習」：跟著入門暖身一起開或關', () => {
    const link = (t: string[]) => btoa(JSON.stringify({ t, d: [] })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decodeTeacherConfig(link(['warmup', 'basic']))?.enabledTiers).toMatchObject({ element: true, warmup: true, basic: true, advanced: false });
    expect(decodeTeacherConfig(link(['advanced']))?.enabledTiers).toMatchObject({ element: false, warmup: false, advanced: true });
  });

  it('第 2 版的連結沒有「除錯練習」：跟著基礎核心一起開或關', () => {
    const link = (t: string[]) => btoa(JSON.stringify({ v: 2, t, d: [] })).replace(/=+$/, '');
    expect(decodeTeacherConfig(link(['element', 'basic']))?.enabledTiers).toMatchObject({ element: true, warmup: false, basic: true, debug: true });
    expect(decodeTeacherConfig(link(['warmup', 'advanced']))?.enabledTiers).toMatchObject({ element: false, basic: false, debug: false, advanced: true });
  });

  it('returns null on corrupted encoded payload', () => {
    expect(decodeTeacherConfig('!!!not-valid-base64!!!')).toBeNull();
  });

  it('computes due date badges cleanly', () => {
    expect(getDueDateBadge('')).toBeNull();
    expect(getDueDateBadge('2020-01-01')?.tone).toBe('er');
    expect(getDueDateBadge('2099-12-31')?.tone).toBe('ok');
  });
});

describe('LocalStorageAdapter presets, roster, and history persistence', () => {
  it('persists and normalizes teacher presets, roster, profile, and attempts', () => {
    const adapter = new LocalStorageAdapter(createMemoryStore());
    adapter.saveProfile({
      studentId: 'B11201001',
      name: '王小明',
      className: '機電三甲',
      updatedAt: '2026-12-29T10:00:00Z',
    });
    expect(adapter.loadProfile().studentId).toBe('B11201001');

    adapter.recordAttempt({
      exerciseId: 'B-01',
      timestamp: '2026-12-29T10:05:00Z',
      mode: 'LD',
      passed: true,
      stepsPassed: 4,
      stepsTotal: 4,
      coveragePercent: 100,
    });
    const hist = adapter.loadHistory();
    expect(hist['B-01']?.everPassed).toBe(true);
    expect(hist['B-01']?.attempts).toBe(1);

    adapter.saveTeacherPresets([
      {
        id: 'p1',
        name: '期中實作考',
        updatedAt: '2026-12-29T10:10:00Z',
        config: {
          ...DEFAULT_TEACHER_CONFIG,
          hideReferenceBtn: true,
          courseName: '期中考',
        },
      },
    ]);
    const presets = adapter.loadTeacherPresets();
    expect(presets).toHaveLength(1);
    expect(presets[0].name).toBe('期中實作考');
    expect(presets[0].config.courseName).toBe('期中考');

    adapter.saveRoster([
      { studentId: 'B11201001', name: '王小明', group: '第一組', note: '' },
    ]);
    expect(adapter.loadRoster()).toHaveLength(1);
  });
});

describe('portfolio CSV roster, missing-submission gradebook & security escaping', () => {
  it('parses UTF-8 BOM Chinese roster CSV with quoted commas and deduplicates rows', () => {
    const csv = `${UTF8_BOM}學號,姓名,組別,備註\r\nB11201001,王小明,第一組,"週二,實習"\r\nB11201002,林美華,第二組,\r\nB11201001,王小明,第一組,更新備註`;
    const parsed = parseRosterCsv(csv);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].studentId).toBe('B11201001');
    expect(parsed[0].note).toBe('更新備註');
    expect(parseRosterCsv(buildSampleRosterCsv())).toHaveLength(3);
  });

  it('matches roster against imported student portfolios and flags missing & extra submissions', () => {
    const roster = [
      { studentId: 'B11201001', name: '王小明', group: '第一組', note: '' },
      { studentId: 'B11201002', name: '林美華', group: '第一組', note: '請假' },
    ];

    const portfolio1 = buildStudentPortfolio({
      profile: { studentId: 'B11201001', name: '王小明', className: '機電三甲', updatedAt: '2026-12-29T10:00:00Z' },
      catalog: SAMPLE_CATALOG,
      drafts: {},
      historyMap: {
        'B-01': {
          exerciseId: 'B-01',
          attempts: 2,
          passedCount: 1,
          everPassed: true,
          bestStepsPassed: 4,
          bestStepsTotal: 4,
          bestCoveragePercent: 100,
          lastAttemptAt: '2026-12-29T10:05:00Z',
          lastPassed: true,
          lastMode: 'LD',
          recent: [],
        },
      },
      unlockedMap: { 'B-01': true },
    });

    const parsed1 = parseSubmissionPayload(JSON.stringify(portfolio1), 'wang.plcedu-portfolio.json');
    expect(parsed1.ok).toBe(true);
    const extraPayload = JSON.stringify({
      exercise_id: 'L-02',
      author_mode: 'ST',
      st_code: 'PROGRAM Extra END_PROGRAM',
      test_passed: true,
      student_profile: { studentId: 'B11299999', name: '旁聽生', className: '外系' },
    });
    const parsedExtra = parseSubmissionPayload(extraPayload, 'extra.plcedu.json');
    expect(parsedExtra.ok).toBe(true);

    const submissions = mergeImportedSubmissions([], [
      ...(parsed1.ok ? [parsed1.record] : []),
      ...(parsedExtra.ok ? [parsedExtra.record] : []),
    ]);

    const gb = buildRosterGradebook(roster, submissions, ['B-01', 'L-02']);
    expect(gb.stats.rosterCount).toBe(2);
    expect(gb.stats.submittedCount).toBe(1);
    expect(gb.stats.missingCount).toBe(1);
    expect(gb.stats.extraCount).toBe(1);
    expect(gb.rows.find((r) => r.studentId === 'B11201001')?.status).toBe('submitted');
    expect(gb.rows.find((r) => r.studentId === 'B11201002')?.status).toBe('missing');
    expect(gb.rows.find((r) => r.studentId === 'B11299999')?.status).toBe('extra');

    const csv = buildRosterGradebookCsv(roster, submissions, ['B-01', 'L-02']);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('未繳交');
    expect(csv).toContain('名單外繳交');
  });

  it('neutralizes CSV formula injection and escapes XSS in printable HTML reports', () => {
    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe(`"'=CMD|""/C calc""!A0"`);
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");

    const p = buildStudentPortfolio({
      profile: { studentId: 'B1', name: '<script>alert(1)</script>', className: 'A', updatedAt: '' },
      catalog: SAMPLE_CATALOG,
      drafts: {},
      historyMap: {},
      unlockedMap: {},
    });
    const html = buildPrintablePortfolioHtml(p, SAMPLE_CATALOG);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('課堂規則說明', () => {
  it('用老師看得懂的短句寫出限制', () => {
    expect(describeRules(DEFAULT_TEACHER_CONFIG)).toEqual(['階梯圖或 ST', '可載入參考解', '可看示範']);
    expect(describeRules({ lockedMode: 'LD', hideReferenceBtn: true, allowRefPreview: false })).toEqual(['只用階梯圖', '不給參考解']);
    expect(describeRules({ lockedMode: 'ST', hideReferenceBtn: true, allowRefPreview: true })).toEqual(['只用 ST', '不能載入參考解', '可看示範']);
  });

  it('PIN 不會跟著課堂連結傳出去', () => {
    const cfg = decodeTeacherConfig(encodeTeacherConfig({ ...DEFAULT_TEACHER_CONFIG, pin: '2468', courseName: 'A 班' }));
    expect(cfg).toMatchObject({ pin: '', courseName: 'A 班' });
    expect(atob(encodeTeacherConfig({ ...DEFAULT_TEACHER_CONFIG, pin: '2468' }).replace(/-/g, '+').replace(/_/g, '/'))).not.toContain('2468');
  });
});
