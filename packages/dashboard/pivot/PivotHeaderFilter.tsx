import { useEffect, useMemo, useRef, useState } from 'react';
import { AppDialog, Button, Checkbox, Spinner, TextField } from '@nubitio/ui';
import { pathKey } from './engine/grouping';
import type { ResolvedField } from './state';
import type { PivotStrings } from './strings';
import type { PivotValue } from './types';
import type { PivotFilterOption } from './usePivot';

export interface PivotHeaderFilterProps {
  field: ResolvedField;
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
  onApply: (type: 'include' | 'exclude', values: PivotValue[] | null) => void;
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
  strings,
  loadOptions,
  searchOptions = null,
  onApply,
  onClose,
}: PivotHeaderFilterProps) {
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
  const apply = () => {
    if (!options) return;
    if (remote) {
      onApply(type, listed.size > 0 ? [...listed.values()] : null);
    } else {
      const excluded = options.filter((option) => !isOn(option));
      const included = options.filter(isOn);
      if (excluded.length === 0) onApply('include', null);
      // Store the shorter list: it survives new values showing up in the data the way the user means.
      else if (included.length <= excluded.length)
        onApply(
          'include',
          included.map((o) => o.value),
        );
      else
        onApply(
          'exclude',
          excluded.map((o) => o.value),
        );
    }
    onClose();
  };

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
              onApply('include', null);
              onClose();
            }}
          >
            {strings.clearFilter}
          </Button>
          <Button onClick={onClose}>{strings.cancel}</Button>
          <Button variant="primary" onClick={apply} disabled={!options || nothingOn}>
            {strings.apply}
          </Button>
        </>
      }
    >
      {failed ? (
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
