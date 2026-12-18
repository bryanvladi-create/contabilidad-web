import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { formatearFechaCalendario } from '../../shared/fecha-calendario';
import { AuthService } from '../../core/auth.service';
import { AccionAuditoria, AuditLog, AuditoriaService } from './auditoria.service';
import { identidadAuditoria } from './auditoria.identidad';

/** Diccionario de etiquetas legibles para las claves del JSONB. */
const ETIQUETAS: Record<string, string> = {
  id: 'ID',
  empresaId: 'Empresa',
  usuarioId: 'Usuario',
  creadoPor: 'Creado por',
  creadoEn: 'Creado en',

  email: 'Email',
  nombreCompleto: 'Nombre completo',
  passwordHash: 'Contraseña (hash)',
  rol: 'Rol',
  activo: 'Activo',
  twoFactorHabilitado: '2FA habilitado',
  twoFactorSecret: 'Secreto 2FA',

  ruc: 'RUC',
  razonSocial: 'Razón social',
  nombreComercial: 'Nombre comercial',
  propietario: 'Propietario',
  ambienteSri: 'Ambiente SRI',

  codigo: 'Código',
  nombre: 'Nombre',
  tipo: 'Tipo',
  naturaleza: 'Naturaleza',
  nivel: 'Nivel',
  cuentaPadreId: 'Cuenta padre',
  aceptaMovimiento: 'Acepta movimiento',

  numero: 'Número',
  numeroAsientoAnulado: 'Asiento anulado',
  motivoAnulacion: 'Motivo de la anulación',
  numeroReversion: 'Asiento de reversión',
  fecha: 'Fecha',
  glosa: 'Glosa',
  origen: 'Origen',
  estado: 'Estado',
  totalDebe: 'Total Debe',
  totalHaber: 'Total Haber',

  asientoId: 'Asiento',
  cuentaId: 'Cuenta',
  debe: 'Debe',
  haber: 'Haber',
  detalle: 'Detalle',
  centroCosto: 'Centro de costo',

  direccion: 'Dirección',

  tablaAfectada: 'Tabla afectada',
  registroId: 'Registro',
  accion: 'Acción',
  estadoPrevio: 'Estado previo',
  estadoNuevo: 'Estado nuevo',
  ipOrigen: 'IP origen',

  // de usuario_empresas
  permisosExtra: 'Permisos extra',
  permiteEdicionExtra: 'Permite edición extra',
  expiraEn: 'Expira en',
  otorgadoPor: 'Otorgado por',
  otorgadoEn: 'Otorgado en',
};

/** Convierte `snake_case` o `camelCase` a "Texto humano" cuando no hay etiqueta. */
function claveHumana(clave: string): string {
  if (ETIQUETAS[clave]) return ETIQUETAS[clave];
  const conEspacios = clave
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return conEspacios.charAt(0).toUpperCase() + conEspacios.slice(1);
}

interface FilaAmigable {
  etiqueta: string;
  texto: string;
  variante: 'normal' | 'mono' | 'moneda' | 'fecha' | 'booleano' | 'vacio' | 'anidado';
}

const CLAVES_MONETARIAS = [
  'total',
  'debe',
  'haber',
  'subtotal',
  'valor',
  'importe',
  'saldo',
  'monto',
];

function esClaveMonetaria(clave: string): boolean {
  const c = clave.toLowerCase();
  return CLAVES_MONETARIAS.some((k) => c.includes(k));
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_FECHA_REGEX = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z?)?$/;

function formatearFecha(iso: string): string {
  if (!iso.includes('T')) return formatearFechaCalendario(iso);
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function clasificarYFormatear(
  valor: unknown,
  clave: string,
  tablaAfectada: string,
): { texto: string; variante: FilaAmigable['variante'] } {
  if (valor === null || valor === undefined) {
    return { texto: '—', variante: 'vacio' };
  }

  if (typeof valor === 'boolean') {
    return { texto: valor ? 'Sí' : 'No', variante: 'booleano' };
  }

  if (typeof valor === 'number') {
    if (esClaveMonetaria(clave)) {
      return { texto: valor.toFixed(2), variante: 'moneda' };
    }
    return { texto: String(valor), variante: 'normal' };
  }

  if (typeof valor === 'string') {
    if ((clave === 'numeroAsientoAnulado' || clave === 'numeroReversion') && /^\d+$/.test(valor)) {
      return { texto: `#${valor}`, variante: 'mono' };
    }
    if (UUID_REGEX.test(valor)) {
      // UUID completo, sin acortar.
      return { texto: valor, variante: 'mono' };
    }
    if (ISO_FECHA_REGEX.test(valor)) {
      const fechaContable = clave === 'fecha' &&
        (tablaAfectada === 'asientos_contables' || tablaAfectada === 'devoluciones');
      const texto = fechaContable ? formatearFechaCalendario(valor) : formatearFecha(valor);
      return { texto, variante: 'fecha' };
    }
    // String que parece número (Prisma Decimal serializado).
    if (esClaveMonetaria(clave) && /^-?\d+(\.\d+)?$/.test(valor)) {
      return { texto: Number(valor).toFixed(2), variante: 'moneda' };
    }
    // XML o textos muy largos: no los mostramos en la vista amigable.
    if (valor.length > 200 && clave !== 'motivoAnulacion') {
      return { texto: `[texto largo, ${valor.length} caracteres]`, variante: 'anidado' };
    }
    return { texto: valor, variante: 'normal' };
  }

  if (Array.isArray(valor)) {
    return {
      texto: `[${valor.length} elemento${valor.length === 1 ? '' : 's'}]`,
      variante: 'anidado',
    };
  }

  if (typeof valor === 'object') {
    return { texto: 'Ver JSON crudo', variante: 'anidado' };
  }

  return { texto: String(valor), variante: 'normal' };
}

function humanizar(obj: Record<string, unknown> | null, tablaAfectada: string): FilaAmigable[] {
  if (!obj) return [];
  return Object.entries(obj).filter(([clave]) => clave !== 'numero' || obj['numeroReversion'] !== obj['numero']).map(([clave, valor]) => {
    const { texto, variante } = clasificarYFormatear(valor, clave, tablaAfectada);
    return { etiqueta: claveHumana(clave), texto, variante };
  });
}

@Component({
  selector: 'app-auditoria',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-6xl space-y-6">
      <!-- ============================================================
           Header
           ============================================================ -->
      <div>
        <h1 class="text-xl font-semibold text-slate-900 sm:text-2xl">Auditoría</h1>
        <p class="mt-1 text-sm text-slate-500">
          Bitácora inmutable de todos los cambios de esta empresa (últimos 200).
        </p>
      </div>

      <!-- ============================================================
           Filtros
           ============================================================ -->
      <div class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 md:grid-cols-4">
        <div>
          <label class="mb-1 block text-xs font-medium text-slate-600">Tabla</label>
          <select
            [ngModel]="filtroTabla()"
            (ngModelChange)="filtroTabla.set($event)"
            class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Todas</option>
            @for (t of tablasDisponibles(); track t) {
              <option [value]="t">{{ t }}</option>
            }
          </select>
        </div>
        <div>
          <label class="mb-1 block text-xs font-medium text-slate-600">Acción</label>
          <select
            [ngModel]="filtroAccion()"
            (ngModelChange)="filtroAccion.set($event)"
            class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Todas</option>
            <option value="INSERT">INSERT</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
          </select>
        </div>
        <div class="sm:col-span-2 md:col-span-2">
          <label class="mb-1 block text-xs font-medium text-slate-600">Buscar</label>
          <input
            type="text"
            [ngModel]="filtroTexto()"
            (ngModelChange)="filtroTexto.set($event)"
            placeholder="Nombre, #código, registro…"
            class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      @if (cargando()) {
        <p class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
          Cargando bitácora…
        </p>
      } @else if (error()) {
        <p class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-red-600 shadow-sm">
          {{ error() }}
        </p>
      } @else if (logsFiltrados().length === 0) {
        <p class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
          {{ logs().length === 0 ? 'Todavía no hay registros de auditoría.' : 'Ningún registro coincide con los filtros.' }}
        </p>
      } @else {

        <!-- ============================================================
             Vista desktop: tabla (≥ lg)
             ============================================================ -->
        <div class="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm lg:block">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-4 py-3">Fecha / hora</th>
                <th class="px-4 py-3">Usuario</th>
                <th class="px-4 py-3">Tabla</th>
                <th class="px-4 py-3">Acción</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              @for (log of logsFiltrados(); track log.id) {
                <tr class="border-t border-slate-100 align-top">
                  <td class="px-4 py-2 whitespace-nowrap text-xs text-slate-500">
                    {{ fechaHora(log.creadoEn) }}
                  </td>
                  <td class="px-4 py-2 text-slate-700">
                    <div class="font-medium" data-testid="identidad-usuario">{{ identidad(log).etiqueta }}</div>
                  </td>
                  <td class="px-4 py-2 font-mono text-xs text-slate-600">
                    {{ log.tablaAfectada }}
                  </td>
                  <td class="px-4 py-2">
                    <span [class]="claseAccion(log.accion)">
                      {{ log.accion }}
                    </span>
                  </td>
                  <td class="px-4 py-2 text-right">
                    <button
                      type="button"
                      (click)="toggleDetalle(log.id)"
                      class="text-xs text-slate-600 underline-offset-2 hover:underline"
                    >
                      {{ estaExpandido(log.id) ? 'Ocultar' : 'Ver detalle' }}
                    </button>
                  </td>
                </tr>
                @if (estaExpandido(log.id)) {
                  <tr class="border-t border-slate-100 bg-slate-50">
                    <td colspan="5" class="px-4 py-3">
                      <div class="grid gap-3 md:grid-cols-2">
                        <!-- ESTADO PREVIO -->
                        <div class="rounded-lg border border-slate-200 bg-white">
                          <div class="flex items-center justify-between border-b border-slate-100 px-3 py-2">
                            <p class="text-xs font-medium uppercase tracking-wide text-slate-500">
                              Estado previo
                            </p>
                            <button
                              type="button"
                              (click)="toggleCrudo(log.id, 'previo')"
                              class="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                            >
                              {{ esCrudo(log.id, 'previo') ? 'Ver amigable' : 'Ver JSON crudo' }}
                            </button>
                          </div>
                          <div class="p-3">
                            @if (!log.estadoPrevio) {
                              <p class="text-xs italic text-slate-400">Sin cambios previos</p>
                            } @else if (esCrudo(log.id, 'previo')) {
                              <pre class="max-h-72 overflow-auto rounded bg-slate-50 p-2 text-xs text-slate-700">{{ jsonBonito(log.estadoPrevio) }}</pre>
                            } @else {
                              <table class="w-full text-xs">
                                <tbody>
                                  @for (f of humanizar(log.estadoPrevio, log.tablaAfectada); track f.etiqueta) {
                                    <tr class="border-b border-slate-100 last:border-0">
                                      <td class="w-1/3 py-1 pr-2 align-top text-slate-500">{{ f.etiqueta }}</td>
                                      <td class="py-1 align-top break-all" [class]="claseVariante(f.variante)">{{ f.texto }}</td>
                                    </tr>
                                  }
                                </tbody>
                              </table>
                            }
                          </div>
                        </div>

                        <!-- ESTADO NUEVO -->
                        <div class="rounded-lg border border-slate-200 bg-white">
                          <div class="flex items-center justify-between border-b border-slate-100 px-3 py-2">
                            <p class="text-xs font-medium uppercase tracking-wide text-slate-500">
                              Estado nuevo
                            </p>
                            <button
                              type="button"
                              (click)="toggleCrudo(log.id, 'nuevo')"
                              class="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                            >
                              {{ esCrudo(log.id, 'nuevo') ? 'Ver amigable' : 'Ver JSON crudo' }}
                            </button>
                          </div>
                          <div class="p-3">
                            @if (!log.estadoNuevo) {
                              <p class="text-xs italic text-slate-400">Sin estado nuevo</p>
                            } @else if (esCrudo(log.id, 'nuevo')) {
                              <pre class="max-h-72 overflow-auto rounded bg-slate-50 p-2 text-xs text-slate-700">{{ jsonBonito(log.estadoNuevo) }}</pre>
                            } @else {
                              <table class="w-full text-xs">
                                <tbody>
                                  @for (f of humanizar(log.estadoNuevo, log.tablaAfectada); track f.etiqueta) {
                                    <tr class="border-b border-slate-100 last:border-0">
                                      <td class="w-1/3 py-1 pr-2 align-top text-slate-500">{{ f.etiqueta }}</td>
                                      <td class="py-1 align-top break-all" [class]="claseVariante(f.variante)">{{ f.texto }}</td>
                                    </tr>
                                  }
                                </tbody>
                              </table>
                            }
                          </div>
                        </div>
                      </div>

                      <p class="mt-3 text-xs text-slate-500">
                        Registro afectado:
                        <span class="font-mono">{{ log.registroId }}</span>
                      </p>
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>

        <!-- ============================================================
             Vista móvil/tablet: cards apiladas (< lg)
             ============================================================ -->
        <div class="space-y-3 lg:hidden">
          @for (log of logsFiltrados(); track log.id) {
            <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div class="p-3">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <p class="text-xs text-slate-500">{{ fechaHora(log.creadoEn) }}</p>
                    <p class="mt-0.5 truncate text-sm font-medium text-slate-800" data-testid="identidad-usuario">
                      {{ identidad(log).etiqueta }}
                    </p>
                  </div>
                  <span class="shrink-0" [class]="claseAccion(log.accion)">
                    {{ log.accion }}
                  </span>
                </div>

                <div class="mt-2 flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1 text-xs">
                  <span class="text-slate-500">Tabla</span>
                  <span class="break-all font-mono text-slate-700">{{ log.tablaAfectada }}</span>
                </div>
              </div>

              <div class="border-t border-slate-100 p-3">
                <button
                  type="button"
                  (click)="toggleDetalle(log.id)"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  {{ estaExpandido(log.id) ? 'Ocultar detalle' : 'Ver detalle' }}
                </button>
              </div>

              @if (estaExpandido(log.id)) {
                <div class="border-t border-slate-100 bg-slate-50 p-3">
                  <div class="space-y-3">
                    <!-- ESTADO PREVIO -->
                    <div class="rounded-lg border border-slate-200 bg-white">
                      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
                        <p class="text-xs font-medium uppercase tracking-wide text-slate-500">
                          Estado previo
                        </p>
                        <button
                          type="button"
                          (click)="toggleCrudo(log.id, 'previo')"
                          class="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                        >
                          {{ esCrudo(log.id, 'previo') ? 'Ver amigable' : 'Ver JSON crudo' }}
                        </button>
                      </div>
                      <div class="p-3">
                        @if (!log.estadoPrevio) {
                          <p class="text-xs italic text-slate-400">Sin cambios previos</p>
                        } @else if (esCrudo(log.id, 'previo')) {
                          <pre class="max-h-72 overflow-auto rounded bg-slate-50 p-2 text-xs text-slate-700">{{ jsonBonito(log.estadoPrevio) }}</pre>
                        } @else {
                          <div class="space-y-2 text-xs">
                            @for (f of humanizar(log.estadoPrevio, log.tablaAfectada); track f.etiqueta) {
                              <div class="border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                                <p class="text-slate-500">{{ f.etiqueta }}</p>
                                <p class="mt-0.5 break-all" [class]="claseVariante(f.variante)">{{ f.texto }}</p>
                              </div>
                            }
                          </div>
                        }
                      </div>
                    </div>

                    <!-- ESTADO NUEVO -->
                    <div class="rounded-lg border border-slate-200 bg-white">
                      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
                        <p class="text-xs font-medium uppercase tracking-wide text-slate-500">
                          Estado nuevo
                        </p>
                        <button
                          type="button"
                          (click)="toggleCrudo(log.id, 'nuevo')"
                          class="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                        >
                          {{ esCrudo(log.id, 'nuevo') ? 'Ver amigable' : 'Ver JSON crudo' }}
                        </button>
                      </div>
                      <div class="p-3">
                        @if (!log.estadoNuevo) {
                          <p class="text-xs italic text-slate-400">Sin estado nuevo</p>
                        } @else if (esCrudo(log.id, 'nuevo')) {
                          <pre class="max-h-72 overflow-auto rounded bg-slate-50 p-2 text-xs text-slate-700">{{ jsonBonito(log.estadoNuevo) }}</pre>
                        } @else {
                          <div class="space-y-2 text-xs">
                            @for (f of humanizar(log.estadoNuevo, log.tablaAfectada); track f.etiqueta) {
                              <div class="border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                                <p class="text-slate-500">{{ f.etiqueta }}</p>
                                <p class="mt-0.5 break-all" [class]="claseVariante(f.variante)">{{ f.texto }}</p>
                              </div>
                            }
                          </div>
                        }
                      </div>
                    </div>
                  </div>

                  <p class="mt-3 break-all text-xs text-slate-500">
                    Registro afectado:
                    <span class="font-mono">{{ log.registroId }}</span>
                  </p>
                </div>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class AuditoriaComponent {
  private readonly api = inject(AuditoriaService);
  private readonly auth = inject(AuthService);

  readonly logs = signal<AuditLog[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);

  readonly filtroTabla = signal('');
  readonly filtroAccion = signal<AccionAuditoria | ''>('');
  readonly filtroTexto = signal('');

  private readonly expandidos = signal<Set<string>>(new Set());

  /** Qué bloques están en modo "JSON crudo". Clave: `${logId}-previo` o `${logId}-nuevo`. */
  private readonly crudos = signal<Set<string>>(new Set());

  readonly tablasDisponibles = computed(() => {
    const set = new Set<string>();
    for (const l of this.logs()) set.add(l.tablaAfectada);
    return Array.from(set).sort();
  });

  readonly logsFiltrados = computed(() => {
    const tabla = this.filtroTabla();
    const accion = this.filtroAccion();
    const texto = this.filtroTexto().trim().toLowerCase();

    return this.logs().filter((l) => {
      if (tabla && l.tablaAfectada !== tabla) return false;
      if (accion && l.accion !== accion) return false;
      if (texto) {
        const blob = [
          identidadAuditoria(l.usuario, l.usuarioId).etiqueta,
          l.tablaAfectada,
          l.registroId,
          JSON.stringify(l.estadoNuevo ?? {}),
          JSON.stringify(l.estadoPrevio ?? {}),
        ]
          .join(' ')
          .toLowerCase();
        if (!blob.includes(texto)) return false;
      }
      return true;
    });
  });

  constructor() {
    this.cargar();

    this.auth.empresaCambiando$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.logs.set([]);
      this.expandidos.set(new Set());
      this.crudos.set(new Set());
      this.cargar();
    });
  }

  private cargar(): void {
    this.cargando.set(true);
    this.error.set(null);
    this.api.listar().subscribe({
      next: (logs) => {
        this.logs.set(logs);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.mensajeDeError(err, 'No se pudo cargar la bitácora'));
        this.cargando.set(false);
      },
    });
  }

  toggleDetalle(id: string): void {
    this.expandidos.update((s) => {
      const copia = new Set(s);
      if (copia.has(id)) copia.delete(id);
      else copia.add(id);
      return copia;
    });
  }

  estaExpandido(id: string): boolean {
    return this.expandidos().has(id);
  }

  toggleCrudo(logId: string, tipo: 'previo' | 'nuevo'): void {
    const clave = `${logId}-${tipo}`;
    this.crudos.update((s) => {
      const copia = new Set(s);
      if (copia.has(clave)) copia.delete(clave);
      else copia.add(clave);
      return copia;
    });
  }

  esCrudo(logId: string, tipo: 'previo' | 'nuevo'): boolean {
    return this.crudos().has(`${logId}-${tipo}`);
  }

  // ---------------------------------------------------------------------------

  humanizar = humanizar;

  /** M9-5: «Nombre · #ABC123», sin correo, en una sola línea (tabla, tarjetas móviles y búsqueda). */
  identidad(log: AuditLog) {
    return identidadAuditoria(log.usuario, log.usuarioId);
  }

  claseAccion(accion: AccionAuditoria): string {
    const base = 'inline-block rounded px-2 py-0.5 text-xs font-medium';
    if (accion === 'INSERT') return `${base} bg-green-100 text-green-800`;
    if (accion === 'UPDATE') return `${base} bg-amber-100 text-amber-800`;
    return `${base} bg-red-100 text-red-800`;
  }

  claseVariante(variante: FilaAmigable['variante']): string {
    const base = 'text-slate-800';
    switch (variante) {
      case 'mono':
        return `${base} font-mono text-slate-600`;
      case 'moneda':
        return `${base} font-mono tabular-nums`;
      case 'fecha':
        return `${base} text-slate-600`;
      case 'booleano':
        return `${base} text-slate-700`;
      case 'vacio':
        return 'italic text-slate-400';
      case 'anidado':
        return 'italic text-slate-500';
      default:
        return base;
    }
  }

  fechaHora(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${min}:${ss}`;
  }

  jsonBonito(v: unknown): string {
    if (v === null || v === undefined) return '—';
    try {
      return JSON.stringify(v, null, 2);
    } catch {
      return String(v);
    }
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Tu rol no tiene permiso para ver la bitácora';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}
