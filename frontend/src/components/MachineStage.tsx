import React from 'react';
import type { ExercisePack, LdIr } from '../types/plc';
import type { PlcSim } from '../hooks/usePlcSim';
import { rigFor } from '../iso/rigs';
import type { StageStatus } from '../iso/machine';
import { IsoStage } from './IsoStage';
import { TwinScene } from './TwinScenes';

interface Props {
  exercise: ExercisePack | null;
  ldIr: LdIr;
  sim: PlcSim;
  covered?: boolean;
  enginePhase: string;
  engineMsg: string;
  onRestartEngine: () => void;
}

export const MachineStage: React.FC<Props> = ({ exercise, ldIr, sim, covered = false, enginePhase, engineMsg, onRestartEngine }) => {
  const rig = rigFor(exercise?.exercise_id);

  let status: StageStatus | null = null;
  if (sim.error) {
    status = { text: sim.loaded ? '程式有錯誤，機台仍執行上一版' : '程式還不能執行，請查看診斷', tone: 'warn' };
  } else if (sim.state) {
    if (rig && sim.frame) status = rig.machine.status(sim.frame.next, sim.state.vars);
    if (!sim.running) status = { text: status ? `已暫停：${status.text}` : '已暫停', tone: status?.tone ?? 'off' };
  }

  return (
    <section className="ws-stage" aria-label="機台實景">
      {covered ? null : rig ? (
        <IsoStage key={exercise?.exercise_id} rig={rig} frame={sim.frame} />
      ) : sim.state ? (
        <div className="ws-twin">
          <TwinScene
            exercise={exercise}
            ldIr={ldIr}
            simState={sim.state}
            schema={sim.schema}
            pendingInputs={sim.inputs}
            onSetInput={sim.setInput}
            hideBoolPills
          />
        </div>
      ) : null}

      <p className={`ws-status ${status?.tone ?? 'off'}`} role="status" hidden={!status}>
        <i aria-hidden="true" />
        {status?.text}
      </p>

      {enginePhase !== 'ready' && (
        <div className={`ws-engine ${enginePhase === 'error' ? 'error' : ''}`} role={enginePhase === 'error' ? 'alert' : 'status'}>
          <strong>{enginePhase === 'error' ? '模擬引擎停下來了' : '模擬引擎準備中'}</strong>
          <span>{engineMsg}</span>
          {enginePhase === 'error' && (
            <button type="button" onClick={onRestartEngine}>
              重新啟動引擎
            </button>
          )}
        </div>
      )}
    </section>
  );
};
