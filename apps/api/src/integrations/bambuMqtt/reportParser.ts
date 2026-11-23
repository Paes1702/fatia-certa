export type GcodeState = 'IDLE' | 'RUNNING' | 'PAUSE' | 'FINISH' | 'FAILED';

export interface ParsedTray {
  slotIndex: number;
  remain: number;
}

export interface ParsedReport {
  gcodeState: GcodeState;
  percent: number | null;
  remainingMinutes: number | null;
  fileName: string | null;
  trays: ParsedTray[];
}

const VALID_STATES: GcodeState[] = ['IDLE', 'RUNNING', 'PAUSE', 'FINISH', 'FAILED'];

export function parseReport(raw: unknown): ParsedReport | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const print = (raw as Record<string, unknown>).print;
  if (typeof print !== 'object' || print === null) return null;
  const p = print as Record<string, unknown>;

  const gcodeState =
    typeof p.gcode_state === 'string' && VALID_STATES.includes(p.gcode_state as GcodeState)
      ? (p.gcode_state as GcodeState)
      : null;
  if (!gcodeState) return null;

  const percent = typeof p.mc_percent === 'number' ? p.mc_percent : null;
  const remainingMinutes = typeof p.mc_remaining_time === 'number' ? p.mc_remaining_time : null;
  const fileName =
    typeof p.subtask_name === 'string' ? p.subtask_name : typeof p.gcode_file === 'string' ? p.gcode_file : null;

  const trays: ParsedTray[] = [];
  const ams = p.ams as Record<string, unknown> | undefined;
  const amsUnits = Array.isArray(ams?.ams) ? (ams!.ams as Record<string, unknown>[]) : [];
  let slotIndex = 0;
  for (const unit of amsUnits) {
    if (typeof unit !== 'object' || unit === null) continue;
    const unitTrays = Array.isArray(unit.tray) ? (unit.tray as Record<string, unknown>[]) : [];
    for (const tray of unitTrays) {
      if (typeof tray !== 'object' || tray === null) continue;
      const remain = typeof tray.remain === 'number' ? tray.remain : -1;
      trays.push({ slotIndex, remain });
      slotIndex += 1;
    }
  }

  return { gcodeState, percent, remainingMinutes, fileName, trays };
}
