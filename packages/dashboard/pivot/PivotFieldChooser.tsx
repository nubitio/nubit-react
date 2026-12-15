import { useMemo, useState } from 'react';
import { AppDialog, Button, Checkbox, TextField } from '@nubitio/ui';
import {
  PIVOT_AREAS,
  PivotAreaZone,
  fieldMenuItems,
  type PivotDrag,
  type PivotFieldActions,
  type PivotFieldFlags,
} from './PivotFields';
import { canDrop, moveField, type ResolvedField } from './state';
import type { PivotArea } from './types';
import type { PivotController } from './usePivot';

export interface PivotFieldChooserProps<Row> {
  controller: PivotController<Row>;
  drag: PivotDrag;
  actions: PivotFieldActions;
  flags: PivotFieldFlags;
  onClose: () => void;
}

/** The area a field lands in when it is simply ticked: measures to Values, the rest to Rows. */
function defaultArea(field: ResolvedField): PivotArea {
  const definition = field.field;
  const measure =
    definition.calculate !== undefined ||
    definition.customSummary !== undefined ||
    definition.summaryType !== undefined ||
    definition.format !== undefined ||
    (definition.dataType === 'number' && definition.groupInterval === undefined);
  const preferred: PivotArea[] = measure ? ['data', 'row'] : ['row', 'column', 'filter', 'data'];
  return preferred.find((area) => canDrop(definition, area)) ?? 'data';
}

/** Every field of the source, and the four areas to arrange them in. */
export function PivotFieldChooser<Row>({
  controller,
  drag,
  actions,
  flags,
  onClose,
}: PivotFieldChooserProps<Row>) {
  const { strings, resolved, update, fields } = controller;
  const [search, setSearch] = useState('');
  const groups = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    const byGroup = new Map<string, ResolvedField[]>();
    for (const field of resolved) {
      if (field.hidden) continue;
      if (needle && !field.field.caption.toLocaleLowerCase().includes(needle)) continue;
      const group = field.field.group ?? '';
      byGroup.set(group, [...(byGroup.get(group) ?? []), field]);
    }
    return [...byGroup.entries()];
  }, [resolved, search]);
  const named = groups.some(([group]) => group !== '');

  return (
    <AppDialog
      open
      title={strings.fieldChooser}
      onClose={onClose}
      width={820}
      className="nb-pivot-chooser"
      footer={
        <Button variant="primary" onClick={onClose}>
          {strings.close}
        </Button>
      }
    >
      <div className="nb-pivot-chooser__body">
        <section className="nb-pivot-chooser__fields" aria-label={strings.allFields}>
          <TextField
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={strings.searchFields}
            aria-label={strings.searchFields}
          />
          <div className="nb-pivot-chooser__list">
            {groups.map(([group, items]) => (
              <div key={group} className="nb-pivot-chooser__group">
                {named ? (
                  <div className="nb-pivot-chooser__group-title">
                    {group || strings.otherFields}
                  </div>
                ) : null}
                {items.map((field) => (
                  <div
                    key={field.id}
                    className={`nb-pivot-chooser__field${drag.id === field.id ? ' is-dragging' : ''}`}
                    draggable={flags.allowFieldChanges}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', field.field.caption);
                      drag.set(field.id);
                    }}
                    onDragEnd={() => drag.set(null)}
                  >
                    <Checkbox
                      label={field.field.caption}
                      checked={field.area !== null}
                      disabled={!flags.allowFieldChanges}
                      onChange={() =>
                        update((state) =>
                          moveField(
                            state,
                            fields,
                            field.id,
                            field.area === null ? defaultArea(field) : null,
                          ),
                        )
                      }
                    />
                    {field.area ? (
                      <span className="nb-pivot-chooser__where">{strings.areas[field.area]}</span>
                    ) : null}
                    {flags.allowFieldChanges ? (
                      <button
                        type="button"
                        className="nb-pivot-chip__icon"
                        aria-label={strings.fieldOptions(field.field.caption)}
                        title={strings.fieldOptions(field.field.caption)}
                        aria-haspopup="menu"
                        onClick={(event) => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          actions.openMenu(
                            fieldMenuItems(controller, field, flags)
                              .filter(
                                (item) => item.key.startsWith('move-') || item.key === 'remove',
                              )
                              .map((item, index) => ({
                                ...item,
                                separator: index > 0 && item.key === 'remove',
                              })),
                            strings.fieldOptions(field.field.caption),
                            rect.left,
                            rect.bottom + 4,
                          );
                        }}
                      >
                        <i className="ph ph-dots-three-vertical" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
        <section className="nb-pivot-chooser__areas">
          {PIVOT_AREAS.map((area) => (
            <PivotAreaZone
              key={area}
              controller={controller}
              area={area}
              drag={drag}
              actions={actions}
              flags={flags}
              className="nb-pivot-zone--box"
            />
          ))}
        </section>
      </div>
    </AppDialog>
  );
}
