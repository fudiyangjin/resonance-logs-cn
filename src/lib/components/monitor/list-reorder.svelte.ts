/**
 * @file Drag-to-reorder for `EntryList`: a row is dragged by its handle
 * (pointer events: WebView2 under Tauri swallows HTML5 drag and drop), the
 * other rows move aside, and the list's own edit runs once on release.
 * The handle also moves its row a step with Alt+↑/↓, and the row's ↑↓
 * buttons go through `move`. Geometry lives in `reorder-geometry.ts`.
 */
import { getContext, setContext, tick } from "svelte";
import type { Attachment } from "svelte/attachments";
import { dropIndex, edgeScrollSpeed, rowOffset } from "./reorder-geometry";

/** Pointer travel (px) before a press on the handle becomes a drag. */
const DRAG_THRESHOLD_PX = 4;

/** The row control that keeps focus after a step: its handle or arrows. */
export type ReorderFocus = "handle" | "up" | "down";

type ListReorderOptions = {
  /** The list's order; a change during a drag cancels it. */
  signature: () => string;
  /** Moves the row at `from` to `to`: the list's own edit. */
  commit: (from: number, to: number) => void;
};

type Press = {
  pointerId: number;
  element: HTMLElement;
  index: number;
  startX: number;
  startY: number;
};

/** Measured when the drag begins, in list coordinates. */
type Drag = {
  signature: string;
  /** Pointer y at the press. */
  grabY: number;
  tops: number[];
  mids: number[];
  height: number;
  /** The dragged row's height plus the row gap. */
  slot: number;
  minDelta: number;
  maxDelta: number;
  scroller: HTMLElement | null;
  /** Latest pointer y, client coordinates. */
  pointerY: number;
  frame: number;
};

export class ListReorder {
  /** Index of the dragged row; -1 while idle. */
  from = $state(-1);
  /** Where the dragged row would land. */
  to = $state(-1);
  /** The dragged row's offset from its place, px. */
  delta = $state(0);

  #options: ListReorderOptions;
  #list: HTMLElement | null = null;
  #press: Press | null = null;
  #drag: Drag | null = null;

  constructor(options: ListReorderOptions) {
    this.#options = options;
  }

  get active(): boolean {
    return this.from !== -1;
  }

  /** On the element holding the rows, one child per row. */
  list: Attachment<HTMLElement> = (node) => {
    this.#list = node;
    return () => {
      this.#cancel();
      if (this.#list === node) this.#list = null;
    };
  };

  /** A row's drag handle; `getIndex` reads the row's current place. */
  handle(getIndex: () => number): Attachment<HTMLElement> {
    return (node) => {
      const down = (event: PointerEvent) => {
        if (event.button !== 0 || this.#press) return;
        event.preventDefault();
        node.setPointerCapture(event.pointerId);
        this.#press = {
          pointerId: event.pointerId,
          element: node,
          index: getIndex(),
          startX: event.clientX,
          startY: event.clientY,
        };
      };
      const move = (event: PointerEvent) => {
        const press = this.#press;
        if (press?.pointerId !== event.pointerId) return;
        if (this.#drag) {
          this.#drag.pointerY = event.clientY;
        } else if (
          Math.hypot(
            event.clientX - press.startX,
            event.clientY - press.startY,
          ) > DRAG_THRESHOLD_PX
        ) {
          this.#begin(press, event.clientY);
        }
      };
      const up = (event: PointerEvent) => {
        if (this.#press?.pointerId === event.pointerId) this.#finish();
      };
      const lost = (event: PointerEvent) => {
        if (this.#press?.pointerId === event.pointerId) this.#cancel();
      };
      const keydown = (event: KeyboardEvent) => {
        const step =
          event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (!event.altKey || step === 0) return;
        event.preventDefault();
        const index = getIndex();
        this.move(index, index + step, "handle");
      };
      node.addEventListener("pointerdown", down);
      node.addEventListener("pointermove", move);
      node.addEventListener("pointerup", up);
      node.addEventListener("pointercancel", lost);
      node.addEventListener("lostpointercapture", lost);
      node.addEventListener("keydown", keydown);
      return () => {
        if (this.#press?.element === node) this.#cancel();
        node.removeEventListener("pointerdown", down);
        node.removeEventListener("pointermove", move);
        node.removeEventListener("pointerup", up);
        node.removeEventListener("pointercancel", lost);
        node.removeEventListener("lostpointercapture", lost);
        node.removeEventListener("keydown", keydown);
      };
    };
  }

  /**
   * Moves the row at `from` to `to` at once (arrow buttons, Alt+↑/↓), then
   * gives focus back to the same control of the moved row.
   */
  move(from: number, to: number, focus: ReorderFocus): void {
    const count = this.#list?.children.length ?? 0;
    if (this.#press || to === from || to < 0 || to >= count) return;
    this.#options.commit(from, to);
    void tick().then(() => {
      const row = this.#list?.children[to];
      const target = row?.querySelector<HTMLButtonElement>(
        `[data-reorder="${focus}"]`,
      );
      const handle = row?.querySelector<HTMLElement>('[data-reorder="handle"]');
      (target && !target.disabled ? target : handle)?.focus();
    });
  }

  /** How far the row at `index` is drawn off its place, px. */
  offset(index: number): number {
    if (this.from === -1) return 0;
    if (index === this.from) return this.delta;
    return rowOffset(index, this.from, this.to, this.#drag?.slot ?? 0);
  }

  #begin(press: Press, pointerY: number): void {
    const list = this.#list;
    const listTop = list?.getBoundingClientRect().top ?? 0;
    const rects = list
      ? Array.from(list.children, (child) => child.getBoundingClientRect())
      : [];
    const from = press.index;
    const own = rects[from];
    const first = rects[0];
    const last = rects.at(-1);
    if (!list || !own || !first || !last) {
      this.#cancel();
      return;
    }
    const tops = rects.map((rect) => rect.top - listTop);
    const gap = rects[1] ? rects[1].top - first.bottom : 0;
    this.#drag = {
      signature: this.#options.signature(),
      grabY: press.startY - listTop,
      tops,
      mids: rects.map((rect, index) => tops[index]! + rect.height / 2),
      height: own.height,
      slot: own.height + gap,
      minDelta: first.top - own.top,
      maxDelta: last.bottom - own.bottom,
      scroller: scrollParent(list),
      pointerY,
      frame: requestAnimationFrame(this.#frame),
    };
    window.addEventListener("keydown", this.#escape, true);
    this.from = from;
    this.to = from;
    this.delta = 0;
  }

  /** One frame of a drag: auto-scroll, follow the pointer, find the spot. */
  #frame = (): void => {
    const drag = this.#drag;
    const list = this.#list;
    if (!drag || !list) return;
    if (this.#options.signature() !== drag.signature) {
      this.#cancel();
      return;
    }
    if (drag.scroller) {
      const bounds = drag.scroller.getBoundingClientRect();
      const speed = edgeScrollSpeed(drag.pointerY, bounds.top, bounds.bottom);
      if (speed !== 0) drag.scroller.scrollTop += speed;
    }
    const y = drag.pointerY - list.getBoundingClientRect().top;
    const delta = Math.min(
      drag.maxDelta,
      Math.max(drag.minDelta, y - drag.grabY),
    );
    const top = drag.tops[this.from]! + delta;
    this.delta = delta;
    this.to = dropIndex(drag.mids, this.from, top, top + drag.height);
    drag.frame = requestAnimationFrame(this.#frame);
  };

  #escape = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    this.#cancel();
  };

  /** Ends the press; a drag that moved its row commits once. */
  #finish(): void {
    const drag = this.#drag;
    const { from, to } = this;
    this.#cancel();
    if (drag && to !== from && this.#options.signature() === drag.signature) {
      this.#options.commit(from, to);
    }
  }

  #cancel(): void {
    const press = this.#press;
    const drag = this.#drag;
    this.#press = null;
    this.#drag = null;
    if (drag) {
      cancelAnimationFrame(drag.frame);
      window.removeEventListener("keydown", this.#escape, true);
    }
    if (press?.element.hasPointerCapture(press.pointerId)) {
      press.element.releasePointerCapture(press.pointerId);
    }
    this.from = -1;
    this.to = -1;
    this.delta = 0;
  }
}

function scrollParent(node: HTMLElement): HTMLElement | null {
  for (
    let element = node.parentElement;
    element;
    element = element.parentElement
  ) {
    const { overflowY } = getComputedStyle(element);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      element.scrollHeight > element.clientHeight
    ) {
      return element;
    }
  }
  return null;
}

/** What a row of a reorderable `EntryList` knows about its place. */
export type ReorderRow = {
  index: number;
  count: number;
  handle: Attachment<HTMLElement>;
  move: (to: number, focus: ReorderFocus) => void;
};

const ROW_KEY = Symbol("reorder-row");

/**
 * Set by every `EntryList` row, `null` when its list cannot be reordered,
 * so a list nested inside a row does not inherit the outer row's place.
 */
export function setReorderRow(read: () => ReorderRow | null): void {
  setContext(ROW_KEY, read);
}

/** The enclosing list row's place; `null` outside a reorderable list. */
export function getReorderRow(): (() => ReorderRow | null) | undefined {
  return getContext<(() => ReorderRow | null) | undefined>(ROW_KEY);
}
