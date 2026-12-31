import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, ContextMenu, useUiStrings } from '@nubitio/ui';
import { fitTabs } from './fitTabs';
import './section-tabs.scss';

/** Room the "More" trigger takes at the end of the top bar. */
const MORE_WIDTH = 76;

export interface AdminSectionTab {
  text: string;
  path: string;
}

/**
 * The screens of the section the page belongs to, as tabs: one click away instead of a sidebar group to unfold.
 * The application decides the section and the open screen; the shell lays them out.
 */
export interface AdminSectionTabs {
  /** The section's name: the tabs' accessible label. */
  label: string;
  items: AdminSectionTab[];
  /** The path of the screen that is open. */
  activePath?: string;
}

/** Tabs only make sense for a section of two screens or more. */
export const hasSectionTabs = (tabs: AdminSectionTabs | undefined): tabs is AdminSectionTabs =>
  !!tabs && tabs.items.length > 1;

/**
 * In the top bar, after the title, on a computer. The tabs that do not fit go under "More", and the open one always
 * stays in sight. Hidden on a phone, where `SectionPageTabs` takes over.
 */
export function SectionHeaderTabs({ label, items, activePath }: AdminSectionTabs) {
  const navigate = useNavigate();
  const strings = useUiStrings();
  const nav = useRef<HTMLElement>(null);
  const key = items.map((item) => item.path).join('|');
  // Each tab's width, measured once with all of them shown; null until then.
  const [widths, setWidths] = useState<{ key: string; values: number[] } | null>(null);
  const [room, setRoom] = useState(Number.POSITIVE_INFINITY);
  const measured = widths?.key === key ? widths.values : null;

  useLayoutEffect(() => {
    const element = nav.current;
    if (!element || measured) return;
    const tabs = element.querySelectorAll<HTMLElement>('.nb-section-tabs__tab');
    setWidths({ key, values: Array.from(tabs, (tab) => tab.offsetWidth) });
  }, [key, measured]);

  useLayoutEffect(() => {
    const element = nav.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const update = () => setRoom(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const activeIndex = items.findIndex((item) => item.path === activePath);
  const shown = measured
    ? fitTabs(measured, room, MORE_WIDTH, activeIndex)
    : items.map((_, i) => i);
  const hidden = items.filter((_, index) => !shown.includes(index));

  return (
    <nav
      className="nb-section-tabs nb-section-tabs--header"
      aria-label={label}
      data-testid="admin-section-tabs"
      ref={nav}
    >
      {shown.map((index) => {
        const tab = items[index];
        return tab ? <SectionTab key={tab.path} tab={tab} active={index === activeIndex} /> : null;
      })}
      {hidden.length > 0 && (
        <ContextMenu
          align="left"
          className="nb-section-tabs__more"
          trigger={
            <Button variant="ghost" size="sm">
              {strings.moreTabs}
              <i className="ph ph-caret-down" aria-hidden="true" />
            </Button>
          }
          triggerLabel={strings.moreTabsOf.replace('{section}', label)}
          items={hidden.map((item) => ({ label: item.text, onClick: () => navigate(item.path) }))}
        />
      )}
    </nav>
  );
}

/** On a phone the top bar has no room: a row of its own above the page, scrolling sideways. */
export function SectionPageTabs({ label, items, activePath }: AdminSectionTabs) {
  return (
    <nav
      className="nb-section-tabs nb-section-tabs--page"
      aria-label={label}
      data-testid="admin-section-tabs-page"
    >
      {items.map((item) => (
        <SectionTab key={item.path} tab={item} active={item.path === activePath} />
      ))}
    </nav>
  );
}

function SectionTab({ tab, active }: { tab: AdminSectionTab; active: boolean }) {
  return (
    <Link
      to={tab.path}
      className={`nb-section-tabs__tab${active ? ' nb-section-tabs__tab--active' : ''}`}
      aria-current={active ? 'page' : undefined}
    >
      {tab.text}
    </Link>
  );
}
