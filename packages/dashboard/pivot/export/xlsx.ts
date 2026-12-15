/**
 * A small .xlsx writer: one sheet with merged cells, frozen panes, column widths and a handful of
 * styles. It exists so the pivot grid can export a real workbook without pulling a spreadsheet
 * library into every app; it is not a general-purpose writer.
 */

export interface SheetStyle {
  bold?: boolean;
  fill?: 'header' | 'total';
  /** Excel number format code, e.g. `#,##0.00`. */
  numberFormat?: string;
  align?: 'left' | 'center' | 'right';
  indent?: number;
  wrap?: boolean;
}

export interface SheetCell {
  value: string | number | null;
  style?: SheetStyle;
}

export interface Sheet {
  name: string;
  rows: Array<Array<SheetCell | undefined>>;
  /** Zero-based, inclusive: [firstRow, firstColumn, lastRow, lastColumn]. */
  merges: Array<[number, number, number, number]>;
  /** Width of each column, in characters. */
  columnWidths: number[];
  frozenRows: number;
  frozenColumns: number;
}

const escapeXml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Control characters are not allowed in XML 1.0.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

export function columnName(index: number): string {
  let name = '';
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) {
    name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  }
  return name;
}

const cellRef = (row: number, column: number) => `${columnName(column)}${row + 1}`;

class StyleBook {
  private readonly keys = new Map<string, number>();
  private readonly styles: SheetStyle[] = [];
  private readonly formats: string[] = [];

  constructor() {
    this.index({});
  }

  index(style: SheetStyle | undefined): number {
    const normalized = style ?? {};
    const key = JSON.stringify([
      normalized.bold ?? false,
      normalized.fill ?? '',
      normalized.numberFormat ?? '',
      normalized.align ?? '',
      normalized.indent ?? 0,
      normalized.wrap ?? false,
    ]);
    let found = this.keys.get(key);
    if (found === undefined) {
      found = this.styles.push(normalized) - 1;
      this.keys.set(key, found);
      if (normalized.numberFormat && !this.formats.includes(normalized.numberFormat)) {
        this.formats.push(normalized.numberFormat);
      }
    }
    return found;
  }

  xml(): string {
    const fills = { '': 0, header: 2, total: 3 } as const;
    const xfs = this.styles
      .map((style) => {
        const numFmt = style.numberFormat ? 164 + this.formats.indexOf(style.numberFormat) : 0;
        const fill = fills[style.fill ?? ''];
        const alignment =
          style.align || style.indent || style.wrap
            ? `<alignment${style.align ? ` horizontal="${style.align}"` : ''}${
                style.indent ? ` indent="${style.indent}"` : ''
              }${style.wrap ? ' wrapText="1"' : ''} vertical="center"/>`
            : '';
        return (
          `<xf numFmtId="${numFmt}" fontId="${style.bold ? 1 : 0}" fillId="${fill}" borderId="1" xfId="0"` +
          `${numFmt ? ' applyNumberFormat="1"' : ''}${style.bold ? ' applyFont="1"' : ''}` +
          `${fill ? ' applyFill="1"' : ''} applyBorder="1"${alignment ? ' applyAlignment="1"' : ''}>` +
          `${alignment}</xf>`
        );
      })
      .join('');
    const numFmts = this.formats.length
      ? `<numFmts count="${this.formats.length}">${this.formats
          .map(
            (code, index) => `<numFmt numFmtId="${164 + index}" formatCode="${escapeXml(code)}"/>`,
          )
          .join('')}</numFmts>`
      : '';
    const side = '<color rgb="FFD9DDE3"/>';
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      numFmts +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFEEF1F5"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF6F7F9"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
      `<border><left style="thin">${side}</left><right style="thin">${side}</right>` +
      `<top style="thin">${side}</top><bottom style="thin">${side}</bottom><diagonal/></border></borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.styles.length}">${xfs}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    );
  }
}

function sheetXml(sheet: Sheet, styles: StyleBook): string {
  const rows = sheet.rows
    .map((row, rowIndex) => {
      const cells = row
        .map((cell, columnIndex) => {
          if (!cell) return '';
          const ref = cellRef(rowIndex, columnIndex);
          const style = styles.index(cell.style);
          if (cell.value === null || cell.value === '') return `<c r="${ref}" s="${style}"/>`;
          if (typeof cell.value === 'number') {
            return Number.isFinite(cell.value)
              ? `<c r="${ref}" s="${style}"><v>${cell.value}</v></c>`
              : `<c r="${ref}" s="${style}"/>`;
          }
          return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
            cell.value,
          )}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join('');
  const cols = sheet.columnWidths.length
    ? `<cols>${sheet.columnWidths
        .map(
          (width, index) =>
            `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`,
        )
        .join('')}</cols>`
    : '';
  const frozen = sheet.frozenRows > 0 || sheet.frozenColumns > 0;
  const pane = frozen
    ? `<pane${sheet.frozenColumns ? ` xSplit="${sheet.frozenColumns}"` : ''}${
        sheet.frozenRows ? ` ySplit="${sheet.frozenRows}"` : ''
      } topLeftCell="${cellRef(sheet.frozenRows, sheet.frozenColumns)}" activePane="${
        sheet.frozenRows && sheet.frozenColumns
          ? 'bottomRight'
          : sheet.frozenRows
            ? 'bottomLeft'
            : 'topRight'
      }" state="frozen"/>`
    : '';
  const merges = sheet.merges.length
    ? `<mergeCells count="${sheet.merges.length}">${sheet.merges
        .map(([r1, c1, r2, c2]) => `<mergeCell ref="${cellRef(r1, c1)}:${cellRef(r2, c2)}"/>`)
        .join('')}</mergeCells>`
    : '';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    cols +
    `<sheetData>${rows}</sheetData>` +
    merges +
    '</worksheet>'
  );
}

// ── zip (stored, no compression) ─────────────────────────────────────────────

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = crcTable[(crc ^ bytes[index]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, 0, true);
    local.setUint16(12, 0x21, true); // 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, file.data.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), name, file.data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, 0, true);
    entry.setUint16(14, 0x21, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, file.data.length, true);
    entry.setUint32(24, file.data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + file.data.length;
  }
  const centralSize = central.reduce((size, part) => size + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const parts = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let position = 0;
  for (const part of parts) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}

/** Sheet names cannot hold `\ / ? * [ ] :` nor exceed 31 characters. */
export const safeSheetName = (name: string) =>
  name
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet1';

/** The bytes of a one-sheet workbook. */
export function writeXlsx(sheet: Sheet): Uint8Array {
  const styles = new StyleBook();
  const worksheet = sheetXml(sheet, styles);
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files: Array<[string, string]> = [
    [
      '[Content_Types].xml',
      `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>',
    ],
    [
      '_rels/.rels',
      `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ],
    [
      'xl/workbook.xml',
      `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets><sheet name="${escapeXml(safeSheetName(sheet.name))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>',
    ],
    ['xl/styles.xml', styles.xml()],
    ['xl/worksheets/sheet1.xml', worksheet],
  ];
  const encoder = new TextEncoder();
  return zip(files.map(([name, text]) => ({ name, data: encoder.encode(text) })));
}
