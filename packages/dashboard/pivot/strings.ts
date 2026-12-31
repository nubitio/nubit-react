import type { PivotArea, PivotDisplayMode, PivotSummaryType } from './types';

/** Every text the pivot grid shows. English by default; `ES_PIVOT_STRINGS` ships with it. */
export interface PivotStrings {
  grandTotal: string;
  total: (header: string) => string;
  emptyValue: string;
  noData: string;
  noMeasures: string;
  loading: string;
  loadError: string;
  retry: string;
  areas: Record<PivotArea, string>;
  areaHints: Record<PivotArea, string>;
  fieldChooser: string;
  allFields: string;
  searchFields: string;
  otherFields: string;
  addTo: (area: string) => string;
  removeField: string;
  moveTo: (area: string) => string;
  moveUp: string;
  moveDown: string;
  fieldOptions: (field: string) => string;
  sortAscending: string;
  sortDescending: string;
  sortedAscending: (field: string) => string;
  sortedDescending: (field: string) => string;
  filter: (field: string) => string;
  filterActive: string;
  filterMode: string;
  filterByValues: string;
  filterBySummary: string;
  filterBySummaryNote: string;
  filterKeep: string;
  filterTop: string;
  filterBottom: string;
  filterRange: string;
  filterMeasure: string;
  filterCount: string;
  filterFrom: string;
  filterTo: string;
  /** A filter by a value as the exported workbook spells it. */
  rankOf: (type: 'top' | 'bottom', count: number, measure: string) => string;
  /** An open end comes empty. */
  rangeOf: (measure: string, from: string, to: string) => string;
  searchValues: string;
  selectAll: string;
  noValues: string;
  moreValues: string;
  apply: string;
  cancel: string;
  clearFilter: string;
  close: string;
  expand: (header: string) => string;
  collapse: (header: string) => string;
  expandAll: string;
  collapseAll: string;
  sortByThisColumn: (field: string) => string;
  sortByThisRow: (field: string) => string;
  removeSummarySort: string;
  showDetails: string;
  summary: string;
  showAs: string;
  runningTotal: string;
  runningTotalOff: string;
  runningTotalRow: string;
  runningTotalColumn: string;
  summaryTypes: Record<PivotSummaryType, string>;
  displayModes: Record<PivotDisplayMode, string>;
  exportExcel: string;
  exportCsv: string;
  export: string;
  showChart: string;
  hideChart: string;
  reset: string;
  details: string;
  detailsCount: (shown: number, total: number) => string;
  showMore: string;
  /** A filter as the exported workbook spells it when it leaves values out. */
  allExcept: (values: string) => string;
  chartTooManySeries: (shown: number, total: number) => string;
  rows: string;
  resizeColumn: (column: string) => string;
  views: string;
  viewName: string;
  saveView: string;
  save: string;
  savedViews: string;
  noViews: string;
  applyView: (name: string) => string;
  deleteView: (name: string) => string;
}

export const EN_PIVOT_STRINGS: PivotStrings = {
  grandTotal: 'Grand total',
  total: (header) => `${header} total`,
  emptyValue: '(empty)',
  noData: 'No data for these fields and filters',
  noMeasures: 'Add a field to Values to see numbers',
  loading: 'Loading…',
  loadError: 'The data could not be loaded',
  retry: 'Retry',
  areas: { row: 'Rows', column: 'Columns', data: 'Values', filter: 'Filters' },
  areaHints: {
    row: 'Drop a field here to group rows',
    column: 'Drop a field here to group columns',
    data: 'Drop a field here to add it up',
    filter: 'Drop a field here to filter by it',
  },
  fieldChooser: 'Fields',
  allFields: 'All fields',
  searchFields: 'Search fields',
  otherFields: 'Other',
  addTo: (area) => `Add to ${area}`,
  removeField: 'Remove',
  moveTo: (area) => `Move to ${area}`,
  moveUp: 'Move before',
  moveDown: 'Move after',
  fieldOptions: (field) => `Options of ${field}`,
  sortAscending: 'Sort ascending',
  sortDescending: 'Sort descending',
  sortedAscending: (field) => `${field}: ascending. Switch to descending`,
  sortedDescending: (field) => `${field}: descending. Switch to ascending`,
  filter: (field) => `Filter ${field}`,
  filterActive: 'Filtered',
  filterMode: 'Filter by',
  filterByValues: 'List',
  filterBySummary: 'By a value',
  filterBySummaryNote: 'The rest is left out of the totals too.',
  filterKeep: 'Keep',
  filterTop: 'The highest',
  filterBottom: 'The lowest',
  filterRange: 'The ones between two numbers',
  filterMeasure: 'By',
  filterCount: 'How many',
  filterFrom: 'From',
  filterTo: 'To',
  rankOf: (type, count, measure) =>
    `${count} with the ${type === 'top' ? 'highest' : 'lowest'} ${measure}`,
  rangeOf: (measure, from, to) =>
    from && to
      ? `${measure} from ${from} to ${to}`
      : from
        ? `${measure} from ${from}`
        : `${measure} up to ${to}`,
  searchValues: 'Search',
  selectAll: 'Select all',
  noValues: 'No values',
  moreValues: 'There are more values. Search to find them.',
  apply: 'Apply',
  cancel: 'Cancel',
  clearFilter: 'Clear filter',
  close: 'Close',
  expand: (header) => `Expand ${header}`,
  collapse: (header) => `Collapse ${header}`,
  expandAll: 'Expand all',
  collapseAll: 'Collapse all',
  sortByThisColumn: (field) => `Sort ${field} by this column`,
  sortByThisRow: (field) => `Sort ${field} by this row`,
  removeSummarySort: 'Remove sorting by values',
  showDetails: 'Show details',
  summary: 'Summarize by',
  showAs: 'Show as',
  runningTotal: 'Running total',
  runningTotalOff: 'Off',
  runningTotalRow: 'Along the row',
  runningTotalColumn: 'Down the column',
  summaryTypes: {
    sum: 'Sum',
    count: 'Count',
    countDistinct: 'Different values',
    min: 'Minimum',
    max: 'Maximum',
    avg: 'Average',
    custom: 'Custom',
  },
  displayModes: {
    value: 'Value',
    absoluteVariation: 'Difference from previous',
    percentVariation: '% difference from previous',
    percentOfColumnTotal: '% of parent row',
    percentOfRowTotal: '% of parent column',
    percentOfColumnGrandTotal: '% of column total',
    percentOfRowGrandTotal: '% of row total',
    percentOfGrandTotal: '% of grand total',
  },
  exportExcel: 'Excel (.xlsx)',
  exportCsv: 'CSV',
  export: 'Export',
  showChart: 'Show chart',
  hideChart: 'Hide chart',
  reset: 'Reset',
  details: 'Details',
  detailsCount: (shown, total) =>
    shown < total ? `Showing ${shown} of ${total} records` : `${total} records`,
  showMore: 'Show more',
  allExcept: (values) => `All except ${values}`,
  chartTooManySeries: (shown, total) => `Showing ${shown} of ${total} series`,
  rows: 'rows',
  resizeColumn: (column) => `Width of ${column}. Arrow keys resize, double click resets`,
  views: 'Views',
  viewName: 'Name of the view',
  saveView: 'Save the current layout',
  save: 'Save',
  savedViews: 'Saved views',
  noViews: 'No saved views yet',
  applyView: (name) => `Open ${name}`,
  deleteView: (name) => `Delete ${name}`,
};

export const ES_PIVOT_STRINGS: PivotStrings = {
  grandTotal: 'Total general',
  total: (header) => `Total ${header}`,
  emptyValue: '(vacío)',
  noData: 'No hay datos para estos campos y filtros',
  noMeasures: 'Agrega un campo a Valores para ver cifras',
  loading: 'Cargando…',
  loadError: 'No se pudieron cargar los datos',
  retry: 'Reintentar',
  areas: { row: 'Filas', column: 'Columnas', data: 'Valores', filter: 'Filtros' },
  areaHints: {
    row: 'Suelta un campo aquí para agrupar filas',
    column: 'Suelta un campo aquí para agrupar columnas',
    data: 'Suelta un campo aquí para totalizarlo',
    filter: 'Suelta un campo aquí para filtrar por él',
  },
  fieldChooser: 'Campos',
  allFields: 'Todos los campos',
  searchFields: 'Buscar campos',
  otherFields: 'Otros',
  addTo: (area) => `Agregar a ${area}`,
  removeField: 'Quitar',
  moveTo: (area) => `Mover a ${area}`,
  moveUp: 'Mover antes',
  moveDown: 'Mover después',
  fieldOptions: (field) => `Opciones de ${field}`,
  sortAscending: 'Orden ascendente',
  sortDescending: 'Orden descendente',
  sortedAscending: (field) => `${field}: ascendente. Cambiar a descendente`,
  sortedDescending: (field) => `${field}: descendente. Cambiar a ascendente`,
  filter: (field) => `Filtrar ${field}`,
  filterActive: 'Con filtro',
  filterMode: 'Filtrar por',
  filterByValues: 'Lista',
  filterBySummary: 'Por un valor',
  filterBySummaryNote: 'Lo demás tampoco cuenta en los totales.',
  filterKeep: 'Mostrar',
  filterTop: 'Los más altos',
  filterBottom: 'Los más bajos',
  filterRange: 'Los que están entre dos cifras',
  filterMeasure: 'Según',
  filterCount: 'Cuántos',
  filterFrom: 'Desde',
  filterTo: 'Hasta',
  rankOf: (type, count, measure) =>
    `${count} con ${measure} más ${type === 'top' ? 'alto' : 'bajo'}`,
  rangeOf: (measure, from, to) =>
    from && to
      ? `${measure} de ${from} a ${to}`
      : from
        ? `${measure} desde ${from}`
        : `${measure} hasta ${to}`,
  searchValues: 'Buscar',
  selectAll: 'Seleccionar todo',
  noValues: 'Sin valores',
  moreValues: 'Hay más valores. Usa el buscador para encontrarlos.',
  apply: 'Aplicar',
  cancel: 'Cancelar',
  clearFilter: 'Quitar filtro',
  close: 'Cerrar',
  expand: (header) => `Expandir ${header}`,
  collapse: (header) => `Contraer ${header}`,
  expandAll: 'Expandir todo',
  collapseAll: 'Contraer todo',
  sortByThisColumn: (field) => `Ordenar ${field} por esta columna`,
  sortByThisRow: (field) => `Ordenar ${field} por esta fila`,
  removeSummarySort: 'Quitar orden por valores',
  showDetails: 'Ver detalle',
  summary: 'Resumir por',
  showAs: 'Mostrar como',
  runningTotal: 'Acumulado',
  runningTotalOff: 'No',
  runningTotalRow: 'A lo largo de la fila',
  runningTotalColumn: 'A lo largo de la columna',
  summaryTypes: {
    sum: 'Suma',
    count: 'Cuenta',
    countDistinct: 'Valores únicos',
    min: 'Mínimo',
    max: 'Máximo',
    avg: 'Promedio',
    custom: 'Personalizado',
  },
  displayModes: {
    value: 'Valor',
    absoluteVariation: 'Diferencia con el anterior',
    percentVariation: '% de diferencia con el anterior',
    percentOfColumnTotal: '% de la fila superior',
    percentOfRowTotal: '% de la columna superior',
    percentOfColumnGrandTotal: '% del total de la columna',
    percentOfRowGrandTotal: '% del total de la fila',
    percentOfGrandTotal: '% del total general',
  },
  exportExcel: 'Excel (.xlsx)',
  exportCsv: 'CSV',
  export: 'Exportar',
  showChart: 'Ver gráfico',
  hideChart: 'Ocultar gráfico',
  reset: 'Restablecer',
  details: 'Detalle',
  detailsCount: (shown, total) =>
    shown < total ? `Se muestran ${shown} de ${total} registros` : `${total} registros`,
  showMore: 'Ver más',
  allExcept: (values) => `Todos menos ${values}`,
  chartTooManySeries: (shown, total) => `Se muestran ${shown} de ${total} series`,
  rows: 'filas',
  resizeColumn: (column) => `Ancho de ${column}. Las flechas lo cambian, doble clic lo restablece`,
  views: 'Vistas',
  viewName: 'Nombre de la vista',
  saveView: 'Guardar la disposición actual',
  save: 'Guardar',
  savedViews: 'Vistas guardadas',
  noViews: 'Aún no hay vistas guardadas',
  applyView: (name) => `Abrir ${name}`,
  deleteView: (name) => `Eliminar ${name}`,
};
