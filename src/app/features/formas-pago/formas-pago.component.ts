import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { DatosFormaPago, FormaPago, FormasPagoService } from './formas-pago.service';

@Component({
  selector: 'app-formas-pago',
  imports: [FormsModule],
  templateUrl: './formas-pago.component.html',
  styleUrl: '../compras/facturas-compra.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormasPagoComponent {
  private readonly api = inject(FormasPagoService);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  readonly formas = signal<FormaPago[]>([]);
  readonly puedeEditar = computed(() => puedeEditar(this.auth.usuario(), 'formas-pago.escribir', this.reloj.ahora()));
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  id?: string;
  datos?: DatosFormaPago;

  constructor() {
    this.api.listar().pipe(takeUntilDestroyed()).subscribe({
      next: formas => { this.formas.set(formas); this.cargando.set(false); },
      error: (error: HttpErrorResponse) => { this.cargando.set(false); this.mostrarError(error); },
    });
  }

  editar(forma?: FormaPago): void {
    this.id = forma?.id;
    this.datos = forma ? { codigo: forma.codigo, nombre: forma.nombre, activo: forma.activo } :
      { codigo: '', nombre: '', activo: true };
    this.error.set('');
    this.aviso.set('');
  }

  guardar(): void {
    if (!this.datos || this.guardando() || !this.puedeEditar()) return;
    this.guardando.set(true);
    this.error.set('');
    this.api.guardar(this.datos, this.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: forma => {
        this.formas.update(formas => [...formas.filter(f => f.id !== forma.id), forma].sort((a, b) => a.codigo.localeCompare(b.codigo)));
        this.datos = undefined;
        this.guardando.set(false);
        this.aviso.set('Forma de pago guardada.');
      },
      error: (error: HttpErrorResponse) => { this.guardando.set(false); this.mostrarError(error); },
    });
  }

  private mostrarError(error: HttpErrorResponse): void {
    const mensaje = error.error?.message;
    this.error.set(Array.isArray(mensaje) ? mensaje.join(' ') :
      mensaje || 'No se pudo acceder al catálogo. Comprueba que la API use el esquema 2.2.10.');
  }
}
