import type { I18n } from '@/i18n/index.ts';
import { createModalManager } from './modal.ts';

export function mountModalDemo(parent: HTMLElement, i18n: I18n): void {
  const { t } = i18n;
  const modal = createModalManager(i18n);
  const trigger = document.createElement('button');
  trigger.className = 'btn';
  trigger.type = 'button';
  trigger.textContent = t('modal.demo.open');
  trigger.addEventListener('click', () => {
    const text = document.createElement('p');
    text.textContent = t('modal.demo.body');
    void modal.open({
      title: t('modal.demo.title'),
      content: text,
      actions: [{ label: t('modal.demo.done'), value: 'done', primary: true }],
    });
  });
  parent.append(trigger);
}
