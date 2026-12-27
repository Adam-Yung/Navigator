import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activateElement } from '../src/content/activate';

const TYPES = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
let seen: MouseEvent[] = [];
const record = (e: Event) => seen.push(e as MouseEvent);

function setup(html: string, underPointer?: string): HTMLElement {
  document.body.innerHTML = html;
  const el = document.getElementById('el') as HTMLElement;
  el.getBoundingClientRect = () => new DOMRect(100, 40, 200, 20);
  (document as any).elementFromPoint = () => (underPointer ? document.getElementById(underPointer) : null);
  return el;
}

describe('activateElement: one left click', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom does not accept vitest's window as an event's view.
    vi.spyOn(document, 'defaultView', 'get').mockReturnValue(null);
    seen = [];
    for (const t of TYPES) document.addEventListener(t, record, true);
  });
  afterEach(() => {
    for (const t of TYPES) document.removeEventListener(t, record, true);
    delete (document as any).elementFromPoint;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('presses, releases and clicks at the same point, as a mouse click', () => {
    activateElement(setup('<div id="el" role="link">Mail</div>'));
    expect(seen.map((e) => e.type)).toEqual(TYPES);
    for (const e of seen) expect([e.clientX, e.clientY, e.button]).toEqual([200, 50, 0]);
    expect(seen[4].detail).toBe(1);
  });

  it('acts on what is under the pointer inside the target', () => {
    activateElement(setup('<div id="el" role="link"><span id="in">Mail</span></div>', 'in'));
    expect(seen.every((e) => (e.target as HTMLElement).id === 'in')).toBe(true);
  });

  it('never presses a separate control inside the target, or something covering it', () => {
    activateElement(setup('<div id="el" role="link"><button id="more">…</button></div>', 'more'));
    activateElement(setup('<div id="el" role="link">Mail</div><div id="cover"></div>', 'cover'));
    expect(seen).toHaveLength(10);
    expect(seen.every((e) => (e.target as HTMLElement).id === 'el')).toBe(true);
  });

  it('still clicks when the press redraws the inside of the target', () => {
    const el = setup('<div id="el" role="link"><span id="in">Mail</span></div>', 'in');
    el.addEventListener('mousedown', () => el.replaceChildren('Mail'));
    activateElement(el);
    expect(seen.map((e) => e.type)).toEqual(TYPES);
  });

  it('keeps the default action of a click', () => {
    const box = setup('<input id="el" type="checkbox">') as HTMLInputElement;
    activateElement(box);
    expect(box.checked).toBe(true);
  });
});
