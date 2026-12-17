import React from 'react';
import { Badge, IconButton, useFloatingPanel, useUiStrings } from '@nubitio/ui';

export interface AdminHeaderAction {
  id: string;
  icon: string;
  label: string;
  badge?: number;
  /** When provided, clicking the button calls this instead of opening a panel. */
  onClick?: () => void;
  renderPanel?: (props: { close: () => void }) => React.ReactNode;
}

export interface AdminHeaderProps {
  title?: string;
  menuToggleEnabled?: boolean;
  toggleMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
  actions?: AdminHeaderAction[];
  /** Search, command trigger or other application-owned header content. */
  content?: React.ReactNode;
  /** Navigation that belongs to the page's section (its tabs): after the title, taking the free width. */
  navigation?: React.ReactNode;
  renderUserMenu?: (props: { close: () => void }) => React.ReactNode;
  /**
   * Shown in the user menu button instead of the generic person icon: a photo or initials, so the
   * header tells whose session this is. The button keeps its label and menu behaviour.
   */
  userAvatar?: React.ReactNode;
  renderThemeSwitcher?: () => React.ReactNode;
}

// ---------------------------------------------------------------------------
// ActionPopover — each header action owns its own floating panel state so
// click-outside logic is scoped to the action's container, not the whole header.
// ---------------------------------------------------------------------------
function ActionPopover({ action }: { action: AdminHeaderAction }) {
  const { open, toggle, setOpen, containerRef } = useFloatingPanel();

  // If the action has its own onClick, bypass the panel entirely.
  if (action.onClick) {
    return (
      <div className="nb-admin-messages">
        <IconButton icon={action.icon} label={action.label} onClick={action.onClick} />
        {!!action.badge && action.badge > 0 && (
          <Badge variant="danger" size="sm" pill aria-label={`${action.badge} ${action.label}`}>
            {action.badge > 99 ? '99+' : action.badge}
          </Badge>
        )}
      </div>
    );
  }

  return (
    <div className="nb-admin-header-popover" ref={containerRef}>
      <div className="nb-admin-messages">
        <IconButton icon={action.icon} label={action.label} aria-expanded={open} onClick={toggle} />
        {!!action.badge && action.badge > 0 && (
          <Badge variant="danger" size="sm" pill aria-label={`${action.badge} ${action.label}`}>
            {action.badge > 99 ? '99+' : action.badge}
          </Badge>
        )}
      </div>
      {open && action.renderPanel && (
        <div className="nb-admin-header-popover__panel" role="dialog" aria-label={action.label}>
          {action.renderPanel({ close: () => setOpen(false) })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// UserMenuPopover — same pattern for the optional user menu slot.
// ---------------------------------------------------------------------------
function UserMenuPopover({
  renderUserMenu,
  userAvatar,
}: {
  renderUserMenu: (props: { close: () => void }) => React.ReactNode;
  userAvatar?: React.ReactNode;
}) {
  const strings = useUiStrings();
  const { open, toggle, setOpen, containerRef } = useFloatingPanel();

  return (
    <div className="nb-admin-header-popover" ref={containerRef}>
      {userAvatar ? (
        // IconButton takes an icon class; an avatar is arbitrary content, so this mirrors its markup.
        <button
          type="button"
          className="nb-icon-button nb-admin-user-button"
          aria-label={strings.userMenu}
          aria-expanded={open}
          onClick={toggle}
        >
          {userAvatar}
        </button>
      ) : (
        <IconButton
          icon="ph ph-user-circle"
          label={strings.userMenu}
          aria-expanded={open}
          onClick={toggle}
        />
      )}
      {open && (
        <div className="nb-admin-header-popover__panel" role="dialog" aria-label={strings.userMenu}>
          {renderUserMenu({ close: () => setOpen(false) })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AdminHeader
// ---------------------------------------------------------------------------
export const AdminHeader = ({
  title,
  menuToggleEnabled,
  toggleMenu,
  className,
  actions = [],
  content,
  navigation,
  renderUserMenu,
  userAvatar,
  renderThemeSwitcher,
}: AdminHeaderProps) => {
  const strings = useUiStrings();

  return (
    <header className={['nb-admin-header-component', className].filter(Boolean).join(' ')}>
      <div
        className={[
          'nb-admin-header-toolbar',
          navigation ? 'nb-admin-header-toolbar--with-navigation' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        role="toolbar"
        aria-label={strings.mainToolbar}
      >
        <div className="nb-admin-header-toolbar__before">
          {menuToggleEnabled && (
            <IconButton
              className="nb-admin-menu-button"
              icon="ph ph-list"
              label={strings.toggleMenu}
              onClick={toggleMenu}
            />
          )}
          {title && <div className="nb-admin-header-title">{title}</div>}
        </div>
        {navigation && <div className="nb-admin-header-navigation">{navigation}</div>}
        {content && <div className="nb-admin-header-content">{content}</div>}
        <div className="nb-admin-header-toolbar__after">
          {renderThemeSwitcher?.()}
          {actions.map((action) => (
            <ActionPopover key={action.id} action={action} />
          ))}
          {renderUserMenu && (
            <UserMenuPopover renderUserMenu={renderUserMenu} userAvatar={userAvatar} />
          )}
        </div>
      </div>
    </header>
  );
};
