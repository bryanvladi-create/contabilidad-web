import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from '../../core/api.config';
import { IntegracionesSriComponent } from './integraciones-sri.component';

const sri = API_URL + '/sri';

function montar(cargaCertificadoDisponible: boolean) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(IntegracionesSriComponent);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  http.expectOne(sri + '/estado').flush({ instalado: true, simuladorHabilitado: false });
  const firma = { instalado: true, disponible: false, habilitado: false, cargaCertificadoDisponible, certificado: null };
  const conector = { instalado: true, disponible: false, habilitado: false, modo: null };
  http.expectOne(sri + '/firma-xml').flush(firma);
  http.expectOne(sri + '/conector/configuracion').flush(conector);
  fixture.detectChanges();
  return { fixture, http, firma, conector, host: fixture.nativeElement as HTMLElement };
}

it('envía el archivo PFX y limpia la contraseña del formulario', async () => {
  const { fixture, http, firma, conector, host } = montar(true);
  expect(host.querySelector('#firma-archivo')).toBeNull();
  host.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click();
  fixture.detectChanges();
  const archivo = host.querySelector<HTMLInputElement>('#firma-archivo')!;
  const clave = host.querySelector<HTMLInputElement>('#firma-clave')!;
  Object.defineProperty(archivo, 'files', { value: [new File(['ensayo'], 'firma.PFX')] });
  clave.value = 'solo-ensayo';
  host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  expect(clave.value).toBe('');
  const carga = await vi.waitFor(() => http.expectOne({ method: 'PUT', url: sri + '/firma-xml/certificado' }));
  expect(carga.request.body).toEqual({ archivo: btoa('ensayo'), contrasena: 'solo-ensayo' });
  carga.flush({ ...firma, disponible: true, certificado: { titular: 'Certificado de ensayo',
    validoDesde: '2026-01-01T00:00:00Z', validoHasta: '2027-01-01T00:00:00Z', vigente: true } });
  http.expectOne(sri + '/conector/configuracion').flush(conector);
  fixture.detectChanges();
  expect(host.textContent).toContain('Certificado guardado para la empresa activa.');
  expect(host.textContent).toContain('Reemplazar certificado');
  expect(host.querySelector('#firma-archivo')).toBeNull();
  http.verify();
});

it('omite la carga cuando el entorno no la ofrece', () => {
  const { http, host } = montar(false);
  expect(host.querySelector('#firma-archivo')).toBeNull();
  http.verify();
});

it('muestra un conector habilitado sin transporte como sin conexión y permite desactivarlo', () => {
  const { fixture, http, host } = montar(true);
  fixture.componentInstance.conector.set({ instalado: true, disponible: false, habilitado: true, modo: null });
  fixture.detectChanges();
  const bloque = host.querySelector<HTMLElement>('[aria-labelledby="conector-sri-titulo"]')!;
  expect(bloque.querySelector('[role="status"]')?.textContent?.trim()).toBe('Sin conexión');
  const boton = bloque.querySelector<HTMLButtonElement>('button')!;
  expect(boton.disabled).toBe(false);
  boton.click();
  const cambio = http.expectOne({ method: 'PATCH', url: sri + '/conector/configuracion' });
  expect(cambio.request.body).toEqual({ habilitado: false, modo: null });
  cambio.flush({ instalado: true, disponible: false, habilitado: false, modo: null });
  fixture.detectChanges();
  expect(bloque.querySelector('[role="status"]')?.textContent?.trim()).toBe('Desactivado');
  http.verify();
});


it('permite cargar el certificado como administrador de una empresa habilitada sin consultar el conector', () => {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(IntegracionesSriComponent);
  fixture.componentRef.setInput('soloFirma', true);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  http.expectOne(sri + '/firma-xml').flush({ firmaEmpresaSinEnvioHabilitada: true, cargaCertificadoDisponible: true });
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  expect(host.textContent).toContain('Cargar certificado');
  expect(host.textContent).toContain('La conexión al SRI está desactivada.');
  expect(host.textContent).not.toContain('Simulador SRI');
  http.verify();
});

it('el Superadmin habilita la firma sin envío mediante su control de empresa', () => {
  const { fixture, http, firma, host } = montar(true);
  fixture.componentInstance.firma.set({
    ...firma, firmaEmpresaSinEnvioConfigurable: true, firmaEmpresaSinEnvioHabilitada: false,
  });
  fixture.detectChanges();

  const activar = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Habilitar firma sin envío');
  expect(activar).toBeDefined();
  activar!.click();
  const cambio = http.expectOne({ method: 'PATCH', url: sri + '/firma-xml/sin-envio/configuracion' });
  expect(cambio.request.body).toEqual({ habilitado: true });
  cambio.flush({ ...firma, firmaEmpresaSinEnvioConfigurable: true, firmaEmpresaSinEnvioHabilitada: true });
  fixture.detectChanges();
  expect(host.textContent).toContain('Deshabilitar firma sin envío');
  http.verify();
});
