import { expect, test } from '@playwright/test';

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
