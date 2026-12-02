// Copia firmada: el PDF original con una hoja final de evidencias (firma electrónica simple, sin proveedor externo).
//
// SignatureProvider es el punto para conectar más adelante un proveedor de firma avanzada (preguntas 2 y 3,
// aplazadas): recibiría el original y las evidencias y devolvería el PDF firmado con su sello.

import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { MUTED, PAGE, Writer, pdfSafe } from './quote-pdf.js';

export const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export interface SignedBy {
  role: 'worker' | 'client' | 'ett';
  name: string;
  signedAt: string;
  method: 'id_document_last4' | 'session';
  ip: string | null;
  userAgent: string | null;
  acceptedText: string;
  channel: string | null;
  actorName: string | null;
}

export interface SignatureEvidenceSheet {
  requestId: string;
  title: string;
  kind: string;
  ettName: string;
  originalSha256: string;
  createdAt: string;
  completedAt: string;
  signers: SignedBy[];
}

export interface SignatureProvider {
  readonly name: string;
  /** PDF firmado a partir del original y las evidencias. */
  finalize(original: Uint8Array, sheet: SignatureEvidenceSheet): Promise<Uint8Array>;
}

const ROLES = { worker: 'Persona trabajadora', client: 'Empresa usuaria', ett: 'Empresa de trabajo temporal' } as const;
const METHODS = {
  id_document_last4: 'Enlace de un solo uso y confirmación de los 4 últimos caracteres del documento de identidad',
  session: 'Sesión de usuario en TramitNOW',
} as const;
const CHANNELS: Record<string, string> = {
  whatsapp: 'WhatsApp', email: 'Correo electrónico', sms: 'SMS', copy: 'Enlace copiado', other: 'Otro',
};
const madrid = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'medium' }) + ' (hora de Madrid)';

/** Firma simple: añade la hoja de evidencias al final del documento. */
export const simpleProvider: SignatureProvider = {
  name: 'simple',
  async finalize(original, sheet) {
    const doc = await PDFDocument.load(original);
    doc.setProducer('TramitNOW (firma electrónica simple)');
    const w = new Writer(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));
    w.text('Hoja de evidencias de la firma electrónica', { size: 15, bold: true });
    w.text('Firma electrónica simple (art. 3.10 del Reglamento eIDAS y Ley 6/2020). Esta hoja forma parte del documento.',
      { size: 9, color: MUTED, gap: 8 });
    const field = (label: string, value: string) => {
      w.text(label, { size: 8.5, color: MUTED });
      w.text(value, { size: 10, gap: 3 });
    };
    field('Documento', sheet.title);
    field('Emitido por', sheet.ettName);
    field('Huella SHA-256 del documento original (sin esta hoja)', sheet.originalSha256);
    field('Solicitud de firma', `${sheet.requestId} · creada el ${madrid(sheet.createdAt)} · completada el ${madrid(sheet.completedAt)}`);
    sheet.signers.forEach((s, i) => {
      w.ensure(150);
      w.y -= 8;
      w.text(`${i + 1}. ${ROLES[s.role]}: ${s.name}`, { size: 11, bold: true, gap: 2 });
      field('Fecha y hora de la firma (servidor)', madrid(s.signedAt));
      field('Identificación', METHODS[s.method] + (s.actorName ? ` (${s.actorName})` : ''));
      if (s.channel) field('Canal de envío del enlace', CHANNELS[s.channel] ?? s.channel);
      field('Dirección IP y navegador', [s.ip ?? 'no consta', s.userAgent ?? 'no consta'].join(' · '));
      field('Texto aceptado', s.acceptedText);
    });
    w.y -= 6;
    w.text(pdfSafe('Las evidencias completas (vistas, intentos y envíos) se conservan en TramitNOW junto a la solicitud.'),
      { size: 8.5, color: MUTED, width: PAGE.width - 2 * PAGE.margin });
    return doc.save();
  },
};
