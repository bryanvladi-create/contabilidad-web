import { UsuarioAuditoria } from './auditoria.service';

/**
 * M9-5 (opción 2, aprobada el 30-nov-2026) — identidad de la persona usuaria en la bitácora:
 *   «Nombre completo · #ABC123»  (ABC123 = los últimos seis caracteres del UUID, en mayúsculas).
 * Reglas: nunca el correo; el identificador corto es SOLO de lectura humana (no es clave, no se envía al servidor y no autoriza nada);
 * si falta el nombre no se inventa ni se toma de otra persona.
 */
export const TEXTO_USUARIO_NO_DISPONIBLE = 'Usuario no disponible';
export const TEXTO_SIN_NOMBRE = 'Nombre no registrado';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Últimos seis caracteres del UUID en mayúsculas, o null si no es un UUID válido (no se improvisa un identificador). */
export function identificadorCorto(uuid: string | null | undefined): string | null {
  if (typeof uuid !== 'string' || !UUID_REGEX.test(uuid)) return null;
  return uuid.slice(-6).toUpperCase();
}

export interface IdentidadAuditoria {
  /** Nombre a mostrar, con «(inactivo)» si la persona está inactiva. */
  nombre: string;
  /** «#A83F21» o null. */
  codigo: string | null;
  /** Texto de una línea: «Nombre · #A83F21». */
  etiqueta: string;
}

export function identidadAuditoria(usuario: UsuarioAuditoria | null | undefined, usuarioId: string | null | undefined): IdentidadAuditoria {
  const codigo = identificadorCorto(usuarioId);
  const sufijo = codigo ? `#${codigo}` : null;
  let nombre: string;
  if (!usuario) {
    nombre = TEXTO_USUARIO_NO_DISPONIBLE; // eliminado o relación ausente: solo se conserva el identificador corto si existe
  } else {
    const limpio = typeof usuario.nombreCompleto === 'string' ? usuario.nombreCompleto.trim() : '';
    nombre = limpio || TEXTO_SIN_NOMBRE;
    if (usuario.activo === false) nombre = `${nombre} (inactivo)`;
  }
  return { nombre, codigo: sufijo, etiqueta: sufijo ? `${nombre} · ${sufijo}` : nombre };
}
