"use client";

import type { KeyboardEvent, ReactElement, ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  SIGNAL_CONSENT_OPEN_EVENT,
  SIGNAL_SCROLL_LOCK_EVENT,
} from "../consent/constants";
import {
  defaultConsent,
  readConsent,
  type StorageConfig,
  writeConsent,
} from "../consent/storage";

export interface CookieBannerCopy {
  title: string;
  description: ReactNode;
  acceptAll: string;
  essentialOnly: string;
}

export interface CookieBannerProps {
  copy: CookieBannerCopy;
  /** When false, banner never shows. */
  enabled?: boolean;
  storage?: StorageConfig;
  /** Replaces the card styles. */
  className?: string;
  /** Replaces the full-screen scrim styles. */
  overlayClassName?: string;
  /** Replaces the accept button styles. */
  acceptClassName?: string;
  /** Replaces the essential-only button styles. */
  essentialClassName?: string;
  /** Accept All is first. Essential only is first when false. */
  acceptFirstOnMobile?: boolean;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

const DEFAULT_OVERLAY =
  "fixed inset-0 z-[100] flex items-center justify-center bg-ink/75 p-4 backdrop-blur-sm";
const DEFAULT_CARD =
  "w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-ink shadow-[0_32px_90px_-24px_rgb(0_0_0/0.65)] outline-none sm:p-8";
const DEFAULT_ACCEPT =
  "w-full rounded-full bg-accent px-4 py-3 font-semibold text-sm text-white transition-colors hover:bg-accent-hover";
const DEFAULT_ESSENTIAL =
  "w-full rounded-full border border-line px-4 py-3 font-semibold text-ink text-sm transition-colors hover:bg-canvas";

/**
 * Copy-agnostic consent wall. The page stays blocked until the visitor chooses.
 * Wire i18n / policy links via `copy.description`.
 */
export function CookieBanner({
  copy,
  enabled = true,
  storage,
  className,
  overlayClassName,
  acceptClassName,
  essentialClassName,
  acceptFirstOnMobile = true,
}: CookieBannerProps): ReactElement | null {
  const [visible, setVisible] = useState(false);
  const portalRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      return;
    }

    const sync = () => {
      setVisible(readConsent(storage) === null);
    };
    sync();

    const onOpen = () => setVisible(true);
    window.addEventListener(SIGNAL_CONSENT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(SIGNAL_CONSENT_OPEN_EVENT, onOpen);
  }, [enabled, storage]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.dispatchEvent(
      new CustomEvent(SIGNAL_SCROLL_LOCK_EVENT, { detail: true })
    );

    const portal = portalRef.current;
    const inert: Element[] = [];
    const children = document.body.children;
    for (let index = 0; index < children.length; index++) {
      const child = children.item(index);
      if (!child || child === portal || (portal && child.contains(portal))) {
        continue;
      }
      if (child.hasAttribute("inert")) {
        continue;
      }
      child.setAttribute("inert", "");
      inert.push(child);
    }

    dialogRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.dispatchEvent(
        new CustomEvent(SIGNAL_SCROLL_LOCK_EVENT, { detail: false })
      );
      for (const element of inert) {
        element.removeAttribute("inert");
      }
    };
  }, [visible]);

  if (!visible) {
    return null;
  }

  const acceptAll = () => {
    writeConsent(
      defaultConsent({ analytics: true, marketing: true }, storage),
      storage
    );
    setVisible(false);
  };

  const essentialOnly = () => {
    writeConsent(
      defaultConsent({ analytics: false, marketing: false }, storage),
      storage
    );
    setVisible(false);
  };

  const acceptOrder = acceptFirstOnMobile ? "order-1" : "order-2";
  const essentialOrder = acceptFirstOnMobile ? "order-2" : "order-1";

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const root = dialogRef.current;
    if (!root) {
      return;
    }
    const nodes = root.querySelectorAll<HTMLElement>(FOCUSABLE);
    const focusable: HTMLElement[] = [];
    for (let index = 0; index < nodes.length; index++) {
      const node = nodes.item(index);
      if (node) {
        focusable.push(node);
      }
    }
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div
      className={overlayClassName ?? DEFAULT_OVERLAY}
      ref={portalRef}
    >
      <div
        aria-describedby={descriptionId}
        aria-labelledby={titleId}
        aria-modal="true"
        className={className ?? DEFAULT_CARD}
        onKeyDown={onKeyDown}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <p
          className="font-display font-semibold text-xl"
          id={titleId}
        >
          {copy.title}
        </p>
        <div
          className="mt-3 text-mute text-sm leading-relaxed"
          id={descriptionId}
        >
          {copy.description}
        </div>
        <div className="mt-6 flex flex-col gap-3">
          <button
            className={`${acceptOrder} ${acceptClassName ?? DEFAULT_ACCEPT}`}
            onClick={acceptAll}
            type="button"
          >
            {copy.acceptAll}
          </button>
          <button
            className={`${essentialOrder} ${essentialClassName ?? DEFAULT_ESSENTIAL}`}
            onClick={essentialOnly}
            type="button"
          >
            {copy.essentialOnly}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
