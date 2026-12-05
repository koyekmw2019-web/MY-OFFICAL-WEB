import { createHash } from 'node:crypto';
const ALLOWED_OPTIONS = new Set(['sslmode', 'channel_binding', 'connect_timeout', 'application_name']);
// Netlify Support case #1208802: only the first DNS label's trailing -pooler is an alias.
function normalizeHost(host) {
  const labels = host.toLowerCase().split('.');
  if (labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) throw Error('Invalid hostname');
  labels[0] = labels[0].replace(/-pooler$/, '');
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(labels[0])) throw Error('Invalid normalized hostname');
  return labels.join('.');
}
export function endpointParts(raw) {
  if (typeof raw !== 'string' || raw.length > 8192) throw Error('Invalid connection');
  const u = new URL(raw.trim());
  if (!['postgres:', 'postgresql:'].includes(u.protocol) || !/^[a-z0-9.-]+$/i.test(u.hostname) || u.hash || !/^\/[^/]+$/.test(u.pathname)) throw Error('Unsupported endpoint');
  for (const key of u.searchParams.keys()) if (!ALLOWED_OPTIONS.has(key)) throw Error('Unsupported connection option');
  const database = decodeURIComponent(u.pathname.slice(1));
  if (!database || /[\x00-\x1f\x7f/]/.test(database)) throw Error('Invalid database');
  const host = u.hostname.toLowerCase();
  return { host: normalizeHost(host), port: u.port || '5432', database, runtimeUsesPooler: host.split('.')[0].endsWith('-pooler') };
}
export function endpointFingerprint(parts) {
  return createHash('sha256').update(JSON.stringify(['YKOC-QA-DB-ENDPOINT-v2', parts.host, parts.port, parts.database]), 'utf8').digest('hex');
}
