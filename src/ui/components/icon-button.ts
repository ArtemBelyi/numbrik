interface IconButtonOptions {
  icon: string;
  label: string;
  onClick: () => void;
  primary?: boolean;
  iconOnly?: boolean;
}

export function createIconButton(options: IconButtonOptions) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'btn';
  element.classList.toggle('btn--primary', options.primary === true);

  const icon = document.createElement('span');
  icon.className = 'btn__icon';
  icon.setAttribute('aria-hidden', 'true');
  const label = options.iconOnly ? null : document.createElement('span');
  element.append(icon);
  if (label) element.append(label);
  element.addEventListener('click', options.onClick);

  function setAppearance(url: string, text: string): void {
    icon.style.maskImage = `url("${url}")`;
    if (label) label.textContent = text;
    element.setAttribute('aria-label', text);
    if (options.iconOnly) element.title = text;
  }

  setAppearance(options.icon, options.label);
  return { element, setAppearance };
}
