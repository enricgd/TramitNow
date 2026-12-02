// Datos de Contratos y altas (LaboralView.jsx): expedientes de contratación (fase7-backend.md), uno por persona y plaza,
// con sus cinco pasos. Lo que se hace fuera (firma del CPD y del contrato, Contrat@, Sistema RED) se registra a mano con
// su fecha y su justificante. Qué bloquea y qué avisa lo calcula la API (en la demo, el mismo módulo).
import { useCallback, useMemo, useState } from 'react';
import {
  ApiError,
  repos,
  useData,
  type CatalogItem,
  type ContractKey,
  type DocumentEntityType,
  type EmploymentContractCreate,
  type EmploymentContractUpdate,
  type HiringFile,
  type HiringFileQuery,
  type HiringFileUpdate,
  type ServiceRequest,
  type SignatureRequest,
  type SignatureSigner,
} from '../../data';
import { useSesion } from '../../sesion';
import { mensajeError as mensajeErrorComun } from '../comun/datos';
import { EXPLICACION_BLOQUEO } from '../peticiones/mapeo';
import { PASO_API, expedienteVista, peticionLaboralVista, type ExpedienteVista } from './mapeo';

export type { ExpedienteVista };

/** Como mensajeError, con los bloqueos del art. 8 explicados en lenguaje claro. */
export function mensajeError(e: unknown) {
  if (e instanceof ApiError) {
    const explicadas = [e.code, ...(e.details?.map((d) => d.path) ?? [])].map((c) => EXPLICACION_BLOQUEO[c]).filter(Boolean);
    if (explicadas.length) return [...new Set(explicadas)].join(' ');
  }
  return mensajeErrorComun(e);
}

const ESTADO: Record<string, HiringFileQuery['state']> = { pendientes: 'pending', listos: 'ready', bloqueados: 'blocked', completos: 'complete', todos: 'all' };
/** Tipo de documento (código de la tabla maestra) de cada justificante. */
export const TIPO_JUSTIFICANTE = {
  contrato: 'hiring_contract',
  contrata: 'hiring_contrata',
  copiaBasica: 'hiring_basic_copy',
  prl: 'hiring_prl_training',
  salud: 'hiring_health_fitness',
  epi: 'hiring_ppe_delivery',
  alta: 'hiring_ss_registration',
  cpd: 'request_cpd_signed',
} as const;
type Justificante = keyof typeof TIPO_JUSTIFICANTE;

export function useLaboral() {
  const { sucursal, me } = useSesion();
  const permisos = me?.permissions ?? [];
  const branchId = sucursal ?? undefined;
  const [consulta, setConsulta] = useState<HiringFileQuery>({});
  const lista = useData((r) => r.hiringFiles.list({ ...consulta, branchId, limit: 200 }), [JSON.stringify(consulta), branchId]);
  // Todos los abiertos de la sucursal: desplegable de peticiones y vista por petición
  const todos = useData((r) => r.hiringFiles.list({ branchId, limit: 200 }), [branchId]);
  const tipos = useData((r) => r.catalogItems.list({ type: 'document_type', status: 'active', limit: 200 }).then((p) => p.data, () => [] as CatalogItem[]), []);
  // Bandeja «Pendientes de firmar»: lo que le toca firmar a quien mira (firmante de la ETT)
  const porFirmar = useData(
    (r) => r.signatures.list({ status: 'pending', awaitingRole: 'ett', limit: 100 })
      .then((p) => p.data.filter((x) => x.signers.find((f) => f.status !== 'signed')?.role === 'ett'), () => [] as SignatureRequest[]),
    [],
  );
  const claves = useData((r) => r.catalogs.contractKeys().catch(() => [] as ContractKey[]), []);

  const expedientes = useMemo(() => (lista.data?.data ?? []).map(expedienteVista), [lista.data]);
  const todosVista = useMemo(() => (todos.data?.data ?? []).map(expedienteVista), [todos.data]);

  /** Filtros de la vista → consulta al servidor. */
  const filtrar = useCallback((f: { q: string; estado: string; paso: string; peticion: string }) => {
    const peticion = todosVista.find((x) => x.petId === f.peticion);
    const siguiente: HiringFileQuery = {
      ...(f.q.trim() ? { q: f.q.trim() } : {}),
      ...(ESTADO[f.estado] ? { state: ESTADO[f.estado] } : {}),
      ...(PASO_API[f.paso] ? { missingStep: PASO_API[f.paso] } : {}),
      ...(peticion ? { requestId: peticion._requestId } : {}),
    };
    setConsulta((prev) => (JSON.stringify(prev) === JSON.stringify(siguiente) ? prev : siguiente));
  }, [todosVista]);

  const peticiones = useMemo(() => {
    const porCodigo = new Map<string, ExpedienteVista[]>();
    for (const e of todosVista) porCodigo.set(e.petId, [...(porCodigo.get(e.petId) ?? []), e]);
    return Object.fromEntries([...porCodigo].map(([code, l]) => [code, peticionLaboralVista(code, l)]));
  }, [todosVista]);

  // Detalle de una petición: sus datos (categoría, convenio, salario, CPD) y las plazas sin expediente
  const [detalle, setDetalle] = useState<{ code: string; peticion: ServiceRequest | null } | null>(null);
  const abrirPeticion = useCallback(async (code: string) => {
    const e = todosVista.find((x) => x.petId === code);
    setDetalle({ code, peticion: null });
    if (!e) return;
    const r = await repos.requests.get(e._requestId).catch(() => null);
    setDetalle((d) => (d?.code === code ? { code, peticion: r } : d));
  }, [todosVista]);
  const peticionDetalle = useMemo(
    () => (detalle ? peticionLaboralVista(detalle.code, todosVista.filter((e) => e.petId === detalle.code), detalle.peticion) : null),
    [detalle, todosVista],
  );

  const recargar = useCallback(() => { lista.reload(); todos.reload(); porFirmar.reload(); }, [lista, todos, porFirmar]);
  /** Ficha completa del expediente (contratos, PRL, alta, CPD y documentación). */
  const abrir = useCallback(async (id: string) => expedienteVista(await repos.hiringFiles.get(id)), []);
  const tras = useCallback(async (p: Promise<HiringFile>) => {
    const f = await p;
    recargar();
    return expedienteVista(f);
  }, [recargar]);

  /** Sube un justificante (al expediente o, el CPD firmado, a la petición) y devuelve su id. */
  const subir = useCallback(async (tipo: Justificante, entityType: DocumentEntityType, entityId: string, archivo: File) => {
    const codigo = TIPO_JUSTIFICANTE[tipo];
    const typeId = tipos.data?.find((t) => t.code === codigo)?.id;
    if (!typeId) throw new ApiError(422, 'validacion', 'Falta el tipo de documento en la tabla maestra');
    const doc = await repos.documents.upload({ entityType, entityId, typeId, name: archivo.name, file: archivo });
    return doc.id;
  }, [tipos.data]);

  /**
   * PRL (formación, vigilancia de la salud, EPI) o alta. `archivos`: justificantes nuevos por campo de documento
   * (p. ej. `{ prlTrainingDocumentId: File }`): se suben y se manda su id.
   */
  const guardar = useCallback(async (e: ExpedienteVista, datos: HiringFileUpdate, archivos: Partial<Record<keyof HiringFileUpdate, { tipo: Justificante; archivo: File }>> = {}) => {
    const body = { ...datos } as Record<string, unknown>;
    for (const [campo, a] of Object.entries(archivos)) if (a) body[campo] = await subir(a.tipo, 'hiring_file', e.id, a.archivo);
    return tras(repos.hiringFiles.update(e.id, body as HiringFileUpdate));
  }, [subir, tras]);

  /** Contrato nuevo (contractId null) o cambios en uno. Archivos: contrato firmado, Contrat@ y copia básica. */
  const guardarContrato = useCallback(async (
    e: ExpedienteVista,
    contractId: string | null,
    datos: EmploymentContractCreate | EmploymentContractUpdate,
    archivos: Partial<Record<'documentId' | 'contrataDocumentId' | 'basicCopyDocumentId', File | null>> = {},
  ) => {
    const tipo = { documentId: 'contrato', contrataDocumentId: 'contrata', basicCopyDocumentId: 'copiaBasica' } as const;
    const body = { ...datos } as Record<string, unknown>;
    for (const [campo, archivo] of Object.entries(archivos)) if (archivo) body[campo] = await subir(tipo[campo as keyof typeof tipo], 'hiring_file', e.id, archivo);
    return tras(contractId ? repos.hiringFiles.updateContract(contractId, body) : repos.hiringFiles.addContract(e.id, body as EmploymentContractCreate));
  }, [subir, tras]);
  const anularContrato = useCallback((contractId: string, motivo: string) => tras(repos.hiringFiles.cancelContract(contractId, motivo)), [tras]);

  /** CPD firmado por la empresa usuaria: es de la petición (vale para todos sus expedientes). */
  const registrarCpdFirmado = useCallback(async (e: ExpedienteVista, fechaFirma: string, archivo: File | null) => {
    if (!archivo) throw new ApiError(400, 'validacion', 'Adjunta el CPD firmado');
    if (!fechaFirma) throw new ApiError(400, 'validacion', 'Pon la fecha de firma');
    const documentId = await subir('cpd', 'request', e._requestId, archivo);
    await repos.requests.setCpdSigned(e._requestId, { documentId, signedAt: fechaFirma });
    recargar();
    return abrir(e.id);
  }, [subir, recargar, abrir]);

  // ---- Firma simple en la app (firma-backend.md) ----------------------------------------------------------------

  /** Solicitudes de firma del expediente: las de sus contratos y las del CPD de su petición. */
  const firmasDe = useCallback(async (e: ExpedienteVista) => {
    const [contratos, cpd] = await Promise.all([
      repos.signatures.list({ hiringFileId: e.id, kind: 'employment_contract', limit: 50 }).then((p) => p.data, () => [] as SignatureRequest[]),
      repos.signatures.list({ requestId: e._requestId, kind: 'cpd', limit: 50 }).then((p) => p.data, () => [] as SignatureRequest[]),
    ]);
    return { contrato: contratos, cpd };
  }, []);
  /** Ficha de una solicitud, con sus evidencias. */
  const evidencias = useCallback((r: SignatureRequest) => repos.signatures.get(r.id).then((x) => x.evidence ?? []), []);
  /** Documentos que se pueden mandar a firmar: los del expediente (contrato) o los de la petición (CPD). */
  // El CPD solo se firma sobre el documento generado por la app (tipo `request_cpd`): no sobre el CPD previo ni otros.
  const tipoCpd = tipos.data?.find((t) => t.code === 'request_cpd')?.id;
  const documentosParaFirmar = useCallback(async (e: ExpedienteVista, kind: 'contrato' | 'cpd') => {
    const p = await repos.documents.list(kind === 'contrato' ? { entityType: 'hiring_file', entityId: e.id, limit: 100 } : { entityType: 'request', entityId: e._requestId, limit: 100 });
    return p.data
      .filter((d) => !d.deletedAt && (kind === 'contrato' || (tipoCpd ? d.typeId === tipoCpd : d.typeName.startsWith('Contrato de puesta a disposición (CPD) para firmar'))))
      .map((d) => ({ id: d.id, nombre: d.name, tipo: d.typeName }));
  }, [tipoCpd]);
  /** Genera el CPD para firmar (mismo contenido y comprobaciones que el CPD previo) y devuelve su documento. */
  const generarCpd = useCallback((e: ExpedienteVista) => repos.requests.generateCpd(e._requestId), []);
  /** Contacto del cliente que firma los CPD de la petición (para decir a quién le llega el enlace). */
  const firmanteCpd = useCallback((e: ExpedienteVista) => repos.requests.get(e._requestId).then((p) => (p.clientSignerContactId ? p.clientSignerContactName ?? 'el contacto firmante' : null)), []);
  /**
   * Pide la firma: del contrato (la persona y después la ETT) o del CPD (la ETT y después el contacto del cliente que
   * firma los CPD). `archivo`: el PDF, si se sube ahora (si no, `documentId` de uno que ya está).
   */
  const pedirFirma = useCallback(async (e: ExpedienteVista, kind: 'contrato' | 'cpd', d: { contractId?: string; documentId?: string; archivo?: File | null }) => {
    let documentId = d.documentId;
    if (d.archivo && kind === 'contrato') documentId = await subir('contrato', 'hiring_file', e.id, d.archivo);
    if (!documentId) throw new ApiError(400, 'validacion', 'Elige o sube el PDF que hay que firmar');
    if (kind === 'contrato') {
      return repos.signatures.create({ documentId, kind: 'employment_contract', employmentContractId: d.contractId, ordered: true, signers: [{ role: 'worker' }, { role: 'ett' }] });
    }
    const pet = await repos.requests.get(e._requestId);
    if (!pet.clientSignerContactId) throw new ApiError(422, 'validacion', 'La petición no tiene contacto del cliente que firme los CPD: elígelo en «Datos del servicio»');
    return repos.signatures.create({ documentId, kind: 'cpd', ordered: true, signers: [{ role: 'ett' }, { role: 'client', clientContactId: pet.clientSignerContactId }] });
  }, [subir]);
  /**
   * Abre WhatsApp con el mensaje de la API (saludo y enlace) y anota el envío. La ventana se abre al pulsar (si no, el
   * navegador la bloquea) y aquí se le pone la dirección. Cada enlace nuevo invalida el anterior.
   */
  const enviarWhatsApp = useCallback(async (f: SignatureSigner) => {
    const ventana = window.open('about:blank', '_blank');
    try {
      const l = await repos.signatures.link(f.id);
      if (!l.whatsappUrl) throw new ApiError(422, 'validacion', 'No tiene teléfono: copia el enlace y envíalo por otro medio');
      if (ventana) ventana.location.href = l.whatsappUrl;
      else window.location.href = l.whatsappUrl;
      await repos.signatures.markSent(f.id, 'whatsapp');
    } catch (e) {
      ventana?.close();
      throw e;
    }
  }, []);
  /** Genera el enlace, lo copia y anota el envío. Si el navegador no deja copiar, devuelve el enlace para copiarlo a mano. */
  const copiarEnlace = useCallback(async (f: SignatureSigner) => {
    const l = await repos.signatures.link(f.id);
    const copiado = await navigator.clipboard.writeText(l.url).then(() => true, () => false);
    // Solo se anota el envío si se ha copiado (si no, al confirmarlo en la ventana del enlace)
    if (copiado) await repos.signatures.markSent(f.id, 'copy');
    return { url: l.url, copiado };
  }, []);
  /** Anota que se ha copiado a mano el enlace que el navegador no dejó copiar. */
  const anotarCopiado = useCallback((f: SignatureSigner) => repos.signatures.markSent(f.id, 'copy'), []);
  const anularFirma = useCallback(async (r: SignatureRequest, motivo: string) => { const x = await repos.signatures.cancel(r.id, motivo); recargar(); return x; }, [recargar]);
  /** Firma con su sesión en nombre de la ETT: con el texto de aceptación y la huella del documento que se enseña. */
  const firmarComoEtt = useCallback(async (r: SignatureRequest) => {
    const f = r.signers.find((x) => x.role === 'ett' && x.status === 'pending');
    if (!f) throw new ApiError(409, 'conflicto', 'No hay firma de la ETT pendiente');
    const x = await repos.signatures.signEtt(f.id, { acceptedText: r.acceptanceText, documentSha256: r.documentSha256 });
    recargar();
    return x;
  }, [recargar]);

  const verDocumento = useCallback(async (documentId: string) => {
    if (documentId.startsWith('demo-')) throw new ApiError(404, 'no_encontrado', 'En la demo, los justificantes de ejemplo no tienen archivo');
    const url = await repos.documents.downloadUrl(documentId);
    if (url) window.open(url, '_blank', 'noopener');
  }, []);

  const f = lista.data?.facets;
  return {
    estado: lista.error && !lista.data ? 'error' : !lista.data || !todos.data ? 'cargando' : 'listo',
    error: lista.error ? mensajeError(lista.error) : null,
    reintentar: recargar,
    expedientes,
    todos: todosVista,
    peticiones,
    filtrar,
    facetas: f ? { total: f.total, listos: f.ready, pendientes: f.pending, bloqueados: f.blocked, completos: f.complete, empiezanPronto: f.startingSoonNotReady, sinCpd: f.cpdUnsigned ?? f.missingByStep.cpd } : null,
    claves: claves.data ?? [],
    abrirPeticion,
    peticionDetalle,
    abrir,
    guardar,
    guardarContrato,
    anularContrato,
    registrarCpdFirmado,
    generarCpd,
    firmanteCpd,
    verDocumento,
    firmasDe,
    porFirmar: porFirmar.data ?? [],
    pedirFirma,
    enviarWhatsApp,
    copiarEnlace,
    anotarCopiado,
    anularFirma,
    firmarComoEtt,
    evidencias,
    documentosParaFirmar,
    puedeFirmarEtt: permisos.includes('signatures.sign_ett'),
    puedeGestionarFirmas: permisos.includes('signatures.manage'),
    // Un permiso por tipo de paso (decisión 22). El CPD firmado también pide requests.manage.
    puede: {
      documentacion: permisos.includes('hiring_files.documentation'),
      cpd: permisos.includes('hiring_files.cpd') && permisos.includes('requests.manage'),
      contrato: permisos.includes('hiring_files.contract'),
      prl: permisos.includes('hiring_files.prl'),
      alta: permisos.includes('hiring_files.ss'),
    },
  };
}
