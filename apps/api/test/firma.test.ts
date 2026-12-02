// Firma simple en la app (routes/signatures.ts): solicitud con la huella del PDF, enlace de un solo uso con
// verificación e intentos, orden de firma, firma de la ETT con sesión, copia con la hoja de evidencias, enlace
// caducado, reutilizado o sustituido, documento cambiado, anular y el paso de contrato del expediente. Datos inventados.

import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BRANCH, COMPANY, T, USER, adminSql, call, closeAll, hookClaims, tokenFor } from './helpers.js';

const CLIENT = '81000000-0000-0000-0000-0000000000f8';
const CONTACT = '83000000-0000-0000-0000-0000000000f8';
const QUOTE = '84000000-0000-0000-0000-0000000000f8';
const VERSION = '85000000-0000-0000-0000-0000000000f8';
const POSITION = '86000000-0000-0000-0000-0000000000f8';
const DNI = `00008888${'TRWAGMYFPDXBNJZSQVHLCKE'[8888 % 23]}`;
const CONTACT_DOC = '00009999R';

const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

let admin: string;
let seleccion: string;
let requestId: string;
let candidateId: string;
let fileId: string;
let contractId: string;
let legalBefore: Record<string, unknown> | undefined;
let legalCreated = false;

async function pdf(text: string) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawText(text, { x: 50, y: 780, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
  return doc.save();
}

/** Sube un PDF por la API (como lo haría la web) y devuelve el documento y sus bytes. */
async function upload(entityType: string, entityId: string, typeCode: string, name: string) {
  const bytes = await pdf(`Documento ficticio: ${name}`);
  const up = await call('POST', '/v1/documents/uploads', {
    token: admin, body: { entityType, entityId, fileName: name, mimeType: 'application/pdf', sizeBytes: bytes.length },
  });
  const put = await fetch(up.body.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: bytes });
  expect(put.ok).toBe(true);
  const [type] = await adminSql<{ id: string }[]>`select id from public.catalog_items where tenant_id = ${T.A} and code = ${typeCode}`;
  const doc = await call('POST', '/v1/documents', {
    token: admin, body: { entityType, entityId, storagePath: up.body.storagePath, typeId: type!.id, name, status: 'pending' },
  });
  expect(doc.status).toBe(201);
  return { id: doc.body.id as string, bytes, storagePath: up.body.storagePath as string };
}

const token = (url: string) => url.split('/firmar/')[1]!;
/** Sesión del navegador que se identificó (X-Signature-Session), por enlace: la guarda /verify. */
const sessions = new Map<string, string>();
const pub = async (method: string, t: string, suffix = '', body?: unknown, opts: { noSession?: boolean } = {}) => {
  const session = opts.noSession ? undefined : sessions.get(t);
  const res = await call(method, `/v1/public/signatures/${t}${suffix}`, {
    ...(body === undefined ? {} : { body }), ...(session ? { headers: { 'X-Signature-Session': session } } : {}),
  });
  if (suffix === '/verify' && res.status === 200) sessions.set(t, res.body.sessionToken);
  return res;
};

beforeAll(async () => {
  await adminSql`select private.seed_hiring_catalogs(${T.A})`;
  await adminSql`
    insert into public.clients (id, tenant_id, company_id, branch_id, code, legal_name)
    values (${CLIENT}, ${T.A}, ${COMPANY.A1}, ${BRANCH.A1}, 'TEST-FIR-1', 'Cliente Ficticio de Firmas, S.L.')
  `;
  await adminSql`
    insert into public.client_contacts (id, tenant_id, client_id, name, position, signs_cpds, document_type, document_number, mobile)
    values (${CONTACT}, ${T.A}, ${CLIENT}, 'Firmante Ficticia', 'Gerencia', true, 'nif', ${CONTACT_DOC}, '+34 600 000 998')
  `;
  await adminSql`insert into public.quotes (id, tenant_id, company_id, branch_id, client_id, code) values (${QUOTE}, ${T.A}, ${COMPANY.A1}, ${BRANCH.A1}, ${CLIENT}, 'PRE-FIR-1')`;
  await adminSql`insert into public.quote_versions (id, tenant_id, quote_id, version_number, ss_rates) values (${VERSION}, ${T.A}, ${QUOTE}, 1, '{}')`;
  await adminSql`
    insert into public.quote_positions (id, tenant_id, quote_id, version_id, name, custom_category_name, annual_base_salary,
      annual_hours, people, hours_per_person, hourly_rate, calc_gross_salary_hour, calc_rate_hour, calc_margin_percent)
    values (${POSITION}, ${T.A}, ${QUOTE}, ${VERSION}, 'Mozo/a de almacén', 'Ficticia', 22000, 1750, 1, 480, 20, 13, 20, 25)
  `;
  const claims = JSON.stringify(await hookClaims(USER.adminA));
  await adminSql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`set local role authenticated`;
    await tx`update public.quote_versions set status = 'sent' where id = ${VERSION}`;
    await tx`update public.quote_versions set status = 'accepted' where id = ${VERSION}`;
  });
  [legalBefore] = await adminSql`select legal_rep_name from public.company_legal_profiles where tenant_id = ${T.A} and company_id = ${COMPANY.A1}`;
  if (!legalBefore) {
    legalCreated = true;
    await adminSql`insert into public.company_legal_profiles (tenant_id, company_id) values (${T.A}, ${COMPANY.A1})`;
  }
  await adminSql`update public.company_legal_profiles set legal_rep_name = 'Representante Ficticio' where tenant_id = ${T.A} and company_id = ${COMPANY.A1}`;
  admin = await tokenFor(USER.adminA);
  seleccion = await tokenFor(USER.selA);
  const req = await call('POST', '/v1/requests', { token: admin, body: { quotePositionId: POSITION, positionsCount: 1, startDate: day(20), endDate: day(80) } });
  requestId = req.body.id;
  const cand = await call('POST', '/v1/candidates', {
    token: seleccion, body: { firstName: 'Persona', lastName: 'Ficticia Firma', idDocumentType: 'dni', idDocumentNumber: DNI, phone: '600 000 997' },
  });
  candidateId = cand.body.id;
  const app = await call('POST', '/v1/applications', { token: seleccion, body: { candidateId, requestId, origin: 'applied' } });
  await call('POST', `/v1/applications/${app.body.id}/propose`, { token: seleccion, body: {} });
  await call('POST', `/v1/applications/${app.body.id}/confirm`, { token: seleccion });
  fileId = (await call('GET', `/v1/hiring-files?requestId=${requestId}`, { token: admin })).body.data[0].id;
  const k = await call('POST', `/v1/hiring-files/${fileId}/contracts`, {
    token: admin, body: { kind: 'production', contractKey: '402', startDate: day(20), endDate: day(80) } });
  contractId = k.body.contracts[0].id;
});

afterAll(async () => {
  const paths = await adminSql<{ path: string }[]>`
    select storage_path as path from public.documents where tenant_id = ${T.A} and entity_id in (${fileId ?? null}, ${requestId ?? null})
  `;
  await Promise.all(paths.map(({ path }) => fetch(`${process.env.STORAGE_URL}/object/documents`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: [path] }),
  })));
  await adminSql`delete from public.requests where tenant_id = ${T.A} and client_id = ${CLIENT}`;
  await adminSql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`delete from public.documents where tenant_id = ${T.A} and entity_id in (${fileId ?? null}, ${requestId ?? null}, ${candidateId ?? null})`;
  });
  await adminSql`delete from public.candidates where id = ${candidateId ?? null}`;
  await adminSql`delete from public.quotes where id = ${QUOTE}`;
  await adminSql`delete from public.clients where id = ${CLIENT}`;
  if (legalCreated) await adminSql`delete from public.company_legal_profiles where tenant_id = ${T.A} and company_id = ${COMPANY.A1}`;
  else await adminSql`update public.company_legal_profiles set legal_rep_name = ${legalBefore!.legal_rep_name as string | null} where tenant_id = ${T.A} and company_id = ${COMPANY.A1}`;
  await closeAll();
});

let sigId: string;
let workerSigner: string;
let ettSigner: string;
let acceptance: string;
let docSha: string;

describe('contrato: trabajador con enlace y ETT con sesión, en orden', () => {
  it('un PDF que no se puede leer no se envía a firmar (422)', async () => {
    const up = await call('POST', '/v1/documents/uploads', {
      token: admin, body: { entityType: 'hiring_file', entityId: fileId, fileName: 'roto.pdf', mimeType: 'application/pdf', sizeBytes: 20 } });
    await fetch(up.body.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: '%PDF-1.4 no es un PDF' });
    const [type] = await adminSql<{ id: string }[]>`select id from public.catalog_items where tenant_id = ${T.A} and code = 'hiring_contract'`;
    const doc = await call('POST', '/v1/documents', {
      token: admin, body: { entityType: 'hiring_file', entityId: fileId, storagePath: up.body.storagePath, typeId: type!.id, name: 'roto.pdf', status: 'pending' } });
    const res = await call('POST', '/v1/signature-requests', {
      token: admin, body: { documentId: doc.body.id, kind: 'employment_contract', signers: [{ role: 'worker' }] } });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toContain('PDF');
  });

  it('crea la solicitud con la huella del PDF; sin signatures.manage, no', async () => {
    const doc = await upload('hiring_file', fileId, 'hiring_contract', 'Contrato ficticio sin firmar.pdf');
    const body = { documentId: doc.id, kind: 'employment_contract', employmentContractId: contractId, ordered: true, signers: [{ role: 'worker' }, { role: 'ett' }] };
    expect((await call('POST', '/v1/signature-requests', { token: seleccion, body })).status).toBe(403);
    const res = await call('POST', '/v1/signature-requests', { token: admin, body });
    expect(res.status).toBe(201);
    docSha = sha(doc.bytes);
    expect(res.body).toMatchObject({ status: 'pending', documentSha256: docSha, hiringFileId: fileId, provider: 'simple', ordered: true });
    expect(res.body.signers.map((s: { role: string; name: string }) => [s.role, s.name])).toEqual([['worker', 'Persona Ficticia Firma'], ['ett', 'Representante Ficticio']]);
    expect(res.body.acceptanceText).toContain(docSha);
    sigId = res.body.id;
    acceptance = res.body.acceptanceText;
    [workerSigner, ettSigner] = res.body.signers.map((s: { id: string }) => s.id);
    expect((await call('POST', '/v1/signature-requests', { token: admin, body })).status).toBe(409);
    const file = (await call('GET', `/v1/hiring-files/${fileId}`, { token: admin })).body;
    expect(file.steps.find((s: { id: string }) => s.id === 'contract').issues.map((i: { code: string }) => i.code)).toContain('contract_signature_pending');
  });

  it('enlace de un solo uso: el nuevo invalida el anterior; el mensaje no lleva datos personales', async () => {
    const first = await call('POST', `/v1/signature-signers/${workerSigner}/link`, { token: admin });
    expect(first.status).toBe(200);
    const second = await call('POST', `/v1/signature-signers/${workerSigner}/link`, { token: admin });
    expect(second.body.url).toMatch(/\/firmar\/[A-Za-z0-9_-]{40,}$/);
    expect(second.body.message).not.toContain('Persona');
    expect(second.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/34600000997\?text=/);
    expect((await pub('GET', token(first.body.url))).status).toBe(404);
    const t = token(second.body.url);
    const sent = await call('POST', `/v1/signature-signers/${workerSigner}/sent`, { token: admin, body: { channel: 'whatsapp' } });
    expect(sent.body.signers[0]).toMatchObject({ linkChannel: 'whatsapp', linkActive: true });
    const view = await pub('GET', t);
    expect(view.status).toBe(200);
    expect(view.body).toMatchObject({ status: 'pending', signerName: 'Persona Ficticia Firma', verified: false, attemptsLeft: 5, canSign: true, documentSha256: docSha });
    expect(JSON.stringify(view.body)).not.toContain(DNI.slice(-4));
    // Sin verificar no se ve el documento ni se firma.
    expect((await pub('GET', t, '/document')).status).toBe(409);
  });

  it('cinco intentos fallidos bloquean el enlace; con uno nuevo y el código bueno, se verifica', async () => {
    const link = await call('POST', `/v1/signature-signers/${workerSigner}/link`, { token: admin });
    const t = token(link.body.url);
    for (let i = 4; i >= 1; i--) {
      const bad = await pub('POST', t, '/verify', { code: '0000' });
      expect(bad.status).toBe(422);
      expect(bad.body.error.code).toBe('verificacion_fallida');
    }
    const locked = await pub('POST', t, '/verify', { code: '1111' });
    expect(locked.status).toBe(423);
    expect((await pub('GET', t)).status).toBe(404);
    const again = await call('POST', `/v1/signature-signers/${workerSigner}/link`, { token: admin });
    const t2 = token(again.body.url);
    const ok = await pub('POST', t2, '/verify', { code: DNI.slice(-4).toLowerCase() });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ verified: true, sessionToken: expect.stringMatching(/^[A-Za-z0-9_-]{40,}$/) });
    // La identificación es del navegador, no del enlace (F3): sin la sesión, el mismo enlace vuelve a pedir el código.
    expect((await pub('GET', t2, '', undefined, { noSession: true })).body.verified).toBe(false);
    expect((await pub('GET', t2, '/document', undefined, { noSession: true })).status).toBe(409);
    expect((await pub('GET', t2)).body).toMatchObject({ verified: true, documentViewed: false });
    process.env.TEST_SIGN_TOKEN = t2;
  });

  it('la ETT no firma antes que el trabajador; él firma con el texto exacto y el enlace queda usado', async () => {
    const early = await call('POST', `/v1/signature-signers/${ettSigner}/sign`, { token: admin, body: { acceptedText: acceptance, documentSha256: docSha } });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('firma_fuera_de_orden');
    const t = process.env.TEST_SIGN_TOKEN!;
    // Sin abrir el documento en esta sesión, no se firma (F5).
    const blind = await pub('POST', t, '/sign', { acceptedText: acceptance, documentSha256: docSha });
    expect(blind.status).toBe(409);
    expect(blind.body.error.message).toContain('Abre el documento');
    const doc = await pub('GET', t, '/document');
    expect(doc.body).toMatchObject({ sha256: docSha, expiresIn: 300, signed: false });
    // Para verlo en línea, sin descargar (F1); otra URL para descargarlo.
    expect(doc.body.url).not.toContain('download=');
    expect(doc.body.downloadUrl).toContain('download=');
    // Con el mismo enlace en otro navegador no se firma.
    expect((await pub('POST', t, '/sign', { acceptedText: acceptance, documentSha256: docSha }, { noSession: true })).status).toBe(409);
    expect((await pub('POST', t, '/sign', { acceptedText: 'Acepto', documentSha256: docSha })).status).toBe(422);
    const signed = await pub('POST', t, '/sign', { acceptedText: acceptance, documentSha256: docSha });
    expect(signed.status).toBe(200);
    expect(signed.body).toMatchObject({ signerStatus: 'signed', status: 'pending', used: true, canSign: false, signedDocumentAvailable: false });
    expect(signed.body.summary).toMatchObject({ clientName: 'Cliente Ficticio de Firmas, S.L.', positionName: 'Mozo/a de almacén', startDate: day(20) });
    // El enlace ya no firma, pero sigue sirviendo para ver y, cuando firmen todos, descargar la copia.
    expect((await pub('GET', t)).body).toMatchObject({ signerStatus: 'signed', used: true });
    expect((await pub('POST', t, '/sign', { acceptedText: acceptance, documentSha256: docSha })).status).toBe(409);
    expect((await pub('POST', t, '/verify', { code: DNI.slice(-4) })).status).toBe(404);
    const notYet = await pub('GET', t, '/document');
    expect(notYet.status).toBe(409);
    expect(notYet.body.error.message).toContain('Representante Ficticio');
    const inbox = await call('GET', '/v1/signature-requests?awaitingRole=ett', { token: admin });
    expect(inbox.body.data.map((r: { id: string }) => r.id)).toContain(sigId);
  });

  it('firma la ETT con sesión (signatures.sign_ett): copia con la hoja de evidencias y contrato firmado en el expediente', async () => {
    expect((await call('POST', `/v1/signature-signers/${ettSigner}/sign`, { token: seleccion, body: { acceptedText: acceptance, documentSha256: docSha } })).status).toBe(403);
    const res = await call('POST', `/v1/signature-signers/${ettSigner}/sign`, { token: admin, body: { acceptedText: acceptance, documentSha256: docSha } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'signed', signedDocumentId: expect.any(String), signedDocumentSha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(res.body.signers[1]).toMatchObject({ status: 'signed', signedByName: expect.any(String) });
    expect(res.body.evidence.map((e: { event: string }) => e.event)).toEqual(expect.arrayContaining(
      ['created', 'link_created', 'link_sent', 'verification_failed', 'verification_locked', 'verified', 'viewed', 'signed', 'completed']));
    const signedEvidence = res.body.evidence.find((e: { event: string; identificationMethod: string }) => e.event === 'signed' && e.identificationMethod === 'id_document_last4');
    expect(signedEvidence).toMatchObject({ documentSha256: docSha, acceptedText: acceptance });
    const download = await call('GET', `/v1/documents/${res.body.signedDocumentId}/download`, { token: admin });
    const bytes = new Uint8Array(await (await fetch(download.body.url)).arrayBuffer());
    expect(sha(bytes)).toBe(res.body.signedDocumentSha256);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
    const file = (await call('GET', `/v1/hiring-files/${fileId}`, { token: admin })).body;
    expect(file.steps.find((s: { id: string }) => s.id === 'contract').state).toBe('done');
    expect(file.contracts[0]).toMatchObject({ documentId: res.body.signedDocumentId });
    expect(file.signatures).toEqual([expect.objectContaining({ id: sigId, status: 'signed', signed: 2, total: 2 })]);
    const copy = await pub('GET', process.env.TEST_SIGN_TOKEN!, '/document');
    expect(copy.body).toMatchObject({ signed: true, sha256: res.body.signedDocumentSha256 });
    expect((await call('GET', '/v1/signature-requests?awaitingRole=ett', { token: admin })).body.data.map((r: { id: string }) => r.id)).not.toContain(sigId);
  });
});

describe('CPD: contacto del cliente con enlace', () => {
  let cpdId: string;
  let clientSigner: string;
  let cpdDoc: { id: string; storagePath: string };

  it('pendiente de firma en el expediente; enlace caducado', async () => {
    // El CPD se firma solo sobre el documento de tipo CPD (F6), no sobre el CPD previo ni otros.
    const other = await upload('request', requestId, 'request_pre_cpd', 'CPD previo ficticio.pdf');
    const wrong = await call('POST', '/v1/signature-requests', {
      token: admin, body: { documentId: other.id, kind: 'cpd', signers: [{ role: 'client', clientContactId: CONTACT }] } });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.message).toContain('Contrato de puesta a disposición');
    cpdDoc = await upload('request', requestId, 'request_cpd', 'CPD ficticio.pdf');
    const res = await call('POST', '/v1/signature-requests', {
      token: admin, body: { documentId: cpdDoc.id, kind: 'cpd', signers: [{ role: 'client', clientContactId: CONTACT }, { role: 'ett' }] } });
    expect(res.status).toBe(201);
    cpdId = res.body.id;
    clientSigner = res.body.signers[0].id;
    expect(res.body.warnings).toEqual([]);
    // Si un expediente empieza fuera del periodo de la petición, avisa.
    await call('PATCH', `/v1/hiring-files/${fileId}`, { token: admin, body: { startDate: day(100) } });
    const warned = await call('GET', `/v1/signature-requests/${cpdId}`, { token: admin });
    expect(warned.body.warnings).toEqual([expect.stringContaining('Persona Ficticia Firma')]);
    await call('PATCH', `/v1/hiring-files/${fileId}`, { token: admin, body: { startDate: day(20) } });
    const file = (await call('GET', `/v1/hiring-files/${fileId}`, { token: admin })).body;
    expect(file.steps.find((s: { id: string }) => s.id === 'cpd').issues.map((i: { code: string }) => i.code)).toContain('cpd_signature_pending');
    const link = await call('POST', `/v1/signature-signers/${clientSigner}/link`, { token: admin });
    expect(link.body.whatsappUrl).toMatch(/wa\.me\/34600000998/);
    await adminSql`update public.signature_signers set token_expires_at = now() - interval '1 minute' where id = ${clientSigner}`;
    const expired = await pub('GET', token(link.body.url));
    expect(expired.status).toBe(410);
    expect(expired.body.error.code).toBe('enlace_caducado');
  });

  it('si el fichero cambia después de pedir la firma, no se firma y queda en las evidencias', async () => {
    const link = await call('POST', `/v1/signature-signers/${clientSigner}/link`, { token: admin });
    const t = token(link.body.url);
    expect((await pub('POST', t, '/verify', { code: CONTACT_DOC.slice(-4) })).status).toBe(200);
    const view = await pub('GET', t);
    await pub('GET', t, '/document');
    // Alguien sustituye el fichero en Storage.
    const replaced = await fetch(`${process.env.STORAGE_URL}/object/documents/${cpdDoc.storagePath}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/pdf', 'x-upsert': 'true' },
      body: await pdf('Otro contenido ficticio'),
    });
    expect(replaced.ok).toBe(true);
    const res = await pub('POST', t, '/sign', { acceptedText: view.body.acceptanceText, documentSha256: view.body.documentSha256 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('documento_cambiado');
    const detail = await call('GET', `/v1/signature-requests/${cpdId}`, { token: admin });
    expect(detail.body.evidence.map((e: { event: string }) => e.event)).toContain('document_mismatch');
    expect(detail.body.status).toBe('pending');
  });

  it('anular deja sin valor los enlaces', async () => {
    const link = await call('POST', `/v1/signature-signers/${clientSigner}/link`, { token: admin });
    const res = await call('POST', `/v1/signature-requests/${cpdId}/cancel`, { token: admin, body: { reason: 'Documento sustituido' } });
    expect(res.body).toMatchObject({ status: 'cancelled', cancelReason: 'Documento sustituido' });
    expect((await pub('GET', token(link.body.url))).status).toBe(404);
    const file = (await call('GET', `/v1/hiring-files/${fileId}`, { token: admin })).body;
    expect(file.steps.find((s: { id: string }) => s.id === 'cpd').issues.map((i: { code: string }) => i.code)).toContain('cpd_not_signed');
  });

  it('otra ETT no ve las solicitudes', async () => {
    const adminB = await tokenFor(USER.adminB);
    expect((await call('GET', `/v1/signature-requests/${sigId}`, { token: adminB })).status).toBe(404);
  });
});
