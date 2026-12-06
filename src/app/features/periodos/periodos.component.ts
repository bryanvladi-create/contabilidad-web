import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { PeriodoItem, PeriodosService } from './periodos.service';

interface GrupoAnual {
  anio: number;
  anual: PeriodoItem | null;
  meses: PeriodoItem[];
}

type ModalAccion =
  | { tipo: 'ninguno' }
  | { tipo: 'cerrar-anual'; periodo: PeriodoItem }
  | { tipo: 'reabrir-anual'; periodo: PeriodoItem }
  | { tipo: 'cerrar-mes'; periodo: PeriodoItem }
  | { tipo: 'reabrir-mes'; periodo: PeriodoItem };

const NOMBRES_MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

@Component({
  selector: 'app-periodos',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './periodos.component.html',
})
export class PeriodosComponent {
  private readonly api = inject(PeriodosService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);

  readonly periodos = signal<PeriodoItem[]>([]);
  readonly cargando = signal(true);
  readonly errorGeneral = signal<string | null>(null);
  readonly mensajeExito = signal<string | null>(null);

  readonly modal = signal<ModalAccion>({ tipo: 'ninguno' });
  readonly confirmacionTexto = signal('');
  readonly motivoReapertura = signal('');
  readonly errorModal = signal<string | null>(null);
  readonly guardando = signal(false);

  /** Años presentes en BD, ordenados desc. */
  readonly aniosDisponibles = computed(() => {
    const anios = new Set<number>();
    for (const p of this.periodos()) anios.add(p.anio);
    return Array.from(anios).sort((a, b) => b - a);
  });

  /** Agrupación por año: { anio, anual, meses[1..12] }. */
  readonly grupos = computed<GrupoAnual[]>(() => {
    const porAnio = new Map<number, { anual: PeriodoItem | null; meses: PeriodoItem[] }>();

    for (const p of this.periodos()) {
      if (!porAnio.has(p.anio)) {
        porAnio.set(p.anio, { anual: null, meses: [] });
      }
      const g = porAnio.get(p.anio)!;
      if (p.mes === null) g.anual = p;
      else g.meses.push(p);
    }

    const lista: GrupoAnual[] = [];
    for (const [anio, g] of porAnio.entries()) {
      g.meses.sort((a, b) => (a.mes ?? 0) - (b.mes ?? 0));
      lista.push({ anio, anual: g.anual, meses: g.meses });
    }
    lista.sort((a, b) => b.anio - a.anio);
    return lista;
  });

  /** ¿Mostrar los meses de este grupo? Por defecto sí, toggle por año. */
  private readonly aniosExpandidos = signal<Set<number>>(new Set());
  /** CONTADOR, superadmin o permiso temporal de edición vigente: así lo acepta el servidor al cerrar períodos. */
  readonly puedeCerrar = computed(() => puedeEditar(this.auth.usuario(), 'periodos.cerrar', this.reloj.ahora()));
  /** Reabrir un período es solo del superadmin (SuperAdminGuard); el permiso temporal no lo habilita. */
  readonly puedeReabrir = computed(() => puedeEditar(this.auth.usuario(), 'periodos.reabrir', this.reloj.ahora()));

  readonly modalCerrarAnual = computed<PeriodoItem | null>(() => {
    const m = this.modal();
    return m.tipo === 'cerrar-anual' ? m.periodo : null;
  });
  readonly modalReabrirAnual = computed<PeriodoItem | null>(() => {
    const m = this.modal();
    return m.tipo === 'reabrir-anual' ? m.periodo : null;
  });
  readonly modalCerrarMes = computed<PeriodoItem | null>(() => {
    const m = this.modal();
    return m.tipo === 'cerrar-mes' ? m.periodo : null;
  });
  readonly modalReabrirMes = computed<PeriodoItem | null>(() => {
    const m = this.modal();
    return m.tipo === 'reabrir-mes' ? m.periodo : null;
  });

  readonly etiquetaConfirmacion = computed(() => {
    const m = this.modal();
    if (m.tipo === 'cerrar-anual') return `CERRAR ${m.periodo.anio}`;
    if (m.tipo === 'reabrir-anual') return `REABRIR ${m.periodo.anio}`;
    if (m.tipo === 'cerrar-mes') return `CERRAR ${this.etiquetaMes(m.periodo)}`;
    if (m.tipo === 'reabrir-mes') return `REABRIR ${this.etiquetaMes(m.periodo)}`;
    return '';
  });

  readonly puedeConfirmar = computed(() => {
    const m = this.modal();
    if (m.tipo === 'ninguno') return false;
    if (this.confirmacionTexto().trim() !== this.etiquetaConfirmacion()) return false;
    if ((m.tipo === 'reabrir-anual' || m.tipo === 'reabrir-mes') && this.motivoReapertura().trim().length < 10) {
      return false;
    }
    return true;
  });

  constructor() {
    this.cargar();

    this.auth.empresaCambiando$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.periodos.set([]);
      this.mensajeExito.set(null);
      this.errorGeneral.set(null);
      this.cargar();
    });
  }

  private cargar(): void {
    this.cargando.set(true);
    this.errorGeneral.set(null);
    this.api.listar().subscribe({
      next: (periodos) => {
        this.periodos.set(periodos);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorGeneral.set(this.mensajeDeError(err, 'No se pudieron cargar los períodos'));
        this.cargando.set(false);
      },
    });
  }

  // ===========================================================================
  // Helpers de template
  // ===========================================================================

  etiquetaMes(p: PeriodoItem): string {
    if (p.mes === null) return String(p.anio);
    return `${p.anio}-${String(p.mes).padStart(2, '0')}`;
  }

  nombreMes(mes: number): string {
    return NOMBRES_MESES[mes - 1] ?? String(mes);
  }

  estaExpandido(anio: number): boolean {
    return this.aniosExpandidos().has(anio);
  }

  toggleExpandir(anio: number): void {
    this.aniosExpandidos.update((s) => {
      const copia = new Set(s);
      if (copia.has(anio)) copia.delete(anio);
      else copia.add(anio);
      return copia;
    });
  }

  fechaCorta(iso: string): string {
    if (!iso) return '';
    const soloFecha = iso.split('T')[0] ?? '';
    const [y, m, d] = soloFecha.split('-');
    if (!y || !m || !d) return iso;
    return `${d}/${m}/${y}`;
  }

  fechaHora(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  }

  // ===========================================================================
  // Abrir modales
  // ===========================================================================

  abrirModalCerrarAnual(p: PeriodoItem): void {
    this.prepararModal();
    this.modal.set({ tipo: 'cerrar-anual', periodo: p });
  }

  abrirModalReabrirAnual(p: PeriodoItem): void {
    this.prepararModal();
    this.modal.set({ tipo: 'reabrir-anual', periodo: p });
  }

  abrirModalCerrarMes(p: PeriodoItem): void {
    this.prepararModal();
    this.modal.set({ tipo: 'cerrar-mes', periodo: p });
  }

  abrirModalReabrirMes(p: PeriodoItem): void {
    this.prepararModal();
    this.modal.set({ tipo: 'reabrir-mes', periodo: p });
  }

  private prepararModal(): void {
    this.errorModal.set(null);
    this.confirmacionTexto.set('');
    this.motivoReapertura.set('');
  }

  cerrarModal(): void {
    this.modal.set({ tipo: 'ninguno' });
    this.confirmacionTexto.set('');
    this.motivoReapertura.set('');
    this.errorModal.set(null);
  }

  // ===========================================================================
  // Confirmar acciones
  // ===========================================================================

  confirmar(): void {
    const m = this.modal();
    if (m.tipo === 'ninguno' || !this.puedeConfirmar()) return;

    this.guardando.set(true);
    this.errorModal.set(null);

    let obs$;

    switch (m.tipo) {
      case 'cerrar-anual':
        obs$ = this.api.cerrar(m.periodo.anio);
        break;
      case 'reabrir-anual':
        obs$ = this.api.reabrir(m.periodo.anio, this.motivoReapertura().trim());
        break;
      case 'cerrar-mes':
        obs$ = this.api.cerrarMes(m.periodo.anio, m.periodo.mes!);
        break;
      case 'reabrir-mes':
        obs$ = this.api.reabrirMes(
          m.periodo.anio,
          m.periodo.mes!,
          this.motivoReapertura().trim(),
        );
        break;
      default:
        return;
    }

    obs$.subscribe({
      next: (res: any) => {
        this.guardando.set(false);
        this.cerrarModal();
        this.mensajeExito.set(res?.mensaje ?? 'Operación completada.');
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        this.errorModal.set(this.mensajeDeError(err, 'No se pudo completar la operación'));
      },
    });
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Tu rol no tiene permiso para esta operación';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}