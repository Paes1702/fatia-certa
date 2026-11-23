import { ParsedReport } from './reportParser';

export interface AmsTraySlotMapping {
  slotIndex: number;
  filamentTypeId: string | null;
}

export interface ReferenceSpool {
  weightBoughtG: number;
}

export interface JobTrackerDeps {
  getAmsTraySlots: () => Promise<AmsTraySlotMapping[]>;
  getReferenceSpool: (filamentTypeId: string) => Promise<ReferenceSpool | null>;
}

export interface InferredUsage {
  filamentTypeId: string | null;
  grams: number;
}

export interface PrintJobDraft {
  actualPrintTimeMinutes: number;
  success: boolean;
  failureReason?: string;
  sourceFileName: string | null;
  inferredFilamentUsages: InferredUsage[];
  inferenceUncertain: boolean;
}

interface OpenJob {
  startedAt: number;
  fileName: string | null;
  trayRemainStart: Record<number, number>;
}

export function createJobTracker(deps: JobTrackerDeps) {
  let openJob: OpenJob | null = null;
  let lastState: string | null = null;

  return {
    async handleReport(report: ParsedReport, now: Date = new Date()): Promise<PrintJobDraft | null> {
      const previousState = lastState;
      lastState = report.gcodeState;

      // Only start a new job from terminal states (IDLE, FINISH, FAILED) or no prior state.
      // Do NOT reset on resume from PAUSE — PAUSE should preserve the already-open job.
      const isTerminalState = previousState === null || previousState === 'IDLE' || previousState === 'FINISH' || previousState === 'FAILED';
      if (report.gcodeState === 'RUNNING' && isTerminalState) {
        const trayRemainStart: Record<number, number> = {};
        for (const tray of report.trays) trayRemainStart[tray.slotIndex] = tray.remain;
        openJob = { startedAt: now.getTime(), fileName: report.fileName, trayRemainStart };
        return null;
      }

      if ((report.gcodeState === 'FINISH' || report.gcodeState === 'FAILED') && openJob) {
        const job = openJob;
        openJob = null;

        const actualPrintTimeMinutes = Math.max(0, Math.round((now.getTime() - job.startedAt) / 60000));
        const amsTraySlots = await deps.getAmsTraySlots();
        const mappingBySlot = new Map(amsTraySlots.map((s) => [s.slotIndex, s.filamentTypeId]));

        const inferredFilamentUsages: InferredUsage[] = [];
        let inferenceUncertain = false;

        for (const tray of report.trays) {
          const remainStart = job.trayRemainStart[tray.slotIndex];
          const filamentTypeId = mappingBySlot.get(tray.slotIndex) ?? null;

          if (remainStart === undefined || remainStart < 0 || tray.remain < 0 || !filamentTypeId) {
            inferenceUncertain = true;
            continue;
          }

          const referenceSpool = await deps.getReferenceSpool(filamentTypeId);
          if (!referenceSpool || !Number.isFinite(referenceSpool.weightBoughtG) || referenceSpool.weightBoughtG <= 0) {
            inferenceUncertain = true;
            continue;
          }

          const deltaPercent = remainStart - tray.remain;
          if (deltaPercent <= 0) {
            inferenceUncertain = true;
            continue;
          }

          inferredFilamentUsages.push({ filamentTypeId, grams: (deltaPercent / 100) * referenceSpool.weightBoughtG });
        }

        return {
          actualPrintTimeMinutes,
          success: report.gcodeState === 'FINISH',
          failureReason: report.gcodeState === 'FAILED' ? 'mqtt' : undefined,
          sourceFileName: job.fileName,
          inferredFilamentUsages,
          inferenceUncertain,
        };
      }

      return null;
    },
  };
}
