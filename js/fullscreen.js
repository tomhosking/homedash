import { icon, iconButton } from './ui.js';

// Safari before 16.4 only has the prefixed names. iPhones have neither, so they get no button.
const page = document.documentElement;
const enter = page.requestFullscreen ?? page.webkitRequestFullscreen;
const leave = document.exitFullscreen ?? document.webkitExitFullscreen;
const isFull = () => Boolean(document.fullscreenElement ?? document.webkitFullscreenElement);

export function setUpFullscreen() {
  if (!enter || !(document.fullscreenEnabled ?? document.webkitFullscreenEnabled)) return '';
  const toggle = iconButton('expand', '', async () => {
    try {
      await (isFull() ? leave.call(document) : enter.call(page));
    } catch (error) {
      console.warn(error);
    }
  });
  const render = () => {
    const label = isFull() ? 'Leave full screen' : 'Full screen';
    toggle.replaceChildren(icon(isFull() ? 'shrink' : 'expand'));
    Object.assign(toggle, { title: label, ariaLabel: label });
  };
  render();
  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, render);
  return toggle;
}
