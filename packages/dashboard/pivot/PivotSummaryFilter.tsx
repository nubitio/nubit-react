import { FormField, SelectField, TextField } from '@nubitio/ui';
import type { ResolvedField } from './state';
import type { PivotStrings } from './strings';
import type { PivotFilterBySummary } from './types';

/** The rule as it is being typed: the inputs hold text until it is applied. */
export interface SummaryFilterDraft {
  field: string;
  type: PivotFilterBySummary['type'];
  count: string;
  from: string;
  to: string;
}

const isPercent = (measure: ResolvedField | undefined) => measure?.field.format === 'percent';

/** A margin is kept as 0.25 and written as 25. */
const written = (value: number | undefined, percent: boolean) =>
  value === undefined ? '' : String(percent ? Number((value * 100).toPrecision(12)) : value);

export function draftOf(
  rule: PivotFilterBySummary | null,
  measures: ResolvedField[],
): SummaryFilterDraft {
  const preferred = measures.find(({ area }) => area === 'data') ?? measures[0];
  const measure = measures.find(({ id }) => id === rule?.field) ?? preferred;
  const range = rule?.type === 'range' ? rule : null;
  const percent = isPercent(measure);
  return {
    field: measure?.id ?? '',
    type: rule?.type ?? 'top',
    count: rule && rule.type !== 'range' ? String(rule.count) : '10',
    from: written(range?.from, percent),
    to: written(range?.to, percent),
  };
}

/** The rule a draft spells, or `null` while it says nothing that can be applied. */
export function ruleOf(
  { field, type, count, from, to }: SummaryFilterDraft,
  measures: ResolvedField[],
): PivotFilterBySummary | null {
  const measure = measures.find(({ id }) => id === field);
  if (!measure) return null;
  if (type !== 'range') {
    const wanted = Number(count);
    return Number.isInteger(wanted) && wanted > 0 ? { field, type, count: wanted } : null;
  }
  const read = (text: string) => {
    const value = text.trim() === '' ? NaN : Number(text);
    return Number.isFinite(value) ? (isPercent(measure) ? value / 100 : value) : undefined;
  };
  const ends = { from: read(from), to: read(to) };
  if (ends.from === undefined && ends.to === undefined) return null;
  if (ends.from !== undefined && ends.to !== undefined && ends.from > ends.to) return null;
  return {
    field,
    type,
    ...(ends.from === undefined ? null : { from: ends.from }),
    ...(ends.to === undefined ? null : { to: ends.to }),
  };
}

export interface PivotSummaryFilterProps {
  draft: SummaryFilterDraft;
  measures: ResolvedField[];
  strings: PivotStrings;
  onChange: (draft: SummaryFilterDraft) => void;
}

/** Keeps the headers that stand out by a value: the ten best, the ten worst or the ones in a range. */
export function PivotSummaryFilter({
  draft,
  measures,
  strings,
  onChange,
}: PivotSummaryFilterProps) {
  const set = (patch: Partial<SummaryFilterDraft>) => onChange({ ...draft, ...patch });
  const percent = isPercent(measures.find(({ id }) => id === draft.field)) ? ' (%)' : '';

  return (
    <div className="nb-pivot-filter__body">
      <FormField label={strings.filterKeep}>
        <SelectField
          value={draft.type}
          onChange={(event) => set({ type: event.target.value as SummaryFilterDraft['type'] })}
        >
          <option value="top">{strings.filterTop}</option>
          <option value="bottom">{strings.filterBottom}</option>
          <option value="range">{strings.filterRange}</option>
        </SelectField>
      </FormField>
      <FormField label={strings.filterMeasure}>
        <SelectField value={draft.field} onChange={(event) => set({ field: event.target.value })}>
          {measures.map(({ id, field }) => (
            <option key={id} value={id}>
              {field.caption}
            </option>
          ))}
        </SelectField>
      </FormField>
      {draft.type === 'range' ? (
        <div className="nb-pivot-filter__range">
          <FormField label={`${strings.filterFrom}${percent}`}>
            <TextField
              type="number"
              step="any"
              value={draft.from}
              onChange={(event) => set({ from: event.target.value })}
            />
          </FormField>
          <FormField label={`${strings.filterTo}${percent}`}>
            <TextField
              type="number"
              step="any"
              value={draft.to}
              onChange={(event) => set({ to: event.target.value })}
            />
          </FormField>
        </div>
      ) : (
        <FormField label={strings.filterCount}>
          <TextField
            type="number"
            min={1}
            step={1}
            value={draft.count}
            onChange={(event) => set({ count: event.target.value })}
          />
        </FormField>
      )}
      <p className="nb-pivot-filter__note">{strings.filterBySummaryNote}</p>
    </div>
  );
}
