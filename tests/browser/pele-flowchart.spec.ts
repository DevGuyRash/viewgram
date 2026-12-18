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

test('Pele native zoom controls stay native while each legitimate chart gets one viewer', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(({ flowchart, markers }) => {
    const parse = (text: string) => document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true);
    // DOM shape observed from Pele 1.13.0 in Obsidian 1.15.1 with zoom on: chart, then sized icon SVGs in native buttons.
    const block = (chart: string) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'block-language-mermaid';
      const zoom = document.createElement('div');
      zoom.className = 'pele pele-zoom';
      for (const name of ['in', 'out', 'reset']) {
        const button = document.createElement('button');
        button.className = 'pele-zoom-' + name;
        button.append(parse('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><path d="M2 8h12"/></svg>'));
        zoom.append(button);
      }
      wrapper.append(parse(chart), zoom);
      return wrapper;
    };
    const host = document.createElement('div');
    host.id = 'pele-zoom-fixture';
    document.querySelector('main')!.prepend(host);
    const draw = () => host.replaceChildren(block(flowchart), block(markers));
    draw();
    Object.assign(window, { redrawPeleZoom: draw });
    window.demo.scopes.push(new window.demo.RenderScope(host));
  }, { flowchart: fixture('flowchart.svg'), markers: fixture('markers.svg') });
  const host = page.locator('#pele-zoom-fixture');
  const expectNative = async () => {
    await expect(host.locator('.kmv-viewer[data-ready="true"]')).toHaveCount(2);
    for (const block of await host.locator('.block-language-mermaid').all()) await expect(block.locator('.kmv-viewer')).toHaveCount(1);
    await expect(host.locator('.pele-zoom .kmv-viewer')).toHaveCount(0);
    for (const name of ['in', 'out', 'reset']) await expect(host.locator(`.block-language-mermaid > .pele-zoom > button.pele-zoom-${name} > svg`)).toHaveCount(2);
  };
  await expectNative();
  await page.evaluate(() => (window as unknown as { redrawPeleZoom(): void }).redrawPeleZoom());
  await expectNative();
  await page.evaluate(() => { const scopes = window.demo.scopes; scopes[scopes.length - 1]!.dispose(); });
  await expect(host.locator('.pele-zoom > button > svg')).toHaveCount(6);
});
