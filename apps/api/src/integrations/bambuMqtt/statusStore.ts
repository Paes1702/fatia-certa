export interface PrinterStatus {
  connected: boolean;
  gcodeState?: string;
  percent?: number;
  remainingMinutes?: number;
  currentFileName?: string;
}

let current: PrinterStatus = { connected: false };

export function getStatus(): PrinterStatus {
  return current;
}

export function setStatus(status: PrinterStatus): void {
  current = status;
}
