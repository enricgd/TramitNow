// Partió de design/presupuestos.html (scripts/import-design.py). Ahora se edita aquí directamente: no regenerar.
import React, { useState, useEffect, useMemo, useRef } from 'react';
    import {
      Calculator, FileText, CheckCircle2, Clock, AlertTriangle, ChevronRight, 
      ArrowLeft, Plus, Copy, Trash2, Edit3, Save, X, RotateCcw, AlertCircle,
      TrendingUp, DollarSign, ShieldCheck, Download, History, Send, Layers,
      Building2, User, Calendar, Briefcase, FileSignature, Check, Eye, Lock,
      Unlock, HelpCircle, Sparkles, Filter, Search, ArrowUpRight, ChevronDown,
      Info, RefreshCw, SlidersHorizontal, BookOpen, FileSpreadsheet, GitBranch,
      UserCheck, ExternalLink, ShieldAlert, Award, EyeOff, List, SquareKanban, GripVertical, Archive, Upload, Paperclip
    } from 'lucide-react';
import { Page, PageHeader, Card, KpiTile, Button, IconButton, Badge, SearchInput, Select, SelectConAlta, Segmented, Tabs, CAMPO, Modal, Drawer, Confirmar, Notice, EmptyState, CargandoPagina, ErrorCarga, numero, euros as importe, eurosHora, porcentaje, cantidad, fecha, fechaHora , hoyLocal, isoLocal, useAvisoSinGuardar } from '../ui';
import { CLAVE_PRESUPUESTO_EMPRESA, recogerTraspaso } from './traspasos';
import { usePresupuestos, economiaPuesto, conceptosNuevos, mensajeError } from './presupuestos/usePresupuestos';
import { DEMO } from '../modo';

// Los datos (presupuestos, empresas, convenios, comerciales...) llegan de presupuestos/usePresupuestos.ts, en modo
// demo y en real; los de ejemplo están en src/data/memoriaPresupuestos.ts. Los costes los calcula el servidor; mientras
// se edita, la vista previa usa el módulo de cálculo (presupuestos/mapeo.ts).

    // ==========================================
    // CATÁLOGOS ESTRUCTURADOS CON "OTRO / PERSONALIZADO"
    // ==========================================
    const CATALOGOS = {
      // Convenios y categorías de la ETT: los pone usePresupuestos al cargar (ver usarCatalogos).
      convenios: [{ id: 'otro', label: 'Otro / Personalizado...' }],
      categorias: { default: [{ id: 'otro', label: 'Otro / Personalizado...' }] },
      gruposNivel: [
{ id: 'g1', label: 'Grupo I / directivos y titulados superiores' },
{ id: 'g2', label: 'Grupo II / técnicos medios y mandos intermedios' },
{ id: 'g3', label: 'Grupo III / oficiales y especialistas de oficio' },
{ id: 'g4', label: 'Grupo IV / operarios, mozos y peonaje cualificado' },
{ id: 'g5', label: 'Grupo V / auxiliares y aprendices' },
{ id: 'otro', label: 'Otro / Personalizado...' }
      ],
      modalidades: [
{ id: 'puesta_disposicion_estandar', label: 'Puesta a disposición estándar (CPD ordinario)' },
{ id: 'pico_produccion', label: 'Picos de producción / circunstancial (art. 15.2 ET)' },
{ id: 'sustitucion_it', label: 'Sustitución de persona trabajadora (IT / excedencia / maternidad)' },
{ id: 'servicio_continuado', label: 'Servicio continuado con retainer mensual' },
{ id: 'otro', label: 'Otro / Personalizado...' }
      ],
      // Formas de pago: tabla maestra de la ETT (usePresupuestos).
      formasPago: [{ id: 'otro', label: 'Otro / Personalizado...' }],
      garantiasSustitucion: [
{ id: 'garantia_4h', label: '4 horas de respuesta operativa sin coste' },
{ id: 'garantia_24h', label: '24 horas de periodo de prueba con reemplazo bonificado' },
{ id: 'garantia_48h', label: '48 horas de sustitución garantizada sin cargo de gestión' },
{ id: 'garantia_express_2h', label: 'Sustitución express en menos de 2 horas (retainer crítico)' },
{ id: 'sin_garantia', label: 'Sin garantía extendida (condiciones estándar ETT)' },
{ id: 'otro', label: 'Otro / Personalizado...' }
      ],
      // Los costes internos van en % sobre el salario por hora o en €/h (los que calcula la API).
      tiposConcepto: [
{ id: 'porcentaje', label: 'Porcentaje (%) sobre el salario por hora' },
{ id: 'fijo_hora', label: 'Importe fijo por hora (€/h)' }
      ],
      basesCalculo: [
{ id: 'salario_bruto_hora', label: 'Salario bruto por hora' },
{ id: 'coste_salarial_total', label: 'Coste salarial total (bruto + prorratas)' },
{ id: 'base_ss_total', label: 'Base de cotización SSSS total' },
{ id: 'tarifa_venta_hora', label: 'Tarifa hora ofertada (PVP)' },
{ id: 'horas_reales_efectivas', label: 'Horas reales efectivas trabajadas' },
{ id: 'otro', label: 'Otro / Personalizado...' }
      ],
      tiposIva: [
{ id: '21', label: '21% (IVA general Península y Baleares)' },
{ id: '7', label: '7% (IGIC Canarias general)' },
{ id: '0_exento', label: '0% (exento / inversión de sujeto pasivo / intracomunitario)' },
{ id: 'otro', label: 'Otro / Personalizado...' }
      ],
      monedas: [
{ id: 'EUR', label: 'EUR (€) — Euro' },
{ id: 'USD', label: 'USD ($) — dólar estadounidense' },
{ id: 'GBP', label: 'GBP (£) — libra esterlina' },
{ id: 'otro', label: 'Otro / Personalizado...' }
      ]
    };

    const etiquetaConvenio = (id, custom) => CATALOGOS.convenios.find(c => c.id === id)?.label || custom || '';

    // ==========================================
    // EMPRESAS, COMERCIALES Y AJUSTES DE LA ETT: los pone usePresupuestos al cargar (ver usarCatalogos)
    // ==========================================
    let EMPRESAS_CLIENTE = [];
    let COMERCIALES = [];
    // Margen por debajo del cual un responsable tiene que aprobar (null: sin mínimo) y días sin respuesta para
    // avisar: los de Mi ETT (ajustes de presupuestos).
    let MARGEN_MINIMO = null;
    let DIAS_RECORDATORIO = 15;
    function usarCatalogos(c) {
      CATALOGOS.convenios = c.convenios;
      CATALOGOS.categorias = { ...c.categorias, default: [{ id: 'otro', label: 'Otro / Personalizado...' }] };
      CATALOGOS.formasPago = c.formasPago;
      EMPRESAS_CLIENTE = c.empresas;
      COMERCIALES = c.comerciales;
      MARGEN_MINIMO = c.margenMinimo;
      DIAS_RECORDATORIO = c.diasRecordatorio;
    }

    // ==========================================
    // CONCEPTOS EXTRA FACTURABLES
    // Siempre quedan en la oferta (si no, no se podrán facturar), aunque no se impriman en la propuesta.
    // coefSalario: sobre el salario de la hora normal. coefTarifa: vacío = mismo factor que la hora normal.
    // Coeficientes de ejemplo, por confirmar según cada convenio.
    // ==========================================
    const EXTRAS_DEFECTO = [
      { id: 'extra', concepto: 'Hora extra', coefSalario: 1.5, coefTarifa: '', mostrar: true },
      { id: 'nocturna', concepto: 'Hora nocturna', coefSalario: 1.25, coefTarifa: '', mostrar: true },
      { id: 'finde', concepto: 'Hora de fin de semana', coefSalario: 1.5, coefTarifa: '', mostrar: true },
      { id: 'festiva', concepto: 'Hora festiva', coefSalario: 1.75, coefTarifa: '', mostrar: true },
    ];
    const copiarExtras = (lista) => (lista || EXTRAS_DEFECTO).map(x => ({ ...x }));

    // Presupuesto nuevo: vacío, con los conceptos internos de siempre y el margen objetivo por defecto
    // El número definitivo lo da el servidor al guardarlo (serie de presupuestos); hasta entonces, «nuevo».
    function presupuestoVacio() {
      const id = 'Nuevo presupuesto';
      const hoy = new Date();
      const iso = (d) => isoLocal(d);
      const validez = new Date(hoy); validez.setDate(validez.getDate() + 30);
      return {
        id,
        codigoVersion: id,
        versionNumero: 1,
        titulo: '',
        empresaId: '', cliente: '', cif: '', sector: '', ciudad: '', convenioEmpresa: '',
        contacto: '', emailContacto: '', telefonoContacto: '',
        comercial: '',
        estado: 'Borrador',
        esEditableDirecto: true,
        fechaEmision: iso(hoy),
        fechaValidez: iso(validez),
        fechaInicioPrevista: '', duracionMeses: '',
        moneda: 'EUR', modalidad: '', modalidadCustom: '', iva: '21', ivaCustom: '',
        formaPago: '', formaPagoCustom: '', garantiaSustitucion: '', garantiaSustitucionCustom: '',
        observacionesComerciales: '',
        margenObjetivo: 18,
        extrasDefecto: copiarExtras(EXTRAS_DEFECTO),
        posiciones: [],
        conceptosEscandallo: conceptosNuevos(),
        auditoria: [],
        documentosAnadidos: [],
      };
    }

    const TURNOS_PETICION = ['Turno de mañana', 'Turno de tarde', 'Turno de noche', 'Jornada partida'];

    // ==========================================
    // UTILIDADES DE CÁLCULO ECONÓMICO ETT
    // ==========================================
    // Margen objetivo del presupuesto: en % sobre la tarifa o en €/h
    const margenDe = (d) => (d?.margenTipo === 'importe' ? { tipo: 'importe', valor: Number(d.margenImporte) || 0 } : { tipo: 'porcentaje', valor: Number(d?.margenObjetivo ?? 18) });

    // Lo calcula el servidor; mientras se edita, la vista previa con el módulo de cálculo (presupuestos/mapeo.ts).
    function calcularEconomiaPosicion(pos, conceptos, margenGlobal = 18) {
      return economiaPuesto(pos, conceptos, margenGlobal);
    }

    // ==========================================
    // COMPONENTE PRINCIPAL
    // ==========================================
    // Pestañas de la ficha de un presupuesto que se guardan en la URL
const PESTANAS_URL = ['empresa', 'posiciones', 'condiciones', 'historial', 'documentos', 'auditoria'];

export default function PresupuestosView() {
      const pres = usePresupuestos();
      if (pres.catalogos) usarCatalogos(pres.catalogos);
      // Estado de navegación
      const [vistaActual, setVistaActual] = useState('listado'); // 'detalle' | 'listado'
      const [busquedaPresupuestos, setBusquedaPresupuestos] = useState('');
      // Listado: datos, filtros y vista (tabla o pipeline)
      const listado = pres.listado;
      const [filtroEstado, setFiltroEstado] = useState('todos');
      const [filtroComercial, setFiltroComercial] = useState('todos');
      const [filtroValidez, setFiltroValidez] = useState('todas');
      // La sucursal la elige la cabecera (el servidor filtra la lista por ella).
      const [vistaListado, setVistaListado] = useState('tabla');
      const [esNuevo, setEsNuevo] = useState(false);
      const [conveniosExtra, setConveniosExtra] = useState([]);

      const estadoValidez = (fecha) => {
        const dias = (new Date(fecha) - new Date(hoyLocal())) / 86400000;
        return dias < 0 ? 'caducado' : dias <= 7 ? 'pronto' : 'vigente';
      };
      const hayFiltrosListado = busquedaPresupuestos || filtroEstado !== 'todos' || filtroComercial !== 'todos' || filtroValidez !== 'todas';
      const limpiarFiltrosListado = () => { setBusquedaPresupuestos(''); setFiltroEstado('todos'); setFiltroComercial('todos'); setFiltroValidez('todas'); };
      const listadoFiltrado = listado.filter(p => {
        const q = busquedaPresupuestos.trim().toLowerCase();
        if (q && !`${p.id} ${p.cliente} ${p.titulo}`.toLowerCase().includes(q)) return false;
        if (filtroEstado !== 'todos' && p.estado !== filtroEstado) return false;
        if (filtroComercial !== 'todos' && p.comercial !== filtroComercial) return false;
        if (filtroValidez === 'vigentes' && estadoValidez(p.fechaValidez) === 'caducado') return false;
        if (filtroValidez === 'pronto' && estadoValidez(p.fechaValidez) !== 'pronto') return false;
        if (filtroValidez === 'caducados' && estadoValidez(p.fechaValidez) !== 'caducado') return false;
        return true;
      });
      const moverPresupuesto = (id, estado) => {
        const p = listado.find(x => x.id === id);
        if (!p || p.estado === estado) return;
        // Aceptar y rechazar piden confirmación (y motivo, en el caso de rechazar)
        if (estado === 'Firmado / Aceptado') return setModalAceptar({ id });
        if (estado === 'Rechazado') return setModalRechazo({ id });
        aplicarEstado(id, estado);
      };

      // Llama a la API (con usePresupuestos) y avisa si falla. Devuelve lo que devuelve la acción, o undefined.
      const ejecutar = async (accion, mensajeOk, tipo = 'exito') => {
        try {
          const r = await accion();
          if (mensajeOk) mostrarToast(typeof mensajeOk === 'function' ? mensajeOk(r) : mensajeOk, tipo);
          return r;
        } catch (e) {
          mostrarToast(mensajeError(e), 'error');
          return undefined;
        }
      };
      // El presupuesto abierto se cambia por lo que devuelve la API
      const ponerAbierto = (d) => {
        if (!d) return;
        const conDetalle = { ...d, auditoria: d.auditoria?.length ? d.auditoria : presupuesto.auditoria || [], documentosAnadidos: presupuesto._id === d._id ? presupuesto.documentosAnadidos : d.documentosAnadidos };
        setPresupuesto(conDetalle);
        setFormularioPresupuesto(conDetalle);
      };
      const idDe = (codigo) => (codigo === presupuesto.id ? presupuesto._id : listado.find(x => x.id === codigo)?._id);

      // Cambia el estado (pipeline o cabecera); si es el presupuesto abierto, también en el detalle
      const aplicarEstado = async (id, estado, extra = {}) => {
        const quoteId = idDe(id);
        const accion = estado === 'Rechazado' ? () => pres.rechazar(quoteId, extra.motivoRechazo, extra.notasRechazo) : () => pres.cambiarEstado(quoteId, estado);
        const d = await ejecutar(accion, `${id} pasa a «${ESTADOS_PIPELINE.find(s => s.estado === estado)?.texto || estado}».`, estado === 'Rechazado' ? 'info' : 'exito');
        if (d && id === presupuesto.id) ponerAbierto(d);
        return d;
      };

      const solicitarAprobacion = async () => {
        const motivo = revisarPresupuesto(datosActivos).find(i => i.tipo === 'aprobacion' && !i.ok)?.texto || '';
        setModalRevision(false);
        ponerAbierto(await ejecutar(() => pres.pedirAprobacion(presupuesto, motivo), 'Aprobación pedida a un responsable. Lo verá en su panel de Inicio.', 'info'));
      };

      const resolverAprobacion = async (aprobada) => {
        ponerAbierto(await ejecutar(() => pres.resolverAprobacion(presupuesto, aprobada), aprobada ? 'Margen aprobado: ya se puede enviar al cliente.' : 'Se piden cambios al comercial.', aprobada ? 'exito' : 'info'));
      };

      const enviarAlCliente = async () => {
        setModalRevision(false);
        ponerAbierto(await ejecutar(() => pres.enviar(presupuesto), `Propuesta marcada como enviada. La app no manda el correo: descárgala en «Vista previa» y envíasela${datosActivos.emailContacto ? ` a ${datosActivos.emailContacto}` : ' al cliente'}.`));
      };

      const abrirCrearPeticiones = () => {
        setInicioPeticion(datosActivos.fechaInicioPrevista || '');
        setRepartoPeticiones(datosActivos.posiciones.map((pos, i) => ({ fila: `${pos.id}-${i}`, posId: pos.id, plazas: Number(pos.personas) || 1, turno: TURNOS_PETICION[0] })));
        setModalPeticion(true);
      };
      const dividirPuesto = (fila) => {
        setRepartoPeticiones(prev => {
          const i = prev.findIndex(r => r.fila === fila);
          const r = prev[i];
          const mitad = Math.max(1, Math.floor(r.plazas / 2));
          const resto = Math.max(1, r.plazas - mitad);
          const otro = TURNOS_PETICION.find(x => x !== r.turno) || r.turno;
          return [...prev.slice(0, i), { ...r, plazas: resto }, { ...r, fila: `${r.posId}-${Date.now()}`, plazas: mitad, turno: otro }, ...prev.slice(i + 1)];
        });
      };
      const crearPeticion = async () => {
        // Se crean en el servidor y se guarda el reparto para verlo en cada puesto del presupuesto
        const r = await ejecutar(() => pres.crearPeticiones(presupuesto, repartoPeticiones, inicioPeticion));
        if (!r) return;
        const { creadas, presupuesto: d } = r;
        setPresupuesto(prev => ({ ...prev, peticionCreada: d.peticionCreada, peticionesCreadas: d.peticionesCreadas }));
        setFormularioPresupuesto(prev => ({ ...prev, peticionCreada: d.peticionCreada, peticionesCreadas: d.peticionesCreadas }));
        setModalPeticion(false);
        mostrarToast(`${creadas.length === 1 ? 'Creada la petición' : `Creadas ${creadas.length} peticiones:`} ${creadas.length === 1 ? creadas[0] : `${creadas[0]} a ${creadas[creadas.length - 1].split('-').pop()}`}. Cada una con un solo puesto.`, 'exito');
      };

      // Duplicar: copia puestos, costes y condiciones; la empresa se elige de nuevo
      const handleDuplicarPresupuesto = async (p) => {
        const copia = await ejecutar(() => pres.duplicar(p._id), (d) => `Copia de ${p.id} creada como ${d.id}. Elige la empresa.`, 'info');
        if (!copia) return;
        setPresupuesto(copia);
        setFormularioPresupuesto(JSON.parse(JSON.stringify(copia)));
        setVersiones([]);
        setModoEdicion(true);
        setEsNuevo(false);
        setHayCambiosSinGuardar(false);
        setPestanaActiva('empresa');
        setVistaActual('detalle');
      };
      // Pasar a obsoleto y crear uno nuevo a partir de este: el original deja de valer (se queda para consultar) y el
      // nuevo, con número nuevo, copia empresa, puestos, costes, extras, margen y condiciones. Distinto de «Nueva
      // versión», que sigue siendo el mismo presupuesto (v2, v3...) para negociar con el cliente.
      const MOTIVOS_OBSOLETO = ['Caducado sin respuesta del cliente', 'El cliente pide otras condiciones', 'Cambian las tablas del convenio', 'Error en el presupuesto', 'Otro motivo'];
      const [modalObsoleto, setModalObsoleto] = useState(null); // { origen, motivo }
      const abrirObsoleto = (p) => {
        const origen = p.id === presupuesto.id ? presupuesto : p;
        setModalObsoleto({ origen, motivo: MOTIVOS_OBSOLETO[0] });
      };
      const pasarAObsoletoYCrearNuevo = async () => {
        const { origen, motivo } = modalObsoleto;
        const nuevo = await ejecutar(() => pres.pasarAObsoleto(origen._id, motivo), (d) => `${origen.id} pasa a obsoleto. Nuevo presupuesto ${d.id} creado a partir de él.`);
        setModalObsoleto(null);
        if (!nuevo) return;
        // Se abre el nuevo, listo para editar
        setPresupuesto(nuevo);
        setFormularioPresupuesto(JSON.parse(JSON.stringify(nuevo)));
        setVersiones([]);
        setModoEdicion(true);
        setEsNuevo(false);
        setHayCambiosSinGuardar(false);
        setPestanaActiva('resumen');
        setVistaActual('detalle');
      };
      const abrirPorId = (codigo) => { const fila = listado.find(x => x.id === codigo); if (fila) abrirPresupuesto(fila); };

      // Documentos añadidos a mano (presupuesto firmado por el cliente, pliegos, correos...)
      const TIPOS_DOCUMENTO = ['Presupuesto firmado por el cliente', 'Condiciones o pliego del cliente', 'Correo del cliente', 'Otro documento'];
      const [modalDocumento, setModalDocumento] = useState(null); // { tipo, nombre, archivo, interno }
      const recargarDocumentos = async () => {
        const { presupuesto: d } = await pres.abrir(presupuesto._id);
        const cambia = (prev) => ({ ...prev, documentosAnadidos: d.documentosAnadidos });
        setPresupuesto(cambia);
        setFormularioPresupuesto(cambia);
      };
      const anadirDocumento = async () => {
        if (!presupuesto._id) { mostrarToast('Guarda el presupuesto antes de añadirle documentos.', 'info'); return; }
        const d = modalDocumento;
        const ok = await ejecutar(() => pres.anadirDocumento(presupuesto._id, d).then(() => true), `Documento «${d.nombre.trim() || d.archivo.name}» añadido.`);
        if (!ok) return;
        setModalDocumento(null);
        await recargarDocumentos();
      };
      const quitarDocumentoAnadido = async (id) => {
        const ok = await ejecutar(() => pres.quitarDocumento(id).then(() => true), 'Documento quitado.', 'info');
        if (ok) await recargarDocumentos();
      };

      const sinRespuesta = (p) => ['Enviado a Cliente', 'Pendiente de Firma'].includes(p.estado) && (p.diasSinRespuesta || 0) >= DIAS_RECORDATORIO;
      // Cada presupuesto se abre con sus datos de la API (y sus versiones anteriores, para comparar)
      const [abriendo, setAbriendo] = useState(false);
      const abrirPresupuesto = async (p) => {
        if (p && p._id && p._id !== presupuesto._id) {
          setAbriendo(true);
          const r = await ejecutar(() => pres.abrir(p._id));
          setAbriendo(false);
          if (!r) return;
          setPresupuesto(r.presupuesto);
          setFormularioPresupuesto(r.presupuesto);
          setVersiones(r.versiones);
          setModoEdicion(false);
          setEsNuevo(false);
          setHayCambiosSinGuardar(false);
        }
        setVistaActual('detalle');
        // La pestaña viene en la URL (#/presupuestos/PRE-…/condiciones): así sobrevive a F5
        const [, , codigoUrl, pestanaUrl] = window.location.hash.split('/');
        setPestanaActiva(p && decodeURIComponent(codigoUrl || '') === p.id && PESTANAS_URL.includes(pestanaUrl) ? pestanaUrl : 'resumen');
      };

      // Documentos del presupuesto: se pueden eliminar y volver a generar
      const [docsPresupuesto, setDocsPresupuesto] = useState(['propuesta', 'escandallo']);
      const [docABorrar, setDocABorrar] = useState(null);

      // Revisión, propuesta, aceptar/rechazar, petición y versiones
      const [modalRevision, setModalRevision] = useState(false);
      // La revisión la hace el servidor (la misma que al enviar); con cambios sin guardar, la de la pantalla.
      const [revisionServidor, setRevisionServidor] = useState(null);
      const [modalPropuesta, setModalPropuesta] = useState(false);
      const [modalAceptar, setModalAceptar] = useState(null);
      const [modalRechazo, setModalRechazo] = useState(null);
      const [modalPeticion, setModalPeticion] = useState(false);
      const [inicioPeticion, setInicioPeticion] = useState('');
      // Reparto en peticiones: una por puesto; un puesto se puede dividir (otro turno, otras fechas)
      const [repartoPeticiones, setRepartoPeticiones] = useState([]);
      const motivosRechazo = pres.catalogos?.motivosRechazo ?? [];
      const [versiones, setVersiones] = useState([]);
      const [versionAComparar, setVersionAComparar] = useState(null);

      const [pestanaActiva, setPestanaActiva] = useState('resumen'); // 'resumen' | 'empresa' | 'posiciones' (con costes internos y extras) | 'condiciones' | 'historial' | 'documentos' | 'auditoria'

      // Rol de usuario (Dirección con costes/márgenes, Comercial con datos sensibles ocultos/limitados)
      const [rolUsuario, setRolUsuario] = useState('direccion'); // 'direccion' | 'comercial'
      // En real, el rol sale de los permisos: quien ve costes y margen (quotes.view_costs) lo ve como dirección; aprobar
      // el margen es quotes.approve_margin.
      const puedeAprobar = DEMO || !!pres.catalogos?.puedeAprobar;
      useEffect(() => { if (!DEMO && pres.catalogos) setRolUsuario(pres.catalogos.puedeVerCostes ? 'direccion' : 'comercial'); }, [pres.catalogos?.puedeVerCostes]);

      // Estado del presupuesto principal
      const [presupuesto, setPresupuesto] = useState(presupuestoVacio);
      
      // Estado de edición global
      const [modoEdicion, setModoEdicion] = useState(false);
      const [formularioPresupuesto, setFormularioPresupuesto] = useState(presupuestoVacio);
      const [cambiosPendientes, setCambiosPendientes] = useState([]);
      const [hayCambiosSinGuardar, setHayCambiosSinGuardar] = useState(false);
      // Enlace directo a un presupuesto (#/presupuestos/PRE-…), por ejemplo desde una petición
      const enlaceDe = () => (window.location.hash.startsWith('#/presupuestos/') ? window.location.hash.split('/')[2] || '' : '');
      const [enlace, setEnlace] = useState(enlaceDe);
      // «Atrás» desde un presupuesto (#/presupuestos): vuelve al listado, salvo con cambios sin guardar
      const sinGuardarRef = useRef(false);
      sinGuardarRef.current = modoEdicion && hayCambiosSinGuardar;
      useAvisoSinGuardar(modoEdicion && hayCambiosSinGuardar);
      useEffect(() => {
        const alCambiar = () => {
          if (!window.location.hash.startsWith('#/presupuestos')) return;
          const codigo = enlaceDe();
          if (codigo) { setEnlace(codigo); return; }
          if (sinGuardarRef.current) {
            window.history.go(1);
            mostrarToast('Guarda o cancela los cambios antes de salir del presupuesto.', 'info');
            return;
          }
          setVistaActual('listado');
        };
        window.addEventListener('hashchange', alCambiar);
        return () => window.removeEventListener('hashchange', alCambiar);
      }, []);
      useEffect(() => {
        if (!enlace || !listado.length) return;
        const p = listado.find(x => x.id === decodeURIComponent(enlace));
        setEnlace('');
        if (p) abrirPresupuesto(p);
        else window.history.replaceState(null, '', '#/presupuestos');
      }, [enlace, listado]);
      // La URL sigue a lo que hay abierto (#/presupuestos/PRE-…), para enlazarlo y volver con «atrás»
      useEffect(() => {
        if (enlace || !window.location.hash.startsWith('#/presupuestos')) return;
        const base = vistaActual === 'detalle' && !esNuevo && presupuesto.id ? `#/presupuestos/${presupuesto.id}` : '#/presupuestos';
        const destino = base !== '#/presupuestos' && pestanaActiva !== 'resumen' && PESTANAS_URL.includes(pestanaActiva) ? `${base}/${pestanaActiva}` : base;
        if (window.location.hash === destino) return;
        // Cambiar de pestaña no deja paso en el historial; abrir otro presupuesto, sí
        if (window.location.hash.split('/').slice(0, 3).join('/') === base) window.history.replaceState(null, '', destino);
        else window.history.pushState(null, '', destino);
      }, [vistaActual, presupuesto.id, esNuevo, pestanaActiva]);
      const [estadoGuardado, setEstadoGuardado] = useState('guardado'); // 'guardado' | 'guardando' | 'incompleto' | 'revision' | 'error'
      
      // Paneles laterales (Drawers) y Modales
      const [drawerPosicionAbierto, setDrawerPosicionAbierto] = useState(false);
      const [posicionEnEdicion, setPosicionEnEdicion] = useState(null); // null = nuevo
      
      const [drawerConceptoAbierto, setDrawerConceptoAbierto] = useState(false);
      const [conceptoEnEdicion, setConceptoEnEdicion] = useState(null);

      const [modalResumenCambiosAbierto, setModalResumenCambiosAbierto] = useState(false);
      const [modalConfirmarEliminarPosicion, setModalConfirmarEliminarPosicion] = useState(null);
      const [modalConfirmarConvenio, setModalConfirmarConvenio] = useState(null);
      const [modalNuevaVersionAbierto, setModalNuevaVersionAbierto] = useState(false);

      useEffect(() => {
        setRevisionServidor(null);
        if (!modalRevision || !presupuesto._id || hayCambiosSinGuardar) return;
        let vigente = true;
        pres.revisar(presupuesto).then((r) => vigente && setRevisionServidor(r), () => {});
        return () => { vigente = false; };
      }, [modalRevision]);

      // Parámetros retributivos del puesto: salen de la tabla del convenio (convenio + categoría). Al abrir el panel solo
      // se lee la tabla (etiqueta «Del convenio» y mínimo); al cambiar convenio o categoría, se vuelven a cargar los
      // campos que no se hayan cambiado a mano. Las categorías salen de la tabla vigente del convenio.
      const [tablaConvenio, setTablaConvenio] = useState(null);
      const ultimaTabla = useRef('');
      const claveTabla = posicionEnEdicion ? `${posicionEnEdicion.convenio}|${posicionEnEdicion.categoria}` : '';
      useEffect(() => { if (posicionEnEdicion?.convenio) pres.cargarCategorias(posicionEnEdicion.convenio); }, [posicionEnEdicion?.convenio]);
      useEffect(() => {
        if (!posicionEnEdicion) { ultimaTabla.current = ''; return; }
        const abriendoPuesto = !ultimaTabla.current.startsWith(`${posicionEnEdicion.id}#`);
        ultimaTabla.current = `${posicionEnEdicion.id}#${claveTabla}`;
        let vigente = true;
        pres.salarioConvenio(posicionEnEdicion.convenio, posicionEnEdicion.categoria).then((t) => {
          if (!vigente) return;
          setTablaConvenio(t);
          setPosicionEnEdicion(prev => {
            if (!prev) return prev;
            const manuales = prev.camposManuales || [];
            const valores = !t || abriendoPuesto ? {} : Object.fromEntries(Object.entries(t.valores).filter(([k]) => !manuales.includes(k)));
            return { ...prev, ...valores, minimoConvenioHora: t?.minimoHora ?? null, versionConvenio: t?.versionConvenio ?? null, periodoConvenio: t?.periodo ?? null };
          });
        }, () => vigente && setTablaConvenio(null));
        return () => { vigente = false; };
      }, [claveTabla, posicionEnEdicion?.id]);
      const cambiarRetribucion = (campo, valor) => setPosicionEnEdicion(prev => ({ ...prev, [campo]: valor, camposManuales: [...new Set([...(prev.camposManuales || []), campo])] }));
      const volverAlConvenio = () => tablaConvenio && setPosicionEnEdicion(prev => ({ ...prev, ...tablaConvenio.valores, camposManuales: [] }));
      const salarioHoraDe = (p) => ((Number(p.salarioBaseAnual) || 0) + (Number(p.plusConvenioMes) || 0) * 12) / (Number(p.horasAnuales) || 1784);

      // Toast feedback
      const [toast, setToast] = useState(null);

      const mostrarToast = (mensaje, tipo = 'exito') => {
setToast({ mensaje, tipo });
setTimeout(() => setToast(null), 4000);
      };

      // Control de autoguardado simulado cuando hay cambios
      useEffect(() => {
if (modoEdicion && hayCambiosSinGuardar) {
  const timer = setTimeout(() => {
    // simular guardado en borrador en background
    setEstadoGuardado('borrador_auto');
  }, 5000);
  return () => clearTimeout(timer);
}
      }, [hayCambiosSinGuardar, modoEdicion, formularioPresupuesto]);

      // Comprobar si el presupuesto está completo para emitir
      const estaCompleto = useMemo(() => {
const p = formularioPresupuesto;
if (!p.titulo || !p.cliente || !p.comercial || !p.fechaValidez) return false;
if (!p.posiciones || p.posiciones.length === 0) return false;
return p.posiciones.every(pos => pos.tarifaHoraOfertada > 0 && pos.salarioBaseAnual > 0);
      }, [formularioPresupuesto]);

      // Presupuesto nuevo: empieza vacío, en la pestaña Empresa
      const handleNuevoPresupuesto = () => {
        const nuevo = presupuestoVacio();
        setPresupuesto(nuevo);
        setFormularioPresupuesto(JSON.parse(JSON.stringify(nuevo)));
        setModoEdicion(true);
        setEsNuevo(true);
        setHayCambiosSinGuardar(false);
        setPestanaActiva('empresa');
        setVistaActual('detalle');
      };

      // Desde la ficha de una empresa («Crear presupuesto»): presupuesto nuevo con la empresa y su contacto ya puestos
      // (Cuando ya se han cargado las empresas: la empresa sale de la API.)
      const catalogosListos = !!pres.catalogos;
      useEffect(() => {
        if (!catalogosListos) return;
        const t = recogerTraspaso(CLAVE_PRESUPUESTO_EMPRESA);
        if (!t) return;
        const e = EMPRESAS_CLIENTE.find(x => (t.id && x.id === t.id) || (t.cif && x.cif === t.cif) || x.nombre === t.nombre);
        if (!e) { mostrarToast(`No se encuentra ${t.nombre} en las empresas de esta sucursal.`, 'error'); return; }
        const c = e.contactos.find(x => t.contacto && x.nombre === t.contacto.nombre) || e.contactos[0];
        const nuevo = {
          ...presupuestoVacio(),
          empresaId: e.id, cliente: e.nombre, cif: e.cif, sector: e.sector, ciudad: e.ciudad, convenioEmpresa: e.convenio,
          contactoId: c?.id || '', contacto: c ? `${c.nombre}${c.cargo ? ` (${c.cargo})` : ''}` : '', emailContacto: c?.email || '', telefonoContacto: c?.telefono || '',
          comercial: COMERCIALES.includes(t.comercial) ? t.comercial : e.comercial,
        };
        setPresupuesto(nuevo);
        setFormularioPresupuesto(JSON.parse(JSON.stringify(nuevo)));
        setModoEdicion(true);
        setEsNuevo(true);
        setHayCambiosSinGuardar(false);
        setPestanaActiva('empresa');
        setVistaActual('detalle');
        mostrarToast(`Presupuesto nuevo para ${e.nombre}: revisa el contacto y sigue con los puestos`, 'exito');
      }, [catalogosListos]);

      const ajustarConceptoPuesto = (posId, conceptoId, cambio) => {
        setFormularioPresupuesto(prev => ({
          ...prev,
          posiciones: prev.posiciones.map(p => (p.id === posId
            ? { ...p, conceptos: { ...(p.conceptos || {}), [conceptoId]: { aplica: true, valor: '', ...(p.conceptos?.[conceptoId] || {}), ...cambio } } }
            : p)),
        }));
        setHayCambiosSinGuardar(true);
      };

      const actualizarVarios = (cambios) => {
        setFormularioPresupuesto(prev => ({ ...prev, ...cambios }));
        setHayCambiosSinGuardar(true);
      };

      // Iniciar edición
      const handleIniciarEdicion = () => {
if (presupuesto.estado === 'Enviado a Cliente' || presupuesto.estado === 'Pendiente de Firma' || presupuesto.estado === 'Firmado / Aceptado') {
  // Si está cerrado o enviado, abrir flujo de nueva versión editable
  setModalNuevaVersionAbierto(true);
} else {
  setFormularioPresupuesto(JSON.parse(JSON.stringify(presupuesto)));
  setModoEdicion(true);
  setHayCambiosSinGuardar(false);
  setEstadoGuardado('guardado');
  mostrarToast('Modo edición activado. Modifica datos, posiciones o conceptos.', 'info');
}
      };

      // Crear nueva versión editable a partir de uno cerrado (la API guarda la anterior entera, para comparar)
      const handleCrearNuevaVersion = async () => {
        const r = await ejecutar(() => pres.nuevaVersion(presupuesto), (x) => `Nueva versión editable creada: ${x.presupuesto.codigoVersion}`);
        setModalNuevaVersionAbierto(false);
        if (!r) return;
        setPresupuesto(r.presupuesto);
        setFormularioPresupuesto(JSON.parse(JSON.stringify(r.presupuesto)));
        setVersiones(r.versiones);
        setModoEdicion(true);
        setHayCambiosSinGuardar(false);
      };

      // Cancelar edición
      const handleCancelarEdicion = () => {
if (esNuevo) {
  // Un presupuesto nuevo que no se ha guardado se descarta y se vuelve al listado
  setEsNuevo(false);
  setModoEdicion(false);
  setPresupuesto(presupuestoVacio());
  setFormularioPresupuesto(presupuestoVacio());
  setVistaActual('listado');
  return;
}
if (hayCambiosSinGuardar) {
  if (confirm('Tienes cambios sin guardar. ¿Deseas descartarlos y volver a la versión anterior?')) {
    setFormularioPresupuesto(JSON.parse(JSON.stringify(presupuesto)));
    setModoEdicion(false);
    setHayCambiosSinGuardar(false);
    mostrarToast('Edición cancelada.', 'info');
  }
} else {
  setModoEdicion(false);
}
      };

      // Detectar diferencias para el Diff Modal
      const calcularDiferencias = () => {
const diffs = [];
const orig = presupuesto;
const edit = formularioPresupuesto;

if (orig.titulo !== edit.titulo) diffs.push({ campo: 'Título del servicio', anterior: orig.titulo, nuevo: edit.titulo });
if (orig.cliente !== edit.cliente) diffs.push({ campo: 'Empresa cliente', anterior: orig.cliente, nuevo: edit.cliente });
if (orig.contacto !== edit.contacto) diffs.push({ campo: 'Contacto destinatario', anterior: orig.contacto, nuevo: edit.contacto });
if (orig.comercial !== edit.comercial) diffs.push({ campo: 'Comercial responsable', anterior: orig.comercial, nuevo: edit.comercial });
if (orig.fechaValidez !== edit.fechaValidez) diffs.push({ campo: 'Fecha de validez', anterior: fecha(orig.fechaValidez), nuevo: fecha(edit.fechaValidez) });
if (orig.modalidad !== edit.modalidad) diffs.push({ campo: 'Modalidad ETT', anterior: orig.modalidad, nuevo: edit.modalidad });
if (orig.formaPago !== edit.formaPago) diffs.push({ campo: 'Forma de pago', anterior: orig.formaPago, nuevo: edit.formaPago });
if (orig.garantiaSustitucion !== edit.garantiaSustitucion) diffs.push({ campo: 'Garantía de sustitución', anterior: orig.garantiaSustitucion, nuevo: edit.garantiaSustitucion });

// Diferencias en posiciones
if (orig.posiciones.length !== edit.posiciones.length) {
  diffs.push({
    campo: 'Número de puestos',
    anterior: `${orig.posiciones.length} puesto(s)`,
    nuevo: `${edit.posiciones.length} puesto(s)`
  });
}

edit.posiciones.forEach((pos, idx) => {
  const posOrig = orig.posiciones.find(p => p.id === pos.id);
  if (!posOrig) {
    diffs.push({ campo: `Nuevo puesto añadido`, anterior: '—', nuevo: `${pos.nombre} (${eurosHora(pos.tarifaHoraOfertada)})` });
  } else {
    if (posOrig.tarifaHoraOfertada !== pos.tarifaHoraOfertada) {
      diffs.push({ campo: `Tarifa [${pos.nombre}]`, anterior: eurosHora(posOrig.tarifaHoraOfertada), nuevo: eurosHora(pos.tarifaHoraOfertada) });
    }
    if (posOrig.salarioBaseAnual !== pos.salarioBaseAnual) {
      diffs.push({ campo: `Salario Base [${pos.nombre}]`, anterior: importe(posOrig.salarioBaseAnual), nuevo: importe(pos.salarioBaseAnual) });
    }
    if (posOrig.convenio !== pos.convenio) {
      diffs.push({ campo: `Convenio [${pos.nombre}]`, anterior: posOrig.convenio, nuevo: pos.convenio });
    }
  }
});

// Diferencias en conceptos
if (orig.conceptosEscandallo.length !== edit.conceptosEscandallo.length) {
  diffs.push({
    campo: 'Conceptos del escandallo',
    anterior: `${orig.conceptosEscandallo.length} conceptos`,
    nuevo: `${edit.conceptosEscandallo.length} conceptos`
  });
}

return diffs;
      };

      // Solicitar guardar cambios (abre diff modal)
      const handleSolicitarGuardar = () => {
const diffs = calcularDiferencias();
setCambiosPendientes(diffs);
setModalResumenCambiosAbierto(true);
      };

      // Confirmar y aplicar guardado definitivo
      const handleConfirmarGuardar = async (guardarComoBorrador = false) => {
        setEstadoGuardado('guardando');
        const estado = guardarComoBorrador ? 'Borrador' : (estaCompleto ? 'En preparación' : 'Borrador');
        const quoteId = await ejecutar(() => pres.guardar(formularioPresupuesto, estado, presupuesto));
        if (!quoteId) { setEstadoGuardado('error'); return; }
        const { presupuesto: d, versiones: v } = await pres.abrir(quoteId);
        mostrarToast(esNuevo || !presupuesto._id ? `Presupuesto ${d.id} creado.` : 'Presupuesto guardado y registrado en el historial.', 'exito');
        setPresupuesto(d);
        setFormularioPresupuesto(d);
        setVersiones(v);
        setEsNuevo(false);
        setModoEdicion(false);
        setHayCambiosSinGuardar(false);
        setEstadoGuardado('guardado');
        setModalResumenCambiosAbierto(false);
      };

      // Guardar directamente como borrador (permite datos incompletos)
      const handleGuardarComoBorradorDirecto = () => handleConfirmarGuardar(true);

      // Actualizar campos del presupuesto en formulario
      const handleActualizarCampoPresupuesto = (campo, valor) => {
setFormularioPresupuesto(prev => ({
  ...prev,
  [campo]: valor
}));
setHayCambiosSinGuardar(true);
      };

      // ==========================================
      // GESTIÓN DE POSICIONES
      // ==========================================
      const handleAbrirDrawerPosicion = (pos = null) => {
if (!modoEdicion) {
  setFormularioPresupuesto(JSON.parse(JSON.stringify(presupuesto)));
  setModoEdicion(true);
}
if (pos) {
  setPosicionEnEdicion(JSON.parse(JSON.stringify(pos)));
} else {
  // Nueva posición default
  setPosicionEnEdicion({
    id: `pos-${Date.now()}`,
    nombre: '',
    convenio: formularioPresupuesto.convenioEmpresa || presupuesto.convenioEmpresa || 'otro',
    convenioCustom: '',
    categoria: (CATALOGOS.categorias[formularioPresupuesto.convenioEmpresa] || CATALOGOS.categorias.default)[0].id, // 'otro' hasta que lleguen las de su convenio
    categoriaCustom: '',
    grupoNivel: 'g4',
    grupoNivelCustom: '',
    camposManuales: [],
    salarioBaseAnual: 0,
    plusConvenioMes: 0,
    pagasAnuales: 14,
    horasAnuales: 1784,
    horasDiaCalculo: 8,
    coeficienteParcialidad: 1.0,
    tarifaHoraOfertada: 0,
    tarifaJornadaManual: null,
    vacacionesDiasAnio: 30,
    personas: 1,
    horasPersona: 160,
    extras: copiarExtras(formularioPresupuesto.extrasDefecto || presupuesto.extrasDefecto),
    descripcionTareas: ''
  });
}
setDrawerPosicionAbierto(true);
      };

      const handleGuardarPosicion = (posData) => {
if (!posData.nombre || !posData.tarifaHoraOfertada) {
  alert('Por favor indica al menos el nombre del puesto y la tarifa ofertada.');
  return;
}
// Por debajo del convenio de la empresa usuaria no se puede pagar (art. 11 de la Ley 14/1994): no hay aprobación que lo permita
const porHora = salarioHoraDe(posData);
if (posData.minimoConvenioHora != null && porHora + 0.005 < posData.minimoConvenioHora) {
  mostrarToast(`El salario (${euros(porHora)}) está por debajo del convenio (${euros(posData.minimoConvenioHora)}). Súbelo: no se puede pagar menos que el convenio.`, 'error');
  return;
}

const existe = formularioPresupuesto.posiciones.some(p => p.id === posData.id);
let nuevasPosiciones;
if (existe) {
  nuevasPosiciones = formularioPresupuesto.posiciones.map(p => p.id === posData.id ? posData : p);
} else {
  nuevasPosiciones = [...formularioPresupuesto.posiciones, posData];
}

setFormularioPresupuesto(prev => ({
  ...prev,
  posiciones: nuevasPosiciones
}));
setHayCambiosSinGuardar(true);
setDrawerPosicionAbierto(false);
setPosicionEnEdicion(null);
mostrarToast(existe ? 'Puesto actualizado.' : 'Nuevo puesto añadido al presupuesto.', 'exito');
      };

      const handleDuplicarPosicion = (pos) => {
if (!modoEdicion) {
  setFormularioPresupuesto(JSON.parse(JSON.stringify(presupuesto)));
  setModoEdicion(true);
}
const copia = {
  ...pos,
  id: `pos-${Date.now()}`,
  nombre: `${pos.nombre} (Copia)`
};
setFormularioPresupuesto(prev => ({
  ...prev,
  posiciones: [...prev.posiciones, copia]
}));
setHayCambiosSinGuardar(true);
mostrarToast(`Puesto "${pos.nombre}" duplicado con éxito.`, 'exito');
      };

      const handleEliminarPosicion = (posId) => {
setModalConfirmarEliminarPosicion(posId);
      };

      const confirmarEliminacionPosicion = () => {
const nuevasPos = formularioPresupuesto.posiciones.filter(p => p.id !== modalConfirmarEliminarPosicion);
setFormularioPresupuesto(prev => ({
  ...prev,
  posiciones: nuevasPos
}));
setHayCambiosSinGuardar(true);
setModalConfirmarEliminarPosicion(null);
mostrarToast('Posición eliminada del presupuesto.', 'info');
      };

      // ==========================================
      // GESTIÓN DE CONCEPTOS DE ESCANDALLO
      // ==========================================
      const handleAbrirDrawerConcepto = (concepto = null) => {
if (concepto?.esObligatorioLegal) {
  mostrarToast('La Seguridad Social y la indemnización las fija la ley: los tipos de cotización son los de la ETT y el AT/EP sale del CNAE del cliente.', 'info');
  return;
}
if (!modoEdicion) {
  setFormularioPresupuesto(JSON.parse(JSON.stringify(presupuesto)));
  setModoEdicion(true);
}
if (concepto) {
  setConceptoEnEdicion(JSON.parse(JSON.stringify(concepto)));
} else {
  setConceptoEnEdicion({
    id: `c-${Date.now()}`,
    nombre: '',
    tipo: 'porcentaje',
    tipoCustom: '',
    valor: 1.5,
    baseCalculo: 'salario_bruto_hora',
    baseCalculoCustom: '',
    esObligatorioLegal: false,
    descripcion: ''
  });
}
setDrawerConceptoAbierto(true);
      };

      const handleGuardarConcepto = (conceptoData) => {
if (!conceptoData.nombre || conceptoData.valor === '' || isNaN(Number(conceptoData.valor))) {
  alert('Por favor ingresa un nombre y un valor numérico válido para el concepto.');
  return;
}
const existe = formularioPresupuesto.conceptosEscandallo.some(c => c.id === conceptoData.id);
let nuevosConceptos;
if (existe) {
  nuevosConceptos = formularioPresupuesto.conceptosEscandallo.map(c => c.id === conceptoData.id ? conceptoData : c);
} else {
  nuevosConceptos = [...formularioPresupuesto.conceptosEscandallo, conceptoData];
}

setFormularioPresupuesto(prev => ({
  ...prev,
  conceptosEscandallo: nuevosConceptos
}));
setHayCambiosSinGuardar(true);
setDrawerConceptoAbierto(false);
setConceptoEnEdicion(null);
mostrarToast(existe ? 'Concepto económico actualizado.' : 'Nuevo concepto añadido al escandallo.', 'exito');
      };

      const handleEliminarConcepto = (conceptoId) => {
const concepto = formularioPresupuesto.conceptosEscandallo.find(c => c.id === conceptoId);
if (concepto && concepto.recomendado) {
  alert('Este concepto va siempre en el presupuesto. Si un puesto no lo necesita, desmárcalo en ese puesto.');
  return;
}
if (concepto && concepto.esObligatorioLegal) {
  alert('Este concepto es de cumplimiento legal obligatorio para ETT (Seguridad Social o Indemnización legal) y no puede eliminarse.');
  return;
}
if (confirm(`¿Deseas eliminar el concepto "${concepto?.nombre}"?`)) {
  const nuevos = formularioPresupuesto.conceptosEscandallo.filter(c => c.id !== conceptoId);
  setFormularioPresupuesto(prev => ({
    ...prev,
    conceptosEscandallo: nuevos
  }));
  setHayCambiosSinGuardar(true);
  mostrarToast('Concepto eliminado del escandallo.', 'info');
}
      };

      // Cálculos globales agregados
      const datosActivos = modoEdicion ? formularioPresupuesto : presupuesto;
      // Datos de la ETT (Mi ETT) para la propuesta al cliente: nombre, CIF y n.º de autorización.
      const [ettPropuesta, setEttPropuesta] = useState(null);
      const companyIdPropuesta = datosActivos?._companyId;
      useEffect(() => {
        if (!companyIdPropuesta) { setEttPropuesta(null); return; }
        let vivo = true;
        pres.datosEtt(companyIdPropuesta).then((d) => { if (vivo) setEttPropuesta(d); }, () => {});
        return () => { vivo = false; };
      }, [companyIdPropuesta]);
      const calculosPosiciones = useMemo(() => {
return datosActivos.posiciones.map(pos => ({
  pos,
  eco: calcularEconomiaPosicion(pos, datosActivos.conceptosEscandallo, margenDe(datosActivos))
}));
      }, [datosActivos]);

      const totalesAgregados = useMemo(() => {
        const tot = totalesDe(datosActivos);
        return { ...tot, margenMedioEur: tot.tarifaMedia - tot.costeMedio };
      }, [datosActivos]);

      // Render de etiqueta de estado
      // Demo: ver el presupuesto como dirección (con costes) o como comercial (sin costes).
      const selectorRol = DEMO && (
        <Select value={rolUsuario} onChange={(e) => setRolUsuario(e.target.value)} aria-label="Ver como">
          <option value="direccion">Ver como dirección</option>
          <option value="comercial">Ver como comercial</option>
        </Select>
      );

      const renderBadgeEstado = (estado) => {
        const tonos = {
          'Borrador': 'neutral',
          'En preparación': 'warning',
          'Enviado a Cliente': 'info',
          'Pendiente de Firma': 'info',
          'Firmado / Aceptado': 'success',
          'Rechazado': 'danger',
          'Sustituido': 'neutral',
          'Obsoleto': 'neutral',
        };
        const textos = { 'Enviado a Cliente': 'Enviado', 'Pendiente de Firma': 'Pendiente de firma', 'Firmado / Aceptado': 'Aceptado' };
        return <Badge tone={tonos[estado] || 'neutral'} dot>{textos[estado] || estado}</Badge>;
      };

      if (pres.estado === 'cargando') return <CargandoPagina texto="Cargando presupuestos" />;
      if (pres.estado === 'error') {
        return (
          <Page>
            <ErrorCarga titulo="No se han podido cargar los presupuestos" mensaje={pres.error} onReintentar={pres.reintentar} />
          </Page>
        );
      }
      // Lo que aún no se hace de verdad (correo saliente, firma electrónica): en real, «Disponible próximamente».
      const soloDemo = (mensajeDemo, que) => mostrarToast(DEMO ? mensajeDemo : `Disponible próximamente: ${que}.`, DEMO ? 'exito' : 'info');
      // La propuesta en PDF la genera el servidor; el escandallo en Excel aún no.
      const descargarGenerado = async (tipo) => {
        if (!presupuesto._id) { mostrarToast('Guarda el presupuesto para generar sus documentos.', 'info'); return; }
        if (tipo !== 'propuesta') { mostrarToast('Disponible próximamente: el escandallo interno en Excel.', 'info'); return; }
        const hay = await ejecutar(() => pres.abrirPropuestaPdf(presupuesto));
        if (hay === false) mostrarToast('En la demo no se genera el PDF: mira la vista previa.', 'info');
      };
      const descargarAnadido = async (d) => {
        const hay = await ejecutar(() => pres.descargarDocumento(d.id));
        if (hay === false) mostrarToast('En la demo los documentos de ejemplo no tienen fichero.', 'info');
      };

      return (
<div className="min-h-full flex flex-col">
  

  {/* Toast Notification */}
  {toast && (
    <div className="fixed bottom-5 right-5 z-50 animate-bounce shadow-lg">
      <div className={`px-4 py-3 rounded-lg text-sm font-medium flex items-center gap-2.5 shadow-lg border ${
        toast.tipo === 'exito' ? 'bg-emerald-900 text-emerald-100 border-emerald-700' :
        toast.tipo === 'error' ? 'bg-rose-900 text-rose-100 border-rose-700' :
        'bg-slate-900 text-slate-100 border-slate-700'
      }`}>
        {toast.tipo === 'exito' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
        {toast.tipo === 'error' && <AlertTriangle className="w-4 h-4 text-rose-400" />}
        {toast.tipo === 'info' && <Info className="w-4 h-4 text-blue-400" />}
        <span>{toast.mensaje}</span>
        <button onClick={() => setToast(null)} className="ml-2 text-slate-400 hover:text-white">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )}

  {vistaActual === 'listado' && (
    <Page>
      <PageHeader
        title="Presupuestos"
        count={listado.length}
        subtitle="Propuestas a clientes con tarifas por puesto y márgenes."
        actions={
          <>
            {selectorRol}
            <Button variant="primary" icon={Plus} onClick={handleNuevoPresupuesto}>
              Nuevo presupuesto
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 p-3 border-b border-slate-200">
          <SearchInput className="flex-1 min-w-[220px] max-w-sm" value={busquedaPresupuestos} onChange={setBusquedaPresupuestos} placeholder="Buscar por cliente, título o código..." />
          <Select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
            <option value="todos">Todos los estados</option>
            {ESTADOS_PIPELINE.map(s => <option key={s.estado} value={s.estado}>{s.texto || s.estado}</option>)}
          </Select>
          <Select value={filtroComercial} onChange={(e) => setFiltroComercial(e.target.value)}>
            <option value="todos">Todos los comerciales</option>
            {[...new Set(listado.map(p => p.comercial))].sort().map(c => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Select value={filtroValidez} onChange={(e) => setFiltroValidez(e.target.value)}>
            <option value="todas">Cualquier validez</option>
            <option value="vigentes">Vigentes</option>
            <option value="pronto">Caducan en 7 días</option>
            <option value="caducados">Caducados</option>
          </Select>
          {hayFiltrosListado && (
            <Button size="sm" variant="ghost" icon={X} onClick={limpiarFiltrosListado}>Limpiar</Button>
          )}
          <div className="ml-auto">
            <Segmented
              value={vistaListado}
              onChange={setVistaListado}
              options={[
                { id: 'tabla', title: 'Ver como tabla', icon: List },
                { id: 'pipeline', title: 'Ver por estados (pipeline)', icon: SquareKanban },
              ]}
            />
          </div>
        </div>

        {listadoFiltrado.length === 0 ? (
          <EmptyState icon={FileText} title="No hay presupuestos con estos filtros" action={<Button onClick={limpiarFiltrosListado}>Limpiar filtros</Button>} />
        ) : vistaListado === 'pipeline' ? (
          <div className="p-3">
            <PipelinePresupuestos lista={listadoFiltrado} onAbrir={abrirPresupuesto} onMover={moverPresupuesto} />
          </div>
        ) : (<>
          {/* Móvil: una tarjeta por presupuesto, con importe, estado y validez (la tabla, desde md) */}
          <ul className="md:hidden divide-y divide-slate-100">
            {listadoFiltrado.map(p => (
              <li key={p.id}>
                <button type="button" onClick={() => abrirPresupuesto(p)} className="w-full text-left px-4 py-3 hover:bg-slate-50 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-700">{p.id}</span>
                    {renderBadgeEstado(p.estado)}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-slate-900">{p.cliente}</div>
                    <div className="text-[11px] text-slate-500 line-clamp-1">{p.titulo}</div>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="font-semibold text-slate-900">{eurosTotal(p.importe)}</span>
                    <span className="text-slate-600">{p.puestosCount} {p.puestosCount === 1 ? 'puesto' : 'puestos'} · {eurosHora(p.tarifaMedia)}</span>
                    {rolUsuario === 'direccion' && <span className="text-emerald-700">Margen {porcentaje(p.margenPct)}</span>}
                    <span className={estadoValidez(p.fechaValidez) === 'caducado' ? 'text-rose-600' : estadoValidez(p.fechaValidez) === 'pronto' ? 'text-amber-700' : 'text-slate-500'}>Válido hasta {fecha(p.fechaValidez)}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">{p.comercial}{sinRespuesta(p) && <span className="text-amber-700"> · Sin respuesta · {p.diasSinRespuesta} días</span>}</div>
                </button>
              </li>
            ))}
          </ul>
          <div className="hidden md:block overflow-x-auto">
            <table className="tabla-listado w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-2 px-3 font-medium">Presupuesto</th>
                  <th className="py-2 px-3 font-medium">Cliente</th>
                  <th className="py-2 px-3 font-medium">Comercial</th>
                  <th className="py-2 px-3 font-medium">Puestos</th>
                  <th className="py-2 px-3 font-medium text-right">Importe</th>
                  <th className="py-2 px-3 font-medium">Tarifa media</th>
                  {rolUsuario === 'direccion' && <th className="py-2 px-3 font-medium">Margen</th>}
                  <th className="py-2 px-3 font-medium">Validez</th>
                  <th className="py-2 px-3 font-medium">Estado</th>
                  <th className="py-2 px-3" aria-label="Acciones"></th>
                </tr>
              </thead>
              <tbody>
                {listadoFiltrado.map(p => (
                  <tr key={p.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 cursor-pointer" onClick={() => abrirPresupuesto(p)}>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-700">{p.id}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{p.cliente}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-1">{p.titulo}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">{p.comercial}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">{p.puestosCount}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right font-medium text-slate-900">{eurosTotal(p.importe)}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">{eurosHora(p.tarifaMedia)}</td>
                    {rolUsuario === 'direccion' && <td className="py-2.5 px-3 whitespace-nowrap text-emerald-700">{porcentaje(p.margenPct)}</td>}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className={estadoValidez(p.fechaValidez) === 'caducado' ? 'text-rose-600' : estadoValidez(p.fechaValidez) === 'pronto' ? 'text-amber-700' : 'text-slate-500'}>{fecha(p.fechaValidez)}</span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {renderBadgeEstado(p.estado)}
                      {sinRespuesta(p) && <div className="mt-1 text-[11px] text-amber-700">Sin respuesta · {p.diasSinRespuesta} días</div>}
                      {p.estado === 'Rechazado' && p.motivoRechazo && <div className="mt-1 text-[11px] text-slate-500">{p.motivoRechazo}</div>}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        {sinRespuesta(p) && (
                          <Button size="sm" icon={Send} onClick={() => soloDemo(`Recordatorio enviado a ${p.cliente}.`, 'el envío de recordatorios por correo')}>Recordar</Button>
                        )}
                        {p.estado === 'Firmado / Aceptado' && !(p.id === presupuesto.id ? presupuesto : p).peticionCreada && (
                          <Button size="sm" variant="primary" icon={ArrowUpRight} title="Abre el presupuesto para crear sus peticiones" onClick={() => abrirPresupuesto(p)}>Crear peticiones</Button>
                        )}
                        <Button size="sm" icon={p.esEditableDirecto ? Edit3 : Eye} onClick={() => abrirPresupuesto(p)}>
                          {p.esEditableDirecto ? 'Editar' : 'Ver'}
                        </Button>
                        <IconButton icon={Copy} title="Duplicar para otro cliente" onClick={() => handleDuplicarPresupuesto(p)} />
                        {p.estado !== 'Obsoleto' && <IconButton icon={Archive} title="Pasar a obsoleto y crear uno nuevo a partir de este" onClick={() => abrirObsoleto(p)} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>)}
      </Card>
    </Page>
  )}

  {/* ==========================================
      VISTA PRINCIPAL: DETALLE DEL PRESUPUESTO
     ========================================== */}
  {vistaActual === 'detalle' && (
    <div className="w-full px-4 sm:px-6 py-5 space-y-4">
      <PageHeader
        breadcrumbs={[{ label: 'Presupuestos', onClick: () => setVistaActual('listado') }, { label: datosActivos.codigoVersion }]}
        title={
          modoEdicion ? (
            <input
              type="text"
              value={formularioPresupuesto.titulo}
              onChange={(e) => handleActualizarCampoPresupuesto('titulo', e.target.value)}
              aria-label="Título del presupuesto"
              className={`${CAMPO} text-base font-semibold text-slate-900 w-[28rem] max-w-full`}
              placeholder="Nombre del servicio o campaña..."
            />
          ) : (
            presupuesto.titulo
          )
        }
        status={
          <>
            {renderBadgeEstado(datosActivos.estado)}
            {modoEdicion && (hayCambiosSinGuardar
              ? <Badge tone="warning" dot>Cambios sin guardar</Badge>
              : <Badge tone="success" icon={Check}>Guardado</Badge>)}
            {!datosActivos.esEditableDirecto && <Badge icon={Lock}>Versión cerrada</Badge>}
            {datosActivos.aprobacion?.estado === 'pendiente' && <Badge tone="warning" dot>Pendiente de aprobación</Badge>}
            {datosActivos.aprobacion?.estado === 'aprobada' && <Badge tone="success" icon={Check}>Margen aprobado</Badge>}
          </>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1"><Building2 className="w-3.5 h-3.5 text-slate-400" />{datosActivos.cliente}</span>
            <span className="inline-flex items-center gap-1"><User className="w-3.5 h-3.5 text-slate-400" />{datosActivos.contacto}</span>
            <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-slate-400" />Válido hasta {fecha(datosActivos.fechaValidez)}</span>
          </span>
        }
        actions={
          modoEdicion ? (
            <>
              <Button onClick={handleCancelarEdicion}>Cancelar</Button>
              <Button icon={Save} onClick={handleGuardarComoBorradorDirecto}>Guardar borrador</Button>
              <Button variant="primary" icon={Save} onClick={handleSolicitarGuardar}>Guardar cambios</Button>
            </>
          ) : (
            <>
              {selectorRol}
              {['Borrador', 'En preparación'].includes(datosActivos.estado) && (
                <>
                  <Button icon={Eye} onClick={() => setModalPropuesta(true)}>Vista previa</Button>
                  <Button icon={Edit3} onClick={handleIniciarEdicion}>Editar</Button>
                  <Button variant="primary" icon={Send} onClick={() => setModalRevision(true)}>Enviar al cliente</Button>
                </>
              )}
              {['Enviado a Cliente', 'Pendiente de Firma'].includes(datosActivos.estado) && (
                <>
                  <Button icon={X} onClick={() => setModalRechazo({ id: presupuesto.id })}>Rechazado</Button>
                  <Button icon={GitBranch} onClick={() => setModalNuevaVersionAbierto(true)}>Nueva versión</Button>
                  <Button variant="primary" icon={CheckCircle2} onClick={() => setModalAceptar({ id: presupuesto.id })}>Aceptado</Button>
                </>
              )}
              {datosActivos.estado === 'Firmado / Aceptado' && (datosActivos.peticionCreada ? (
                <Button icon={ArrowUpRight} onClick={() => { const l = datosActivos.peticionesCreadas || []; window.location.hash = l.length === 1 ? `#/peticiones/${l[0].codigo}` : '#/peticiones'; }}>Ver peticiones</Button>
              ) : (
                <Button variant="primary" icon={ArrowUpRight} onClick={abrirCrearPeticiones}>Crear peticiones</Button>
              ))}
              {['Rechazado', 'Sustituido'].includes(datosActivos.estado) && (
                <Button variant="primary" icon={GitBranch} onClick={() => setModalNuevaVersionAbierto(true)}>Nueva versión</Button>
              )}
              {datosActivos.estado === 'Obsoleto' && datosActivos.obsoleto?.sustituidoPor && (
                <Button variant="primary" icon={ArrowUpRight} onClick={() => abrirPorId(datosActivos.obsoleto.sustituidoPor)}>Ver {datosActivos.obsoleto.sustituidoPor}</Button>
              )}
            </>
          )
        }
      />

      {datosActivos.estado === 'Firmado / Aceptado' && !datosActivos.peticionCreada && !modoEdicion && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-emerald-900">
            <div className="font-semibold flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />El cliente ha aceptado el presupuesto</div>
            <div className="text-emerald-800">Ya puedes crear las peticiones: una por puesto, con sus tarifas y conceptos extra, sin volver a escribirlos.</div>
          </div>
          <Button variant="primary" icon={ArrowUpRight} onClick={abrirCrearPeticiones}>Crear peticiones</Button>
        </div>
      )}
      {datosActivos.estado === 'Obsoleto' && (
        <Notice tone="neutral" icon={Archive}>
          <strong>Presupuesto obsoleto</strong>{datosActivos.obsoleto ? ` desde el ${fecha(datosActivos.obsoleto.fecha)}: ${datosActivos.obsoleto.motivo.toLowerCase()}.` : '.'} Ya no se puede enviar ni aceptar; se queda para consultar.
          {datosActivos.obsoleto?.sustituidoPor && <> Lo sustituye <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={() => abrirPorId(datosActivos.obsoleto.sustituidoPor)}>{datosActivos.obsoleto.sustituidoPor}</button>.</>}
        </Notice>
      )}
      {datosActivos.creadoDesde && (
        <Notice tone="info" icon={Info}>
          Creado a partir de <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={() => abrirPorId(datosActivos.creadoDesde)}>{datosActivos.creadoDesde}</button>, que ha pasado a obsoleto. Revisa los datos antes de enviarlo.
        </Notice>
      )}

      {datosActivos.aprobacion?.estado === 'pendiente' && (
        <Notice tone="warning" icon={AlertTriangle}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span><strong>Pendiente de aprobación de dirección.</strong> {datosActivos.aprobacion.motivo}</span>
            {rolUsuario === 'direccion' && puedeAprobar ? (
              <span className="flex items-center gap-2">
                <Button size="sm" onClick={() => resolverAprobacion(false)}>Pedir cambios</Button>
                <Button size="sm" variant="primary" icon={Check} onClick={() => resolverAprobacion(true)}>Aprobar</Button>
              </span>
            ) : (
              <span className="text-[11px]">Dirección lo verá en su panel de Inicio.</span>
            )}
          </div>
        </Notice>
      )}
      {datosActivos.aprobacion?.estado === 'rechazada' && (
        <Notice tone="danger" icon={AlertCircle}>Dirección ha pedido cambios en el margen. Ajusta las tarifas y vuelve a pedir la aprobación.</Notice>
      )}
      {datosActivos.estado === 'Rechazado' && datosActivos.motivoRechazo && (
        <Notice tone="danger" icon={X}>Rechazado por: <strong>{datosActivos.motivoRechazo}</strong>{datosActivos.notasRechazo ? ` · ${datosActivos.notasRechazo}` : ''}</Notice>
      )}

      {datosActivos.posiciones.length === 0 ? (
        <Notice tone="info" icon={Info}>
          Este presupuesto aún no tiene puestos. La facturación, la tarifa media y el margen aparecerán al añadir el primero.
        </Notice>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiTile label="Facturación estimada" tone="accent" value={eurosTotal(totalesAgregados.facturacion)} hint={`${totalesAgregados.personas} personas · ${horasFmt(totalesAgregados.horas)} h · sin extras`} />
          {rolUsuario === 'direccion' ? (
            <KpiTile label="Margen total" tone={totalesAgregados.margenTotal < 0 ? 'danger' : 'success'} value={eurosTotal(totalesAgregados.margenTotal)} hint={`${pct(totalesAgregados.margenTotalPct)} de la facturación`} />
          ) : (
            <KpiTile label="Margen total" value="—" hint="Solo lo ve dirección" />
          )}
          <KpiTile label="Tarifa media" value={euros(totalesAgregados.tarifaMedia)} hint={rolUsuario === 'direccion' ? `Coste medio ${euros(totalesAgregados.costeMedio)}` : `${datosActivos.posiciones.length} puestos`} />
          <KpiTile
            label="Peticiones"
            value={datosActivos.peticionCreada || (datosActivos.estado === 'Firmado / Aceptado' ? 'Por crear' : 'Pendiente')}
            hint={datosActivos.peticionCreada ? 'Creadas desde este presupuesto' : datosActivos.estado === 'Firmado / Aceptado' ? 'Ya se puede crear' : 'Cuando el cliente lo acepte'}
          />
        </div>
      )}

      <Tabs
        active={pestanaActiva}
        onChange={setPestanaActiva}
        tabs={[
          { id: 'resumen', label: 'Resumen' },
          { id: 'empresa', label: 'Empresa', alert: !datosActivos.cliente },
          { id: 'posiciones', label: 'Posiciones', count: datosActivos.posiciones.length },
          { id: 'condiciones', label: 'Condiciones' },
          { id: 'historial', label: 'Versiones' },
          { id: 'documentos', label: 'Documentos' },
          { id: 'auditoria', label: 'Actividad' },
        ]}
      />

      {/* CONTENIDO DE LAS PESTAÑAS */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
        
        {/* ----------------------------------------------------
            PESTAÑA 1: RESUMEN COMERCIAL
           ---------------------------------------------------- */}
        {pestanaActiva === 'resumen' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-slate-200 gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Datos generales y empresa cliente</h3>
                <p className="text-xs text-slate-500">Parámetros principales de la oferta comercial y personas de contacto.</p>
              </div>
              {!modoEdicion && presupuesto.esEditableDirecto && (
                <button
                  onClick={handleIniciarEdicion}
                  className="px-3 py-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-200 flex items-center gap-1.5 self-start"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Editar Datos
                </button>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {[
                { icono: Building2, titulo: 'Empresa', lineas: [datosActivos.cliente || 'Sin empresa', datosActivos.cif, etiquetaConvenio(datosActivos.convenioEmpresa)] },
                { icono: User, titulo: 'Contacto', lineas: [datosActivos.contacto || 'Sin contacto', datosActivos.emailContacto, datosActivos.telefonoContacto] },
                { icono: Briefcase, titulo: 'Gestión comercial', lineas: [datosActivos.comercial || 'Sin comercial', datosActivos.fechaEmision && `Emitido el ${fecha(datosActivos.fechaEmision)}`, datosActivos.fechaValidez && `Válido hasta ${fecha(datosActivos.fechaValidez)}`] },
              ].map(b => (
                <div key={b.titulo} className="rounded-xl border border-slate-200 p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5"><b.icono className="w-4 h-4 text-slate-400" /> {b.titulo}</div>
                  {b.lineas.filter(Boolean).map((l, i) => <div key={i} className={i === 0 ? 'text-xs text-slate-800' : 'text-[11px] text-slate-500'}>{l}</div>)}
                </div>
              ))}
            </div>
            <div>
              <Button size="sm" icon={Building2} onClick={() => setPestanaActiva('empresa')}>Cambiar empresa, contacto o comercial</Button>
            </div>

            {/* Resumen rápido de puestos cotizados en Resumen */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-800">Perfiles cotizados en esta oferta</h4>
                <button
                  onClick={() => setPestanaActiva('posiciones')}
                  className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1"
                >
                  Ver detalle y fórmulas <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {calculosPosiciones.length === 0 && (
                <EmptyState icon={Briefcase} title="Sin puestos todavía" action={<Button icon={Plus} onClick={() => handleAbrirDrawerPosicion(null)}>Añadir puesto</Button>} />
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {calculosPosiciones.map(({ pos, eco }) => (
                  <div key={pos.id} className="border border-slate-200 rounded-xl p-4 bg-white hover:border-indigo-300 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h5 className="font-semibold text-slate-900 text-sm">{pos.nombre}</h5>
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {eurosHora(eco.tarifaPVP)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">{pos.descripcionTareas || 'Sin descripción de tareas.'}</p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="text-slate-500">Jornada 8h: <strong className="text-slate-800">{numero(eco.tarifaJornadaCalculada)} €/día</strong></span>
                      {rolUsuario === 'direccion' ? (
                        <span className={`font-semibold px-2 py-0.5 rounded ${MARGEN_MINIMO != null && eco.tarifaPVP > 0 && eco.margenPorcentaje < MARGEN_MINIMO ? 'text-amber-800 bg-amber-50' : 'text-emerald-700 bg-emerald-50'}`} title={MARGEN_MINIMO != null && eco.margenPorcentaje < MARGEN_MINIMO ? `Por debajo del margen mínimo (${porcentaje(MARGEN_MINIMO)})` : undefined}>
                          Margen: {eurosHora(eco.margenEuroHora)} ({porcentaje(eco.margenPorcentaje)}){MARGEN_MINIMO != null && eco.tarifaPVP > 0 && eco.margenPorcentaje < MARGEN_MINIMO ? ' · bajo el mínimo' : ''}
                        </span>
                      ) : MARGEN_MINIMO != null && eco.tarifaPVP > 0 && eco.margenPorcentaje < MARGEN_MINIMO && (
                        <span className="font-semibold px-2 py-0.5 rounded text-amber-800 bg-amber-50">Margen bajo el mínimo: necesitará aprobación</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* ¿Ya no sirve? Pasar a obsoleto y crear uno nuevo */}
            {datosActivos.estado !== 'Obsoleto' && !modoEdicion && (
              <div className="rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">¿Este presupuesto ya no sirve?</div>
                  <div className="text-slate-500">Pásalo a obsoleto y crea uno nuevo a partir de él, con los mismos puestos y condiciones. Para negociar cambios con el cliente, usa «Nueva versión».</div>
                </div>
                <Button icon={Archive} onClick={() => abrirObsoleto(presupuesto)}>Pasar a obsoleto y crear uno nuevo</Button>
              </div>
            )}

            {/* Observaciones comerciales */}
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
              <div className="text-xs font-semibold text-slate-800 mb-2 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-indigo-600" /> Observaciones y cláusulas comerciales especiales
              </div>
              {modoEdicion ? (
                <textarea
                  rows={3}
                  value={formularioPresupuesto.observacionesComerciales}
                  onChange={(e) => handleActualizarCampoPresupuesto('observacionesComerciales', e.target.value)}
                  className="w-full text-xs bg-white border border-slate-200 rounded-lg p-2.5 focus:ring-2 focus:ring-indigo-500"
                  placeholder="Añade cláusulas específicas de traspaso a plantilla, revisiones salariales o condiciones especiales..."
                />
              ) : (
                <p className="text-xs text-slate-600 leading-relaxed">
                  {presupuesto.observacionesComerciales || 'Sin observaciones registradas.'}
                </p>
              )}
            </div>

          </div>
        )}

        {pestanaActiva === 'empresa' && (
          <PestanaEmpresa datos={datosActivos} editable={modoEdicion} onCambiar={actualizarVarios} onEditar={handleIniciarEdicion} onAlta={(d) => ejecutar(() => pres.altaRapidaEmpresa(d))} />
        )}

        {/* ----------------------------------------------------
            PESTAÑA 2: POSICIONES COTIZADAS (EDITOR DINÁMICO)
           ---------------------------------------------------- */}
        {pestanaActiva === 'posiciones' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Posiciones</h3>
                <p className="text-xs text-slate-500">Cada puesto con su convenio, salario, tarifa por hora y conceptos extra. Debajo, el margen y los costes internos con los que se calcula la tarifa.</p>
              </div>

              <button
                onClick={() => handleAbrirDrawerPosicion(null)}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow flex items-center gap-1.5 self-start transition-all"
              >
                <Plus className="w-4 h-4" />
                Añadir posición
              </button>
            </div>

            {calculosPosiciones.length === 0 && (
              <EmptyState icon={Briefcase} title="Añade el primer puesto" text="Con el convenio de la empresa, la categoría y el nivel se calcula el salario; la tarifa sale del coste y del margen objetivo." action={<Button variant="primary" icon={Plus} onClick={() => handleAbrirDrawerPosicion(null)}>Añadir puesto</Button>} />
            )}

            {/* Grid de tarjetas de posiciones editables */}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-5">
              {calculosPosiciones.map(({ pos, eco }) => (
                <div
                  key={pos.id}
                  className="bg-white rounded-xl border border-slate-200 hover:border-indigo-200 shadow-xs p-5 transition-all flex flex-col justify-between"
                >
                  <div>
                    {/* Cabecera de la tarjeta de posición */}
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-semibold text-slate-900 text-base">{pos.nombre}</h4>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {CATALOGOS.convenios.find(c => c.id === pos.convenio)?.label || pos.convenioCustom || pos.convenio}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-lg font-semibold text-indigo-700">{eurosHora(eco.tarifaPVP)}</div>
                        <div className="text-[11px] text-slate-500">{numero(eco.tarifaJornadaCalculada)} €/jornada</div>
                        {eco.horasTotales > 0 && (
                          <div className="mt-1 text-[11px] text-slate-600">
                            {eco.personas} × {horasFmt(eco.horasPersona)} h = <strong className="text-slate-900">{eurosTotal(eco.facturacionTotal)}</strong>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Peticiones de este puesto: solo cuando el presupuesto está aceptado */}
                    {datosActivos.estado === 'Firmado / Aceptado' && (() => {
                      const delPuesto = (datosActivos.peticionesCreadas || []).filter(x => x.posId === pos.id);
                      const repartidas = delPuesto.reduce((s, x) => s + x.plazas, 0);
                      return (
                        <div className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-xs flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="text-slate-500">Peticiones:</span>
                          {delPuesto.length === 0 ? (
                            <span className="text-slate-500">aún no se han creado</span>
                          ) : (
                            <>
                              {delPuesto.map(x => (
                                <a key={x.codigo} href={`#/peticiones/${x.codigo}`} className="text-indigo-600 hover:text-indigo-800 hover:underline">
                                  {x.turno.toLowerCase()} · {x.plazas} {x.plazas === 1 ? 'plaza' : 'plazas'} ({x.codigo})
                                </a>
                              ))}
                              <span className={repartidas === eco.personas ? 'text-emerald-700' : 'text-amber-700'}>{repartidas} de {eco.personas} personas</span>
                            </>
                          )}
                        </div>
                      );
                    })()}

                    {/* Desglose de Parámetros Laborales */}
                    <div className="grid grid-cols-3 gap-2 py-3.5 text-xs border-b border-slate-100 bg-slate-50/50 rounded-lg p-2.5 my-3">
                      <div>
                        <span className="text-slate-400 block text-[10px]">Salario base anual</span>
                        <span className="font-semibold text-slate-800">{importe(pos.salarioBaseAnual)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Plus Convenio/mes</span>
                        <span className="font-semibold text-slate-800">{importe(pos.plusConvenioMes)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Salario Bruto/hora</span>
                        <span className="font-semibold text-slate-800">{eurosHora(eco.salarioBrutoHora)}</span>
                      </div>
                    </div>

                    <DesgloseTarifa eco={eco} rol={rolUsuario} />

                    {/* Conceptos extra del puesto */}
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[11px] font-semibold text-slate-700">Conceptos extra</span>
                        <button type="button" onClick={() => handleAbrirDrawerPosicion(pos)} className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"><Plus className="w-3 h-3" />Añadir extra</button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {eco.extras.map(x => (
                          <span key={x.id} className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] border ${x.mostrar ? 'bg-slate-50 border-slate-200 text-slate-700' : 'border-dashed border-slate-200 text-slate-400'}`} title={x.mostrar ? '' : 'Está en la oferta, pero no se imprime en la propuesta'}>
                            {x.concepto} <strong className="text-slate-900">{euros(x.tarifaHora)}</strong>
                          </span>
                        ))}
                      </div>
                    </div>

                    {pos.descripcionTareas && (
                      <p className="text-xs text-slate-500 mt-3 pt-2 border-t border-slate-100 line-clamp-2">
                        <strong className="text-slate-700">Tareas:</strong> {pos.descripcionTareas}
                      </p>
                    )}
                  </div>

                  {/* Acciones de la posición */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span />
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleDuplicarPosicion(pos)}
                        className="px-2.5 py-1 text-xs text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 flex items-center gap-1 transition-colors"
                        title="Duplicar posición"
                      >
                        <Copy className="w-3 h-3" />
                        Duplicar
                      </button>
                      <button
                        onClick={() => handleAbrirDrawerPosicion(pos)}
                        className="px-2.5 py-1 text-xs text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 rounded border border-indigo-200 flex items-center gap-1 font-semibold transition-colors"
                      >
                        <Edit3 className="w-3 h-3" />
                        Editar
                      </button>
                      <button
                        onClick={() => handleEliminarPosicion(pos.id)}
                        className="px-2 py-1 text-xs text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded border border-transparent hover:border-rose-200 transition-colors"
                        title="Eliminar posición"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                </div>
              ))}
            </div>

          </div>
        )}

        {/* ----------------------------------------------------
            POSICIONES (continuación): MARGEN, COSTES INTERNOS Y EXTRAS POR DEFECTO
            Antes era la pestaña «Escandallo y costes»; ahora va en Posiciones.
           ---------------------------------------------------- */}
        {pestanaActiva === 'posiciones' && (
          <div className="space-y-6 mt-8 pt-6 border-t border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">Margen y costes internos</h3>
                  <span className="bg-indigo-100 text-indigo-700 text-[10px] font-semibold px-2 py-0.5 rounded">Fórmulas ETT</span>
                </div>
                <p className="text-xs text-slate-500">Estructura de costes sociales, indemnizaciones legales obligatorias y dotaciones de servicio.</p>
              </div>

              <button
                onClick={() => handleAbrirDrawerConcepto(null)}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow flex items-center gap-1.5 self-start"
              >
                <Plus className="w-4 h-4" />
                Añadir concepto no obligatorio
              </button>
            </div>

            <div className="grid gap-3 lg:grid-cols-[280px_1fr]">
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <label className="block text-xs font-semibold text-slate-900">Margen ETT objetivo</label>
                <CasillasMargen
                  tipo={datosActivos.margenTipo === 'importe' ? 'importe' : 'porcentaje'}
                  porcentaje={datosActivos.margenTipo === 'importe' ? '' : (datosActivos.margenObjetivo ?? 18)}
                  importe={datosActivos.margenTipo === 'importe' ? datosActivos.margenImporte : ''}
                  disabled={!modoEdicion}
                  onPorcentaje={(v) => actualizarVarios({ margenTipo: 'porcentaje', margenObjetivo: v === '' ? 18 : parseFloat(v) || 0 })}
                  onImporte={(v) => actualizarVarios(v === '' ? { margenTipo: 'porcentaje' } : { margenTipo: 'importe', margenImporte: parseFloat(v) || 0 })}
                />
                <p className="text-[11px] text-slate-500">Escribe el margen en % sobre la tarifa o en € por hora sobre el coste: la casilla que rellenes es la que cuenta. Con él se calcula la tarifa sugerida de cada puesto, y cada puesto puede tener el suyo.</p>
              </div>
              <Notice tone="info" icon={EyeOff}>
                <strong>Todo lo de este apartado es interno.</strong> Seguridad Social, indemnización, EPIs, revisión médica y margen
                sirven para calcular la tarifa, pero el cliente no ve el desglose: en la propuesta solo aparecen el salario y la tarifa
                de cada puesto, y sus conceptos extra (horas extra, nocturnas, fin de semana...).
              </Notice>
            </div>

            {/* Tabla de conceptos de escandallo */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-700">
                  <tr>
                    <th className="px-4 py-3">Concepto económico</th>
                    <th className="px-4 py-3">Tipo de cálculo</th>
                    <th className="px-4 py-3">Valor / coeficiente</th>
                    <th className="px-4 py-3">Base de aplicación</th>
                    <th className="px-4 py-3">Naturaleza</th>
                    <th className="px-4 py-3">En la propuesta</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {datosActivos.conceptosEscandallo.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">{c.nombre}</div>
                        {c.descripcion && <div className="text-[11px] text-slate-500 mt-0.5">{c.descripcion}</div>}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        {CATALOGOS.tiposConcepto.find(t => t.id === c.tipo)?.label || c.tipoCustom || c.tipo}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-indigo-700">
                        {valorConcepto(c)}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 text-[11px]">
                        {CATALOGOS.basesCalculo.find(b => b.id === c.baseCalculo)?.label || c.baseCalculoCustom || c.baseCalculo}
                      </td>
                      <td className="px-4 py-3.5">
                        {c.esObligatorioLegal ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            <Lock className="w-3 h-3" /> Legal ETT (bloqueado)
                          </span>
                        ) : (
                          c.recomendado ? (
                            <Badge tone="accent">Siempre incluido · se ajusta por puesto</Badge>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                              Opcional
                            </span>
                          )
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge icon={EyeOff}>No, interno</Badge>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleAbrirDrawerConcepto(c)}
                            className="p-1 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 rounded"
                            title="Editar concepto"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {!c.esObligatorioLegal && !c.recomendado && (
                            <button
                              onClick={() => handleEliminarConcepto(c.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                              title="Eliminar concepto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Qué se aplica en cada puesto */}
            <div className="space-y-2">
              <div>
                <h4 className="text-xs font-semibold text-slate-900">Qué se aplica en cada puesto</h4>
                <p className="text-[11px] text-slate-500">
                  Arriba están los valores por defecto del presupuesto. Aquí decides si cada puesto lleva cada concepto y con qué valor,
                  en % (sobre el salario) o en €/h: solo cuenta una de las dos casillas (vacías = el de por defecto). Por ejemplo, un puesto muy físico puede tener más absentismo y uno de oficina no necesitar EPIs.
                  {!modoEdicion && ' Pulsa Editar para cambiarlo.'}
                </p>
              </div>
              <MatrizConceptos
                conceptos={datosActivos.conceptosEscandallo}
                posiciones={datosActivos.posiciones}
                editable={modoEdicion}
                onCambiar={ajustarConceptoPuesto}
              />
            </div>

            {/* Conceptos extra por defecto */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div>
                <h4 className="text-xs font-semibold text-slate-900">Conceptos extra facturables</h4>
                <p className="text-[11px] text-slate-500">
                  Se copian a cada puesto nuevo y se ajustan allí. <strong className="text-slate-700">Siempre quedan en la oferta</strong> para poder
                  facturarlos si el trabajador los hace, aunque decidas no imprimirlos en la propuesta. Coeficientes de ejemplo: confirmar con cada convenio.
                </p>
              </div>
              <TablaExtras
                extras={datosActivos.extrasDefecto || EXTRAS_DEFECTO}
                editable={modoEdicion}
                conCoefSalario
                permitirNuevos
                onChange={(lista) => handleActualizarCampoPresupuesto('extrasDefecto', lista)}
              />
            </div>

          </div>
        )}

        {/* ----------------------------------------------------
            PESTAÑA 4: CONDICIONES COMERCIALES (ESTRUCTURADO)
           ---------------------------------------------------- */}
        {pestanaActiva === 'condiciones' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Condiciones contractuales y forma de pago</h3>
                <p className="text-xs text-slate-500">Define los términos de facturación, plazos de garantía y cláusulas de servicio con catálogo normalizado.</p>
              </div>
              {!modoEdicion && presupuesto.esEditableDirecto && (
                <button
                  onClick={handleIniciarEdicion}
                  className="px-3 py-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-200 flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Editar Condiciones
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* Forma de Pago */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <DollarSign className="w-4 h-4 text-indigo-600" /> Forma de pago y plazo de facturación
                </label>
                
                {modoEdicion ? (
                  <div className="space-y-2">
                    <select
                      value={formularioPresupuesto.formaPago}
                      onChange={(e) => handleActualizarCampoPresupuesto('formaPago', e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 font-medium"
                    >
                      {/* Sin opción vacía, el navegador enseñaba la primera aunque no se guardara nada (QA B1) */}
                      <option value="">Sin indicar</option>
                      {CATALOGOS.formasPago.map(f => (
                        <option key={f.id} value={f.id}>{f.label}</option>
                      ))}
                    </select>

                    {formularioPresupuesto.formaPago === 'otro' && (
                      <input
                        type="text"
                        placeholder="Escribe la forma de pago personalizada..."
                        value={formularioPresupuesto.formaPagoCustom}
                        onChange={(e) => handleActualizarCampoPresupuesto('formaPagoCustom', e.target.value)}
                        className="w-full text-xs bg-white border border-amber-300 rounded-lg px-3 py-1.5 mt-1 focus:ring-2 focus:ring-amber-500"
                      />
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-700 bg-white p-3 rounded-lg border border-slate-200 font-medium">
                    {formularioPresupuesto.formaPago === 'otro' 
                      ? (formularioPresupuesto.formaPagoCustom || 'Personalizado no especificado')
                      : CATALOGOS.formasPago.find(f => f.id === datosActivos.formaPago)?.label}
                  </div>
                )}
                <p className="text-[11px] text-slate-500">Conforme a la Ley 15/2010 de lucha contra la morosidad en operaciones comerciales.</p>
              </div>

              {/* Garantía de Sustitución */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" /> SLA y garantía de sustitución de personal
                </label>

                {modoEdicion ? (
                  <div className="space-y-2">
                    <select
                      value={formularioPresupuesto.garantiaSustitucion}
                      onChange={(e) => handleActualizarCampoPresupuesto('garantiaSustitucion', e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 font-medium"
                    >
                      <option value="">Sin indicar</option>
                      {CATALOGOS.garantiasSustitucion.map(g => (
                        <option key={g.id} value={g.id}>{g.label}</option>
                      ))}
                    </select>

                    {formularioPresupuesto.garantiaSustitucion === 'otro' && (
                      <input
                        type="text"
                        placeholder="Escribe la garantía personalizada..."
                        value={formularioPresupuesto.garantiaSustitucionCustom}
                        onChange={(e) => handleActualizarCampoPresupuesto('garantiaSustitucionCustom', e.target.value)}
                        className="w-full text-xs bg-white border border-amber-300 rounded-lg px-3 py-1.5 mt-1 focus:ring-2 focus:ring-amber-500"
                      />
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-700 bg-white p-3 rounded-lg border border-slate-200 font-medium">
                    {formularioPresupuesto.garantiaSustitucion === 'otro'
                      ? (formularioPresupuesto.garantiaSustitucionCustom || 'Garantía personalizada')
                      : CATALOGOS.garantiasSustitucion.find(g => g.id === datosActivos.garantiaSustitucion)?.label}
                  </div>
                )}
                <p className="text-[11px] text-slate-500">Plazo máximo de respuesta ante no adecuación o baja voluntaria del trabajador puesto a disposición.</p>
              </div>

              {/* Modalidad de Contratación */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <Briefcase className="w-4 h-4 text-indigo-600" /> Modalidad del contrato de puesta a disposición (CPD)
                </label>

                {modoEdicion ? (
                  <div className="space-y-2">
                    <select
                      value={formularioPresupuesto.modalidad}
                      onChange={(e) => handleActualizarCampoPresupuesto('modalidad', e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 font-medium"
                    >
                      <option value="">Sin indicar</option>
                      {CATALOGOS.modalidades.map(m => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>

                    {formularioPresupuesto.modalidad === 'otro' && (
                      <input
                        type="text"
                        placeholder="Escribe la modalidad personalizada..."
                        value={formularioPresupuesto.modalidadCustom}
                        onChange={(e) => handleActualizarCampoPresupuesto('modalidadCustom', e.target.value)}
                        className="w-full text-xs bg-white border border-amber-300 rounded-lg px-3 py-1.5 mt-1"
                      />
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-700 bg-white p-3 rounded-lg border border-slate-200 font-medium">
                    {CATALOGOS.modalidades.find(m => m.id === datosActivos.modalidad)?.label || datosActivos.modalidadCustom}
                  </div>
                )}
              </div>

              {/* Moneda e Impuestos */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-indigo-600" /> Moneda y régimen de IVA
                </label>

                {modoEdicion ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1">Moneda</label>
                      <select
                        value={formularioPresupuesto.moneda}
                        onChange={(e) => handleActualizarCampoPresupuesto('moneda', e.target.value)}
                        className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
                      >
                        {CATALOGOS.monedas.map(mon => (
                          <option key={mon.id} value={mon.id}>{mon.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1">Tipo de IVA</label>
                      <select
                        value={formularioPresupuesto.iva}
                        onChange={(e) => handleActualizarCampoPresupuesto('iva', e.target.value)}
                        className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
                      >
                        {CATALOGOS.tiposIva.map(iv => (
                          <option key={iv.id} value={iv.id}>{iv.label}</option>
                        ))}
                        {/* Un tipo que ya no se ofrece (presupuestos antiguos): se ve tal cual hasta que se cambie */}
                        {formularioPresupuesto.iva && !CATALOGOS.tiposIva.some(iv => iv.id === formularioPresupuesto.iva) && <option value={formularioPresupuesto.iva}>{formularioPresupuesto.iva} % (ya no se ofrece)</option>}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 text-xs bg-white p-3 rounded-lg border border-slate-200 font-medium">
                    <div>Moneda: <strong className="text-slate-900">{datosActivos.moneda}</strong></div>
                    <div>IVA: <strong className="text-slate-900">{CATALOGOS.tiposIva.find(i => i.id === datosActivos.iva)?.label}</strong></div>
                  </div>
                )}
              </div>

            </div>
          </div>
        )}

        {/* ----------------------------------------------------
            PESTAÑA 5: HISTORIAL DE VERSIONES
           ---------------------------------------------------- */}
        {pestanaActiva === 'historial' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Historial de revisiones y versiones del presupuesto</h3>
                <p className="text-xs text-slate-500">Trazabilidad inmutable de ofertas emitidas al cliente.</p>
              </div>

              <button
                onClick={() => setModalNuevaVersionAbierto(true)}
                className="px-3.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-200 flex items-center gap-1.5"
              >
                <GitBranch className="w-3.5 h-3.5" />
                Generar nueva versión manual
              </button>
            </div>
            {datosActivos.estado !== 'Obsoleto' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs -mt-2">
                <span className="text-slate-600"><strong className="text-slate-900">Nueva versión</strong>: el mismo presupuesto (v2, v3...) para negociar. <strong className="text-slate-900">Obsoleto y nuevo</strong>: este deja de valer y empieza otro, con número nuevo.</span>
                <Button size="sm" icon={Archive} onClick={() => abrirObsoleto(presupuesto)}>Pasar a obsoleto y crear uno nuevo</Button>
              </div>
            )}

            <Notice tone="info" icon={Info}>
              Mientras un presupuesto está en <strong>borrador o en preparación</strong> se edita sobre la misma versión. Cuando se
              <strong> envía al cliente</strong> queda cerrado, para que lo enviado no cambie. Para modificarlo después se crea una
              <strong> nueva versión</strong> (v2, v3...): es una copia editable y la anterior queda aquí como "sustituida", con su tarifa y margen, para poder comparar.
            </Notice>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                    <th className="py-2 px-3 font-medium">Versión</th>
                    <th className="py-2 px-3 font-medium">Fecha</th>
                    <th className="py-2 px-3 font-medium">Autor</th>
                    <th className="py-2 px-3 font-medium text-right">Facturación</th>
                    <th className="py-2 px-3 font-medium text-right">Tarifa media</th>
                    {rolUsuario === 'direccion' && <th className="py-2 px-3 font-medium text-right">Margen</th>}
                    <th className="py-2 px-3 font-medium">Estado</th>
                    <th className="py-2 px-3 font-medium">Comentario</th>
                    <th className="py-2 px-3" aria-label="Acciones"></th>
                  </tr>
                </thead>
                <tbody>
                  {[{ codigo: datosActivos.codigoVersion, fecha: datosActivos.fechaEmision, autor: datosActivos.comercial || 'Usuario Demo', estado: datosActivos.estado, comentario: 'Versión actual.', datos: datosActivos, actual: true }, ...versiones].map(v => {
                    const tv = totalesDe(v.datos);
                    return (
                      <tr key={v.codigo} className="border-b border-slate-100 last:border-0">
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">{v.codigo}{v.actual && <span className="ml-1.5"><Badge tone="accent">Actual</Badge></span>}</td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{fecha(v.fecha)}</td>
                        <td className="py-2.5 px-3 text-slate-700">{v.autor}</td>
                        <td className="py-2.5 px-3 text-right text-slate-900">{eurosTotal(tv.facturacion)}</td>
                        <td className="py-2.5 px-3 text-right text-slate-700">{euros(tv.tarifaMedia)}</td>
                        {rolUsuario === 'direccion' && <td className="py-2.5 px-3 text-right text-emerald-700">{pct(tv.margenTotalPct)}</td>}
                        <td className="py-2.5 px-3">{renderBadgeEstado(v.estado)}</td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-500">{v.comentario}</td>
                        <td className="py-2.5 px-3 text-right">
                          {!v.actual && <Button size="sm" onClick={() => setVersionAComparar(v)}>Comparar con la actual</Button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ----------------------------------------------------
            PESTAÑA 6: DOCUMENTOS & PDF
           ---------------------------------------------------- */}
        {pestanaActiva === 'documentos' && (
          <div className="space-y-4">
            <div className="pb-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Documentos del presupuesto</h3>
                <p className="text-xs text-slate-500">Si cambias el presupuesto, elimina el documento y vuelve a generarlo para que recoja los cambios.</p>
              </div>
              <Button variant="primary" icon={Upload} onClick={() => setModalDocumento({ tipo: TIPOS_DOCUMENTO[0], nombre: '', archivo: null, interno: false })}>Añadir documento</Button>
            </div>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {[
                { id: 'propuesta', nombre: `Propuesta ${datosActivos.codigoVersion}.pdf`, texto: 'Para el cliente: salario y tarifa de cada puesto, conceptos extra que se imprimen y condiciones.', icono: FileText },
                { id: 'escandallo', nombre: `Escandallo interno ${datosActivos.codigoVersion}.xlsx`, texto: 'Solo uso interno: costes, conceptos internos y margen de cada puesto.', icono: FileSpreadsheet, interno: true },
              ].map(d => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-xs">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0"><d.icono className="w-4 h-4" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-slate-900">{docsPresupuesto.includes(d.id) ? d.nombre : d.nombre.replace(/\.(pdf|xlsx)$/, '') + ' (sin generar)'}</div>
                    <div className="text-[11px] text-slate-500">{d.texto}</div>
                  </div>
                  {d.interno && <Badge icon={EyeOff}>Interno</Badge>}
                  {docsPresupuesto.includes(d.id) ? (
                    <div className="flex items-center gap-1">
                      {d.id === 'propuesta' && <Button size="sm" icon={Eye} onClick={() => setModalPropuesta(true)}>Vista previa</Button>}
                      <Button size="sm" icon={Download} onClick={() => descargarGenerado(d.id)}>Descargar</Button>
                      {d.id === 'propuesta' && datosActivos.emailContacto && (
                        <Button size="sm" icon={Send} onClick={() => soloDemo('Enviando la propuesta a firma a ' + datosActivos.emailContacto, 'la firma electrónica')}>Enviar a firma</Button>
                      )}
                      <IconButton icon={Trash2} title="Eliminar documento" className="hover:text-rose-600 hover:bg-rose-50" onClick={() => setDocABorrar(d)} />
                    </div>
                  ) : (
                    <Button size="sm" variant="primary" icon={RefreshCw} disabled={datosActivos.posiciones.length === 0} onClick={() => { setDocsPresupuesto(prev => [...prev, d.id]); mostrarToast(`${d.nombre} generado con los datos actuales.`, 'exito'); }}>
                      Generar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-900">Documentos añadidos</h4>
              {(datosActivos.documentosAnadidos || []).length === 0 ? (
                <p className="text-xs text-slate-500">Todavía no hay ninguno. Añade aquí el presupuesto firmado por el cliente, sus condiciones o cualquier documento relacionado.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {datosActivos.documentosAnadidos.map(d => (
                    <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-xs">
                      <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><Paperclip className="w-4 h-4" /></div>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-900">{d.nombre}</div>
                        <div className="text-[11px] text-slate-500">{d.tipo} · {d.archivo} · añadido el {fecha(d.fecha)} por {d.autor}</div>
                      </div>
                      {d.interno && <Badge icon={EyeOff}>Interno</Badge>}
                      <Button size="sm" icon={Download} onClick={() => descargarAnadido(d)}>Descargar</Button>
                      <IconButton icon={Trash2} title="Quitar documento" className="hover:text-rose-600 hover:bg-rose-50" onClick={() => quitarDocumentoAnadido(d.id)} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* ----------------------------------------------------
            PESTAÑA 7: AUDITORÍA & ACTIVIDAD
           ---------------------------------------------------- */}
        {pestanaActiva === 'auditoria' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Registro de auditoría y trazabilidad de cambios</h3>
                <p className="text-xs text-slate-500">Historial cronológico de modificaciones realizadas en el presupuesto.</p>
              </div>
            </div>

            <div className="space-y-3">
              {datosActivos.auditoria.map(log => (
                <div key={log.id} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs flex items-start gap-3">
                  <div className="p-1.5 rounded-full bg-indigo-100 text-indigo-700 mt-0.5">
                    <Clock className="w-3.5 h-3.5" />
                  </div>
                  <div className="space-y-0.5 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">{log.accion}</span>
                      <span className="text-[11px] text-slate-400 font-mono">{fechaHora(log.fecha)}</span>
                    </div>
                    <div className="text-slate-600">{log.detalle}</div>
                    <div className="text-[11px] text-indigo-600 font-medium pt-0.5">Por: {log.usuario}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>

    </div>
  )}

  {/* REVISIÓN ANTES DE ENVIAR */}
  {modalRevision && (() => {
    const items = revisionServidor ?? revisarPresupuesto(datosActivos);
    const errores = items.filter(i => !i.ok && i.tipo === 'error');
    const necesitaAprobacion = items.some(i => !i.ok && i.tipo === 'aprobacion');
    const pendiente = datosActivos.aprobacion?.estado === 'pendiente';
    return (
      <Modal
        title="Revisión antes de enviar"
        subtitle={`${datosActivos.codigoVersion} · ${datosActivos.cliente || 'sin empresa'}`}
        onClose={() => setModalRevision(false)}
        footer={
          <div className="flex flex-1 items-center justify-between gap-2">
            <Button icon={Eye} onClick={() => { setModalRevision(false); setModalPropuesta(true); }}>Vista previa</Button>
            <div className="flex items-center gap-2">
              <Button onClick={() => setModalRevision(false)}>Cancelar</Button>
              {errores.length > 0 ? (
                <Button variant="primary" onClick={() => { setPestanaActiva(errores[0].pestana); setModalRevision(false); }}>Ir a corregir</Button>
              ) : necesitaAprobacion ? (
                <Button variant="primary" icon={Send} disabled={pendiente} onClick={solicitarAprobacion}>
                  {pendiente ? 'Aprobación ya solicitada' : 'Pedir aprobación a dirección'}
                </Button>
              ) : (
                <Button variant="primary" icon={Send} onClick={enviarAlCliente} title="La app no manda el correo: queda anotado que se ha enviado">Marcar como enviada</Button>
              )}
            </div>
          </div>
        }
      >
        <ul className="space-y-1.5 text-xs">
          {items.map(i => (
            <li key={i.texto} className="flex items-start gap-2">
              {i.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : i.tipo === 'error' ? <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />}
              <span className={i.ok ? 'text-slate-600' : 'text-slate-900'}>{i.texto}</span>
              {!i.ok && (
                <button type="button" onClick={() => { setPestanaActiva(i.pestana); setModalRevision(false); }} className="ml-auto shrink-0 text-[11px] font-medium text-indigo-600 hover:underline">Corregir</button>
              )}
            </li>
          ))}
        </ul>
        {errores.length === 0 && necesitaAprobacion && (
          <div className="mt-4">
            <Notice tone="warning" icon={AlertTriangle}>
              Hay puestos con un margen por debajo del {MARGEN_MINIMO} %. Puedes subir la tarifa o pedir la aprobación de dirección;
              en cuanto lo apruebe, podrás enviarlo.
            </Notice>
          </div>
        )}
        {errores.length === 0 && !necesitaAprobacion && (
          <div className="mt-4">
            <Notice tone="success" icon={CheckCircle2}>
              {items.some(i => !i.ok && i.tipo === 'aviso') ? 'Se puede enviar, pero revisa los avisos.' : 'Todo correcto.'} Al marcarla como enviada, el presupuesto queda cerrado
              (para cambiarlo habrá que crear una versión nueva). La app no manda el correo: envía tú la propuesta a <strong>{datosActivos.emailContacto}</strong>.
            </Notice>
          </div>
        )}
      </Modal>
    );
  })()}

  {/* VISTA PREVIA DE LA PROPUESTA */}
  {modalPropuesta && (
    <Modal
      title="Vista previa de la propuesta"
      subtitle="Así la recibe el cliente: salario y tarifa de cada puesto, conceptos extra marcados y condiciones. Nada interno."
      onClose={() => setModalPropuesta(false)}
      size="max-w-4xl"
      footer={
        <>
          <Button icon={Download} onClick={() => descargarGenerado('propuesta')}>Descargar PDF</Button>
          <Button variant="primary" onClick={() => setModalPropuesta(false)}>Cerrar</Button>
        </>
      }
    >
      <VistaPropuesta datos={datosActivos} ett={ettPropuesta} />
    </Modal>
  )}

  {/* ACEPTADO: confirmar y ofrecer crear la petición */}
  {modalAceptar && (
    <Modal
      title={`¿Marcar ${modalAceptar.id} como aceptado?`}
      onClose={() => setModalAceptar(null)}
      size="max-w-md"
      footer={
        <>
          <Button onClick={() => setModalAceptar(null)}>Cancelar</Button>
          <Button onClick={() => { aplicarEstado(modalAceptar.id, 'Firmado / Aceptado'); setModalAceptar(null); }}>Solo marcar</Button>
          <Button
            variant="primary"
            icon={ArrowUpRight}
            onClick={() => {
              aplicarEstado(modalAceptar.id, 'Firmado / Aceptado');
              const esActual = modalAceptar.id === presupuesto.id;
              setModalAceptar(null);
              if (esActual) abrirCrearPeticiones();
              else { mostrarToast('Aceptado. Abriendo Peticiones para crear las peticiones...', 'exito'); setTimeout(() => { window.location.hash = '#/peticiones'; }, 900); }
            }}
          >
            Aceptar y crear peticiones
          </Button>
        </>
      }
    >
      <p className="text-xs text-slate-600">El presupuesto queda cerrado. Puedes crear ahora las peticiones (una por puesto) con sus tarifas y conceptos extra, sin volver a escribirlos.</p>
    </Modal>
  )}

  {/* RECHAZADO: motivo obligatorio */}
  {modalRechazo && (
    <Modal
      title={`¿Por qué se ha rechazado ${modalRechazo.id}?`}
      subtitle="El motivo sirve para ver por qué se pierden presupuestos."
      onClose={() => setModalRechazo(null)}
      size="max-w-md"
      footer={
        <>
          <Button onClick={() => setModalRechazo(null)}>Cancelar</Button>
          <Button
            variant="danger"
            icon={X}
            disabled={!modalRechazo.motivo}
            onClick={() => {
              aplicarEstado(modalRechazo.id, 'Rechazado', { motivoRechazo: modalRechazo.motivo, notasRechazo: modalRechazo.notas || '' });
              setModalRechazo(null);
            }}
          >
            Marcar como rechazado
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Motivo *</label>
          <SelectConAlta
            value={modalRechazo.motivo || ''}
            onChange={(v) => setModalRechazo(prev => ({ ...prev, motivo: v }))}
            options={motivosRechazo}
            onAdd={(v) => pres.anadirMotivoRechazo(v)}
            placeholder="Elige el motivo"
            nuevoPlaceholder="Nuevo motivo"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Notas (opcional)</label>
          <input type="text" value={modalRechazo.notas || ''} onChange={(e) => setModalRechazo(prev => ({ ...prev, notas: e.target.value }))} placeholder="Ej. la competencia ofreció 1 €/h menos" className={`${CAMPO} w-full`} />
        </div>
      </div>
    </Modal>
  )}

  {/* CREAR PETICIONES DESDE EL PRESUPUESTO ACEPTADO: una por puesto, o varias si se divide */}
  {modalPeticion && (
    <Modal
      title="Crear peticiones"
      subtitle={`Desde ${datosActivos.codigoVersion} · ${datosActivos.cliente}`}
      onClose={() => setModalPeticion(false)}
      size="max-w-3xl"
      footer={
        <>
          <Button onClick={() => setModalPeticion(false)}>Cancelar</Button>
          <Button variant="primary" icon={ArrowUpRight} disabled={!inicioPeticion || repartoPeticiones.some(r => !(r.plazas > 0))} onClick={crearPeticion}>
            Crear {repartoPeticiones.length} {repartoPeticiones.length === 1 ? 'petición' : 'peticiones'}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <p className="text-slate-600">
          Cada petición es <strong className="font-medium text-slate-800">un solo puesto</strong>. Si un puesto necesita varios turnos o fechas, divídelo en varias peticiones.
          Todas heredan la empresa, el contacto y, del puesto, el convenio, la categoría, el salario, la tarifa y todos los conceptos extra (también los que no se imprimieron), para poder facturarlos.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-[11px] text-slate-500 border-b border-slate-200">
                <th className="py-1.5 text-left font-medium">Puesto</th>
                <th className="py-1.5 text-left font-medium">Turno</th>
                <th className="py-1.5 text-right font-medium">Plazas</th>
                <th className="py-1.5 text-right font-medium">Tarifa</th>
                <th className="py-1.5" aria-label="Acciones"></th>
              </tr>
            </thead>
            <tbody>
              {calculosPosiciones.map(({ pos, eco }) => {
                const filas = repartoPeticiones.filter(r => r.posId === pos.id);
                const personas = Number(pos.personas) || 1;
                const repartidas = filas.reduce((s, r) => s + (Number(r.plazas) || 0), 0);
                return (
                  <React.Fragment key={pos.id}>
                    {filas.map((r, i) => (
                      <tr key={r.fila} className={i === filas.length - 1 && repartidas === personas ? 'border-b border-slate-100' : ''}>
                        <td className="py-1.5 pr-2 text-slate-800">
                          {i === 0 ? (
                            <>{pos.nombre}<div className="text-[11px] text-slate-500">{personas} personas en el presupuesto · {eco.extras.length} conceptos extra</div></>
                          ) : (
                            <span className="pl-3 text-slate-500">↳ otra petición del mismo puesto</span>
                          )}
                        </td>
                        <td className="py-1.5 pr-2">
                          <Select value={r.turno} onChange={(e) => setRepartoPeticiones(prev => prev.map(x => (x.fila === r.fila ? { ...x, turno: e.target.value } : x)))} aria-label="Turno">
                            {TURNOS_PETICION.map(tn => <option key={tn} value={tn}>{tn}</option>)}
                          </Select>
                        </td>
                        <td className="py-1.5 text-right">
                          <input type="number" min="1" value={r.plazas} onChange={(e) => setRepartoPeticiones(prev => prev.map(x => (x.fila === r.fila ? { ...x, plazas: parseInt(e.target.value) || 0 } : x)))} className={`${CAMPO} w-16 text-right`} aria-label="Plazas" />
                        </td>
                        <td className="py-1.5 text-right whitespace-nowrap">{euros(eco.tarifaPVP)}</td>
                        <td className="py-1.5 pl-2 text-right whitespace-nowrap">
                          {i === 0 ? (
                            <Button size="sm" variant="ghost" icon={Plus} onClick={() => dividirPuesto(r.fila)}>Dividir</Button>
                          ) : (
                            <IconButton icon={X} title="Quitar esta petición" onClick={() => setRepartoPeticiones(prev => prev.filter(x => x.fila !== r.fila))} />
                          )}
                        </td>
                      </tr>
                    ))}
                    {repartidas !== personas && (
                      <tr className="border-b border-slate-100">
                        <td colSpan={5} className="pb-2 text-[11px] text-amber-700">
                          Las plazas ({repartidas}) no coinciden con las personas del presupuesto ({personas}). Se puede crear igualmente.
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="max-w-xs">
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Inicio previsto</label>
          <input type="date" value={inicioPeticion} onChange={(e) => setInicioPeticion(e.target.value)} className={`${CAMPO} w-full`} />
        </div>
      </div>
    </Modal>
  )}

  {/* COMPARAR VERSIONES */}
  {versionAComparar && (
    <Modal
      title="Comparar versiones"
      subtitle="En amarillo, lo que ha cambiado."
      onClose={() => setVersionAComparar(null)}
      size="max-w-2xl"
      footer={<Button variant="primary" onClick={() => setVersionAComparar(null)}>Cerrar</Button>}
    >
      <ComparacionVersiones anterior={versionAComparar.datos} actual={datosActivos} />
    </Modal>
  )}

  {docABorrar && (
    <Confirmar
      title="¿Eliminar este documento?"
      onClose={() => setDocABorrar(null)}
      onConfirm={() => {
        setDocsPresupuesto(prev => prev.filter(x => x !== docABorrar.id));
        mostrarToast(`${docABorrar.nombre} eliminado. Puedes volver a generarlo cuando quieras.`, 'info');
        setDocABorrar(null);
      }}
    >
      <p>Se borrará <strong className="text-slate-800">{docABorrar.nombre}</strong>. El presupuesto no cambia: podrás generar el documento de nuevo con los datos actuales.</p>
    </Confirmar>
  )}

  {/* ==========================================
      DRAWER LATERAL: EDICIÓN / ALTA DE POSICIÓN
     ========================================== */}
  {drawerPosicionAbierto && posicionEnEdicion && (
    <Drawer
      title={formularioPresupuesto.posiciones.some(p => p.id === posicionEnEdicion.id) ? 'Editar posición' : 'Añadir posición'}
      subtitle={'Convenio, categoría y cálculo de tarifas'}
      onClose={() => setDrawerPosicionAbierto(false)}
      width="max-w-xl"
      footer={<>
          <button
            onClick={() => setDrawerPosicionAbierto(false)}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            onClick={() => handleGuardarPosicion(posicionEnEdicion)}
            className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar posición
          </button>
      </>}
    >

        {/* Formulario en scroll */}
        <div className="space-y-5 text-xs">
          
          {/* Nombre y Perfil */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-800 block">Nombre del puesto / perfil ETT *</label>
            <input
              type="text"
              value={posicionEnEdicion.nombre}
              onChange={(e) => setPosicionEnEdicion(prev => ({ ...prev, nombre: e.target.value }))}
              placeholder="Ej: Operario/a de Almacén, Carretillero/a..."
              className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 font-medium focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Convenio: parte del de la empresa; se puede cambiar o dar de alta */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-800 block">Convenio colectivo de aplicación *</label>
            <SelectConAlta
              value={etiquetaConvenio(posicionEnEdicion.convenio, posicionEnEdicion.convenioCustom)}
              onChange={(label) => {
                const c = CATALOGOS.convenios.find(x => x.label === label);
                setPosicionEnEdicion(prev => ({ ...prev, convenio: c ? c.id : 'otro', convenioCustom: c ? '' : label }));
              }}
              options={[...CATALOGOS.convenios.filter(c => c.id !== 'otro').map(c => c.label), ...conveniosExtra]}
              onAdd={(label) => setConveniosExtra(prev => [...prev, label])}
              placeholder="Selecciona el convenio"
              nuevoPlaceholder="Nombre del convenio (ámbito y sector)"
            />
            {formularioPresupuesto.convenioEmpresa && (
              <p className="text-[11px] text-slate-500">
                {posicionEnEdicion.convenio === formularioPresupuesto.convenioEmpresa
                  ? 'Cargado del convenio de la actividad de la empresa. Se valida con la categoría y el nivel.'
                  : `Distinto del de la empresa (${etiquetaConvenio(formularioPresupuesto.convenioEmpresa)}).`}
              </p>
            )}
          </div>

          {/* Categoría profesional y Grupo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-800 block">Categoría profesional</label>
              <select
                value={posicionEnEdicion.categoria}
                onChange={(e) => setPosicionEnEdicion(prev => ({ ...prev, categoria: e.target.value }))}
                className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white"
              >
                {(CATALOGOS.categorias[posicionEnEdicion.convenio] || CATALOGOS.categorias.default).map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.label}</option>
                ))}
              </select>

              {posicionEnEdicion.categoria === 'otro' && (
                <input
                  type="text"
                  value={posicionEnEdicion.categoriaCustom}
                  onChange={(e) => setPosicionEnEdicion(prev => ({ ...prev, categoriaCustom: e.target.value }))}
                  placeholder="Categoría personalizada..."
                  className="w-full text-xs border border-amber-300 rounded-lg px-2.5 py-1.5 mt-1"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-800 block">Grupo / Nivel</label>
              <select
                value={posicionEnEdicion.grupoNivel}
                onChange={(e) => setPosicionEnEdicion(prev => ({ ...prev, grupoNivel: e.target.value }))}
                className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white"
              >
                {CATALOGOS.gruposNivel.map(g => (
                  <option key={g.id} value={g.id}>{g.label}</option>
                ))}
              </select>

              {posicionEnEdicion.grupoNivel === 'otro' && (
                <input
                  type="text"
                  value={posicionEnEdicion.grupoNivelCustom}
                  onChange={(e) => setPosicionEnEdicion(prev => ({ ...prev, grupoNivelCustom: e.target.value }))}
                  placeholder="Grupo/Nivel personalizado..."
                  className="w-full text-xs border border-amber-300 rounded-lg px-2.5 py-1.5 mt-1"
                />
              )}
            </div>
          </div>

          {/* Parámetros Salariales */}
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-slate-800 text-xs">Parámetros retributivos de convenio</h4>
              {tablaConvenio ? (
                (posicionEnEdicion.camposManuales || []).length === 0
                  ? <Badge tone="success">Del convenio{tablaConvenio.year ? ` · Tablas ${tablaConvenio.year}` : ''}</Badge>
                  : <button type="button" onClick={volverAlConvenio} className="text-[11px] font-medium text-indigo-700 hover:underline">Volver a los valores del convenio (tablas {tablaConvenio.year})</button>
              ) : <span className="text-[11px] text-slate-500">Sin tabla salarial para esta categoría y nivel: rellénalos a mano.</span>}
            </div>
            {posicionEnEdicion.minimoConvenioHora != null && salarioHoraDe(posicionEnEdicion) + 0.005 < posicionEnEdicion.minimoConvenioHora && (
              <Notice tone="danger" icon={AlertTriangle}>
                Por debajo del convenio: el mínimo es {euros(posicionEnEdicion.minimoConvenioHora)} (salario base y pluses entre las horas anuales); ahora son {euros(salarioHoraDe(posicionEnEdicion))}. No se puede pagar menos que el convenio de la empresa usuaria, ni con aprobación.
              </Notice>
            )}
            
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-slate-600 block mb-1">Salario base anual (€)</label>
                <input
                  type="number"
                  step="50"
                  value={posicionEnEdicion.salarioBaseAnual}
                  onChange={(e) => cambiarRetribucion('salarioBaseAnual', parseFloat(e.target.value) || 0)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-1.5 bg-white font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-600 block mb-1">Plus convenio / mes (€)</label>
                <input
                  type="number"
                  step="10"
                  value={posicionEnEdicion.plusConvenioMes}
                  onChange={(e) => cambiarRetribucion('plusConvenioMes', parseFloat(e.target.value) || 0)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-1.5 bg-white font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-slate-500 block mb-1">Pagas anuales</label>
                <input
                  type="number"
                  value={posicionEnEdicion.pagasAnuales}
                  onChange={(e) => cambiarRetribucion('pagasAnuales', parseInt(e.target.value) || 12)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 block mb-1">Horas anuales</label>
                <input
                  type="number"
                  value={posicionEnEdicion.horasAnuales}
                  onChange={(e) => cambiarRetribucion('horasAnuales', parseInt(e.target.value) || 1784)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 block mb-1">Horas / Día</label>
                <input
                  type="number"
                  value={posicionEnEdicion.horasDiaCalculo}
                  onChange={(e) => cambiarRetribucion('horasDiaCalculo', parseFloat(e.target.value) || 8)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
              </div>
            </div>
          </div>

          {/* Costes internos de este puesto */}
          <div className="space-y-1.5">
            <h4 className="font-semibold text-slate-900 text-xs">Costes internos de este puesto</h4>
            <p className="text-[11px] text-slate-500">Desmarca lo que este puesto no necesita o pon su valor en % (sobre el salario) o en €/h: solo cuenta una de las dos casillas. Vacías = el del presupuesto. El cliente no ve este desglose.</p>
            <ConceptosPuesto
              conceptos={formularioPresupuesto.conceptosEscandallo}
              pos={posicionEnEdicion}
              onCambiar={(conceptoId, cambio) => setPosicionEnEdicion(prev => ({
                ...prev,
                conceptos: { ...(prev.conceptos || {}), [conceptoId]: { aplica: true, valor: '', ...(prev.conceptos?.[conceptoId] || {}), ...cambio } },
              }))}
            />
          </div>

          {/* Tarifa: margen objetivo, tarifa sugerida y desglose */}
          {(() => {
            const ecoSim = calcularEconomiaPosicion(posicionEnEdicion, formularioPresupuesto.conceptosEscandallo, margenDe(formularioPresupuesto));
            return (
              <div className="p-4 rounded-xl border border-slate-200 space-y-4">
                <h4 className="font-semibold text-slate-900 text-xs">Tarifa del puesto</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Personas</label>
                    <input type="number" min="1" value={posicionEnEdicion.personas ?? 1} onChange={(e) => setPosicionEnEdicion(prev => ({ ...prev, personas: parseInt(e.target.value) || 1 }))} className={`${CAMPO} w-full`} />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Horas por persona (todo el servicio)</label>
                    <input type="number" step="8" value={posicionEnEdicion.horasPersona ?? ''} placeholder="Ej. 480" onChange={(e) => setPosicionEnEdicion(prev => ({ ...prev, horasPersona: parseFloat(e.target.value) || 0 }))} className={`${CAMPO} w-full`} />
                  </div>
                </div>
                {ecoSim.horasTotales > 0 && ecoSim.tarifaPVP > 0 && (
                  <p className="text-[11px] text-slate-600">
                    {ecoSim.personas} × {horasFmt(ecoSim.horasPersona)} h = {horasFmt(ecoSim.horasTotales)} h · facturación <strong className="text-slate-900">{eurosTotal(ecoSim.facturacionTotal)}</strong>
                    {rolUsuario === 'direccion' && <> · margen <strong className={ecoSim.margenServicio < 0 ? 'text-rose-600' : 'text-emerald-700'}>{eurosTotal(ecoSim.margenServicio)}</strong></>}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Margen objetivo</label>
                    <CasillasMargen
                      tipo={ecoSim.margenObjetivoTipo}
                      porcentaje={posicionEnEdicion.margenTipo !== 'importe' ? (posicionEnEdicion.margenObjetivo ?? '') : ''}
                      importe={posicionEnEdicion.margenTipo === 'importe' ? (posicionEnEdicion.margenImporte ?? '') : ''}
                      sugeridoPorcentaje={ecoSim.margenObjetivo}
                      sugeridoImporte={ecoSim.margenObjetivoImporte}
                      onPorcentaje={(v) => setPosicionEnEdicion(prev => ({ ...prev, margenTipo: v === '' ? undefined : 'porcentaje', margenObjetivo: v === '' ? undefined : parseFloat(v), margenImporte: undefined }))}
                      onImporte={(v) => setPosicionEnEdicion(prev => ({ ...prev, margenTipo: v === '' ? undefined : 'importe', margenImporte: v === '' ? undefined : parseFloat(v), margenObjetivo: undefined }))}
                    />
                    <p className="mt-1 text-[11px] text-slate-400">Rellena una: la otra se calcula. Vacías: el del presupuesto.</p>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Tarifa hora al cliente (€/h) *</label>
                    <input
                      type="number"
                      step="0.05"
                      value={posicionEnEdicion.tarifaHoraOfertada || ''}
                      onChange={(e) => setPosicionEnEdicion(prev => ({ ...prev, tarifaHoraOfertada: parseFloat(e.target.value) || 0 }))}
                      className={`${CAMPO} w-full font-semibold`}
                    />
                    <button
                      type="button"
                      onClick={() => setPosicionEnEdicion(prev => ({ ...prev, tarifaHoraOfertada: Math.round(ecoSim.tarifaSugerida * 100) / 100 }))}
                      className="mt-1 text-[11px] font-medium text-indigo-600 hover:underline"
                    >
                      Usar la sugerida: {eurosHora(ecoSim.tarifaSugerida)}
                    </button>
                  </div>
                </div>
                <DesgloseTarifa eco={ecoSim} rol={rolUsuario} />
                <div className="space-y-1.5">
                  <h5 className="text-xs font-semibold text-slate-900">Conceptos extra de este puesto</h5>
                  <p className="text-[11px] text-slate-500">Siempre quedan en la oferta para poder facturarlos. Desmarca "En la propuesta" si no quieres imprimirlos. El salario sale del convenio; en un extra que añadas, escribe su salario por hora.</p>
                  <TablaExtras
                    extras={ecoSim.extras}
                    editable
                    permitirNuevos
                    onChange={(lista) => setPosicionEnEdicion(prev => ({ ...prev, extras: lista.map(({ salarioHora, tarifaHora, recargoEquivalente, ...x }) => x) }))}
                  />
                </div>
              </div>
            );
          })()}

          {/* Descripción de Tareas */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-800 block">Descripción operativa de funciones</label>
            <textarea
              rows={2}
              value={posicionEnEdicion.descripcionTareas}
              onChange={(e) => setPosicionEnEdicion(prev => ({ ...prev, descripcionTareas: e.target.value }))}
              placeholder="Funciones principales requeridas por el cliente..."
              className="w-full text-xs border border-slate-200 rounded-lg p-2.5"
            />
          </div>

        </div>

        {/* Pie del Drawer */}
    </Drawer>
  )}

  {/* ==========================================
      DRAWER LATERAL: EDICIÓN / ALTA DE CONCEPTO
     ========================================== */}
  {drawerConceptoAbierto && conceptoEnEdicion && (
    <Drawer
      title={formularioPresupuesto.conceptosEscandallo.some(c => c.id === conceptoEnEdicion.id) ? 'Editar coste interno' : 'Añadir coste interno'}
      subtitle={'Coste, provisión o dotación'}
      onClose={() => setDrawerConceptoAbierto(false)}
      width="max-w-lg"
      footer={<>
          <button
            onClick={() => setDrawerConceptoAbierto(false)}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
          >
            Cancelar
          </button>
          <button
            onClick={() => handleGuardarConcepto(conceptoEnEdicion)}
            className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar concepto
          </button>
      </>}
    >

        {/* Formulario */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-800 block">Nombre del Concepto *</label>
            <input
              type="text"
              value={conceptoEnEdicion.nombre}
              disabled={conceptoEnEdicion.esObligatorioLegal}
              onChange={(e) => setConceptoEnEdicion(prev => ({ ...prev, nombre: e.target.value }))}
              placeholder="Ej: Plus Turnicidad, Provisión Vestuario..."
              className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 font-medium disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-800 block">Tipo de aplicación</label>
              <select
                value={conceptoEnEdicion.tipo}
                disabled={conceptoEnEdicion.esObligatorioLegal}
                onChange={(e) => setConceptoEnEdicion(prev => ({ ...prev, tipo: e.target.value }))}
                className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white disabled:bg-slate-100"
              >
                {CATALOGOS.tiposConcepto.map(t => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-800 block">Valor Numérico *</label>
              <input
                type="number"
                step="0.01"
                value={conceptoEnEdicion.valor}
                onChange={(e) => setConceptoEnEdicion(prev => ({ ...prev, valor: parseFloat(e.target.value) || 0 }))}
                className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 font-semibold text-indigo-700 bg-white"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-800 block">Base de cálculo</label>
            <select
              value={conceptoEnEdicion.baseCalculo}
              disabled={conceptoEnEdicion.esObligatorioLegal}
              onChange={(e) => setConceptoEnEdicion(prev => ({ ...prev, baseCalculo: e.target.value }))}
              className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white disabled:bg-slate-100"
            >
              {CATALOGOS.basesCalculo.map(b => (
                <option key={b.id} value={b.id}>{b.label}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-800 block">Descripción / justificación técnica</label>
            <textarea
              rows={3}
              value={conceptoEnEdicion.descripcion}
              onChange={(e) => setConceptoEnEdicion(prev => ({ ...prev, descripcion: e.target.value }))}
              placeholder="Explica el origen normativo o la causa del coste..."
              className="w-full text-xs border border-slate-200 rounded-lg p-2.5"
            />
          </div>

          {conceptoEnEdicion.esObligatorioLegal && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Este concepto es legalmente preceptivo para la contratación vía ETT y solo permite ajustar el coeficiente según la tarifa aplicable de la TGSS.</span>
            </div>
          )}

        </div>

        {/* Pie */}
    </Drawer>
  )}

  {/* ==========================================
      MODAL: RESUMEN DE CAMBIOS (DIFF MODAL ANTES DE GUARDAR)
     ========================================== */}
  {modalResumenCambiosAbierto && (
    <Modal
      title={'Resumen de cambios'}
      subtitle={'Quedarán registrados en la auditoría.'}
      onClose={() => setModalResumenCambiosAbierto(false)}
      size="max-w-2xl"
      footer={<>
      <div className="flex flex-1 items-center justify-between gap-2">
          <button
            onClick={() => handleConfirmarGuardar(true)}
            className="px-3.5 py-2 text-xs font-medium text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg transition-colors"
          >
            Guardar como Borrador Provisional
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setModalResumenCambiosAbierto(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
            >
              Seguir Editando
            </button>
            <button
              onClick={() => handleConfirmarGuardar(false)}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Confirmar y aplicar cambios
            </button>
          </div>
      </div>
      </>}
    >

        {/* Contenido Diff */}
        <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto text-xs">
          {cambiosPendientes.length === 0 ? (
            <div className="text-center py-6 text-slate-500">
              <Check className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">No se han detectado modificaciones en los campos principales.</p>
              <p className="text-[11px] text-slate-400">Puedes guardar para refrescar la fecha de revisión técnica.</p>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="min-w-full divide-y divide-slate-200 text-left">
                <thead className="bg-slate-50 font-semibold text-slate-700">
                  <tr>
                    <th className="px-4 py-2.5">Campo / Sección</th>
                    <th className="px-4 py-2.5 text-rose-700">Valor anterior</th>
                    <th className="px-4 py-2.5 text-emerald-700">Nuevo valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {cambiosPendientes.map((diff, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-900">{diff.campo}</td>
                      <td className="px-4 py-2.5 text-slate-500 bg-rose-50/30 line-through">{diff.anterior}</td>
                      <td className="px-4 py-2.5 font-semibold text-emerald-700 bg-emerald-50/30">{diff.nuevo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600">
            <strong>Auditoría ETT:</strong> Al confirmar, se generará una entrada con tu usuario (<span className="text-indigo-600 font-medium">{rolUsuario === 'direccion' ? 'Dirección' : 'Elena Navarro'}</span>) y marca de tiempo exacta.
          </div>
        </div>

        {/* Pie */}
    </Modal>
  )}

  {/* ==========================================
      MODAL: CONFIRMAR ELIMINACIÓN DE POSICIÓN
     ========================================== */}
  {modalConfirmarEliminarPosicion && (
    <Modal
      title={'¿Eliminar esta posición?'}
      onClose={() => setModalConfirmarEliminarPosicion(null)}
      size="max-w-md"
      footer={<>
          <button
            onClick={() => setModalConfirmarEliminarPosicion(null)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
          >
            Cancelar
          </button>
          <button
            onClick={confirmarEliminacionPosicion}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg shadow"
          >
            Eliminar Posición
          </button>
      </>}
    >
      <p className="text-xs text-slate-600">Se borrarán el puesto y todos sus cálculos salariales de este presupuesto.</p>
    </Modal>
  )}

  {/* ==========================================
      MODAL: CREAR NUEVA VERSIÓN EDITABLE
     ========================================== */}
  {/* PASAR A OBSOLETO Y CREAR UNO NUEVO */}
  {modalObsoleto && (
    <Modal
      title="Pasar a obsoleto y crear uno nuevo"
      subtitle={`${modalObsoleto.origen.codigoVersion || modalObsoleto.origen.id} · ${modalObsoleto.origen.cliente || 'Sin empresa'}`}
      onClose={() => setModalObsoleto(null)}
      footer={<>
        <Button onClick={() => setModalObsoleto(null)}>Cancelar</Button>
        <Button variant="primary" icon={Archive} onClick={pasarAObsoletoYCrearNuevo}>Pasar a obsoleto y crear el nuevo</Button>
      </>}
    >
      <div className="space-y-3 text-xs text-slate-600">
        <p><strong className="text-slate-900">{modalObsoleto.origen.id}</strong> pasa a <strong>Obsoleto</strong>: ya no se podrá enviar ni aceptar, pero se queda para consultar.</p>
        <p>Se crea un presupuesto nuevo, con número nuevo, que copia la empresa, los puestos, los costes, los extras, el margen y las condiciones. Se abre para revisarlo y editarlo.</p>
        <label className="block">
          <span className="block text-[11px] font-medium text-slate-600 mb-1">Motivo</span>
          <Select value={modalObsoleto.motivo} onChange={(e) => setModalObsoleto(m => ({ ...m, motivo: e.target.value }))} className="w-full">
            {MOTIVOS_OBSOLETO.map(m => <option key={m}>{m}</option>)}
          </Select>
        </label>
        {modalObsoleto.origen.estado === 'Firmado / Aceptado' && (
          <Notice tone="warning" icon={AlertTriangle}>Este presupuesto está aceptado por el cliente{modalObsoleto.origen.peticionCreada ? ` y tiene peticiones (${modalObsoleto.origen.peticionCreada})` : ''}. Las peticiones seguirán con sus tarifas hasta que se acepte el nuevo.</Notice>
        )}
        <p className="text-[11px] text-slate-500">Si solo hay que cambiar algo para negociar con el cliente, mejor «Nueva versión»: sigue siendo el mismo presupuesto.</p>
      </div>
    </Modal>
  )}

  {/* AÑADIR DOCUMENTO */}
  {modalDocumento && (
    <Modal
      title="Añadir documento"
      subtitle={datosActivos.codigoVersion}
      onClose={() => setModalDocumento(null)}
      footer={<>
        <Button onClick={() => setModalDocumento(null)}>Cancelar</Button>
        <Button variant="primary" icon={Upload} disabled={!modalDocumento.archivo} onClick={anadirDocumento}>Añadir</Button>
      </>}
    >
      <div className="space-y-3 text-xs">
        <label className="block">
          <span className="block text-[11px] font-medium text-slate-600 mb-1">Tipo de documento</span>
          <Select value={modalDocumento.tipo} onChange={(e) => setModalDocumento(m => ({ ...m, tipo: e.target.value }))} className="w-full">
            {TIPOS_DOCUMENTO.map(t => <option key={t}>{t}</option>)}
          </Select>
        </label>
        <label className="block">
          <span className="block text-[11px] font-medium text-slate-600 mb-1">Nombre (opcional)</span>
          <input value={modalDocumento.nombre} onChange={(e) => setModalDocumento(m => ({ ...m, nombre: e.target.value }))} placeholder="Si lo dejas vacío, el del archivo" className={`${CAMPO} w-full`} />
        </label>
        <label
          className={`block w-full cursor-pointer rounded-xl border-2 border-dashed p-5 text-center ${modalDocumento.archivo ? 'border-emerald-400 bg-emerald-50 text-emerald-700' : 'border-slate-300 text-slate-500 hover:border-indigo-400 hover:text-indigo-700'}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) setModalDocumento(m => ({ ...m, archivo: f })); }}
        >
          <input type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) setModalDocumento(m => ({ ...m, archivo: f })); e.target.value = ''; }} />
          {modalDocumento.archivo
            ? <><CheckCircle2 className="w-5 h-5 mx-auto mb-1" />{modalDocumento.archivo.name} (pulsa para cambiarlo)</>
            : <><Upload className="w-5 h-5 mx-auto mb-1" />Arrastra el archivo aquí o pulsa para elegirlo (PDF, JPG o PNG, hasta 10 MB)</>}
        </label>
        <label className="flex items-center gap-2 text-slate-600">
          <input type="checkbox" checked={modalDocumento.interno} onChange={(e) => setModalDocumento(m => ({ ...m, interno: e.target.checked }))} className="accent-indigo-600" />
          Solo uso interno (no se envía al cliente)
        </label>
      </div>
    </Modal>
  )}

  {modalNuevaVersionAbierto && (
    <Modal
      title={`¿Crear la versión ${presupuesto.versionNumero + 1}?`}
      onClose={() => setModalNuevaVersionAbierto(false)}
      footer={<>
          <button
            onClick={() => setModalNuevaVersionAbierto(false)}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
          >
            Volver sin crear
          </button>
          <button
            onClick={handleCrearNuevaVersion}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow flex items-center gap-1.5"
          >
            <GitBranch className="w-3.5 h-3.5" />
            Crear y Editar v{presupuesto.versionNumero + 1}
          </button>
      </>}
    >
      <div className="space-y-2 text-xs text-slate-600">
        <p>El presupuesto actual (<span className="font-mono">{presupuesto.codigoVersion}</span>) se queda en el historial tal como está.</p>
        <p>Se abrirá una copia en <strong>Borrador</strong> para cambiar tarifas, convenios o puestos.</p>
      </div>
    </Modal>
  )}

</div>
      );
    }

    // ==========================================
    // DESGLOSE DE LA TARIFA DE UN PUESTO
    // Dirección ve cómo se llega a la tarifa (todo interno). El cliente solo ve salario y tarifa.
    // ==========================================
    // Formato único de la web (ui/formato.ts)
    const euros = (n) => eurosHora(n || 0);
    const pct = (n) => porcentaje(n || 0);

    function DesgloseTarifa({ eco, rol, compacto = false }) {
      const t = eco.tarifaPVP || 0;
      const ancho = (v) => (t > 0 ? `${Math.max(0, (v / t) * 100)}%` : '0%');
      const filas = [
        { id: 'salario', nombre: 'Salario de convenio', valor: eco.salarioConvenioHora ?? eco.salarioBrutoHora, color: 'bg-indigo-500' },
        ...eco.desgloseConceptos.map(c => ({ id: c.id, nombre: c.propio ? `${c.nombre} (propio del puesto)` : c.nombre, valor: c.importeHora, color: c.esLegal ? 'bg-amber-500' : 'bg-amber-300', interno: true })),
      ];
      const margenNegativo = eco.margenEuroHora < 0;
      // Margen por debajo del mínimo de Mi ETT: se ve al editar, no solo al enviar (pedirá la aprobación de dirección)
      const bajoMinimo = !margenNegativo && MARGEN_MINIMO != null && eco.tarifaPVP > 0 && eco.margenPorcentaje < MARGEN_MINIMO;

      return (
        <div className="space-y-3">
          {rol === 'direccion' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Cómo se llega a la tarifa</span>
                <span className="inline-flex items-center gap-1"><EyeOff className="w-3 h-3" /> Interno: el cliente no lo ve</span>
              </div>
              {/* Barra: salario + costes internos + margen = tarifa */}
              <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100" title={`Tarifa ${euros(t)}`}>
                {filas.map(f => (
                  <div key={f.id} className={`${f.color} first:rounded-l-full`} style={{ width: ancho(f.valor) }} title={`${f.nombre}: ${euros(f.valor)}`} />
                ))}
                {!margenNegativo && <div className="bg-emerald-500 rounded-r-full" style={{ width: ancho(eco.margenEuroHora) }} title={`Margen: ${euros(eco.margenEuroHora)}`} />}
              </div>
              {!compacto && (
                <table className="w-full text-xs">
                  <tbody>
                    {filas.map(f => (
                      <tr key={f.id}>
                        <td className="py-0.5 pr-2">
                          <span className="inline-flex items-center gap-1.5 text-slate-600">
                            <span className={`w-2 h-2 rounded-sm ${f.color}`} />
                            {f.nombre}
                          </span>
                        </td>
                        <td className="py-0.5 text-right text-slate-800 whitespace-nowrap">{euros(f.valor)}</td>
                        <td className="py-0.5 pl-2 text-right text-[11px] text-slate-400 w-14">{t > 0 ? pct((f.valor / t) * 100) : '—'}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-slate-100">
                      <td className="pt-1.5 pr-2 font-medium text-slate-700">Coste total ETT</td>
                      <td className="pt-1.5 text-right font-medium text-slate-900 whitespace-nowrap">{euros(eco.costeTotalEmpresaHora)}</td>
                      <td />
                    </tr>
                    <tr>
                      <td className="py-0.5 pr-2">
                        <span className="inline-flex items-center gap-1.5 text-slate-600">
                          <span className={`w-2 h-2 rounded-sm ${margenNegativo ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                          Margen ETT
                        </span>
                      </td>
                      <td className={`py-0.5 text-right font-medium whitespace-nowrap ${margenNegativo ? 'text-rose-600' : 'text-emerald-700'}`}>{euros(eco.margenEuroHora)}</td>
                      <td className={`py-0.5 pl-2 text-right text-[11px] ${margenNegativo ? 'text-rose-600' : bajoMinimo ? 'text-amber-700 font-semibold' : 'text-emerald-700'}`}>{pct(eco.margenPorcentaje)}</td>
                    </tr>
                    {bajoMinimo && (
                      <tr><td colSpan={3} className="pt-0.5 text-[11px] text-amber-700">Por debajo del margen mínimo ({pct(MARGEN_MINIMO)}): para enviarlo hará falta la aprobación de dirección.</td></tr>
                    )}
                    <tr className="border-t border-slate-200">
                      <td className="pt-1.5 pr-2 font-semibold text-slate-900">Tarifa al cliente</td>
                      <td className="pt-1.5 text-right font-semibold text-slate-900 whitespace-nowrap">{euros(t)}</td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              )}
              {margenNegativo && <Notice tone="danger" icon={AlertTriangle}>La tarifa no cubre el coste: se pierde dinero en este puesto.</Notice>}
              {eco.bajoConvenio && <Notice tone="danger" icon={AlertTriangle}>Salario por debajo del convenio (mínimo {euros(eco.bajoConvenio.minimoHora)}): no se puede enviar hasta subirlo.</Notice>}
              {!margenNegativo && eco.tarifaSugerida > 0 && Math.abs(eco.tarifaSugerida - t) >= 0.01 && (
                <p className="text-[11px] text-slate-500">
                  Con el margen objetivo ({pct(eco.margenObjetivo)}) la tarifa sería <strong className="text-slate-700">{euros(eco.tarifaSugerida)}</strong>.
                </p>
              )}
            </div>
          )}

          {/* Lo que aparece en la propuesta */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1"><Eye className="w-3 h-3" /> En la propuesta al cliente</span>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
              <span className="text-slate-600">Salario <strong className="text-slate-900">{euros(eco.salarioBrutoHora)}</strong></span>
              <span className="text-slate-600">Tarifa <strong className="text-slate-900">{euros(t)}</strong></span>
            </div>
            <TablaExtras extras={eco.extras} />
          </div>
        </div>
      );
    }

    // Conceptos extra (horas extra, nocturnas...). Editable en el panel del puesto; solo lectura en la tarjeta.
    // conCoefSalario: solo en los extras por defecto del presupuesto. En cada puesto, el salario sale del convenio
    // (o lo escribe quien añade un extra nuevo). permitirNuevos: deja añadir conceptos extra propios.
    function TablaExtras({ extras, editable = false, onChange, conCoefSalario = false, permitirNuevos = false }) {
      const [nuevo, setNuevo] = useState('');
      if (!extras || (extras.length === 0 && !(editable && permitirNuevos))) return null;
      const cambiar = (id, campo, valor) => onChange(extras.map(x => (x.id === id ? { ...x, [campo]: valor } : x)));
      const quitar = (id) => onChange(extras.filter(x => x.id !== id));
      const anadir = () => {
        if (!nuevo.trim()) return;
        onChange([...extras, { id: `x-${Date.now()}`, concepto: nuevo.trim(), coefSalario: 1, salarioManual: '', recargoTarifa: '', tarifaManual: '', coefTarifa: '', mostrar: true, propio: true }]);
        setNuevo('');
      };
      const celda = 'h-7 w-16 bg-white border border-slate-200 rounded-md px-1.5 text-xs text-right focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500';
      return (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[11px] text-slate-500">
              <th className="py-1 text-left font-medium">Concepto extra</th>
              {editable && conCoefSalario && <th className="py-1 text-right font-medium">Coef. salario</th>}
              <th className="py-1 text-right font-medium">Salario</th>
              {editable && <th className="py-1 text-right font-medium" title="Recargo sobre la tarifa de la hora normal, o la tarifa en €/h. Solo vale una de las dos.">Tarifa en % o €/h</th>}
              <th className="py-1 text-right font-medium">Tarifa</th>
              <th className="py-1 text-right font-medium">En la propuesta</th>
            </tr>
          </thead>
          <tbody>
            {extras.map(x => (
              <tr key={x.id} className="border-t border-slate-100">
                <td className="py-1 text-slate-700">
                  {x.concepto}
                  {x.propio && <span className="ml-1 text-[10px] text-slate-400">(añadido)</span>}
                </td>
                {editable && conCoefSalario && (
                  <td className="py-1 text-right">
                    <input type="number" step="0.05" value={x.coefSalario} onChange={(e) => cambiar(x.id, 'coefSalario', e.target.value)} className={celda} aria-label={`Coeficiente de salario de ${x.concepto}`} />
                  </td>
                )}
                <td className="py-1 text-right text-slate-800 whitespace-nowrap">
                  {editable && !conCoefSalario && x.propio ? (
                    <input type="number" step="0.05" value={x.salarioManual ?? ''} placeholder={x.salarioHora != null ? numero(x.salarioHora) : ''} onChange={(e) => cambiar(x.id, 'salarioManual', e.target.value)} className={celda} aria-label={`Salario por hora de ${x.concepto}`} />
                  ) : x.salarioHora != null ? euros(x.salarioHora) : `×${x.coefSalario}`}
                </td>
                {editable && (
                  <td className="py-1 text-right">
                    <DosCasillas
                      porcentaje={x.recargoTarifa ?? ''}
                      importe={x.tarifaManual ?? ''}
                      sugeridoPorcentaje={x.recargoEquivalente ?? ((Number(x.coefSalario) || 1) - 1) * 100}
                      sugeridoImporte={x.tarifaHora}
                      prefijo="+"
                      etiqueta={`la tarifa de ${x.concepto}`}
                      onPorcentaje={(v) => onChange(extras.map(e => (e.id === x.id ? { ...e, recargoTarifa: v, tarifaManual: '', coefTarifa: '' } : e)))}
                      onImporte={(v) => onChange(extras.map(e => (e.id === x.id ? { ...e, tarifaManual: v, recargoTarifa: '', coefTarifa: '' } : e)))}
                    />
                  </td>
                )}
                <td className="py-1 text-right font-medium text-slate-900 whitespace-nowrap">{x.tarifaHora != null ? euros(x.tarifaHora) : '—'}</td>
                <td className="py-1 text-right">
                  {editable ? (
                    <input type="checkbox" checked={x.mostrar} onChange={(e) => cambiar(x.id, 'mostrar', e.target.checked)} className="accent-indigo-600" aria-label={`Mostrar ${x.concepto} en la propuesta`} />
                  ) : x.mostrar ? (
                    <span className="text-slate-600">Sí</span>
                  ) : (
                    <span className="text-slate-400" title="Está en la oferta y se podrá facturar, pero no se imprime en la propuesta">No se imprime</span>
                  )}
                </td>
                {editable && permitirNuevos && (
                  <td className="py-1 pl-2 text-right w-6">
                    {x.propio && <button type="button" onClick={() => quitar(x.id)} className="p-0.5 text-slate-400 hover:text-rose-600" title={`Quitar ${x.concepto}`} aria-label={`Quitar ${x.concepto}`}><Trash2 className="w-3.5 h-3.5" /></button>}
                  </td>
                )}
              </tr>
            ))}
            {editable && permitirNuevos && (
              <tr className="border-t border-slate-100">
                <td colSpan={7} className="pt-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={nuevo}
                      onChange={(e) => setNuevo(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); anadir(); } }}
                      placeholder="Nuevo concepto extra (p. ej., plus de peligrosidad, kilometraje)"
                      className="h-7 flex-1 bg-white border border-slate-200 rounded-md px-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                    <button type="button" onClick={anadir} disabled={!nuevo.trim()} className="h-7 px-2.5 rounded-md text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50 flex items-center gap-1"><Plus className="w-3 h-3" />Añadir</button>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      );
    }

    // Margen objetivo en dos casillas: % sobre la tarifa o €/h sobre el coste. Cuenta la que se rellena;
    // la otra enseña, en gris, lo que sale (si se puede calcular).
    function CasillasMargen({ tipo, porcentaje, importe, sugeridoPorcentaje, sugeridoImporte, disabled = false, onPorcentaje, onImporte }) {
      const celda = (activa) => `${CAMPO} w-full text-right disabled:bg-slate-50 ${activa ? '' : 'placeholder:text-slate-400'}`;
      return (
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="flex items-center gap-1.5">
              <input type="number" step="0.5" disabled={disabled} value={porcentaje} placeholder={sugeridoPorcentaje != null ? numero(sugeridoPorcentaje, 1) : '—'} onChange={(e) => onPorcentaje(e.target.value)} className={celda(tipo === 'porcentaje')} aria-label="Margen en porcentaje" />
              <span className={`text-xs ${tipo === 'porcentaje' ? 'text-slate-700 font-semibold' : 'text-slate-400'}`}>%</span>
            </span>
          </label>
          <label className="block">
            <span className="flex items-center gap-1.5">
              <input type="number" step="0.05" disabled={disabled} value={importe} placeholder={sugeridoImporte != null ? numero(sugeridoImporte) : '—'} onChange={(e) => onImporte(e.target.value)} className={celda(tipo === 'importe')} aria-label="Margen en euros por hora" />
              <span className={`text-xs whitespace-nowrap ${tipo === 'importe' ? 'text-slate-700 font-semibold' : 'text-slate-400'}`}>€/h</span>
            </span>
          </label>
        </div>
      );
    }

    // ==========================================
    // PESTAÑA EMPRESA: buscador inteligente que rellena los datos del cliente
    // ==========================================
    const sinAcentos = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

    function PestanaEmpresa({ datos, editable, onCambiar, onEditar, onAlta }) {
      const [busqueda, setBusqueda] = useState('');
      const [abierto, setAbierto] = useState(false);
      const [alta, setAlta] = useState(null); // empresa nueva: datos mínimos para presupuestar
      const empresa = EMPRESAS_CLIENTE.find(e => e.id === datos.empresaId);
      const altaValida = alta && alta.nombre.trim() && alta.cif.trim() && alta.contacto.trim() && /\S+@\S+\.\S+/.test(alta.email);
      // Alta en Empresas por la API, en borrador, con este contacto como destinatario de presupuestos
      const [dandoDeAlta, setDandoDeAlta] = useState(false);
      const darDeAlta = async () => {
        setDandoDeAlta(true);
        const e = await onAlta({
          nombre: alta.nombre.trim(), cif: alta.cif.trim().toUpperCase(), sector: alta.sector.trim(), ciudad: alta.ciudad.trim(), convenio: alta.convenio,
          contacto: { nombre: alta.contacto.trim(), cargo: alta.cargo.trim(), email: alta.email.trim(), telefono: alta.telefono.trim() },
        });
        setDandoDeAlta(false);
        if (!e) return;
        EMPRESAS_CLIENTE = [...EMPRESAS_CLIENTE, { ...e, nueva: true }];
        setAlta(null);
        elegir({ ...e, nueva: true });
      };
      const sugerencias = busqueda.trim().length < 2 ? [] : EMPRESAS_CLIENTE.filter(e => sinAcentos(`${e.nombre} ${e.cif} ${e.sector}`).includes(sinAcentos(busqueda.trim())));

      const elegir = (e) => {
        const c = e.contactos[0];
        onCambiar({
          empresaId: e.id, cliente: e.nombre, cif: e.cif, sector: e.sector, ciudad: e.ciudad, convenioEmpresa: e.convenio,
          contactoId: c?.id || '', contacto: c ? `${c.nombre}${c.cargo ? ` (${c.cargo})` : ''}` : '', emailContacto: c?.email || '', telefonoContacto: c?.telefono || '',
          comercial: datos.comercial || e.comercial,
        });
        setBusqueda('');
        setAbierto(false);
      };

      const fila = (k, v) => (
        <div>
          <dt className="text-[11px] text-slate-500">{k}</dt>
          <dd className="text-xs text-slate-800">{v || <span className="text-slate-400">—</span>}</dd>
        </div>
      );

      return (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Empresa, contacto y comercial</h3>
              <p className="text-xs text-slate-500">Busca la empresa y se rellenan sus datos, su contacto y el convenio de su actividad.</p>
            </div>
            {!editable && <Button icon={Edit3} onClick={onEditar}>Editar</Button>}
          </div>

          {editable && (
            <div className="relative max-w-2xl">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">{empresa ? 'Cambiar de empresa' : 'Empresa cliente *'}</label>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-2.5 top-2 text-slate-400" />
                <input
                  type="text"
                  autoFocus={!empresa}
                  value={busqueda}
                  onChange={(e) => { setBusqueda(e.target.value); setAbierto(true); }}
                  onFocus={() => setAbierto(true)}
                  onBlur={() => setTimeout(() => setAbierto(false), 150)}
                  placeholder="Escribe el nombre, el CIF o el sector de la empresa..."
                  className={`${CAMPO} w-full pl-8`}
                />
              </div>
              {abierto && busqueda.trim().length >= 2 && (
                <div className="absolute z-20 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden text-xs">
                  {sugerencias.length === 0 ? (
                    <div className="px-3 py-3 text-slate-500 flex flex-wrap items-center justify-between gap-2">
                      <span>No hay ninguna empresa con «{busqueda}».</span>
                      <button
                        type="button"
                        onMouseDown={(ev) => ev.preventDefault()}
                        onClick={() => { setAlta({ nombre: busqueda.trim(), cif: '', sector: '', ciudad: '', convenio: '', contacto: '', cargo: '', email: '', telefono: '' }); setBusqueda(''); setAbierto(false); }}
                        className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" />Darla de alta aquí
                      </button>
                    </div>
                  ) : (
                    sugerencias.map(e => (
                      <button
                        key={e.id}
                        type="button"
                        onMouseDown={(ev) => ev.preventDefault()}
                        onClick={() => elegir(e)}
                        className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-indigo-50"
                      >
                        <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-900 truncate">{e.nombre}</div>
                          <div className="text-[11px] text-slate-500">{e.cif} · {e.sector} · {e.ciudad}</div>
                        </div>
                        <span className="text-[11px] text-slate-400">{e.contactos.length} contactos</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {alta && (
            <div className="max-w-2xl rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 text-xs">
              <div>
                <div className="text-sm font-semibold text-slate-900">Empresa nueva</div>
                <p className="text-slate-500">Lo mínimo para presupuestar. Queda dada de alta en Empresas como borrador; el resto de la ficha (centros, facturación, documentos) se completa allí antes de crear peticiones.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {[['nombre', 'Razón social *', 'sm:col-span-2'], ['cif', 'CIF *', ''], ['sector', 'Sector o actividad', ''], ['ciudad', 'Población (provincia)', 'sm:col-span-2']].map(([k, t, cls]) => (
                  <label key={k} className={`flex flex-col gap-1 ${cls}`}>
                    <span className="text-[11px] font-medium text-slate-600">{t}</span>
                    <input type="text" value={alta[k]} onChange={(e) => setAlta(a => ({ ...a, [k]: e.target.value }))} className={`${CAMPO} w-full`} />
                  </label>
                ))}
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-[11px] font-medium text-slate-600">Convenio de su actividad</span>
                  <Select value={alta.convenio} onChange={(e) => setAlta(a => ({ ...a, convenio: e.target.value }))} className="w-full">
                    <option value="">Sin decidir (se elige en cada puesto)</option>
                    {CATALOGOS.convenios.filter(c => c.id !== 'otro').map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </Select>
                </label>
              </div>
              <div className="text-[11px] font-medium text-slate-600 pt-1">Contacto que recibe el presupuesto</div>
              <div className="grid gap-3 sm:grid-cols-2">
                {[['contacto', 'Nombre y apellidos *'], ['cargo', 'Cargo'], ['email', 'Email *'], ['telefono', 'Teléfono']].map(([k, t]) => (
                  <label key={k} className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-slate-600">{t}</span>
                    <input type={k === 'email' ? 'email' : 'text'} value={alta[k]} onChange={(e) => setAlta(a => ({ ...a, [k]: e.target.value }))} className={`${CAMPO} w-full`} />
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <Button size="sm" onClick={() => setAlta(null)}>Cancelar</Button>
                <Button size="sm" variant="primary" icon={Check} disabled={!altaValida || dandoDeAlta} onClick={darDeAlta}>Dar de alta y usarla</Button>
              </div>
            </div>
          )}

          {empresa?.nueva && (
            <Notice tone="info" icon={Info}>
              Empresa dada de alta desde este presupuesto, con los datos mínimos. Antes de crear peticiones, completa su ficha en <a href="#/empresas" className="font-medium underline">Empresas</a> (centros de trabajo, datos de facturación y documentación).
            </Notice>
          )}

          {!datos.cliente ? (
            <EmptyState icon={Building2} title="Aún no hay empresa" text={editable ? 'Busca la empresa arriba para empezar el presupuesto.' : 'Pulsa Editar para elegir la empresa.'} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5"><Building2 className="w-4 h-4 text-slate-400" /> Empresa</div>
                <dl className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">{fila('Razón social', datos.cliente)}</div>
                  {fila('CIF', datos.cif)}
                  {fila('Sector', datos.sector)}
                  <div className="col-span-2">{fila('Ubicación', datos.ciudad)}</div>
                  <div className="col-span-2">{fila('Convenio de su actividad', etiquetaConvenio(datos.convenioEmpresa))}</div>
                </dl>
                <p className="text-[11px] text-slate-400">Cada puesto parte de este convenio y se valida con su categoría y nivel.</p>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5"><User className="w-4 h-4 text-slate-400" /> Contacto</div>
                {editable && empresa && empresa.contactos.length > 0 ? (
                  <Select
                    className="w-full"
                    value={empresa.contactos.find(c => datos.contacto.startsWith(c.nombre))?.nombre || ''}
                    onChange={(e) => {
                      const c = empresa.contactos.find(x => x.nombre === e.target.value);
                      if (c) onCambiar({ contactoId: c.id || '', contacto: `${c.nombre}${c.cargo ? ` (${c.cargo})` : ''}`, emailContacto: c.email, telefonoContacto: c.telefono });
                    }}
                  >
                    <option value="">Elige un contacto</option>
                    {empresa.contactos.map(c => <option key={c.nombre} value={c.nombre}>{c.nombre} · {c.cargo}</option>)}
                  </Select>
                ) : editable ? (
                  <Notice tone="warning" icon={AlertTriangle}>Esta empresa no tiene contactos. Añádelo en Empresas o escríbelo aquí.</Notice>
                ) : null}
                {editable && (!empresa || empresa.contactos.length === 0) && (
                  <input type="text" value={datos.contacto} onChange={(e) => onCambiar({ contactoId: '', contacto: e.target.value })} placeholder="Nombre y cargo" className={`${CAMPO} w-full`} />
                )}
                <dl className="space-y-2">
                  {fila('Persona', datos.contacto)}
                  {fila('Email', datos.emailContacto)}
                  {fila('Teléfono', datos.telefonoContacto)}
                </dl>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5"><Briefcase className="w-4 h-4 text-slate-400" /> Gestión comercial ETT</div>
                {editable ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Comercial responsable *</label>
                      <Select className="w-full" value={datos.comercial} onChange={(e) => onCambiar({ comercial: e.target.value })}>
                        <option value="">Elige el comercial</option>
                        {COMERCIALES.map(c => <option key={c} value={c}>{c}</option>)}
                      </Select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Emisión</label>
                        <input type="date" value={datos.fechaEmision} onChange={(e) => onCambiar({ fechaEmision: e.target.value })} className={`${CAMPO} w-full`} />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Válido hasta *</label>
                        <input type="date" value={datos.fechaValidez} onChange={(e) => onCambiar({ fechaValidez: e.target.value })} className={`${CAMPO} w-full`} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <dl className="space-y-2">
                    {fila('Comercial', datos.comercial)}
                    {fila('Emisión', fecha(datos.fechaEmision))}
                    {fila('Válido hasta', fecha(datos.fechaValidez))}
                  </dl>
                )}
              </div>
            </div>
          )}
        </div>
      );
    }

    // ==========================================
    // PIPELINE: presupuestos por estado (se pueden arrastrar entre columnas)
    // ==========================================
    const ESTADOS_PIPELINE = [
      { estado: 'Borrador', tono: 'neutral' },
      { estado: 'En preparación', tono: 'warning' },
      { estado: 'Enviado a Cliente', tono: 'info', texto: 'Enviado' },
      { estado: 'Pendiente de Firma', tono: 'info', texto: 'Pendiente de firma' },
      { estado: 'Firmado / Aceptado', tono: 'success', texto: 'Aceptado' },
      { estado: 'Rechazado', tono: 'danger' },
      { estado: 'Obsoleto', tono: 'neutral' },
    ];

    function PipelinePresupuestos({ lista, onAbrir, onMover }) {
      const [sobre, setSobre] = useState(null);
      return (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {ESTADOS_PIPELINE.map(col => {
            const items = lista.filter(p => p.estado === col.estado);
            return (
              <div
                key={col.estado}
                onDragOver={(e) => { e.preventDefault(); setSobre(col.estado); }}
                onDragLeave={() => setSobre(null)}
                onDrop={(e) => { e.preventDefault(); setSobre(null); onMover(e.dataTransfer.getData('text/plain'), col.estado); }}
                className={`w-64 shrink-0 rounded-xl border p-2 space-y-2 transition-colors ${sobre === col.estado ? 'border-indigo-400 bg-indigo-50/60' : 'border-slate-200 bg-slate-50'}`}
              >
                <div className="flex items-center justify-between px-1 pt-1">
                  <Badge tone={col.tono} dot>{col.texto || col.estado}</Badge>
                  <span className="text-[11px] text-slate-500">{items.length} · {eurosTotal(items.reduce((s, p) => s + (p.importe || 0), 0))}</span>
                </div>
                {items.length === 0 && <div className="px-2 py-6 text-center text-[11px] text-slate-400">Arrastra aquí</div>}
                {items.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)}
                    onClick={() => onAbrir(p)}
                    className="w-full text-left rounded-lg border border-slate-200 bg-white p-3 shadow-xs hover:border-indigo-300 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-500">{p.id}</span>
                      <GripVertical className="w-3.5 h-3.5 text-slate-300" />
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-900 line-clamp-2">{p.cliente}</div>
                    <div className="text-[11px] text-slate-500 line-clamp-1">{p.titulo}</div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{p.puestosCount} puestos · {eurosHora(p.tarifaMedia)}</span>
                      <span>{fecha(p.fechaValidez)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">{p.comercial}</span>
                      <span className="font-medium text-slate-900">{eurosTotal(p.importe)}</span>
                    </div>
                    {['Enviado a Cliente', 'Pendiente de Firma'].includes(p.estado) && (p.diasSinRespuesta || 0) >= DIAS_RECORDATORIO && (
                      <div className="mt-1 text-[11px] text-amber-700">Sin respuesta · {p.diasSinRespuesta} días</div>
                    )}
                    {p.estado === 'Rechazado' && p.motivoRechazo && <div className="mt-1 text-[11px] text-slate-500">{p.motivoRechazo}</div>}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      );
    }

    // ==========================================
    // COSTES INTERNOS POR PUESTO
    // El escandallo del presupuesto da el valor por defecto; cada puesto decide si se le aplica y con qué valor.
    // Los legales (Seguridad Social, indemnización) se aplican siempre.
    // ==========================================
    const unidadConcepto = (c) => ({ porcentaje: '%', fijo_hora: '€/h', fijo_jornada: '€/día', fijo_mes: '€/mes' }[c.tipo] || '');
    const valorConcepto = (c) => (c.tipo === 'porcentaje' ? porcentaje(c.valor, 2) : `${numero(c.valor)} ${unidadConcepto(c) || '€'}`);

    function ajusteDe(pos, c) {
      const a = pos.conceptos?.[c.id] || {};
      const lleno = (v) => v !== '' && v != null;
      let porcentaje = lleno(a.porcentaje) ? a.porcentaje : '';
      let importe = lleno(a.importe) ? a.importe : '';
      // Ajustes guardados con un solo valor (en la unidad del concepto)
      if (!lleno(porcentaje) && !lleno(importe) && lleno(a.valor)) {
        if (c.tipo === 'porcentaje') porcentaje = a.valor; else if (c.tipo === 'fijo_hora') importe = a.valor;
      }
      return { aplica: c.esObligatorioLegal ? true : a.aplica !== false, porcentaje, importe };
    }
    // Lo que el puesto hereda del presupuesto, para enseñarlo en gris en su casilla
    const defectoPorcentaje = (c) => (c.tipo === 'porcentaje' ? Number(c.valor) : null);
    const defectoImporte = (c) => (c.tipo === 'fijo_hora' ? Number(c.valor) : null);

    // Dos casillas, % y €/h: cuenta la que se rellena y la otra se vacía, así nunca cuentan las dos
    function DosCasillas({ porcentaje, importe, sugeridoPorcentaje, sugeridoImporte, disabled = false, onPorcentaje, onImporte, prefijo = '', etiqueta = '' }) {
      const celda = 'h-7 w-14 bg-white border border-slate-200 rounded-md px-1.5 text-xs text-right focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400 placeholder:text-slate-300';
      const pctActivo = porcentaje !== '' && porcentaje != null;
      const impActivo = importe !== '' && importe != null;
      const fmt = (n, d) => (n == null || Number.isNaN(n) ? '—' : numero(n, d));
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <input type="number" step="0.1" value={porcentaje ?? ''} placeholder={impActivo ? '' : fmt(sugeridoPorcentaje, 1)} disabled={disabled} onChange={(e) => onPorcentaje(e.target.value)} className={celda} aria-label={`Porcentaje de ${etiqueta}`} />
          <span className={`text-[11px] ${pctActivo ? 'text-slate-700 font-semibold' : 'text-slate-400'}`}>{prefijo}%</span>
          <span className="text-[11px] text-slate-300">o</span>
          <input type="number" step="0.01" value={importe ?? ''} placeholder={pctActivo ? '' : fmt(sugeridoImporte, 2)} disabled={disabled} onChange={(e) => onImporte(e.target.value)} className={celda} aria-label={`Importe en euros por hora de ${etiqueta}`} />
          <span className={`text-[11px] ${impActivo ? 'text-slate-700 font-semibold' : 'text-slate-400'}`}>€/h</span>
        </span>
      );
    }

    // Matriz conceptos x puestos (en Escandallo): ver y ajustar de un vistazo
    function MatrizConceptos({ conceptos, posiciones, editable, onCambiar }) {
      if (posiciones.length === 0) return null;
      const celda = 'h-7 w-16 bg-white border border-slate-200 rounded-md px-1.5 text-xs text-right focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400';
      return (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                <th className="py-2 px-3 text-left font-medium">Concepto interno</th>
                <th className="py-2 px-3 text-right font-medium whitespace-nowrap">Por defecto</th>
                {posiciones.map(p => <th key={p.id} className="py-2 px-3 text-left font-medium min-w-[210px]">{p.nombre || 'Puesto sin nombre'}<span className="block font-normal text-slate-400">en % o en €/h</span></th>)}
              </tr>
            </thead>
            <tbody>
              {conceptos.map(c => (
                <tr key={c.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 px-3 text-slate-700">
                    {c.nombre}
                    {c.esObligatorioLegal && <span className="ml-1.5 text-[11px] text-slate-400">(legal, siempre)</span>}
                  </td>
                  <td className="py-2 px-3 text-right whitespace-nowrap text-slate-500">{valorConcepto(c)}</td>
                  {posiciones.map(p => {
                    const a = ajusteDe(p, c);
                    return (
                      <td key={p.id} className="py-2 px-3">
                        {c.esObligatorioLegal ? (
                          <span className="text-slate-400">{valorConcepto(c)}</span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={a.aplica}
                              disabled={!editable}
                              onChange={(e) => onCambiar(p.id, c.id, { aplica: e.target.checked })}
                              className="accent-indigo-600"
                              aria-label={`Aplicar ${c.nombre} a ${p.nombre}`}
                            />
                            <DosCasillas
                              porcentaje={a.porcentaje}
                              importe={a.importe}
                              sugeridoPorcentaje={defectoPorcentaje(c)}
                              sugeridoImporte={defectoImporte(c)}
                              disabled={!editable || !a.aplica}
                              etiqueta={`${c.nombre} en ${p.nombre}`}
                              onPorcentaje={(v) => onCambiar(p.id, c.id, { porcentaje: v, importe: '', valor: '' })}
                              onImporte={(v) => onCambiar(p.id, c.id, { importe: v, porcentaje: '', valor: '' })}
                            />
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    // Lista de costes internos de un puesto (panel del puesto)
    function ConceptosPuesto({ conceptos, pos, onCambiar }) {
      const celda = 'h-7 w-20 bg-white border border-slate-200 rounded-md px-1.5 text-xs text-right focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400';
      return (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {conceptos.map(c => {
            const a = ajusteDe(pos, c);
            return (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                <input
                  type="checkbox"
                  checked={a.aplica}
                  disabled={c.esObligatorioLegal}
                  onChange={(e) => onCambiar(c.id, { aplica: e.target.checked })}
                  className="accent-indigo-600"
                  aria-label={`Aplicar ${c.nombre}`}
                />
                <span className={`flex-1 ${a.aplica ? 'text-slate-700' : 'text-slate-400 line-through'}`}>
                  {c.nombre}
                  {c.esObligatorioLegal && <span className="ml-1.5 text-[11px] text-slate-400 no-underline">(legal, siempre)</span>}
                </span>
                {c.esObligatorioLegal ? (
                  <span className="text-slate-500 whitespace-nowrap">{valorConcepto(c)}</span>
                ) : (
                  <DosCasillas
                    porcentaje={a.porcentaje}
                    importe={a.importe}
                    sugeridoPorcentaje={defectoPorcentaje(c)}
                    sugeridoImporte={defectoImporte(c)}
                    disabled={!a.aplica}
                    etiqueta={`${c.nombre} en este puesto`}
                    onPorcentaje={(v) => onCambiar(c.id, { porcentaje: v, importe: '', valor: '' })}
                    onImporte={(v) => onCambiar(c.id, { importe: v, porcentaje: '', valor: '' })}
                  />
                )}
              </li>
            );
          })}
        </ul>
      );
    }

    // ==========================================
    // IMPORTES, REVISIÓN ANTES DE ENVIAR, PROPUESTA Y VERSIONES
    // ==========================================
    const eurosTotal = (n) => importe(Number(n) || 0, 0);
    const horasFmt = (n) => cantidad(Number(n) || 0);

    function totalesDe(datos) {
      const ecos = datos.posiciones.map(p => calcularEconomiaPosicion(p, datos.conceptosEscandallo, margenDe(datos)));
      const suma = (k) => ecos.reduce((s, e) => s + (e[k] || 0), 0);
      const facturacion = suma('facturacionTotal');
      const costeTotal = suma('costeServicio');
      const margen = facturacion - costeTotal;
      const horas = suma('horasTotales');
      // Como los totales de calc/quote.ts (calculateQuote) y el listado: medias ponderadas por horas
      // (personas × horas) y el % de margen redondeado a dos decimales antes de pintarlo.
      return {
        ecos,
        facturacion,
        costeTotal,
        margenTotal: margen,
        margenTotalPct: facturacion > 0 ? Math.round((margen / facturacion) * 10000) / 100 : 0,
        personas: datos.posiciones.reduce((s, p) => s + (Number(p.personas) || 1), 0),
        horas,
        tarifaMedia: horas > 0 ? facturacion / horas : 0,
        costeMedio: horas > 0 ? costeTotal / horas : 0,
      };
    }

    // Comprobaciones antes de enviar. tipo: 'error' bloquea; 'aprobacion' necesita el visto bueno de dirección.
    function revisarPresupuesto(datos) {
      const { ecos } = totalesDe(datos);
      const hoy = hoyLocal();
      const bajoCoste = datos.posiciones.filter((p, i) => ecos[i].tarifaPVP > 0 && ecos[i].margenEuroHora < 0).map(p => p.nombre);
      const bajoMinimo = MARGEN_MINIMO == null ? [] : datos.posiciones.filter((p, i) => ecos[i].margenEuroHora >= 0 && ecos[i].margenPorcentaje < MARGEN_MINIMO).map(p => p.nombre);
      // Pagar por debajo del convenio de la empresa usuaria se bloquea siempre (art. 11 de la Ley 14/1994)
      const bajoConvenio = datos.posiciones.filter((p, i) => ecos[i].bajoConvenio).map(p => p.nombre);
      const aprobado = datos.aprobacion?.estado === 'aprobada';
      return [
        { ok: !!datos.cliente, tipo: 'error', texto: 'Empresa elegida', pestana: 'empresa' },
        { ok: !!datos.contacto && !!datos.emailContacto, tipo: 'error', texto: 'Contacto con email para enviar la propuesta', pestana: 'empresa' },
        { ok: !!datos.comercial, tipo: 'error', texto: 'Comercial responsable', pestana: 'empresa' },
        { ok: !!datos.fechaValidez && datos.fechaValidez >= hoy, tipo: 'error', texto: 'Fecha de validez futura', pestana: 'empresa' },
        { ok: datos.posiciones.length > 0, tipo: 'error', texto: 'Al menos un puesto', pestana: 'posiciones' },
        { ok: datos.posiciones.every(p => Number(p.tarifaHoraOfertada) > 0), tipo: 'error', texto: 'Todos los puestos tienen tarifa', pestana: 'posiciones' },
        { ok: bajoConvenio.length === 0, tipo: 'error', texto: bajoConvenio.length ? `Salario por debajo del convenio: ${bajoConvenio.join(', ')}. No se puede pagar menos que el convenio de la empresa usuaria.` : 'Ningún salario por debajo del convenio', pestana: 'posiciones' },
        { ok: bajoCoste.length === 0, tipo: 'error', texto: bajoCoste.length ? `Tarifa por debajo del coste: ${bajoCoste.join(', ')}` : 'Ninguna tarifa por debajo del coste', pestana: 'posiciones' },
        { ok: bajoMinimo.length === 0 || aprobado, tipo: 'aprobacion', texto: MARGEN_MINIMO == null ? 'Sin margen mínimo (se configura en Mi ETT)' : bajoMinimo.length ? `Margen por debajo del ${MARGEN_MINIMO} %: ${bajoMinimo.join(', ')}${aprobado ? ' (aprobado por un responsable)' : ''}` : `Margen de todos los puestos ≥ ${MARGEN_MINIMO} %`, pestana: 'posiciones', detalle: bajoMinimo },
      ];
    }

    // La propuesta tal como la recibe el cliente: solo salario, tarifa, conceptos extra que se imprimen y condiciones
    function VistaPropuesta({ datos, ett }) {
      const { ecos } = totalesDe(datos);
      const etiqueta = (lista, id, custom) => CATALOGOS[lista]?.find(x => x.id === id)?.label || custom || '—';
      return (
        <div className="bg-slate-100 rounded-lg p-4 overflow-auto max-h-[65vh]">
          <div className="mx-auto max-w-2xl bg-white border border-slate-200 shadow-sm p-8 space-y-5 text-xs text-slate-700">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-sm font-semibold text-slate-900">{ett?.nombre || 'La ETT'}</div>
                <div className="text-[11px] text-slate-500">{[ett?.cif && `CIF ${ett.cif}`, ett?.autorizacion ? `Autorización de ETT n.º ${ett.autorizacion}` : 'N.º de autorización sin indicar en Mi ETT'].filter(Boolean).join(' · ')}</div>
                <div className="text-[11px] text-slate-500">Propuesta de servicios de puesta a disposición</div>
              </div>
              <div className="text-right text-[11px] text-slate-500">
                <div className="font-mono text-slate-700">{datos.codigoVersion}</div>
                <div>Emitida el {fecha(datos.fechaEmision)}</div>
                <div>Válida hasta el {fecha(datos.fechaValidez)}</div>
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Para</div>
              <div className="font-medium text-slate-900">{datos.cliente || 'Empresa sin elegir'}</div>
              <div>{datos.contacto}</div>
            </div>
            {datos.titulo && <div className="text-sm font-semibold text-slate-900">{datos.titulo}</div>}
            {datos.posiciones.length === 0 ? (
              <p className="text-slate-400">Sin puestos.</p>
            ) : (
              datos.posiciones.map((p, i) => {
                const extras = ecos[i].extras.filter(x => x.mostrar);
                return (
                  <div key={p.id} className="space-y-2">
                    <div className="flex items-baseline justify-between border-b border-slate-200 pb-1">
                      <span className="font-semibold text-slate-900">{p.nombre}</span>
                      <span className="text-[11px] text-slate-500">{Number(p.personas) || 1} {Number(p.personas) === 1 ? 'persona' : 'personas'} · {etiquetaConvenio(p.convenio, p.convenioCustom)}</span>
                    </div>
                    <table className="w-full">
                      <thead>
                        <tr className="text-[11px] text-slate-500">
                          <th className="py-1 text-left font-medium">Concepto</th>
                          <th className="py-1 text-right font-medium">Salario</th>
                          <th className="py-1 text-right font-medium">Tarifa</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="py-0.5">Hora ordinaria</td>
                          <td className="py-0.5 text-right">{euros(ecos[i].salarioBrutoHora)}</td>
                          <td className="py-0.5 text-right font-medium text-slate-900">{euros(ecos[i].tarifaPVP)}</td>
                        </tr>
                        {extras.map(x => (
                          <tr key={x.id}>
                            <td className="py-0.5">{x.concepto}</td>
                            <td className="py-0.5 text-right">{euros(x.salarioHora)}</td>
                            <td className="py-0.5 text-right font-medium text-slate-900">{euros(x.tarifaHora)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {p.descripcionTareas && <p className="text-[11px] text-slate-500">{p.descripcionTareas}</p>}
                  </div>
                );
              })
            )}
            <div className="space-y-1 border-t border-slate-200 pt-3">
              <div className="font-semibold text-slate-900">Condiciones</div>
              <div>Modalidad: {etiqueta('modalidades', datos.modalidad, datos.modalidadCustom)}</div>
              <div>Forma de pago: {etiqueta('formasPago', datos.formaPago, datos.formaPagoCustom)}</div>
              <div>Garantía de sustitución: {etiqueta('garantiasSustitucion', datos.garantiaSustitucion, datos.garantiaSustitucionCustom)}</div>
              <div>Precios sin IVA.</div>
            </div>
            {datos.observacionesComerciales && <p className="text-[11px] text-slate-500">{datos.observacionesComerciales}</p>}
            <div className="grid grid-cols-2 gap-8 pt-6 text-[11px] text-slate-400">
              <div className="border-t border-slate-200 pt-1">Por la ETT</div>
              <div className="border-t border-slate-200 pt-1">Por el cliente</div>
            </div>
          </div>
        </div>
      );
    }

    // Comparación de una versión anterior con la actual
    function ComparacionVersiones({ anterior, actual }) {
      const ta = totalesDe(anterior);
      const tb = totalesDe(actual);
      const ids = [...new Set([...anterior.posiciones.map(p => p.id), ...actual.posiciones.map(p => p.id)])];
      const fila = (nombre, a, b, nota) => {
        const cambia = a !== b;
        return (
          <tr key={nombre} className="border-t border-slate-100">
            <td className="py-1.5 pr-3 text-slate-700">{nombre}{nota}</td>
            <td className="py-1.5 px-3 text-right text-slate-500 whitespace-nowrap">{a}</td>
            <td className={`py-1.5 pl-3 text-right whitespace-nowrap ${cambia ? 'font-medium text-slate-900 bg-amber-50' : 'text-slate-700'}`}>{b}</td>
          </tr>
        );
      };
      return (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[11px] text-slate-500">
              <th className="py-1 text-left font-medium">Qué</th>
              <th className="py-1 px-3 text-right font-medium">{anterior.codigoVersion}</th>
              <th className="py-1 pl-3 text-right font-medium">{actual.codigoVersion} (actual)</th>
            </tr>
          </thead>
          <tbody>
            {ids.map(id => {
              const pa = anterior.posiciones.find(p => p.id === id);
              const pb = actual.posiciones.find(p => p.id === id);
              const ea = pa && calcularEconomiaPosicion(pa, anterior.conceptosEscandallo, margenDe(anterior));
              const eb = pb && calcularEconomiaPosicion(pb, actual.conceptosEscandallo, margenDe(actual));
              const nombre = (pb || pa).nombre;
              const nota = !pa ? <Badge tone="success">Nuevo</Badge> : !pb ? <Badge tone="danger">Quitado</Badge> : null;
              return [
                fila(`${nombre} · tarifa`, ea ? euros(ea.tarifaPVP) : '—', eb ? euros(eb.tarifaPVP) : '—', nota && <span className="ml-1.5">{nota}</span>),
                fila(`${nombre} · personas`, pa ? String(Number(pa.personas) || 1) : '—', pb ? String(Number(pb.personas) || 1) : '—'),
              ];
            })}
            {fila('Facturación estimada', eurosTotal(ta.facturacion), eurosTotal(tb.facturacion))}
            {fila('Margen total', `${eurosTotal(ta.margenTotal)} (${pct(ta.margenTotalPct)})`, `${eurosTotal(tb.margenTotal)} (${pct(tb.margenTotalPct)})`)}
            {fila('Válido hasta', anterior.fechaValidez, actual.fechaValidez)}
          </tbody>
        </table>
      );
    }
