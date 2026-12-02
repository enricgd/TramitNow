# Arreglos del QA de la demo (02/12/2026), parte web (hecho en desarrollo, para revisar)

- **Fecha**: 2026-12-02
- **Estado**: pendiente <!-- los hizo desarrollo sobre las pantallas del diseñador: el diseñador los revisa y los ajusta -->
- **Rama y commits**: `claude/fase1-frontend-16f087` (desarrollo, no `design`)
- **Informe**: `docs/qa/2026-12-02-qa-demo.md`
- **Cómo verlo**: `npm --prefix apps/web run dev` (demo, sin red).

## Resumen

Desarrollo ha corregido lo que el QA encontró en la web. Son cambios pequeños sobre las pantallas existentes (textos,
avisos, una casilla, columnas), sin pantallas nuevas. **Pedimos al diseñador que los revise** y los pase a las maquetas si
procede.

## Dónde está la versión buena

| Fichero de `apps/web` | Maqueta de `design/` desactualizada | Partes afectadas |
|---|---|---|
| `src/firma/FirmaPublica.tsx` | — | Textos de los estados, motivo del rechazo con contador, «Firmar» espera a que cargue el documento, texto de aceptación que se parte en móvil |
| `src/views/LaboralView.jsx` | `design/laboral.html` | «Generar enlace nuevo y copiar» (confirma si ya se envió), ventana del enlace con «Ya lo he copiado», contratos anulados visibles, «Empieza hoy», columna de acciones fija |
| `src/views/EmpresasView.jsx` | `design/empresas.html` | Contacto: «Firma los CPD» con tipo y número de documento; categoría recortada en la lista; Responsable y Última actividad solo desde 1280 px |
| `src/views/PresupuestosView.jsx` | `design/presupuestos.html` | Propuesta con nombre, CIF y n.º de autorización de Mi ETT y fecha dd/mm/aaaa; margen bajo el mínimo visible al editar; «Marcar como enviada»; pestaña en la URL; sin «ID: pos-…» |
| `src/views/PeticionesView.jsx` | `design/peticiones.html` | Avisos de jornada (40 h/semana, 9 h/día) en lugar de «Cumple convenio laboral»; aviso del art. 8 en Plazas y al proponer o confirmar; aviso al cancelar con personas confirmadas; pestaña en la URL; plurales |
| `src/views/CandidatosView.jsx` | `design/candidatos.html` | Casillas RGPD y carretillero sin marcar; nombre de la ETT activa en mensajes y cláusula; «Asignar» desactivado para quien ocupa plaza; Ubicación y Origen solo desde 1280 px |
| `src/views/FichaEttView.jsx`, `MisionView.jsx`, `HorasView.jsx` | — | Texto de ejemplo sin «ETT Global»; columna de acciones fija |
| `src/App.tsx`, `src/ui/salida.ts` | — | Aviso de cambios sin guardar al recargar y al cambiar de pantalla |

## Cambios

### Firma

- Página pública: «Este enlace no es válido» también para `/firmar/` sin token. Enlace anulado y caducado con su propio
  mensaje. Tras rechazar, «Hemos guardado tu respuesta y el motivo», distinto para persona y cliente.
- El motivo del rechazo pide al menos 3 caracteres, con contador «N de 500».
- El texto de aceptación (con la huella SHA-256) se parte a 375 px, aquí y en «Firmar en nombre de la ETT».
- Contratos y altas: «Copiar enlace» pasa a **«Generar enlace nuevo y copiar»** y pregunta si ya había uno enviado. Si
  el navegador no deja copiar, sale una ventana con el enlace y el nombre del firmante; el envío se anota solo con «Ya lo
  he copiado».
- Contacto de la empresa: casilla **«Firma los CPD»** con tipo y número de documento (lo exige la firma del CPD). El
  texto «No pedimos DNI» pasa a «Solo se exige nombre y teléfono o email. El DNI o NIE, solo de quien firma los CPD».

### Legal

- Propuesta al cliente: cabecera con la razón social, el CIF y «Autorización de ETT n.º …» de la sociedad del
  presupuesto (Mi ETT). Sin número, dice «N.º de autorización sin indicar en Mi ETT». Validez en dd/mm/aaaa.
- Nuevo candidato: las casillas RGPD y de carretillero vienen **sin marcar**. La cláusula nombra la ETT activa. La
  importación de portales no da el consentimiento por hecho.
- La ficha del candidato ya no dice a la vez que falta el consentimiento y que está vigente: manda el consentimiento.
- Horario de la petición: en lugar de «Cumple convenio laboral» (fijo), avisos en ámbar si pasa de 40 h por semana
  (art. 34.1 ET) o de 9 h en un día (art. 34.3 ET). Si no pasa, «Dentro de 40 h por semana y 9 h al día. Revisa lo que
  diga el convenio».
- Art. 8: aviso rojo en la pestaña Plazas con lo que bloquea. Al proponer o confirmar, se pide confirmación.
- Al cancelar una petición con personas confirmadas, aviso de que sus contratos y altas no se anulan solos.

### Funcionales

- Fechas «Antes del…» y «hoy» en hora local (no UTC).
- Peticiones: tras proponer, confirmar o retirar, se refrescan el estado y las plazas de la cabecera.
- Candidatos: «Asignar» está desactivado para quien ya ocupa una plaza, con un título que dice cuál. El asistente
  preselecciona una petición con plazas libres y cuenta las plazas como el listado. Si la persona ya está en esa
  selección, lo dice y no hace nada.
- Cambios sin guardar (presupuesto en edición, horario o texto de la petición, ficha del candidato): el navegador avisa
  al recargar, y la app pregunta al cambiar de pantalla o al volver al listado.
- La pestaña abierta de un presupuesto o de una petición va en la URL (`#/presupuestos/PRE-…/condiciones`) y
  sobrevive a F5.
- Presupuesto: el margen bajo el mínimo de Mi ETT se ve al editar el puesto y en su tarjeta. El botón final pasa a
  «Marcar como enviada», y el aviso dice que la app no manda el correo.
- Contratos anulados: siguen en el expediente, tachados, con «Anulado» y el motivo.
- Textos:
  - los errores de la API nombran los campos en español («Fecha de fin», «Horario, lunes: descanso») y sin
    «(branchId)»;
  - sin «ID: pos-…»;
  - plurales («1 cubierta», «1 plaza»);
  - sin Title Case en varios títulos.
- Tablas a 1040 px: la columna de acciones queda fija a la derecha (clase `tabla-listado` en `index.css`), y las
  columnas secundarias se ocultan por debajo de 1280 px.

### Con el backend del QA (76029f3)

- Página pública:
  - la identificación vale solo en el navegador que puso el código. El token de sesión va en `sessionStorage` y en la cabecera
    `X-Signature-Session`;
  - si caduca (30 min) o falta, vuelve al paso 1 con «Ha pasado demasiado tiempo. Por seguridad, vuelve a escribir los 4
    últimos caracteres…»;
  - el visor usa la URL para verlo en línea, sin descarga. «Abrir o descargar el documento» pide una URL nueva en cada
    pulsación;
  - si el visor no ha cargado antes de que caduque la URL, se pide otra; también hay «¿No se ve? Volver a cargarlo».
- «Pedir la firma del CPD»:
  - solo ofrece CPD generados para firmar (tipo `request_cpd`, nunca el CPD previo) y no deja subir un PDF;
  - con el botón **«Generar el CPD»**, se genera y queda elegido;
  - dice a qué contacto le llega el enlace y no deja crear la solicitud si la petición no tiene contacto firmante;
  - los avisos del periodo (`warnings`) salen al crearla y en la solicitud pendiente.
- KPI «CPD sin firmar»: solo el CPD (`facets.cpdUnsigned`), sin las declaraciones del art. 8.
- Jornada: con el horario guardado, los avisos de la API (límites de Mi ETT). Mientras se edita, el mismo cálculo en la
  web.
- Revisión del presupuesto:
  - los avisos (`warning`, p. ej. el SMI) solo avisan: no piden aprobación;
  - el texto final dice que la app no manda el correo.
- Condiciones del presupuesto (B1):
  - forma de pago, garantía y modalidad tienen la opción «Sin indicar». Antes, con el valor vacío, el navegador enseñaba la
    primera opción y no se guardaba nada;
  - fuera el IVA del 10 % y la modalidad «On-Site / master vendor». Un presupuesto antiguo los enseña tal cual («ya no se
    ofrece» o como modalidad propia).

## Pendiente

- Facturación sigue siendo maqueta con los datos fijos de la ETT de ejemplo (`FacturacionView.jsx`, constante `ETT`).
