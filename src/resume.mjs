// The counter only sees the ordered task list and their own saved answers.
// Accept the exact strings the worksheet can produce. Never coerce JSON numbers.
export function isCount(value) {
  return typeof value === 'string' && /^\d{1,18}(?:\.\d{1,6})?$/.test(value);
}

class WorksheetEntryError extends Error {
  constructor(index, message) {
    super(message);
    this.index = index;
  }
}

function millionths(value) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(6, '0'));
}

// Build a separate candidate, so cancellation or even a late conflict changes nothing.
export function planResume(current, scope, file) {
  if (file?.schema !== 'relay/1' || file.scope !== scope || !Array.isArray(file.counts)) {
    throw Error('Choose your own counts JSON from this exact worksheet.');
  }
  if (file.counts.length !== current.length) throw Error('The number of tasks does not match.');
  let added = 0;
  let matched = 0;
  const answers = current.map((value, i) => {
    if (value !== null && !isCount(value)) throw Error('Fix the invalid entries before resuming.');
    const saved = file.counts[i];
    if (saved === null) return value;
    if (!isCount(saved)) throw new WorksheetEntryError(i, `Invalid saved count for task ${i + 1}.`);
    if (value === null) {
      added++;
      return saved;
    }
    if (millionths(saved) !== millionths(value)) {
      throw new WorksheetEntryError(
        i,
        `Task ${i + 1} already has a different count. Check the file or your entry.`,
      );
    }
    matched++;
    return value;
  });
  if (!added && !matched) throw Error('There are no saved counts in this file.');
  return { answers, added, matched };
}
