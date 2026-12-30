import React, { useMemo, useState } from 'react';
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
import { Dialog } from '../Dialog';
import { CloseIcon, SearchIcon } from '../Icons';
import { ConfirmButton, FileButton, Segments, dateStamp, downloadText } from './parts';
import { gap, tr } from '../../i18n';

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

const nameOf = (s: ImportedStudentRecord) => [s.studentId, s.name].filter(Boolean).join(' ') || s.sourceFiles[0] || tr('沒有姓名');

/** 沒通過時寫出做到哪裡，比一個符號有用 */
const progressOf = (s: ImportedExerciseSubmission) =>
  s.passed ? '✓' : s.bestStepsTotal > 0 ? `${s.bestStepsPassed}/${s.bestStepsTotal}` : '…';

const Detail: React.FC<{
  student: ImportedStudentRecord;
  sub: ImportedExerciseSubmission;
  title: string;
  /** 放在視窗裡時由視窗負責標題與關閉 */
  onClose?: () => void;
  onToast: (msg: string) => void;
}> = ({ student, sub, title, onClose, onToast }) => {
  const code = sub.stCode.trim() ? sub.stCode : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      onToast(tr('已複製 {0} 的 ST 程式', sub.exerciseId));
    } catch {
      onToast(tr('瀏覽器不允許複製，請直接選取程式碼'));
    }
  };
  return (
    <>
      {onClose && (
        <header>
          <h3>
            <b>{sub.exerciseId}</b> {title}
          </h3>
          <button type="button" className="tc-close" aria-label={tr('關閉')} onClick={onClose}>
            <CloseIcon size={18} />
          </button>
        </header>
      )}
      <dl>
        <div>
          <dt>{tr('學生')}</dt>
          <dd>{[nameOf(student), student.className].filter(Boolean).join(tr('，'))}</dd>
        </div>
        <div>
          <dt>{tr('結果')}</dt>
          <dd>
            <span className={`pill ${sub.passed ? 'ok' : 'wn'}`}>{sub.passed ? tr('已通過') : tr('進行中')}</span>
            {sub.bestStepsTotal > 0 && tr(' 最佳 {0} / {1} 個情境', sub.bestStepsPassed, sub.bestStepsTotal)}
            {sub.attempts > 0 && tr('，測試 {0} 次', sub.attempts)}
          </dd>
        </div>
        <div>
          <dt>{tr('作答')}</dt>
          <dd>
            {sub.authorMode === 'LD' ? tr('階梯圖') : 'ST'}
            {sub.bestCoveragePercent !== null && tr('，程式覆蓋 {0}%', sub.bestCoveragePercent)}
          </dd>
        </div>
        <div>
          <dt>{tr('時間')}</dt>
          <dd>{formatReportTimestamp(sub.submittedAt)}</dd>
        </div>
        <div>
          <dt>{tr('檔案')}</dt>
          <dd>{sub.sourceFile}</dd>
        </div>
      </dl>
      {code ? (
        <>
          <div className="tc-inline">
            <button type="button" className="btn-plain" onClick={copy}>
              {tr('複製 ST')}
            </button>
            <button
              type="button"
              className="btn-plain"
              onClick={() => {
                const file = `${sanitizeFileSlug(student.studentId || student.name, 'student')}-${sub.exerciseId.toLowerCase()}.st`;
                downloadText(file, code, 'text/plain');
                onToast(tr('已下載 {0}', file));
              }}
            >
              {tr('下載 .st')}
            </button>
          </div>
          <pre tabIndex={0} aria-label={tr('ST 程式')}>
            {code}
          </pre>
        </>
      ) : (
        <p className="hm-note">{sub.ldIr ? tr('這個檔案只有階梯圖資料，沒有 ST 程式。') : tr('這個檔案裡沒有程式。')}</p>
      )}
    </>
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
        errors.push(tr('{0}：讀取失敗', file.name));
      }
    }
    const skipped = errors.length > 0 ? tr('略過 {0} 個檔案：{1}', errors.length, errors.join(tr('；'))) : '';
    if (incoming.length === 0) {
      setNote(skipped);
      onToast(tr('沒有匯入任何檔案，請選 .plcedu.json 或 .plcedu-portfolio.json'));
      return;
    }
    const merged = mergeImportedSubmissions(submissions, incoming);
    onSubmissions(merged);
    setNote([tr('匯入 {0} 個檔案，目前共 {1} 位學生。', incoming.length, merged.length), skipped].filter(Boolean).join(gap()));
    onToast(tr('已匯入 {0} 個檔案', incoming.length));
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
        aria-label={tr('{0}，{1}，{2}', nameOf(s), id, sub.passed ? tr('已通過') : tr('進行中 {0}', progressOf(sub)))}
        onClick={() => setPicked({ student: s.studentKey, exercise: id })}
      >
        {view === 'phone' && <b>{id}</b>}
        {progressOf(sub)}
      </button>
    );
  };

  const importButton = (
    <FileButton accept=".json" multiple className="tc-primary" onFiles={(f) => void importFiles(f)}>
      {tr('匯入繳交檔')}
    </FileButton>
  );
  const detail = pickedStudent && pickedSub && (
    <Detail
      student={pickedStudent}
      sub={pickedSub}
      title={titles.get(pickedSub.exerciseId) || ''}
      onClose={view === 'wide' ? () => setPicked(null) : undefined}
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
          <h2 id="tc-records">{tr('學生紀錄')}</h2>
          <p>
            {submissions.length === 0
              ? tr('把學生交來的檔案一次匯入，就能看到每個人每一題的結果和程式。')
              : tr('{0} 位學生，{1} 個檔案。平均每人通過 {2} 題，表中題目通過 {3}%。', matrix.stats.studentCount, matrix.stats.fileCount, matrix.stats.avgPassedPerStudent, matrix.stats.completionPercent)}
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
                onToast(q ? tr('已下載目前列出的 {0} 位學生', students.length) : tr('已下載紀錄表'));
              }}
            >
              {tr('下載紀錄表')}
            </button>
            <ConfirmButton
              confirm={tr('確定清除 {0} 位', submissions.length)}
              onConfirm={() => {
                onSubmissions([]);
                setPicked(null);
                setNote('');
                onToast(tr('已清除學生紀錄'));
              }}
            >
              {tr('清除紀錄')}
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
          <h3>{tr('還沒有學生紀錄')}</h3>
          <p>
            {tr('請學生在題庫首頁最下方的「學習紀錄」按「匯出歷程檔」，或在題目的「⋯」選單按「下載備份檔」，把檔案交給你。')}
            {gap()}
            {view === 'phone' ? tr('可以一次選很多個。') : tr('可以一次選很多個，也可以直接拖進這個畫面。')}
          </p>
          <div className="tc-inline">{importButton}</div>
        </div>
      ) : (
        <>
          <div className="tc-tools tc-filter">
            <Segments
              label={tr('顯示哪些題目')}
              value={scope}
              options={[
                ['submitted', tr('有人交的題目')],
                ['open', tr('目前開放的題目')],
              ]}
              onChange={setScope}
            />
            <label className="hm-search">
              <SearchIcon size={18} />
              <span className="sr-only">{tr('搜尋學生')}</span>
              <input type="search" value={query} placeholder={tr('學號、姓名或班級')} onChange={(e) => onQuery(e.target.value)} />
            </label>
          </div>

          {students.length === 0 ? (
            <p className="hm-note">{tr('沒有符合的學生。')}</p>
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
                        {tr('通過')} {done} / {ids.length}
                      </em>
                      <small>
                        {s.className || tr('沒有班級')}{tr('，')}{s.sourceFiles.length} {tr('個檔案')}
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
                <div className="tc-matrix" tabIndex={0} role="region" aria-label={tr('學生與題目對照表，可左右捲動')}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{tr('學生')}</th>
                        <th scope="col">{tr('通過')}</th>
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
                              {s.className || tr('沒有班級')}{tr('，')}{s.sourceFiles.length} {tr('個檔案')}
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
                <p className="tc-legend">{tr('✓ 已通過。數字是還沒通過時，做到第幾個情境。點一格看程式。')}</p>
              </div>
              {view === 'wide' && detail && <aside className="tc-detail" aria-label={tr('繳交內容')}>{detail}</aside>}
            </div>
          )}
          {view !== 'wide' && detail && (
            <Dialog
              title={`${pickedSub!.exerciseId} ${titles.get(pickedSub!.exerciseId) || ''}`}
              className="tc-dlg"
              onClose={() => setPicked(null)}
            >
              <div className="tc-detail">{detail}</div>
            </Dialog>
          )}
        </>
      )}
    </section>
  );
};
