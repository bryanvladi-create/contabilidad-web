import { EsqueletoComponent } from '../../shared/esqueleto.component';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import {
  ActualizarPlanCuenta,
  NaturalezaCuenta,
  PlanCuenta,
  PlanCuentasService,
  TipoCuenta,
  TipoCuentaReporte,
  TarifaIva,
  TipoCuentaIva,
} from './plan-cuentas.service';

const NATURALEZA_POR_TIPO: Record<TipoCuenta, NaturalezaCuenta> = {
  ACTIVO: 'DEUDORA',
  GASTO: 'DEUDORA',
  ORDEN: 'DEUDORA',
  PASIVO: 'ACREEDORA',
  PATRIMONIO: 'ACREEDORA',
  INGRESO: 'ACREEDORA',
};

function nivelDesdeCodigo(codigo: string): number {
  const segmentos = codigo.split('.').filter((s) => s.trim() !== '');
  return segmentos.length || 1;
}

@Component({
  selector: 'app-plan-cuentas',
  imports: [EsqueletoComponent, ReactiveFormsModule, FormsModule],
  templateUrl: './plan-cuentas.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanCuentasComponent {
  private readonly api = inject(PlanCuentasService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly tipos: TipoCuenta[] = ['ACTIVO', 'PASIVO', 'PATRIMONIO', 'INGRESO', 'GASTO', 'ORDEN'];
  readonly tarifasIva: { valor: TarifaIva; etiqueta: string }[] = [
    { valor: '0', etiqueta: '0 %' },
    { valor: '5', etiqueta: '5 %' },
    { valor: '15', etiqueta: '15 %' },
    { valor: 'NO_APLICA', etiqueta: 'No aplica IVA' },
    { valor: 'EXPORTACION', etiqueta: 'Exportación' },
  ];

  readonly cuentas = signal<PlanCuenta[]>([]);
  readonly cargando = signal(true);
  readonly errorCarga = signal<string | null>(null);
  readonly guardando = signal(false);
  readonly errorForm = signal<string | null>(null);
  readonly exito = signal<string | null>(null);

  // Modal de edición
  readonly modalEditar = signal<PlanCuenta | null>(null);
  readonly guardandoEdicion = signal(false);
  readonly errorEdicion = signal<string | null>(null);

  readonly cuentasOrdenadas = computed(() =>
    [...this.cuentas()].sort((a, b) =>
      a.codigo.localeCompare(b.codigo, undefined, { numeric: true }),
    ),
  );

  readonly padres = computed(() => this.cuentasOrdenadas().filter((c) => !c.aceptaMovimiento));

  /** CONTADOR, superadmin o permiso temporal de edición vigente (como el servidor). */
  readonly puedeCrear = computed(() => puedeEditar(this.auth.usuario(), 'plan-cuentas.escribir', this.reloj.ahora()));

  readonly form = this.fb.group({
    codigo: ['', [Validators.required, Validators.maxLength(20)]],
    nombre: ['', [Validators.required, Validators.maxLength(200)]],
    tipo: ['ACTIVO' as TipoCuenta, Validators.required],
    naturaleza: ['DEUDORA' as NaturalezaCuenta, Validators.required],
    nivel: [1, [Validators.required, Validators.min(1)]],
    cuentaPadreId: [''],
    aceptaMovimiento: [true],
    tipoCuentaReporte: ['' as '' | TipoCuentaReporte],
    tarifaIva: ['' as '' | TarifaIva],
    esActivoFijo: [false],
    tipoCuentaIva: ['' as '' | TipoCuentaIva],
  });

  readonly formEdicion = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(200)]],
    tipo: ['ACTIVO' as TipoCuenta, Validators.required],
    naturaleza: ['DEUDORA' as NaturalezaCuenta, Validators.required],
    aceptaMovimiento: [true],
    activo: [true],
    tipoCuentaReporte: ['' as '' | TipoCuentaReporte],
    tarifaIva: ['' as '' | TarifaIva],
    esActivoFijo: [false],
    tipoCuentaIva: ['' as '' | TipoCuentaIva],
  });

  constructor() {
    this.cargar();

    this.form.controls.codigo.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((codigo) => this.form.controls.nivel.setValue(nivelDesdeCodigo(codigo)));

    this.form.controls.tipo.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((tipo) => this.form.controls.naturaleza.setValue(NATURALEZA_POR_TIPO[tipo]));

    this.form.controls.cuentaPadreId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((padreId) => {
        const padre = this.cuentas().find((c) => c.id === padreId);
        if (padre) {
          this.form.patchValue(
            { tipo: padre.tipo, naturaleza: padre.naturaleza },
            { emitEvent: false },
          );
        }
      });
  }

  private cargar(): void {
    this.cargando.set(true);
    this.errorCarga.set(null);
    this.api.listar().subscribe({
      next: (cuentas) => {
        this.cuentas.set(cuentas);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorCarga.set(this.mensajeDeError(err, 'No se pudo cargar el plan de cuentas'));
        this.cargando.set(false);
      },
    });
  }

  guardar(): void {
    if (this.guardando()) return;
    this.errorForm.set(null);
    this.exito.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorForm.set('Revisa los campos obligatorios');
      return;
    }

    const v = this.form.getRawValue();
    this.guardando.set(true);

    this.api
      .crear({
        codigo: v.codigo.trim(),
        nombre: v.nombre.trim(),
        tipo: v.tipo,
        naturaleza: v.naturaleza,
        nivel: v.nivel,
        cuentaPadreId: v.cuentaPadreId || undefined,
        aceptaMovimiento: v.aceptaMovimiento,
        tipoCuentaReporte: (v.tipoCuentaReporte || null) as TipoCuentaReporte | null,
        tarifaIva: v.tarifaIva || null,
        esActivoFijo: v.esActivoFijo,
        tipoCuentaIva: v.tipoCuentaIva || null,
      })
      .subscribe({
        next: (nueva) => {
          this.cuentas.update((lista) => [...lista, nueva]);
          this.exito.set(`Cuenta ${nueva.codigo} creada`);
          this.form.reset({
            codigo: '',
            nombre: '',
            tipo: 'ACTIVO',
            naturaleza: 'DEUDORA',
            nivel: 1,
            cuentaPadreId: '',
            aceptaMovimiento: true,
            tipoCuentaReporte: '',
            tarifaIva: '',
            esActivoFijo: false,
            tipoCuentaIva: '',
          });
          this.guardando.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.errorForm.set(this.mensajeDeError(err, 'No se pudo crear la cuenta'));
          this.guardando.set(false);
        },
      });
  }

  // ---------------------------------------------------------------------------
  // Modal de edición
  // ---------------------------------------------------------------------------

  abrirModalEditar(cuenta: PlanCuenta): void {
    this.modalEditar.set(cuenta);
    this.errorEdicion.set(null);
    this.formEdicion.patchValue({
      nombre: cuenta.nombre,
      tipo: cuenta.tipo,
      naturaleza: cuenta.naturaleza,
      aceptaMovimiento: cuenta.aceptaMovimiento,
      activo: cuenta.activo,
      tipoCuentaReporte: (cuenta.tipoCuentaReporte ?? '') as '' | TipoCuentaReporte,
      tarifaIva: cuenta.tarifaIva ?? '',
      esActivoFijo: cuenta.esActivoFijo ?? false,
      tipoCuentaIva: cuenta.tipoCuentaIva ?? '',
    });

    if (cuenta.tieneAsientos) {
      this.formEdicion.controls.tipo.disable();
      this.formEdicion.controls.naturaleza.disable();
    } else {
      this.formEdicion.controls.tipo.enable();
      this.formEdicion.controls.naturaleza.enable();
    }
    // Una cuenta con asientos que acepta movimiento no puede pasar a agrupación (el servidor responde 409).
    // El bloqueo se apoya en `tieneAsientos`, dato real que entrega el servidor; la API sigue siendo la autoridad.
    if (this.movimientoBloqueado(cuenta)) this.formEdicion.controls.aceptaMovimiento.disable();
    else this.formEdicion.controls.aceptaMovimiento.enable();
  }

  /** ¿Debe bloquearse la casilla «Acepta movimiento» al editar esta cuenta? */
  movimientoBloqueado(cuenta: Pick<PlanCuenta, 'tieneAsientos' | 'aceptaMovimiento'>): boolean {
    return cuenta.tieneAsientos === true && cuenta.aceptaMovimiento === true;
  }

  cerrarModalEditar(): void {
    if (this.guardandoEdicion()) return;
    this.modalEditar.set(null);
    this.errorEdicion.set(null);
    this.formEdicion.controls.tipo.enable();
    this.formEdicion.controls.naturaleza.enable();
    this.formEdicion.controls.aceptaMovimiento.enable();
  }

  confirmarEdicion(): void {
    if (this.guardandoEdicion()) return;
    const cuenta = this.modalEditar();
    if (!cuenta) return;

    if (this.formEdicion.invalid) {
      this.formEdicion.markAllAsTouched();
      this.errorEdicion.set('Revisa los campos obligatorios');
      return;
    }

    const v = this.formEdicion.getRawValue();
    this.guardandoEdicion.set(true);
    this.errorEdicion.set(null);

    const payload: ActualizarPlanCuenta = {
      nombre: v.nombre.trim(),
      aceptaMovimiento: v.aceptaMovimiento,
      activo: v.activo,
      tipoCuentaReporte: (v.tipoCuentaReporte || null) as TipoCuentaReporte | null,
      tarifaIva: v.tarifaIva || null,
      esActivoFijo: v.esActivoFijo,
      tipoCuentaIva: v.tipoCuentaIva || null,
    };
    if (!cuenta.tieneAsientos) {
      payload.tipo = v.tipo;
      payload.naturaleza = v.naturaleza;
    }

    this.api.actualizar(cuenta.id, payload).subscribe({
      next: (actualizada) => {
        this.cuentas.update((lista) =>
          lista.map((c) => (c.id === actualizada.id ? { ...c, ...actualizada } : c)),
        );
        this.exito.set(`Cuenta ${actualizada.codigo} actualizada`);
        this.guardandoEdicion.set(false);
        this.cerrarModalEditar();
      },
      error: (err: HttpErrorResponse) => {
        this.errorEdicion.set(this.mensajeDeError(err, 'No se pudo actualizar la cuenta'));
        this.guardandoEdicion.set(false);
      },
    });
  }

  /** Helper de template: texto del badge CXC/CXP para la tabla. */
  etiquetaTipoReporte(t: TipoCuentaReporte | null | undefined): string {
    if (t === 'CXC') return 'CXC';
    if (t === 'CXP') return 'CXP';
    return '';
  }

  clasificacion104(cuenta: PlanCuenta): string {
    const etiquetas: string[] = [];
    const tarifa = this.tarifasIva.find((t) => t.valor === cuenta.tarifaIva);
    if (tarifa) etiquetas.push(`Tarifa: ${tarifa.etiqueta}`);
    if (cuenta.esActivoFijo) etiquetas.push('Activo fijo');
    if (cuenta.tipoCuentaIva === 'IVA_VENTAS') etiquetas.push('IVA de ventas');
    if (cuenta.tipoCuentaIva === 'IVA_COMPRAS') etiquetas.push('IVA de compras');
    return etiquetas.join(' · ');
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexion con el servidor';
    if (err.status === 403) return 'Tu rol no tiene permiso para esta operación';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}
