import { createJobTracker } from '../src/integrations/bambuMqtt/jobTracker';
import { ParsedReport } from '../src/integrations/bambuMqtt/reportParser';

function report(partial: Partial<ParsedReport>): ParsedReport {
  return { gcodeState: 'IDLE', percent: null, remainingMinutes: null, fileName: null, trays: [], ...partial };
}

describe('jobTracker', () => {
  it('não cria job ao receber apenas RUNNING, sem transição de volta para FINISH/FAILED', async () => {
    const tracker = createJobTracker({ getAmsTraySlots: async () => [], getReferenceSpool: async () => null });
    const result = await tracker.handleReport(
      report({ gcodeState: 'RUNNING', fileName: 'peca.gcode', trays: [{ slotIndex: 0, remain: 80 }] })
    );
    expect(result).toBeNull();
  });

  it('cria um draft com gramas inferidas ao transitar RUNNING -> FINISH', async () => {
    const tracker = createJobTracker({
      getAmsTraySlots: async () => [{ slotIndex: 0, filamentTypeId: 'tipo-1' }],
      getReferenceSpool: async () => ({ weightBoughtG: 1000 }),
    });

    await tracker.handleReport(
      report({ gcodeState: 'RUNNING', fileName: 'peca.gcode', trays: [{ slotIndex: 0, remain: 80 }] }),
      new Date('2026-11-23T10:00:00Z')
    );
    const draft = await tracker.handleReport(
      report({ gcodeState: 'FINISH', trays: [{ slotIndex: 0, remain: 65 }] }),
      new Date('2026-11-23T11:30:00Z')
    );

    expect(draft).toEqual({
      actualPrintTimeMinutes: 90,
      success: true,
      failureReason: undefined,
      sourceFileName: 'peca.gcode',
      inferredFilamentUsages: [{ filamentTypeId: 'tipo-1', grams: 150 }],
      inferenceUncertain: false,
    });
  });

  it('marca inferenceUncertain e omite o slot quando ele não tem filamento mapeado', async () => {
    const tracker = createJobTracker({
      getAmsTraySlots: async () => [{ slotIndex: 0, filamentTypeId: null }],
      getReferenceSpool: async () => null,
    });

    await tracker.handleReport(report({ gcodeState: 'RUNNING', trays: [{ slotIndex: 0, remain: 80 }] }), new Date('2026-11-23T10:00:00Z'));
    const draft = await tracker.handleReport(
      report({ gcodeState: 'FINISH', trays: [{ slotIndex: 0, remain: 65 }] }),
      new Date('2026-11-23T10:30:00Z')
    );

    expect(draft?.inferenceUncertain).toBe(true);
    expect(draft?.inferredFilamentUsages).toEqual([]);
  });

  it('marca inferenceUncertain quando não há FilamentSpool de referência com estoque', async () => {
    const tracker = createJobTracker({
      getAmsTraySlots: async () => [{ slotIndex: 0, filamentTypeId: 'tipo-1' }],
      getReferenceSpool: async () => null,
    });

    await tracker.handleReport(report({ gcodeState: 'RUNNING', trays: [{ slotIndex: 0, remain: 80 }] }), new Date('2026-11-23T10:00:00Z'));
    const draft = await tracker.handleReport(
      report({ gcodeState: 'FINISH', trays: [{ slotIndex: 0, remain: 65 }] }),
      new Date('2026-11-23T10:30:00Z')
    );

    expect(draft?.inferenceUncertain).toBe(true);
    expect(draft?.inferredFilamentUsages).toEqual([]);
  });

  it('marca success:false e failureReason "mqtt" ao transitar RUNNING -> FAILED', async () => {
    const tracker = createJobTracker({ getAmsTraySlots: async () => [], getReferenceSpool: async () => null });
    await tracker.handleReport(report({ gcodeState: 'RUNNING' }), new Date('2026-11-23T10:00:00Z'));
    const draft = await tracker.handleReport(report({ gcodeState: 'FAILED' }), new Date('2026-11-23T10:05:00Z'));
    expect(draft?.success).toBe(false);
    expect(draft?.failureReason).toBe('mqtt');
  });

  it('ignora FINISH/FAILED sem um job aberto correspondente (ex.: reinício no meio da impressão)', async () => {
    const tracker = createJobTracker({ getAmsTraySlots: async () => [], getReferenceSpool: async () => null });
    const draft = await tracker.handleReport(report({ gcodeState: 'FINISH' }));
    expect(draft).toBeNull();
  });

  it('preserva o job aberto ao transitar de PAUSE para RUNNING (não reinicia)', async () => {
    const tracker = createJobTracker({
      getAmsTraySlots: async () => [{ slotIndex: 0, filamentTypeId: 'tipo-1' }],
      getReferenceSpool: async () => ({ weightBoughtG: 1000 }),
    });

    // Inicia impressão em 10:00 com remain=80
    await tracker.handleReport(
      report({ gcodeState: 'RUNNING', fileName: 'peca.gcode', trays: [{ slotIndex: 0, remain: 80 }] }),
      new Date('2026-11-23T10:00:00Z')
    );

    // Pausa em 10:05 (remain permanece em 80, nenhum filamento consumido durante pausa)
    await tracker.handleReport(
      report({ gcodeState: 'PAUSE', trays: [{ slotIndex: 0, remain: 80 }] }),
      new Date('2026-11-23T10:05:00Z')
    );

    // Retoma em 10:10 (remain ainda 80)
    await tracker.handleReport(
      report({ gcodeState: 'RUNNING', trays: [{ slotIndex: 0, remain: 80 }] }),
      new Date('2026-11-23T10:10:00Z')
    );

    // Termina em 11:30 com remain=65
    const draft = await tracker.handleReport(
      report({ gcodeState: 'FINISH', trays: [{ slotIndex: 0, remain: 65 }] }),
      new Date('2026-11-23T11:30:00Z')
    );

    // Deve medir do início original (10:00), não da retomada (10:10): 90 minutos
    expect(draft?.actualPrintTimeMinutes).toBe(90);
    // Deve contar o filamento consumido desde o início original: 80 - 65 = 15% = 150g
    expect(draft?.inferredFilamentUsages).toEqual([{ filamentTypeId: 'tipo-1', grams: 150 }]);
    expect(draft?.inferenceUncertain).toBe(false);
  });

  it('marca inferenceUncertain e omite o slot quando weightBoughtG é inválido (zero ou negativo)', async () => {
    const tracker = createJobTracker({
      getAmsTraySlots: async () => [{ slotIndex: 0, filamentTypeId: 'tipo-1' }],
      getReferenceSpool: async () => ({ weightBoughtG: 0 }), // weightBoughtG inválido (zero)
    });

    await tracker.handleReport(
      report({ gcodeState: 'RUNNING', trays: [{ slotIndex: 0, remain: 80 }] }),
      new Date('2026-11-23T10:00:00Z')
    );
    const draft = await tracker.handleReport(
      report({ gcodeState: 'FINISH', trays: [{ slotIndex: 0, remain: 65 }] }),
      new Date('2026-11-23T10:30:00Z')
    );

    expect(draft?.inferenceUncertain).toBe(true);
    expect(draft?.inferredFilamentUsages).toEqual([]);
  });
});
