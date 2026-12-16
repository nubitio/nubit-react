import type { PivotCellKind } from '../types';
import type { HeaderNode } from './cube';

/** One line of an axis: a data column or a data row. */
export interface AxisLeaf {
  node: HeaderNode;
  kind: PivotCellKind;
  /** Index of the measure this line shows; -1 when the measures run along the other axis. */
  measure: number;
}

export interface AxisHeaderCell {
  key: string;
  node: HeaderNode;
  kind: PivotCellKind | 'measure';
  text: string;
  /** Depth the cell starts at: 0 is the outermost header level. */
  level: number;
  /** Header levels the cell covers. */
  depthSpan: number;
  /** First leaf the cell covers, and how many. */
  start: number;
  span: number;
  expandable: boolean;
  expanded: boolean;
  /** Tree layout: nesting level, drawn as indentation. */
  indent: number;
  /** Measure index of a `measure` header cell. */
  measure: number;
}

export interface AxisLayout {
  leaves: AxisLeaf[];
  headers: AxisHeaderCell[];
  /** Header levels, the measure level included. */
  depth: number;
}

export interface AxisOptions {
  /** Fields on this axis. */
  fieldCount: number;
  isExpanded: (node: HeaderNode) => boolean;
  /** Whether a header can open. Defaults to "it has children"; a lazy source knows before loading. */
  canExpand?: (node: HeaderNode) => boolean;
  /** Whether headers of a level (1-based) get a subtotal line. */
  showTotals: (level: number) => boolean;
  showGrandTotal: boolean;
  totalsFirst: boolean;
  /** One header column with indentation instead of one per field (rows only). */
  tree: boolean;
  /** Captions of the measures, when they run along this axis. */
  measureCaptions: string[] | null;
  totalText: (headerText: string) => string;
  grandTotalText: string;
}

interface Group {
  node: HeaderNode;
  kind: PivotCellKind;
}

interface GroupHeader {
  node: HeaderNode;
  kind: PivotCellKind;
  text: string;
  level: number;
  /** `0` means "down to the last level". */
  depthSpan: number;
  start: number;
  span: number;
  expandable: boolean;
  expanded: boolean;
  indent: number;
}

/** Flattens a header tree into the lines that are on screen and the header cells above them. */
export function buildAxis(root: HeaderNode, options: AxisOptions): AxisLayout {
  const groups: Group[] = [];
  const headers: GroupHeader[] = [];
  const canExpand = options.canExpand ?? ((node: HeaderNode) => node.children.length > 0);
  let deepest = 1;

  const grandTotal = () => {
    headers.push({
      node: root,
      kind: 'grandTotal',
      text: options.grandTotalText,
      level: 0,
      depthSpan: 0,
      start: groups.push({ node: root, kind: 'grandTotal' }) - 1,
      span: 1,
      expandable: false,
      expanded: false,
      indent: 0,
    });
  };

  const visitTree = (node: HeaderNode) => {
    const expandable = canExpand(node);
    const expanded = node.children.length > 0 && options.isExpanded(node);
    headers.push({
      node,
      kind: 'value',
      text: node.text,
      level: 0,
      depthSpan: 1,
      start: groups.push({ node, kind: 'value' }) - 1,
      span: 1,
      expandable,
      expanded,
      indent: node.level - 1,
    });
    if (expanded) node.children.forEach(visitTree);
  };

  const visit = (node: HeaderNode) => {
    deepest = Math.max(deepest, node.level);
    const expandable = canExpand(node);
    // A header whose children are still on their way stays closed until they arrive.
    const expanded = node.children.length > 0 && options.isExpanded(node);
    const level = node.level - 1;
    if (!expanded) {
      headers.push({
        node,
        kind: 'value',
        text: node.text,
        level,
        depthSpan: 0,
        start: groups.push({ node, kind: 'value' }) - 1,
        span: 1,
        expandable,
        expanded: false,
        indent: 0,
      });
      return;
    }
    const withTotal = options.showTotals(node.level);
    const total = () => {
      headers.push({
        node,
        kind: 'total',
        text: options.totalText(node.text),
        level,
        depthSpan: 0,
        start: groups.push({ node, kind: 'total' }) - 1,
        span: 1,
        expandable: false,
        expanded: false,
        indent: 0,
      });
    };
    if (withTotal && options.totalsFirst) total();
    const header: GroupHeader = {
      node,
      kind: 'value',
      text: node.text,
      level,
      depthSpan: 1,
      start: groups.length,
      span: 0,
      expandable: true,
      expanded: true,
      indent: 0,
    };
    headers.push(header);
    node.children.forEach(visit);
    header.span = groups.length - header.start;
    if (withTotal && !options.totalsFirst) total();
  };

  // An axis without fields is just its grand total; otherwise the total is optional.
  const needsGrandTotal = options.fieldCount === 0 || options.showGrandTotal;
  if (needsGrandTotal && options.totalsFirst) grandTotal();
  root.children.forEach(options.tree ? visitTree : visit);
  if (needsGrandTotal && !options.totalsFirst) grandTotal();

  const fieldDepth = options.tree ? 1 : deepest;
  const captions = options.measureCaptions;
  const lines = captions ? Math.max(captions.length, 1) : 1;
  const measureLevel = captions !== null && captions.length > 1;
  const leaves: AxisLeaf[] = [];
  for (const group of groups) {
    for (let line = 0; line < lines; line += 1) {
      leaves.push({ ...group, measure: captions && captions.length > 0 ? line : -1 });
    }
  }
  const cells: AxisHeaderCell[] = headers.map((header) => ({
    key: `${header.kind}:${header.node.key}`,
    node: header.node,
    kind: header.kind,
    text: header.text,
    level: header.level,
    depthSpan: header.depthSpan === 0 ? fieldDepth - header.level : header.depthSpan,
    start: header.start * lines,
    span: header.span * lines,
    expandable: header.expandable,
    expanded: header.expanded,
    indent: header.indent,
    measure: -1,
  }));
  if (measureLevel && captions) {
    groups.forEach((group, index) => {
      captions.forEach((caption, line) => {
        cells.push({
          key: `measure:${group.kind}:${group.node.key}:${line}`,
          node: group.node,
          kind: 'measure',
          text: caption,
          level: fieldDepth,
          depthSpan: 1,
          start: index * lines + line,
          span: 1,
          expandable: false,
          expanded: false,
          indent: 0,
          measure: line,
        });
      });
    });
  }
  return { leaves, headers: cells, depth: fieldDepth + (measureLevel ? 1 : 0) };
}

/** Every node of a tree that has children, for "expand all". */
export function expandableNodes(root: HeaderNode, level?: number): HeaderNode[] {
  const found: HeaderNode[] = [];
  const visit = (node: HeaderNode) => {
    if (node.children.length === 0) return;
    if (node.level > 0 && (level === undefined || node.level === level)) found.push(node);
    node.children.forEach(visit);
  };
  visit(root);
  return found;
}
