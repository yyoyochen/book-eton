// The app's confirm: a native <dialog> behaving like an alert dialog. Focus starts on the safe choice;
// Escape, the backdrop, Android back and leaving the screen all cancel.
import { openLayer } from './layers';
import { h } from './ui';
import { t } from './i18n';

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string; // a specific verb (Delete, Retake, Leave), never OK
  cancelLabel?: string;
  danger?: boolean;
}

let showing = false;
let count = 0;

/** Resolves true only if the confirm button is pressed. While one is open, further calls resolve false. */
export function confirmDialog({ title, body, confirmLabel, cancelLabel, danger }: ConfirmOptions): Promise<boolean> {
  if (showing) return Promise.resolve(false);
  showing = true;
  const opener = document.activeElement as HTMLElement | null;
  const id = 'confirm-' + ++count;
  return new Promise((resolve) => {
    let done = false;
    const cancel = h('button', { type: 'button', autofocus: true, onclick: () => finish(false) }, cancelLabel ?? t('Cancel'));
    const accept = h('button', { type: 'button', class: danger ? 'destructive' : 'primary', onclick: () => finish(true) }, confirmLabel);
    const dialog = h('dialog', { class: 'confirm', role: 'alertdialog', 'aria-labelledby': id + '-title', 'aria-describedby': body ? id + '-body' : undefined },
      h('div', { class: 'confirm-box' },
        h('h2', { id: id + '-title' }, title),
        body ? h('p', { class: 'confirm-body', id: id + '-body', tabindex: '0' }, body) : null,
        h('div', { class: 'confirm-actions' }, cancel, accept)));
    // The dialog box itself has no area of its own, so a press that both starts and ends on it is on the backdrop.
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => { pressedOutside = e.target === dialog; });
    dialog.addEventListener('click', (e) => { if (e.target === dialog && pressedOutside) finish(false); });
    let release = () => {};
    const leave = () => finish(false);
    window.addEventListener('hashchange', leave);
    dialog.addEventListener('close', () => finish(false)); // Escape and Android back
    // Our own buttons answer at once: the close event waits for the next frame, which a hidden page doesn't draw.
    function finish(confirmed: boolean) {
      if (done) return;
      done = true;
      window.removeEventListener('hashchange', leave);
      release();
      dialog.close();
      dialog.remove();
      showing = false;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      resolve(confirmed);
    }
    document.body.append(dialog);
    dialog.showModal();
    release = openLayer(leave);   // Back is the same as Cancel
    cancel.focus();
  });
}
