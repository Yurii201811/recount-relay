// All computation is local. Record numbers include the header, even for quoted newlines.
export const MAX_BYTES = 24 * 1024 * 1024;
const MAX_ROWS = 150000;
const MAX_CELLS = 3000000;

// Sample logical records, including a quoted newline in a header as field text.
// Empty lines are skipped here and by the full parser. The full parse still
// validates every record, even when only one separator appears in the header.
function detect(text) {
  const candidates = [',', ';', '\t'];
  const rows = [];
  const boundaries = new Set();
  let counts = [0, 0, 0];
  let quoted = false;
  let hasValue = false;
  for (let i = 0; i <= text.length && rows.length < 12; i++) {
    const c = i === text.length ? '\n' : text[i];
    if (!quoted && (c === '\r' || c === '\n')) {
      if (!hasValue) continue;
      rows.push(counts);
      if (rows.length === 1 && counts.filter(Boolean).length < 2) break;
      hasValue = false;
      counts = [0, 0, 0];
      continue;
    }
    hasValue = true;
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        i++;
        continue;
      }
      // The outside edge of a quoted field must touch the separator
      // or a record boundary. A comma after a closing quote rules out TSV.
      const neighbor = quoted ? text[i + 1] : text[i - 1];
      if (neighbor && neighbor !== '\r' && neighbor !== '\n') boundaries.add(neighbor);
      quoted = !quoted;
      continue;
    }
    if (quoted) continue;
    const marker = candidates.indexOf(c);
    if (marker !== -1) counts[marker]++;
  }
  if (!rows.length) return ',';
  const possible = candidates
    .map((separator, i) => ({
      separator,
      count: rows[0][i],
      consistent: rows.every((record) => record[i] === rows[0][i]),
    }))
    .filter((shape) => shape.count > 0);
  if (possible.length <= 1) return possible[0]?.separator ?? ',';
  const matches = possible.filter(
    (shape) =>
      shape.consistent &&
      (!boundaries.size || (boundaries.size === 1 && boundaries.has(shape.separator))),
  );
  if (matches.length === 1) return matches[0].separator;
  if (matches.length > 1) {
    throw Error(
      'Ambiguous separators. Quote fields containing commas, tabs or semicolons and try again.',
    );
  }
  throw Error('Inconsistent columns. Check separators and quotes in the first records.');
}

export function parse(text) {
  text = text.replace(/^\uFEFF/, '');
  if (text.includes('\0')) throw Error('Save this spreadsheet as UTF-8 CSV first.');
  const delimiter = detect(text);
  let quoted = false,
    closed = false,
    field = '',
    row = [],
    cells = 0;
  const rows = [];
  const invalid = (reason) => Error(`Record ${rows.length + 1}: ${reason}`);
  for (let i = 0; i <= text.length; ++i) {
    const c = i < text.length ? text[i] : '\n';
    if (field.length > 65536) throw invalid('a cell exceeds 65,536 characters.');
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        ++i;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === delimiter || c === '\n' || c === '\r') {
      if (c !== delimiter && !field && !closed && !row.length) continue;
      if (++cells > MAX_CELLS) throw Error('Limit of 3 million cells per file exceeded.');
      if (row.length >= 2048) throw invalid('limit of 2,048 columns exceeded.');
      row.push(field);
      field = '';
      closed = false;
      if (c === delimiter) continue;
      if (rows.length && row.length !== rows[0].length) {
        throw invalid(`expected ${rows[0].length} columns, found ${row.length}.`);
      }
      if (rows.length > MAX_ROWS) throw Error('Limit of 150,000 data rows per file exceeded.');
      rows.push(row);
      row = [];
    } else if (closed) throw invalid('unexpected text after closing quote.');
    else if (c === '"') {
      if (field) throw invalid('unexpected quote in unquoted field.');
      quoted = true;
    } else field += c;
  }
  if (quoted) throw invalid('unterminated quote.');
  const headers = (rows.shift() || []).map((s) => s.trim());
  if (
    headers.length < 2 ||
    headers.some((s) => !s || s.length > 150) ||
    new Set(headers).size !== headers.length
  ) {
    throw Error('Use at least two unique, nonempty headers of up to 150 characters.');
  }
  return { headers, rows };
}

// Fixed-point arithmetic keeps fractional counts exact. Reject ambiguous grouping separators.
export function units(text) {
  const s = text.trim();
  if (!/^[+-]?\d{1,18}(?:\.\d{1,6})?$/.test(s)) return null;
  const [n, fraction = ''] = s.replace(/^[+-]/, '').split('.');
  return BigInt(n + fraction.padEnd(6, '0')) * (s.startsWith('-') ? -1n : 1n);
}

export function decimal(n) {
  const s = (n < 0n ? -n : n).toString().padStart(7, '0');
  return (n < 0n ? '-' : '') + s.slice(0, -6) + ('.' + s.slice(-6)).replace(/\.?0+$/, '');
}

export const outstanding = (row) => ['changed', 'added', 'missing'].includes(row.status);

export function compare(files, mappings, sum = false) {
  if (!!mappings[0].site !== !!mappings[1].site)
    throw Error('Map a location in both files or neither.');
  const index = new Map();
  const records = [];
  for (let side = 0; side < 2; ++side) {
    const { headers, rows } = files[side];
    const { key, site, value } = mappings[side];
    const fields = [key, value, ...(site ? [site] : [])];
    if (!fields.every((h) => headers.includes(h)) || new Set(fields).size !== fields.length) {
      throw Error('Select distinct item, quantity and optional location columns.');
    }
    const [k, v, l] = fields.map((h) => headers.indexOf(h));
    rows.forEach((row, i) => {
      const item = row[k],
        bin = site ? row[l] : '';
      if (item.length > 256 || bin.length > 256)
        throw Error('Item and location IDs must be 256 characters or shorter.');
      const blank = !item.trim() || (site && !bin.trim());
      const id = blank ? null : JSON.stringify([item, bin]);
      let rec = id && index.get(id);
      if (!rec) {
        rec = {
          item,
          bin,
          source: [[], []],
          totals: [0n, 0n],
          issue: blank ? 'Blank ID or location' : '',
        };
        if (id) index.set(id, rec);
        records.push(rec);
      }
      rec.source[side].push(i + 2);
      const count = units(row[v]);
      if (count === null) rec.issue ||= 'Invalid quantity';
      else rec.totals[side] += count;
    });
  }
  const summary = { changed: 0, added: 0, missing: 0, review: 0, same: 0, offsets: 0, sums: 0 };
  const byItem = new Map();
  for (const r of records) {
    const [before, after] = r.source;
    const repeated = before.length > 1 || after.length > 1;
    if (repeated && !sum) r.issue ||= 'Repeated key';
    if (repeated && sum && !r.issue) summary.sums++;
    r.status = r.issue
      ? 'review'
      : !before.length
        ? 'added'
        : !after.length
          ? 'missing'
          : r.totals[0] !== r.totals[1]
            ? 'changed'
            : 'same';
    summary[r.status]++;
    r.before = !r.issue && before.length ? decimal(r.totals[0]) : null;
    r.after = !r.issue && after.length ? decimal(r.totals[1]) : null;
    r.delta =
      r.status === 'changed' || r.status === 'same' ? decimal(r.totals[1] - r.totals[0]) : null;

    if (mappings[0].site) {
      if (!byItem.has(r.item)) byItem.set(r.item, []);
      byItem.get(r.item).push(r);
    }
  }
  // Only compare net quantities for items with complete, numeric pairs in every bin.
  for (const group of byItem.values()) {
    if (group.length < 2 || group.some((r) => r.delta === null)) continue;
    const changes = group.filter((r) => r.status === 'changed');
    if (changes.length < 2) continue;
    const net = changes.reduce((n, r) => n + r.totals[1] - r.totals[0], 0n);
    if (net === 0n) {
      summary.offsets++;
      changes.forEach((r) => {
        r.offset = true;
      });
    }
  }
  for (const r of records) delete r.totals;
  return { records, summary };
}

export async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Do not reveal which export a task came from through the ordering of returned items.
// Use code-unit order so a return file maps identically under different browser locales.
function orderedTasks(comparison) {
  return comparison.records
    .filter(outstanding)
    .sort((a, b) =>
      a.bin < b.bin ? -1 : a.bin > b.bin ? 1 : a.item < b.item ? -1 : a.item > b.item ? 1 : 0,
    );
}

export function worksheet(comparison, scope) {
  return { scope, tasks: orderedTasks(comparison).map((r) => [r.item, r.bin]) };
}

export function applyAnswers(comparison, scope, reply) {
  if (reply?.schema !== 'relay/1' || reply.scope !== scope || !Array.isArray(reply.counts)) {
    throw Error(
      'Wrong worksheet. Use the exact original files, column choices and duplicate setting.',
    );
  }
  const tasks = orderedTasks(comparison);
  if (tasks.length !== reply.counts.length)
    throw Error('The return file has the wrong number of entries.');
  let answered = 0;
  const updates = reply.counts.map((v, i) => {
    if (v === null) return null;
    if (typeof v !== 'string' || units(v) === null || units(v) < 0n) {
      throw Error(`Invalid count for task ${i + 1}. Nothing imported.`);
    }
    const count = decimal(units(v));
    const r = tasks[i];
    if (r.count !== undefined && r.count !== count) {
      throw Error(
        `Conflicting recount for task ${i + 1}. Nothing imported. Start over to replace counts.`,
      );
    }
    answered++;
    return {
      count,
      outcome:
        count === r.after
          ? 'Agrees with after'
          : count === r.before
            ? 'Agrees with before'
            : 'Different count',
    };
  });
  if (!answered) throw Error('No completed counts to import.');
  updates.forEach((update, i) => {
    if (update) Object.assign(tasks[i], update);
  });
  return tasks.filter((r) => r.count !== undefined).length;
}

function quote(value) {
  let s = String(value ?? '');
  if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}

export function report(rows) {
  const lines = [
    'Item,Location,Status,Before,After,Delta,Offset,Before records,After records,Reason,Recount,Result',
  ];
  for (const r of rows) {
    lines.push(
      [
        r.item,
        r.bin,
        r.status,
        r.before,
        r.after,
        r.delta,
        r.offset ? 'yes' : '',
        r.source[0].join(' '),
        r.source[1].join(' '),
        r.issue,
        r.count,
        r.outcome,
      ]
        .map(quote)
        .join(','),
    );
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
