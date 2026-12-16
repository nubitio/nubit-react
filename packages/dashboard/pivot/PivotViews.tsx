import { useState } from 'react';
import { AppDialog, Button, IconButton, TextField } from '@nubitio/ui';
import type { PivotStrings } from './strings';
import type { PivotState, PivotView } from './types';

export interface PivotViewsProps {
  views: PivotView[];
  /** The layout on screen, saved when the user names it. */
  state: PivotState;
  strings: PivotStrings;
  onChange: (views: PivotView[]) => void;
  onApply: (view: PivotView) => void;
  onClose: () => void;
}

/** Named layouts: save the one on screen, come back to another, delete the ones nobody uses. */
export function PivotViews({ views, state, strings, onChange, onApply, onClose }: PivotViewsProps) {
  const [name, setName] = useState('');
  const trimmed = name.trim();

  const save = () => {
    if (!trimmed) return;
    // Saving under a name that exists replaces that view: it is how a view gets updated.
    const existing = views.find(
      (view) => view.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
    );
    const saved: PivotView = {
      id: existing?.id ?? `view-${Date.now().toString(36)}`,
      name: trimmed,
      state,
    };
    onChange(
      existing ? views.map((view) => (view.id === existing.id ? saved : view)) : [...views, saved],
    );
    setName('');
  };

  return (
    <AppDialog
      open
      title={strings.views}
      onClose={onClose}
      width={460}
      className="nb-pivot-views"
      footer={
        <Button variant="primary" onClick={onClose}>
          {strings.close}
        </Button>
      }
    >
      <form
        className="nb-pivot-views__save"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <TextField
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={strings.viewName}
          aria-label={strings.viewName}
          maxLength={60}
        />
        <Button type="submit" disabled={!trimmed} title={strings.saveView}>
          {strings.save}
        </Button>
      </form>
      <p className="nb-pivot-views__hint">{strings.saveView}</p>
      <h3 className="nb-pivot-views__title">{strings.savedViews}</h3>
      {views.length === 0 ? (
        <p className="nb-pivot-filter__note">{strings.noViews}</p>
      ) : (
        <ul className="nb-pivot-views__list">
          {views.map((view) => (
            <li key={view.id}>
              <button
                type="button"
                className="nb-pivot-views__open"
                aria-label={strings.applyView(view.name)}
                onClick={() => {
                  onApply(view);
                  onClose();
                }}
              >
                {view.name}
              </button>
              <IconButton
                icon="ph ph-trash"
                label={strings.deleteView(view.name)}
                variant="danger"
                onClick={() => onChange(views.filter((other) => other.id !== view.id))}
              />
            </li>
          ))}
        </ul>
      )}
    </AppDialog>
  );
}
