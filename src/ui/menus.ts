const MENU_SELECTOR = "details.menu";

/** Returns true when keyboard focus sits on a menu or disclosure control. */
export function isMenuFocused(active: Element | null): boolean {
  if (!active) return false;
  return active.tagName === "SUMMARY" || active.closest(MENU_SELECTOR) !== null;
}

/**
 * Wires popover behavior for every `<details class="menu">` under `root`:
 * only one menu stays open, and a menu closes on outside click, on Escape
 * (returning focus to its button), or after one of its actions is chosen.
 * Buttons marked `data-menu-keep` (toggles) leave the menu open.
 *
 * @returns A function that removes the listeners again.
 */
export function initMenus(root: Document = document): () => void {
  const menus = Array.from(root.querySelectorAll<HTMLDetailsElement>(MENU_SELECTOR));
  const controller = new AbortController();
  const { signal } = controller;

  const closeAll = (except?: HTMLDetailsElement): void => {
    for (const menu of menus) {
      if (menu !== except) menu.open = false;
    }
  };

  for (const menu of menus) {
    menu.addEventListener(
      "toggle",
      () => {
        if (menu.open) closeAll(menu);
      },
      { signal }
    );
    menu.addEventListener(
      "click",
      (e) => {
        // The clicked item may already be detached by its own handler (menus that re-render),
        // so match on the event target itself rather than walking up to the document.
        const target = e.target instanceof Element ? e.target : null;
        const item = target?.closest("button.menu-item");
        if (item && !item.hasAttribute("data-menu-keep")) {
          menu.open = false;
        }
      },
      { signal }
    );
  }

  root.addEventListener(
    "click",
    (e) => {
      const target = e.target instanceof Node ? e.target : null;
      for (const menu of menus) {
        if (menu.open && !(target && menu.contains(target))) menu.open = false;
      }
    },
    { signal }
  );

  root.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape") return;
      const openMenu = menus.find((menu) => menu.open);
      if (!openMenu) return;
      openMenu.open = false;
      openMenu.querySelector<HTMLElement>(":scope > summary")?.focus();
    },
    { signal }
  );

  return () => controller.abort();
}
