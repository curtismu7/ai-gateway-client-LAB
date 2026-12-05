import React from 'react';

// TopMenu repeats children in its desktop row and its phone sheet. After the
// in-sheet tab's own React handler runs, invoke the canonical menu's close
// control without recreating the clicked tab's ancestors before its dispatch.
export default function SheetNavigation({ children, sheetOnly = false }) {
  return (
    <>
      {!sheetOnly && <nav className="shell-nav shell-nav--desktop">{children}</nav>}
      <span
        className="top-menu__sheet-nav"
        aria-hidden="true"
        onClick={(event) => {
          if (!event.target.closest('button')) return;
          const menu = event.currentTarget.closest('.top-menu')?.querySelector('[data-testid="menu-button"]');
          if (menu?.getAttribute('aria-expanded') === 'true') menu.click();
        }}
      >
        <nav className="shell-nav">{children}</nav>
      </span>
    </>
  );
}
