/** Tab goes around the buttons of the dialog and never reaches the page behind it. */
export function keepFocusInside(dialog: HTMLElement, event: KeyboardEvent) {
  const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button:enabled"));
  const focusedIndex = buttons.findIndex((button) => button === document.activeElement);
  const step = event.shiftKey ? -1 : 1;
  const firstIndex = event.shiftKey ? buttons.length - 1 : 0;
  const nextIndex = focusedIndex === -1 ? firstIndex : (focusedIndex + step + buttons.length) % buttons.length;
  event.preventDefault();
  (buttons[nextIndex] ?? dialog).focus();
}
