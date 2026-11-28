/**
 * Mount point and adapter interface for future A2UI (`@a2ui/lit`) generative UI surfaces.
 *
 * When `@a2ui/lit` and `@a2ui/web_core` are added, register a custom sketchbook
 * component catalog and bind incoming A2UI messages from the ADK agent here so the
 * tutor can render dynamic cards (e.g. etymology trees, synonym grids, comparison
 * tables, or mini-drills) right inside `#a2ui-surface-root`.
 */
export interface A2UISurfaceMessage {
  surfaceId: string;
  payload: unknown;
}

export interface A2UISurfaceHost {
  readonly container: HTMLElement;
  mount(message: A2UISurfaceMessage): void;
  clear(): void;
}

export function createA2UISurfaceHost(container: HTMLElement): A2UISurfaceHost {
  return {
    container,
    mount(message: A2UISurfaceMessage): void {
      // Placeholder hook: stays hidden until a real `@a2ui/lit` renderer is wired in.
      container.dataset.lastSurfaceId = message.surfaceId;
      container.classList.remove("hidden");
    },
    clear(): void {
      container.replaceChildren();
      delete container.dataset.lastSurfaceId;
      container.classList.add("hidden");
    }
  };
}
