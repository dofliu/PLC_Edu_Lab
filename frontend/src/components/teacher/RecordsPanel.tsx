import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useViewport } from '../../hooks/useViewport';
import type { ExerciseCatalogItem, ImportedExerciseSubmission, ImportedStudentRecord } from '../../types/plc';
import {
  buildSubmissionMatrix,
  buildTeacherMatrixCsv,
  formatReportTimestamp,
  mergeImportedSubmissions,
  parseSubmissionPayload,
  sanitizeFileSlug,
} from '../../utils/portfolio';
import { CloseIcon, SearchIcon } from '../Icons';
import { ConfirmButton, FileButton, Segments, dateStamp, downloadText } from './parts';

interface Props {
  submissions: ImportedStudentRecord[];
  catalog: ExerciseCatalogItem[];
  openCatalog: ExerciseCatalogItem[];
  query: string;
  onQuery: (q: string) => void;
  onSubmissions: (next: ImportedStudentRecord[]) => void;
  onToast: (msg: string) => void;
}

interface Pick {
  student: string;
  exercise: string;
}

const nameOf = (s: ImportedStudentRecord) => [s.studentId, s.name].filter(Boolean).join(' ') || s.sourceFiles[0] || '沒有姓名';

/** 沒通過時寫出做到哪裡，比一個符號有用 */
const progressOf = (s: ImportedExerciseSubmission) =>
  s.passed ? '✓' : s.bestStepsTotal > 0 ? `${s.bestStepsPassed}/${s.bestStepsTotal}` : '…';

const Detail: React.FC<{
  student: ImportedStudentRecord;
  sub: ImportedExerciseSubmission;
  title: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}> = ({ student, sub, title, onClose, onToast }) => {
  const code = sub.stCode.trim() ? sub.stCode : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      onToast(`已複製 ${sub.exerciseId} 的 ST 程式`);
    } catch {
      onToast('瀏覽器不允許複製，請直接選取程式碼');
    }
  };
  return (
    <>
      <header>
        <h3>
          <b>{sub.exerciseId}</b> {title}
        </h3>
        <button type="button" className="tc-close" aria-label="關閉" onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </header>
      <dl>
        <div>
          <dt>學生</dt>
          <dd>{[nameOf(student), student.className].filter(Boolean).join('，')}</dd>
        </div>
        <div>
          <dt>結果</dt>
          <dd>
            <span className={`pill ${sub.passed ? 'ok' : 'wn'}`}>{sub.passed ? '已通過' : '進行中'}</span>
            {sub.bestStepsTotal > 0 && ` 最佳 ${sub.bestStepsPassed} / ${sub.bestStepsTotal} 個情境`}
            {sub.attempts > 0 && `，測試 ${sub.attempts} 次`}
          </dd>
        </div>
        <div>
          <dt>作答</dt>
          <dd>
            {sub.authorMode === 'LD' ? '階梯圖' : 'ST'}
            {sub.bestCoveragePercent !== null && `，程式覆蓋 ${sub.bestCoveragePercent}%`}
          </dd>
        </div>
        <div>
          <dt>時間</dt>
          <dd>{formatReportTimestamp(sub.submittedAt)}</dd>
        </div>
        <div>
          <dt>檔案</dt>
          <dd>{sub.sourceFile}</dd>
        </div>
      </dl>
      {code ? (
        <>
          <div className="tc-inline">
            <button type="button" className="btn-plain" onClick={copy}>
              複製 ST
            </button>
            <button
              type="button"
              className="btn-plain"
              onClick={() => {
                const file = `${sanitizeFileSlug(student.studentId || student.name, 'student')}-${sub.exerciseId.toLowerCase()}.st`;
                downloadText(file, code, 'text/plain');
                onToast(`已下載 ${file}`);
              }}
            >
              下載 .st
            </button>
          </div>
          <pre tabIndex={0} aria-label="ST 程式">
            {code}
          </pre>
        </>
      ) : (
        <p className="hm-note">{sub.ldIr ? '這個檔案只有階梯圖資料，沒有 ST 程式。' : '這個檔案裡沒有程式。'}</p>
      )}
    </>
  );
};

/** 窄螢幕：蓋在整頁上面，關閉後焦點回到原本那一格 */
const Overlay: React.FC<{ label: string; onClose: () => void; children: React.ReactNode }> = ({ label, onClose, children }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const page = document.querySelector<HTMLElement>('.tc');
    if (page) page.inert = true;
    ref.current?.querySelector<HTMLElement>('.tc-close')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (page) page.inert = false;
      before?.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div className="tc-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="tc-detail" role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>,
    document.body
  );
};

export const RecordsPanel: React.FC<Props> = ({ submissions, catalog, openCatalog, query, onQuery, onSubmissions, onToast }) => {
  const view = useViewport();
  const [scope, setScope] = useState<'submitted' | 'open'>('submitted');
  const [note, setNote] = useState('');
  const [dragging, setDragging] = useState(false);
  const [picked, setPicked] = useState<Pick | null>(null);
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({});

  const titles = useMemo(() => new Map(catalog.map((x) => [x.exercise_id, x.title])), [catalog]);
  const matrix = useMemo(
    () => buildSubmissionMatrix(submissions, scope === 'submitted' ? catalog : openCatalog, scope === 'submitted'),
    [submissions, catalog, openCatalog, scope]
  );
  const ids = matrix.exerciseIds;
  const q = query.trim().toLowerCase();
  const students = submissions.filter(
    (s) => !q || [s.studentId, s.name, `${s.studentId} ${s.name}`, s.className, ...s.sourceFiles].some((t) => t.toLowerCase().includes(q))
  );

  const pickedStudent = picked && submissions.find((s) => s.studentKey === picked.student);
  const pickedSub = pickedStudent && pickedStudent.exercises[picked.exercise];

  const importFiles = async (files: File[]) => {
    const incoming: ImportedStudentRecord[] = [];
    const errors: string[] = [];
    for (const file of files) {
      try {
        const res = parseSubmissionPayload(await file.text(), file.name);
        if (res.ok) incoming.push(res.record);
        else errors.push(res.error);
      } catch {
        errors.push(`${file.name}：讀取失敗`);
      }
    }
    const skipped = errors.length > 0 ? `略過 ${errors.length} 個檔案：${errors.join('；')}` : '';
    if (incoming.length === 0) {
      setNote(skipped);
      onToast('沒有匯入任何檔案，請選 .plcedu.json 或 .plcedu-portfolio.json');
      return;
    }
    const merged = mergeImportedSubmissions(submissions, incoming);
    onSubmissions(merged);
    setNote([`匯入 ${incoming.length} 個檔案，目前共 ${merged.length} 位學生。`, skipped].filter(Boolean).join(''));
    onToast(`已匯入 ${incoming.length} 個檔案`);
    const first = Object.keys(incoming[0].exercises)[0];
    if (view === 'wide' && !pickedSub && first) setPicked({ student: incoming[0].studentKey, exercise: first });
  };

  const cell = (s: ImportedStudentRecord, id: string) => {
    const sub = s.exercises[id];
    if (!sub) return null;
    return (
      <button
        type="button"
        className={`tc-cell ${sub.passed ? 'ok' : 'wn'}`}
        aria-pressed={picked?.student === s.studentKey && picked.exercise === id}
        aria-label={`${nameOf(s)}，${id}，${sub.passed ? '已通過' : `進行中 ${progressOf(sub)}`}`}
        onClick={() => setPicked({ student: s.studentKey, exercise: id })}
      >
        {view === 'phone' && <b>{id}</b>}
        {progressOf(sub)}
      </button>
    );
  };

  const importButton = (
    <FileButton accept=".json" multiple className="tc-primary" onFiles={(f) => void importFiles(f)}>
      匯入繳交檔
    </FileButton>
  );
  const detail = pickedStudent && pickedSub && (
    <Detail
      student={pickedStudent}
      sub={pickedSub}
      title={titles.get(pickedSub.exerciseId) || ''}
      onClose={() => setPicked(null)}
      onToast={onToast}
    />
  );

  return (
    <section
      aria-labelledby="tc-records"
      className={`tc-records ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void importFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="tc-head">
        <div>
          <h2 id="tc-records">學生紀錄</h2>
          <p>
            {submissions.length === 0
              ? '把學生交來的檔案一次匯入，就能看到每個人每一題的結果和程式。'
              : `${matrix.stats.studentCount} 位學生，${matrix.stats.fileCount} 個檔案。平均每人通過 ${matrix.stats.avgPassedPerStudent} 題，表中題目通過 ${matrix.stats.completionPercent}%。`}
          </p>
        </div>
        {submissions.length > 0 && (
          <div className="tc-tools">
            {importButton}
            <button
              type="button"
              className="btn-plain"
              onClick={() => {
                downloadText(`plcedu-submissions-${dateStamp()}.csv`, buildTeacherMatrixCsv(students, ids), 'text/csv');
                onToast(q ? `已下載目前列出的 ${students.length} 位學生` : '已下載紀錄表');
              }}
            >
              下載紀錄表
            </button>
            <ConfirmButton
              confirm={`確定清除 ${submissions.length} 位`}
              onConfirm={() => {
                onSubmissions([]);
                setPicked(null);
                setNote('');
                onToast('已清除學生紀錄');
              }}
            >
              清除紀錄
            </ConfirmButton>
          </div>
        )}
      </div>

      {note && (
        <p className="tc-note" role="status">
          {note}
        </p>
      )}

      {submissions.length === 0 ? (
        <div className="tc-empty">
          <h3>還沒有學生紀錄</h3>
          <p>
            請學生在題庫首頁最下方的「學習紀錄」按「匯出歷程檔」，或在題目的「⋯」選單按「下載備份檔」，把檔案交給你。
            {view === 'phone' ? '可以一次選很多個。' : '可以一次選很多個，也可以直接拖進這個畫面。'}
          </p>
          <div className="tc-inline">{importButton}</div>
        </div>
      ) : (
        <>
          <div className="tc-tools tc-filter">
            <Segments
              label="顯示哪些題目"
              value={scope}
              options={[
                ['submitted', '有人交的題目'],
                ['open', '目前開放的題目'],
              ]}
              onChange={setScope}
            />
            <label className="hm-search">
              <SearchIcon size={18} />
              <span className="sr-only">搜尋學生</span>
              <input type="search" value={query} placeholder="學號、姓名或班級" onChange={(e) => onQuery(e.target.value)} />
            </label>
          </div>

          {students.length === 0 ? (
            <p className="hm-note">沒有符合的學生。</p>
          ) : view === 'phone' ? (
            <ul className="tc-people">
              {students.map((s) => {
                const done = ids.filter((id) => s.exercises[id]?.passed).length;
                const open = unfolded[s.studentKey] ?? students.length === 1;
                return (
                  <li key={s.studentKey}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setUnfolded((p) => ({ ...p, [s.studentKey]: !open }))}
                    >
                      <b>{nameOf(s)}</b>
                      <em>
                        通過 {done} / {ids.length}
                      </em>
                      <small>
                        {s.className || '沒有班級'}，{s.sourceFiles.length} 個檔案
                      </small>
                    </button>
                    {open && (
                      <div className="tc-chips">
                        {ids.filter((id) => s.exercises[id]).map((id) => (
                          <React.Fragment key={id}>{cell(s, id)}</React.Fragment>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className={`tc-split ${view === 'wide' && detail ? 'with-detail' : ''}`}>
              <div>
                <div className="tc-matrix" tabIndex={0} role="region" aria-label="學生與題目對照表，可左右捲動">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">學生</th>
                        <th scope="col">通過</th>
                        {ids.map((id) => (
                          <th key={id} scope="col" title={titles.get(id)}>
                            {id}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((s) => (
                        <tr key={s.studentKey}>
                          <th scope="row">
                            {nameOf(s)}
                            <small>
                              {s.className || '沒有班級'}，{s.sourceFiles.length} 個檔案
                            </small>
                          </th>
                          <td>
                            {ids.filter((id) => s.exercises[id]?.passed).length} / {ids.length}
                          </td>
                          {ids.map((id) => (
                            <td key={id}>{cell(s, id) ?? '·'}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="tc-legend">✓ 已通過。數字是還沒通過時，做到第幾個情境。點一格看程式。</p>
              </div>
              {view === 'wide' && detail && <aside className="tc-detail" aria-label="繳交內容">{detail}</aside>}
            </div>
          )}
          {view !== 'wide' && detail && (
            <Overlay label={`${pickedSub!.exerciseId} 的繳交內容`} onClose={() => setPicked(null)}>
              {detail}
            </Overlay>
          )}
        </>
      )}
    </section>
  );
};
