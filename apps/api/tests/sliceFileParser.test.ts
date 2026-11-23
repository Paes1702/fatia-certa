import AdmZip from 'adm-zip';
import { parseSliceFile } from '../src/services/sliceFileParser';

const sampleSliceInfoXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="3045"/>
    <filament id="1" type="PLA" color="#FFFFFFFF" used_m="3.5" used_g="12.50"/>
    <filament id="2" type="PLA" color="#000000FF" used_m="1.2" used_g="4.30"/>
  </plate>
</config>`;

function build3mfBuffer(xml: string): Buffer {
  const zip = new AdmZip();
  zip.addFile('Metadata/slice_info.config', Buffer.from(xml, 'utf-8'));
  return zip.toBuffer();
}

describe('parseSliceFile - .3mf', () => {
  it('extrai gramas por cor e tempo estimado em minutos a partir de slice_info.config', () => {
    const buffer = build3mfBuffer(sampleSliceInfoXml);
    const result = parseSliceFile(buffer, 'peca.3mf');
    expect(result.printTimeMinutes).toBe(51);
    expect(result.filamentUsages).toEqual([
      { materialGuess: 'PLA', colorGuess: '#FFFFFFFF', grams: 12.5 },
      { materialGuess: 'PLA', colorGuess: '#000000FF', grams: 4.3 },
    ]);
  });

  it('lança erro quando o .3mf não tem Metadata/slice_info.config', () => {
    const zip = new AdmZip();
    zip.addFile('Metadata/outro.config', Buffer.from('x'));
    expect(() => parseSliceFile(zip.toBuffer(), 'peca.3mf')).toThrow('slice_info.config');
  });

  it('lança erro claro quando used_g é um valor malformado (NaN), em vez de deixar passar e quebrar depois no Mongoose', () => {
    const xmlWithBadGrams = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="prediction" value="3045"/>
    <filament id="1" type="PLA" color="#FFFFFFFF" used_m="3.5" used_g="não-é-um-número"/>
  </plate>
</config>`;
    const buffer = build3mfBuffer(xmlWithBadGrams);
    expect(() => parseSliceFile(buffer, 'peca.3mf')).toThrow('Valor de consumo de filamento inválido');
  });
});

// Bambu Studio / família PrusaSlicer emitem o cabeçalho real com "=" como separador,
// não ":". O fixture anterior usava ":" especificamente porque era isso que o regex
// (incorreto) exigia — ou seja, não provava nada sobre entrada do mundo real.
const sampleGcodeHeader = `; HEADER_BLOCK_START
; BambuStudio 01.09.00.65
; model printing time = 1h 45m 23s
; filament used [g] = 12.50, 4.30
; filament_type = PLA;PLA
; filament_colour = #FFFFFFFF;#000000FF
; HEADER_BLOCK_END
`;

const sampleGcodeHeaderColonForm = `; HEADER_BLOCK_START
; model printing time: 1h 45m 23s
; filament used [g] : 12.50, 4.30
; filament_type = PLA;PLA
; filament_colour = #FFFFFFFF;#000000FF
; HEADER_BLOCK_END
`;

describe('parseSliceFile - .gcode (fallback)', () => {
  it('extrai gramas por cor e tempo estimado do cabeçalho de comentários (separador "=", formato real do Bambu Studio)', () => {
    const buffer = Buffer.from(sampleGcodeHeader, 'utf-8');
    const result = parseSliceFile(buffer, 'peca.gcode');
    expect(result.printTimeMinutes).toBe(105);
    expect(result.filamentUsages).toEqual([
      { materialGuess: 'PLA', colorGuess: '#FFFFFFFF', grams: 12.5 },
      { materialGuess: 'PLA', colorGuess: '#000000FF', grams: 4.3 },
    ]);
  });

  it('também aceita o separador ":" (compatibilidade retroativa)', () => {
    const buffer = Buffer.from(sampleGcodeHeaderColonForm, 'utf-8');
    const result = parseSliceFile(buffer, 'peca.gcode');
    expect(result.printTimeMinutes).toBe(105);
    expect(result.filamentUsages).toEqual([
      { materialGuess: 'PLA', colorGuess: '#FFFFFFFF', grams: 12.5 },
      { materialGuess: 'PLA', colorGuess: '#000000FF', grams: 4.3 },
    ]);
  });

  it('lança erro quando não encontra consumo de filamento no cabeçalho', () => {
    const buffer = Buffer.from('; sem dados relevantes\n', 'utf-8');
    expect(() => parseSliceFile(buffer, 'peca.gcode')).toThrow();
  });

  it('lança erro claro quando o consumo extraído é malformado (NaN)', () => {
    const badHeader = `; filament used [g] = abc, 4.30\n`;
    const buffer = Buffer.from(badHeader, 'utf-8');
    expect(() => parseSliceFile(buffer, 'peca.gcode')).toThrow('Valor de consumo de filamento inválido');
  });
});

describe('parseSliceFile - extensão não suportada', () => {
  it('lança erro para extensões desconhecidas', () => {
    expect(() => parseSliceFile(Buffer.from('x'), 'peca.stl')).toThrow('não suportado');
  });
});
