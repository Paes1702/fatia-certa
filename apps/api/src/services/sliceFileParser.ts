import AdmZip from 'adm-zip';

export interface ParsedFilamentUsage {
  materialGuess?: string;
  colorGuess?: string;
  grams: number;
}

export interface ParsedSliceFile {
  filamentUsages: ParsedFilamentUsage[];
  printTimeMinutes: number;
}

export function parseSliceFile(buffer: Buffer, filename: string): ParsedSliceFile {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.3mf')) return parse3mf(buffer);
  if (lower.endsWith('.gcode')) return parseGcode(buffer);
  throw new Error('Formato de arquivo não suportado — use .3mf ou .gcode');
}

function parse3mf(buffer: Buffer): ParsedSliceFile {
  const zip = new AdmZip(buffer);
  const entry = zip.getEntry('Metadata/slice_info.config');
  if (!entry) throw new Error('Arquivo .3mf não contém Metadata/slice_info.config');
  const xml = entry.getData().toString('utf-8');

  const predictionMatch = xml.match(/<metadata\s+key="prediction"\s+value="(\d+(?:\.\d+)?)"/);
  const printTimeMinutes = predictionMatch ? Math.round(Number(predictionMatch[1]) / 60) : 0;

  const filamentUsages: ParsedFilamentUsage[] = [];
  const tags = xml.match(/<filament\b[^>]*\/>/g) ?? [];
  for (const tag of tags) {
    const typeMatch = tag.match(/\btype="([^"]*)"/);
    const colorMatch = tag.match(/\bcolor="([^"]*)"/);
    const usedGMatch = tag.match(/\bused_g="([^"]*)"/);
    if (!usedGMatch) continue;
    filamentUsages.push({
      materialGuess: typeMatch?.[1],
      colorGuess: colorMatch?.[1],
      grams: Number(usedGMatch[1]),
    });
  }

  if (filamentUsages.length === 0) throw new Error('Nenhum uso de filamento encontrado no .3mf');
  if (filamentUsages.some((u) => Number.isNaN(u.grams))) {
    throw new Error('Valor de consumo de filamento inválido no arquivo');
  }
  return { filamentUsages, printTimeMinutes };
}

function parseGcode(buffer: Buffer): ParsedSliceFile {
  const header = buffer.subarray(0, 2000).toString('utf-8');

  // Bambu Studio / família PrusaSlicer emitem o cabeçalho com "=" como separador
  // (ex.: "; filament used [g] = 12.50"), não ":" — mas o formato antigo com ":" também
  // é aceito, para compatibilidade com cabeçalhos de outras fontes/fatiadores.
  const timeMatch = header.match(/;\s*(?:model printing time|total estimated time)[^:=]*[:=]\s*([^\n;]+)/i);
  const printTimeMinutes = timeMatch ? parseDurationToMinutes(timeMatch[1]) : 0;

  const usedGMatch = header.match(/;\s*filament used \[g\]\s*[:=]\s*([^\n]+)/i);
  const typesMatch = header.match(/;\s*filament_type\s*=\s*([^\n]+)/i);
  const colorsMatch = header.match(/;\s*filament_colour\s*=\s*([^\n]+)/i);

  if (!usedGMatch) {
    throw new Error('Não foi possível extrair consumo de filamento do cabeçalho do .gcode');
  }

  const grams = usedGMatch[1].split(',').map((v) => Number(v.trim()));
  const types = typesMatch ? typesMatch[1].split(';').map((v) => v.trim()) : [];
  const colors = colorsMatch ? colorsMatch[1].split(';').map((v) => v.trim()) : [];

  if (grams.some((g) => Number.isNaN(g))) {
    throw new Error('Valor de consumo de filamento inválido no arquivo');
  }

  const filamentUsages: ParsedFilamentUsage[] = grams.map((g, i) => ({
    materialGuess: types[i],
    colorGuess: colors[i],
    grams: g,
  }));

  return { filamentUsages, printTimeMinutes };
}

function parseDurationToMinutes(text: string): number {
  const hoursMatch = text.match(/(\d+)h/);
  const minutesMatch = text.match(/(\d+)m/);
  const hours = hoursMatch ? Number(hoursMatch[1]) : 0;
  const minutes = minutesMatch ? Number(minutesMatch[1]) : 0;
  return hours * 60 + minutes;
}
