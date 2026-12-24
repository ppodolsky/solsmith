import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Opens `route` on a clean device (storage cleared, app started fresh). */
/** A page of the same site where the app does not run, so that it cannot write to the storage meanwhile. */
const besideTheApp = (page: Page) => page.goto('./icon.svg');
/** Opens the app as on a new device. */
const fresh = async (page: Page, route: string) => {
  await besideTheApp(page);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`./#${route}`);
};

// phones widen the layout viewport to fit what sticks out, so compare with the screen, not innerWidth
const noHorizontalOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);

/** Goes to another section: a link in the bar, or in the logo's menu on phones. */
const section = async (page: Page, name: string) => {
  if (page.viewportSize()!.width >= 640) return page.getByRole('link', { name }).click();
  await page.getByRole('button', { name: 'Sections' }).click();
  await page.getByRole('menuitem', { name }).click();
};

/** Where the project menu takes a file; presets have their own. */
const projectFile = (page: Page) => page.getByRole('banner').locator('input[type=file]');
const presets = (page: Page) => page.getByRole('region', { name: 'Presets' });
/** Opens the form of a preset. */
const preset = async (page: Page, name: string) => {
  await presets(page).getByRole('button', { name, exact: true }).click();
  return page.getByRole('dialog', { name });
};

const PROJECT_KEY = 'buildkit/project/v1';
/** Where versions with a separate drawing kept the open one. */
const DRAWING_KEY = 'buildkit/pile-field/v2';
/** The project as saved in this browser right now. */
const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state, PROJECT_KEY);

test.describe('field work', () => {
  test('suggests measurements, builds a move plan and keeps it after reload', async ({ page, isMobile }) => {
    await fresh(page, '/drawing/fieldwork');
    await expect(page.getByText('Next to measure')).toBeVisible();
    await expect(page.getByText('Field fixed:')).toContainText('0');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.locator('[data-reading]')).toHaveCount(1);

    await page.getByRole('button', { name: 'Demo errors' }).click();
    if (isMobile) await page.getByRole('button', { name: 'Move plan' }).click();
    await expect(page.getByText(/for 4 measured piles|All measured piles are within tolerance/)).toBeVisible();
    await expect(page.getByText('On the string C1 → C3').first()).toBeVisible();
    await noHorizontalOverflow(page);

    const readings = await page.locator('[data-reading]').count();
    await page.reload();
    await expect(page.locator('[data-reading]')).toHaveCount(readings);
  });

  test('after moving a pile, its readings come back to be re-measured', async ({ page, isMobile }) => {
    await fresh(page, '/drawing/fieldwork');
    await page.getByRole('button', { name: 'Demo errors' }).click();
    if (isMobile) await page.getByRole('button', { name: 'Move plan' }).click();
    // ticking piles leaves the plan as it is, so all of them can be moved before measuring again
    const cards = await page.getByRole('button', { name: 'I moved it' }).count();
    await page.getByRole('button', { name: 'I moved it' }).first().click();
    if (cards > 1) await page.getByRole('button', { name: 'I moved it' }).first().click();
    await expect(page.getByText(/for 4 measured piles/)).toBeVisible();
    await page.getByRole('button', { name: /Re-measure \d+ readings?/ }).click();
    // jumps to the Measure panel (phones) with the first reading to redo focused
    const focused = page.locator('[data-reading]:focus');
    await expect(focused).toBeVisible();
    await expect(focused).toHaveAttribute('placeholder', /^was /);
    await expect(page.getByText('Re-measure after moving')).toBeVisible();
    if (isMobile) await expect(page.getByText(/design ≈ [\d,]+ mm/).first()).toBeVisible(); // pinned strip shows the pair
    await focused.fill('5858');
    await expect(page.locator('[data-reading]:focus')).toHaveValue('5858');
  });

  test('subtracts corrections at both ends and offers a pile’s previous one', async ({ page }) => {
    await fresh(page, '/drawing/fieldwork');
    await page.getByRole('button', { name: 'Add', exact: true }).click(); // C1 ↔ C3
    await page.locator('[data-reading]').first().fill('6058');
    await page.getByLabel('Corrections').click();
    await page.getByLabel('Correction at C1, mm').fill('100');
    await expect(page.getByText('= 5,958')).toBeVisible();
    await page.getByLabel('Correction at C3, mm').fill('50');
    await expect(page.getByText('= 5,908')).toBeVisible();

    // a new measurement from C1 starts empty but offers C1's correction
    await page.getByRole('button', { name: 'Add', exact: true }).click(); // C4 ↔ C6
    await page.locator('[data-reading]').nth(1).fill('5858');
    const firstPile = page.getByLabel('First pile').nth(1);
    await firstPile.selectOption({ label: 'C1' });
    await expect(page.getByLabel('Correction at C1, mm').nth(1)).toHaveValue('');
    await page.getByRole('button', { name: 'use 100' }).click();
    await expect(page.getByLabel('Correction at C1, mm').nth(1)).toHaveValue('100');
  });

  test('reads numbers as they are written, and questions unlikely ones', async ({ page }) => {
    await fresh(page, '/drawing/fieldwork');
    await page.getByRole('button', { name: 'Add', exact: true }).click(); // C1 ↔ C3
    const reading = page.locator('[data-reading]').first();
    await reading.fill('5,858');
    await reading.blur();
    await expect(reading).toHaveValue('5858');
    await expect(page.getByText(/Far from the design/)).toHaveCount(0);
    await reading.fill('585');
    await expect(page.getByText(/Far from the design/)).toHaveCount(0); // not while typing
    await reading.blur();
    await expect(page.getByText(/Far from the design \(5,858 mm\)/)).toBeVisible();
  });

  test('the demo is offered only before real readings, and undo works here too', async ({ page }) => {
    await fresh(page, '/drawing/fieldwork');
    await page.getByRole('button', { name: 'Fill design values' }).click();
    await expect(page.getByRole('button', { name: 'Demo errors' })).toHaveCount(0);
    // the whole number is readable, on phones too
    const cut = await page.locator('[data-reading]').evaluateAll((e) => e.filter((i) => i.scrollWidth > i.clientWidth).length);
    expect(cut).toBe(0);
    await page.getByRole('button', { name: 'Undo' }).filter({ visible: true }).click();
    await expect(page.locator('[data-reading]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Demo errors' })).toBeVisible();
  });

  test('flags a misread tape', async ({ page }) => {
    await fresh(page, '/drawing/fieldwork');
    await page.getByText('Settings', { exact: true }).click();
    await page.getByRole('radio', { name: 'Measure', exact: true }).click(); // all piles measured → more checks
    await page.getByRole('button', { name: 'Fill design values' }).click();
    const first = page.locator('[data-reading]').first();
    const v = Number(await first.inputValue());
    await first.fill(String(v + 40));
    await expect(page.getByText('Re-measure').first()).toBeVisible();
  });
});

test.describe('design (constraint sketch)', () => {
  test('template is a fully constrained sketch', async ({ page }) => {
    await fresh(page, '/drawing/design');
    await expect(page.getByText('fully constrained').first()).toBeVisible();
    const form = await preset(page, 'Container');
    await form.getByLabel('How many in a row').fill('2');
    await form.getByLabel('Container 1').selectOption('10′');
    await expect(form.getByLabel('Container 2')).toHaveValue('1'); // 20′, the usual one
    await expect(form.getByText('8 piles, 2 containers')).toBeVisible();
    await form.getByRole('button', { name: 'Instead of the drawing' }).click();
    await expect(page.getByText('Piles (8)')).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test('presets: add one next to the design, drawings can be hidden, own ones are saved', async ({ page }) => {
    await fresh(page, '/drawing/design');
    const form = await preset(page, 'Container');
    await form.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Piles (12)')).toBeVisible();
    await expect(page.getByText('C12', { exact: true }).first()).toBeVisible(); // numbering continues
    // two container outlines as background drawings; hide one
    await page.getByRole('button', { name: "Hide 20'" }).first().click();
    await expect(page.getByRole('button', { name: "Show 20'" })).toHaveCount(1);
    // save the design as my preset and find it in the library
    await presets(page).getByRole('button', { name: 'New preset' }).click();
    await page.getByRole('menuitem', { name: 'Save the drawing…' }).click();
    const name = page.getByRole('dialog', { name: 'Save as preset' });
    await name.getByLabel('Name').fill('Two sheds');
    await name.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(presets(page).getByText('12 piles, 2 containers')).toBeVisible();
    // it goes in with one tap, next to the rest or in its place
    await presets(page).getByRole('button', { name: 'Add Two sheds' }).click();
    await expect(page.getByText('Piles (24)')).toBeVisible();
    await presets(page).getByRole('button', { name: 'More about Two sheds' }).click();
    await page.getByRole('menuitem', { name: 'Instead of the drawing' }).click();
    await expect(page.getByText('Piles (12)')).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test('presets that an earlier version kept are there and work', async ({ page }) => {
    await besideTheApp(page);
    await page.evaluate(() => {
      localStorage.clear();
      const meta = { id: 't-old', tool: 'piles-template', name: 'Old one', updatedAt: 1 };
      const doc = {
        points: [{ id: 'a', x: 9000, y: 500 }],
        lines: [],
        constraints: [{ id: 'k', kind: 'fix', p: 'a', x: 9000, y: 500 }],
        elements: [{ id: 'p', type: 'pile', point: 'a', label: 'C1', head: 200, setout: 'measure' }],
      };
      localStorage.setItem('buildkit/library/v1', JSON.stringify([meta]));
      localStorage.setItem('buildkit/library/v1/t-old', JSON.stringify({ ...meta, data: { backgrounds: [], doc } }));
    });
    await page.goto('./#/drawing/design');
    await presets(page).getByRole('button', { name: 'Add Old one' }).click();
    await expect(page.getByText('Piles (7)')).toBeVisible();
    // in 3D it is in the same list
    await page.getByRole('radio', { name: '3D' }).click();
    await expect(presets(page).getByRole('button', { name: 'Add Old one' })).toBeVisible();
  });

  test('a new pile constrained to another by distance + angle', async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer placement is covered on desktop');
    await fresh(page, '/drawing/design');
    const canvas = page.getByRole('group', { name: 'Drawing' });
    await expect(canvas.getByText('C1', { exact: true })).toBeVisible();
    await page.getByRole('radio', { name: 'Pile', exact: true }).click();
    const box = (await canvas.boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.1);
    await expect(page.getByText('Pile C7')).toBeVisible();
    await expect(page.getByText('can still move')).toBeVisible();

    await page.getByRole('radio', { name: 'Select & move' }).click();
    await page.locator('[data-point="C6"]').click({ modifiers: ['Shift'] });
    await expect(page.getByText('2 selected', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Distance + angle' }).click();
    // placement already snapped it vertical with C5 (auto-constraint), so only what's missing is added
    await expect(page.getByText(/constraints? between them/)).toBeVisible();

    await page.locator('[data-point="C7"]').click();
    await expect(page.getByText('fully constrained').first()).toBeVisible();
  });

  test('editing a dimension moves the piles that depend on it; undo restores', async ({ page }) => {
    await fresh(page, '/drawing/design');
    await page.getByText('ΔX 5,858').click();
    const value = page.getByLabel('ΔX value');
    await value.fill('6000');
    await expect(page.getByText('6,100, 100')).toBeVisible(); // C3 moved
    await expect(page.getByText('3,100, 100')).toBeVisible(); // C2 stays the midpoint
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('5,958, 100')).toBeVisible();
  });

  test('dragging a fully constrained pile drives its dimension', async ({ page, isMobile }) => {
    test.skip(isMobile, 'mouse drag is covered on desktop');
    await fresh(page, '/drawing/design');
    const c3 = page.locator('[data-point="C3"]');
    const box = (await c3.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 25, { steps: 8 });
    await page.mouse.up();
    // still on the row axis (y = 100) and the ΔX dimension follows the drag
    await expect(page.getByText(/^[0-9,]+, 100$/).nth(2)).toBeVisible();
    await expect(page.getByText('ΔX 5,858')).toHaveCount(0);
    await expect(page.getByText('fully constrained').first()).toBeVisible();
  });

  test('draws a line between two piles and constrains it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer drawing is covered on desktop');
    await fresh(page, '/drawing/design');
    await page.getByRole('radio', { name: 'Line', exact: true }).click();
    await page.locator('[data-point="C1"]').click();
    await page.locator('[data-point="C6"]').click();
    await page.keyboard.press('Escape'); // stop the line
    await page.keyboard.press('Escape'); // back to select
    await page.locator('[data-line]').last().click({ force: true });
    await expect(page.getByText('Line', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Length' }).click();
    // the plan is fully constrained, so its length is already determined — nothing is over-constrained
    await expect(page.getByText('Nothing added — already determined by other constraints.')).toBeVisible();
  });

  test('multi-select toggle picks several piles without a keyboard', async ({ page }) => {
    await fresh(page, '/drawing/design');
    await page.getByRole('button', { name: 'Multi-select' }).click();
    await page.locator('[data-point="C1"]').click();
    await page.locator('[data-point="C4"]').click();
    await expect(page.getByText('2 selected', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New in the middle' })).toBeVisible();
  });

  test('a midpoint pile is set out on the string in field work', async ({ page }) => {
    await fresh(page, '/drawing/design');
    await page.getByRole('button', { name: /^C1 \S/ }).click();
    await page.getByRole('button', { name: /^C4 \S/ }).click({ modifiers: ['Shift'] });
    await page.getByRole('button', { name: 'New in the middle' }).click();
    await expect(page.getByText('Piles (7)')).toBeVisible();
    await page.getByRole('link', { name: 'Field work' }).click();
    await page.getByRole('button', { name: 'Demo errors' }).click();
    if ((page.viewportSize()?.width ?? 1000) < 1024) await page.getByRole('button', { name: 'Move plan' }).click();
    await expect(page.getByText('C1 → C4').first()).toBeVisible();
  });
});

test.describe('2D drawing without piles', () => {
  const blank = async (page: Page) => {
    await fresh(page, '/drawing/design');
    await presets(page).getByRole('button', { name: 'New preset' }).click();
    await page.getByRole('menuitem', { name: 'Clear the drawing' }).click();
    await expect(page.getByText(/^Piles \(/)).toHaveCount(0);
    /** Clicks the canvas at a fraction of its width and height (the page may have scrolled since the last click). */
    return async (x: number, y: number) => {
      const canvas = page.getByRole('group', { name: 'Drawing', exact: true });
      await canvas.scrollIntoViewIfNeeded();
      const box = (await canvas.boundingBox())!;
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
    };
  };
  const tool = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).click();
  interface Doc {
    points: { id: string; x: number; y: number }[];
    lines: { a: string; b: string; construction?: boolean }[];
    constraints: { kind: string }[];
    elements: { type: string; label: string; r?: number }[];
  }
  const doc = async (page: Page): Promise<Doc> => (await saved(page)).design.doc;

  test('rectangle, circle and text; sizes can be edited', async ({ page }) => {
    const click = await blank(page);
    await tool(page, 'Rectangle');
    await click(0.2, 0.7);
    await click(0.6, 0.3);
    await expect.poll(async () => (await doc(page)).lines.length).toBe(4);
    await expect(page.getByText(/^ΔX /).first()).toBeVisible();

    await tool(page, 'Circle');
    await click(0.8, 0.5);
    await click(0.88, 0.5);
    await page.getByLabel('Radius, mm').fill('750');
    await expect.poll(async () => (await doc(page)).elements[0]?.r).toBe(750);

    await tool(page, 'Text');
    await click(0.4, 0.85);
    await page.keyboard.type('Garage'); // the panel is ready for it
    await expect(page.getByRole('group', { name: 'Drawing', exact: true }).getByText('Garage')).toBeVisible();
    expect((await doc(page)).elements.map((e) => e.type)).toEqual(['circle', 'text']);

    // nothing to set out yet
    await page.getByRole('link', { name: 'Field work' }).click();
    await expect(page.getByText('No piles to set out yet')).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test('a line closes into a shape on its first point; helper lines are dashed', async ({ page }) => {
    const click = await blank(page);
    await tool(page, 'Line');
    await click(0.2, 0.7);
    await click(0.7, 0.72);
    await click(0.45, 0.25);
    await click(0.2, 0.7);
    await expect.poll(async () => (await doc(page)).lines.length).toBe(3);
    expect((await doc(page)).points).toHaveLength(3);
    // the shape is closed: the next click starts a new line
    await click(0.85, 0.3);
    expect((await doc(page)).lines).toHaveLength(3);
    await tool(page, 'Helper line (string line / axis)');
    await click(0.1, 0.9);
    await click(0.9, 0.9);
    await expect.poll(async () => (await doc(page)).lines.at(-1)?.construction).toBe(true);
  });

  test('presets: a pile grid, and a container without piles', async ({ page }) => {
    await fresh(page, '/drawing/design');
    const grid = await preset(page, 'Piles');
    const instead = { name: 'Instead of the drawing' };
    await grid.getByLabel('Columns').fill('20');
    await grid.getByLabel('Rows').fill('20');
    await expect(grid.getByText(/100 piles in all/)).toBeVisible();
    await expect(grid.getByRole('button', instead)).toBeDisabled();
    await expect(grid.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
    await grid.getByLabel('Columns').fill('4');
    await grid.getByLabel('Rows').fill('3');
    await grid.getByRole('button', instead).click();
    await expect(page.getByText('Piles (12)')).toBeVisible();
    await expect(page.getByText('fully constrained').first()).toBeVisible();

    const container = await preset(page, 'Container');
    await container.getByLabel('Container 1').selectOption('40′');
    await container.getByRole('switch', { name: 'On piles' }).click();
    await expect(container.getByLabel(/Pile head/)).toHaveCount(0);
    await container.getByRole('button', instead).click();
    await expect(page.getByText(/^Piles \(/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: "Hide 40'" })).toBeVisible();
  });

  test('a click on a grid line or a dimension counts as a click on the drawing', async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer placement is covered on desktop');
    await fresh(page, '/drawing/design');
    await tool(page, 'Point');
    const grid = page.locator('g[data-bg] line').nth(3);
    const line = (await grid.boundingBox())!;
    await page.mouse.click(line.x + line.width / 2, line.y + 30);
    await expect(page.getByText('can still move')).toBeVisible();
    expect((await doc(page)).points).toHaveLength(7);
    const label = (await page.getByText('ΔX 5,858').boundingBox())!;
    await page.mouse.click(label.x + label.width / 2, label.y + label.height / 2);
    await expect.poll(async () => (await doc(page)).points.length).toBe(8);
  });

  test('links from before it was the drawing tool still work', async ({ page }) => {
    await fresh(page, '/piles/fieldwork');
    await expect(page).toHaveURL(/#\/drawing\/fieldwork$/);
    await expect(page.getByText('Next to measure')).toBeVisible();
  });
});

test('keeps a library of named projects', async ({ page }) => {
  await fresh(page, '/drawing/design');
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Projects…' }).click();
  await page.getByLabel('Name of this project').fill('Garage');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Name of this project').fill('Shed');
  await expect(page.getByText('Garage')).toBeVisible();
  await page.getByRole('button', { name: 'Open Garage' }).click();
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Projects…' }).click();
  await expect(page.getByLabel('Name of this project')).toHaveValue('Garage');
  await page.reload();
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Projects…' }).click();
  await expect(page.getByLabel('Name of this project')).toHaveValue('Garage');
  await expect(page.getByText('Shed')).toBeVisible();
});

test('exports DXF and opens it again as a new project', async ({ page, isMobile }) => {
  test.skip(isMobile, 'file round trip covered on desktop');
  await fresh(page, '/drawing/design');
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Drawing for other CAD' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /AutoCAD DXF/ }).click()]);
  const path = await download.path();
  // DXF keeps geometry only — the app says what was dropped
  await expect(page.getByText(/constraint/i).first()).toBeVisible();
  await page.getByRole('button', { name: 'OK' }).click();
  await projectFile(page).setInputFiles({ name: 'plan.dxf', mimeType: 'image/vnd.dxf', buffer: readFileSync(path) });
  await expect(page.getByText('Piles (6)')).toBeVisible();
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Projects…' }).click();
  await expect(page.getByLabel('Name of this project')).toHaveValue('plan');
});

test('speaks Russian: menus, plurals and numbers', async ({ page }) => {
  await fresh(page, '/drawing/fieldwork');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'App', exact: true }).click();
  await page.getByRole('radio', { name: 'Русский' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Разбивка' })).toBeVisible();
  await expect(page.getByText('Следующий замер')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.getByRole('button', { name: 'Демо-ошибки' }).click();
  // Russian number format: space grouping, decimal comma
  await expect(
    page
      .getByText(/^[+−]\d+,\d$/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible(); // Δ with a decimal comma
  // remembered on this device
  await page.reload();
  await expect(page.getByRole('link', { name: 'Проект' })).toBeVisible();
});

test('migrates a project saved by the previous version (template → background drawing)', async ({ page }) => {
  await besideTheApp(page);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem(
      'buildkit/pile-field/v2',
      JSON.stringify({
        version: 4,
        state: {
          design: { template: { containers: ['10', '20'], head: 250, inset: 0 }, edited: false },
          fieldwork: {
            measurements: [{ id: 'm1', a: 'p1', b: 'p2', reading: 2866, correctionA: null, correctionB: null }],
            tolerance: 3,
            pinned: [],
            parametric: 'derived',
          },
          view: { exaggeration: 10, showLines: true, showConstraints: true },
          sketch: { id: 's1', name: 'Old one' },
        },
      }),
    );
  });
  await page.goto('./#/drawing/design');
  await expect(page.getByText('Piles (8)')).toBeVisible();
  await expect(page.getByRole('button', { name: "Hide 10' + 20'" })).toBeVisible(); // the template became a drawing
  await page.getByRole('link', { name: 'Field work' }).click();
  await expect(page.locator('[data-reading]').first()).toHaveValue('2866');
});

test('migrates a session saved by the first version', async ({ page }) => {
  await besideTheApp(page);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem(
      'pile-setout/v1',
      JSON.stringify({
        preset: 'c20',
        containers: ['10', '20'],
        head: 200,
        inset: 0,
        midMode: 'derived',
        piles: [
          { label: 'C1', x: 100, y: 100 },
          { label: 'C2', x: 3029, y: 100, mid: { a: 'C1', b: 'C3' } },
          { label: 'C3', x: 5958, y: 100 },
          { label: 'C4', x: 100, y: 2338 },
          { label: 'C5', x: 3029, y: 2338, mid: { a: 'C4', b: 'C6' } },
          { label: 'C6', x: 5958, y: 2338 },
        ],
        meas: [{ a: 'C1', b: 'C3', value: 5880, corr: 22, end: 'a' }],
        tol: 3,
        exagg: 10,
        showEdges: true,
        pinned: [],
      }),
    );
  });
  await page.goto('./#/drawing/fieldwork');
  await expect(page.locator('[data-reading]')).toHaveCount(1);
  await expect(page.locator('[data-reading]').first()).toHaveValue('5880');
  await expect(page.getByText('= 5,858')).toBeVisible();
});

test('reopens in the mode used last', async ({ page }) => {
  await fresh(page, '/drawing/fieldwork');
  await expect(page.getByText('Next to measure')).toBeVisible();
  await page.goto('./');
  await expect(page).toHaveURL(/#\/drawing\/fieldwork$/);
});

test.describe('shop', () => {
  test('opens from the top bar, shows a product and does not change where the app reopens', async ({ page }) => {
    await fresh(page, '/drawing/fieldwork');
    await expect(page.getByText('Next to measure')).toBeVisible();
    await noHorizontalOverflow(page);
    await section(page, 'Shop');
    await expect(page.getByRole('heading', { name: 'Shop', level: 1 })).toBeVisible();
    await page.getByRole('link', { name: /No-weld mount/ }).click();
    await expect(page).toHaveURL(/#\/shop\/catalog\/dc20$/);
    await expect(page.getByText('8,900 ₽').first()).toBeVisible();
    await expect(page.getByText(/This is a prototype/)).toBeVisible();
    await page.getByRole('button', { name: 'Outer plate dimensions' }).click();
    const image = page.getByRole('img', { name: 'Outer plate dimensions' });
    await expect(image).toHaveAttribute('src', /dimensions-en\.jpg$/);
    await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await noHorizontalOverflow(page);
    await page.goto('./');
    await expect(page).toHaveURL(/#\/drawing\/fieldwork$/);
  });

  test('writes the request for the visitor to send', async ({ page }) => {
    await fresh(page, '/shop/catalog/dc20');
    await expect(page.getByRole('button', { name: 'Telegram' })).toBeDisabled();
    await page.getByLabel(/What will you mount/).fill('Camera & light, 5 kg');
    await page.getByLabel('Sets').fill('3');
    await expect(page.getByText('26,700 ₽')).toBeVisible();
    const href = await page.getByRole('link', { name: 'Telegram' }).getAttribute('href');
    expect(href).toContain('https://t.me/pashapodolsky?');
    const text = new URL(href!).searchParams.get('text');
    expect(text).toContain('Camera & light, 5 kg');
    expect(text).toContain('Sets: 3');
    await page.getByLabel('Sets').fill('0');
    await expect(page.getByRole('button', { name: 'Telegram' })).toBeDisabled();
  });
});

test('the drawing stays where it is when piles are selected', async ({ page }) => {
  await fresh(page, '/drawing/design');
  const drawing = page.getByRole('group', { name: 'Drawing' });
  const place = async () => (await page.locator('[data-point="C4"]').boundingBox())!;
  await expect(page.locator('[data-point="C4"]')).toBeVisible();
  const [frame, before] = [await drawing.boundingBox(), await place()];
  await page.locator('[data-point="C1"]').click();
  await page.locator('[data-point="C2"]').click({ modifiers: ['Shift'] });
  await expect(page.getByRole('group', { name: 'For what is selected' })).toBeVisible();
  expect(await drawing.boundingBox()).toEqual(frame);
  const after = await place();
  expect([after.x, after.y].map(Math.round)).toEqual([before.x, before.y].map(Math.round));
  await noHorizontalOverflow(page);
});

test.describe('nothing gets lost', () => {
  const template = { containers: ['20'], head: 200, inset: 0 };
  const oldItem = {
    design: { template, edited: false },
    fieldwork: {
      measurements: [{ id: 'm1', a: 'p1', b: 'p3', reading: 5858, correctionA: null, correctionB: null }],
      tolerance: 3,
      pinned: [],
      parametric: 'derived',
    },
    view: { exaggeration: 10, showLines: true, showConstraints: true },
  };

  test('opens a library drawing saved by the previous version', async ({ page }) => {
    await besideTheApp(page);
    await page.evaluate((data) => {
      const meta = { id: 'old', tool: 'piles', name: 'Old house', updatedAt: 1700000000000, summary: '6 piles · 1 readings' };
      localStorage.setItem('buildkit/library/v1', JSON.stringify([meta]));
      localStorage.setItem('buildkit/library/v1/old', JSON.stringify({ ...meta, data }));
    }, oldItem);
    await page.goto('./#/drawing/fieldwork');
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name: 'Projects…' }).click();
    await page.getByRole('button', { name: 'Open Old house' }).click();
    await expect(page.locator('[data-reading]').first()).toHaveValue('5858');
    // opening isn't editing: its date stays
    await page.waitForTimeout(700);
    const index = await page.evaluate(() => JSON.parse(localStorage.getItem('buildkit/library/v1')!));
    expect(index.find((m: { id: string }) => m.id === 'old').updatedAt).toBe(1700000000000);
  });

  test('opens a file of the previous version, and says so when a file is damaged', async ({ page }) => {
    await fresh(page, '/drawing/fieldwork');
    const open = (name: string, content: unknown) =>
      projectFile(page).setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) });
    await open('v4.json', { kind: 'buildkit.pile-field', version: 4, name: 'From a file', ...oldItem });
    await expect(page.locator('[data-reading]').first()).toHaveValue('5858');
    await open('bad.json', { kind: 'buildkit.pile-field', version: 9, design: { something: 'else' } });
    await expect(page.getByText('Could not open bad.json')).toBeVisible();
    await page.getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('[data-reading]').first()).toHaveValue('5858'); // still the project from before
  });

  test('recovers a session with broken content instead of a blank page', async ({ page }) => {
    const startWith = async (key: string, state: unknown) => {
      await besideTheApp(page);
      await page.evaluate(
        ([k, v]) => {
          localStorage.clear();
          localStorage.setItem(k, v);
        },
        [key, JSON.stringify({ version: 1, state })] as const,
      );
      await page.goto('./#/drawing/design');
    };
    await startWith(DRAWING_KEY, { ...oldItem, sketch: { id: 's1', name: 'Broken' } });
    await expect(page.getByText('Piles (6)')).toBeVisible();
    for (const key of [DRAWING_KEY, PROJECT_KEY]) {
      await startWith(key, { design: 5 });
      await expect(page.getByText('Piles (6)')).toBeVisible(); // a new project …
      expect(await page.evaluate((k) => localStorage.getItem(`${k}/unreadable`), key)).toContain('"design":5'); // … and the old bytes kept
    }
  });

  test('starting from a preset removes readings of the piles it replaces; undo restores them', async ({ page }) => {
    await fresh(page, '/drawing/fieldwork');
    await page.getByRole('button', { name: 'Fill design values' }).click();
    await page.getByRole('link', { name: 'Design' }).click();
    const form = await preset(page, 'Container');
    await form.getByLabel('Container 1').selectOption('40′');
    await form.getByRole('button', { name: 'Instead of the drawing' }).click();
    await expect(page.getByText('Piles (8)')).toBeVisible();
    expect((await saved(page)).fieldwork.measurements).toEqual([]);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Piles (6)')).toBeVisible();
    expect((await saved(page)).fieldwork.measurements.length).toBeGreaterThan(0);
  });

  test('sets out drawn piles that hang on no constraint', async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer placement is covered on desktop');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, '/drawing/design');
    await page.getByRole('radio', { name: 'Pile', exact: true }).click();
    const box = (await page.getByRole('group', { name: 'Drawing' }).boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.37, box.y + box.height * 0.12);
    await expect(page.getByText('Pile C7')).toBeVisible();
    await page.getByRole('radio', { name: 'Set out from neighbours' }).click();
    await page.getByRole('link', { name: 'Field work' }).click();
    await page.getByText('How to set out the others:').click();
    await expect(page.getByText(/Swing two tapes|On the string/).last()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('asks what the numbers of a point list mean', async ({ page }) => {
    await fresh(page, '/drawing/design');
    await projectFile(page).setInputFiles({
      name: 'points.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('A;100,5;100\nB;5958;100\nC;100;2338\n'),
    });
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('radio', { name: 'millimetres' })).toHaveAttribute('aria-checked', 'true');
    await expect(dialog.getByText('3 points, 5.86 × 2.24 m')).toBeVisible();
    await dialog.getByRole('button', { name: 'Open' }).click();
    await expect(page.getByText('Piles (3)')).toBeVisible();
  });
});

test('piles on the drawing can be picked with the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboards belong to desktops');
  await fresh(page, '/drawing/design');
  await page.locator('[data-point="C1"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Pile C1')).toBeVisible();
});

for (const lang of ['en', 'ru'])
  test(`fits a small phone (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    for (const route of ['/drawing/design', '/drawing/fieldwork', '/shop/catalog']) {
      await fresh(page, route);
      await page.evaluate((l) => localStorage.setItem('buildkit/language', l), lang);
      await page.reload();
      await expect(page.locator('header')).toBeVisible();
      await noHorizontalOverflow(page);
      const right = await page
        .locator('header')
        .evaluate((h) => Math.max(...[...h.querySelectorAll('button, a')].map((e) => e.getBoundingClientRect().right)));
      expect(right).toBeLessThanOrEqual(360);
      const logo = await page.locator('header button').first().boundingBox();
      expect(logo!.width).toBeGreaterThan(30);
    }
  });
