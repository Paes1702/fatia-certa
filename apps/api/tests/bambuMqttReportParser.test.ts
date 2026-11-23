import { parseReport } from '../src/integrations/bambuMqtt/reportParser';

describe('parseReport', () => {
  it('interpreta um report válido com estado RUNNING e trays do AMS', () => {
    const raw = {
      print: {
        gcode_state: 'RUNNING',
        mc_percent: 42,
        mc_remaining_time: 37,
        subtask_name: 'peca.gcode',
        ams: { ams: [{ tray: [{ remain: 80 }, { remain: 55 }] }] },
      },
    };
    const result = parseReport(raw);
    expect(result).toEqual({
      gcodeState: 'RUNNING',
      percent: 42,
      remainingMinutes: 37,
      fileName: 'peca.gcode',
      trays: [
        { slotIndex: 0, remain: 80 },
        { slotIndex: 1, remain: 55 },
      ],
    });
  });

  it('usa gcode_file quando subtask_name não está presente', () => {
    const result = parseReport({ print: { gcode_state: 'IDLE', gcode_file: 'outro.gcode' } });
    expect(result?.fileName).toBe('outro.gcode');
  });

  it('retorna null para payload sem print.gcode_state reconhecido', () => {
    expect(parseReport({ print: {} })).toBeNull();
    expect(parseReport({ print: { gcode_state: 'UNKNOWN_STATE' } })).toBeNull();
  });

  it('retorna null para payload que não é um objeto com print', () => {
    expect(parseReport('não é json')).toBeNull();
    expect(parseReport(null)).toBeNull();
    expect(parseReport({})).toBeNull();
  });

  it('trata remain ausente como -1 (desconhecido) e soma slots de múltiplas unidades de AMS', () => {
    const raw = {
      print: {
        gcode_state: 'FINISH',
        ams: { ams: [{ tray: [{}] }, { tray: [{ remain: 90 }] }] },
      },
    };
    const result = parseReport(raw);
    expect(result?.trays).toEqual([
      { slotIndex: 0, remain: -1 },
      { slotIndex: 1, remain: 90 },
    ]);
  });

  it('retorna percent/remainingMinutes/fileName como null quando ausentes', () => {
    const result = parseReport({ print: { gcode_state: 'PAUSE' } });
    expect(result).toEqual({ gcodeState: 'PAUSE', percent: null, remainingMinutes: null, fileName: null, trays: [] });
  });

  it('ignora entradas null em ams.ams[] sem lancar erro', () => {
    const raw = {
      print: {
        gcode_state: 'RUNNING',
        ams: { ams: [null, { tray: [{ remain: 10 }] }] },
      },
    };
    const result = parseReport(raw);
    expect(result).not.toBeNull();
    expect(result?.trays).toEqual([{ slotIndex: 0, remain: 10 }]);
  });

  it('ignora entradas null em tray[] sem lancar erro, preservando o slotIndex correto da tray seguinte', () => {
    const raw = {
      print: {
        gcode_state: 'RUNNING',
        ams: { ams: [{ tray: [null, { remain: 20 }] }] },
      },
    };
    const result = parseReport(raw);
    expect(result).not.toBeNull();
    // A tray nula ocupa a posição 0 (slot físico real). A tray sobrevivente é a SEGUNDA
    // fisicamente, então deve receber slotIndex: 1, não 0 — ver Finding 3 da revisão final.
    expect(result?.trays).toEqual([{ slotIndex: 1, remain: 20 }]);
  });
});
