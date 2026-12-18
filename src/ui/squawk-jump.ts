/**
 * Floating quiet "Jump to latest" chip (`.sq-jump`) for Squawk (`squawk-panel.ts`).
 * Observes the newest feed item (`feed.firstElementChild`, since Squawk is newest-on-top) and
 * appears only when scrolled past one screen away from the latest item while unread messages exist.
 */
import { prefersReducedMotion } from "./document-prefs";
import { button, writeAttr, writeHidden, writeText } from "./dom";

export interface SquawkJumpView {
  readonly element: HTMLButtonElement;
  update(unreadCount: number): void;
  destroy(): void;
}

function reducedMotion(): boolean {
  return document.documentElement.dataset["reducedMotion"] === "true" || prefersReducedMotion();
}

class SquawkJumpController implements SquawkJumpView {
  readonly element = button("sq-jump");
  private readonly observer: IntersectionObserver | null;
  private unread = 0;
  private topVisible = true;
  private observedNode: Element | null = null;

  constructor(private readonly feed: HTMLElement) {
    this.element.hidden = true;
    this.observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              const first = entries[0];
              if (!first) return;
              this.topVisible = first.isIntersecting;
              this.sync();
            },
            { root: feed, threshold: 0.05 },
          );
    this.feed.addEventListener("scroll", this.onScroll, { passive: true });
    this.element.addEventListener("click", this.onClick);
  }

  update(unreadCount: number): void {
    this.unread = unreadCount;
    const head = this.feed.firstElementChild;
    if (this.observer && head !== this.observedNode) {
      if (this.observedNode) this.observer.unobserve(this.observedNode);
      this.observedNode = head;
      if (head) this.observer.observe(head);
    }
    this.sync();
  }

  destroy(): void {
    this.observer?.disconnect();
    this.feed.removeEventListener("scroll", this.onScroll);
    this.element.removeEventListener("click", this.onClick);
    this.element.remove();
  }

  private sync(): void {
    const farEnough =
      !this.topVisible && this.feed.scrollTop > Math.max(120, this.feed.clientHeight);
    const show = this.unread > 0 && farEnough;
    writeHidden(this.element, !show);
    if (!show) return;
    writeText(this.element, `${String(this.unread)} new ↑`);
    writeAttr(
      this.element,
      "aria-label",
      `Jump to ${String(this.unread)} new ${this.unread === 1 ? "message" : "messages"}`,
    );
  }

  private readonly onScroll = (): void => {
    if (this.feed.scrollTop <= 8) this.topVisible = true;
    this.sync();
  };

  private readonly onClick = (): void => {
    this.feed.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  };
}

/** Creates the `.sq-jump` chip wired to `feed` via `IntersectionObserver` + scroll fallback. */
export function createSquawkJump(feed: HTMLElement): SquawkJumpView {
  return new SquawkJumpController(feed);
}
