import './toast.css';

const DISPLAY_MS = 6000;

export function createToast() {
  const element = document.createElement('div');
  element.className = 'toast-region';
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'polite');
  element.setAttribute('aria-atomic', 'true');
  let timer: ReturnType<typeof setTimeout> | undefined;

  function hide(): void {
    clearTimeout(timer);
    timer = undefined;
    element.replaceChildren();
  }

  function show(message: string, onExpire: () => void): void {
    clearTimeout(timer);
    const toast = document.createElement('span');
    toast.className = 'toast';
    toast.textContent = message;
    element.replaceChildren(toast);
    timer = setTimeout(() => {
      hide();
      onExpire();
    }, DISPLAY_MS);
  }

  return { element, show, hide };
}
