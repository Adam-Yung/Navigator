import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/content/hover-manager', () => ({ revealElement: () => {} }));

import { activateElement } from '../src/content/activate';

// jsdom has no layout: say what a mouse would hit at the target's centre.
function hitAtCentre(id: string): void {
  (document as any).elementFromPoint = () => document.getElementById(id);
}

function clicksOn(id: string): () => number {
  const spy = vi.fn();
  document.getElementById(id)?.addEventListener('click', spy);
  return () => spy.mock.calls.length;
}

describe('a pick clicks where a mouse would', () => {
  // jsdom rejects vitest's global `window` as an event's view, which every browser accepts: leave it out here.
  beforeEach(() => {
    for (const name of ['MouseEvent', 'PointerEvent'] as const) {
      const Real = globalThis[name];
      vi.stubGlobal(
        name,
        class extends Real {
          constructor(type: string, { view: _view, ...init }: MouseEventInit) {
            super(type, init);
          }
        },
      );
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (document as any).elementFromPoint;
  });

  it('reaches a handler on an element inside the target', () => {
    document.body.innerHTML = '<div id="target" role="button"><span id="inner">Open</span></div>';
    hitAtCentre('inner');
    const inner = clicksOn('inner');
    activateElement(document.getElementById('target') as HTMLElement);
    expect(inner()).toBe(1);
  });

  it('leaves a separate control inside the target alone', () => {
    document.body.innerHTML =
      '<div id="target" role="button">Row <button id="del"><span id="x">x</span></button></div>';
    hitAtCentre('x');
    const del = clicksOn('del');
    const row = clicksOn('target');
    activateElement(document.getElementById('target') as HTMLElement);
    expect([del(), row()]).toEqual([0, 1]);
  });

  it('clicks the target itself when something outside it is at its centre', () => {
    document.body.innerHTML = '<button id="target">Save</button><div id="cover"></div>';
    hitAtCentre('cover');
    const cover = clicksOn('cover');
    const target = clicksOn('target');
    activateElement(document.getElementById('target') as HTMLElement);
    expect([cover(), target()]).toEqual([0, 1]);
  });

  it('still clicks the target when pressing removes the inner element', () => {
    document.body.innerHTML = '<div id="target" role="button"><span id="inner">Open</span></div>';
    hitAtCentre('inner');
    const inner = document.getElementById('inner') as HTMLElement;
    inner.addEventListener('mousedown', () => inner.remove());
    const target = clicksOn('target');
    activateElement(document.getElementById('target') as HTMLElement);
    expect(target()).toBe(1);
  });

  it('reaches the only child when the centre of the control is empty', () => {
    document.body.innerHTML = '<div id="target" role="button">\n  <span id="inner">Open</span>\n</div>';
    hitAtCentre('target');
    const inner = clicksOn('inner');
    activateElement(document.getElementById('target') as HTMLElement);
    expect(inner()).toBe(1);
  });
});
