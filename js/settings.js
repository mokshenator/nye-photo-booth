// Script URL and passcode are typed in on the phone and stay on the phone.
const KEY = 'nye-booth-host';
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
export function save(patch) { const v = { ...load(), ...patch }; localStorage.setItem(KEY, JSON.stringify(v)); return v; }
export const configured = () => { const s = load(); return !!(s.url && s.passcode); };
export function validUrl(text) {
  try {
    const u = new URL(text.trim());
    if (local && ['localhost', '127.0.0.1'].includes(u.hostname)) return true;
    return u.protocol === 'https:' && u.hostname === 'script.google.com' && u.pathname.startsWith('/macros/') && u.pathname.endsWith('/exec');
  } catch { return false; }
}
