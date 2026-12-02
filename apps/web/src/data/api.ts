// Repositorios contra apps/api. Cada petición lleva el token de la sesión de Supabase Auth.
// En desarrollo (`npm run dev:real`) Vite reenvía /v1 a la API local; en el NAS, VITE_API_URL.
import { supabase } from '../auth/session';
import { sampleNotifications, sampleSearch } from './ejemploCabecera';
import type { CatalogRepository, Repositories } from './repositorios';
import { ApiError, type DocumentUpload, type Application, type CandidateCatalogItem, type CandidateContact, type PrivacyNotice, type RequestUseCase, type ServiceRequest, type StoredDocument } from './tipos';

const BASE = import.meta.env.VITE_API_URL ?? '';

type Query = Record<string, string | number | boolean | undefined>;

async function request<T>(method: string, path: string, options: { query?: Query; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const url = new URL(BASE + '/v1' + path, window.location.origin);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  const { data } = await supabase.auth.getSession();
  const headers: Record<string, string> = {};
  if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  Object.assign(headers, options.headers);

  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  } catch {
    throw new ApiError(0, 'sin_conexion', 'No se puede conectar con el servidor');
  }

  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const error = json?.error;
    throw new ApiError(res.status, error?.code ?? 'error_interno', error?.message ?? `Error ${res.status}`, error?.details);
  }
  return json as T;
}

/** Para lo que aún no tiene ruta en apps/api: la pantalla lo muestra como «Disponible próximamente». */
const notAvailable = (): Promise<never> =>
  Promise.reject(new ApiError(501, 'no_disponible', 'Disponible próximamente: aún no está en la API'));

const get = <T>(path: string, query?: Query) => request<T>('GET', path, { query });

// Firma con enlace (F3): la identificación vale solo en el navegador que puso el código. /verify da un token de sesión
// (30 min) que se guarda en sessionStorage (se borra al cerrar la pestaña, nunca en localStorage) y se manda en la
// cabecera X-Signature-Session en las demás llamadas públicas.
const claveSesionFirma = (token: string) => `tramitnow.firma.${token}`;
const sesionFirma = (token: string): Record<string, string> => {
  try {
    const v = sessionStorage.getItem(claveSesionFirma(token));
    return v ? { 'X-Signature-Session': v } : {};
  } catch {
    return {};
  }
};
const guardarSesionFirma = (token: string, sesion: string | undefined) => {
  try {
    if (sesion) sessionStorage.setItem(claveSesionFirma(token), sesion);
  } catch {
    /* sin almacenamiento: habrá que volver a poner el código al recargar */
  }
};
const publica = (token: string) => `/public/signatures/${encodeURIComponent(token)}`;
const unwrap = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

/** Listar, ver, crear, editar y dar de baja: el patrón de las rutas de apps/api/src/lib/crud.ts. */
function crud(path: string) {
  return {
    list: (query?: object) => get<never>(path, query as Query),
    get: (id: string) => get<never>(`${path}/${id}`),
    create: (body: unknown) => request<never>('POST', path, { body }),
    update: (id: string, body: unknown) => request<never>('PATCH', `${path}/${id}`, { body }),
    remove: (id: string) => request<void>('DELETE', `${path}/${id}`),
    restore: (id: string) => request<never>('POST', `${path}/${id}/restore`),
  };
}

/** Subida de un documento en tres pasos: URL firmada, PUT directo a Storage (sin token) y registro. */
async function uploadDocument({ file, ...data }: DocumentUpload): Promise<StoredDocument> {
  const { uploadUrl, storagePath } = await request<{ uploadUrl: string; storagePath: string }>('POST', '/documents/uploads', {
    body: { entityType: data.entityType, entityId: data.entityId, fileName: file.name, mimeType: file.type, sizeBytes: file.size },
  });
  let res: Response;
  try {
    res = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
  } catch {
    throw new ApiError(0, 'sin_conexion', `No se ha podido subir ${file.name}: no se llega al almacén de ficheros`);
  }
  if (!res.ok) throw new ApiError(res.status, 'subida_fallida', `No se ha podido subir ${file.name} (error ${res.status} del almacén)`);
  return request('POST', '/documents', { body: { ...data, storagePath } });
}

function catalog<T extends { code: string; name: string }, Q extends Query>(path: string): CatalogRepository<T, Q> {
  return {
    list: (query) => get(path, query),
    get: (id) => get(`${path}/${id}`),
    create: (body) => request('POST', path, { body }),
    update: (id, body) => request('PATCH', `${path}/${id}`, { body }),
    remove: (id) => request('DELETE', `${path}/${id}`),
  };
}

export function apiRepositories(): Repositories {
  return {
    session: {
      me: () => get('/me'),
      async changeTenant(tenantId) {
        await request('POST', '/me/active-tenant', { body: { tenantId } });
        await supabase.auth.refreshSession();
      },
    },
    companies: {
      list: (query) => get('/companies', query),
      get: (id) => get(`/companies/${id}`),
      create: (body) => request('POST', '/companies', { body }),
      update: (id, body) => request('PATCH', `/companies/${id}`, { body }),
    },
    branches: {
      list: (query) => get('/branches', query),
      get: (id) => get(`/branches/${id}`),
      create: (body) => request('POST', '/branches', { body }),
      update: (id, body) => request('PATCH', `/branches/${id}`, { body }),
    },
    roles: {
      list: () => unwrap(get('/roles')),
      get: (id) => get(`/roles/${id}`),
      permissions: () => unwrap(get('/permissions')),
    },
    catalogs: {
      autonomousCommunities: () => unwrap(get('/catalogs/autonomous-communities')),
      provinces: (query) => unwrap(get('/catalogs/provinces', query)),
      municipalities: (query) => unwrap(get('/catalogs/municipalities', query)),
      municipality: (code) => get(`/catalogs/municipalities/${code}`),
      countries: (query) => unwrap(get('/catalogs/countries', query)),
      contractKeys: (query) => unwrap(get('/catalogs/contract-keys', query)),
    },
    addresses: {
      get: (id) => get(`/addresses/${id}`),
      create: (body) => request('POST', '/addresses', { body }),
      update: (id, body) => request('PATCH', `/addresses/${id}`, { body }),
      remove: (id) => request('DELETE', `/addresses/${id}`),
    },
    collectiveAgreements: catalog('/collective-agreements'),
    professionalCategories: catalog('/professional-categories'),
    contractTypes: catalog('/contract-types'),
    payrollConcepts: catalog('/payroll-concepts'),
    clients: {
      ...crud('/clients'),
      billing: (id) => get(`/clients/${id}/billing`),
      saveBilling: (id, body) => request('PUT', `/clients/${id}/billing`, { body }),
    },
    clientCenters: crud('/client-centers'),
    clientContacts: crud('/client-contacts'),
    // La API puede devolver la lista tal cual o en { data }.
    cnae: { list: (query) => get<{ data: never[] } | never[]>('/cnae', query).then((r) => (Array.isArray(r) ? r : r.data)) },
    catalogItems: {
      list: (query) => get('/catalog-items', query),
      create: (body) => request('POST', '/catalog-items', { body }),
    },
    activity: { list: (query) => get('/activity', query) },
    documents: {
      ...crud('/documents'),
      upload: uploadDocument,
      downloadUrl: (id) => get<{ url: string }>(`/documents/${id}/download`).then((r) => r.url),
      reject: (id, reason) => request('POST', `/documents/${id}/reject`, { body: { reason } }),
      renewalNotice: (id) => request('POST', `/documents/${id}/renewal-notice`),
    },
    memberships: {
      list: (query) => get('/memberships', query),
      get: (id) => get(`/memberships/${id}`),
      create: (body) => request('POST', '/memberships', { body }),
      update: (id, body) => request('PATCH', `/memberships/${id}`, { body }),
      resendInvitation: (id) => request('POST', `/memberships/${id}/resend-invitation`),
      revokeInvitation: (id) => request('DELETE', `/memberships/${id}/invitation`),
    },
    companyLegal: {
      get: (id) => get(`/companies/${id}/legal`),
      save: (id, body) => request('PUT', `/companies/${id}/legal`, { body }),
    },
    companyBilling: {
      get: (id) => get(`/companies/${id}/billing-settings`),
      save: (id, body) => request('PUT', `/companies/${id}/billing-settings`, { body }),
    },
    numberSeries: {
      list: (query) => unwrap(get('/number-series', query)),
      create: (body) => request('POST', '/number-series', { body }),
      update: (id, body) => request('PATCH', `/number-series/${id}`, { body }),
    },
    contributionAccounts: crud('/contribution-accounts'),
    billableServices: crud('/billable-services'),
    quotes: {
      list: (query) => get('/quotes', query),
      get: (id) => get(`/quotes/${id}`),
      create: (body) => request('POST', '/quotes', { body }),
      update: (id, body) => request('PATCH', `/quotes/${id}`, { body }),
      duplicate: (id) => request('POST', `/quotes/${id}/duplicate`),
      makeObsolete: (id, reason) => request('POST', `/quotes/${id}/obsolete`, { body: { reason } }),
      agreementDefaults: ({ agreementCategoryId, ...query }) => get('/quote-agreement-defaults', { ...query, agreementCategoryId: agreementCategoryId ?? undefined }),
      // Las categorías de la tabla vigente vienen con los valores por defecto del convenio.
      agreementCategories: (collectiveAgreementId) =>
        get<{ categories: { id: string; code: string; name: string; groupName: string | null; level: string | null }[] }>('/quote-agreement-defaults', { collectiveAgreementId }).then((r) =>
          r.categories.map(({ groupName, ...c }) => ({ ...c, group: groupName })),
        ),
    },
    quoteVersions: {
      get: (id) => get(`/quote-versions/${id}`),
      update: (id, body) => request('PATCH', `/quote-versions/${id}`, { body }),
      addPosition: (id, body) => request('POST', `/quote-versions/${id}/positions`, { body }),
      updatePosition: (id, body) => request('PATCH', `/quote-positions/${id}`, { body }),
      removePosition: (id) => request('DELETE', `/quote-positions/${id}`),
      resetPositionFromAgreement: (id, fields) => request('POST', `/quote-positions/${id}/reset-from-agreement`, { body: fields ? { fields } : {} }),
      requestApproval: (id, notes) => request('POST', `/quote-versions/${id}/request-approval`, { body: { notes: notes ?? undefined } }),
      approve: (id, notes) => request('POST', `/quote-versions/${id}/approve`, { body: { notes: notes ?? undefined } }),
      rejectApproval: (id, notes) => request('POST', `/quote-versions/${id}/reject-approval`, { body: { notes } }),
      review: (id) => get(`/quote-versions/${id}/review`),
      send: (id) => request('POST', `/quote-versions/${id}/send`),
      pendingSignature: (id) => request('POST', `/quote-versions/${id}/pending-signature`),
      accept: (id) => request('POST', `/quote-versions/${id}/accept`),
      reject: (id, body) => request('POST', `/quote-versions/${id}/reject`, { body }),
      newVersion: (id) => request('POST', `/quote-versions/${id}/new-version`),
      proposalPdf: (id) => request('POST', `/quote-versions/${id}/proposal-pdf`),
    },
    candidates: {
      list: (query) => get('/candidates', query),
      get: (id) => get(`/candidates/${id}`),
      create: (body) => request('POST', '/candidates', { body }),
      update: (id, body) => request('PATCH', `/candidates/${id}`, { body }),
      facets: () => get('/candidate-facets'),
      checkDuplicate: (body) => request('POST', '/candidates/check-duplicate', { body }),
      sensitive: (id, fields) => get(`/candidates/${id}/sensitive`, { fields: fields.join(',') }),
      anonymize: (id, reason) => request('POST', `/candidates/${id}/anonymize`, { body: { reason } }),
      exportData: (id) => get(`/candidates/${id}/export`),
      addConsent: (id, body) => request('POST', `/candidates/${id}/consents`, { body }),
      withdrawConsent: (consentId) => request('POST', `/candidate-consents/${consentId}/withdraw`),
      publishPrivacyNotice: (body) => request('POST', '/privacy-notices', { body }),
      privacyNotices: (purpose) => get<PrivacyNotice[] | { data: PrivacyNotice[] }>('/privacy-notices', { purpose }).then((r) => (Array.isArray(r) ? r : r.data)),
      contacts: (id) => get<CandidateContact[] | { data: CandidateContact[] }>(`/candidates/${id}/contacts`).then((r) => (Array.isArray(r) ? r : r.data)),
      addContact: (id, body) => request<CandidateContact[] | { data: CandidateContact[] }>('POST', `/candidates/${id}/contacts`, { body }).then((r) => (Array.isArray(r) ? r : r.data)),
    },
    candidateCatalog: {
      list: (catalog, q) => get<CandidateCatalogItem[] | { data: CandidateCatalogItem[] }>('/candidate-catalog', { catalog, q }).then((r) => (Array.isArray(r) ? r : r.data)),
      create: (body) => request('POST', '/candidate-catalog', { body }),
    },
    applications: {
      list: (query) => get<Application[] | { data: Application[] }>('/applications', query).then((r) => (Array.isArray(r) ? r : r.data)),
      create: (body) => request('POST', '/applications', { body }),
      update: (id, body) => request('PATCH', `/applications/${id}`, { body }),
      propose: (id, slotId) => request('POST', `/applications/${id}/propose`, { body: slotId ? { slotId } : {} }),
      confirm: (id) => request('POST', `/applications/${id}/confirm`),
      release: (id) => request('POST', `/applications/${id}/release`),
    },
    accessLog: {
      list: (query) => get('/access-log', query),
    },
    signatures: {
      list: (query) => get('/signature-requests', query),
      get: (id) => get(`/signature-requests/${id}`),
      create: (body) => request('POST', '/signature-requests', { body }),
      cancel: (id, reason) => request('POST', `/signature-requests/${id}/cancel`, { body: { reason } }),
      link: (signerId) => request('POST', `/signature-signers/${signerId}/link`),
      markSent: (signerId, channel) => request('POST', `/signature-signers/${signerId}/sent`, { body: { channel } }),
      signEtt: (signerId, body) => request('POST', `/signature-signers/${signerId}/sign`, { body }),
    },
    publicSignatures: {
      get: (token) => request('GET', publica(token), { headers: sesionFirma(token) }),
      verify: (token, code) =>
        request<{ verified: boolean; attemptsLeft: number; sessionToken?: string; sessionExpiresAt?: string }>('POST', `${publica(token)}/verify`, { body: { code } })
          .then((r) => (guardarSesionFirma(token, r.sessionToken), r)),
      document: (token) => request('GET', `${publica(token)}/document`, { headers: sesionFirma(token) }),
      sign: (token, body) => request('POST', `${publica(token)}/sign`, { body, headers: sesionFirma(token) }),
      reject: (token, reason) => request('POST', `${publica(token)}/reject`, { body: { reason }, headers: sesionFirma(token) }),
    },
    hiringFiles: {
      list: (query) => get('/hiring-files', query),
      get: (id) => get(`/hiring-files/${id}`),
      update: (id, body) => request('PATCH', `/hiring-files/${id}`, { body }),
      addContract: (id, body) => request('POST', `/hiring-files/${id}/contracts`, { body }),
      updateContract: (id, body) => request('PATCH', `/employment-contracts/${id}`, { body }),
      cancelContract: (id, reason) => request('POST', `/employment-contracts/${id}/cancel`, { body: { reason } }),
    },
    requests: {
      list: (query) => get('/requests', query),
      get: (id) => get(`/requests/${id}`),
      create: (body) => request('POST', '/requests', { body }),
      createFromQuoteVersion: (versionId, requests) =>
        request<{ data: ServiceRequest[] }>('POST', `/quote-versions/${versionId}/requests`, { body: { requests } }).then((r) => r.data),
      update: (id, body) => request('PATCH', `/requests/${id}`, { body }),
      duplicate: (id, body) => request('POST', `/requests/${id}/duplicate`, { body }),
      sources: (query) => get('/request-sources', query),
      // El contrato no dice si va en { data }: se aceptan las dos formas.
      useCases: () => get<RequestUseCase[] | { data: RequestUseCase[] }>('/request-use-cases').then((r) => (Array.isArray(r) ? r : r.data)),
      generatePreCpd: (id) => request('POST', `/requests/${id}/pre-cpd`),
      generateCpd: (id) => request('POST', `/requests/${id}/cpd`),
      markPreCpdSent: (id, body = {}) => request('POST', `/requests/${id}/pre-cpd/sent`, { body }),
      markPreCpdReviewed: (id) => request('POST', `/requests/${id}/pre-cpd/reviewed`),
      declare: (id, body) => request('POST', `/requests/${id}/declarations`, { body }),
      setCpdSigned: (id, body) => request('PUT', `/requests/${id}/cpd-signed`, { body }),
      setHazardousException: (id, basis) => request('PUT', `/requests/${id}/hazardous-exception`, { body: { basis } }),
    },
    tenantSettings: {
      get: () => get('/tenant-settings'),
      update: (body) => request('PATCH', '/tenant-settings', { body }),
    },

    // Pendiente de API. El buscador y los avisos siguen con los datos de ejemplo (sample: la cabecera lo
    // indica); cuando existan /v1/search y /v1/notifications, se cambian por las peticiones.
    search: sampleSearch(true),
    notifications: sampleNotifications(true),
    ettSettings: { get: notAvailable, update: notAvailable },
    portalAccess: { list: notAvailable, save: notAvailable, revoke: notAvailable },
    requestSelection: { get: notAvailable },
  };
}
