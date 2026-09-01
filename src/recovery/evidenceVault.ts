export type EvidenceKind = 'receipt' | 'invoice' | 'screenshot' | 'merchant_email' | 'order_id' | 'delivery_evidence' | 'refund_confirmation' | 'note' | 'statement';
export interface EvidenceRecord { id: string; walletId: string; transactionId: string; kind: EvidenceKind; name: string; mime: string; size: number; createdAt: string; note?: string; }

const DB_NAME = 'wallet-local-evidence-v1'; const STORE = 'evidence'; const MAX_FILE_BYTES = 10 * 1024 * 1024;
const allowedMime = new Set(['image/png','image/jpeg','image/webp','application/pdf','text/plain','text/csv','message/rfc822']);
const forbiddenFilename = /[\\/:*?"<>|\x00-\x1f]/g;

function openDb(): Promise<IDBDatabase> {
  if (!globalThis.indexedDB) return Promise.reject(new Error('Local evidence storage is unavailable in this environment.'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => { const db = request.result; const store = db.objectStoreNames.contains(STORE) ? request.transaction?.objectStore(STORE) : db.createObjectStore(STORE, { keyPath: 'id' }); if (store && !store.indexNames.contains('transaction')) store.createIndex('transaction', ['walletId','transactionId']); if (store && !store.indexNames.contains('wallet')) store.createIndex('wallet', 'walletId'); };
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error || new Error('Evidence database could not be opened.'));
  });
}

function cleanName(input: string): string { const value = input.replace(forbiddenFilename, '_').trim().replace(/\s+/g,' ').slice(0,180); return value || 'evidence'; }
function assertFile(file: File): void { if (file.size <= 0 || file.size > MAX_FILE_BYTES) throw new Error('Evidence files must be between 1 byte and 10 MB.'); if (!allowedMime.has(file.type)) throw new Error('Evidence file type is not allowed. Use PNG, JPEG, WebP, PDF, TXT, CSV, or email files.'); }
function secretLike(value: string): boolean { return /\b(?:pin|password|otp|one[- ]time password|access token|api[_ -]?key|authorization|bearer)\b\s*[:=]?\s*\S+/i.test(value); }

export async function addEvidenceFile(walletId: string, transactionId: string, kind: EvidenceKind, file: File, note = ''): Promise<EvidenceRecord> {
  if (!walletId || !transactionId) throw new Error('Evidence must belong to a wallet transaction.'); assertFile(file);
  const safeNote = note.trim().slice(0,1000); if (safeNote && secretLike(safeNote)) throw new Error('Evidence notes appear to contain an authentication secret. Remove it before saving.');
  const record: EvidenceRecord & { blob: Blob } = { id: `ev_${crypto.randomUUID()}`, walletId, transactionId, kind, name: cleanName(file.name), mime: file.type, size: file.size, createdAt: new Date().toISOString(), note: safeNote || undefined, blob: file.slice(0, file.size, file.type) };
  const db = await openDb(); await new Promise<void>((resolve, reject) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(record); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error || new Error('Evidence could not be saved.')); }); db.close();
  const { blob: _blob, ...metadata } = record; return metadata;
}

export async function addEvidenceNote(walletId: string, transactionId: string, note: string): Promise<EvidenceRecord> {
  const value = note.trim(); if (!value) throw new Error('Enter a note.'); if (value.length > 3000) throw new Error('Evidence notes are limited to 3000 characters.'); if (secretLike(value)) throw new Error('Evidence note appears to contain an authentication secret. Remove it before saving.');
  const file = new File([value], 'note.txt', { type: 'text/plain' }); return addEvidenceFile(walletId, transactionId, 'note', file, value);
}

export async function listEvidence(walletId: string, transactionId: string): Promise<EvidenceRecord[]> {
  const db = await openDb(); const items = await new Promise<Array<EvidenceRecord & { blob?: Blob }>>((resolve, reject) => { const tx = db.transaction(STORE, 'readonly'); const request = tx.objectStore(STORE).index('transaction').getAll([walletId, transactionId]); request.onsuccess = () => resolve(request.result || []); request.onerror = () => reject(request.error || new Error('Evidence could not be read.')); }); db.close();
  return items.map(({ blob: _blob, ...metadata }) => metadata).sort((a,b) => Date.parse(b.createdAt)-Date.parse(a.createdAt));
}


export async function listWalletEvidence(walletId: string): Promise<EvidenceRecord[]> {
  const db = await openDb(); const items = await new Promise<Array<EvidenceRecord & { blob?: Blob }>>((resolve, reject) => { const tx = db.transaction(STORE, 'readonly'); const request = tx.objectStore(STORE).index('wallet').getAll(walletId); request.onsuccess = () => resolve(request.result || []); request.onerror = () => reject(request.error || new Error('Evidence could not be read.')); }); db.close();
  return items.map(({ blob: _blob, ...metadata }) => metadata).sort((a,b) => Date.parse(b.createdAt)-Date.parse(a.createdAt));
}

export async function deleteEvidence(walletId: string, transactionId: string, id: string): Promise<void> {
  const db = await openDb(); await new Promise<void>((resolve, reject) => { const tx = db.transaction(STORE, 'readwrite'); const store = tx.objectStore(STORE); const get = store.get(id); get.onsuccess = () => { const value = get.result as { walletId?: string; transactionId?: string } | undefined; if (!value || value.walletId !== walletId || value.transactionId !== transactionId) { tx.abort(); reject(new Error('Evidence item does not belong to this wallet transaction.')); return; } store.delete(id); }; get.onerror = () => reject(get.error || new Error('Evidence could not be removed.')); tx.oncomplete = () => resolve(); }); db.close();
}

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char] || char));
export interface CasePackageData { walletId: string; transactionId: string; title: string; amount: string; status: string; createdAt: string; updatedAt?: string; references: Array<[string,string]>; timeline: Array<{ at: string; label: string; detail?: string }>; refund?: { status: string; amount: string; updatedAt: string }; supportCaseIds: string[]; evidence: EvidenceRecord[]; }

export function buildCasePackageHtml(data: CasePackageData): string {
  const safeRefs = data.references.filter(([label,value]) => value && !secretLike(`${label}: ${value}`));
  const safeSupport = data.supportCaseIds.filter((value) => value && !secretLike(value));
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WALLET Case Package</title><style>body{font:15px/1.5 system-ui;background:#0b0b0d;color:#eee;margin:0;padding:32px}.wrap{max-width:900px;margin:auto}.card{background:#151519;border:1px solid #2d2b25;border-radius:18px;padding:22px;margin:16px 0}h1,h2{margin:0 0 10px}small{color:#aaa}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}.fact{background:#0f0f12;padding:12px;border-radius:12px}.fact b{display:block;color:#d5b15b}.timeline{border-left:2px solid #6e5b2e;padding-left:16px}.timeline div{margin:14px 0}.warning{background:#241c0d;border:1px solid #6e5320;padding:12px;border-radius:12px}code{word-break:break-all}</style></head><body><main class="wrap"><h1>WALLET Case Package</h1><p><small>Generated locally ${escapeHtml(new Date().toLocaleString())}. This package is evidence/reference material only and does not change financial state.</small></p><section class="card"><h2>${escapeHtml(data.title)}</h2><div class="grid"><div class="fact"><small>Transaction</small><b>${escapeHtml(data.transactionId)}</b></div><div class="fact"><small>Amount</small><b>${escapeHtml(data.amount)}</b></div><div class="fact"><small>Status</small><b>${escapeHtml(data.status)}</b></div><div class="fact"><small>Created</small><b>${escapeHtml(data.createdAt)}</b></div>${data.updatedAt ? `<div class="fact"><small>Last authoritative update</small><b>${escapeHtml(data.updatedAt)}</b></div>` : ''}</div></section><section class="card"><h2>Reference vault</h2>${safeRefs.length ? safeRefs.map(([label,value]) => `<p><small>${escapeHtml(label)}</small><br><code>${escapeHtml(value)}</code></p>`).join('') : '<p>No reference identifiers were available.</p>'}</section>${data.refund ? `<section class="card"><h2>Refund</h2><div class="grid"><div class="fact"><small>Status</small><b>${escapeHtml(data.refund.status)}</b></div><div class="fact"><small>Amount</small><b>${escapeHtml(data.refund.amount)}</b></div><div class="fact"><small>Updated</small><b>${escapeHtml(data.refund.updatedAt)}</b></div></div></section>` : ''}<section class="card"><h2>Status timeline</h2><div class="timeline">${data.timeline.length ? data.timeline.map((item) => `<div><b>${escapeHtml(item.label)}</b><br><small>${escapeHtml(item.at)}</small>${item.detail ? `<p>${escapeHtml(item.detail)}</p>` : ''}</div>`).join('') : '<p>No timeline events were available.</p>'}</div></section><section class="card"><h2>Support cases</h2>${safeSupport.length ? `<ul>${safeSupport.map((id) => `<li>${escapeHtml(id)}</li>`).join('')}</ul>` : '<p>No support case IDs were supplied.</p>'}</section><section class="card"><h2>Local evidence index</h2>${data.evidence.length ? `<ul>${data.evidence.map((item) => `<li><b>${escapeHtml(item.name)}</b> · ${escapeHtml(item.kind)} · ${Math.ceil(item.size/1024)} KB · ${escapeHtml(item.createdAt)}${item.note ? `<br><small>${escapeHtml(secretLike(item.note) ? '[redacted from export]' : item.note)}</small>` : ''}</li>`).join('')}</ul>` : '<p>No local evidence is attached.</p>'}<p class="warning">For privacy, attachment file contents are not embedded in this HTML package. Authentication secrets are never intentionally exported. Submit original evidence files only through a trusted support/evidence flow when you choose to.</p></section></main></body></html>`;
}
