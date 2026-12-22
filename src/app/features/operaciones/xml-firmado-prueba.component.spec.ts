import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '../../core/api.config';
import { XmlFirmadoPruebaComponent } from './xml-firmado-prueba.component';

describe('Firma de ensayo sin envío', () => {
  it('muestra el aviso de autorización pendiente y solo expone la acción de firma', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(XmlFirmadoPruebaComponent);
    fixture.componentRef.setInput('operacion', 'ventas');
    fixture.componentRef.setInput('documentoId', 'documento-de-ensayo');
    fixture.componentRef.setInput('nombre', 'factura-ensayo-pendiente');
    fixture.componentRef.setInput('sinEnvio', true);
    fixture.detectChanges();

    const pagina: HTMLElement = fixture.nativeElement;
    expect(pagina.textContent).toContain('El XML de ensayo quedará pendiente de autorización del SRI.');
    pagina.querySelector('button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(pagina.querySelector('input[type="file"]')).not.toBeNull();
    expect(pagina.textContent).toContain('Firmar y descargar XML de ensayo');
    expect(pagina.querySelector('details')).toBeNull();
    const http = TestBed.inject(HttpTestingController);
    http.expectNone(r => r.url.startsWith(API_URL + '/sri/'));
    http.verify();
  });
});
