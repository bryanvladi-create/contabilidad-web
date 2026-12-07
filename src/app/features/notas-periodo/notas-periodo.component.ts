import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { ListaNotasPeriodo, NotasPeriodoService } from './notas-periodo.service';
import {
  CONTENIDO_MAX,
  NOMBRES_MESES,
  SeleccionPeriodo,
  TipoPeriodo,
  etiquetaPeriodo,
  mensajeError,
  validarContenido,
  validarPeriodo,
} from './notas-periodo.util';

@Component({
  selector: 'app-notas-periodo',
  standalone: true,
  imports: [FormsModule, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <header>
        <h1 class="text-xl font-semibold text-slate-900">Notas por período</h1>
        <p class="text-sm text-slate-500">
          Notas explicativas de un mes o de un semestre. Una vez registradas no se pueden editar ni eliminar; cada
          alta queda en la auditoría.
        </p>
      </header>

      <!-- Período -->
      <fieldset [disabled]="cargando()" class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 md:grid-cols-5">
        <label class="text-sm">
          <span class="block text-slate-600">Año</span>
          <input id="np-anio" type="number" inputmode="numeric" min="2000" max="2100" step="1" [ngModel]="anio()" (ngModelChange)="anio.set($event)"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>
        <label class="text-sm">
          <span class="block text-slate-600">Tipo de período</span>
          <select id="np-tipo" [ngModel]="tipo()" (ngModelChange)="cambiarTipo($event)"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="mes">Mensual</option>
            <option value="semestre">Semestral</option>
          </select>
        </label>
        @if (tipo() === 'mes') {
          <label class="text-sm">
            <span class="block text-slate-600">Mes</span>
            <select id="np-mes" [ngModel]="mes()" (ngModelChange)="mes.set(+$event)"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              @for (nombre of meses; track $index) { <option [ngValue]="$index + 1">{{ nombre }}</option> }
            </select>
          </label>
        } @else {
          <label class="text-sm">
            <span class="block text-slate-600">Semestre</span>
            <select id="np-semestre" [ngModel]="semestre()" (ngModelChange)="semestre.set(+$event)"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option [ngValue]="1">1.º (enero–junio)</option>
              <option [ngValue]="2">2.º (julio–diciembre)</option>
            </select>
          </label>
        }
        <div class="flex items-end sm:col-span-2 md:col-span-2">
          <button type="button" id="np-consultar" (click)="consultar()" [disabled]="cargando()"
            class="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 sm:w-auto">
            {{ cargando() ? 'Consultando...' : 'Consultar' }}
          </button>
        </div>
      </fieldset>

      @if (error()) {
        <div class="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">
          {{ error() }}
          <button type="button" class="ml-2 underline" (click)="error.set(null)">cerrar</button>
        </div>
      }
      @if (exito()) {
        <div class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{{ exito() }}</div>
      }

      @if (cargando() && !lista()) {
        <div class="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Cargando notas...</div>
      } @else if (lista(); as l) {
        <section class="space-y-3" aria-label="Notas del período">
          <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-500">
            {{ etiquetaConsultada() }} · {{ l.notas.length }} nota(s)
          </h2>
          @for (n of l.notas; track n.id) {
            <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p class="whitespace-pre-wrap text-sm text-slate-800">{{ n.contenido }}</p>
              <p class="mt-2 text-xs text-slate-500">{{ n.autor.nombreCompleto }} · {{ n.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</p>
            </article>
          } @empty {
            <div class="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              Este período todavía no tiene notas.
            </div>
          }
        </section>

        <!-- Nueva nota -->
        @if (puedeEscribir()) {
          <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <label class="text-sm">
              <span class="block text-slate-600">Nueva nota para {{ etiquetaConsultada() }}</span>
              <textarea id="np-contenido" rows="4" [ngModel]="contenido()" (ngModelChange)="contenido.set($event); confirmando.set(false)"
                [disabled]="guardando()" [attr.maxlength]="maximo"
                class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"></textarea>
            </label>
            <p class="mt-1 text-xs" [class.text-red-700]="contenido().trim().length > maximo" [class.text-slate-500]="contenido().trim().length <= maximo">
              {{ contenido().trim().length }} / {{ maximo }}
            </p>
            @if (!confirmando()) {
              <button type="button" id="np-guardar" (click)="pedirConfirmacion()" [disabled]="guardando()"
                class="mt-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">
                Guardar nota
              </button>
            } @else {
              <div class="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alertdialog">
                ¿Registrar esta nota en <strong>{{ etiquetaConsultada() }}</strong>? No se podrá editar ni eliminar.
                <div class="mt-2 flex gap-2">
                  <button type="button" id="np-confirmar" (click)="guardar()" [disabled]="guardando()"
                    class="rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">
                    {{ guardando() ? 'Guardando...' : 'Sí, registrar' }}
                  </button>
                  <button type="button" (click)="confirmando.set(false)" [disabled]="guardando()"
                    class="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700">Cancelar</button>
                </div>
              </div>
            }
          </section>
        } @else {
          <p class="text-xs text-slate-500">Tu rol puede consultar las notas pero no registrarlas.</p>
        }
      } @else {
        <div class="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Elige un período y presiona <strong>Consultar</strong>.
        </div>
      }
    </div>
  `,
})
export class NotasPeriodoComponent {
  private readonly api = inject(NotasPeriodoService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly destroyRef = inject(DestroyRef);

  readonly meses = NOMBRES_MESES;
  readonly maximo = CONTENIDO_MAX;

  private readonly hoy = new Date();
  readonly anio = signal<number | null>(this.hoy.getFullYear());
  readonly tipo = signal<TipoPeriodo>('mes');
  readonly mes = signal<number | null>(this.hoy.getMonth() + 1);
  readonly semestre = signal<number | null>(this.hoy.getMonth() < 6 ? 1 : 2);

  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  readonly exito = signal<string | null>(null);
  readonly lista = signal<ListaNotasPeriodo | null>(null);
  readonly contenido = signal('');
  readonly confirmando = signal(false);

  /** Mismo criterio que el servidor (RolesGuard): superadmin, rol autorizado o permiso temporal vigente (sin vencer). */
  readonly puedeEscribir = computed(() => puedeEditar(this.auth.usuario(), 'notas-periodo.escribir', this.reloj.ahora()));

  readonly etiquetaConsultada = computed(() => {
    const l = this.lista();
    return l ? etiquetaPeriodo(l.periodo) : '';
  });

  constructor() {
    this.consultar();
  }

  private seleccion(): SeleccionPeriodo {
    return { anio: this.anio(), tipo: this.tipo(), mes: this.mes(), semestre: this.semestre() };
  }

  cambiarTipo(t: TipoPeriodo): void {
    this.tipo.set(t);
  }

  consultar(): void {
    if (this.cargando()) return;
    const sel = this.seleccion();
    const err = validarPeriodo(sel);
    if (err) {
      this.error.set(err);
      return;
    }
    this.error.set(null);
    this.exito.set(null);
    this.confirmando.set(false);
    this.cargando.set(true);
    this.api
      .listar(sel)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.lista.set(r);
          this.cargando.set(false);
        },
        error: (e: HttpErrorResponse) => {
          this.lista.set(null);
          this.error.set(mensajeError(e, 'No se pudieron cargar las notas'));
          this.cargando.set(false);
        },
      });
  }

  pedirConfirmacion(): void {
    const err = validarContenido(this.contenido());
    if (err) {
      this.error.set(err);
      return;
    }
    this.error.set(null);
    this.confirmando.set(true);
  }

  guardar(): void {
    if (this.guardando() || !this.puedeEscribir() || !this.lista()) return;
    const err = validarContenido(this.contenido());
    if (err) {
      this.error.set(err);
      this.confirmando.set(false);
      return;
    }
    // Se guarda en el período que se está mostrando, aunque los filtros se hayan tocado después.
    const p = this.lista()!.periodo;
    const sel: SeleccionPeriodo = {
      anio: p.anio,
      tipo: p.mes !== null ? 'mes' : 'semestre',
      mes: p.mes,
      semestre: p.semestre,
    };
    this.guardando.set(true);
    this.error.set(null);
    this.api
      .crear(sel, this.contenido())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (nota) => {
          const actual = this.lista();
          if (actual) this.lista.set({ ...actual, notas: [nota, ...actual.notas] });
          this.contenido.set('');
          this.confirmando.set(false);
          this.guardando.set(false);
          this.exito.set('Nota registrada.');
        },
        error: (e: HttpErrorResponse) => {
          this.error.set(mensajeError(e, 'No se pudo registrar la nota'));
          this.confirmando.set(false);
          this.guardando.set(false);
        },
      });
  }
}
