import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

// Unmodified output of render(source).svg, obsidianmd/pele 1.13.0,
// 3a2f075ee0c3d914f0fad3545fc0f193693975ac. No Pele dependency in the plugin.
const fixture = (name: string) => readFileSync(new URL('../fixtures/pele/' + name, import.meta.url), 'utf8');
const source = fixture('flowchart.mmd');
const edited = source.replace('Shared label', 'First only');

test('Pele flowchart hover uses native edges and duplicate labels still edit by source ID', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(({ svg, after, source, edited }) => {
    const host = document.createElement('div');
    host.className = 'mermaid';
    host.id = 'pele-flowchart-fixture';
    document.querySelector('main')!.prepend(host);
    const prefix = '# Fixture\n\n```mermaid\n', suffix = '```\n\nUnchanged tail.\n';
    let current = source;
    const draw = (text: string) => host.replaceChildren(document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true));
    const provider = {
      read: async () => ({ source: current, document: prefix + current + suffix, start: prefix.length, end: prefix.length + current.length, line: 2 }),
      validate: async (text: string) => { if (text !== edited) throw new Error('Unexpected candidate source'); },
      write: async (snapshot: { document: string }, text: string) => {
        if (snapshot.document !== prefix + current + suffix || text !== edited) throw new Error('Unexpected source write');
        current = text;
        host.dataset.savedNote = prefix + current + suffix;
        draw(after);
      },
    };
    draw(svg);
    window.demo.scopes.push(new window.demo.RenderScope(host, undefined, () => provider, window.demo.sessions));
  }, { svg: fixture('flowchart.svg'), after: fixture('flowchart-edited.svg'), source, edited });
  const host = page.locator('#pele-flowchart-fixture');
  const viewer = host.locator('.kmv-viewer');
  await expect(viewer).toHaveAttribute('data-ready', 'true');
  const a = viewer.locator('g.pele-node[data-id="A"]');
  const b = viewer.locator('g.pele-node[data-id="B"]');
  const label = viewer.locator('g.pele-edge-label[data-id="L_A_B_0"]');
  const edge = viewer.locator('g.pele-edge[data-id="L_A_B_0"]');
  await a.hover();
  await expect(a).toHaveClass(/kmv-semantic-active/);
  await expect(edge).toHaveAttribute('data-kmv-relation', 'outgoing');
  await expect(label).toHaveAttribute('data-kmv-relation', 'outgoing');
  await expect(viewer.locator('g.pele-node[data-id="C"]')).toHaveClass(/kmv-semantic-dim/);
  await b.hover();
  await expect(edge).toHaveAttribute('data-kmv-relation', 'incoming');

  await a.dblclick();
  const dialog = page.getByRole('dialog', { name: 'Edit Mermaid source' });
  const labelInput = dialog.getByRole('textbox', { name: 'Element label', exact: true });
  await expect(labelInput).toHaveValue('Shared label');
  await expect(labelInput).toBeEditable();
  await labelInput.fill('First only');
  await dialog.getByRole('button', { name: 'Save source', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(host).toHaveAttribute('data-saved-note', '# Fixture\n\n```mermaid\n' + edited + '```\n\nUnchanged tail.\n');
  await expect(a).toHaveText('First only');
  await expect(b).toHaveText('Shared label');
  await expect(label).toHaveText('approves');

  const pending = page.waitForEvent('download');
  await viewer.getByRole('button', { name: 'Source & export', exact: true }).click();
  await viewer.getByRole('button', { name: 'Save diagram as SVG', exact: true }).click();
  const download = await pending;
  const exported = await readFile((await download.path())!, 'utf8');
  expect(exported).toContain('First only');
  expect(exported).toContain('approves');
  expect(exported).not.toMatch(/data-kmv-|kmv-semantic/);
});

test('Pele arrowheads retain direction while circle and cross decorations do not imply it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(({ svg, source }) => {
    const host = document.createElement('div');
    host.className = 'mermaid';
    host.id = 'pele-markers-fixture';
    document.querySelector('main')!.prepend(host);
    host.replaceChildren(document.importNode(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement, true));
    const provider = { read: async () => ({ source, document: source, start: 0, end: source.length, line: 0 }),
      write: async () => { throw new Error('Read-only fixture'); } };
    window.demo.scopes.push(new window.demo.RenderScope(host, undefined, () => provider));
  }, { svg: fixture('markers.svg'), source: fixture('markers.mmd') });
  const viewer = page.locator('#pele-markers-fixture .kmv-viewer');
  await expect(viewer).toHaveAttribute('data-ready', 'true');
  await viewer.locator('g.pele-node[data-id="A"]').hover();
  for (const [id, relation] of [['L_A_B_0', 'undirected'], ['L_A_C_0', 'undirected'], ['L_A_D_0', 'both'], ['L_E_A_0', 'incoming']]) {
    await expect(viewer.locator(`g.pele-edge[data-id="${id}"]`)).toHaveAttribute('data-kmv-relation', relation!);
  }
});
