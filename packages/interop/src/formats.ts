import { exportPointsCSV } from './csv';
import { exportDXF } from './dxf-write';
import { exportFCStd } from './fcstd';
import type { FormatId } from './format-list';
import type { InteropDocument } from './model';
import { exportSLVS } from './slvs-write';
import { exportSVG } from './svg';

/**
 * What exporting the document to a format would drop or approximate, in plain words (empty when
 * nothing is lost). Runs the exporter with its default options.
 *
 * @throws InteropError if the document references missing points.
 */
export function exportWarnings(doc: InteropDocument, format: FormatId): string[] {
  switch (format) {
    case 'dxf':
      return exportDXF(doc).warnings;
    case 'slvs':
      return exportSLVS(doc).warnings;
    case 'fcstd':
      return exportFCStd(doc).warnings;
    case 'svg':
      return exportSVG(doc).warnings;
    case 'csv':
      return exportPointsCSV(doc).warnings;
  }
}
