import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { API_URL } from '../../core/api.config';

@Component({
  selector: 'app-xml-firmado-prueba',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-1">
      <button type="button" class="btn-secondary" [disabled]="ocupado()" (click)="descargar()">
        {{ ocupado() ? 'Firmando XML…' : 'Descargar XML firmado de prueba' }}
      </button>
      @if (error()) { <p role="alert" class="text-red-800">{{ error() }}</p> }
    </div>
  `,
})
export class XmlFirmadoPruebaComponent {
  readonly operacion = input.required<'ventas' | 'devoluciones'>();
  readonly documentoId = input.required<string>();
  readonly nombre = input.required<string>();
  protected readonly ocupado = signal(false);
  protected readonly error = signal('');
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);

  protected descargar() {
    this.error.set('');
    this.ocupado.set(true);
    const url = `${API_URL}/${this.operacion()}/${this.documentoId()}/xml-firmado-prueba`;
    this.http.get(url, { responseType: 'text' }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false)),
    ).subscribe({
      next: xml => {
        const descarga = URL.createObjectURL(new Blob([xml], { type: 'application/xml;charset=utf-8' }));
        const enlace = document.createElement('a');
        enlace.href = descarga;
        enlace.download = this.nombre() + '.xml';
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(descarga), 1000);
      },
      error: (respuesta: HttpErrorResponse) => {
        const alternativa = 'No se pudo generar el XML firmado de prueba.';
        try {
          const datos = JSON.parse(respuesta.error);
          this.error.set(typeof datos.message === 'string' ? datos.message : alternativa);
        } catch {
          this.error.set(alternativa);
        }
      },
    });
  }
}
