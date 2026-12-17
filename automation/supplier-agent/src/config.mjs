import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const providers = Object.freeze({
  zeiss: Object.freeze({
    id: 'zeiss',
    name: 'Mais ZEISS',
    url: 'https://www.maiszeiss.com.br/login',
    loginPaths: Object.freeze(['/login']),
    automationPermission: 'confirmed_by_account_owner',
    selectorsValidated: false,
  }),
  'essilor-grown': Object.freeze({
    id: 'essilor-grown',
    name: 'Essilor / Grown Optical',
    url: 'https://grownopticalpedidos.essilorluxottica.com/consulta',
    loginPaths: Object.freeze(['/auth']),
    automationPermission: 'confirmed_by_account_owner',
    permissionConfirmedOn: '2026-11-29',
    selectorsValidated: false,
  }),
});
export function providerFor(id) {
  if (!Object.hasOwn(providers, id)) throw new Error('Fornecedor não configurado.');
  return providers[id];
}
export function profileFor(id) {
  providerFor(id);
  return path.join(root, '.local', 'profiles', id);
}
export function recordingGate({ currentUrl, provider, sensitiveInputVisible, humanConfirmed }) {
  if (!humanConfirmed) return { ok: false, reason: 'manual_confirmation_required' };
  let current;
  try { current = new URL(currentUrl); } catch { return { ok: false, reason: 'invalid_page' }; }
  if (current.origin !== new URL(provider.url).origin) return { ok: false, reason: 'authentication_or_other_origin' };
  if (provider.loginPaths?.some(path => current.pathname === path || current.pathname.startsWith(`${path}/`))) {
    return { ok: false, reason: 'authentication_page' };
  }
  if (sensitiveInputVisible) return { ok: false, reason: 'authentication_fields_visible' };
  return { ok: true };
}
