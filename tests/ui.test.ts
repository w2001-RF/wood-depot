// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NumberField } from '../src/components/configurator/NumberField';
import { watchContextLoss } from '../src/utils/webgl';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('3D context loss', () => {
  it('ignores the loss forced on a canvas that already left the page', () => {
    const onLost = vi.fn();
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    watchContextLoss(canvas, onLost);
    canvas.remove();
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(onLost).not.toHaveBeenCalled();
  });
  it('still reports a real loss on the visible canvas', () => {
    const onLost = vi.fn();
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    watchContextLoss(canvas, onLost);
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(onLost).toHaveBeenCalledTimes(1);
    canvas.remove();
  });
});

describe('configurator number field', () => {
  let root: Root;
  let host: HTMLElement;
  let value: number;
  const render = () =>
    root.render(
      createElement(NumberField, {
        id: 'len', value, min: 4, max: 100, step: 1, unit: 'm',
        onChange: (n: number) => {
          value = n;
          render();
        },
      }),
    );
  const input = () => host.querySelector('input')!;
  const type = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), text);
      input().dispatchEvent(new Event('input', { bubbles: true }));
    });
  const blur = () => act(() => void input().dispatchEvent(new FocusEvent('focusout', { bubbles: true })));

  beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    value = 10;
    act(render);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('keeps what is typed: "1" then "5" gives 15, not 45', () => {
    type('1');
    expect(input().value).toBe('1');
    expect(value).toBe(10); // an unfinished number does not change the estimate
    type('15');
    expect(input().value).toBe('15');
    expect(value).toBe(15);
  });
  it('applies the limits when leaving the field', () => {
    type('2');
    expect(input().getAttribute('aria-invalid')).toBe('true');
    blur();
    expect(value).toBe(4);
    expect(input().value).toBe('4');
    type('500');
    blur();
    expect(value).toBe(100);
  });
  it('restores the last value when left empty', () => {
    type('');
    expect(input().value).toBe('');
    blur();
    expect(value).toBe(10);
    expect(input().value).toBe('10');
  });
});
