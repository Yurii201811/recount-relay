const packet = JSON.parse($('packet').textContent);
let answers = Array(packet.tasks.length).fill(null);
const invalid = new Set();
let start = 0,
  completed = 0,
  dirty = false,
  reading = false,
  pending = null;
function sync() {
  $('done').textContent = `${num(completed)} of ${num(answers.length)} counted`;
  $('jump').textContent = invalid.size ? 'Fix entry' : 'First blank';
  $('jump').disabled = completed === answers.length;
  $('resume').disabled = reading || !!invalid.size;
  $('return').disabled = !completed || !!invalid.size;
  notify(
    invalid.size
      ? 'Use nonnegative numbers with up to 18 digits and six decimal places. Choose Fix entry to revisit an invalid count.'
      : '',
    true,
  );
}
function draw() {
  const q = $('find').value.toLowerCase().trim();
  const matches = [];
  packet.tasks.forEach(([item, site], i) => {
    if (!q || item.toLowerCase().includes(q) || site.toLowerCase().includes(q)) matches.push(i);
  });
  $('tasks').replaceChildren();
  for (const i of matches.slice(start, start + 25)) {
    const [item, site] = packet.tasks[i];
    const label = node('label', undefined, 'task');
    const text = node('span');
    text.append(node('b', item), node('small', site || 'No location'));
    const input = node('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.placeholder = 'Count';
    input.value = answers[i] ?? '';
    input.setAttribute('aria-invalid', String(invalid.has(i)));
    input.oninput = () => {
      dirty = true;
      if (answers[i] !== null && !invalid.has(i)) completed--;
      invalid.delete(i);
      const v = input.value.trim();
      answers[i] = v || null;
      if (v && !isCount(v)) invalid.add(i);
      else if (v) completed++;
      input.setAttribute('aria-invalid', String(invalid.has(i)));
      sync();
    };
    label.append(text, input);
    $('tasks').append(label);
  }
  $('position').textContent = matches.length
    ? `${num(start + 1)}–${num(Math.min(start + 25, matches.length))} of ${num(matches.length)}`
    : 'No matches';
  $('prev').disabled = !start;
  $('next').disabled = start + 25 >= matches.length;
}
$('find').oninput = () => {
  start = 0;
  draw();
};
for (const [id, step] of [
  ['prev', -25],
  ['next', 25],
])
  $(id).onclick = () => {
    start += step;
    draw();
    $('find').scrollIntoView();
  };

// Jump in task order, even if a search or a later page hid the entry.
function showTask(i) {
  if (i < 0) return;
  $('find').value = '';
  start = i - (i % 25);
  draw();
  $('tasks').querySelectorAll('input')[i - start].focus();
}
$('jump').onclick = () => {
  showTask(invalid.size ? answers.findIndex((_, n) => invalid.has(n)) : answers.indexOf(null));
};

$('resume').onclick = () => $('saved').click();
$('saved').onchange = async () => {
  const file = $('saved').files[0];
  $('saved').value = '';
  if (!file || reading || $('preview').open) return;
  reading = true;
  $('resume').disabled = true;
  notify('Checking saved counts…');
  try {
    if (file.size > MAX_BYTES) throw Error('The file exceeds 24 MiB.');
    const saved = JSON.parse(await file.text());
    // Use live values after reading. Typing while the file loads must not lose an edit.
    if (invalid.size) return;
    const plan = planResume(answers, packet.scope, saved);
    if (!plan.added) {
      notify('All saved counts are already on this worksheet.');
      return;
    }
    const fill = plan.added === 1 ? '1 blank entry' : num(plan.added) + ' blank entries';
    const remaining = answers.length - completed - plan.added;
    $('resumeSummary').textContent =
      `Fill ${fill}. You’ve counted ${num(completed)} of ${num(answers.length)} here. ` +
      (remaining
        ? `After restoring, ${num(remaining)} will still be blank.`
        : 'All tasks will have counts.');
    pending = plan;
    notify('');
    $('preview').showModal();
  } catch (e) {
    const reason = e instanceof SyntaxError ? 'Choose a JSON file from Download counts.' : e.message;
    notify(reason + ' Nothing restored.', true);
    if (e instanceof WorksheetEntryError) {
      const index = e.index;
      const button = node('button', 'Show task ' + num(index + 1), 'link');
      button.onclick = () => showTask(index);
      $('notice').append(button);
    }
  } finally {
    reading = false;
    $('resume').disabled = !!invalid.size;
  }
};
$('preview').onclose = () => {
  if (!$('preview').open) pending = null;
};
$('cancel').onclick = () => $('preview').close();
$('restore').onclick = () => {
  if (!pending) return;
  const { added, matched } = pending;
  // The file may contain only part of the combined result. Keep the unsaved-work guard.
  dirty = dirty || completed > matched;
  answers = pending.answers;
  completed += added;
  pending = null;
  $('preview').close();
  $('find').value = '';
  start = 0;
  draw();
  sync();
  notify(
    (added === 1 ? 'Restored 1 count. ' : `Restored ${num(added)} counts. `) +
      (completed < answers.length
        ? 'Choose First blank to continue.'
        : 'All items counted. Download your counts before closing.'),
  );
};

$('return').onclick = () => {
  download(
    'recount-' + packet.scope.slice(0, 10) + '.json',
    JSON.stringify({
      schema: 'relay/1',
      scope: packet.scope,
      counts: answers,
    }),
    'application/json',
  );
  dirty = false;
  notify('Return file prepared. Check your downloads before closing this page.');
};
addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
});
draw();
sync();
