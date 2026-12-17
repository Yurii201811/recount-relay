// The build puts the comparison functions and both sample files in this worker.
let inputs,
  result,
  scope,
  mappings,
  loadedCounts = 0;
const read = async (file, i) => {
  const label = i ? 'After' : 'Before';
  if (file.bytes.byteLength > MAX_BYTES) throw Error(`${label} exceeds the 24 MiB limit.`);
  try {
    const { bytes } = file;
    const hash = await digest(bytes);
    const data = parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return { ...data, name: file.name, hash };
  } catch (error) {
    const detail = error instanceof TypeError ? 'Save as UTF-8 CSV or TSV.' : error.message;
    throw Error(`${label} file: ${detail}`);
  }
};
function view(filter, search) {
  const q = search.toLowerCase().trim();
  return result.records.filter((r) => {
    if (
      filter === 'differences'
        ? r.status === 'same'
        : filter === 'offset'
          ? !r.offset
          : filter === 'counted'
            ? r.count === undefined
            : filter === 'pending'
              ? !outstanding(r) || r.count !== undefined
              : filter !== 'all' && r.status !== filter
    )
      return false;
    return !q || r.item.toLowerCase().includes(q) || r.bin.toLowerCase().includes(q);
  });
}
self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') {
      const files =
        m.files ||
        samples.map((s, i) => ({
          name: i ? 'after.csv' : 'before.csv',
          bytes: new TextEncoder().encode(s).buffer,
        }));
      inputs = await Promise.all(files.map(read));
      postMessage({
        type: 'loaded',
        files: inputs.map((f) => ({ name: f.name, size: f.rows.length, headers: f.headers })),
      });
    } else if (m.type === 'compare') {
      const next = compare(inputs, m.mappings, m.sum);
      const id = await digest(
        new TextEncoder().encode(
          JSON.stringify(['relay/1', inputs.map((f) => f.hash), m.mappings, m.sum]),
        ),
      );
      result = next;
      scope = id;
      mappings = m.mappings;
      loadedCounts = 0;
      postMessage({ type: 'compared', summary: result.summary, mappings, sum: m.sum });
    } else if (m.type === 'page') {
      const matches = view(m.filter, m.search);
      postMessage({
        type: 'page',
        request: m.request,
        rows: matches.slice(m.start, m.start + 25),
        total: matches.length,
        start: m.start,
        loadedCounts,
      });
    } else if (m.type === 'report') {
      const matches = view(m.filter, m.search);
      if (!matches.length) throw Error('No matching results to export.');
      postMessage({ type: 'report', csv: report(matches) });
    } else if (m.type === 'worksheet') {
      const sheet = worksheet(result, scope);
      if (!sheet.tasks.length) throw Error('No items need a recount.');
      postMessage({ type: 'worksheet', sheet });
    } else if (m.type === 'import') {
      const bytes = m.files[0].bytes;
      if (bytes.byteLength > MAX_BYTES) throw Error('Return file is too large.');
      const reply = JSON.parse(new TextDecoder().decode(bytes));
      loadedCounts = applyAnswers(result, scope, reply);
      postMessage({ type: 'imported', loadedCounts });
    }
  } catch (e) {
    postMessage({
      type: 'error',
      message:
        e instanceof SyntaxError
          ? 'Open a JSON return file from a Recount Relay worksheet.'
          : e.message,
    });
  }
};
