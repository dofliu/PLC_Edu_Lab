import React, { useMemo } from 'react';
import type { ExercisePack, LdIr } from '../types/plc';
import type { PlcSim } from '../hooks/usePlcSim';
import { rigFor } from '../iso/rigs';
import type { MotorDrive } from '../iso/scenes';
import type { StageStatus } from '../iso/machine';
import { IsoStage } from './IsoStage';
import { TwinScene } from './TwinScenes';

interface Props {
  exercise: ExercisePack | null;
  ldIr: LdIr;
  sim: PlcSim;
  enginePhase: string;
  engineMsg: string;
  onRestartEngine: () => void;
}

/** B-01 的機台狀態要看得出「該停卻沒停」，學生才知道程式哪裡還沒擋住 */
function motorStatus(d: MotorDrive): StageStatus {
  if (d.motor && d.overload) return { text: '過載了，馬達卻還在轉', tone: 'warn' };
  if (d.motor && d.stop) return { text: '按著停止，馬達卻還在轉', tone: 'warn' };
  if (d.motor && d.fault) return { text: '故障燈亮著，馬達卻還在轉', tone: 'warn' };
  if (d.fault) return { text: d.overload ? '過載跳脫，馬達停止' : '過載已排除，等待復歸', tone: 'warn' };
  return d.motor ? { text: '馬達運轉中', tone: 'on' } : { text: '馬達停止', tone: 'off' };
}

export const MachineStage: React.FC<Props> = ({ exercise, ldIr, sim, enginePhase, engineMsg, onRestartEngine }) => {
  const isMotor = exercise?.exercise_id === 'B-01';
  const rig = rigFor(exercise?.exercise_id);
  const vars = sim.state?.vars;

  const drive = useMemo<MotorDrive>(
    () => ({
      start: Boolean(vars?.start),
      stop: Boolean(vars?.stop),
      overload: Boolean(vars?.overload),
      reset: Boolean(vars?.reset),
      motor: Boolean(vars?.motor),
      fault: Boolean(vars?.fault_lamp),
    }),
    [vars]
  );

  let status: StageStatus | null = null;
  if (sim.error) {
    status = { text: sim.loaded ? '程式有錯誤，機台仍執行上一版' : '程式還不能執行，請查看診斷', tone: 'warn' };
  } else if (sim.state) {
    if (isMotor) status = motorStatus(drive);
    else if (rig && sim.frame) status = rig.machine.status(sim.frame.next, sim.state.vars);
    if (!sim.running) status = { text: status ? `已暫停：${status.text}` : '已暫停', tone: status?.tone ?? 'off' };
  }

  return (
    <section className="ws-stage" aria-label="機台實景">
      {isMotor ? (
        <IsoStage scene="motor" drive={drive} />
      ) : rig ? (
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
