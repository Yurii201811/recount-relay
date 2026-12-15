const packet = JSON.parse($('packet').textContent);
const answers = Array(packet.tasks.length).fill(null);
const invalid = new Set();
let start = 0,
  completed = 0,
  dirty = false;
function sync() {
  $('done').textContent = `${num(completed)} of ${num(answers.length)} counted`;
  $('return').disabled = !completed || !!invalid.size;
  notify(
    invalid.size
      ? 'Use nonnegative numbers with up to 18 digits and six decimal places. Clear search to see invalid items.'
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
      if (v && !/^\d{1,18}(?:\.\d{1,6})?$/.test(v)) invalid.add(i);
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
