import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SettingsPanel } from '@/popup/components/SettingsPanel';
import { DEFAULT_SETTINGS } from '@/types';

// Render React components in jsdom with the already-installed react-dom (no RTL).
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

const switches = () => Array.from(container.querySelectorAll('button[role="switch"]'));

describe('SettingsPanel — toggles (#21)', () => {
  it('renders the six toggles including Auto-generate on Open', () => {
    render(<SettingsPanel settings={DEFAULT_SETTINGS} onChange={() => {}} />);
    expect(switches()).toHaveLength(6);
    expect(container.textContent).toContain('Auto-generate on Open');
  });

  it('REGRESSION GUARD: the five v1 toggles are still present, in order, before the new one', () => {
    render(<SettingsPanel settings={DEFAULT_SETTINGS} onChange={() => {}} />);
    const labels = Array.from(container.querySelectorAll('label')).map((l) => l.textContent);
    expect(labels).toEqual([
      'Include Metadata',
      'Include Table of Contents',
      'Preserve Images',
      'Preserve Links',
      'Detect Code Language',
      'Auto-generate on Open',
    ]);
  });

  it('dispatches onChange with the autoGenerate key when its switch is clicked', () => {
    const onChange = vi.fn();
    render(<SettingsPanel settings={DEFAULT_SETTINGS} onChange={onChange} />);
    const autoSwitch = container.querySelector('button#autoGenerate');
    expect(autoSwitch).not.toBeNull();
    act(() => {
      autoSwitch!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('autoGenerate', false);
  });
});
