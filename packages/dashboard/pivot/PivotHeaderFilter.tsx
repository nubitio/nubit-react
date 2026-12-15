import { useEffect, useMemo, useState } from 'react';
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
  onApply: (type: 'include' | 'exclude', values: PivotValue[] | null) => void;
  onClose: () => void;
}

/** Values shown at once; the search narrows the rest down. */
const VISIBLE_LIMIT = 400;

const keyOf = (value: PivotValue) => pathKey([value]);

/** Picks which values of a field take part: the grid's header filter. */
export function PivotHeaderFilter({
  field,
  strings,
  loadOptions,
  onApply,
  onClose,
}: PivotHeaderFilterProps) {
  const [options, setOptions] = useState<PivotFilterOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  // Keys the user switched off. Starts from the stored filter once the values arrive.
  const [off, setOff] = useState<Set<string> | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadOptions(field.id).then(
      (loaded) => {
        if (cancelled) return;
        const stored = new Set((field.filterValues ?? []).map(keyOf));
        const initial = new Set<string>();
        if (stored.size > 0) {
          for (const option of loaded) {
            const key = keyOf(option.value);
            if (stored.has(key) !== (field.filterType === 'include')) initial.add(key);
          }
        }
        setOptions(loaded);
        setOff(initial);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
    // Loaded once per opening: the dialog is mounted for one field and unmounted on close.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.id]);

  const matches = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    if (!options) return [];
    return needle
      ? options.filter((option) => option.text.toLocaleLowerCase().includes(needle))
      : options;
  }, [options, search]);
  const shown = matches.slice(0, VISIBLE_LIMIT);
  const allOn = off !== null && matches.every((option) => !off.has(keyOf(option.value)));
  const someOn = off !== null && matches.some((option) => !off.has(keyOf(option.value)));

  const toggle = (value: PivotValue) => {
    const next = new Set(off);
    const key = keyOf(value);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setOff(next);
  };
  const toggleAll = () => {
    const next = new Set(off);
    for (const option of matches) {
      if (allOn) next.add(keyOf(option.value));
      else next.delete(keyOf(option.value));
    }
    setOff(next);
  };
  const apply = () => {
    if (!options || !off) return;
    const excluded = options.filter((option) => off.has(keyOf(option.value)));
    const included = options.filter((option) => !off.has(keyOf(option.value)));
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
          <Button
            variant="primary"
            onClick={apply}
            disabled={!options || (off !== null && !someOn && !search)}
          >
            {strings.apply}
          </Button>
        </>
      }
    >
      {failed ? (
        <p className="nb-pivot-filter__note">{strings.loadError}</p>
      ) : !options || !off ? (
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
                      checked={!off.has(keyOf(option.value))}
                      onChange={() => toggle(option.value)}
                    />
                  </li>
                ))}
              </ul>
              {matches.length > shown.length ? (
                <p className="nb-pivot-filter__note">
                  {strings.detailsCount(shown.length, matches.length)}
                </p>
              ) : null}
            </>
          )}
        </div>
      )}
    </AppDialog>
  );
}
