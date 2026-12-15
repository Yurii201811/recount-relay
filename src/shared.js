'use strict';
const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('en-US');
function node(tag, text, css) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (css) el.className = css;
  return el;
}
function download(name, value, type) {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const a = node('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function notify(message, error = false) {
  const el = $('notice');
  el.textContent = message;
  el.className = error ? 'warning' : 'success';
  el.hidden = !message;
}
