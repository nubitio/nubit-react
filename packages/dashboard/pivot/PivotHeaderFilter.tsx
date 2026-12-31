import { useEffect, useMemo, useRef, useState } from 'react';
import { AppDialog, Button, Checkbox, SegmentedControl, Spinner, TextField } from '@nubitio/ui';
import { PivotSummaryFilter, draftOf, ruleOf } from './PivotSummaryFilter';
import { pathKey } from './engine/grouping';
import type { ResolvedField } from './state';
import type { PivotStrings } from './strings';
import type { PivotFilterBySummary, PivotValue } from './types';
import type { PivotFilterOption } from './usePivot';

export interface PivotHeaderFilterProps {
  field: ResolvedField;
  /** The values the field can be filtered by; without any, only its own values are offered. */
  measures?: ResolvedField[];
  strings: PivotStrings;
  loadOptions: (fieldId: string) => Promise<PivotFilterOption[]>;
  /** Searches the values on the server; `null` when `loadOptions` has them all. */
  searchOptions?:
    | ((
        fieldId: string,
        search: string,
        signal?: AbortSignal,
      ) => Promise<{ options: PivotFilterOption[]; hasMore: boolean }>)
    | null;
  onApply: (
    type: 'include' | 'exclude',
    values: PivotValue[] | null,
    bySummary: PivotFilterBySummary | null,
  ) => void;
  onClose: () => void;
}

/** Values shown at once; the search narrows the rest down. */
const VISIBLE_LIMIT = 400;

/** Pause in the typing before the server is asked. */
const SEARCH_DELAY = 250;

const keyOf = (value: PivotValue) => pathKey([value]);

/** Picks which values of a field take part: the grid's header filter. */
export function PivotHeaderFilter({
  field,
  measures = [],
  strings,
  loadOptions,
  searchOptions = null,
  onApply,
  onClose,
}: PivotHeaderFilterProps) {
  const [mode, setMode] = useState<'values' | 'summary'>(() =>
    field.filterBySummary && measures.length > 0 ? 'summary' : 'values',
  );
  const [draft, setDraft] = useState(() => draftOf(field.filterBySummary, measures));
  // Until the person writes a rule, the one there was stays.
  const [drafted, setDrafted] = useState(field.filterBySummary !== null);
  const rule = drafted ? ruleOf(draft, measures) : null;
  const [options, setOptions] = useState<PivotFilterOption[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  // The values listed one by one: the ones that take part (`include`) or the ones left out. It
  // never needs the whole list, which a searchable source does not hand over.
  const [type, setType] = useState<'include' | 'exclude'>(() =>
    field.filterValues?.length ? field.filterType : 'exclude',
  );
  const [listed, setListed] = useState<Map<string, PivotValue>>(
    () => new Map((field.filterValues ?? []).map((value) => [keyOf(value), value])),
  );
  const remote = searchOptions !== null;
  const asked = remote ? search.trim() : '';
  const searchOnServer = useRef(searchOptions);
  const loadAll = useRef(loadOptions);

  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    const load = async () => {
      if (searchOnServer.current) {
        return searchOnServer.current(field.id, asked, signal);
      }
      return { options: await loadAll.current(field.id), hasMore: false };
    };
    const timer = setTimeout(
      () => {
        load().then(
          (page) => {
            if (signal.aborted) return;
            setOptions(page.options);
            setHasMore(page.hasMore);
            setFailed(false);
          },
          () => {
            if (!signal.aborted) setFailed(true);
          },
        );
      },
      asked ? SEARCH_DELAY : 0,
    );
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [field.id, asked]);

  const matches = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    if (!options) return [];
    // The server already searched, by its own rules.
    return needle && !remote
      ? options.filter((option) => option.text.toLocaleLowerCase().includes(needle))
      : options;
  }, [options, search, remote]);
  const shown = matches.slice(0, VISIBLE_LIMIT);
  const isOn = (option: PivotFilterOption) =>
    listed.has(keyOf(option.value)) === (type === 'include');
  // With values still on the server, "all" is only true when nothing is left out.
  const wholeList = remote && !asked;
  const allOn = wholeList
    ? type === 'exclude' && listed.size === 0
    : matches.length > 0 && matches.every(isOn);
  const someOn = wholeList ? type === 'exclude' || listed.size > 0 : matches.some(isOn);
  const nothingOn = remote
    ? type === 'include' && listed.size === 0
    : options !== null && !options.some(isOn);

  const set = (changed: PivotFilterOption[], on: boolean) => {
    const next = new Map(listed);
    for (const { value } of changed) {
      if (on === (type === 'include')) next.set(keyOf(value), value);
      else next.delete(keyOf(value));
    }
    setListed(next);
  };
  const toggleAll = () => {
    if (wholeList) {
      setType(allOn ? 'include' : 'exclude');
      setListed(new Map());
    } else set(matches, !allOn);
  };
  /** What the list says; what it said before while it has not loaded. */
  const chosen = (): ['include' | 'exclude', PivotValue[] | null] => {
    if (!options) return [field.filterType, field.filterValues];
    if (remote) return [type, listed.size > 0 ? [...listed.values()] : null];
    const excluded = options.filter((option) => !isOn(option));
    const included = options.filter(isOn);
    if (excluded.length === 0) return ['include', null];
    // Store the shorter list: it survives new values showing up in the data the way the user means.
    return included.length <= excluded.length
      ? ['include', included.map((o) => o.value)]
      : ['exclude', excluded.map((o) => o.value)];
  };
  const apply = () => {
    onApply(...chosen(), rule);
    onClose();
  };
  const incomplete = mode === 'summary' ? rule === null : !options;

  return (
    <AppDialog
      open
      title={strings.filter(field.field.caption)}
      onClose={onClose}
      width={380}
      className="nb-pivot-filter"
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              onApply('include', null, null);
              onClose();
            }}
          >
            {strings.clearFilter}
          </Button>
          <Button onClick={onClose}>{strings.cancel}</Button>
          <Button variant="primary" onClick={apply} disabled={incomplete || nothingOn}>
            {strings.apply}
          </Button>
        </>
      }
    >
      {measures.length > 0 ? (
        <SegmentedControl
          size="sm"
          className="nb-pivot-filter__mode"
          ariaLabel={strings.filterMode}
          value={mode}
          onChange={(next) => {
            setMode(next);
            if (next === 'summary') setDrafted(true);
            // Looking at the other tab is not asking for a filter.
            else if (!field.filterBySummary) setDrafted(false);
          }}
          options={[
            { value: 'values', label: strings.filterByValues },
            { value: 'summary', label: strings.filterBySummary },
          ]}
        />
      ) : null}
      {mode === 'summary' ? (
        <PivotSummaryFilter
          draft={draft}
          measures={measures}
          strings={strings}
          onChange={setDraft}
        />
      ) : failed ? (
        <p className="nb-pivot-filter__note">{strings.loadError}</p>
      ) : !options ? (
        <div className="nb-pivot-filter__loading">
          <Spinner />
        </div>
      ) : (
        <div className="nb-pivot-filter__body">
          <TextField
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={strings.searchValues}
            aria-label={strings.searchValues}
          />
          {matches.length === 0 ? (
            <p className="nb-pivot-filter__note">{strings.noValues}</p>
          ) : (
            <>
              <Checkbox
                className="nb-pivot-filter__all"
                label={strings.selectAll}
                checked={allOn}
                indeterminate={!allOn && someOn}
                onChange={toggleAll}
              />
              <ul className="nb-pivot-filter__list">
                {shown.map((option) => (
                  <li key={keyOf(option.value)}>
                    <Checkbox
                      label={option.text}
                      checked={isOn(option)}
                      onChange={() => set([option], !isOn(option))}
                    />
                  </li>
                ))}
              </ul>
              {matches.length > shown.length ? (
                <p className="nb-pivot-filter__note">
                  {strings.detailsCount(shown.length, matches.length)}
                </p>
              ) : hasMore ? (
                <p className="nb-pivot-filter__note">{strings.moreValues}</p>
              ) : null}
            </>
          )}
        </div>
      )}
    </AppDialog>
  );
}
