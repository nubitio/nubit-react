export interface FormTab {
  label: string;
  fields: string[];
  icon?: string;
}

export interface FormSection {
  label: string;
  description?: string;
  /** Reactive, read-only supplementary content (e.g. a calculated summary). */
  renderAfter?: (data: Readonly<FormDataSnapshot>) => ReactNode;
  fields: string[];
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  /** When true (default), trailing half-column orphans expand to full width. */
  avoidOrphanFields?: boolean;
}

export type FormLayout =
  | { type: 'tabs'; tabs: FormTab[] }
  | { type: 'sections'; sections: FormSection[] }
  | {
      /** Native renderer: stacks by container width, not viewport width. */
      type: 'columns';
      main: FormSection[];
      aside: FormSection[];
      /**
       * Where a main section's title and description sit. `'top'` (default) heads each
       * section's own card; `'side'` puts them in a column to the left of the fields and
       * joins the main sections into one card, the layout of a master-data record.
       * Falls back to `'top'` when the form is too narrow.
       */
      sectionTitles?: 'top' | 'side';
      /**
       * Reactive, read-only content above both columns: who or what this record is
       * (name, code, status), drawn from the values being edited.
       */
      renderHeader?: (data: Readonly<FormDataSnapshot>) => ReactNode;
    };
import type { ReactNode } from 'react';
import type { FormDataSnapshot } from './FormDataSnapshot';
