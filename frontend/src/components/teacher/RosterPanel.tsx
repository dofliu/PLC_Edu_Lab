import React, { useMemo, useState } from 'react';
import type { ImportedStudentRecord, RosterStudent } from '../../types/plc';
import {
  buildRosterGradebook,
  buildRosterGradebookCsv,
  buildSampleRosterCsv,
  formatReportTimestamp,
  mergeRosterStudents,
  parseRosterCsv,
  type RosterGradebookRow,
} from '../../utils/portfolio';
import { SearchIcon } from '../Icons';
import { ConfirmButton, FileButton, Segments, dateStamp, downloadText } from './parts';
import { tr } from '../../i18n';

interface Props {
  roster: RosterStudent[];
  submissions: ImportedStudentRecord[];
  /** 目前開放的題目：成績以這些題目計算 */
  exerciseIds: string[];
  onRoster: (next: RosterStudent[]) => void;
  onOpenRecord: (student: ImportedStudentRecord) => void;
  onToast: (msg: string) => void;
}

type Filter = 'all' | 'submitted' | 'missing';
const EMPTY: RosterStudent = { studentId: '', name: '', group: '', note: '' };
const FIELDS = [
  ['studentId', tr('學號'), 'B11201001'],
  ['name', tr('姓名'), tr('王小明')],
  ['group', tr('組別或班級（選填）'), tr('第一組')],
  ['note', tr('備註（選填）'), ''],
] as const;
const STATUS = {
  submitted: [tr('已繳交'), 'ok'],
  missing: [tr('未繳交'), 'er'],
  extra: [tr('不在名單'), 'wn'],
} as const;

const keyOf = (s: { studentId: string; name: string }) => (s.studentId.trim() || s.name.trim()).toLowerCase();

export const RosterPanel: React.FC<Props> = ({ roster, submissions, exerciseIds, onRoster, onOpenRecord, onToast }) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<RosterStudent>(EMPTY);

  const book = useMemo(() => buildRosterGradebook(roster, submissions, exerciseIds), [roster, submissions, exerciseIds]);
  const { stats } = book;
  const q = query.trim().toLowerCase();
  const rows = book.rows.filter(
    (r) =>
      (filter === 'all' || (filter === 'missing') === (r.status === 'missing')) &&
      (!q || `${r.studentId} ${r.name} ${r.group} ${r.note}`.toLowerCase().includes(q))
  );
  const empty = book.rows.length === 0;

  const importCsv = async ([file]: File[]) => {
    const parsed = parseRosterCsv(await file.text());
    if (parsed.length === 0) {
      onToast(tr('這個檔案裡找不到學號或姓名，請參考範例檔的欄位'));
      return;
    }
    const merged = mergeRosterStudents(roster, parsed);
    onRoster(merged);
    onToast(tr('已匯入 {0} 位，名單共 {1} 位', parsed.length, merged.length));
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyOf(draft)) {
      onToast(tr('請至少填學號或姓名'));
      return;
    }
    onRoster(mergeRosterStudents(roster, [draft]));
    onToast(tr('已加入 {0}', draft.studentId.trim() || draft.name.trim()));
    setDraft(EMPTY);
    (e.currentTarget as HTMLFormElement).querySelector('input')?.focus();
  };

  const remove = (row: RosterGradebookRow) => {
    onRoster(roster.filter((s) => keyOf(s) !== keyOf(row)));
    onToast(tr('已從名單移除 {0}', row.studentId || row.name));
  };

  const importButton = (
    <FileButton accept=".csv,.txt" className="tc-primary" onFiles={importCsv}>
      {tr('匯入名單 CSV')}
    </FileButton>
  );
  const sampleButton = (
    <button
      type="button"
      className="btn-plain"
      onClick={() => {
        downloadText('plcedu-roster-sample.csv', buildSampleRosterCsv(), 'text/csv');
        onToast(tr('已下載名單範例檔'));
      }}
    >
      {tr('下載範例檔')}
    </button>
  );
  const addButton = (
    <button type="button" className="btn-plain" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
      {tr('手動加入')}
    </button>
  );

  return (
    <section aria-labelledby="tc-roster">
      <div className="tc-head">
        <div>
          <h2 id="tc-roster">{tr('班級名單')}</h2>
          <p>
            {empty
              ? tr('有了名單，匯入學生的繳交檔後就能看出誰還沒交。')
              : tr('名單 {0} 位，平均完成目前開放題目的 {1}%。', stats.rosterCount, stats.avgCompletionPercent)}
          </p>
        </div>
        {!empty && (
          <div className="tc-tools">
            {importButton}
            {addButton}
            <button
              type="button"
              className="btn-plain"
              onClick={() => {
                downloadText(`plcedu-gradebook-${dateStamp()}.csv`, buildRosterGradebookCsv(roster, submissions, exerciseIds), 'text/csv');
                onToast(tr('已下載成績總表，未繳交的學生也列在裡面'));
              }}
            >
              {tr('下載成績總表')}
            </button>
            {roster.length > 0 && (
              <ConfirmButton
                confirm={tr('確定清空 {0} 位', roster.length)}
                onConfirm={() => {
                  onRoster([]);
                  onToast(tr('已清空班級名單'));
                }}
              >
                {tr('清空名單')}
              </ConfirmButton>
            )}
          </div>
        )}
      </div>

      {empty && (
        <div className="tc-empty">
          <h3>{tr('還沒有名單')}</h3>
          <p>{tr('準備一份 CSV，欄位是學號、姓名、組別、備註，Excel 另存成 CSV 就可以。名單只存在這台電腦。')}</p>
          <div className="tc-inline">
            {importButton}
            {sampleButton}
            {addButton}
          </div>
        </div>
      )}

      {adding && (
        <form className="tc-add" onSubmit={add} aria-label={tr('手動加入學生')}>
          {FIELDS.map(([key, label, sample]) => (
            <label key={key}>
              <span>{label}</span>
              <input value={draft[key] || ''} placeholder={sample} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
            </label>
          ))}
          <button type="submit" className="tc-primary">
            {tr('加入名單')}
          </button>
        </form>
      )}

      {!empty && (
        <>
          <div className="tc-tools tc-filter">
            <Segments
              label={tr('依繳交狀態篩選')}
              value={filter}
              options={[
                ['all', tr('全部 {0}', book.rows.length)],
                ['submitted', tr('已繳交 {0}', stats.submittedCount + stats.extraCount)],
                ['missing', tr('未繳交 {0}', stats.missingCount)],
              ]}
              onChange={setFilter}
            />
            <label className="hm-search">
              <SearchIcon size={18} />
              <span className="sr-only">{tr('搜尋學生')}</span>
              <input type="search" value={query} placeholder={tr('學號、姓名或組別')} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>

          {rows.length === 0 ? (
            <p className="hm-note">{filter === 'missing' && !q ? tr('全班都交了。') : tr('沒有符合的學生。')}</p>
          ) : (
            <table className="tc-roster">
              <thead>
                <tr>
                  <th scope="col">{tr('學號')}</th>
                  <th scope="col">{tr('姓名')}</th>
                  <th scope="col">{tr('組別')}</th>
                  <th scope="col">{tr('狀態')}</th>
                  <th scope="col">{tr('通過題數')}</th>
                  <th scope="col">{tr('最後繳交')}</th>
                  <th scope="col">{tr('備註')}</th>
                  <th scope="col">
                    <span className="sr-only">{tr('操作')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const [text, tone] = STATUS[r.status];
                  return (
                    <tr key={r.rowKey} className={r.status}>
                      <td className="id">{r.studentId || tr('沒有學號')}</td>
                      <td className="name">{r.name || tr('沒有姓名')}</td>
                      <td className="group">{r.group}</td>
                      <td className="state">
                        <span className={`pill ${tone}`}>{text}</span>
                      </td>
                      <td className="done">
                        {r.status !== 'missing' && (
                          <>
                            <i style={{ '--p': `${r.completionPercent}%` } as React.CSSProperties} aria-hidden="true" />
                            {r.passedCount} / {r.totalExercises}
                          </>
                        )}
                      </td>
                      <td className="when">{r.lastSubmittedAt && formatReportTimestamp(r.lastSubmittedAt)}</td>
                      <td className="memo">{r.status === 'extra' ? '' : r.note}</td>
                      <td className="acts">
                        {r.matchedRecord && (
                          <button type="button" className="tc-quiet" onClick={() => onOpenRecord(r.matchedRecord!)}>
                            {tr('看紀錄')}
                          </button>
                        )}
                        {r.status !== 'extra' && (
                          <ConfirmButton
                            className="tc-quiet"
                            confirm={tr('確定移除')}
                            label={tr('移除 {0}', r.studentId || r.name)}
                            onConfirm={() => remove(r)}
                          >
                            {tr('移除')}
                          </ConfirmButton>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
};
