// Exercise the distributed file without a web server, with networking disabled.
import { chromium, firefox, webkit } from 'playwright';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const engine = process.env.RECOUNT_BROWSER || 'chromium';
const browsers = { chromium, firefox, webkit };
if (!Object.hasOwn(browsers, engine)) throw Error('Use chromium, firefox or webkit.');
const browser = await browsers[engine].launch();
const work = await mkdtemp(join(tmpdir(), 'recount-relay-'));
const errors = [],
  requests = [];
try {
  const context = await browser.newContext({
    offline: true,
    viewport: { width: 1360, height: 1110 },
    acceptDownloads: true,
  });
  context.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const open = async (p, f) => p.goto(pathToFileURL(resolve(f)).href);
  const click = async (p, name) => p.getByRole('button', { name, exact: true }).click();
  const save = async (p, name, file) => {
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 7000 }), click(p, name)]);
    const out = join(work, file);
    await dl.saveAs(out);
    return out;
  };
  const fits = async (p) =>
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflows',
    );
  await open(page, 'dist/Recount-Relay.html');
  await page.getByText('1–7 of 7 rows').waitFor();
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  await page.getByText('Recount Relay · v' + version, { exact: true }).waitFor();
  await fits(page);
  if (process.argv.includes('--screenshots'))
    await page.screenshot({ path: 'docs/comparison.png', fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await fits(page);
  await click(page, 'Show locations');
  await page.getByText('1–2 of 2 rows').waitFor();
  assert.equal(await page.locator('#rows tr').count(), 2);
  const filtered = await save(page, 'Export CSV', 'changes.csv');
  assert.equal((await readFile(filtered, 'utf8')).trim().split('\n').length, 3);
  await click(page, 'Details for 00142 A-01');
  await page.getByText('after.csv · record 4 · quantity 42').waitFor();
  await click(page, 'Close');
  await click(page, 'Create blind worksheet');
  const sheet = await save(page, 'Download worksheet', 'sheet.html');
  const workerPage = await context.newPage();
  workerPage.setDefaultTimeout(7000);
  await workerPage.setViewportSize({ width: 390, height: 850 });
  await open(workerPage, sheet);
  await fits(workerPage);
  const payload = JSON.parse(await workerPage.locator('#packet').textContent());
  assert.deepEqual(Object.keys(payload).sort(), ['scope', 'tasks']);
  assert.deepEqual(payload.tasks, [
    ['00142', 'A-01'],
    ['00307', 'A-02'],
    ['00142', 'B-03'],
    ['01254', 'B-05'],
    ['00732', 'C-02'],
    ['00824', 'D-12'],
  ]);
  assert.doesNotMatch(
    await readFile(sheet, 'utf8'),
    /before\.csv|after\.csv|Repeated key|0?1032,D-01/,
  );
  assert.equal(await workerPage.locator('#tasks input').count(), 6);
  const first = workerPage.getByLabel(/00142.*A-01/);
  await first.fill('-8');
  assert.ok(await workerPage.locator('#return').isDisabled());
  await first.fill('42');
  await workerPage.locator('#find').fill('C-02');
  await workerPage.getByLabel(/00732/).fill('0');
  await workerPage.locator('#find').fill('');
  assert.equal(await first.inputValue(), '42');
  await workerPage.locator('#find').blur();
  if (process.argv.includes('--screenshots'))
    await workerPage.screenshot({ path: 'docs/worksheet.png', fullPage: true });
  const returned = await save(workerPage, 'Download counts', 'counts.json');
  // The counter can leave, reopen the blank file and preview their own saved progress.
  await workerPage.reload();
  await workerPage.getByText('0 of 6 counted').waitFor();
  const loadSaved = (file) => workerPage.locator('#saved').setInputFiles(file);
  const preview = workerPage.getByRole('dialog', { name: 'Resume this count?' });
  await loadSaved(returned);
  await preview.waitFor();
  await fits(workerPage);
  assert.equal(await first.inputValue(), '');
  await click(workerPage, 'Cancel');
  assert.equal(await first.inputValue(), '');
  await loadSaved(returned);
  await click(workerPage, 'Restore counts');
  await workerPage.getByText('2 of 6 counted').waitFor();
  assert.equal(await first.inputValue(), '42');
  assert.equal(await workerPage.getByLabel(/00732/).inputValue(), '0');
  await click(workerPage, 'First blank');
  assert.ok(await workerPage.getByLabel(/00307/).evaluate((el) => el === document.activeElement));
  await loadSaved(returned);
  await workerPage.getByText(/already on this worksheet/).waitFor();
  assert.ok(await preview.isHidden());
  const returnedData = JSON.parse(await readFile(returned, 'utf8'));
  const conflict = join(work, 'conflict.json');
  const edited = { ...returnedData, counts: ['42', '8', null, null, '99', null] };
  await writeFile(conflict, JSON.stringify(edited));
  await workerPage.locator('#find').fill('A-01');
  await loadSaved(conflict);
  await click(workerPage, 'Show task 5');
  const zero = workerPage.getByLabel(/00732/);
  assert.ok(await zero.evaluate((el) => el === document.activeElement));
  assert.equal(await zero.inputValue(), '0');
  assert.equal(await workerPage.getByLabel(/00307/).inputValue(), '');
  const wrong = join(work, 'wrong.json');
  await writeFile(wrong, JSON.stringify({ ...returnedData, scope: 'other' }));
  await loadSaved(wrong);
  await workerPage.getByText(/this exact worksheet/).waitFor();
  assert.deepEqual(
    JSON.parse(await readFile(await save(workerPage, 'Download counts', 'same.json'), 'utf8')),
    returnedData,
  );
  await page.locator('#reply').setInputFiles(returned);
  await page.getByText('Agrees with after').waitFor();
  await page.getByText('Different count').waitFor();
  assert.equal(await page.locator('#rows tr').count(), 2);
  await fits(page);
  assert.match(await page.locator('#subhead').innerText(), /^4 to check · 2 recounted/);
  await page.locator('#filter').selectOption('pending');
  await page.getByText('1–4 of 4 rows').waitFor();
  // A separate session covers the remaining items, including a disagreement.
  await open(workerPage, sheet);
  await workerPage.getByLabel(/00307/).fill('30.000000');
  await workerPage.getByLabel(/00142.*B-03/).fill('1.01');
  await workerPage.getByLabel(/01254/).fill('4');
  await workerPage.getByLabel(/00824/).fill('25');
  const remainder = await save(workerPage, 'Download counts', 'remainder.json');
  await loadSaved(returned);
  await click(workerPage, 'Restore counts');
  await workerPage.getByText('6 of 6 counted').waitFor();
  assert.ok(await workerPage.getByRole('button', { name: 'First blank' }).isDisabled());
  const combined = await save(workerPage, 'Download counts', 'combined.json');
  const complete = JSON.parse(await readFile(combined, 'utf8'));
  assert.deepEqual(complete.counts, ['42', '30.000000', '1.01', '4', '0', '25']);
  await page.locator('#reply').setInputFiles(remainder);
  await page.getByText('1–6 of 6 rows').waitFor();
  assert.match(await page.locator('#subhead').innerText(), /^0 to check · 6 recounted/);
  await page.locator('#filter').selectOption('pending');
  await page.getByText('0 rows', { exact: true }).waitFor();
  await page.setViewportSize({ width: 1280, height: 860 });
  page.on('dialog', (d) => d.accept());
  await click(page, 'Compare your files');
  const csv = async (name, body) => {
    const f = join(work, name);
    await writeFile(f, body);
    return f;
  };
  const before = await csv(
    'old.csv',
    'Item,Qty,Internal\n001,142881,private-other-field\n001,2,extra\nx,0,zero\n',
  );
  const after = await csv(
    'latest.tsv',
    'Item\tCount\tPrivate\n001\t142880\tpersonal\nx\t0\tother\n',
  );
  await page.locator('#old').setInputFiles(before);
  await page.locator('#new').setInputFiles(after);
  await page.locator('#sum').check();
  await click(page, 'Compare counts');
  await page.getByText('-3', { exact: true }).waitFor();
  await page.locator('#reply').setInputFiles(returned);
  await page.getByText(/Wrong worksheet/).waitFor();
  await click(page, 'Create blind worksheet');
  const other = await save(page, 'Download worksheet', 'other.html');
  assert.doesNotMatch(
    await readFile(other, 'utf8'),
    /142881|142883|142880|private-other-field|old\.csv|latest\.tsv|personal/,
  );
  await click(page, 'Close files');
  // A real TSV header can have commas. A blank first line is not the header.
  const previous = await csv('early.tsv', '\uFEFF\r\nItem, variant\tQuantity\r\n011\t1\r\n');
  const current = await csv('late.csv', '\nItem;Quantity\n011;9\n');
  await page.locator('#old').setInputFiles(previous);
  await page.locator('#new').setInputFiles(current);
  await page.locator('#key0').selectOption('Item, variant');
  await click(page, 'Compare counts');
  await page.getByText('+8', { exact: true }).waitFor();
  assert.equal(await page.locator('#range').innerText(), '1 row');
  await click(page, 'Details for 011');
  await page.getByText('early.tsv · record 2 · quantity 1').waitFor();
  await click(page, 'Close');
  await click(page, 'Close files');
  const ambiguous = await csv('unclear.csv', 'SKU,code;Quantity\n011,A;1');
  await page.locator('#old').setInputFiles(ambiguous);
  await page.locator('#new').setInputFiles(current);
  await page.getByText(/Before file: Ambiguous separators/).waitFor();
  assert.ok(await page.locator('#mapping').isHidden());
  await click(page, 'Close files');
  const scriptText = '</script><em>sample</em>';
  const a = await csv('a.csv', 'Item,Qty\n' + scriptText + ',1');
  const b = await csv('b.csv', 'Item,Qty\n' + scriptText + ',3');
  await page.locator('#old').setInputFiles(a);
  await page.locator('#new').setInputFiles(b);
  await click(page, 'Compare counts');
  await page.getByText(scriptText, { exact: true }).waitFor();
  await click(page, 'Create blind worksheet');
  await open(workerPage, await save(page, 'Download worksheet', 'literal.html'));
  await workerPage.getByText(scriptText, { exact: true }).waitFor();
  assert.equal(await workerPage.locator('em').count(), 0);
  await click(page, 'Close files');
  const lines = Array.from({ length: 100000 }, (_, i) => i + ',1');
  const largeA = await csv('large-a.csv', 'SKU,Quantity\n' + lines.join('\n'));
  lines[0] = '0,3';
  const largeB = await csv('large-b.csv', 'SKU,Quantity\n' + lines.reverse().join('\n'));
  await page.locator('#old').setInputFiles(largeA);
  await page.locator('#new').setInputFiles(largeB);
  await click(page, 'Compare counts');
  await page.getByText('99,999', { exact: true }).waitFor({ timeout: 30000 });
  await page.getByText('+2', { exact: true }).waitFor();
  await page.locator('#filter').selectOption('all');
  await page.getByText('1–25 of 100,000 rows').waitFor();
  await click(page, 'Next');
  await page.getByText('26–50 of 100,000 rows').waitFor();
  // Search and click before the debounce expires, while the old results are visible.
  await page.evaluate(() => {
    const search = document.getElementById('search');
    search.value = '99999';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('next').click();
  });
  await page.getByText('1 row', { exact: true }).waitFor();
  assert.equal(await page.locator('#rows tr').count(), 1);
  await page.getByRole('button', { name: 'Details for 99999' }).waitFor();
  assert.ok(await page.locator('#prev').isDisabled());
  assert.ok(await page.locator('#next').isDisabled());
  assert.ok(await page.locator('#csv').isEnabled());
  await page.locator('#search').fill('');
  await page.getByText('1–25 of 100,000 rows').waitFor();
  assert.ok(await page.locator('#next').isEnabled());
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log(
    'Offline browser check passed: mobile layout, filters, CSV, worksheet, resume, import, scope mismatch, 100,000 rows and no HTTP requests.',
  );
} finally {
  await browser.close();
  await rm(work, { recursive: true, force: true });
}
