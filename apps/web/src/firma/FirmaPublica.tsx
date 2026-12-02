// Página pública de firma (fase 7, firma simple; firma-backend.md): la abre la persona con el enlace que le llega por
// WhatsApp (/firmar/<token>), sin login y fuera del ERP. Pensada para el móvil: grande, legible y sin datos de más.
//   1. Confirmar los 4 últimos caracteres del DNI/NIE (con los intentos que queden).
//   2. Ver el documento, su resumen y aceptar el texto de aceptación.
//   3. Firmar o rechazar con motivo.
//   4. Confirmación, con la copia firmada si la API la da.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Clock, FileText, Lock, ShieldCheck, XCircle } from 'lucide-react';
import { ApiError, repos, type PublicSignature } from '../data';
import { DEMO } from '../modo';
import { fecha } from '../ui/formato';

const PEDIR_OTRO = 'Pide un enlace nuevo a tu ETT.';
const mensaje = (e: unknown) => (e instanceof ApiError ? e.message : 'No se ha podido conectar. Inténtalo de nuevo en un momento.');
/** Errores del enlace (firma-backend.md): la página los enseña como estados, no como fallos. */
const ESTADO_ERROR: Record<string, 'no_valido' | 'caducado' | 'bloqueado'> = { enlace_no_valido: 'no_valido', enlace_caducado: 'caducado', enlace_bloqueado: 'bloqueado' };

function Marco({ children, ett }: { children: ReactNode; ett?: string }) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-lg mx-auto px-5 py-4 flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-indigo-600 shrink-0" />
          <span className="text-base font-semibold">{ett || 'Firma de documentos'}</span>
        </div>
      </header>
      <main className="max-w-lg mx-auto px-5 py-6 space-y-5 text-base leading-relaxed [overflow-wrap:anywhere]">{children}</main>
    </div>
  );
}
function Aviso({ icono: Icono, tono, titulo, children }: { icono: typeof Lock; tono: 'ok' | 'error' | 'info'; titulo: string; children?: ReactNode }) {
  const color = { ok: 'text-emerald-600', error: 'text-rose-600', info: 'text-slate-500' }[tono];
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
      <Icono className={`w-12 h-12 mx-auto ${color}`} />
      <h1 className="text-xl font-semibold">{titulo}</h1>
      {children && <div className="text-slate-600">{children}</div>}
    </div>
  );
}
const Boton = ({ children, variante = 'primario', type = 'button', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variante?: 'primario' | 'secundario' | 'peligro' }) => (
  <button
    type={type}
    {...rest}
    className={`w-full rounded-xl px-5 py-4 text-lg font-semibold disabled:opacity-50 ${{
      primario: 'bg-indigo-600 text-white active:bg-indigo-700',
      secundario: 'bg-white text-slate-800 border border-slate-300 active:bg-slate-100',
      peligro: 'bg-white text-rose-700 border border-rose-300 active:bg-rose-50',
    }[variante]}`}
  >
    {children}
  </button>
);
const Fallo = ({ texto }: { texto: string | null }) => (texto ? <p className="flex items-start gap-2 text-rose-700"><AlertTriangle className="w-5 h-5 mt-0.5 shrink-0" />{texto}</p> : null);

export default function FirmaPublica({ token }: { token: string }) {
  const [s, setS] = useState<PublicSignature | null>(null);
  const [estadoEnlace, setEstadoEnlace] = useState<'no_valido' | 'caducado' | 'bloqueado' | 'error' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ultimos, setUltimos] = useState('');
  // Documento: URL para verlo en línea y huella. Las URLs caducan a los 5 minutos: se piden otra vez al hacer falta.
  const [doc, setDoc] = useState<{ url: string; sha256: string; caduca: number } | null>(null);
  const sRef = useRef<PublicSignature | null>(null);
  sRef.current = s;
  const [leido, setLeido] = useState(false);
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<'firmado' | 'rechazado' | null>(null);
  const [copia, setCopia] = useState<string | null>(null);
  // F5: «Firmar» solo cuando el documento se ha cargado en el visor (en la demo no hay PDF)
  const [docCargado, setDocCargado] = useState(false);

  const cargar = () =>
    // Sin token (o con uno que no puede serlo): enlace no válido, sin llamar a la API
    !token ? Promise.resolve(setEstadoEnlace('no_valido')) : repos.publicSignatures.get(token).then(
      (x) => { setS(x); setEstadoEnlace(null); return x; },
      (e) => { setEstadoEnlace(e instanceof ApiError ? (ESTADO_ERROR[e.code] ?? 'error') : 'error'); setError(mensaje(e)); },
    );
  useEffect(() => {
    document.title = 'Firma de documentos';
    cargar().finally(() => setCargando(false));
  }, [token]);
  // Tras un error, se vuelve a pedir el estado: si la sesión de este navegador ha caducado (30 min), vuelta al paso 1
  const revisarSesion = async (e: unknown) => {
    const x = await cargar();
    if (x && x.requiresVerification && !x.verified) {
      setDoc(null);
      setDocCargado(false);
      setUltimos('');
      setError('Ha pasado demasiado tiempo. Por seguridad, vuelve a escribir los 4 últimos caracteres de tu DNI o NIE.');
      return true;
    }
    setError(mensaje(e));
    return false;
  };
  const pedirDocumento = () => {
    const actual = sRef.current;
    if (!actual) return;
    setDocCargado(false);
    repos.publicSignatures.document(token).then(
      (d) => setDoc({ url: d.url, sha256: d.sha256, caduca: Date.now() + (d.expiresIn || 300) * 1000 }),
      (e) => { setDoc({ url: '', sha256: actual.documentSha256, caduca: 0 }); revisarSesion(e); },
    );
  };
  // Ya identificada: el documento y su huella
  useEffect(() => {
    if (!s || s.signerStatus !== 'pending' || (s.requiresVerification && !s.verified)) return;
    pedirDocumento();
  }, [s?.verified, s?.signerStatus]);
  // F1: si el visor no ha llegado a cargar antes de que caduque la URL, se pide otra
  useEffect(() => {
    if (!doc?.url || docCargado || !doc.caduca) return;
    const t = window.setTimeout(pedirDocumento, Math.max(5000, doc.caduca - Date.now() - 20000));
    return () => window.clearTimeout(t);
  }, [doc, docCargado]);
  // F3: al caducar la sesión de este navegador, vuelta al paso 1
  useEffect(() => {
    if (!s?.sessionExpiresAt || !s.verified || s.signerStatus !== 'pending') return;
    const t = window.setTimeout(() => revisarSesion(null), Math.max(1000, new Date(s.sessionExpiresAt).getTime() - Date.now() + 1000));
    return () => window.clearTimeout(t);
  }, [s?.sessionExpiresAt, s?.verified, s?.signerStatus]);
  /** Abre el documento (o la copia firmada) para descargarlo, con una URL recién pedida. */
  const abrirDescarga = () => {
    // La ventana se abre al pulsar (si no, el navegador la bloquea) y se le pone la dirección al tenerla
    const ventana = window.open('about:blank', '_blank');
    repos.publicSignatures.document(token).then(
      (d) => {
        const url = d.downloadUrl || d.url;
        if (url && ventana) ventana.location.href = url;
        else { ventana?.close(); setError(DEMO ? 'En la demo no hay archivo.' : 'No se ha podido descargar.'); }
      },
      (e) => { ventana?.close(); revisarSesion(e); },
    );
  };

  const enviar = async (f: () => Promise<unknown>) => {
    setEnviando(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      if (e instanceof ApiError && ESTADO_ERROR[e.code]) { setEstadoEnlace(ESTADO_ERROR[e.code]); setError(mensaje(e)); }
      else if (e instanceof ApiError && e.status === 409) await revisarSesion(e);
      else setError(mensaje(e));
    } finally {
      setEnviando(false);
    }
  };
  const verificar = () => enviar(async () => { await repos.publicSignatures.verify(token, ultimos); await cargar(); });
  const firmar = () => enviar(async () => {
    const x = await repos.publicSignatures.sign(token, { acceptedText: s!.acceptanceText, documentSha256: doc?.sha256 || s!.documentSha256 });
    setS(x);
    setResultado('firmado');
    // La copia firmada, si ya han firmado todos (se descarga con una URL recién pedida)
    repos.publicSignatures.document(token).then((d) => d.signed && setCopia(d.downloadUrl || d.url), () => {});
  });
  const rechazar = () => enviar(async () => { await repos.publicSignatures.reject(token, motivo); setResultado('rechazado'); });

  if (cargando) return <Marco><p className="text-center text-slate-500 py-10">Cargando…</p></Marco>;
  const ett = s?.ettName;

  if (resultado === 'firmado') {
    return (
      <Marco ett={ett}>
        <Aviso icono={CheckCircle2} tono="ok" titulo="Documento firmado">Gracias, {s?.signerName.split(' ')[0]}. Tu firma ha quedado guardada.</Aviso>
        {copia
          ? <Boton onClick={abrirDescarga}>Descargar mi copia firmada</Boton>
          : <p className="text-center text-slate-500">{DEMO ? 'En la demo no hay archivo: en real aquí se descarga la copia firmada.' : 'Cuando firmen todos, podrás descargar tu copia con este mismo enlace.'}</p>}
      </Marco>
    );
  }
  if (resultado === 'rechazado') return <Marco ett={ett}><Aviso icono={XCircle} tono="info" titulo="Has rechazado el documento">Hemos guardado tu respuesta y el motivo. {s?.signerRole === 'worker' ? 'Si tienes dudas, habla con tu ETT.' : 'Si tienes dudas, habla con la ETT.'}</Aviso></Marco>;
  if (estadoEnlace === 'caducado') return <Marco ett={ett}><Aviso icono={Clock} tono="info" titulo="El enlace ha caducado">{PEDIR_OTRO}</Aviso></Marco>;
  if (estadoEnlace === 'bloqueado') return <Marco ett={ett}><Aviso icono={Lock} tono="error" titulo="Enlace bloqueado">Se han agotado los intentos para confirmar tu documento. {PEDIR_OTRO}</Aviso></Marco>;
  if (estadoEnlace === 'no_valido') return <Marco ett={ett}><Aviso icono={XCircle} tono="info" titulo="Este enlace no es válido">Puede que haya caducado, que se hayan agotado los intentos o que haya uno más nuevo. {PEDIR_OTRO}</Aviso></Marco>;
  if (!s) return <Marco><Aviso icono={XCircle} tono="error" titulo="No se ha podido abrir">{error}</Aviso></Marco>;
  if (s.status === 'cancelled') return <Marco ett={ett}><Aviso icono={XCircle} tono="info" titulo="La ETT ha anulado esta firma">Ya no hace falta que firmes este documento. Si te mandan otro, te llegará un enlace nuevo.</Aviso></Marco>;
  if (s.status === 'expired') return <Marco ett={ett}><Aviso icono={Clock} tono="info" titulo="Este documento ya no se puede firmar">El plazo para firmarlo ha terminado. {s.signerRole === 'worker' ? PEDIR_OTRO : 'Pide un enlace nuevo a la ETT.'}</Aviso></Marco>;
  if (s.signerStatus === 'signed') {
    return (
      <Marco ett={ett}>
        <Aviso icono={CheckCircle2} tono="ok" titulo="Ya lo has firmado">{s.signedDocumentAvailable ? 'Ya han firmado todos: puedes descargar tu copia.' : 'Cuando firmen todos, podrás descargar aquí tu copia.'}</Aviso>
        {s.signedDocumentAvailable && (
          <Boton onClick={abrirDescarga}>Descargar mi copia firmada</Boton>
        )}
        <Fallo texto={error} />
      </Marco>
    );
  }
  if (s.signerStatus === 'rejected') return <Marco ett={ett}><Aviso icono={XCircle} tono="info" titulo="Has rechazado este documento">Tu respuesta quedó guardada. Si tienes dudas, habla con {s.signerRole === 'worker' ? 'tu ETT' : 'la ETT'}.</Aviso></Marco>;
  if (s.status === 'rejected') return <Marco ett={ett}><Aviso icono={XCircle} tono="info" titulo="Este documento ya no se firma">Otra persona lo ha rechazado. La ETT se pondrá en contacto si hace falta.</Aviso></Marco>;

  // Paso 1: confirmar los 4 últimos caracteres del DNI/NIE
  if (s.requiresVerification && !s.verified) {
    return (
      <Marco ett={ett}>
        <div className="space-y-2">
          <p className="text-sm font-medium text-indigo-700">Paso 1 de 3</p>
          <h1 className="text-2xl font-semibold">Hola, {s.signerName.split(' ')[0]}: tienes un documento para firmar</h1>
          <p className="text-slate-600">Para comprobar que eres tú, escribe los <strong>4 últimos caracteres de tu DNI o NIE</strong> (números y letra).</p>
        </div>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); verificar(); }}>
          <input
            value={ultimos}
            onChange={(e) => setUltimos(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 4))}
            autoComplete="off"
            autoFocus
            aria-label="4 últimos caracteres del DNI o NIE"
            placeholder="····"
            className="w-full text-center tracking-[0.5em] text-3xl font-semibold rounded-xl border border-slate-300 bg-white px-4 py-4 focus:outline-none focus:ring-4 focus:ring-indigo-200"
          />
          <Fallo texto={error} />
          {!error && <p className="text-sm text-slate-500">Te {s.attemptsLeft === 1 ? 'queda 1 intento' : `quedan ${s.attemptsLeft} intentos`}.</p>}
          {DEMO && s.demoHint && <p className="text-sm rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-800">Demo: en este ejemplo son <strong>{s.demoHint}</strong>.</p>}
          <Boton type="submit" disabled={ultimos.length !== 4 || enviando}>{enviando ? 'Comprobando…' : 'Continuar'}</Boton>
        </form>
      </Marco>
    );
  }

  // Pasos 2 y 3: ver el documento, aceptar y firmar o rechazar
  const r = s.summary;
  const puedeVerse = !!doc && (doc.url ? docCargado : DEMO);
  return (
    <Marco ett={ett}>
      <div className="space-y-1">
        <p className="text-sm font-medium text-indigo-700">Paso 2 de 3</p>
        <h1 className="text-2xl font-semibold">{s.title}</h1>
      </div>
      {r && (
        <dl className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          {r.clientName && <div><dt className="text-sm text-slate-500">{s.signerRole === 'worker' ? 'Empresa donde trabajarás' : 'Empresa'}</dt><dd className="font-medium">{r.clientName}</dd></div>}
          {r.positionName && <div><dt className="text-sm text-slate-500">Puesto</dt><dd className="font-medium">{r.positionName}</dd></div>}
          {(r.startDate || r.endDate) && <div><dt className="text-sm text-slate-500">Fechas</dt><dd className="font-medium">{r.startDate ? `Del ${fecha(r.startDate)}` : ''}{r.endDate ? ` al ${fecha(r.endDate)}` : ''}</dd></div>}
          <div><dt className="text-sm text-slate-500">{s.signerRole === 'worker' ? 'Te contrata' : 'ETT'}</dt><dd className="font-medium">{s.ettName}</dd></div>
        </dl>
      )}
      {doc?.url ? (
        <div className="space-y-2">
          <iframe src={doc.url} title="Documento" onLoad={() => setDocCargado(true)} className="w-full h-[60vh] rounded-xl border border-slate-200 bg-white" />
          <button type="button" onClick={abrirDescarga} className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 font-medium"><FileText className="w-5 h-5" />Abrir o descargar el documento</button>
          {!docCargado && <button type="button" onClick={pedirDocumento} className="w-full text-sm text-indigo-700 underline">¿No se ve? Volver a cargarlo</button>}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-slate-500 text-sm">{!doc ? 'Cargando el documento…' : DEMO ? 'En la demo no hay PDF: en real aquí se ve el documento completo.' : 'El documento no se puede ver ahora mismo. Vuelve a abrir el enlace en un momento.'}</p>
      )}

      {!s.canSign ? (
        <Aviso icono={Clock} tono="info" titulo="Aún no puedes firmar">{s.waitingFor ? `Antes tiene que firmar ${s.waitingFor}. Te avisarán.` : 'Este documento no está pendiente de tu firma.'}</Aviso>
      ) : !rechazando ? (
        <div className="space-y-4">
          <p className="text-sm font-medium text-indigo-700">Paso 3 de 3</p>
          <label htmlFor="acepto" className="flex items-start gap-3 rounded-xl bg-white border border-slate-200 p-4">
            <input id="acepto" type="checkbox" checked={leido} onChange={(e) => setLeido(e.target.checked)} aria-labelledby="acepto-texto" className="mt-1 w-6 h-6 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
            <span id="acepto-texto" className="min-w-0 [overflow-wrap:anywhere]">{s.acceptanceText}</span>
          </label>
          <Fallo texto={error} />
          {!puedeVerse && <p className="text-sm text-slate-500">Para firmar, espera a que se cargue el documento.</p>}
          <Boton disabled={!leido || enviando || !puedeVerse} onClick={firmar}>{enviando ? 'Firmando…' : 'Firmar'}</Boton>
          <Boton variante="secundario" disabled={enviando} onClick={() => setRechazando(true)}>No quiero firmarlo</Boton>
          <p className="text-xs text-slate-500">Al firmar se guardan la fecha y la hora, los datos de tu conexión y la huella del documento, como prueba de la firma.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <label className="block space-y-2">
            <span className="font-medium">¿Por qué no lo firmas?</span>
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={4} className="w-full rounded-xl border border-slate-300 bg-white p-3 text-base focus:outline-none focus:ring-4 focus:ring-indigo-200" placeholder="Por ejemplo: la fecha de inicio no es la que me dijeron" />
          </label>
          <Fallo texto={error} />
          <p className="text-sm text-slate-500">{motivo.trim().length < 3 ? 'Escribe al menos 3 caracteres.' : `${motivo.trim().length} de 500 caracteres.`}</p>
          <Boton variante="peligro" disabled={motivo.trim().length < 3 || motivo.trim().length > 500 || enviando} onClick={rechazar}>{enviando ? 'Enviando…' : 'Rechazar el documento'}</Boton>
          <Boton variante="secundario" disabled={enviando} onClick={() => setRechazando(false)}>Volver</Boton>
        </div>
      )}
    </Marco>
  );
}
