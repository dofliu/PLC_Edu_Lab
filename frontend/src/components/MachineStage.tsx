import React from 'react';
import type { ExercisePack } from '../types/plc';
import type { PlcSim } from '../hooks/usePlcSim';
import { rigFor } from '../iso/rigs';
import type { StageStatus } from '../iso/machine';
import { IsoStage } from './IsoStage';
import { tr } from '../i18n';

interface Props {
  exercise: ExercisePack | null;
  sim: PlcSim;
  /** 題目還在載入：先不畫機台，免得閃過一座不相干的 */
  loading?: boolean;
  covered?: boolean;
  /** 收成一行，只留狀態文字；引擎還沒好的時候照樣攤開，訊息才看得到 */
  folded?: boolean;
  enginePhase: string;
  engineMsg: string;
  onRestartEngine: () => void;
  /** 輸出點位的代表色，和階梯圖的迴路外框同色 */
  colors?: ReadonlyMap<string, string>;
}

export const MachineStage: React.FC<Props> = ({ exercise, sim, loading = false, covered = false, folded = false, enginePhase, engineMsg, onRestartEngine, colors }) => {
  const rig = rigFor(exercise?.exercise_id);
  // 換題的瞬間，掃描迴圈手上可能還是上一題的機台
  const frame = !loading && sim.frame?.machine === rig.machine ? sim.frame : null;

  const slim = folded && enginePhase === 'ready';

  let status: StageStatus | null = null;
  if (sim.error) {
    status = { text: sim.loaded ? tr('程式有錯誤，機台仍執行上一版') : tr('程式還不能執行，請查看診斷'), tone: 'warn' };
  } else if (sim.state) {
    if (frame) status = rig.machine.status(frame.next, sim.state.vars);
    if (!sim.running) status = { text: status ? tr('已暫停：{0}', status.text) : tr('已暫停'), tone: status?.tone ?? 'off' };
  }

  return (
    <section className={`ws-stage ${slim ? 'slim' : ''}`} aria-label={tr('機台實景')}>
      {!covered && !loading && !slim && <IsoStage key={exercise?.exercise_id ?? 'sandbox'} rig={rig} frame={frame} tint={colors} />}

      <p className={`ws-status ${status?.tone ?? 'off'}`} role="status" hidden={!status}>
        <i aria-hidden="true" />
        {status?.text}
      </p>

      {enginePhase !== 'ready' && (
        <div className={`ws-engine ${enginePhase === 'error' ? 'error' : ''}`} role={enginePhase === 'error' ? 'alert' : 'status'}>
          <strong>{enginePhase === 'error' ? tr('模擬引擎停下來了') : tr('模擬引擎準備中')}</strong>
          <span>{engineMsg}</span>
          {enginePhase === 'error' && (
            <button type="button" onClick={onRestartEngine}>
              {tr('重新啟動引擎')}
            </button>
          )}
        </div>
      )}
    </section>
  );
};
