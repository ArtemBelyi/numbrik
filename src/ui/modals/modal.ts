import type { I18n } from '@/i18n/index.ts';
import './modal.css';

interface ModalAction {
  label: string;
  value: string;
  primary?: boolean;
}

interface ModalOptions {
  title: string;
  content: Node;
  actions?: readonly ModalAction[];
}

interface ModalRequest {
  options: ModalOptions;
  resolve: (value: string | null) => void;
}

const TAB_STOPS = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

function tabStops(dialog: HTMLDialogElement): HTMLElement[] {
  const visible = [...dialog.querySelectorAll<HTMLElement>(TAB_STOPS)].filter((element) =>
    (element.tabIndex >= 0 || (element.isContentEditable && !element.hasAttribute('tabindex'))) &&
    !element.matches(':disabled') && !element.closest('[inert]') &&
    element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible',
  );
  const tabbable = visible.filter((element) => {
    if (!(element instanceof HTMLInputElement) || element.type !== 'radio' || !element.name || element.checked) {
      return true;
    }
    return !visible.some((candidate) =>
      candidate instanceof HTMLInputElement && candidate.type === 'radio' && candidate.checked &&
      candidate.name === element.name && candidate.form === element.form,
    );
  });
  const order = (element: HTMLElement) => element.tabIndex > 0 ? element.tabIndex : Infinity;
  return tabbable.sort((first, second) => order(first) - order(second));
}

function trapTab(dialog: HTMLDialogElement, event: KeyboardEvent): void {
  if (event.key !== 'Tab' || event.defaultPrevented) return;
  const stops = tabStops(dialog);
  const edge = event.shiftKey ? stops[0] : stops.at(-1);
  const target = event.shiftKey ? stops.at(-1) : stops[0];
  const focused = document.activeElement;
  if (!target || focused === edge || !stops.some((stop) => stop === focused)) {
    event.preventDefault();
    target?.focus();
  }
}

function onBackdrop(event: MouseEvent, dialog: HTMLDialogElement): boolean {
  if (event.target !== dialog) return false;
  const { top, right, bottom, left } = dialog.getBoundingClientRect();
  return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
}

export function createModalManager({ t }: I18n) {
  const queue: ModalRequest[] = [];
  let active = false;
  let opener: HTMLElement | null = null;
  let id = 0;

  function showNext(): void {
    const request = queue.shift();
    if (!request) {
      const previousOpener = opener;
      active = false;
      opener = null;
      if (previousOpener?.isConnected) previousOpener.focus({ preventScroll: true });
      return;
    }
    active = true;

    const { title, content, actions } = request.options;
    const dialog = document.createElement('dialog');
    dialog.className = 'modal';
    dialog.setAttribute('aria-modal', 'true');

    const header = document.createElement('header');
    header.className = 'modal__header';
    const heading = document.createElement('h2');
    heading.id = `modal-title-${++id}`;
    heading.textContent = title;
    dialog.setAttribute('aria-labelledby', heading.id);

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'modal__close';
    close.setAttribute('aria-label', t('modal.close'));
    close.addEventListener('click', () => dialog.close());
    header.append(heading, close);

    const body = document.createElement('div');
    body.className = 'modal__body';
    body.append(content);
    dialog.append(header, body);

    if (actions?.length) {
      const footer = document.createElement('footer');
      footer.className = 'modal__actions';
      for (const action of actions) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = action.primary ? 'btn btn--primary' : 'btn';
        button.textContent = action.label;
        button.addEventListener('click', () => dialog.close(action.value));
        footer.append(button);
      }
      dialog.append(footer);
    }

    let pointerStartedOnBackdrop = false;
    dialog.addEventListener('pointerdown', (event) => {
      pointerStartedOnBackdrop = onBackdrop(event, dialog);
    });
    dialog.addEventListener('click', (event) => {
      if (pointerStartedOnBackdrop && onBackdrop(event, dialog)) dialog.close();
      pointerStartedOnBackdrop = false;
    });
    dialog.addEventListener('keydown', (event) => trapTab(dialog, event));
    dialog.addEventListener('close', () => {
      dialog.remove();
      request.resolve(dialog.returnValue || null);
      showNext();
    }, { once: true });

    document.body.append(dialog);
    // showModal makes the rest of the document inert and handles Escape.
    dialog.showModal();
  }

  function open(options: ModalOptions): Promise<string | null> {
    return new Promise((resolve) => {
      queue.push({ options, resolve });
      if (!active) {
        opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        showNext();
      }
    });
  }

  return { open };
}
