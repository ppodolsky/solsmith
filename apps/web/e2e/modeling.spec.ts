import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

test.use({ locale: 'ru-RU', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

/** Sizes are worked out in turns with the drawing, which is slow without a graphics card; so is leaving it. */
const WORKED = { timeout: 20_000 };
const KEY = 'buildkit/project/v1';

/** Opens `route` on a clean device in English; the Russian browser still gets Russian sizes first. */
/** Opens the app as on a new device. The storage is cleared from a page where the app does not run and cannot write to it. */
const fresh = async (page: Page, route: string, language = 'en') => {
  await page.goto('./icon.svg');
  await page.evaluate((l) => {
    localStorage.clear();
    localStorage.setItem('buildkit/language', l);
  }, language);
  await page.goto(`./#${route}`);
};
const noHorizontalOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
const model = async (page: Page) => {
  await page.waitForFunction((k) => localStorage.getItem(k), KEY); // a new project is saved a moment after it is there
  return page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state.model, KEY);
};
const saved = async (page: Page, click: () => Promise<void>) => {
  const [file] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: file.suggestedFilename(), data: readFileSync(await file.path()) };
};
/** The sizes of the project, in the settings; Esc goes back to the drawing. */
const openSizes = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'This project' }).click();
  return page.getByRole('combobox', { name: 'Standard sizes' });
};
const buildRoof = async (page: Page) => {
  await page.getByRole('button', { name: 'Roof', exact: true }).click();
  await page.getByRole('button', { name: 'Build the roof' }).click();
  await expect(page.getByText('In total')).toBeVisible();
};

test.describe('3D modeling', () => {
  test('a roof over a container becomes an order list with volumes, prices and CSV', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await expect(await openSizes(page)).toHaveValue('ru');
    await page.keyboard.press('Escape');
    await expect(page.getByText('Sizes are a starting point, not proof of strength')).toBeVisible();
    await buildRoof(page);
    await page.getByText('Check before you build:').click();
    await expect(page.getByText(/Highest point of the frame above the ground: 3,901 mm/)).toBeVisible();
    await noHorizontalOverflow(page);
    await page.getByRole('link', { name: 'Order list' }).click();

    // 13 rafters of 50×200, one 6 m board each: 13 × 0.05 × 0.2 × 6 = 0.78 m³
    const rafters = page.getByRole('list', { name: 'Order list' }).getByRole('listitem').filter({ hasText: 'Board 50×200' }).first();
    await expect(rafters).toContainText('6 m × 13 pcs');
    await expect(rafters).toContainText('0.78 m³');
    // prices are typed only by those who want them
    await expect(page.getByLabel('Price: Board 50×200')).toHaveCount(0);
    await page.getByLabel('Prices').click();
    await page.getByLabel('Price: Board 50×200').fill('20000');
    await expect(rafters).toContainText('15,600 ₽');
    await expect(page.getByText('Sizes are a starting point, not proof of strength')).toBeVisible();
    // it lies on the container: 4 clamps in its upper corners with 4 bolts each and 4 brackets on the rails with 2
    const order = page.getByRole('list', { name: 'Order list' }).getByRole('listitem');
    await expect(order.filter({ hasText: 'Corner-fitting clamp' })).toContainText('4 pcs');
    await expect(order.filter({ hasText: 'Top rail bracket' })).toContainText('4 pcs');
    await expect(order.filter({ hasText: /^Bolt M12/ })).toContainText('24 pcs');
    // rafters are held by screws counted joint by joint: 13 pairs on 2 beams, 2 in each
    await expect(order.filter({ hasText: 'Wood screw 8×280' })).toContainText('pcs');
    // and the 4 canopy posts stand on piles
    await expect(order.filter({ hasText: 'Screw pile' })).toContainText('4 pcs');
    await noHorizontalOverflow(page);

    const csv = await saved(page, () => page.getByRole('button', { name: 'CSV' }).click());
    expect(csv.name).toBe('order.csv');
    expect(csv.data.toString()).toContain('Board 50×200,6000,13,pcs,0.78,,,20000,m³,15600');

    // it is all still there after a reload
    await page.reload();
    await expect(rafters).toContainText('15,600 ₽');
  });

  test('every part can be drawn and typed, copied in a row and undone', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await page.getByRole('radio', { name: 'Draw a stick' }).click();
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    const spot = { x: box.width * 0.45, y: box.height * 0.7 };
    await canvas.click({ position: spot });
    await page.getByRole('radio', { name: 'Along Z' }).click();
    await page.getByLabel('Length', { exact: true }).fill('2500');
    await page.getByRole('button', { name: 'Apply the length' }).click();
    await expect.poll(async () => (await model(page)).items.length).toBe(1);
    const [stick] = (await model(page)).items;
    expect([stick.material, stick.end.z - stick.start.z]).toEqual(['ru-50x150', 2500]);

    await page.getByRole('radio', { name: 'Select', exact: true }).click();
    // shown whole, the only stick stands in the middle of the view
    await page.getByRole('button', { name: 'Show all', exact: true }).click();
    const view = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: view.width / 2, y: view.height / 2 } });
    await expect(page.getByLabel('Length, mm')).toHaveValue('2500');
    await page.getByRole('radio', { name: 'Copy in a row' }).click();
    await page.getByRole('radio', { name: 'Along X' }).click();
    await page.getByLabel('Copies').fill('3');
    await page.getByLabel('Length', { exact: true }).fill('600');
    await page.getByRole('button', { name: 'Apply the length' }).click();
    const xs = async () => (await model(page)).items.map((i: { start: { x: number } }) => i.start.x - stick.start.x);
    await expect.poll(xs).toEqual([0, 600, 1200, 1800]);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(xs).toEqual([0]);
  });

  test('a roof is mirrored to the other side from its menu, stays there when it is moved and changed, and comes back from its window', async ({
    page,
  }) => {
    await fresh(page, '/modeling/design');
    await page.waitForFunction(() => 'solsmith' in window);
    const run = (source: string) =>
      page.evaluate(async (s) => (await (window as unknown as { solsmith: { run: (s: string) => Promise<{ answer: unknown }> } }).solsmith.run(s)).answer, source); // prettier-ignore
    await run('container({ size: "20" }); roof({ safety: null })');
    const farthest = () => run('Math.max(...find("pile").map((p) => p.from[1]))') as Promise<number>;
    expect(await farthest()).toBeGreaterThan(2438);
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    await canvas.click({ button: 'right', position: { x: box.width / 2, y: box.height * 0.45 } });
    await page.getByRole('menuitem', { name: 'Mirror front to back' }).click();
    await expect.poll(farthest).toBeLessThan(0);

    await canvas.click({ position: { x: box.width / 2, y: box.height * 0.45 } });
    await page.getByRole('button', { name: 'Change', exact: false }).first().click();
    const canopy = page.getByLabel('Canopy is');
    await expect(canopy).toContainText('At the front');
    // moved by hand it stays where it is, until somebody puts it back
    await page.getByRole('button', { name: 'Cancel' }).click();
    const left = () => run('box("Roof on 20′").min[0]') as Promise<number>;
    const before = await left();
    await run('move("Roof on 20′", [150, 0, 0])');
    await canvas.click({ position: { x: box.width / 2, y: box.height * 0.45 } });
    await page.getByRole('button', { name: 'Change', exact: false }).first().click();
    await page.getByLabel('Pitch, °').fill('12');
    await page.getByRole('button', { name: 'Change', exact: true }).click();
    await expect.poll(left).toBeCloseTo(before + 150, 0);
    await canvas.click({ position: { x: box.width / 2, y: box.height * 0.45 } });
    await page.getByRole('button', { name: 'Change', exact: false }).first().click();
    await page.getByRole('button', { name: 'Put it back' }).click();
    await expect(canopy).toContainText('At the back');
  });

  test('a terrace goes round a container on the sides that are chosen, keeps clear of its doors, and is framed anew round what is put in its way', async ({
    page,
  }) => {
    await fresh(page, '/modeling/design');
    await page.waitForFunction(() => 'solsmith' in window);
    const run = (source: string) =>
      page.evaluate(async (s) => (await (window as unknown as { solsmith: { run: (s: string) => Promise<{ answer: unknown }> } }).solsmith.run(s)).answer, source); // prettier-ignore
    await run('site({ code: "ru", snow: 1.5, wind: 0.23, soil: "firm" }); container({ size: "20" })');
    await page.getByRole('button', { name: 'Terrace', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Terrace' });
    const build = dialog.getByRole('button', { name: 'Build the terrace' });
    await expect(dialog.getByLabel('Beside')).toContainText('Container 20′');
    await expect(build).toBeEnabled(WORKED);
    await noHorizontalOverflow(page);
    // on the ground its doors would not open over a deck, and that is said
    await dialog.getByRole('button', { name: 'Right' }).click();
    await expect(dialog.getByText('The doors would not open over it')).toBeVisible(WORKED);
    await expect(build).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await run('move("container", [0, 0, 400])');
    await page.getByRole('button', { name: 'Terrace', exact: true }).click();
    await dialog.getByRole('button', { name: 'Right' }).click();
    await expect(dialog.getByText('Cheapest that holds')).toBeVisible(WORKED);
    await expect(build).toBeEnabled(WORKED);
    await build.click();
    await expect(dialog).toBeHidden();
    const boards = () => run('count("decking")') as Promise<number>;
    const whole = await boards();
    expect(whole).toBeGreaterThan(20);
    expect(await run('check().every((v) => v.state === "go")')).toBe(true);

    // a post nobody asked the terrace about
    await run('add({ role: "post", material: "200x200", from: [3000, -1000, 0], to: [3000, -1000, 3000] }); remake("Terrace: Container 20′")'); // prettier-ignore
    expect(await run('find("decking").some((b) => b.notches || b.from[0] > 3000)')).toBe(true);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => run('count("post")')).toBe(0);
    expect(await boards()).toBe(whole);
  });

  test('a terrace may lie on slabs on the ground, in front of a half of a container, and holds', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await page.waitForFunction(() => 'solsmith' in window);
    const run = (source: string) =>
      page.evaluate(async (s) => (await (window as unknown as { solsmith: { run: (s: string) => Promise<{ answer: unknown }> } }).solsmith.run(s)).answer, source); // prettier-ignore
    await run('site({ code: "ru", snow: 1.5, wind: 0.23, soil: "firm" }); container({ size: "20" })');
    await page.getByRole('button', { name: 'Terrace', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Terrace' });
    await dialog.getByRole('radio', { name: 'Slabs on the ground' }).click();
    await dialog.locator('#t-length').fill('3000');
    await dialog.locator('#t-length').press('Tab');
    const build = dialog.getByRole('button', { name: 'Build the terrace' });
    await expect(build).toBeEnabled(WORKED);
    await noHorizontalOverflow(page);
    await build.click();
    await expect(dialog).toBeHidden();
    expect(await run('find("pile").every((p) => p.material.startsWith("ru-pad"))')).toBe(true);
    expect(await run('check().every((v) => v.state === "go")')).toBe(true);
  });

  test('what was changed by hand in a roof is still there when the roof is changed, until somebody drops it', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await page.waitForFunction(() => 'solsmith' in window);
    const run = (source: string) =>
      page.evaluate(async (s) => (await (window as unknown as { solsmith: { run: (s: string) => Promise<{ answer: unknown }> } }).solsmith.run(s)).answer, source); // prettier-ignore
    await run('container({ size: "20" }); roof({ safety: null })');
    const rafters = () => run('count("rafter")') as Promise<number>;
    const all = await rafters();
    await run('remove(find("rafter")[0].id)');
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    const change = async (pitch: string) => {
      await canvas.click({ position: { x: box.width / 2, y: box.height * 0.45 } });
      await page.getByRole('button', { name: 'Change', exact: false }).first().click();
      await page.getByLabel('Pitch, °').fill(pitch);
      return { ok: page.getByRole('button', { name: 'Change', exact: true }) };
    };
    const first = await change('12');
    await expect(page.getByText('1 change made by hand stays')).toBeVisible();
    await first.ok.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await rafters()).toBe(all - 1);

    const second = await change('14');
    await page.getByRole('button', { name: 'Drop' }).click();
    await second.ok.click();
    await expect.poll(rafters).toBe(all);
  });

  test('new projects start with the environment of the settings, and each can have its own', async ({ page }) => {
    await fresh(page, '/modeling/design');
    const settings = page.getByRole('dialog', { name: 'Settings' });
    const [sizes, snow] = [page.getByLabel('Standard sizes'), page.locator('#l-snow')];
    const tab = (name: string) => settings.getByRole('radio', { name, exact: true }).click();
    const startNew = async () => {
      await page.getByRole('button', { name: 'Project menu' }).click();
      await page.getByRole('menuitem', { name: 'New project' }).click();
    };
    await page.getByRole('button', { name: 'Settings' }).click();
    await sizes.selectOption('eu');
    await snow.fill('1.8');
    await snow.press('Tab');
    await noHorizontalOverflow(page);
    // the open project has nothing in it and nothing of its own yet
    await tab('This project');
    await expect(sizes).toHaveValue('eu');
    await expect(snow).toHaveValue('1.8');
    await expect(settings.getByRole('button', { name: 'Take my defaults' })).toBeDisabled();

    await snow.fill('3');
    await snow.press('Tab');
    await tab('Environment');
    await expect(snow).toHaveValue('1.8');
    await tab('This project');
    await expect(snow).toHaveValue('3');
    await settings.getByRole('button', { name: 'Take my defaults' }).click();
    await expect(snow).toHaveValue('1.8');
    await snow.fill('2.4');
    await snow.press('Tab');
    await settings.getByRole('button', { name: 'Make my defaults' }).click();
    await page.keyboard.press('Escape');
    await expect(settings).toBeHidden();

    await page.reload();
    await buildRoof(page);
    await startNew();
    await expect.poll(async () => (await model(page)).items.length).toBe(0);
    const { preset, site } = await model(page);
    expect([preset, site.code, site.snow]).toEqual(['eu', 'eu', 2.4]);
  });

  test('beams that are thicker than they have to be are made cheaper from any piece of the roof, and that can be undone', async ({
    page,
  }) => {
    await fresh(page, '/modeling/design');
    await page.waitForFunction(() => 'solsmith' in window);
    await page.evaluate(() =>
      (window as unknown as { solsmith: { run: (s: string) => unknown } }).solsmith.run(
        'site({ code: "ru", snow: 1.5, wind: 0.23 }); roof({ on: "new:20-standard", shape: "mono" }); set("beam", { material: "200x200" })',
      ),
    );
    const beams = async () => [
      ...new Set(
        ((await model(page)).items as { role?: string; material: string }[]).filter((i) => i.role === 'beam').map((i) => i.material),
      ),
    ];
    await expect.poll(beams).toEqual(['ru-200x200']);
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: box.width * 0.5, y: box.height * 0.4 } });
    await page.getByRole('button', { name: 'Cheaper', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Make it cheaper' });
    await expect(dialog.getByRole('status')).toContainText('It holds', { timeout: 20_000 });
    await expect(dialog.getByRole('listitem')).toHaveText(/Beam.*200×200.*50×150/);
    await noHorizontalOverflow(page);
    await dialog.getByRole('button', { name: 'Replace' }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(beams).toEqual(['ru-50x150']);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(beams).toEqual(['ru-200x200']);
  });

  test('from a piece to its roof and back the actions stay where they are, and nothing below moves', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: box.width * 0.5, y: box.height * 0.4 } });
    const panel = page.getByRole('region', { name: 'Selected' });
    const steps = panel.getByRole('radio');
    const actions = panel.getByRole('group', { name: 'What to do with it' }).getByRole('button');
    const places = async () => {
      const lower = await page.getByRole('heading', { name: 'In total' }).boundingBox();
      const own = await Promise.all((await actions.all()).map(async (b) => [await b.innerText(), await b.boundingBox()]));
      return JSON.stringify([own, lower]);
    };
    const piece = await panel.getByRole('heading').innerText();
    const before = await places();
    const whole = (await model(page)).groups[0].name as string;
    await steps.last().click();
    await expect(panel.getByRole('heading')).toHaveText(whole);
    expect(await places()).toBe(before);
    await steps.first().click();
    await expect(panel.getByRole('heading')).toHaveText(piece);
    expect(await places()).toBe(before);

    // what is of the whole roof says so by going to it, and it is still there afterwards
    await actions.filter({ hasText: 'Change' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(panel.getByRole('heading')).toHaveText(whole);
    await noHorizontalOverflow(page);
  });

  test('the menu of a post copies it to where the next click is', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    const items = async () => (await model(page)).items as { id: string; kind: string; role?: string; group?: string }[];
    const before = await items();
    const middle = { x: box.width * 0.5, y: box.height * 0.4 };
    await canvas.click({ button: 'right', position: middle });
    const menu = page.getByRole('menu');
    // one part first, the whole roof one step further
    await menu.getByRole('menuitemradio', { name: /^Roof/ }).last().click();
    await expect(page.getByRole('heading', { name: (await model(page)).groups[0].name })).toBeVisible();
    await canvas.click({ button: 'right', position: middle });
    await menu.getByRole('menuitemradio').first().click();
    await canvas.click({ button: 'right', position: middle });
    await menu.getByRole('menuitem', { name: 'Copy' }).click();
    await canvas.hover({ position: { x: middle.x + 40, y: middle.y + 60 } });
    await expect(page.getByText('Choose where the first copy goes.')).toBeVisible();
    await canvas.click({ position: { x: middle.x + 60, y: middle.y + 80 } });
    await expect.poll(async () => (await items()).length).toBe(before.length + 1);
    const known = new Set(before.map((i) => i.id));
    expect((await items()).find((i) => !known.has(i.id))!.group).toBeUndefined();
    await expect(page.getByRole('radio', { name: 'Select', exact: true })).toBeChecked();

    // called off with Esc: nothing is added
    await canvas.click({ button: 'right', position: middle });
    await menu.getByRole('menuitem', { name: 'Copy' }).click();
    await page.keyboard.press('Escape');
    await canvas.click({ position: { x: middle.x + 60, y: middle.y + 80 } });
    expect((await items()).length).toBe(before.length + 1);
  });

  test('Move takes hold of a whole roof, or of several things, with nothing selected before', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    interface Placed {
      id: string;
      kind: string;
      group?: string;
      start?: P;
      origin?: P;
      at?: P;
      points?: P[];
    }
    interface P {
      x: number;
      y: number;
      z: number;
    }
    const items = async (): Promise<Placed[]> => (await model(page)).items;
    const placeOf = (i: Placed) => (i.start ?? i.origin ?? i.at ?? i.points![0])!;
    const before = await items();
    const shifts = async () => {
      const now = await items();
      return new Map(
        now.map((i, k) => {
          const [a, b] = [placeOf(before[k]!), placeOf(i)];
          return [i.id, [b.x - a.x, b.y - a.y, b.z - a.z].map(Math.round).join()] as const;
        }),
      );
    };

    const move = page.getByRole('radio', { name: 'Move', exact: true });
    await move.click();
    await expect(move).toBeChecked();
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    const [x, y] = [box.width * 0.5, box.height * 0.4];
    const drag = async (x: number, y: number) => {
      await page.mouse.move(box.x + x, box.y + y);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 30, box.y + y + 10, { steps: 3 });
      await page.mouse.move(box.x + x + 60, box.y + y + 20, { steps: 3 });
      await page.mouse.up();
    };
    await drag(x, y);
    const roof = before.find((i) => i.kind === 'panel')!.group;
    const container = before.find((i) => i.kind === 'box')!;
    await expect.poll(async () => (await shifts()).get(container.id)).toBe('0,0,0');
    const moved = new Set([...(await shifts())].filter(([id]) => before.find((i) => i.id === id)!.group === roof).map(([, by]) => by));
    expect(moved.size).toBe(1);
    expect([...moved][0]).not.toBe('0,0,0');
    expect([...moved][0]).toMatch(/,0$/);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => new Set((await shifts()).values())).toEqual(new Set(['0,0,0']));

    // everything together
    await page.keyboard.press('ControlOrMeta+a');
    await drag(x, y);
    await expect.poll(async () => (await shifts()).get(container.id)).not.toBe('0,0,0');
    expect(new Set((await shifts()).values()).size).toBe(1);
  });

  test('clamps in the order lead to our shop with their number', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    const clamps = (await model(page)).items.filter((i: { part?: string }) => i.part === 'corner-clamp').length;
    expect(clamps).toBeGreaterThan(0);
    await page.goto('./#/modeling/order');
    const link = page.getByRole('link', { name: 'In our shop' });
    await expect(link).toHaveCount(1);
    await expect(page.getByText(/Load not tested yet/)).toBeVisible();
    await noHorizontalOverflow(page);
    await link.click();
    await expect(page).toHaveURL(/#\/shop\/catalog\/dc20\?sets=/);
    await expect(page.getByLabel('Sets')).toHaveValue(String(clamps));
  });

  test('changing the country asks about parts, shows what gets smaller, and can be undone', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    const sizes = await openSizes(page);
    const materials = async () => new Set<string>((await model(page)).items.map((i: { material?: string }) => i.material ?? 'box'));
    await sizes.selectOption('us');
    const ask = page.getByRole('alertdialog');
    await expect(ask.getByText('Board 50×200 → Lumber 2×8 (38×184)')).toBeVisible();
    await expect(ask.getByText('smaller', { exact: true }).first()).toBeVisible();
    await noHorizontalOverflow(page);
    await ask.getByRole('button', { name: 'Only new parts' }).click();
    await expect(sizes).toHaveValue('us');
    expect((await materials()).has('ru-50x200')).toBe(true);

    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Undo' }).click();
    await openSizes(page);
    await expect(sizes).toHaveValue('ru');
    await sizes.selectOption('us');
    await ask.getByRole('button', { name: 'Swap the parts too' }).click();
    await expect.poll(async () => (await materials()).has('na-2x8')).toBe(true);
    expect([...(await materials())].filter((m) => m.startsWith('ru-'))).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Order list' }).click();
    await expect(page.getByText('Lumber 2×8').first()).toBeVisible();
    await expect(page.getByText(/ft³/).first()).toBeVisible();
  });

  test('an own preset is kept on the device and travels in the project file', async ({ page }) => {
    await fresh(page, '/modeling/design');
    const sizes = await openSizes(page);
    await page.getByRole('button', { name: 'Save as my sizes' }).click();
    await page.getByLabel('Name', { exact: true }).fill('My sawmill');
    await page.getByLabel('Rafters', { exact: true }).selectOption({ label: 'Board 50×150' });
    await page.getByLabel('Rafter spacing, mm').fill('500');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sizes.locator('option:checked')).toHaveText('My sawmill');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Roof', exact: true }).click();
    await page.getByText('Frame Board 50×150').click();
    await expect(page.getByLabel('Rafters', { exact: true }).locator('option:checked')).toHaveText('Board 50×150');
    await page.getByRole('button', { name: 'Build the roof' }).click();

    const menu = async (item: string) => {
      await page.getByRole('button', { name: 'Project menu' }).click();
      await page.getByRole('menuitem', { name: item }).click();
    };
    const file = await saved(page, () => menu('Save as file'));
    // another device: nothing saved there
    await fresh(page, '/modeling/design');
    await openSizes(page);
    await expect(sizes).toHaveValue('ru');
    await page.keyboard.press('Escape');
    const projectFile = page.getByRole('banner').locator('input[type=file]');
    await projectFile.setInputFiles({ name: 'roof.json', mimeType: 'application/json', buffer: file.data });
    await openSizes(page);
    await expect(sizes.locator('option:checked')).toHaveText('My sawmill');
    await page.keyboard.press('Escape');
    await expect(page.getByText('In total')).toBeVisible();

    await projectFile.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"kind":"x"}') });
    await expect(page.getByText('It belongs to another program.')).toBeVisible();
  });

  test('steel, piles and clamps go into the order next to timber', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/modeling/design');
    await page.getByRole('button', { name: 'Container', exact: true }).click();
    await page.getByLabel('Clamps in the corner fittings').selectOption({ label: 'At the top and bottom, 8' });
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect.poll(async () => (await model(page)).items.length).toBe(9);

    await page.getByRole('button', { name: 'Piles under Container 20′' }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await noHorizontalOverflow(page);
    await expect.poll(async () => (await model(page)).items.length).toBe(15);

    // an own steel section is drawn with like any other
    await openSizes(page);
    await page.getByRole('button', { name: 'Add my own' }).click();
    await page.getByLabel('Kind', { exact: true }).selectOption({ label: 'Steel by length' });
    await page.getByLabel('Name', { exact: true }).fill('My tube');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('radio', { name: 'Draw a stick' }).click();
    await page.getByLabel('Material', { exact: true }).selectOption({ label: 'My tube 60×60×3' });
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: box.width * 0.4, y: box.height * 0.85 } });
    await page.getByRole('radio', { name: 'Along Z' }).click();
    await page.getByLabel('Length', { exact: true }).fill('3000');
    await page.getByRole('button', { name: 'Apply the length' }).click();
    await expect.poll(async () => (await model(page)).items.length).toBe(16);

    await page.goto('./#/modeling/order');
    const order = page.getByRole('list', { name: 'Order list' }).getByRole('listitem');
    // without a graphics card the drawing that is left behind can hold the browser up for seconds
    await expect(order.filter({ hasText: 'Corner-fitting clamp' })).toContainText('8 pcs', WORKED);
    await expect(order.filter({ hasText: 'Screw pile' })).toContainText('6 pcs');
    await expect(order.filter({ hasText: 'My tube' })).toContainText('3 m × 1 pc');
    await expect(order.filter({ hasText: 'My tube' })).toContainText('kg');
    await expect(page.getByText(/Steel to buy/)).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test('a pile plan is seen in 3D, and what is changed there comes back to it', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/drawing/design');
    const view = page.getByRole('radiogroup', { name: '2D or 3D' });
    await view.getByRole('radio', { name: 'In space (3D)' }).click();
    await expect(page).toHaveURL(/#\/modeling\/design$/);
    const items = async () => (await model(page)).items as { kind: string; role?: string; start: { x: number }; end: { x: number } }[];
    const piles = async () => (await items()).filter((i) => i.role === 'pile').length;
    await expect.poll(piles).toBe(6);
    expect((await items()).filter((i) => i.kind === 'box')).toHaveLength(1);
    await noHorizontalOverflow(page);

    // two more in 3D, next to the drawn ones
    await page.getByRole('button', { name: 'Piles', exact: true }).click();
    await page.getByLabel('Piles in a row', { exact: true }).fill('2');
    await page.getByLabel('Rows', { exact: true }).fill('1');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect.poll(piles).toBe(8);

    await view.getByRole('radio', { name: 'Flat, from above (2D)' }).click();
    await expect(page).toHaveURL(/#\/drawing\/design$/);
    await expect(page.getByText('Piles (8)')).toBeVisible();
    await noHorizontalOverflow(page);
    // and once more there: nothing is doubled
    await view.getByRole('radio', { name: 'In space (3D)' }).click();
    await expect(page).toHaveURL(/#\/modeling\/design$/);
    await page.waitForTimeout(500);
    expect(await piles()).toBe(8);
  });

  test('both views share one history, and a script does what a hand does', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/drawing/design');
    const history = page.getByRole('list', { name: 'History and scripts' });
    const script = async (text: string) => {
      await page.getByRole('textbox', { name: 'Script' }).fill(text);
      await page.getByRole('button', { name: 'Run', exact: true }).click();
    };
    await page.getByText('History and scripts').click();
    await script('for (const p of pileList()) setPile(p.id, { above: 500 })');
    await expect(history.getByRole('button')).toHaveText(['Pile changed · C1 and 5 more', 'Opened']);
    await expect(page.getByRole('status').filter({ hasText: 'Done' })).toBeVisible();

    await page.getByRole('radio', { name: 'In space (3D)' }).click();
    await expect(page.locator('canvas')).toBeVisible();
    const heads = async () => (await model(page)).items.filter((i: { role?: string }) => i.role === 'pile').map((p: { start: { z: number } }) => p.start.z); // prettier-ignore
    expect(await heads()).toEqual(Array(6).fill(500));
    await page.getByText('History and scripts').click();
    await script('container({ size: "20", at: [0, 5000, 0] })\nremove("nothing like this")');
    await expect(page.getByText(/^Line 2: /)).toBeVisible();
    await expect(history.getByRole('button')).toHaveCount(2); // all of a script or nothing
    await script('spread("pile", { times: 2 })');
    await noHorizontalOverflow(page);

    // back over both, from here
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(heads).toEqual(Array(6).fill(300));
    await page.reload();
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect.poll(heads).toEqual(Array(6).fill(500));
  });

  test('a container carries the roof unless told otherwise; one switch leads to the plan', async ({ page, isMobile }) => {
    await fresh(page, '/modeling/design');
    await page.getByRole('button', { name: 'Roof', exact: true }).click();
    const carries = page.getByLabel('What carries it');
    await expect(carries.locator('option:checked')).toHaveText('The container: beams on top of it');
    await page.getByLabel('Shape', { exact: true }).selectOption({ label: 'One slope' });
    await expect(page.getByLabel('Pile under each post')).toBeHidden();
    await carries.selectOption({ label: 'Long posts beside the container' });
    await page.getByRole('group', { name: 'Support' }).getByText('Support').click();
    await expect(page.getByLabel('Pile under each post')).toBeVisible();
    await carries.selectOption({ label: 'The container: beams on top of it' });
    await page.getByRole('button', { name: 'Build the roof' }).click();
    await page.getByText('Check before you build:').click();
    await expect(page.getByText(/pack that gap under the beams/)).toBeVisible();
    const parts = ((await model(page)).items as { kind: string; part?: string; role?: string }[]).filter((i) => i.part === 'corner-clamp');
    expect(parts).toHaveLength(4);

    if (isMobile) await page.getByRole('button', { name: 'Sections' }).click();
    await expect(page.getByRole(isMobile ? 'menuitem' : 'link', { name: 'Shop' })).toBeVisible();
    await expect(page.getByRole(isMobile ? 'menuitem' : 'link', { name: '2D drawing' })).toHaveCount(0);
  });

  test('a roof and piles go to the container that is selected, and the roof can be moved along it', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/modeling/design');
    for (const length of ['20′', '40′']) {
      await page.getByRole('button', { name: 'Container', exact: true }).click();
      await page.getByLabel('Length', { exact: true }).selectOption({ label: length });
      await page.getByRole('button', { name: 'Add', exact: true }).click();
    }
    const covers = page.getByLabel('What it covers');
    // the one just added is selected
    await page.getByRole('button', { name: 'Roof over Container 40′' }).click();
    await expect(covers.locator('option:checked')).toHaveText('Container 40′');
    await page.getByText('Position and overhangs').click();
    await page.getByLabel('Raise it by').fill('500');
    await page.getByLabel('Overhang on the left').fill('0');
    await page.getByLabel('Overhang on the right').fill('1000');
    await noHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Build the roof' }).click();
    const { items } = await model(page);
    const [, long] = items.filter((i: { kind: string }) => i.kind === 'box');
    const xs = items.flatMap((i: { points?: { x: number }[] }) => (i.points ?? []).map((p) => p.x - long.origin.x));
    expect([Math.min(...xs), Math.max(...xs)].map(Math.round)).toEqual([0, 12192 + 1000]);

    // nothing is selected now: it is the one without a roof
    await page.getByRole('button', { name: 'Roof', exact: true }).click();
    await expect(covers.locator('option:checked')).toHaveText('Container 20′');
    await page.getByRole('button', { name: 'Build the roof' }).click();
    // both have one: it has to be said
    await page.getByRole('button', { name: 'Roof', exact: true }).click();
    await expect(covers.locator('option:checked')).toHaveText('Choose…');
    await expect(page.getByRole('button', { name: 'Build the roof' })).toBeDisabled();
    await covers.selectOption({ label: 'Container 20′' });
    await expect(page.getByRole('button', { name: 'Build the roof' })).toBeEnabled();
  });

  test('fits a narrow phone in Russian', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone layout');
    await page.setViewportSize({ width: 360, height: 740 });
    await fresh(page, '/modeling/design', 'ru');
    await noHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Крыша', exact: true }).click();
    await noHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Построить крышу' }).click();
    for (const mode of ['order', 'loads', 'print', 'design']) {
      await page.goto(`./#/modeling/${mode}`);
      await expect(page.getByRole('heading').first()).toBeVisible();
      for (const width of [1100, 1024, 768, 390, 360]) {
        await page.setViewportSize({ width, height: 740 });
        await noHorizontalOverflow(page);
      }
      // the modes do not slide over the logo either
      const [logo, modes] = [page.getByRole('button', { name: 'Разделы' }), page.getByRole('navigation', { name: 'Режим' })];
      const right = await logo.evaluate((e) => e.getBoundingClientRect().right);
      expect(await modes.evaluate((e) => e.getBoundingClientRect().left)).toBeGreaterThanOrEqual(right);
    }
  });
});

test.describe('Assembly', () => {
  test('leads through the building step by step, and joints can be made another way', async ({ page }) => {
    await fresh(page, '/modeling/assembly');
    await expect(page.getByText('Nothing to build yet')).toBeVisible();
    await page.goto('./#/modeling/design');
    await buildRoof(page);
    await page.goto('./#/modeling/assembly');
    const steps = page.getByRole('combobox', { name: 'Steps' });
    await expect(page.getByRole('heading', { name: 'Set out' })).toBeVisible();
    await page.getByRole('button', { name: 'Next step' }).click();
    await expect(page.getByRole('heading', { name: 'Piles' })).toBeVisible();
    await expect(page.getByText(/^Drive 4 piles, 2,500 mm into the ground/)).toBeVisible();

    await steps.selectOption({ label: (await steps.locator('option', { hasText: 'Rafters' }).textContent())! });
    await page.getByText(/^Take/).click();
    await expect(page.getByText('Board 50×200').first()).toBeVisible();
    await page.getByRole('button', { name: /^Rafter on a beam/ }).click();
    await expect(page.getByRole('img', { name: 'Where they go: Rafter on a beam' })).toBeVisible();
    await page.getByText('Number and size').click();
    await page.getByLabel('In each').fill('3');
    await expect(page.getByRole('button', { name: /^Rafter on a beam 3 screws 8×280/ })).toBeVisible();
    await page.getByRole('radio', { name: /nails 3×80/ }).check();
    await expect(page.getByRole('button', { name: /^Rafter on a beam 3 nails 3×80/ })).toBeVisible();
    expect((await model(page)).joints).toEqual({ rafter: { by: 'nails' } });
    await page.getByRole('button', { name: 'As usual' }).click();
    await expect(page.getByRole('button', { name: /^Rafter on a beam 2 screws 8×280/ })).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test('stands a post in a bracket, buys it, and makes all joints the best way in one step', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    await page.goto('./#/modeling/assembly');
    const steps = page.getByRole('combobox', { name: 'Steps' });
    await steps.selectOption({ label: (await steps.locator('option', { hasText: 'Posts' }).textContent())! });
    await page.getByRole('button', { name: /^Pile/ }).click();
    const shoe = page.getByRole('radio', { name: /^U bracket/ });
    await shoe.check();
    await expect(page.getByText(/^Fix the U bracket to the head of the pile/)).toBeVisible();
    expect((await model(page)).joints).toEqual({ pile: { by: 'connector' } });
    await noHorizontalOverflow(page);
    await page.goto('./#/modeling/order');
    const order = page.getByRole('list', { name: 'Order list' }).getByRole('listitem');
    await expect(order.filter({ hasText: /^U bracket for a/ })).toContainText('4 pcs');

    // nails hold a rafter against no wind that anybody could count: there is better
    await page.goto('./#/modeling/assembly');
    await steps.selectOption({ label: (await steps.locator('option', { hasText: 'Rafters' }).textContent())! });
    await page.getByRole('button', { name: /^Rafter on a beam/ }).click();
    await page.getByRole('radio', { name: /nails 3×80/ }).check();
    await page.getByRole('button', { name: 'Make them best' }).click();
    await expect(page.getByRole('button', { name: 'Make them best' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Rafter on a beam 2 screws 8×280/ })).toBeVisible();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByRole('radio', { name: /nails 3×80/ })).toBeChecked();
  });

  test('a rafter gets a level seat as deep as the code lets it, and can do without', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    await page.goto('./#/modeling/assembly');
    const steps = page.getByRole('combobox', { name: 'Steps' });
    await steps.selectOption({ label: (await steps.locator('option', { hasText: 'Rafters' }).textContent())! });
    const said = page.getByText(/^Saw a level seat in each rafter/);
    await expect(said).toBeVisible();
    await page.getByRole('button', { name: /^Rafter on a beam/ }).click();
    await page.getByRole('switch', { name: /seat/i }).click();
    await expect(said).toHaveCount(0);
    expect((await model(page)).joints).toEqual({ rafter: { cut: false } });
    await page.getByRole('switch', { name: /seat/i }).click();
    await expect(said).toBeVisible();
    expect((await model(page)).joints).toBeUndefined();
  });

  test('prints the whole guide with a picture to every step', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    await page.evaluate(() => (window.print = () => document.body.setAttribute('data-printed', '')));
    await page.goto('./#/modeling/assembly');
    await page.getByRole('button', { name: 'Print the guide' }).click();
    await expect(page.locator('body[data-printed]')).toHaveCount(1);
    const steps = await page.getByRole('combobox', { name: 'Steps' }).locator('option').count();
    await expect(page.locator('.print-sheet img')).toHaveCount(steps);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.print-sheet').getByRole('heading', { name: /Rafters/ })).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
  });

  test('the cutting map says where to saw, draws a piece, keeps what is done and goes on paper', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/modeling/design');
    await page.waitForFunction(() => 'solsmith' in window);
    const run = (source: string) =>
      page.evaluate(async (s) => (await (window as unknown as { solsmith: { run: (s: string) => Promise<{ answer: unknown }> } }).solsmith.run(s)).answer, source); // prettier-ignore
    // three of 1900, and two braces at 45° that share a cut: 1540 + 5.66 + 1340 from a stick of 3 m
    await run(`for (let i = 0; i < 3; i++) add({ role: "stud", material: "50x150", from: [i * 600, 0, 0], to: [i * 600, 0, 1900] });
      for (let i = 0; i < 2; i++) add({ role: "stick", material: "50x100", from: [0, 500 * (i + 1), 0], to: [1440, 500 * (i + 1), 0], cutStart: 45, cutEnd: -45 })`);
    await page.goto('./#/modeling/order');
    await page.getByRole('heading', { name: 'Cutting map' }).click();
    const studs = page.getByRole('region', { name: /^Board.* 50×150$/ });
    await expect(studs.getByText('1,900 · 3,804 · 5,708')).toBeVisible();
    const braces = page.getByRole('region', { name: /^Board.* 50×100$/ });
    await expect(braces.getByText('start 0 /45° · 1,540 \\45° · 2,886 /45°')).toBeVisible();
    await braces.getByRole('button', { name: 'B1: 1,540, 2 pcs' }).click();
    await expect(page.getByRole('img', { name: 'Piece B1' })).toBeVisible();
    await expect(page.getByText('Both ends: 45° from square: 100 over the width')).toBeVisible();
    await noHorizontalOverflow(page);

    // what is sawn stays ticked on this device
    await studs.getByRole('checkbox').check();
    await expect(page.getByText('1 of 2 sticks sawn')).toBeVisible();
    await page.reload();
    await expect(page.getByText('1 of 2 sticks sawn')).toBeVisible();

    await page.getByRole('heading', { name: 'Cutting map' }).click();
    const card = page.getByRole('button', { name: 'Print', exact: true });
    const csv = await saved(page, () => card.locator('..').getByRole('button', { name: 'CSV' }).click());
    expect(csv.name).toBe('pieces.csv');
    expect(csv.data.toString()).toMatch(/^B1,"Board.* 50×100",2,1540,1540,1340,45,-45,/m);
    await page.evaluate(() => (window.print = () => document.body.setAttribute('data-printed', '')));
    await card.click();
    await expect(page.locator('body[data-printed]')).toHaveCount(1);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.print-sheet').getByRole('img', { name: 'Piece B1' })).toBeVisible();
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

    // the same mark on what is selected in 3D, and in the guide
    await braces.getByRole('button', { name: 'B1: 1,540, 2 pcs' }).click();
    await page.getByRole('link', { name: 'Show in 3D' }).click();
    // the map says so too, and stays until the other page is there
    await page.locator('summary', { hasText: 'Piece B1' }).click();
    await expect(page.getByRole('img', { name: 'Piece B1' })).toBeVisible();
    await page.goto('./#/modeling/assembly');
    await page.getByRole('combobox', { name: 'Steps' }).selectOption('walls');
    await page.getByText(/^Take/).click();
    await expect(page.getByRole('listitem').filter({ hasText: /A1.*Board.* 50×150/ })).toBeVisible();
  });

  test('wood is treated by where it stands: one choice, in the order, in the guide, and piece by piece', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    await page.getByRole('link', { name: /^Wood: \d+ l of preservative/ }).click();
    const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Wood protection' }) });
    await expect(card).toBeInViewport();
    const order = page.getByRole('list', { name: 'Order list' }).getByRole('listitem');
    await expect(order.filter({ hasText: 'Exterior wood stain' })).toBeVisible();
    await card.getByLabel('Outside').selectOption('colour');
    await expect(order.filter({ hasText: 'Exterior wood stain' })).toHaveCount(0);
    await expect(order.filter({ hasText: 'Exterior wood paint' }).first()).toContainText(/ l × \d+ cans?/);
    await expect(order.filter({ hasText: 'Oil primer' }).first()).toBeVisible();
    await noHorizontalOverflow(page);

    // without it nothing is ordered, and the code is not met
    await card.getByRole('switch', { name: 'Treat the wood' }).click();
    await expect(order.filter({ hasText: / cans?/ })).toHaveCount(0);
    await expect(card.getByRole('alert')).toContainText('СП 28.13330.2017 wants');
    await card.getByRole('button', { name: 'Protect the wood' }).click();
    await expect(card.getByRole('alert')).toHaveCount(0);
    expect((await model(page)).protect).toEqual({ outside: 'visible', inside: 'bare' });

    await page.goto('./#/modeling/assembly');
    await page.getByRole('combobox', { name: 'Steps' }).selectOption('treat');
    await expect(page.getByText(/^Brush or dip the wood on all sides/)).toBeVisible();

    await page.goto('./#/modeling/design');
    await page.keyboard.press('ControlOrMeta+a');
    await page.getByText('Wood protection', { exact: true }).click();
    await page.getByLabel('Treat with').selectOption('pressure');
    await page.goto('./#/modeling/order');
    await expect(order.filter({ hasText: 'pressure-treated' }).first()).toBeVisible();
  });

  test('shows the joints of what is selected on the Design tab', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    await page.keyboard.press('ControlOrMeta+a');
    await page.getByText('Joints', { exact: true }).click();
    await expect(page.getByRole('list', { name: 'Joints' }).getByText('Rafter on a beam')).toBeVisible();
  });
});

test.describe('Site', () => {
  const card = (page: Page, title: string) => page.locator('section').filter({ has: page.getByRole('heading', { name: title }) });

  test('piles fit the land, which can be levelled and taken away again', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    await page.goto('./#/modeling/site');
    await expect(page.getByText('All of them fit the ground')).toBeVisible();
    await page.getByRole('button', { name: 'Try an example' }).click();
    await expect(page.getByText(/40 × 30 m, 3\.\d+ m from the lowest/)).toBeVisible();
    await expect(page.getByText(/^\d of 4 do(es)? not fit the ground$/)).toBeVisible();
    await page.getByRole('button', { name: 'Fit to the ground' }).click();
    await expect(page.getByText('All of them fit the ground')).toBeVisible();

    await page.getByRole('button', { name: 'Level the place' }).click();
    await expect(card(page, 'Level place')).toContainText(/To dig out\s*\d+(\.\d+)? m³/);
    await expect(card(page, 'Level place')).toContainText('What is dug out fills the low side.');
    await noHorizontalOverflow(page);
    // everything is a step of the one history
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: 'Level the place' })).toBeVisible();
    await page.getByRole('button', { name: 'Remove the land' }).click();
    await expect(page.getByText('The ground is level until you add your land.')).toBeVisible();
    expect((await model(page)).land).toBeUndefined();
  });

  test('a survey is opened from a file or pasted, and says what is wrong with it', async ({ page }) => {
    await fresh(page, '/modeling/site');
    const upload = (name: string, text: string) =>
      page.locator('input[type=file][accept*=landxml]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
    await upload('notes.txt', 'nothing to see here');
    await expect(page.getByRole('alert')).toHaveText('No points with heights were found in it.');
    await upload('My plot.csv', 'name,x,y,z\n1,0,0,100\n2,30,0,101\n3,30,20,103\n4,0,20,102\n');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('30 × 20 m, heights 100 to 103 m');
    await dialog.getByRole('button', { name: 'Use it' }).click();
    await expect(card(page, 'Your land')).toContainText('My plot: 30 × 20 m, 3 m from the lowest');
    expect((await model(page)).land.name).toBe('My plot');

    await page.getByRole('button', { name: 'Remove the land' }).click();
    await page.getByText('Paste points').click();
    await page.getByRole('textbox', { name: 'Paste points' }).fill('0 0 5\n10 0 5.5\n10 10 6');
    await page.getByRole('button', { name: 'Use these points' }).click();
    await expect(dialog).toContainText('10 × 10 m, heights 5 to 6 m');
  });

  test('fits a narrow phone in Russian', async ({ page, isMobile }) => {
    test.skip(!isMobile);
    await page.setViewportSize({ width: 360, height: 760 });
    await fresh(page, '/modeling/site', 'ru');
    await page.getByRole('button', { name: 'Попробовать пример' }).click();
    await page.getByRole('button', { name: 'Выровнять площадку' }).click();
    await expect(page.getByText('Подсыпать', { exact: true })).toBeVisible();
    await noHorizontalOverflow(page);
  });
});

test('links from before it was the 3D tool still work', async ({ page }) => {
  await fresh(page, '/framing/frame');
  await expect(page).toHaveURL(/#\/modeling\/design$/);
  await page.goto('./#/framing/order');
  await expect(page).toHaveURL(/#\/modeling\/order$/);
});

/** An ASCII STL named "box"; `open` leaves one triangle out. */
function boxStl([w, d, h]: [number, number, number], open = false): Buffer {
  const p = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? w : 0, i & 2 ? d : 0, i & 4 ? h : 0].join(' '));
  const faces = '0 2 1,1 2 3,4 5 6,5 7 6,0 1 4,1 5 4,2 6 3,3 6 7,0 4 2,2 4 6,1 3 5,3 7 5'.split(',').slice(open ? 1 : 0);
  const facet = (f: string) =>
    `facet normal 0 0 0\nouter loop\n${f
      .split(' ')
      .map((i) => `vertex ${p[Number(i)]}`)
      .join('\n')}\nendloop\nendfacet`;
  return Buffer.from(`solid box\n${faces.map(facet).join('\n')}\nendsolid box\n`);
}

test.describe('models for 3D printing', () => {
  const open = (page: Page, name: string, buffer: Buffer) =>
    page.locator('input[type=file][accept*=".stl"]').setInputFiles({ name, mimeType: 'model/stl', buffer });

  test('opens a model, resizes it, drills a hole and saves it', async ({ page }) => {
    await fresh(page, '/modeling/print');
    await open(page, 'block.stl', boxStl([40, 30, 20]));
    await expect(page.getByText('Closed: ready to print')).toBeVisible();
    await expect(page.getByText('24 cm³')).toBeVisible();
    // twice as long, everything else along with it: 8 times the volume
    await page.getByLabel('X', { exact: true }).first().fill('80');
    await page.getByLabel('X', { exact: true }).first().press('Enter');
    await expect(page.getByText('192 cm³')).toBeVisible();

    await page.getByLabel('Shape').selectOption('cylinder');
    await page.getByLabel('Diameter').fill('10');
    await page.getByLabel('Height').fill('60');
    await page.getByRole('button', { name: 'Add to the bed' }).click();
    // the block first: the cylinder is taken from it
    await page.getByRole('button', { name: /^box/ }).click();
    await page.getByRole('checkbox', { name: 'Select Cylinder' }).check();
    await page.getByRole('button', { name: 'Subtract' }).click();
    // 192 − π·25·40 mm³ (a many-sided cylinder is a little less): 188.86–188.9 cm³
    await expect(page.getByText(/188\.(8|9)\d? cm³/)).toBeVisible();
    await expect(page.getByText('Closed: ready to print')).toBeVisible();
    await noHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: 'STL' }).click();
    const file = await saved(page, () => dialog.getByRole('button', { name: 'Save', exact: true }).click());
    expect(file.name).toBe('block.stl');
    expect(file.data.length).toBe(84 + 50 * file.data.readUInt32LE(80));

    await page.reload();
    await expect(page.getByText('1 model on the bed')).toBeVisible();
  });

  test('says when a mesh is broken, and before saving it', async ({ page }) => {
    await fresh(page, '/modeling/print');
    await open(page, 'broken.stl', boxStl([10, 10, 10], true));
    await expect(page.getByText('Not closed: a slicer may print it wrong')).toBeVisible();
    await expect(page.getByText('3 open edges — there are holes in the surface')).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(/1 model is not closed: box/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save anyway' })).toBeVisible();
    await page.keyboard.press('Escape');
    await open(page, 'notes.stl', Buffer.from('hello'));
    await expect(page.getByText(/Could not open notes\.stl/)).toBeVisible();
  });

  test('takes the drawn frame to the bed as one closed scale model', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    await page.goto('./#/modeling/print');
    await page.getByRole('button', { name: 'From the design' }).click();
    await page.getByRole('button', { name: 'Put on the bed' }).click();
    await expect(page.getByText('1 model on the bed')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Closed: ready to print')).toBeVisible();
  });
});

test('works offline once opened, solid modelling included', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto('./#/modeling/print');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.waitForFunction(async () =>
    (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url))))
      .flat()
      .some((u) => u.includes('.wasm')),
  );
  await page.reload();
  await context.setOffline(true);
  await page.evaluate(() => localStorage.setItem('buildkit/language', 'en'));
  await page.reload();
  await page.getByRole('button', { name: 'Add to the bed' }).click();
  await page.getByText('Cut with a plane').click();
  await page.getByRole('button', { name: 'Cut in two' }).click();
  await expect(page.getByText('2 models on the bed')).toBeVisible({ timeout: 15_000 });
});

test.describe('loads by building codes', () => {
  test('a roof gets snow and wind of the place, its posts their share, and a surface can be renamed', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    await page.getByRole('link', { name: 'Loads', exact: true }).first().click();
    await expect(page.getByText('Set snow and wind')).toBeVisible();
    await expect(page.getByText('Have an engineer check the design before you build.')).toBeVisible();
    await page.getByLabel(/^Snow/).selectOption('Ярославль');
    await page.getByLabel(/^Wind/).selectOption('I');
    await expect(page.getByRole('status').filter({ hasText: 'GO: the frame holds' })).toBeVisible();
    // everything but the verdict is a tap away
    await expect(page.getByRole('term').filter({ hasText: 'Pressing down' })).toBeHidden();
    await page.getByText(/^For an engineer to confirm/).click();
    await expect(page.getByText(/^4 piles in the soil: each must bear up to 1\d\.\d kN/)).toBeVisible();

    // told the soil, the app checks piles, footings and frost itself; frost of a town it knows
    await expect(page.getByText('Choose the soil to check what stands in it')).toBeVisible();
    await page.getByLabel('Soil', { exact: true }).selectOption('gravel');
    await expect(page.getByRole('status').filter({ hasText: 'GO: it holds' })).toBeVisible();
    await expect(page.getByText(/^For an engineer to confirm/)).toHaveCount(0);
    await page.getByText('Joints and footings', { exact: true }).click();
    await expect(page.getByText(/^Rafters to beams: 2 screws/)).toBeVisible();
    await expect(page.getByText(/^Under each corner of the container: a footing/)).toBeVisible();
    await page.getByLabel('Soil', { exact: true }).selectOption('firm');
    await expect(page.getByRole('status').filter({ hasText: 'NO-GO: it does not hold' })).toBeVisible();
    await expect(
      page.getByText(/^The frozen soil pulls the shaft up harder than the blades hold, though they are below the frost\./),
    ).toBeVisible();
    await page.getByLabel('Soil', { exact: true }).selectOption('bad');
    await expect(page.getByText(/need a soil survey or a test load/)).toBeVisible();
    await page.getByLabel('Soil', { exact: true }).selectOption('gravel');

    // strength on top of the code is the user's choice
    await page.getByLabel('Margin of safety').fill('1.5');
    await expect(page.getByRole('status').filter({ hasText: 'With a margin of safety of 1.5' })).toBeVisible();
    await page.getByLabel('Margin of safety').fill('1');
    // 1.8 kPa of snow with its factor of 1.4 is in the formula, with the table it is from
    await page.getByText('Loads and calculation').click();
    await expect(page.getByRole('term').filter({ hasText: 'Pressing down' })).toBeVisible();
    await expect(page.getByText('1 × 1 × 1 × 1.8')).toBeVisible();
    await expect(page.getByText(/СП 20\.13330\.2016, \(10\.1\), table Б\.1/)).toBeVisible();
    await noHorizontalOverflow(page);
    await page.reload();
    await expect(page.getByLabel(/^Snow/)).toHaveValue('Ярославль');

    // the user's word goes over the guess
    await page.getByRole('button', { name: 'Show in the model' }).click();
    await page.getByLabel('Under building codes it is').selectOption('roof');
    expect((await model(page)).items.filter((i: { is?: string }) => i.is === 'roof').length).toBeGreaterThan(0);
    await page.goto('./#/modeling/loads');
    await expect(page.getByRole('heading', { name: /^Roof/ })).toBeVisible();
  });

  test('says no-go when the snow is too heavy, what would do, and on the Design tab too', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await buildRoof(page);
    await page.getByRole('link', { name: /^Will the roof hold/ }).click();
    await expect(page.getByRole('status').filter({ hasText: /GO/ })).toHaveCount(0);
    await page.getByLabel('Building code').selectOption('ca');
    await page.getByLabel(/^Snow on the ground/).fill('6');
    await page.getByLabel(/^Rain in the snow/).fill('0.4');
    await page.getByLabel(/^Wind pressure/).fill('0.4');
    await page.getByLabel(/^Wind pressure/).blur();
    await expect(page.getByRole('status').filter({ hasText: 'NO-GO: it does not hold' })).toBeVisible();
    await expect(page.getByText('What would do:').first()).toBeVisible();
    await noHorizontalOverflow(page);
    await page.goto('./#/modeling/design');
    await expect(page.getByRole('link', { name: 'NO-GO: it does not hold' })).toBeVisible();
  });

  test('a floor on piles is judged like a roof, a ceiling with the little that lies on it', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await page.waitForFunction(() => 'solsmith' in window);
    await page.evaluate(() =>
      (window as unknown as { solsmith: { run: (s: string) => unknown } }).solsmith.run(
        'site({ code: "ru", snow: 1.8, wind: 0.23, soil: "sand", frost: 1.2 });' +
          'const h = house({ warm: true, foot: "joists", at: [0, 0, 300] }); piles({ under: h.id })',
      ),
    );
    await page.goto('./#/modeling/loads');
    const ceiling = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Ceiling .*nothing in it/ }) });
    await expect(ceiling.getByRole('status')).toContainText(/^GO: /);
    const floor = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Floor/ }) });
    await expect(floor.getByRole('status')).toContainText(/GO: /);
    for (const part of ['Joists', 'Beams under joists', 'Piles in the soil'])
      await expect(floor.locator('summary').filter({ hasText: new RegExp(`^${part}`) })).toBeVisible();
    await floor
      .locator('summary')
      .filter({ hasText: /^Joists/ })
      .click();
    await expect(floor.getByText(/^goes down [\d.]+ mm under steps/)).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test('the place is chosen in the window of a roof, and its sizes are worked out there', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/modeling/design');
    await page.getByRole('button', { name: 'Roof', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Pitch, °').fill('12');
    await dialog.getByRole('button', { name: /^Say where it stands/ }).click();
    await expect(page).toHaveURL(/#\/modeling\/design/);
    await expect(dialog.getByLabel('Building code')).toBeFocused();
    await dialog.getByLabel(/^Snow/).selectOption('Москва');
    await dialog.getByLabel(/^Wind/).selectOption('I');
    await dialog.getByLabel('Soil', { exact: true }).selectOption('firm');
    const answer = dialog.getByRole('status');
    await expect(answer).toContainText('Cheapest that holds: about', WORKED);
    await expect(dialog.getByText(/freezes/)).toBeVisible();
    await dialog.getByLabel('How the land lies').selectOption('dry');
    await expect(answer).toContainText('2,000 mm long', WORKED);
    // what was typed before is still there
    await expect(dialog.getByLabel('Pitch, °')).toHaveValue('12');
    await noHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Build the roof' }).click();
    expect((await model(page)).site).toMatchObject({ code: 'ru', place: 'Москва', soil: 'firm', water: 'dry' });

    // the next window knows it already
    await page.getByRole('button', { name: 'House', exact: true }).click();
    await expect(dialog.getByText(/^Where it will stand/)).toContainText('snow');
    await expect(dialog.getByLabel(/^Snow/)).toBeHidden();
  });

  test('a new project starts with the sizes of the country the computer is in', async ({ browser, baseURL }) => {
    for (const [timezoneId, sizes] of [
      ['Europe/Berlin', 'eu'],
      ['America/Toronto', 'ca'],
    ] as const) {
      const context = await browser.newContext({ baseURL, timezoneId, locale: 'ru-RU' });
      const page = await context.newPage();
      await fresh(page, '/modeling/design');
      await expect(await openSizes(page)).toHaveValue(sizes);
      await context.close();
    }
  });

  test('a roof comes out as strong as asked, a size that is chosen stays, and the order says what it costs', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/modeling/design');
    await page.waitForFunction(() => 'solsmith' in window);
    await page.evaluate(() =>
      window.solsmith!.run('site({ code: "ru", snow: 1.8, wind: 0.23, soil: "sand", frost: 1 }); container({ size: "20" })'),
    );
    await page.getByRole('button', { name: 'Roof', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const answer = dialog.getByRole('status').filter({ hasText: 'Cheapest that holds: about' });
    const cost = async () => Number(/about ([\d,]+)/.exec(await answer.innerText())![1]!.replaceAll(',', ''));
    await expect(answer).toBeVisible(WORKED);
    const before = await cost();
    await dialog.getByLabel('Margin of safety').fill('2');
    await expect.poll(async () => ((await answer.isVisible()) ? cost() : 0), WORKED).toBeGreaterThan(before);

    await dialog
      .getByText(/^Frame/)
      .first()
      .click();
    const spacing = dialog.getByLabel('Rafter spacing, mm');
    const auto = dialog.locator('label', { hasText: 'Rafter spacing' }).locator('..').getByRole('button', { name: 'auto' });
    await expect(auto).toHaveAttribute('aria-pressed', 'true');
    await spacing.fill('500');
    await expect(auto).toHaveAttribute('aria-pressed', 'false');
    await expect(answer).toContainText('every 500 mm', WORKED);
    await noHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Build the roof' }).click();
    const made = (await model(page)).groups[0].made.with;
    expect(made).toMatchObject({ safety: 2, rafterSpacing: 500 });
    expect(made.auto).not.toContain('rafterSpacing');
    await page.goto('./#/modeling/loads');
    await expect(page.getByRole('status').filter({ hasText: 'With a margin of safety of 2' })).toBeVisible();
    // a number for the project goes for the roof too, which had its own
    await expect(page.getByText(/^With a margin of its own: .* 2\./)).toBeVisible();
    await page.getByLabel('Margin of safety').fill('1.5');
    await expect(page.getByRole('status').filter({ hasText: 'With a margin of safety of 1.5' })).toBeVisible();
    await expect(page.getByText(/^With a margin of its own/)).toHaveCount(0);
    await page.goto('./#/modeling/order');
    await expect(page.getByText(/^Total with the work about [\d,]+\s₽/)).toBeVisible();
    await page.getByLabel('Prices').click();
    await page.getByLabel('Price: Cutting and fixing a stick').fill('0');
    await expect(page.getByRole('list', { name: 'Work' })).toContainText(/pcs0 ₽/);
    await noHorizontalOverflow(page);
  });

  test('one button makes it hold the cheapest way, in one step that can be undone', async ({ page }) => {
    test.slow(); // 3D without a graphics card
    await fresh(page, '/modeling/design');
    await page.waitForFunction(() => 'solsmith' in window);
    await page.evaluate(() =>
      window.solsmith!.run(
        `site({ code: "ru", snow: 1.8, wind: 0.23, soil: "sand", frost: 1 });
        roof({ on: container({ size: "20" }), shape: "gable", safety: null, rafter: "40x100", rafterSpacing: 900 })`,
      ),
    );
    await page.goto('./#/modeling/loads');
    await expect(page.getByRole('status').filter({ hasText: 'NO-GO' })).toBeVisible();
    await page.getByRole('button', { name: 'Make it hold the cheapest way' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'GO: it holds' })).toBeVisible(WORKED);
    await expect(page.getByRole('button', { name: 'Make it hold the cheapest way' })).toHaveCount(0);
    await page.goto('./#/modeling/design');
    await page.getByRole('button', { name: 'Undo' }).first().click();
    await expect(page.getByRole('link', { name: 'NO-GO: it does not hold' })).toBeVisible();
  });

  test('another code asks for its own numbers and starts from none', async ({ page }) => {
    await fresh(page, '/modeling/loads');
    await expect(page.getByText('There is nothing to load yet')).toBeVisible();
    await page.getByLabel('Building code').selectOption('ca');
    await expect(page.getByLabel(/^Rain in the snow/)).toHaveValue('');
    await page.getByText('Where the numbers come from').click();
    await expect(page.getByRole('link', { name: 'Open NBC 2020', exact: true })).toHaveAttribute('href', /nrc\.canada\.ca/);
    await page.getByLabel(/^Snow on the ground/).fill('2');
    await page.getByLabel('Building code').selectOption('eu');
    await expect(page.getByLabel(/^Snow on the ground/)).toHaveValue('');
    await noHorizontalOverflow(page);
  });
});

test.describe('air', () => {
  test('a house without ducts has too little of it, and with them each room gets its own', async ({ page }) => {
    await fresh(page, '/modeling/air');
    await page.getByRole('button', { name: 'Add a house' }).click();
    await page.getByRole('button', { name: 'Build the house' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Not enough fresh air' })).toBeVisible();
    // without a place there is only a calm day
    await expect(page.getByRole('radio', { name: 'Winter' })).toHaveCount(0);
    await page.getByLabel('Building code').selectOption('ru');
    await page.getByLabel('Nearest place').selectOption('Москва');
    await page.getByRole('radio', { name: 'Winter' }).click();
    await expect(page.getByText(/outside, wind .* windows closed/)).toBeVisible();

    await page.getByRole('button', { name: 'Lay ducts and vents' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Enough fresh air' })).toBeVisible();
    const units = async () => (await model(page)).items.filter((i: { part?: string }) => i.part === 'air-unit').length;
    await expect.poll(units).toBe(1);

    // an outlet goes where its room is
    await page
      .locator('summary')
      .filter({ hasText: /^Ducts/ })
      .click();
    const living = page.getByRole('button', { name: /^Living room, in/ });
    const was = await living.getAttribute('aria-label');
    await living.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(living).not.toHaveAttribute('aria-label', was!);
    await expect.poll(units).toBe(1);

    // by itself, up over the roof; one step back brings the unit again
    await page.getByLabel('Fresh air comes').selectOption('natural');
    await expect(page.getByText(/^3 ducts .* go up over the roof/)).toBeVisible();
    await expect.poll(units).toBe(0);
    await page.keyboard.press('Control+z');
    await expect.poll(units).toBe(1);
    await noHorizontalOverflow(page);

    // it is ordered and put up like everything else
    await page.goto('./#/modeling/order');
    await expect(page.getByText('Heat recovery unit')).toBeVisible();
    await page.goto('./#/modeling/assembly');
    await page.getByRole('combobox', { name: 'Steps' }).selectOption('ducts');
    await expect(page.getByText(/^Hang .* of duct so that/)).toBeVisible();
  });

  test('a container gets grilles, on a narrow phone in Russian', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phones only');
    await page.setViewportSize({ width: 360, height: 740 });
    await fresh(page, '/modeling/design', 'ru');
    await page.waitForFunction(() => 'solsmith' in window);
    await page.evaluate(() =>
      (window as unknown as { solsmith: { run: (s: string) => Promise<unknown> } }).solsmith.run('container({ size: "20" })'),
    );
    await page.getByRole('link', { name: 'Воздух' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Нет вентиляции' })).toBeVisible();
    await page.getByRole('button', { name: 'Поставить решётки' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Воздух проходит сам' })).toBeVisible();
    const grilles = async () => (await model(page)).items.filter((i: { part?: string }) => i.part === 'grille').length;
    await expect.poll(grilles).toBe(4);
    for (const fold of await page.locator('section > details > summary').all()) await fold.click();
    await noHorizontalOverflow(page);
  });
});

test.describe('heat', () => {
  test('a warm house: its layers, its air, its pump in the ground, and a warm roof', async ({ page }) => {
    await fresh(page, '/modeling/heat');
    await expect(page.getByText('There is no house yet')).toBeVisible();
    await page.getByLabel('Nearest place').selectOption('Барнаул');
    await page.getByRole('button', { name: 'Add a house' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Walls of' }).selectOption('masonry');
    await dialog.getByRole('combobox', { name: 'Stands on' }).selectOption('finnish');
    await expect(dialog.getByText(/kW .*kWh/).first()).toBeVisible();
    await dialog.getByRole('button', { name: 'Build the house' }).click();
    const answer = page.getByRole('status').filter({ hasText: 'Warm and dry' });
    await expect(answer).toBeVisible();

    // what a surface is made of, from the room to the street
    await page.locator('summary').filter({ hasText: 'Walls' }).first().click();
    const wall = page.getByRole('listitem').filter({ has: page.getByRole('img', { name: 'Section of: Walls' }) });
    await expect(wall).toContainText('Aerated concrete D400');
    await expect(wall).toContainText('Facade mineral wool');
    await noHorizontalOverflow(page);

    // people and air are asked in a tab of their own, one line here says how it is
    await page.getByRole('link', { name: 'Fresh air: not enough' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Not enough fresh air' })).toBeVisible();
    // a recuperator keeps heat in, but in such frost it is itself kept from ice by a heater, unless it gives moisture back too
    const air = page.locator('summary').filter({ hasText: /^Air/ });
    const watts = async () => {
      const [, value, kilo] = /([\d.,]+)\s*(k?)W/.exec(await air.innerText())!;
      return Number(value!.replace(',', '')) * (kilo ? 1000 : 1);
    };
    const chosen = async (label: string, value: string) => {
      await page.goto('./#/modeling/air');
      await page.getByRole('combobox', { name: label, exact: true }).selectOption(value);
      await page.goto('./#/modeling/heat');
    };
    await page.goto('./#/modeling/heat');
    const before = await watts();
    await chosen('Recuperator', 'wheel');
    await expect.poll(watts).toBeLessThan(before - 100);
    const least = await watts();
    // what is chosen stands out among the others, and wheels need little heating against ice
    await page.goto('./#/modeling/air');
    await page.locator('summary').filter({ hasText: 'Recuperator and damp' }).click();
    await page.getByText('Compare recuperators').click();
    await expect(page.locator('tr[aria-current]').first()).toContainText('Wheel');
    await page.goto('./#/modeling/heat');
    // windows by their glass, and the sun at this latitude
    await page
      .locator('summary')
      .filter({ hasText: /^Windows/ })
      .click();
    await expect(page.getByText(/On the coldest day the glass is .* stays clear/)).toBeVisible();
    await page.getByText('Sun at latitude 53.4°').click();
    await expect(page.getByText(/At noon the sun stands 60° high in June and 13° in December/)).toBeVisible();
    await noHorizontalOverflow(page);
    await chosen('Fresh air comes', 'natural');
    await expect.poll(watts).toBeGreaterThan(least * 1.8);
    await chosen('Fresh air comes', 'recuperator');

    await page.getByRole('heading', { name: 'Heat from the ground' }).click();
    await page.getByRole('button', { name: /^Deep holes/ }).click();
    await expect(page.getByRole('img', { name: 'Liquid in the pipes, month by month' })).toBeVisible();
    await expect(page.getByText(/1 kWh of electricity gives [\d.]+ kWh of heat/)).toBeVisible();
    await expect(answer).toBeVisible();

    // rooms up to the roof: the ceiling goes, and one step back brings it again
    await page.goto('./#/modeling/design');
    await page.getByRole('button', { name: 'Roof', exact: true }).click();
    await dialog.getByLabel('Rooms go up to the roof').click();
    await expect(dialog.getByText('The ceiling of the house goes.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Build the roof' }).click();
    const ceilings = async () => (await model(page)).items.filter((i: { role?: string }) => i.role === 'ceiling').length;
    await expect.poll(ceilings).toBe(0);
    await page.goto('./#/modeling/heat');
    await expect(page.locator('summary').filter({ hasText: /^Roof/ })).toBeVisible();
  });

  test('what a house costs to run, and what to improve first', async ({ page }) => {
    await fresh(page, '/modeling/heat');
    await page.getByLabel('Building code').selectOption('eu');
    await page.getByLabel('Nearest place').selectOption('Zone II, Germany');
    await page.getByRole('button', { name: 'Add a house' }).click();
    await page.getByRole('button', { name: 'Build the house' }).click();
    const card = (name: string) => page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const figure = (name: string) => page.locator('dl > div').filter({ hasText: name }).first();
    await expect(figure('Energy class')).toContainText(/[A-H][+−]?\s*[\d,.]+ kWh\/m² a year/);

    // money of the project is another one than that of Germany: a price has to be typed
    await expect(figure('Energy in a year')).toContainText('heat pump, from the air');
    await page.getByLabel(/^Electricity, /).fill('30');
    const cost = async () =>
      Number(/([\d,]+)/.exec((await figure('Costs in a year').locator('dd').first().innerText()).replace(/,/g, ''))![1]);
    await expect.poll(cost).toBeGreaterThan(100);
    const before = await cost();

    // one tap does one thing, and one step back undoes it
    const better = card('What to improve first');
    const first = better.getByRole('button', { name: /^Do it: / }).first();
    await expect(first).toBeVisible({ timeout: 20_000 });
    await better.getByText('How it is counted').click();
    await noHorizontalOverflow(page);
    const was = await model(page);
    await better.locator('summary').filter({ hasText: 'More ways' }).click();
    await better.getByRole('button', { name: /^Do it: Walls/ }).click();
    await expect.poll(cost, { timeout: 20_000 }).toBeLessThan(before);
    expect((await model(page)).items).not.toEqual(was.items);
    await page.keyboard.press('Control+z');
    await expect.poll(cost).toBe(before);

    // several together, up to a goal
    await better.getByLabel('Best together').selectOption('30');
    await expect(better.getByText(/Nothing pays for itself that soon|Do all of it/).first()).toBeVisible({ timeout: 20_000 });
    await page.getByLabel('Heat and hot water come from').selectOption('electric');
    await expect.poll(cost).toBeGreaterThan(before * 1.5);
    await page.getByText('What it goes for').click();
    await expect(page.getByText('By the scale of Germany')).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test('fits a narrow phone in Russian', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phones only');
    await page.setViewportSize({ width: 360, height: 740 });
    await fresh(page, '/modeling/heat', 'ru');
    await page.getByLabel('Ближайшее место').selectOption('Москва');
    await page.getByRole('button', { name: 'Добавить дом' }).click();
    await page.getByRole('button', { name: 'Построить дом' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Тепло и сухо' })).toBeVisible();
    for (const row of await page.locator('li > details > summary').all()) await row.click();
    await noHorizontalOverflow(page);
  });
});

test.describe('presets of the user', () => {
  const presets = (page: Page) => page.getByRole('region', { name: 'Presets' });
  const menu = async (page: Page, item: string) => {
    await presets(page).getByRole('button', { name: 'New preset' }).click();
    await page.getByRole('menuitem', { name: item }).click();
  };
  const count = async (page: Page) => ((await model(page)) as { items: unknown[] }).items.length;

  test('what is selected is kept, goes in twice, and undo takes it back', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await presets(page).getByRole('button', { name: 'Workbench' }).click();
    const form = page.getByRole('dialog', { name: 'Workbench' });
    await expect(form.getByText('9 parts')).toBeVisible();
    await form.getByLabel('Length, mm').fill('2000');
    await form.getByRole('button', { name: 'Add', exact: true }).click();
    await expect.poll(() => count(page)).toBe(9);
    await menu(page, 'Save what is selected…');
    const name = page.getByRole('dialog', { name: 'Save as preset' });
    await expect(name.getByLabel('Name')).toHaveValue('Workbench');
    await name.getByLabel('Name').fill('My bench');
    await name.getByRole('button', { name: 'Save', exact: true }).click();
    const mine = presets(page).getByRole('button', { name: 'Add My bench' });
    await mine.click();
    await mine.click();
    await expect.poll(() => count(page)).toBe(27);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => count(page)).toBe(18);
    await noHorizontalOverflow(page);

    await presets(page).getByRole('button', { name: 'More about My bench' }).click();
    await page.getByRole('menuitem', { name: 'Rename…' }).click();
    const again = page.getByRole('dialog', { name: 'Rename the preset' });
    await again.getByLabel('Name').fill('Long bench');
    await again.getByRole('button', { name: 'Save', exact: true }).click();
    await page.reload();
    await expect(presets(page).getByRole('button', { name: 'Add Long bench' })).toBeVisible();
    page.on('dialog', (d) => void d.accept());
    await presets(page).getByRole('button', { name: 'More about Long bench' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(presets(page).getByRole('list', { name: 'Mine' })).toHaveCount(0);
  });

  test('a generator is written, asks its questions and goes in; it travels as a file', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await menu(page, 'New generator…');
    const editor = page.getByRole('dialog', { name: 'New generator' });
    await expect(editor.getByText('Makes 5 parts')).toBeVisible(); // the example works
    const script = editor.getByLabel('Script');
    await script.fill('const n = ask("Posts", 2, { whole: true, max: 9 });\nadd({ role: "past" });');
    await expect(editor.getByRole('alert')).toContainText('Line 2');
    await script.fill(
      [
        'const n = ask("Posts", 2, { whole: true, max: 9 });',
        'const high = ask("High ones", false) ? ask("Height", 3000, { unit: "mm" }) : 1000;',
        'for (let i = 0; i < n; i++) add({ role: "post", material: usual().post, from: [i * 500, 0, 0], to: [i * 500, 0, high] });',
      ].join('\n'),
    );
    await expect(editor.getByText('Makes 2 parts')).toBeVisible();
    await editor.getByLabel('Name').fill('Posts');
    await editor.getByRole('button', { name: 'Save', exact: true }).click();

    await presets(page).getByRole('button', { name: 'Add Posts' }).click();
    const form = page.getByRole('dialog', { name: 'Posts' });
    await form.getByLabel('Posts', { exact: true }).fill('4');
    await expect(form.getByLabel(/^Height/)).toHaveCount(0);
    await form.getByRole('switch', { name: 'High ones' }).click();
    await form.getByLabel('Height, mm').fill('2500');
    await expect(form.getByText('4 parts')).toBeVisible();
    await form.getByRole('button', { name: 'Add', exact: true }).click();
    await expect.poll(() => count(page)).toBe(4);
    const { items } = (await model(page)) as { items: { end: { z: number } }[] };
    expect(items.map((i) => i.end.z)).toEqual([2500, 2500, 2500, 2500]);

    await presets(page).getByRole('button', { name: 'More about Posts' }).click();
    const file = await saved(page, () => page.getByRole('menuitem', { name: 'Save as file' }).click());
    expect(file.name).toBe('Posts.json');
    await fresh(page, '/modeling/design');
    const open = presets(page).getByLabel('Open a preset file…');
    await open.setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await expect(presets(page).getByRole('alert')).toHaveText('notes.json is not a preset.');
    await open.setInputFiles({ name: file.name, mimeType: 'application/json', buffer: file.data });
    await expect(presets(page).getByRole('button', { name: 'Add Posts' })).toBeVisible();
    await expect(presets(page).getByRole('alert')).toHaveCount(0);
  });

  test('what a generator made is changed by its questions, or pulled longer, and stays one thing', async ({ page }) => {
    await fresh(page, '/modeling/design');
    await presets(page).getByRole('button', { name: 'Workbench' }).click();
    await page.getByRole('dialog', { name: 'Workbench' }).getByRole('button', { name: 'Add', exact: true }).click();
    const all = 9;
    await expect.poll(() => count(page)).toBe(all);
    const long = async () => {
      const { items } = (await model(page)) as { items: { role: string; start: { x: number }; end: { x: number } }[] };
      return Math.max(...items.filter((i) => i.role === 'beam').map((i) => Math.abs(i.end.x - i.start.x)));
    };

    await page.getByRole('button', { name: 'Change', exact: true }).click();
    const form = page.getByRole('dialog', { name: 'Workbench' });
    await expect(form.getByLabel('Length, mm')).toHaveValue('1800');
    await form.getByLabel('Length, mm').fill('1500');
    await form.getByRole('button', { name: 'Change', exact: true }).click();
    await expect.poll(long).toBe(1500);

    const grip = page.getByRole('slider', { name: 'Length' });
    await page.locator('canvas').scrollIntoViewIfNeeded();
    await grip.focus();
    await grip.press('ArrowRight');
    await grip.press('ArrowRight');
    await expect(grip).toHaveAttribute('aria-valuetext', '1,600 mm');
    await grip.press('Enter');
    await expect.poll(long).toBe(1600);
    // with a finger or a mouse
    const at = (await grip.boundingBox())!;
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 30, y + 14, { steps: 4 });
    await page.mouse.up();
    await expect.poll(long).toBeLessThan(1600);
    expect(await count(page)).toBe(all);
    await page.getByRole('button', { name: 'Undo' }).first().click();
    await expect.poll(long).toBe(1600);
  });

  test('the menu of a thing keeps it as a preset', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the menu is opened with the right button here');
    await fresh(page, '/modeling/design');
    await page.getByRole('button', { name: 'Container', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click();
    const stage = (await page.getByRole('img', { name: '3D model' }).or(page.locator('canvas')).first().boundingBox())!;
    await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Save as preset…' }).click();
    await expect(page.getByRole('dialog', { name: 'Save as preset' }).getByText('1 container')).toBeVisible();
  });
});

test('a project of a US user from before SI units is shown as it was, and looking at it changes nothing', async ({ page }) => {
  const before = readFileSync(new URL('../src/project/__fixtures__/us-heat-before-si.json', import.meta.url), 'utf8');
  const { session } = JSON.parse(before) as { session: unknown };
  await fresh(page, '/modeling/design');
  await page.goto('./icon.svg');
  await page.evaluate(([k, state]) => localStorage.setItem(k, state), [KEY, JSON.stringify({ state: session, version: 1 })] as const);
  await page.goto('./#/modeling/loads');
  const snow = page.getByLabel(/^Ground snow load/);
  await expect(snow).toHaveValue('42.5');
  await expect(page.getByLabel(/^Basic wind speed/)).toHaveValue('115');

  // it is saved in SI a moment after it is opened
  await expect.poll(async () => (await model(page)).site.snow).toBeCloseTo(42.5 * 0.04788025898, 9);
  // through every field, as with the Tab key
  const first = await model(page);
  for (const tab of ['loads', 'heat']) {
    await page.goto(`./#/modeling/${tab}`);
    await expect(page.getByRole('textbox').first()).toBeVisible();
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
    for (const field of await page.getByRole('textbox').all()) await field.focus();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await noHorizontalOverflow(page);
  }
  expect(await model(page)).toEqual(first);

  // typed in psf, kept in kPa, and shown as typed
  await page.goto('./#/modeling/loads');
  await snow.fill('33.3');
  await snow.blur();
  await expect.poll(async () => (await model(page)).site.snow).toBeCloseTo(33.3 * 0.04788025898, 9);
  await page.reload();
  await expect(snow).toHaveValue('33.3', WORKED);
  await page.goto('./#/modeling/design');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.goto('./#/modeling/loads');
  await expect(snow).toHaveValue('42.5');
});
