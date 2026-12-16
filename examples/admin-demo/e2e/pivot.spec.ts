import { expect, test } from '@playwright/test';

/**
 * The pivot grid in a real browser: what happy-dom cannot show. Sticky headers and the windowed
 * cells depend on layout, drag and drop on real pointer events, and the export on a download.
 */
test.describe('pivot grid', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/pivot');
    await page.evaluate(() => localStorage.removeItem('admin-demo.pivot'));
    await page.reload();
    await page.locator('[role="gridcell"]').first().waitFor();
  });

  test('expands a row, sorts by a column and filters', async ({ page }) => {
    await page.getByRole('button', { name: 'Expandir Lima' }).click();
    await expect(page.getByRole('rowheader', { name: 'Miraflores' })).toBeVisible();

    await page.getByRole('columnheader', { name: 'T2' }).first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Ordenar Región por esta columna' }).click();
    await expect(page.getByRole('rowheader').first()).toHaveText('Norte');

    const total = page.locator('.nb-pivot__row').last().locator('[role="gridcell"]').first();
    const before = await total.textContent();
    await page.getByRole('button', { name: 'Filtrar Canal' }).click();
    await page.getByRole('dialog').getByLabel('Web').uncheck();
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(total).not.toHaveText(before ?? '');
  });

  test('moves a field by drag and drop', async ({ page }) => {
    await page.getByRole('button', { name: 'Campos' }).click();
    const dialog = page.getByRole('dialog');
    await dialog
      .locator('.nb-pivot-chooser__field', { hasText: 'Categoría' })
      .dragTo(dialog.getByRole('group', { name: 'Filas' }));
    await expect(dialog.getByRole('group', { name: 'Filas' })).toContainText('Categoría');
  });

  test('keeps the headers in place and draws only the cells in view on a large grid', async ({
    page,
  }) => {
    await page.getByRole('button', { name: '200,000 rows' }).click();
    const grid = page.getByRole('grid');
    await expect(grid).toHaveAttribute('aria-rowcount', /^\d{3,}$/);
    const scroll = page.locator('.nb-pivot__scroll');
    await scroll.evaluate((node) => {
      node.scrollTop = 1500;
      node.scrollLeft = 2500;
    });
    await expect(page.locator('.nb-pivot__corner')).toBeInViewport();
    await expect(page.getByRole('columnheader').first()).toBeInViewport();
    expect(await page.getByRole('gridcell').count()).toBeLessThan(600);
  });

  test('exports a workbook', async ({ page }) => {
    await page.getByRole('button', { name: 'Exportar' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: 'Excel (.xlsx)' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('ventas.xlsx');
  });

  test('resizes a column by dragging its edge and keeps the width', async ({ page }) => {
    const header = page.getByRole('columnheader', { name: 'T1', exact: true }).first();
    const before = (await header.boundingBox())!.width;
    const grip = (await header.getByRole('separator').boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 60, grip.y + grip.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await header.boundingBox())!.width).toBeGreaterThan(before + 40);
    const resized = (await header.boundingBox())!.width;
    // The cells follow their header.
    expect(
      await page
        .locator('[role="gridcell"]')
        .first()
        .evaluate((node) => node.getBoundingClientRect().width),
    ).toBe(resized);

    await page.reload();
    await page.locator('[role="gridcell"]').first().waitFor();
    expect((await header.boundingBox())!.width).toBe(resized);
  });

  test('saves a view and opens it again', async ({ page }) => {
    await page.getByRole('button', { name: 'Expandir Lima' }).click();
    await page.getByRole('button', { name: 'Vistas' }).click();
    const name = page.getByRole('textbox', { name: 'Nombre de la vista' });
    await name.fill('Lima abierta');
    await name.press('Enter');
    await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).last().click();
    await page.getByRole('button', { name: 'Restablecer' }).click();
    await expect(page.getByRole('rowheader', { name: 'Miraflores' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Vistas' }).click();
    await page.getByRole('button', { name: 'Abrir Lima abierta' }).click();
    await expect(page.getByRole('rowheader', { name: 'Miraflores' })).toBeVisible();
  });

  test('loads a remote source level by level', async ({ page }) => {
    await page.getByRole('button', { name: 'Remote, level by level' }).click();
    await page.locator('[role="gridcell"]').first().waitFor();
    await expect(page.getByRole('rowheader', { name: 'Miraflores' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Expandir Lima' }).click();
    await expect(page.getByRole('rowheader', { name: 'Miraflores' })).toBeVisible();
    // Opening one header does not load the rest.
    await expect(page.getByRole('button', { name: 'Expandir todo' })).toBeVisible();
    await page.getByRole('button', { name: 'Expandir todo' }).click();
    await expect(page.getByRole('button', { name: 'Contraer todo' })).toBeVisible();
  });
});
