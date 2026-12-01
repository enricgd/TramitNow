# Firma simple en la app: página pública de firma y firma en el expediente (hecho en desarrollo, para revisar)

- **Fecha**: 2026-11-27
- **Estado**: pendiente <!-- la hizo desarrollo sin maqueta: el diseñador la revisa y la ajusta -->
- **Rama y commits**: `claude/fase1-frontend-16f087` (desarrollo, no `design`)
- **Cómo verlo**: `npm --prefix apps/web run dev`:
  - página pública, en ancho de móvil: http://localhost:5173/firmar/demo (los 4 últimos del ejemplo salen en pantalla),
    /firmar/demo-cliente (el CPD, para el cliente), /firmar/demo-caducado y /firmar/demo-bloqueado;
  - en la app: #/laboral → abrir el expediente de Laura Morales, Unai García o Mamadou Diallo.

## Resumen

La ETT envía el contrato (y el CPD) a firmar desde la app: a la persona le llega un enlace por WhatsApp, lo abre en
el móvil sin cuenta, confirma los 4 últimos de su DNI/NIE, lee el documento y firma. Después firma la ETT con su
sesión. Desarrollo lo ha hecho con los componentes que ya había y, para la página pública, una pantalla propia muy
sencilla. **Pedimos al diseñador que lo revise y lo ajuste.**

## Dónde está la versión buena

| Fichero de `apps/web` | Maqueta de `design/` desactualizada | Partes afectadas |
|---|---|---|
| `src/firma/FirmaPublica.tsx` | — (nueva) | Toda la página pública de firma |
| `src/views/LaboralView.jsx` | `design/laboral.html` | Bloque «Firma en la app» en los pasos CPD y Contrato, bandeja «Pendientes de tu firma», ventana «Pedir la firma» |

## Cambios

### Página pública de firma (`/firmar/<token>`)

- Fuera del ERP, sin menú: cabecera blanca con el nombre de la ETT y contenido centrado de 512 px, texto base 16 px,
  botones a todo el ancho de 56 px de alto.
- **Paso 1**: «Hola, Nombre: tienes un documento para firmar» y un campo grande para los 4 últimos caracteres del
  DNI/NIE, con los intentos que quedan y el error en rojo.
- **Paso 2**: título del documento, resumen (empresa donde trabajará, puesto, fechas, quién le contrata) y el PDF
  en un visor con «Abrir o descargar el documento».
- **Paso 3**: casilla con el texto exacto de aceptación, «Firmar» y «No quiero firmarlo» (pide el motivo).
- **Final**: «Documento firmado» y, cuando han firmado todos, «Descargar mi copia firmada».
- **Estados**: enlace caducado, bloqueado por intentos o ya no válido, todos con «Pide un enlace nuevo a tu ETT».

### Contratos y altas

- En los pasos **CPD** y **Contrato**, un bloque «Firma en la app»:
  - cada solicitud con su estado y sus firmantes en orden;
  - cada firmante con su estado, el enlace activo o bloqueado y cuándo y por dónde se envió;
  - botones «Enviar por WhatsApp» (abre WhatsApp con el mensaje), «Copiar enlace», «Firmar como ETT», «Ver
    evidencias» (la lista de lo ocurrido con fecha, IP y método) y «Anular la solicitud»;
  - «Pedir la firma del contrato/CPD en la app» abre una ventana para elegir o subir el PDF.
- **Firmar como ETT** (desde el expediente o la bandeja) abre antes una ventana: el documento con «Ver el documento»,
  quién ha firmado ya y el texto de aceptación exacto con su casilla; «Firmar» no se activa hasta marcarla.
- **Pendientes de tu firma**: tarjeta encima de la lista con lo que le toca firmar a la ETT, con «Ver», «Expediente» y
  «Firmar».

## Componentes y estilo

- **Nuevos o modificados**: la página pública tiene sus propios `Marco`, `Aviso` y `Boton` (grandes, para el móvil);
  podrían ir a `src/ui/` si se usan para otros portales.
- **Colores, tamaños o iconos nuevos**: ninguno.

## Datos

| Entidad | Campo | Cambio | Tipo y valores | Notas |
|---|---|---|---|---|
| Solicitud de firma | estado, firmantes, evidencias, copia firmada | nuevo | pendiente, firmado, rechazado, caducado, anulado | De la API |

## Dudas y pendientes

- La página pública no lleva logotipo de la ETT (no hay logotipo en Mi ETT todavía).
- El texto del mensaje de WhatsApp lo pone la API (saludo y enlace); ¿hace falta que la ETT lo pueda cambiar?
- La firma del cliente con su sesión llega con sus cuentas (parte 3); hasta entonces firma con enlace en la misma página.
