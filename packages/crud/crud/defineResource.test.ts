import { describe, expect, it } from 'vitest';
import { defineResource } from './defineResource';

describe('defineResource', () => {
  it('returns the same resource for the same data, so a call in render stays stable', () => {
    const first = defineResource('/api/stable-items', {
      title: 'Items',
      sort: [{ selector: 'a', desc: false }],
    });
    const second = defineResource('/api/stable-items', {
      title: 'Items',
      sort: [{ selector: 'a', desc: false }],
    });

    expect(second).toBe(first);
  });

  it('keeps one resource while the handlers are the very same functions', () => {
    const onSaveSuccess = () => undefined;

    expect(defineResource('/api/same-handler', { onSaveSuccess })).toBe(
      defineResource('/api/same-handler', { onSaveSuccess }),
    );
  });

  it('answers a newer handler with a newer resource, never the first one', () => {
    const calls: string[] = [];
    const older = defineResource('/api/handlers', {
      title: 'Items',
      onSaveSuccess: () => calls.push('older'),
    });
    const newer = defineResource('/api/handlers', {
      title: 'Items',
      onSaveSuccess: () => calls.push('newer'),
    });

    expect(newer).not.toBe(older);
    newer.onSaveSuccess?.({});
    expect(calls).toEqual(['newer']);
  });

  it('does not confuse two nodes above the grid that differ only in their handlers', () => {
    const node = (onClick: () => void) => ({
      $$typeof: Symbol.for('react.transitional.element'),
      type: 'button',
      props: { onClick, children: 'New' },
    });
    const first = defineResource('/api/above-grid', { aboveGrid: node(() => undefined) as never });
    const second = defineResource('/api/above-grid', { aboveGrid: node(() => undefined) as never });

    expect(second).not.toBe(first);
  });
});
