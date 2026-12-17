const labels = {
  changed: 'Changed',
  added: 'Added',
  missing: 'Missing',
  review: 'Review',
  same: 'Unchanged',
};
const choices = {
  differences: 'All differences',
  ...labels,
  offset: 'Offsets',
  pending: 'To recount',
  counted: 'Recounted',
  all: 'All items',
};
for (const [key, value] of Object.entries(choices)) $('filter').add(new Option(value, key));
for (const b of document.querySelectorAll('[data-close]'))
  b.onclick = () => b.closest('dialog').close();
$('guide').onclick = () => $('help').showModal();

let worker,
  files,
  sample,
  summary,
  mapping,
  sums,
  page = 0,
  pageRequest = 0,
  loaded = 0,
  timer;
const names = { key: 'Item ID', site: 'Location', value: 'Quantity' };
const aliases = {
  key: /^(sku|item|item ?(number|id|code|#)|part ?(number|id|no|#)|product ?id|id|barcode)$/i,
  site: /^(location|bin|site|warehouse|depot|shelf)$/i,
  value: /^(qty|quantity|on hand|count|stock|balance|amount|quantity on hand|counted)$/i,
};
const rowLabel = (size) => num(size) + (size === 1 ? ' row' : ' rows');
const countTasks = () => summary.changed + summary.added + summary.missing;
const send = (type, data = {}) => worker.postMessage({ type, ...data });
function busy(text) {
  $('progress').textContent = text;
  $('progress').hidden = !text;
}
function clear() {
  clearTimeout(timer);
  pageRequest++;
  worker?.terminate();
  worker = files = mapping = summary = null;
  loaded = 0;
  $('search').value = '';
  $('rowTitle').textContent = '';
  $('scope').textContent = '';
  $('old').value = $('new').value = $('reply').value = '';
  for (const id of ['rows', 'metrics', 'sources', 'columns', 'detailText']) $(id).replaceChildren();
  $('mapping').hidden = $('results').hidden = true;
  $('setup').hidden = false;
  $('mode').textContent = 'New comparison';
  $('choose').textContent = 'Try sample';
  $('reset').hidden = true;
  busy('');
  notify('');
}
function mayLeave() {
  return (
    !loaded ||
    confirm(
      'This clears imported counts from the tab. Keep your JSON return files to restore them. Continue?',
    )
  );
}
// Some browsers cannot read File objects in a blob worker opened from disk.
// Read in the owning page, transfer the buffers, and keep parsing off the UI thread.
async function sendFiles(type, selected) {
  const target = worker;
  const label = (i) => (type === 'import' ? 'Return file' : i ? 'After' : 'Before');
  try {
    for (const [i, file] of selected.entries()) {
      if (file.size > MAX_BYTES) throw Error(label(i) + ' exceeds the 24 MiB limit.');
    }
    const documents = await Promise.all(
      selected.map(async (file, i) => {
        try {
          return { name: file.name, bytes: await file.arrayBuffer() };
        } catch {
          throw Error('Could not read ' + label(i).toLowerCase() + '. Select the file again.');
        }
      }),
    );
    // The user may have closed the comparison or chosen new files during the read.
    if (worker !== target) return;
    target.postMessage({ type, files: documents }, documents.map((file) => file.bytes));
  } catch (error) {
    if (worker === target) receive({ type: 'error', message: error.message });
  }
}
function load(pair) {
  clearTimeout(timer);
  pageRequest++;
  worker?.terminate();
  mapping = summary = null;
  $('mapping').hidden = $('results').hidden = true;
  sample = !pair;
  notify('');
  busy('Reading files…');
  $('setup').hidden = sample;
  $('mode').textContent = sample ? 'Sample inventory' : 'Local inventory';
  $('choose').textContent = sample ? 'Compare your files' : 'Try sample';
  $('reset').hidden = sample;
  const url = URL.createObjectURL(new Blob([workerText], { type: 'text/javascript' }));
  worker = new Worker(url);
  URL.revokeObjectURL(url);
  worker.onerror = () => {
    busy('');
    notify('Could not process the files. Try a current desktop browser or a smaller export.', true);
  };
  worker.onmessage = ({ data: m }) => receive(m);
  if (pair) sendFiles('load', pair);
  else send('load');
}
$('choose').onclick = () => {
  if (!mayLeave()) return;
  const wasSample = sample;
  clear();
  sample = false;
  if (!wasSample) load();
};
$('reset').onclick = () => {
  if (mayLeave()) clear();
};
$('old').onchange = $('new').onchange = () => {
  $('mapping').hidden = true;
  const pair = [$('old').files[0], $('new').files[0]];
  if (pair.every(Boolean)) load(pair);
};
function prepare() {
  $('columns').replaceChildren();
  files.forEach((f, i) => {
    const group = node('fieldset');
    group.append(
      node('legend', i ? 'After' : 'Before'),
      node('small', f.name + ' · ' + rowLabel(f.size)),
    );
    for (const [key, label] of Object.entries(names)) {
      const line = node('label', label);
      const sel = node('select');
      sel.id = key + i;
      sel.setAttribute('aria-label', (i ? 'After ' : 'Before ') + label);
      sel.add(new Option(key === 'site' ? 'No location' : 'Select column', ''));
      for (const h of f.headers) sel.add(new Option(h, h));
      sel.value =
        mapping?.[i][key] ?? f.headers.find((h) => aliases[key].test(h.replaceAll('_', ' '))) ?? '';
      line.append(sel);
      group.append(line);
    }
    $('columns').append(group);
  });
  $('sum').checked = !!mapping && sums;
  $('mapping').hidden = false;
  $('results').hidden = true;
  $('cancel').hidden = !summary;
}
$('edit').onclick = () => {
  notify('');
  prepare();
};
$('cancel').onclick = () => {
  $('mapping').hidden = true;
  $('results').hidden = false;
  notify('');
};
function submit() {
  const mappings = [0, 1].map((i) =>
    Object.fromEntries(Object.keys(names).map((k) => [k, $(k + i).value])),
  );
  notify('');
  busy('Comparing records…');
  send('compare', { mappings, sum: $('sum').checked });
}
$('mapping').onsubmit = (e) => {
  e.preventDefault();
  if (mayLeave()) submit();
};
function query() {
  return { filter: $('filter').value, search: $('search').value, start: page };
}
function refresh(filter) {
  clearTimeout(timer);
  if (filter) {
    $('filter').value = filter;
    $('search').value = '';
  }
  for (const button of $('metrics').children) {
    button.setAttribute('aria-pressed', String(button.dataset.key === $('filter').value));
  }
  $('prev').disabled = $('next').disabled = true;
  send('page', { ...query(), request: ++pageRequest });
}
function select(filter) {
  page = 0;
  refresh(filter);
}
function showResult() {
  $('setup').hidden = $('mapping').hidden = true;
  $('results').hidden = false;
  $('sources').replaceChildren();
  for (const [i, file] of files.entries()) {
    const section = node('span');
    section.append(node('b', file.name), node('small', rowLabel(file.size)));
    if (i) $('sources').append(node('span', '→', 'arrow'));
    $('sources').append(section);
  }
  $('metrics').replaceChildren();
  for (const [key, title] of Object.entries(labels)) {
    const button = node('button', undefined, key);
    button.dataset.key = key;
    button.append(node('span', title), node('strong', num(summary[key])));
    button.onclick = () => select($('filter').value === key ? 'differences' : key);
    $('metrics').append(button);
  }
  $('insight').hidden = !summary.offsets;
  const n = summary.offsets;
  $('offsetTitle').textContent =
    `${num(n)} ${n === 1 ? 'item has' : 'items have'} offsetting changes.`;
  $('offsetText').textContent =
    'Total stock is unchanged across locations. Check both sides before adjusting.';
  $('offsetFilter').textContent = 'Show locations';
  $('send').disabled = $('importBtn').disabled = !countTasks();
  select(countTasks() || summary.review ? 'differences' : 'all');
}
function receive(m) {
  if (m.type === 'page' && m.request !== pageRequest) return;
  busy('');
  if (m.type === 'error') {
    notify(m.message, true);
    return;
  }
  if (m.type === 'loaded') {
    files = m.files;
    prepare();
    if (sample) submit();
  } else if (m.type === 'compared') {
    summary = m.summary;
    mapping = m.mappings;
    sums = m.sum;
    loaded = 0;
    showResult();
  } else if (m.type === 'page') {
    loaded = m.loadedCounts;
    render(m);
  } else if (m.type === 'worksheet') {
    const json = JSON.stringify(m.sheet).replaceAll('<', '\\u003c');
    const html = sheetTemplate.replace('__PACKET__', () => json);
    download('blind-recount-' + m.sheet.scope.slice(0, 10) + '.html', html, 'text/html');
    notify('Worksheet prepared. Share only the blind-recount HTML file with the counter.');
  } else if (m.type === 'report') {
    download('inventory-review.csv', m.csv, 'text/csv;charset=utf-8');
    notify('CSV prepared for the current filter and search, including every page.');
  } else if (m.type === 'imported') {
    loaded = m.loadedCounts;
    notify(
      `${num(loaded)} of ${num(countTasks())} counts recorded. No inventory changes were made.`,
    );
    select('counted');
  }
}
function inspect(r) {
  $('rowTitle').textContent = (r.item || 'Blank ID') + (r.bin ? ' · ' + r.bin : '');
  const body = $('detailText');
  body.replaceChildren();
  for (const [i, records] of r.source.entries()) {
    body.append(node('h3', i ? 'After' : 'Before'));
    const name = files[i].name;
    const value = i ? r.after : r.before;
    body.append(
      node(
        'p',
        records.length
          ? `${name} · ${records.length === 1 ? 'record' : 'records'} ${records.slice(0, 40).join(', ')}${records.length > 40 ? '…' : ''} · quantity ${value ?? 'requires review'}`
          : `No matching record in ${name}.`,
      ),
    );
  }
  const help = {
    'Repeated key': 'Choose a location or enable summing only if each row is a separate quantity.',
    'Blank ID or location': 'Fill the missing identifier in your export.',
    'Invalid quantity':
      'Check for blank cells, thousands separators, units or extra decimal places.',
  };
  if (r.issue) body.append(node('p', r.issue + '. ' + help[r.issue], 'warning'));
  if (r.offset)
    body.append(
      node(
        'p',
        'The changes across locations add to zero. This alone cannot establish a transfer.',
      ),
    );
  if (r.outcome) body.append(node('p', 'Recount · ' + r.count + ' · ' + r.outcome));
  body.append(
    node(
      'small',
      'Record 1 is the header. Empty lines are skipped. Quoted multiline cells count as one record.',
    ),
  );
  $('details').showModal();
}
function render(m) {
  $('rows').replaceChildren();
  const text = [num(countTasks() - loaded) + ' to check', num(loaded) + ' recounted'];
  if (summary.review) text.push(num(summary.review) + ' excluded for review');
  if (sums)
    text.push(
      num(summary.sums) + (summary.sums === 1 ? ' repeated key summed' : ' repeated keys summed'),
    );
  $('subhead').textContent = text.join(' · ');
  for (const r of m.rows) {
    const tr = node('tr');
    const name = node('button', r.item.trim() ? r.item : 'Blank ID', 'item');
    name.setAttribute('aria-label', 'Details for ' + (r.item || 'blank ID') + ' ' + r.bin);
    const item = node('td');
    item.append(name);
    const loc = node('td', r.bin || '—', 'location');
    const kind = node('td');
    kind.append(node('span', r.issue || labels[r.status], 'tag ' + r.status));
    const delta =
      r.delta === null ? '—' : (r.delta !== '0' && !r.delta.startsWith('-') ? '+' : '') + r.delta;
    const count = node(
      'td',
      r.count ?? (r.status === 'same' || r.issue ? '—' : 'Pending'),
      'outcome',
    );
    if (r.outcome) count.append(node('small', r.outcome));
    const cells = [
      item,
      loc,
      kind,
      node('td', r.before ?? '—', 'number'),
      node('td', r.after ?? '—', 'number'),
      node('td', delta, 'number delta'),
      count,
      node('td', '›', 'arrow'),
    ];
    cells.forEach((cell, i) => {
      cell.dataset.label = [
        'Item',
        'Location',
        'Status',
        'Before',
        'After',
        'Change',
        'Recount',
        '',
      ][i];
      tr.append(cell);
    });
    tr.onclick = () => inspect(r);
    $('rows').append(tr);
  }
  $('offsetFilter').textContent =
    $('filter').value === 'offset' ? 'Show differences' : 'Show locations';
  $('empty').hidden = !!m.total;
  $('range').textContent =
    m.total > 1
      ? `${num(m.start + 1)}–${num(m.start + m.rows.length)} of ${rowLabel(m.total)}`
      : rowLabel(m.total);
  $('prev').disabled = !m.start;
  $('next').disabled = m.start + m.rows.length >= m.total;
  $('csv').disabled = !m.total;
}
$('filter').onchange = () => {
  page = 0;
  refresh();
};
$('offsetFilter').onclick = () => select($('filter').value === 'offset' ? 'differences' : 'offset');
$('search').oninput = () => {
  clearTimeout(timer);
  // The old page may still be on screen while the new search is queued.
  pageRequest++;
  page = 0;
  $('prev').disabled = $('next').disabled = true;
  timer = setTimeout(() => refresh(), 120);
};
for (const [id, step] of [
  ['prev', -25],
  ['next', 25],
])
  $(id).onclick = () => {
    page += step;
    refresh();
    $('filter').scrollIntoView({ block: 'nearest' });
  };
$('send').onclick = () => {
  $('scope').textContent =
    `The worksheet includes ${rowLabel(countTasks())}, regardless of the current filter. Only added, missing and changed items are included.`;
  $('handoff').showModal();
};
$('download').onclick = () => {
  $('handoff').close();
  send('worksheet');
};
$('importBtn').onclick = () => $('reply').click();
$('reply').onchange = () => {
  const file = $('reply').files[0];
  if (file) {
    busy('Checking return file…');
    sendFiles('import', [file]);
  }
  $('reply').value = '';
};
$('csv').onclick = () => send('report', query());
load();
