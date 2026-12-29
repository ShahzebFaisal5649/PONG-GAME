// Small DOM, API and account helpers shared by the views.
export const $ = (sel, root = document) => root.querySelector(sel);

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c != null && c !== false));
  return el;
}

export function toast(message, kind = 'info') {
  let box = $('#toasts');
  if (!box) document.body.append(box = h('div', { id: 'toasts', 'aria-live': 'polite' }));
  const t = h('div', { class: `toast ${kind}` }, message);
  box.append(t);
  setTimeout(() => { t.classList.add('gone'); setTimeout(() => t.remove(), 300); }, 3800);
}

export function apiClient(client) {
  return async function api(path, { method = 'GET', body } = {}) {
    let res, data;
    try {
      res = await fetch(`/api/${path}`, {
        method,
        headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Requested-With': client },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      data = await res.json();
    } catch {
      throw Object.assign(new Error('The server could not be reached. Check your connection.'), { status: 0 });
    }
    if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed.'), { status: res.status, data });
    return data;
  };
}

// A modal built on <dialog>, so focus and the Escape key behave without extra code.
export function modal(title, ...content) {
  const dialog = h('dialog', { class: 'modal', 'aria-label': title },
    h('div', { class: 'modal-head' }, h('h2', {}, title),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, '\u00d7')),
    ...content);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('pointerdown', e => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export const field = (label, props) => h('label', { class: 'field' }, h('span', {}, label), h(props.options ? 'select' : 'input',
  props.options ? { ...props, options: undefined } : props,
  props.options?.map(o => h('option', { value: o[0], selected: o[0] === props.value }, o[1]))));

// Runs an async form submit once, showing any error inside the form.
export function form(fields, submitLabel, onSubmit, extra) {
  const error = h('p', { class: 'form-error', role: 'alert' });
  const button = h('button', { class: 'btn primary', type: 'submit' }, submitLabel);
  const el = h('form', {
    class: 'form',
    async onsubmit(e) {
      e.preventDefault();
      error.textContent = '';
      button.disabled = true;
      try { await onSubmit(Object.fromEntries(new FormData(el))); }
      catch (err) { error.textContent = err.message; }
      finally { button.disabled = false; }
    },
  }, ...fields, error, h('div', { class: 'form-actions' }, button, extra));
  return el;
}

export function authDialog(api, onSignedIn, note) {
  let creating = false;
  const open = () => {
    const d = modal(creating ? 'Create your account' : 'Sign in',
      note && h('p', { class: 'muted' }, note),
      form([
        field('Name', { name: 'name', required: true, maxlength: '30', autocomplete: 'username' }),
        field('Password', { name: 'password', type: 'password', required: true, minlength: '8', maxlength: '128', autocomplete: creating ? 'new-password' : 'current-password' }),
      ], creating ? 'Create account' : 'Sign in', async values => {
        const { user } = await api(creating ? 'signup' : 'signin', { method: 'POST', body: values });
        d.close();
        onSignedIn(user);
      }, h('button', { type: 'button', class: 'btn link', onclick: () => { creating = !creating; d.close(); open(); } },
        creating ? 'I already have an account' : 'Create an account')));
  };
  open();
}

export function accountDialog(api, user, onSignedOut) {
  const d = modal(user.name,
    h('p', { class: 'muted' }, `Member since ${new Date(user.since).toLocaleDateString()}`),
    h('button', { class: 'btn', onclick: async () => { await api('signout', { method: 'POST', body: {} }).catch(() => {}); d.close(); onSignedOut(); } }, 'Sign out'),
    h('h3', {}, 'Change password'),
    form([
      field('Current password', { name: 'current', type: 'password', required: true, autocomplete: 'current-password' }),
      field('New password', { name: 'next', type: 'password', required: true, minlength: '8', autocomplete: 'new-password' }),
    ], 'Change password', async v => { await api('password', { method: 'POST', body: v }); d.close(); toast('Password changed.'); }),
    h('h3', {}, 'Delete account'),
    h('p', { class: 'muted' }, 'This removes your account and everything saved in it. It cannot be undone.'),
    form([field('Password', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' })],
      'Delete my account', async v => { await api('delete-account', { method: 'POST', body: v }); d.close(); toast('Account deleted.'); onSignedOut(); }));
}
