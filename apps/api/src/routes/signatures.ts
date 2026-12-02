// Firma electrónica simple en la app (fase 7; db/migrations/20261127000100_signatures.sql). Pieza común para el contrato
// del trabajador y el CPD del cliente.
//
// Con sesión (`signatures`): crear la solicitud (la API calcula el SHA-256 del PDF), generar y anotar el envío de los
// enlaces, firmar en nombre de la ETT (`signatures.sign_ett`) y anular.
// Sin sesión (`publicSignatures`, /v1/public/signatures/{token}): el trabajador o el contacto del cliente confirma los 4
// últimos caracteres de su documento, ve el PDF y firma o rechaza. El token es la credencial: solo se guarda su hash y
// las operaciones son funciones de la base de datos que lo reciben.
//
// Al firmar el último, se genera la copia con la hoja de evidencias (lib/signature-pdf.ts) y se guarda como documento.
// La API no envía nada: devuelve el enlace y el texto para WhatsApp (sin datos personales: pasa por Meta).

import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { type AppEnv, withTenant } from '../lib/context.js';
import type { Sql, Tx } from '../lib/db.js';
import { ApiError, forbidden, notFound } from '../lib/errors.js';
import {
  IdParams,
  Timestamp,
  bearerSecurity,
  createRouter,
  errorResponses,
  jsonBody,
  jsonContent,
  listOf,
} from '../lib/openapi.js';
import { type SignatureEvidenceSheet, sha256, simpleProvider } from '../lib/signature-pdf.js';
import { DOWNLOAD_URL_TTL_SECONDS, type Storage, requireStorage } from '../lib/storage.js';

const tags = ['Firma'];
const MANAGE = 'signatures.manage';
const SIGN_ETT = 'signatures.sign_ett';
const MAX_ATTEMPTS = 5;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
/** IP (tras Caddy, la primera de X-Forwarded-For) y navegador, para las evidencias. */
function clientInfo(c: Context<AppEnv>) {
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  let ip = forwarded || c.req.header('x-real-ip') || null;
  if (!ip) {
    const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming;
    ip = incoming?.socket?.remoteAddress ?? null;
  }
  return { ip, userAgent: c.req.header('user-agent')?.slice(0, 500) ?? null };
}
/** El PDF se puede abrir y tiene páginas (si no, la hoja de evidencias fallaría al final, con todos ya firmados). */
async function readablePdf(bytes: Uint8Array) {
  try {
    return (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount() > 0;
  } catch {
    return false;
  }
}
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

/** Transacción sin usuario para las rutas públicas: solo llama a funciones que reciben el hash del token. */
async function withPublic<T>(sql: Sql, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const result = await sql.begin(async (tx) => {
    await tx`set local role authenticated`;
    await tx`select set_config('request.jwt.claims', '{"role":"authenticated"}', true)`;
    await tx`set local statement_timeout = '15s'`;
    return fn(tx);
  });
  return result as T;
}

/** Cuando firma el último: copia con la hoja de evidencias, guardada como documento junto al original. */
async function finalize(tx: Tx, storage: Storage, tenantId: string, requestId: string) {
  const [row] = await tx<{ sheet: (SignatureEvidenceSheet & { storagePath: string; entityType: string; entityId: string; documentName: string }) | null }[]>`
    select private.signature_sheet(${tenantId}, ${requestId}) as sheet
  `;
  const sheet = row?.sheet;
  if (!sheet) return;
  const original = await storage.download(sheet.storagePath);
  if (sha256(original) !== sheet.originalSha256) {
    throw new ApiError(409, 'documento_cambiado', 'El documento ha cambiado desde que se pidió la firma: anula la solicitud y crea otra');
  }
  const pdf = await simpleProvider.finalize(original, { ...sheet, completedAt: new Date().toISOString() });
  const path = `${tenantId}/${sheet.entityType}/${sheet.entityId}/${randomUUID()}.pdf`;
  await storage.upload(path, pdf, 'application/pdf');
  const name = `${sheet.documentName.replace(/\.pdf$/i, '')} (firmado).pdf`;
  await tx`select private.signature_complete(${tenantId}, ${requestId}, ${path}, ${name}, ${pdf.byteLength}, ${sha256(pdf)})`;
}

// ---------------------------------------------------------------------------
// Esquemas
// ---------------------------------------------------------------------------
const Kind = z.enum(['employment_contract', 'cpd', 'other']).openapi({ description: 'Contrato de trabajo, CPD u otro documento' });
const Status = z.enum(['pending', 'signed', 'rejected', 'expired', 'cancelled']);
const Role = z.enum(['worker', 'client', 'ett']).openapi({ description: 'Persona trabajadora, contacto del cliente o la ETT' });
const Channel = z.enum(['whatsapp', 'email', 'sms', 'copy', 'other']);

const SignerSchema = z
  .object({
    id: z.guid(),
    position: z.number().int(),
    role: Role,
    name: z.string(),
    candidateId: z.guid().nullable(),
    clientContactId: z.guid().nullable(),
    status: z.enum(['pending', 'signed', 'rejected']),
    linkActive: z.boolean().openapi({ description: 'Tiene un enlace sin usar, sin caducar y sin bloquear' }),
    linkExpiresAt: Timestamp.nullable(),
    verified: z.boolean().openapi({ description: 'Ha confirmado su identidad con el enlace actual' }),
    failedAttempts: z.number().int(),
    linkSentAt: Timestamp.nullable(),
    linkChannel: Channel.nullable(),
    signedAt: Timestamp.nullable(),
    signedByName: z.string().nullable().openapi({ description: 'Usuario que firmó en nombre de la ETT' }),
    rejectedAt: Timestamp.nullable(),
    rejectReason: z.string().nullable(),
  })
  .openapi('SignatureSigner');

const EvidenceSchema = z
  .object({
    id: z.string(),
    event: z.string(),
    occurredAt: Timestamp,
    signerId: z.guid().nullable(),
    actorName: z.string().nullable(),
    ip: z.string().nullable(),
    userAgent: z.string().nullable(),
    documentSha256: z.string().nullable(),
    identificationMethod: z.string().nullable(),
    acceptedText: z.string().nullable(),
    channel: z.string().nullable(),
    details: z.record(z.string(), z.unknown()),
  })
  .openapi('SignatureEvidence');

const SignatureRequestSchema = z
  .object({
    id: z.guid(),
    requestId: z.guid(),
    requestCode: z.string(),
    hiringFileId: z.guid().nullable(),
    employmentContractId: z.guid().nullable(),
    kind: Kind,
    title: z.string(),
    documentId: z.guid(),
    documentName: z.string(),
    documentSha256: z.string(),
    acceptanceText: z.string(),
    ordered: z.boolean(),
    provider: z.string(),
    status: Status,
    expiresAt: Timestamp,
    createdAt: Timestamp,
    createdByName: z.string().nullable(),
    completedAt: Timestamp.nullable(),
    signedDocumentId: z.guid().nullable(),
    signedDocumentSha256: z.string().nullable(),
    cancelledAt: Timestamp.nullable(),
    cancelReason: z.string().nullable(),
    signers: z.array(SignerSchema),
    evidence: z.array(EvidenceSchema).optional().openapi({ description: 'Solo en GET /v1/signature-requests/{id}' }),
    warnings: z.array(z.string()).openapi({ description: 'Avisos (CPD: periodo de la petición que no cubre el inicio de algún expediente o ya pasado)' }),
  })
  .openapi('SignatureRequest');
type SignatureRequestOut = z.infer<typeof SignatureRequestSchema>;

const CreateBody = z
  .strictObject({
    documentId: z.guid().openapi({ description: 'PDF del expediente (contrato) o de la petición (CPD)' }),
    kind: Kind,
    employmentContractId: z.guid().optional().openapi({ description: 'Contrato del expediente: cuenta como firmado al completarse' }),
    title: z.string().trim().min(3).max(200).optional(),
    ordered: z.boolean().optional(),
    signers: z.array(z.discriminatedUnion('role', [
      z.strictObject({ role: z.literal('worker') }),
      z.strictObject({ role: z.literal('client'), clientContactId: z.guid() }),
      z.strictObject({ role: z.literal('ett') }),
    ])).min(1).max(5),
  })
  .openapi('SignatureRequestCreate');

const LinkSchema = z
  .object({
    url: z.string().openapi({ description: 'Enlace de un solo uso: <web>/firmar/<token>. El token solo se devuelve aquí' }),
    expiresAt: Timestamp,
    message: z.string().openapi({ description: 'Saludo y enlace, sin datos personales' }),
    whatsappUrl: z.string().nullable().openapi({ description: 'https://wa.me/<teléfono>?text=…; null sin teléfono' }),
  })
  .openapi('SignatureLink');

const SignBody = z
  .strictObject({
    acceptedText: z.string().min(1).max(2000).openapi({ description: 'Exactamente acceptanceText' }),
    documentSha256: z.string().regex(/^[0-9a-f]{64}$/).openapi({ description: 'Huella del documento que se ha enseñado' }),
  })
  .openapi('SignatureSign');

const ListQuery = z.object({
  requestId: z.guid().optional(),
  hiringFileId: z.guid().optional(),
  employmentContractId: z.guid().optional(),
  status: Status.optional(),
  kind: Kind.optional(),
  awaitingRole: Role.optional().openapi({ description: 'Pendientes en las que le toca firmar a ese papel (bandeja de la ETT: ett)' }),
});

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------
async function loadRequests(tx: Tx, tenantId: string, where: unknown, withEvidence: boolean): Promise<SignatureRequestOut[]> {
  const ids = await tx<{ id: string }[]>`select s.id from public.signature_requests s where s.tenant_id = ${tenantId} and ${where as never}`;
  for (const { id } of ids) await tx`select private.signature_expire_if_due(${tenantId}, ${id})`;
  if (!ids.length) return [];
  const rows = await tx<(Omit<SignatureRequestOut, 'signers' | 'evidence'>)[]>`
    select s.id, s.request_id, q.code as request_code, s.hiring_file_id, s.employment_contract_id, s.kind, s.title, s.document_id,
           d.name as document_name, s.document_sha256, s.acceptance_text, s.ordered, s.provider, s.status, s.expires_at, s.created_at,
           p.full_name as created_by_name, s.completed_at, s.signed_document_id, s.signed_document_sha256, s.cancelled_at, s.cancel_reason
    from public.signature_requests s
    join public.requests q on q.tenant_id = s.tenant_id and q.id = s.request_id
    join public.documents d on d.tenant_id = s.tenant_id and d.id = s.document_id
    left join public.profiles p on p.id = s.created_by
    where s.tenant_id = ${tenantId} and s.id in ${tx(ids.map((x) => x.id))}
    order by s.created_at desc
  `;
  const signers = await tx<(SignatureRequestOut['signers'][number] & { signatureRequestId: string })[]>`
    select g.id, g.signature_request_id, g.position, g.role, g.signer_name as name, g.candidate_id, g.client_contact_id, g.status,
           (g.token_hash is not null and g.token_expires_at > now()) as link_active,
           case when g.token_hash is not null then g.token_expires_at end as link_expires_at,
           (g.token_hash is not null and g.token_verified_at is not null) as verified, g.failed_attempts, g.link_sent_at,
           g.link_channel, g.signed_at, p.full_name as signed_by_name, g.rejected_at, g.reject_reason
    from public.signature_signers g left join public.profiles p on p.id = g.signed_by
    where g.tenant_id = ${tenantId} and g.signature_request_id in ${tx(ids.map((x) => x.id))}
    order by g.position
  `;
  const evidence = withEvidence
    ? await tx<(z.infer<typeof EvidenceSchema> & { signatureRequestId: string })[]>`
        select e.id::text, e.signature_request_id, e.event, e.occurred_at, e.signer_id, p.full_name as actor_name, e.ip, e.user_agent,
               e.document_sha256, e.identification_method, e.accepted_text, e.channel, e.details
        from public.signature_evidence e left join public.profiles p on p.id = e.actor_user_id
        where e.tenant_id = ${tenantId} and e.signature_request_id in ${tx(ids.map((x) => x.id))}
        order by e.id
      `
    : [];
  // CPD: el periodo de la petición tiene que cubrir el inicio de sus expedientes (F6).
  const periods = await tx<{ id: string; startDate: string | null; endDate: string | null; outside: string[] | null }[]>`
    select s.id, to_char(q.start_date, 'YYYY-MM-DD') as start_date, to_char(q.end_date, 'YYYY-MM-DD') as end_date,
           (select array_agg(trim(c.first_name || ' ' || coalesce(c.last_name, '')) || ' (' || to_char(f.start_date, 'DD/MM/YYYY') || ')')
            from public.hiring_files f join public.candidates c on c.tenant_id = f.tenant_id and c.id = f.candidate_id
            where f.tenant_id = s.tenant_id and f.request_id = s.request_id and f.status = 'open' and f.start_date is not null
              and (f.start_date < q.start_date or f.start_date > q.end_date)) as outside
    from public.signature_requests s join public.requests q on q.tenant_id = s.tenant_id and q.id = s.request_id
    where s.tenant_id = ${tenantId} and s.kind = 'cpd' and s.id in ${tx(ids.map((x) => x.id))}
  `;
  const fmt = (iso: string) => iso.split('-').reverse().join('/');
  const warningsOf = (r: { id: string; status: string }) => {
    const p = periods.find((x) => x.id === r.id);
    if (!p || r.status !== 'pending') return [];
    const out: string[] = [];
    if (p.endDate && p.endDate < new Date().toISOString().slice(0, 10)) out.push(`El periodo de la petición terminó el ${fmt(p.endDate)}`);
    if (p.outside?.length) out.push(`El periodo de la petición no cubre el inicio de: ${p.outside.join(', ')}`);
    return out;
  };
  return rows.map((r) => ({
    ...r,
    warnings: warningsOf(r),
    signers: signers.filter((g) => g.signatureRequestId === r.id).map(({ signatureRequestId: _, ...g }) => g),
    ...(withEvidence ? { evidence: evidence.filter((e) => e.signatureRequestId === r.id).map(({ signatureRequestId: _, ...e }) => e) } : {}),
  }));
}

async function loadOne(tx: Tx, tenantId: string, id: string) {
  const [r] = await loadRequests(tx, tenantId, tx`s.id = ${id}`, true);
  if (!r) throw notFound('La solicitud de firma no existe o no tienes acceso');
  return r;
}

const Ok = { 200: jsonContent(SignatureRequestSchema, 'Solicitud de firma'), ...errorResponses(400, 401, 403, 404, 409, 422, 503) };

// ---------------------------------------------------------------------------
// Rutas con sesión
// ---------------------------------------------------------------------------
export const signatures = createRouter()
  .openapi(
    createRoute({
      method: 'post',
      path: '/signature-requests',
      tags,
      summary: 'Pedir la firma de un documento',
      description:
        `Requiere \`${MANAGE}\`. El documento es un PDF del expediente (contrato; firmantes: \`worker\`, \`ett\`) o de la ` +
        'petición (CPD; \`client\`, \`ett\`). La API calcula su SHA-256, que ya no cambia. Con `ordered`, firman en el orden ' +
        'de `signers`. Una sola solicitud pendiente por contrato y por CPD (409). El trabajador necesita DNI/NIE y el contacto ' +
        'del cliente su documento (para identificarse); la ETT, el representante en Mi ETT.',
      security: bearerSecurity,
      request: { body: jsonBody(CreateBody) },
      responses: { 201: jsonContent(SignatureRequestSchema, 'Solicitud de firma'), ...errorResponses(400, 401, 403, 404, 409, 422, 503) },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const storage = requireStorage(c.get('storage'));
      const info = clientInfo(c);
      const out = await withTenant(c, { permission: MANAGE }, async (tx, ctx) => {
        const [doc] = await tx<{ entityType: string; entityId: string; storagePath: string; mimeType: string; name: string }[]>`
          select entity_type, entity_id, storage_path, mime_type, name from public.documents
          where tenant_id = ${ctx.tenantId} and id = ${body.documentId} and deleted_at is null
        `;
        if (!doc) throw notFound('El documento no existe o no tienes acceso');
        if (doc.mimeType !== 'application/pdf') throw new ApiError(422, 'validacion', 'Solo se firman documentos PDF');
        let requestId: string;
        let file: { id: string; candidateId: string; candidateName: string; hint: string | null } | null = null;
        if (doc.entityType === 'hiring_file') {
          const [f] = await tx<{ id: string; requestId: string; candidateId: string; candidateName: string; hint: string | null }[]>`
            select f.id, f.request_id, f.candidate_id, trim(c.first_name || ' ' || coalesce(c.last_name, '')) as candidate_name,
                   c.id_document_hint as hint
            from public.hiring_files f join public.candidates c on c.tenant_id = f.tenant_id and c.id = f.candidate_id
            where f.tenant_id = ${ctx.tenantId} and f.id = ${doc.entityId}
          `;
          if (!f) throw notFound('El expediente no existe o no tienes acceso');
          requestId = f.requestId;
          file = f;
        } else if (doc.entityType === 'request') {
          requestId = doc.entityId;
        } else {
          throw new ApiError(422, 'validacion', 'Se firman documentos de un expediente o de una petición');
        }
        if (body.kind === 'employment_contract' && !file) {
          throw new ApiError(422, 'validacion', 'El contrato es un documento del expediente');
        }
        if (body.kind === 'cpd' && file) throw new ApiError(422, 'validacion', 'El CPD es un documento de la petición');
        const [req] = await tx<{ code: string; clientId: string; repName: string | null }[]>`
          select q.code, q.client_id, lp.legal_rep_name as rep_name
          from public.requests q left join public.company_legal_profiles lp on lp.tenant_id = q.tenant_id and lp.company_id = q.company_id
          where q.tenant_id = ${ctx.tenantId} and q.id = ${requestId}
        `;
        if (!req) throw notFound('La petición no existe o no tienes acceso');

        // Firmantes
        const roles = body.signers.map((s) => s.role);
        if (new Set(roles.filter((r) => r !== 'client')).size !== roles.filter((r) => r !== 'client').length) {
          throw new ApiError(422, 'validacion', 'El trabajador y la ETT firman una sola vez');
        }
        const signers: { role: string; candidateId: string | null; clientContactId: string | null; name: string }[] = [];
        for (const s of body.signers) {
          if (s.role === 'worker') {
            if (!file) throw new ApiError(422, 'validacion', 'El trabajador firma documentos de su expediente');
            if (!file.hint) throw new ApiError(422, 'validacion', 'La persona no tiene DNI o NIE para identificarse al firmar');
            signers.push({ role: 'worker', candidateId: file.candidateId, clientContactId: null, name: file.candidateName });
          } else if (s.role === 'client') {
            const [ct] = await tx<{ name: string; documentNumber: string | null }[]>`
              select name, document_number from public.client_contacts
              where tenant_id = ${ctx.tenantId} and id = ${s.clientContactId} and client_id = ${req.clientId} and deleted_at is null
            `;
            if (!ct) throw new ApiError(422, 'validacion', 'El contacto tiene que ser del cliente de la petición');
            if (!ct.documentNumber || ct.documentNumber.replace(/[^0-9A-Za-z]/g, '').length < 4) {
              throw new ApiError(422, 'validacion', `${ct.name} no tiene documento en su ficha de contacto para identificarse al firmar`);
            }
            signers.push({ role: 'client', candidateId: null, clientContactId: s.clientContactId, name: ct.name });
          } else {
            if (!req.repName) throw new ApiError(422, 'validacion', 'Falta el representante legal de la ETT en Mi ETT (firma en su nombre)');
            signers.push({ role: 'ett', candidateId: null, clientContactId: null, name: req.repName });
          }
        }

        const bytes = await storage.download(doc.storagePath);
        if (!(await readablePdf(bytes))) {
          throw new ApiError(422, 'validacion', 'El documento no es un PDF que se pueda leer (o no tiene páginas): súbelo de nuevo',
            [{ path: 'documentId', message: 'PDF no válido' }]);
        }
        const hash = sha256(bytes);
        const title = body.title ?? (body.kind === 'employment_contract' ? `Contrato de trabajo (${req.code})`
          : body.kind === 'cpd' ? `Contrato de puesta a disposición (${req.code})` : doc.name.replace(/\.pdf$/i, ''));
        const acceptanceText = `He leído el documento «${title}» (huella SHA-256 ${hash}) y lo firmo electrónicamente.`;
        const [expires] = await tx<{ at: string }[]>`
          select now() + make_interval(days => signature_request_days) as at from public.tenants where id = ${ctx.tenantId}
        `;
        const [created] = await tx<{ id: string }[]>`
          insert into public.signature_requests ${tx({
            tenantId: ctx.tenantId, requestId, hiringFileId: file?.id ?? null, employmentContractId: body.employmentContractId ?? null,
            kind: body.kind, title, documentId: body.documentId, documentSha256: hash, acceptanceText, ordered: body.ordered ?? false,
            expiresAt: expires!.at,
          })} returning id
        `;
        let position = 1;
        for (const s of signers) {
          await tx`
            insert into public.signature_signers ${tx({
              tenantId: ctx.tenantId, signatureRequestId: created!.id, position: position++, role: s.role, candidateId: s.candidateId,
              clientContactId: s.clientContactId, signerName: s.name,
            })}
          `;
        }
        await tx`select private.signature_log(${created!.id}, null, 'created', ${info.ip}, ${info.userAgent}, null, ${tx.json({ documentSha256: hash })})`;
        return loadOne(tx, ctx.tenantId, created!.id);
      });
      return c.json(out, 201);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/signature-requests',
      tags,
      summary: 'Listar solicitudes de firma',
      description: 'De una petición, un expediente o un contrato; sin evidencias. Lo ve quien ve la petición o sus expedientes.',
      security: bearerSecurity,
      request: { query: ListQuery },
      responses: { 200: jsonContent(listOf(SignatureRequestSchema), 'Solicitudes'), ...errorResponses(400, 401, 403) },
    }),
    async (c) => {
      const q = c.req.valid('query');
      const data = await withTenant(c, {}, async (tx, ctx) => {
        const conds = [tx`true`];
        if (q.requestId) conds.push(tx`s.request_id = ${q.requestId}`);
        if (q.hiringFileId) conds.push(tx`s.hiring_file_id = ${q.hiringFileId}`);
        if (q.employmentContractId) conds.push(tx`s.employment_contract_id = ${q.employmentContractId}`);
        if (q.status) conds.push(tx`s.status = ${q.status}`);
        if (q.kind) conds.push(tx`s.kind = ${q.kind}`);
        if (q.awaitingRole) {
          conds.push(tx`s.status = 'pending' and exists (
            select 1 from public.signature_signers g
            where g.signature_request_id = s.id and g.role = ${q.awaitingRole} and g.status = 'pending'
              and (not s.ordered or not exists (select 1 from public.signature_signers h
                                                where h.signature_request_id = s.id and h.position < g.position and h.status <> 'signed')))`);
        }
        return loadRequests(tx, ctx.tenantId, conds.reduce((a, b) => tx`${a} and ${b}`), false);
      });
      return c.json({ data }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/signature-requests/{id}',
      tags,
      summary: 'Ver una solicitud de firma con sus evidencias',
      security: bearerSecurity,
      request: { params: IdParams },
      responses: { 200: jsonContent(SignatureRequestSchema, 'Solicitud de firma'), ...errorResponses(400, 401, 403, 404) },
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const out = await withTenant(c, {}, (tx, ctx) => loadOne(tx, ctx.tenantId, id));
      return c.json(out, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/signature-requests/{id}/cancel',
      tags,
      summary: 'Anular una solicitud de firma',
      description: `Requiere \`${MANAGE}\`. Con el motivo; los enlaces dejan de valer. Queda en las evidencias.`,
      security: bearerSecurity,
      request: { params: IdParams, body: jsonBody(z.strictObject({ reason: z.string().trim().min(3).max(250) })) },
      responses: Ok,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const { reason } = c.req.valid('json');
      const info = clientInfo(c);
      const out = await withTenant(c, { permission: MANAGE }, async (tx, ctx) => {
        await loadOne(tx, ctx.tenantId, id);
        await tx`select private.signature_log(${id}, null, 'cancelled', ${info.ip}, ${info.userAgent}, null, ${tx.json({ reason })})`;
        return loadOne(tx, ctx.tenantId, id);
      });
      return c.json(out, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/signature-signers/{id}/link',
      tags,
      summary: 'Generar el enlace de firma de un firmante',
      description:
        `Requiere \`${MANAGE}\`. Para el trabajador o el contacto del cliente. Invalida el anterior (y desbloquea si se ` +
        'agotaron los intentos). El token solo se devuelve aquí. La API no envía nada: `message` y `whatsappUrl` para que la ' +
        'web abra WhatsApp; después, `POST …/sent` con el canal.',
      security: bearerSecurity,
      request: { params: IdParams },
      responses: { 200: jsonContent(LinkSchema, 'Enlace'), ...errorResponses(400, 401, 403, 404, 409, 422) },
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const info = clientInfo(c);
      const base = c.get('signatureUrlBase');
      const out = await withTenant(c, { permission: MANAGE }, async (tx, ctx) => {
        const token = newToken();
        const [{ expiresAt }] = await tx<{ expiresAt: string }[]>`
          select private.signature_new_link(${id}, ${hashToken(token)}, ${info.ip}, ${info.userAgent}) as expires_at
        ` as unknown as [{ expiresAt: string }];
        const [s] = await tx<{ phone: string | null; ettName: string }[]>`
          select coalesce(c.phone, cc.mobile, cc.phone) as phone, coalesce(lp.trade_name, co.name) as ett_name
          from public.signature_signers g
          join public.signature_requests r on r.tenant_id = g.tenant_id and r.id = g.signature_request_id
          join public.requests q on q.tenant_id = r.tenant_id and q.id = r.request_id
          join public.companies co on co.tenant_id = q.tenant_id and co.id = q.company_id
          left join public.company_legal_profiles lp on lp.tenant_id = q.tenant_id and lp.company_id = q.company_id
          left join public.candidates c on c.tenant_id = g.tenant_id and c.id = g.candidate_id
          left join public.client_contacts cc on cc.tenant_id = g.tenant_id and cc.id = g.client_contact_id
          where g.tenant_id = ${ctx.tenantId} and g.id = ${id}
        `;
        const url = `${base}${token}`;
        const message = `Hola. ${s!.ettName} te ha enviado un documento para firmar: ${url}`;
        let digits = s!.phone?.replace(/\D/g, '') ?? '';
        if (digits.length === 9) digits = `34${digits}`;
        return { url, expiresAt, message, whatsappUrl: digits.length >= 10 ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null };
      });
      return c.json(out, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/signature-signers/{id}/sent',
      tags,
      summary: 'Anotar que se ha enviado el enlace',
      description: `Requiere \`${MANAGE}\`. Cuándo pulsó la ETT «enviar» y por qué canal (queda en las evidencias).`,
      security: bearerSecurity,
      request: { params: IdParams, body: jsonBody(z.strictObject({ channel: Channel })) },
      responses: Ok,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const { channel } = c.req.valid('json');
      const info = clientInfo(c);
      const out = await withTenant(c, { permission: MANAGE }, async (tx, ctx) => {
        const [g] = await tx<{ signatureRequestId: string }[]>`
          select signature_request_id from public.signature_signers where tenant_id = ${ctx.tenantId} and id = ${id}
        `;
        if (!g) throw notFound('El firmante no existe o no tienes acceso');
        await tx`select private.signature_log(${g.signatureRequestId}, ${id}, 'link_sent', ${info.ip}, ${info.userAgent}, ${channel})`;
        return loadOne(tx, ctx.tenantId, g.signatureRequestId);
      });
      return c.json(out, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/signature-signers/{id}/sign',
      tags,
      summary: 'Firmar en nombre de la ETT',
      description:
        `Requiere \`${SIGN_ETT}\`. Solo firmantes \`ett\`, con la sesión. \`acceptedText\` = \`acceptanceText\`; ` +
        '`documentSha256`, la huella del documento enseñado. 409 `documento_cambiado` si el fichero ya no es el mismo; 409 ' +
        '`firma_fuera_de_orden` si faltan firmas anteriores. Si es la última, se genera la copia firmada.',
      security: bearerSecurity,
      request: { params: IdParams, body: jsonBody(SignBody) },
      responses: Ok,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const storage = requireStorage(c.get('storage'));
      const info = clientInfo(c);
      const out = await withTenant(c, {}, async (tx, ctx) => {
        if (!ctx.isSuperadmin && !ctx.permissions.has(SIGN_ETT)) throw forbidden(`No tienes permiso para firmar en nombre de la ETT (${SIGN_ETT})`);
        const [g] = await tx<{ signatureRequestId: string; storagePath: string; documentSha256: string }[]>`
          select g.signature_request_id, d.storage_path, r.document_sha256
          from public.signature_signers g
          join public.signature_requests r on r.tenant_id = g.tenant_id and r.id = g.signature_request_id
          join public.documents d on d.tenant_id = r.tenant_id and d.id = r.document_id
          where g.tenant_id = ${ctx.tenantId} and g.id = ${id}
        `;
        if (!g) throw notFound('El firmante no existe o no tienes acceso');
        if (sha256(await storage.download(g.storagePath)) !== g.documentSha256) {
          throw new ApiError(409, 'documento_cambiado', 'El documento ha cambiado desde que se pidió la firma: anula la solicitud y crea otra');
        }
        const [{ result }] = await tx<{ result: { complete: boolean } }[]>`
          select private.signature_session_sign(${id}, ${body.acceptedText}, ${body.documentSha256}, ${info.ip}, ${info.userAgent}) as result
        ` as unknown as [{ result: { complete: boolean } }];
        if (result.complete) await finalize(tx, storage, ctx.tenantId, g.signatureRequestId);
        return loadOne(tx, ctx.tenantId, g.signatureRequestId);
      });
      return c.json(out, 200);
    },
  );

// ---------------------------------------------------------------------------
// Rutas públicas (sin sesión)
// ---------------------------------------------------------------------------
const TokenParams = z.object({ token: z.string().max(200).openapi({ param: { name: 'token', in: 'path' } }) });
const PublicSchema = z
  .object({
    status: Status,
    kind: Kind,
    title: z.string(),
    ettName: z.string(),
    signerName: z.string(),
    signerRole: Role,
    signerStatus: z.enum(['pending', 'signed', 'rejected']),
    requiresVerification: z.boolean(),
    verified: z.boolean(),
    attemptsLeft: z.number().int(),
    expiresAt: Timestamp.nullable(),
    canSign: z.boolean().openapi({ description: 'Pendiente, verificado o no, y sin firmas anteriores por hacer' }),
    waitingFor: z.string().nullable().openapi({ description: 'Quién tiene que firmar antes (si el orden importa)' }),
    used: z.boolean().openapi({ description: 'Ya firmó o rechazó con este enlace: solo sirve para ver y descargar' }),
    documentViewed: z.boolean().openapi({ description: 'En esta sesión ya se ha abierto el documento (hace falta para firmar)' }),
    sessionExpiresAt: Timestamp.nullable().openapi({ description: 'Caducidad de la sesión de este navegador (cabecera X-Signature-Session)' }),
    signedDocumentAvailable: z.boolean().openapi({ description: 'Completa: GET …/document da la copia firmada' }),
    summary: z.object({
      clientName: z.string(), positionName: z.string(), startDate: z.string().nullable(), endDate: z.string().nullable(),
    }).openapi({ description: 'Resumen de lo que ya sale en el documento: empresa usuaria, puesto y fechas' }),
    acceptanceText: z.string(),
    documentSha256: z.string(),
  })
  .openapi('PublicSignature');
type PublicOut = z.infer<typeof PublicSchema>;

interface PublicContext {
  tenantId: string; requestId: string; signerId: string; role: 'worker' | 'client' | 'ett'; signerName: string;
  signerStatus: 'pending' | 'signed' | 'rejected'; status: PublicOut['status']; kind: PublicOut['kind']; title: string;
  documentSha256: string; acceptanceText: string; tokenExpiresAt: string | null; verified: boolean; failedAttempts: number;
  storagePath: string; documentName: string; ettName: string; waitingFor: string | null; pendingSigners: string | null; used: boolean; viewed?: boolean; sessionExpiresAt?: string | null;
  signedStoragePath: string | null; signedDocumentName: string | null; signedDocumentSha256: string | null;
  summary: PublicOut['summary'];
}

/** Token de sesión del navegador que se identificó (cabecera X-Signature-Session). */
const SESSION_HEADER = 'x-signature-session';
const sessionOf = (c: Context<AppEnv>) => {
  const v = c.req.header(SESSION_HEADER)?.trim();
  return v && /^[A-Za-z0-9_-]{20,100}$/.test(v) ? hashToken(v) : null;
};
const SESSION_MINUTES = 30;

async function publicContext(tx: Tx, token: string, session: string | null, opts: { allowExpired?: boolean } = {}): Promise<PublicContext> {
  const [row] = await tx<{ ctx: PublicContext | null; s: { valid: boolean; viewed: boolean; expiresAt: string | null } | null }[]>`
    select private.signature_public_context(${hashToken(token)}) as ctx,
           private.signature_public_session(${hashToken(token)}, ${session ?? ''}) as s
  `;
  const ctx = row?.ctx;
  if (ctx) {
    // Identificado solo en el navegador que tiene la sesión (F3); el enlace por sí solo no basta.
    ctx.verified = row!.s?.valid ?? false;
    ctx.viewed = row!.s?.viewed ?? false;
    ctx.sessionExpiresAt = row!.s?.valid ? row!.s.expiresAt : null;
  }
  if (!ctx) {
    throw new ApiError(404, 'enlace_no_valido', 'Este enlace ya no es válido: puede que ya se haya usado, que se haya enviado otro o que se haya bloqueado');
  }
  if (!opts.allowExpired && ctx.status === 'pending' && ctx.tokenExpiresAt && ctx.tokenExpiresAt < new Date().toISOString()) {
    throw new ApiError(410, 'enlace_caducado', 'Este enlace ha caducado: pide a la empresa que te envíe otro');
  }
  return ctx;
}
function presentPublic(ctx: PublicContext): PublicOut {
  return {
    status: ctx.status, kind: ctx.kind, title: ctx.title, ettName: ctx.ettName, signerName: ctx.signerName, signerRole: ctx.role,
    signerStatus: ctx.signerStatus, requiresVerification: true, verified: ctx.verified, attemptsLeft: MAX_ATTEMPTS - ctx.failedAttempts,
    expiresAt: ctx.tokenExpiresAt, canSign: ctx.status === 'pending' && ctx.signerStatus === 'pending' && !ctx.used && !ctx.waitingFor,
    waitingFor: ctx.waitingFor, acceptanceText: ctx.acceptanceText, documentSha256: ctx.documentSha256, used: ctx.used,
    signedDocumentAvailable: ctx.status === 'signed' && ctx.signedStoragePath !== null, summary: ctx.summary,
    documentViewed: ctx.viewed ?? false, sessionExpiresAt: ctx.sessionExpiresAt ?? null,
  };
}
const requireOpen = (ctx: PublicContext) => {
  if (ctx.status !== 'pending') {
    const text = { signed: 'ya está firmado', rejected: 'se ha rechazado', expired: 'ha caducado', cancelled: 'se ha anulado' }[ctx.status as Exclude<PublicOut['status'], 'pending'>];
    throw new ApiError(409, 'conflicto', `Este documento ${text}`);
  }
};
const requireVerified = (ctx: PublicContext) => {
  if (!ctx.verified) {
    throw new ApiError(409, 'conflicto', 'Confirma tu identidad en este navegador con los 4 últimos caracteres de tu documento');
  }
};
const publicErrors = errorResponses(400, 404, 409, 410, 422, 423, 503);

export const publicSignatures = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/public/signatures/{token}',
      tags,
      summary: 'Firma con enlace: resumen',
      description: 'Sin sesión. Solo el nombre del firmante y lo que ya sale en el documento.',
      request: { params: TokenParams },
      responses: { 200: jsonContent(PublicSchema, 'Firma'), ...publicErrors },
    }),
    async (c) => {
      const { token } = c.req.valid('param');
      const session = sessionOf(c);
      const out = await withPublic(c.get('sql'), async (tx) => presentPublic(await publicContext(tx, token, session)));
      return c.json(out, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/public/signatures/{token}/verify',
      tags,
      summary: 'Firma con enlace: confirmar la identidad',
      description:
        `Los 4 últimos caracteres del DNI/NIE (o del documento del contacto). ${MAX_ATTEMPTS} intentos: 422 ` +
        '`verificacion_fallida` con los que quedan; al último, 423 `enlace_bloqueado` (hay que pedir otro enlace).',
      request: { params: TokenParams, body: jsonBody(z.object({ code: z.string().max(50) })) },
      responses: {
        200: jsonContent(z.object({
          verified: z.boolean(), attemptsLeft: z.number().int(),
          sessionToken: z.string().openapi({ description: 'Se manda en la cabecera X-Signature-Session para ver, firmar y rechazar (30 min)' }),
          sessionExpiresAt: Timestamp,
        }).openapi('PublicSignatureSession'), 'Verificado'),
        ...publicErrors,
      },
    }),
    async (c) => {
      const { token } = c.req.valid('param');
      const session = sessionOf(c);
      const { code } = c.req.valid('json');
      const info = clientInfo(c);
      if (!/^[0-9A-Za-z]{4}$/.test(code.replace(/[\s.-]/g, ''))) {
        throw new ApiError(422, 'validacion', 'Escribe los 4 últimos caracteres de tu documento (números o letras)', [{ path: 'code', message: '4 caracteres' }]);
      }
      const newSession = newToken();
      const result = await withPublic(c.get('sql'), async (tx) => {
        const ctx = await publicContext(tx, token, session);
        requireOpen(ctx);
        const [row] = await tx<{ r: { result: string; attemptsLeft: number; sessionExpiresAt?: string } }[]>`
          select private.signature_public_verify(${hashToken(token)}, ${code}, ${info.ip}, ${info.userAgent}, ${MAX_ATTEMPTS}) as r
        `;
        if (row!.r.result === 'ok') {
          const [ses] = await tx<{ at: string }[]>`
            select private.signature_public_start_session(${hashToken(token)}, ${hashToken(newSession)}, ${SESSION_MINUTES}) as at
          `;
          row!.r.sessionExpiresAt = ses!.at;
        }
        return row!.r;
      });
      if (result.result === 'locked') {
        throw new ApiError(423, 'enlace_bloqueado', 'Demasiados intentos: el enlace se ha bloqueado. Pide a la empresa que te envíe otro');
      }
      if (result.result === 'failed') {
        throw new ApiError(422, 'verificacion_fallida',
          `Los caracteres no coinciden. Te ${result.attemptsLeft === 1 ? 'queda 1 intento' : `quedan ${result.attemptsLeft} intentos`}`);
      }
      if (result.result !== 'ok') throw new ApiError(404, 'enlace_no_valido', 'Este enlace ya no es válido');
      return c.json({ verified: true, attemptsLeft: result.attemptsLeft, sessionToken: newSession, sessionExpiresAt: result.sessionExpiresAt! }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/public/signatures/{token}/document',
      tags,
      summary: 'Firma con enlace: ver el documento (o la copia firmada)',
      description:
        'Tras confirmar la identidad. Antes de firmar, el documento a firmar (queda en las evidencias como «visto»). Después ' +
        'de firmar, con el mismo enlace y mientras no caduque: la copia firmada si ya han firmado todos (`signed: true`); si ' +
        'no, 409. URL firmada de 5 minutos para verlo en línea (`url`) y otra para descargarlo (`downloadUrl`): para ' +
        'renovarlas, se vuelve a llamar. Hace falta la cabecera `X-Signature-Session` (la da /verify).',
      request: { params: TokenParams },
      responses: {
        200: jsonContent(z.object({
          url: z.string().openapi({ description: 'Para verlo en línea (sin descargar). Caduca: se pide otra volviendo a llamar' }),
          downloadUrl: z.string().openapi({ description: 'Para descargarlo' }),
          sha256: z.string(), expiresIn: z.number().int(), signed: z.boolean(),
        }).openapi('PublicSignatureDocument'), 'Documento'),
        ...publicErrors,
      },
    }),
    async (c) => {
      const { token } = c.req.valid('param');
      const session = sessionOf(c);
      const storage = requireStorage(c.get('storage'));
      const info = clientInfo(c);
      const out = await withPublic(c.get('sql'), async (tx) => {
        const ctx = await publicContext(tx, token, session);
        requireVerified(ctx);
        if (ctx.used) {
          if (ctx.status !== 'signed' || !ctx.signedStoragePath) {
            throw new ApiError(409, 'conflicto', ctx.status === 'pending'
              ? `La copia firmada estará cuando firme ${ctx.pendingSigners ?? 'el resto'}` : 'No hay copia firmada');
          }
          return { url: await storage.signedDownloadUrl(ctx.signedStoragePath),
            downloadUrl: await storage.signedDownloadUrl(ctx.signedStoragePath, ctx.signedDocumentName ?? 'documento firmado.pdf'),
            sha256: ctx.signedDocumentSha256!, expiresIn: DOWNLOAD_URL_TTL_SECONDS, signed: true };
        }
        requireOpen(ctx);
        await tx`select private.signature_public_event(${hashToken(token)}, ${session}, 'viewed', ${info.ip}, ${info.userAgent}, ${ctx.documentSha256})`;
        return { url: await storage.signedDownloadUrl(ctx.storagePath), downloadUrl: await storage.signedDownloadUrl(ctx.storagePath, ctx.documentName),
          sha256: ctx.documentSha256, expiresIn: DOWNLOAD_URL_TTL_SECONDS, signed: false };
      });
      return c.json(out, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/public/signatures/{token}/sign',
      tags,
      summary: 'Firma con enlace: firmar',
      description:
        'Tras confirmar la identidad. `acceptedText` = `acceptanceText`; `documentSha256` = la huella del documento visto. ' +
        '409 `documento_cambiado` si no coincide o el fichero ha cambiado; 409 `firma_fuera_de_orden`. El enlace queda usado.',
      request: { params: TokenParams, body: jsonBody(SignBody) },
      responses: { 200: jsonContent(PublicSchema, 'Firmado'), ...publicErrors },
    }),
    async (c) => {
      const { token } = c.req.valid('param');
      const session = sessionOf(c);
      const body = c.req.valid('json');
      const storage = requireStorage(c.get('storage'));
      const sql = c.get('sql');
      const info = clientInfo(c);
      const before = await withPublic(sql, async (tx) => {
        const ctx = await publicContext(tx, token, session);
        requireOpen(ctx);
        requireVerified(ctx);
        if (!ctx.viewed) throw new ApiError(409, 'conflicto', 'Abre el documento antes de firmarlo');
        return ctx;
      });
      const current = sha256(await storage.download(before.storagePath));
      if (current !== before.documentSha256 || body.documentSha256 !== before.documentSha256) {
        await withPublic(sql, (tx) => tx`
          select private.signature_public_event(${hashToken(token)}, ${session}, 'document_mismatch', ${info.ip}, ${info.userAgent}, ${current})
        `);
        throw new ApiError(409, 'documento_cambiado', 'El documento no es el que se envió a firmar. Avisa a la empresa');
      }
      const out = await withPublic(sql, async (tx) => {
        const [row] = await tx<{ r: { complete: boolean } }[]>`
          select private.signature_public_decide(${hashToken(token)}, ${session}, true, ${body.acceptedText}, ${body.documentSha256}, null,
                                                 ${info.ip}, ${info.userAgent}) as r
        `;
        if (row!.r.complete) await finalize(tx, storage, before.tenantId, before.requestId);
        const after = await publicContext(tx, token, session, { allowExpired: true });
        return presentPublic(after);
      });
      return c.json(out, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/public/signatures/{token}/reject',
      tags,
      summary: 'Firma con enlace: rechazar',
      description: 'Tras confirmar la identidad, con el motivo. La solicitud queda rechazada y el enlace usado.',
      request: { params: TokenParams, body: jsonBody(z.object({ reason: z.string().max(2000) })) },
      responses: { 200: jsonContent(PublicSchema, 'Rechazado'), ...publicErrors },
    }),
    async (c) => {
      const { token } = c.req.valid('param');
      const session = sessionOf(c);
      const reason = c.req.valid('json').reason.trim();
      if (reason.length < 3 || reason.length > 500) {
        throw new ApiError(422, 'validacion', reason.length < 3 ? 'Cuéntanos brevemente por qué no lo firmas (al menos 3 letras)'
          : 'El motivo es demasiado largo (máximo 500 caracteres)', [{ path: 'reason', message: 'Entre 3 y 500 caracteres' }]);
      }
      const info = clientInfo(c);
      const out = await withPublic(c.get('sql'), async (tx) => {
        const ctx = await publicContext(tx, token, session);
        requireOpen(ctx);
        requireVerified(ctx);
        await tx`
          select private.signature_public_decide(${hashToken(token)}, ${session}, false, null, ${ctx.documentSha256}, ${reason}, ${info.ip}, ${info.userAgent})
        `;
        return presentPublic(await publicContext(tx, token, session, { allowExpired: true }));
      });
      return c.json(out, 200);
    },
  );
