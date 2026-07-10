import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { HostnameCard } from '@/options/components/HostnameCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(ui: ReactElement): void {
  act(() => {
    root.render(ui);
  });
}

const noop = () => {};

describe('HostnameCard (P2-1)', () => {
  it('renders the given hostname and selectors values', () => {
    render(
      <HostnameCard
        hostname="example.com"
        selectorsText=".ad-banner"
        errors={[]}
        onHostnameChange={noop}
        onSelectorsChange={noop}
        onRemove={noop}
      />,
    );
    const hostnameInput = container.querySelector('input') as HTMLInputElement;
    const selectorsTextarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(hostnameInput.value).toBe('example.com');
    expect(selectorsTextarea.value).toBe('.ad-banner');
  });

  it('shows inline error messages when given errors', () => {
    render(
      <HostnameCard
        hostname="https://example.com"
        selectorsText=""
        errors={['"https://example.com" is not a valid hostname (no https://, paths, or ports).']}
        onHostnameChange={noop}
        onSelectorsChange={noop}
        onRemove={noop}
      />,
    );
    expect(container.textContent).toContain('is not a valid hostname');
  });

  it('renders no error list when errors is empty', () => {
    render(
      <HostnameCard
        hostname="example.com"
        selectorsText=""
        errors={[]}
        onHostnameChange={noop}
        onSelectorsChange={noop}
        onRemove={noop}
      />,
    );
    expect(container.querySelector('ul')).toBeNull();
  });

  it('dispatches onHostnameChange, onSelectorsChange, and onRemove', () => {
    const onHostnameChange = vi.fn();
    const onSelectorsChange = vi.fn();
    const onRemove = vi.fn();
    render(
      <HostnameCard
        hostname="example.com"
        selectorsText=".ad-banner"
        errors={[]}
        onHostnameChange={onHostnameChange}
        onSelectorsChange={onSelectorsChange}
        onRemove={onRemove}
      />,
    );
    const hostnameInput = container.querySelector('input') as HTMLInputElement;
    const selectorsTextarea = container.querySelector('textarea') as HTMLTextAreaElement;
    const removeButton = container.querySelector('button') as HTMLButtonElement;

    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(hostnameInput, 'other.com');
      hostnameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onHostnameChange).toHaveBeenCalledWith('other.com');

    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(selectorsTextarea, '.new-selector');
      selectorsTextarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onSelectorsChange).toHaveBeenCalledWith('.new-selector');

    act(() => {
      removeButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onRemove).toHaveBeenCalledOnce();
  });
});
