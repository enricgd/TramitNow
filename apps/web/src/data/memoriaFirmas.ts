// Firma simple de ejemplo (fase 7, firma-backend.md): solicitudes de firma del contrato y del CPD en varios estados, con
// sus evidencias, y la página pública navegable con tokens de ejemplo (/firmar/demo-…). Datos inventados.
import type { Repositories } from './repositorios';
import { ApiError, type PublicSignature, type SignatureEvidence, type SignatureRequest, type SignatureSigner } from './tipos';
import { delay, newId, page } from './memoriaBase';
import { conFirmasDemo, contratoFirmadoDemo, contratoSinFirmarDemo, expedientesDemo, peticionesDemoCargadas } from './memoriaExpedientes';
import { cpdFirmadoDemo, memoryRequestRepositories } from './memoriaPeticiones';
import { documentoDemo } from './memoriaEmpresas';
import { contactoDemo } from '../views/personasDemo';

const YO = 'Usuario Demo';
const ETT = 'ETT Global Servicios Temporales, S.L.';
const INTENTOS = 5;
const ahora = () => new Date().toISOString();
const hoy = () => ahora().slice(0, 10);
const enDias = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const huella = () => Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
const aceptacion = (titulo: string) => `He leído el documento «${titulo}» y lo acepto.`;

/** Lo que la API guarda y no devuelve: el token del enlace y el documento con el que se verifica. */
type Firmante = SignatureSigner & { token?: string | null; dni?: string | null; telefono?: string | null };
type Registro = Omit<SignatureRequest, 'signers' | 'evidence'> & {
  signers: Firmante[];
  evidence: SignatureEvidence[];
  resumen: { clientName: string | null; positionName: string | null; startDate: string | null; endDate: string | null };
};

function firmante(position: number, role: SignatureSigner['role'], name: string, extra: Partial<Firmante> = {}): Firmante {
  return {
    id: newId(), position, role, name, candidateId: null, clientContactId: null, status: 'pending', linkActive: false, linkExpiresAt: null, verified: false,
    failedAttempts: 0, linkSentAt: null, linkChannel: null, signedAt: null, signedByName: null, rejectedAt: null, rejectReason: null, ...extra,
  };
}
const ev = (r: Registro, event: string, at: string, s: Firmante | null, extra: Partial<SignatureEvidence> = {}) =>
  r.evidence.push({
    id: newId(), event, occurredAt: at, signerId: s?.id ?? null, actorName: s?.role === 'ett' ? YO : s?.name ?? YO, ip: s ? '192.0.2.10' : null,
    userAgent: s ? 'Navegador de ejemplo (demo)' : null, documentSha256: r.documentSha256, identificationMethod: null, acceptedText: null, channel: null, details: {}, ...extra,
  });
function conEnlace(r: Registro, s: Firmante, token: string, dias = 7, at = ahora()) {
  Object.assign(s, { token, linkActive: true, linkExpiresAt: enDias(dias), verified: false, failedAttempts: 0 });
  ev(r, 'link_created', at, null);
}
function enviado(r: Registro, s: Firmante, canal: Firmante['linkChannel'], at: string) {
  Object.assign(s, { linkSentAt: at, linkChannel: canal });
  ev(r, 'link_sent', at, null, { channel: canal });
}
function firma(r: Registro, s: Firmante, at: string) {
  Object.assign(s, { status: 'signed', signedAt: at, linkActive: false, token: null, verified: true, signedByName: s.role === 'ett' ? YO : null });
  ev(r, 'signed', at, s, { identificationMethod: s.role === 'ett' ? 'session' : 'id_last4', acceptedText: r.acceptanceText });
}

let estado: Promise<Registro[]> | undefined;
async function crear(): Promise<Registro[]> {
  const exps = await expedientesDemo();
  // Las peticiones que ya cargó la demo de expedientes (sin volver a pedirlas: cada llamada tiene su retraso)
  const cargadas = await peticionesDemoCargadas();
  const pet = async (code: string) => cargadas.get(code) ?? null;
  const contrato = async (nombre: string, preparar: (r: Registro, persona: Firmante, ett: Firmante) => void, firmado = false): Promise<Registro> => {
    const e = exps.find((x) => x.nombre === nombre)!;
    // La firma es de un contrato registrado en el expediente: el firmado que ya tiene o uno sin firmar
    const contratoId = firmado ? e.contratos.find((c) => c.signedAt)?.id ?? null : await contratoSinFirmarDemo(e.id);
    const p = await pet(e.requestCode);
    const c = contactoDemo(nombre) as { dni?: string; telefono?: string } | null;
    const titulo = `Contrato de trabajo · ${e.requestCode}`;
    const r: Registro = {
      id: newId(), requestId: e.requestId, requestCode: e.requestCode, hiringFileId: e.id, employmentContractId: contratoId, kind: 'employment_contract',
      title: titulo, documentId: `demo-contrato-${newId()}`, documentName: `Contrato_${e.requestCode}.pdf`, documentSha256: huella(), acceptanceText: aceptacion(titulo),
      ordered: true, provider: 'simple', status: 'pending', expiresAt: enDias(28), createdAt: enDias(-2), createdByName: 'Ane Uriarte', completedAt: null,
      signedDocumentId: null, signedDocumentSha256: null, cancelledAt: null, cancelReason: null, evidence: [],
      resumen: { clientName: p?.clientName ?? null, positionName: p?.positionName ?? null, startDate: e.inicio ?? p?.startDate ?? null, endDate: p?.endDate ?? null },
      signers: [firmante(1, 'worker', nombre, { dni: c?.dni ?? null, telefono: c?.telefono ?? null }), firmante(2, 'ett', 'Representante de la ETT')],
    };
    ev(r, 'created', r.createdAt, null);
    preparar(r, r.signers[0], r.signers[1]);
    return r;
  };
  const completar = (r: Registro, at: string) => Object.assign(r, { status: 'signed', completedAt: at, signedDocumentId: `demo-firmado-${newId()}`, signedDocumentSha256: huella() });
  const lista: Registro[] = [
    // Enviada por WhatsApp, sin firmar: la del enlace /firmar/demo (página pública navegable)
    await contrato('Laura Morales San Sebastián', (r, p) => { conEnlace(r, p, 'demo', 7, enDias(-2)); enviado(r, p, 'whatsapp', enDias(-1)); }),
    // La persona ya firmó: falta la ETT (sale en «Pendientes de tu firma»)
    await contrato('Unai García Zabaleta', (r, p) => { conEnlace(r, p, `t-${newId()}`, 7, enDias(-3)); enviado(r, p, 'whatsapp', enDias(-2)); firma(r, p, enDias(-1)); }),
    // Rechazada por la persona, con motivo
    await contrato('Iker Agirrebeitia Mendia', (r, p) => {
      conEnlace(r, p, `t-${newId()}`, 7, enDias(-3)); enviado(r, p, 'copy', enDias(-2));
      Object.assign(p, { status: 'rejected', rejectedAt: enDias(-1), rejectReason: 'La fecha de inicio no es la que me dijeron', linkActive: false, token: null });
      ev(r, 'rejected', enDias(-1), p, { details: { reason: p.rejectReason } });
      r.status = 'rejected';
    }),
    // Firmada por los dos, con la copia y sus evidencias
    await contrato('Jon Ander Etxebarria Bilbao', (r, p, e) => {
      conEnlace(r, p, `t-${newId()}`, 7, enDias(-3)); enviado(r, p, 'whatsapp', enDias(-10)); ev(r, 'viewed', enDias(-9), p); ev(r, 'verified', enDias(-9), p, { identificationMethod: 'id_last4' });
      firma(r, p, enDias(-9)); firma(r, e, enDias(-8)); completar(r, enDias(-8)); ev(r, 'completed', enDias(-8), null);
    }, true),
    // Anulada
    await contrato('Hugo Martín Vera', (r) => { Object.assign(r, { status: 'cancelled', cancelledAt: enDias(-1), cancelReason: 'Cambia la fecha de inicio: se envía otra' }); ev(r, 'cancelled', enDias(-1), null); }, true),
    // Enlaces de ejemplo para los estados de la página pública
    await contrato('Noa Serra Pons', (r, p) => { conEnlace(r, p, 'demo-caducado', -1); }, true),
    await contrato('Iván Molina Prat', (r, p) => { conEnlace(r, p, 'demo-bloqueado'); Object.assign(p, { failedAttempts: INTENTOS, linkActive: false }); ev(r, 'verification_locked', enDias(-1), p); }, true),
  ];
  // CPD de PET-2026-0050: firmado por la ETT, pendiente del cliente (con enlace, hasta que tenga cuenta)
  const p50 = await pet('PET-2026-0050');
  if (p50) {
    const titulo = `CPD · ${p50.code}`;
    const r: Registro = {
      id: newId(), requestId: p50.id, requestCode: p50.code, hiringFileId: null, employmentContractId: null, kind: 'cpd', title: titulo, documentId: `demo-cpd-${newId()}`,
      documentName: `CPD_${p50.code}.pdf`, documentSha256: huella(), acceptanceText: aceptacion(titulo), ordered: true, provider: 'simple', status: 'pending', expiresAt: enDias(29),
      createdAt: enDias(-1), createdByName: 'Jon Ibarra', completedAt: null, signedDocumentId: null, signedDocumentSha256: null, cancelledAt: null, cancelReason: null, evidence: [],
      resumen: { clientName: p50.clientName, positionName: p50.positionName, startDate: p50.startDate, endDate: p50.endDate },
      signers: [firmante(1, 'ett', 'Representante de la ETT'), firmante(2, 'client', p50.clientSignerContactName ?? 'Contacto del cliente', { clientContactId: p50.clientSignerContactId, dni: '00000202X' })],
    };
    ev(r, 'created', r.createdAt, null);
    firma(r, r.signers[0], enDias(-1));
    conEnlace(r, r.signers[1], 'demo-cliente');
    lista.push(r);
  }
  return lista;
}
const datos = () => (estado ??= crear());

const vista = (r: Registro, conEvidencias = false): SignatureRequest => {
  const { resumen: _r, signers, evidence, ...x } = r;
  return { ...x, signers: signers.map(({ token: _t, dni: _d, telefono: _tel, ...s }) => s), ...(conEvidencias ? { evidence } : {}) };
};
/** Con `ordered`, firma quien va primero sin firmar. */
const anteriorPendiente = (r: Registro, s: Firmante) => (r.ordered ? r.signers.find((x) => x.position < s.position && x.status !== 'signed') : undefined);

async function completarSiToca(r: Registro) {
  if (!r.signers.every((s) => s.status === 'signed')) return;
  Object.assign(r, { status: 'signed', completedAt: ahora(), signedDocumentId: `demo-firmado-${newId()}`, signedDocumentSha256: huella() });
  ev(r, 'completed', ahora(), null);
  if (r.kind === 'employment_contract' && r.hiringFileId && r.employmentContractId) await contratoFirmadoDemo(r.hiringFileId, r.employmentContractId, hoy(), r.signedDocumentId!);
  if (r.kind === 'cpd') await cpdFirmadoDemo(r.requestId, hoy(), r.signedDocumentId!, `CPD_firmado_${r.requestCode}.pdf`);
}

// ---- Página pública -------------------------------------------------------------------------------------------
async function porToken(token: string) {
  const r = (await datos()).find((x) => x.signers.some((s) => s.token === token));
  const s = r?.signers.find((x) => x.token === token);
  if (!r || !s) throw new ApiError(404, 'enlace_no_valido', 'Este enlace no es válido: ya se ha usado o hay uno más nuevo. Pide uno nuevo a tu ETT.');
  if (s.linkExpiresAt && s.linkExpiresAt < ahora()) throw new ApiError(410, 'enlace_caducado', 'El enlace ha caducado. Pide uno nuevo a tu ETT.');
  if (s.failedAttempts >= INTENTOS) throw new ApiError(423, 'enlace_bloqueado', 'El enlace está bloqueado. Pide uno nuevo a tu ETT.');
  return { r, s };
}
function publica(r: Registro, s: Firmante): PublicSignature {
  const antes = anteriorPendiente(r, s);
  return {
    status: r.status, kind: r.kind, title: r.title, ettName: ETT, signerName: s.name, signerRole: s.role, signerStatus: s.status, requiresVerification: !!s.dni,
    verified: s.verified, attemptsLeft: INTENTOS - s.failedAttempts, expiresAt: s.linkExpiresAt, canSign: r.status === 'pending' && s.status === 'pending' && !antes,
    waitingFor: antes ? antes.name : null, acceptanceText: r.acceptanceText, documentSha256: r.documentSha256, summary: s.verified ? r.resumen : null,
    demoHint: s.dni && !s.verified ? s.dni.slice(-4) : null,
    used: s.status !== 'pending', signedDocumentAvailable: r.status === 'signed',
  };
}

export function memorySignatureRepositories(): Pick<Repositories, 'signatures' | 'publicSignatures'> {
  // Los expedientes de ejemplo cuentan las firmas pendientes («Contrato enviado a firmar: 1 de 2 firmas»), como la API
  conFirmasDemo(async () => (estado ? await estado : []).filter((r) => r.status === 'pending').map((r) => ({
    kind: r.kind, requestId: r.requestId, employmentContractId: r.employmentContractId, signed: r.signers.filter((s) => s.status === 'signed').length, total: r.signers.length,
  })));
  const buscar = async (id: string) => {
    const r = (await datos()).find((x) => x.id === id);
    if (!r) throw new ApiError(404, 'no_encontrado', 'La solicitud de firma no existe');
    return r;
  };
  const firmantePorId = async (signerId: string) => {
    const r = (await datos()).find((x) => x.signers.some((s) => s.id === signerId));
    if (!r) throw new ApiError(404, 'no_encontrado', 'No existe el firmante');
    return { r, s: r.signers.find((x) => x.id === signerId)! };
  };
  return {
    signatures: {
      async list(q = {}) {
        const lista = (await datos())
          .filter((r) => (!q.hiringFileId || r.hiringFileId === q.hiringFileId) && (!q.requestId || r.requestId === q.requestId) && (!q.kind || r.kind === q.kind) &&
            (!q.status || r.status === q.status) && (!q.employmentContractId || r.employmentContractId === q.employmentContractId))
          .filter((r) => !q.awaitingRole || (r.status === 'pending' && r.signers.find((s) => s.status !== 'signed')?.role === q.awaitingRole))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((r) => vista(r));
        return page(lista, q);
      },
      async get(id) {
        return delay(vista(await buscar(id), true));
      },
      async create(d) {
        const lista = await datos();
        const exps = await expedientesDemo();
        const peticiones = memoryRequestRepositories().requests;
        // Como la API: el documento dice de qué es (del expediente o de la petición)
        const doc = documentoDemo(d.documentId);
        const e = exps.find((x) => x.contratos.some((c) => c.id === d.employmentContractId)) ?? exps.find((x) => doc?.entityType === 'hiring_file' && x.id === doc.entityId);
        const requestId = e?.requestId ?? (doc?.entityType === 'request' ? doc.entityId : undefined);
        if (!requestId) throw new ApiError(422, 'validacion', 'El documento tiene que ser del expediente o de la petición');
        if (lista.some((r) => r.status === 'pending' && r.kind === d.kind && (d.kind === 'employment_contract' ? r.employmentContractId === d.employmentContractId : r.requestId === requestId))) {
          throw new ApiError(409, 'conflicto', 'Ya hay una solicitud de firma pendiente: anúlala antes de crear otra');
        }
        if (d.signers.some((x) => x.role === 'worker') && !e) throw new ApiError(422, 'validacion', 'La persona solo firma documentos de su expediente');
        const p = await peticiones.get(requestId);
        const titulo = d.title ?? (d.kind === 'cpd' ? `CPD · ${p.code}` : `Contrato de trabajo · ${p.code}`);
        const persona = e ? (contactoDemo(e.nombre) as { dni?: string; telefono?: string } | null) : null;
        const r: Registro = {
          id: newId(), requestId, requestCode: p.code, hiringFileId: e?.id ?? null, employmentContractId: d.employmentContractId ?? null, kind: d.kind, title: titulo,
          documentId: d.documentId, documentName: `${titulo}.pdf`, documentSha256: huella(), acceptanceText: aceptacion(titulo), ordered: d.ordered ?? true, provider: 'simple',
          status: 'pending', expiresAt: enDias(30), createdAt: ahora(), createdByName: YO, completedAt: null, signedDocumentId: null, signedDocumentSha256: null,
          cancelledAt: null, cancelReason: null, evidence: [],
          resumen: { clientName: p.clientName, positionName: p.positionName, startDate: p.startDate, endDate: p.endDate },
          signers: d.signers.map((x, i) =>
            x.role === 'worker' ? firmante(i + 1, 'worker', e!.nombre, { dni: persona?.dni ?? null, telefono: persona?.telefono ?? null })
              : x.role === 'client' ? firmante(i + 1, 'client', p.clientSignerContactName ?? 'Contacto del cliente', { clientContactId: x.clientContactId, dni: '00000202X' })
                : firmante(i + 1, 'ett', 'Representante de la ETT')),
        };
        ev(r, 'created', r.createdAt, null);
        lista.push(r);
        return delay(vista(r));
      },
      async cancel(id, reason) {
        const r = await buscar(id);
        if (r.status !== 'pending') throw new ApiError(409, 'conflicto', 'Solo se anula una solicitud pendiente');
        if (!reason?.trim()) throw new ApiError(400, 'validacion', 'Indica el motivo');
        Object.assign(r, { status: 'cancelled', cancelledAt: ahora(), cancelReason: reason.trim() });
        r.signers.forEach((s) => Object.assign(s, { token: null, linkActive: false }));
        ev(r, 'cancelled', ahora(), null, { details: { reason } });
        return delay(vista(r));
      },
      async link(signerId) {
        const { r, s } = await firmantePorId(signerId);
        if (s.role === 'ett' || r.status !== 'pending' || s.status !== 'pending') throw new ApiError(409, 'conflicto', 'Este firmante no tiene nada pendiente');
        // En la demo, el enlace nuevo sigue siendo navegable
        conEnlace(r, s, `demo-${s.id.slice(-8)}`);
        const url = `${window.location.origin}/firmar/${s.token}`;
        const message = `Hola, ${s.name.split(' ')[0]}. Tienes un documento para firmar: ${url}`;
        const tel = s.telefono?.replace(/[^0-9]/g, '');
        return delay({ url, expiresAt: s.linkExpiresAt!, message, whatsappUrl: tel ? `https://wa.me/${tel}?text=${encodeURIComponent(message)}` : null });
      },
      async markSent(signerId, channel) {
        const { r, s } = await firmantePorId(signerId);
        enviado(r, s, channel, ahora());
        return delay(vista(r));
      },
      async signEtt(signerId, d) {
        const { r, s } = await firmantePorId(signerId);
        if (s.role !== 'ett' || s.status !== 'pending' || r.status !== 'pending') throw new ApiError(409, 'conflicto', 'No hay nada que firmar');
        const antes = anteriorPendiente(r, s);
        if (antes) throw new ApiError(409, 'firma_fuera_de_orden', `Antes tiene que firmar ${antes.name}`);
        if (d.acceptedText !== r.acceptanceText || d.documentSha256 !== r.documentSha256) throw new ApiError(409, 'documento_cambiado', 'El documento ha cambiado: vuelve a abrirlo antes de firmar');
        firma(r, s, ahora());
        await completarSiToca(r);
        return delay(vista(r));
      },
    },
    publicSignatures: {
      async get(token) {
        const { r, s } = await porToken(token);
        if (!s.verified) ev(r, 'viewed', ahora(), s);
        return delay(publica(r, s), 0);
      },
      async verify(token, code) {
        const { r, s } = await porToken(token);
        if ((s.dni ?? '').slice(-4).toUpperCase() === code.trim().toUpperCase()) {
          s.verified = true;
          ev(r, 'verified', ahora(), s, { identificationMethod: 'id_last4' });
          return delay({ verified: true, attemptsLeft: INTENTOS - s.failedAttempts }, 0);
        }
        s.failedAttempts += 1;
        const quedan = INTENTOS - s.failedAttempts;
        if (quedan <= 0) {
          s.linkActive = false;
          ev(r, 'verification_locked', ahora(), s);
          throw new ApiError(423, 'enlace_bloqueado', 'Has agotado los intentos: el enlace queda bloqueado. Pide uno nuevo a tu ETT.');
        }
        ev(r, 'verification_failed', ahora(), s);
        throw new ApiError(422, 'verificacion_fallida', `No coincide. Te ${quedan === 1 ? 'queda 1 intento' : `quedan ${quedan} intentos`}.`);
      },
      async document(token) {
        const { r, s } = await porToken(token);
        if (!s.verified) throw new ApiError(403, 'sin_permiso', 'Primero confirma tu documento');
        return delay({ url: '', sha256: r.documentSha256, expiresIn: 300 }, 0);
      },
      async sign(token, d) {
        const { r, s } = await porToken(token);
        if (!s.verified) throw new ApiError(403, 'sin_permiso', 'Primero confirma tu documento');
        const antes = anteriorPendiente(r, s);
        if (antes) throw new ApiError(409, 'firma_fuera_de_orden', `Antes tiene que firmar ${antes.name}`);
        if (d.acceptedText !== r.acceptanceText || d.documentSha256 !== r.documentSha256) throw new ApiError(409, 'documento_cambiado', 'El documento ha cambiado. Pide un enlace nuevo a tu ETT.');
        firma(r, s, ahora());
        await completarSiToca(r);
        return delay({ ...publica(r, s), verified: true }, 0);
      },
      async reject(token, reason) {
        const { r, s } = await porToken(token);
        if (!s.verified) throw new ApiError(403, 'sin_permiso', 'Primero confirma tu documento');
        if (!reason?.trim()) throw new ApiError(400, 'validacion', 'Cuéntanos el motivo');
        Object.assign(s, { status: 'rejected', rejectedAt: ahora(), rejectReason: reason.trim(), linkActive: false, token: null });
        r.status = 'rejected';
        ev(r, 'rejected', ahora(), s, { details: { reason } });
        return delay(publica(r, s), 0);
      },
    },
  };
}
