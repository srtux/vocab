export interface ElementProps {
  className?: string;
  text?: string;
  style?: string;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  title?: string;
  dataset?: Record<string, string | number>;
  attrs?: Record<string, string>;
}

/**
 * Creates an HTML element with safe DOM APIs only (never parses HTML strings).
 * Strings passed in `children` are appended as text nodes.
 */
export function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.className) node.className = props.className;
  if (props.text !== undefined) node.textContent = props.text;
  if (props.style) node.style.cssText = props.style;
  if (props.title) node.title = props.title;
  if (props.type && "type" in node) {
    (node as HTMLButtonElement).type = props.type;
  }
  if (props.disabled && "disabled" in node) {
    (node as HTMLButtonElement).disabled = true;
  }
  if (props.dataset) {
    for (const [key, value] of Object.entries(props.dataset)) {
      node.dataset[key] = String(value);
    }
  }
  if (props.attrs) {
    for (const [key, value] of Object.entries(props.attrs)) {
      node.setAttribute(key, value);
    }
  }
  node.append(...children);
  return node;
}

/** Returns an existing DOM element by ID or throws loudly if markup drifted. */
export function requireEl<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required element #${id}`);
  return el as T;
}
