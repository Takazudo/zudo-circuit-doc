"use client";

/** @jsxRuntime automatic */
/** @jsxImportSource @takazudo/zfb/zudo-react */

import { getScope, type Child, type ReadonlySignal, type Ref } from "@takazudo/zfb/zudo-react";

import { ENLARGE_DIALOG_STYLE } from "@takazudo/zudo-doc/island-types";
import { AFTER_NAVIGATE_EVENT } from "@takazudo/zudo-doc/transitions";
import { modalDialog } from "@takazudo/zudo-doc/use-modal-dialog";

export type PreviewEnlargeDialogProps = {
  readonly children: Child;
  readonly isOpen: ReadonlySignal<boolean>;
  readonly onClose: () => void;
  readonly returnFocusRef: Ref<HTMLElement>;
  readonly title: string;
  readonly variant: "footprint" | "model";
};

/** Shared native-dialog chrome for the controlled component preview adapters. */
export function PreviewEnlargeDialog({
  children,
  isOpen,
  onClose,
  returnFocusRef,
  title,
  variant,
}: PreviewEnlargeDialogProps) {
  const { dialogRef, handleBackdropClick } = modalDialog(getScope(), {
    isOpen,
    onClose,
    navigateEvent: AFTER_NAVIGATE_EVENT,
    backdropClickClose: true,
    manageFocus: true,
    returnFocusRef,
  });

  return (
    <dialog
      ref={dialogRef}
      class={`zcd-preview-dialog zcd-preview-dialog--${variant}`}
      style={ENLARGE_DIALOG_STYLE}
      aria-label={title}
      data-component-preview-dialog={variant}
      on:click={handleBackdropClick}
      on:toggle={(event) => {
        // Chrome can close a modal after an earlier Escape without firing
        // `close`. `toggle` still reports the closed state, so the controlled
        // preview unmounts and the enlarge control can open the dialog again.
        if (event.newState === "closed" && isOpen.value) onClose();
      }}
      on:keydown={(event) => {
        if (event.key !== "Tab") return;
        const dialog = event.currentTarget;
        const focusable = [...dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]),a[href],[tabindex]:not([tabindex="-1"]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])',
        )].filter((element) => element.getClientRects().length > 0);
        const first = focusable.at(0);
        const last = focusable.at(-1);
        if (first === undefined || last === undefined) {
          event.preventDefault();
          dialog.focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      <button
        type="button"
        class="zcd-preview-dialog__close"
        aria-label={`Close enlarged ${variant} preview`}
        on:click={() => dialogRef.current?.close()}
      >
        <svg
          class="zcd-preview-dialog__close-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M5 5l14 14M19 5L5 19" />
        </svg>
      </button>
      <div class="zcd-preview-dialog__content">
        {children}
      </div>
    </dialog>
  );
}
