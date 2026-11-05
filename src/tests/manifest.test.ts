// @vitest-environment node
// (importing manifest.config.ts pulls @crxjs/vite-plugin → esbuild, whose
// TextEncoder invariant check breaks under jsdom; these are data assertions
// with no DOM involved)
import { describe, expect, it } from 'vitest';
import manifest from '../../manifest.config';

// The manifest is data, and permission surface is contract: these tests pin it
// so a permission or entry-point change can never slip into a PR unasserted
// (v2 ground rule 2 — permission minimalism).

type ManifestShape = {
  permissions?: string[];
  optional_host_permissions?: string[];
  background?: { service_worker?: string; type?: string };
  commands?: Record<
    string,
    { suggested_key?: { default?: string; mac?: string }; description?: string }
  >;
  options_ui?: { page?: string; open_in_tab?: boolean };
  content_security_policy?: { extension_pages?: string };
};

const m = manifest as unknown as ManifestShape;

describe('manifest surface (#19)', () => {
  it('declares exactly the v1 permissions plus contextMenus and tabs', () => {
    expect(m.permissions?.slice().sort()).toEqual(
      ['activeTab', 'contextMenus', 'downloads', 'scripting', 'storage', 'tabs'].sort(),
    );
  });

  it('declares the minimal background service worker for context-menu registration', () => {
    expect(m.background?.service_worker).toBe('src/background/index.ts');
    expect(m.background?.type).toBe('module');
  });

  it('declares the one keyboard command: _execute_action on Ctrl/Cmd+Shift+Y (#20, #25)', () => {
    // Ctrl+Shift+M is Chrome's own reserved "Switch Person" shortcut on
    // Windows/Linux/ChromeOS, so Chrome silently refuses to auto-bind it to
    // any extension (#25) — Y is conflict-free.
    expect(Object.keys(m.commands ?? {})).toEqual(['_execute_action']);
    expect(m.commands?._execute_action?.suggested_key?.default).toBe('Ctrl+Shift+Y');
    expect(m.commands?._execute_action?.suggested_key?.mac).toBe('Command+Shift+Y');
  });

  it('declares the options page as a full tab, with no new permission (P2-1)', () => {
    expect(m.options_ui).toEqual({ page: 'src/options/index.html', open_in_tab: true });
  });

  it('keeps the batch host grant optional and requested at runtime (P3-1)', () => {
    // "tabs" is install-time and only exposes URL/title for the batch list.
    // Scripting a non-active tab needs a host grant, and it stays OPTIONAL so
    // declining it disables batch export alone — the single-tab flow runs on
    // activeTab and never asks for this.
    expect(m.permissions).toContain('tabs');
    expect(m.optional_host_permissions).toEqual(['<all_urls>']);
  });

  it('REGRESSION GUARD: never declares content_scripts or required host_permissions', () => {
    // optional_host_permissions (P3-1) is deliberately not this: it grants
    // nothing until the user accepts it at runtime.
    expect(manifest).not.toHaveProperty('content_scripts');
    expect(manifest).not.toHaveProperty('host_permissions');
  });

  it('extension-page CSP blocks remote images but leaves network APIs alone (privacy backstop)', () => {
    const csp = m.content_security_policy?.extension_pages ?? '';
    const directive = (name: string) =>
      csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `));
    // The preview never renders a remote <img>; this catches any regression.
    expect(directive('img-src')).toBe("img-src 'self' data: blob:");
    // MV3's mandatory floor, restated because setting the key replaces the default.
    expect(directive('script-src')).toBe("script-src 'self'");
    expect(directive('object-src')).toBe("object-src 'self'");
    // No default-src or connect-src: the P2-2 image download goes through
    // chrome.downloads (not fetch), and nothing else may be narrowed by this.
    expect(directive('default-src')).toBeUndefined();
    expect(directive('connect-src')).toBeUndefined();
  });
});
