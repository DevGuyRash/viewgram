import { expect, test, type BrowserContext, type Page } from '@playwright/test';

test('the built standalone demo renders Mermaid from disk offline', async ({ page, context }) => {
  const url = new URL('../../demo/standalone.html', import.meta.url).href;
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('request', request => {
    if (request.url() !== url && !/^(?:data|blob):/.test(request.url())) requests.push(request.url());
  });
  page.on('pageerror', error => errors.push(error.message));
  await context.setOffline(true);

  await page.goto(url);
  expect(errors).toEqual([]);
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  const wide = page.locator('[data-fixture="wide-flowchart"] .kmv-viewer');
  const svg = wide.locator('.kmv-surface > svg');
  await expect(svg).toBeVisible();
  await expect(svg).toContainText('Stage 1: validate and prepare a representative item');
  await expect(wide.locator('.kmv-viewport')).toHaveCSS('overflow', 'hidden');

  await page.getByLabel('Fixture', { exact: true }).selectOption('sequence');
  await page.getByRole('button', { name: 'Render original', exact: true }).click();
  await expect(page.locator('#taxonomy-preview .mermaid > svg')).toContainText('Fit whole diagram');
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

async function offlineZoomPicker(page: Page, context: BrowserContext) {
  await context.setOffline(true);
  await page.goto(new URL('../../demo/standalone.html', import.meta.url).href);
  const viewer = page.locator('[data-fixture="branching-flowchart"] .kmv-viewer');
  await expect(viewer).toHaveAttribute('data-ready', 'true');
  return {
    viewer,
    field: viewer.getByRole('textbox', { name: 'Zoom percentage', exact: true }),
    menu: viewer.locator('.kmv-zoom-menu'),
    toggle: viewer.getByRole('button', { name: 'Choose zoom preset', exact: true }),
  };
}

test('the standalone zoom field follows an explicit preset even when it has focus', async ({ page, context }) => {
  const { viewer, field, menu, toggle } = await offlineZoomPicker(page, context);
  await field.click();
  await viewer.getByRole('button', { name: 'Zoom to 200%', exact: true }).click();
  await expect(viewer).toHaveAttribute('data-scale', '2');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('200%');
  const controlled = await menu.getAttribute('id');
  expect(controlled).toBeTruthy();
  await expect(field).toHaveAttribute('aria-controls', controlled!);
  await expect(toggle).toHaveAttribute('aria-controls', controlled!);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.focus();
  await toggle.press('ArrowDown');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(viewer.getByRole('button', { name: 'Zoom to 10%', exact: true })).toBeFocused();
});

test('an explicit zoom preset click wins over a pending manual edit', async ({ page, context }) => {
  const { viewer, field, menu } = await offlineZoomPicker(page, context);
  await field.click();
  await field.fill('85');
  const preset = viewer.getByRole('button', { name: 'Zoom to 200%', exact: true });
  await preset.scrollIntoViewIfNeeded();
  const point = (await preset.boundingBox())!;
  await page.mouse.click(point.x + point.width / 2, point.y + point.height / 2);
  await expect(viewer).toHaveAttribute('data-scale', '2');
  await expect(field).toHaveValue('200%');
  await expect(field).toBeFocused();
  await expect(menu).toBeHidden();
});

test('keyboard travel through zoom presets preserves an uncommitted draft', async ({ page, context }) => {
  const { viewer, field, menu, toggle } = await offlineZoomPicker(page, context);
  const initial = (await viewer.getAttribute('data-scale'))!;
  const first = viewer.getByRole('button', { name: 'Zoom to 10%', exact: true });
  await field.fill('85');
  await field.press('ArrowDown');
  await expect(first).toBeFocused();
  await expect(field).toHaveValue('85');
  await expect(viewer).toHaveAttribute('data-scale', initial);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await first.press('Escape');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('85');
  await expect(menu).toBeHidden();

  await field.press('ArrowDown');
  await expect(first).toBeFocused();
  await first.press('Enter');
  await expect(viewer).toHaveAttribute('data-scale', '0.1');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('10%');

  await field.fill('75');
  await viewer.getByRole('region', { name: 'Diagram', exact: true }).focus();
  await expect(viewer).toHaveAttribute('data-scale', '0.75');
  await expect(field).toHaveValue('75%');
});
