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
  it('renders the eight toggles including Auto-generate on Open', () => {
    render(<SettingsPanel settings={DEFAULT_SETTINGS} onChange={() => {}} />);
    expect(switches()).toHaveLength(8);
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
      'Download Images',
      'Obsidian Preset',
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

describe('SettingsPanel — Obsidian preset pins the knobs it controls (P3-2)', () => {
  // `settings` arrives already resolved by withObsidianPreset, so a pinned row
  // renders the forced value; the panel's job is to stop offering a switch the
  // export would ignore.
  const resolved = {
    ...DEFAULT_SETTINGS,
    obsidianPreset: true,
    includeMetadata: true,
    preserveImages: true,
    downloadImages: true,
  };

  it('disables the pinned switches while the preset is on', () => {
    render(<SettingsPanel settings={resolved} onChange={() => {}} />);
    for (const id of ['includeMetadata', 'preserveImages', 'downloadImages']) {
      expect(container.querySelector<HTMLButtonElement>(`button#${id}`)!.disabled).toBe(true);
    }
  });

  it('leaves the knobs the preset does not claim editable', () => {
    render(<SettingsPanel settings={resolved} onChange={() => {}} />);
    for (const id of ['includeToc', 'preserveLinks', 'detectCodeLanguage', 'autoGenerate']) {
      expect(container.querySelector<HTMLButtonElement>(`button#${id}`)!.disabled).toBe(false);
    }
    expect(
      container.querySelector<HTMLButtonElement>('button#obsidianPreset')!.disabled,
    ).toBe(false);
  });

  it('leaves every switch editable while the preset is off', () => {
    render(<SettingsPanel settings={DEFAULT_SETTINGS} onChange={() => {}} />);
    for (const id of ['includeMetadata', 'preserveImages']) {
      expect(container.querySelector<HTMLButtonElement>(`button#${id}`)!.disabled).toBe(false);
    }
  });

  it('dispatches onChange with the obsidianPreset key when clicked', () => {
    const onChange = vi.fn();
    render(<SettingsPanel settings={DEFAULT_SETTINGS} onChange={onChange} />);
    act(() => {
      container
        .querySelector('button#obsidianPreset')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('obsidianPreset', true);
  });
});

describe('SettingsPanel — Download Images depends on Preserve Images (P2-2)', () => {
  const downloadSwitch = () =>
    container.querySelector<HTMLButtonElement>('button#downloadImages');

  it('is enabled while Preserve Images is on', () => {
    render(<SettingsPanel settings={DEFAULT_SETTINGS} onChange={() => {}} />);
    expect(downloadSwitch()!.disabled).toBe(false);
  });

  it('is disabled when Preserve Images is off — there would be no images to save', () => {
    render(
      <SettingsPanel
        settings={{ ...DEFAULT_SETTINGS, preserveImages: false }}
        onChange={() => {}}
      />,
    );
    expect(downloadSwitch()!.disabled).toBe(true);
  });

  it('dispatches onChange with the downloadImages key when clicked', () => {
    const onChange = vi.fn();
    render(<SettingsPanel settings={DEFAULT_SETTINGS} onChange={onChange} />);
    act(() => {
      downloadSwitch()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('downloadImages', true);
  });
});
