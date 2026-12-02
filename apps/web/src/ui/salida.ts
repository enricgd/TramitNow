// Aviso de cambios sin guardar: al recargar o cerrar la pestaña (beforeunload) y al cambiar de pantalla (App).
// Cada pantalla con un formulario abierto llama a useAvisoSinGuardar(hayCambios).
import { useEffect, useId } from 'react';

const pendientes = new Set<string>();
const alDescargar = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  // Algunos navegadores aún lo piden para enseñar su aviso
  e.returnValue = '';
};

/** Mientras `activo` sea true, el navegador avisa antes de recargar o cerrar y App pide confirmación al cambiar de pantalla. */
export function useAvisoSinGuardar(activo: boolean) {
  const clave = useId();
  useEffect(() => {
    if (!activo) return;
    pendientes.add(clave);
    window.addEventListener('beforeunload', alDescargar);
    return () => {
      pendientes.delete(clave);
      window.removeEventListener('beforeunload', alDescargar);
    };
  }, [activo, clave]);
}

/** ¿Hay alguna pantalla con cambios sin guardar? */
export const hayCambiosSinGuardar = () => pendientes.size > 0;

/** Pregunta antes de salir de una pantalla con cambios sin guardar. true = se puede salir. */
export const confirmarSalida = () =>
  !hayCambiosSinGuardar() || window.confirm('Hay cambios sin guardar. Si sales de esta pantalla, se pierden.\n\n¿Salir sin guardar?');
