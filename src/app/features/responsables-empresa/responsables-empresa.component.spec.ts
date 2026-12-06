import { afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, expect, it, beforeEach } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { API_URL } from '../../core/api.config';
import { ResponsablesEmpresaComponent } from './responsables-empresa.component';

const URL = `${API_URL}/empresas/emp-1/responsables`;

describe('ResponsablesEmpresaComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: AuthService, useValue: { usuario: () => ({ empresaId: 'emp-1', rol: 'ADMIN' }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function crear() {
    const fixture = TestBed.createComponent(ResponsablesEmpresaComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('carga los responsables de la empresa activa y los muestra; los null quedan vacíos', () => {
    const f = crear();
    http.expectOne(URL).flush({ contadorNombre: 'Ana Pérez', representanteLegalNombre: null });
    expect(f.componentInstance.form.getRawValue()).toEqual({ contadorNombre: 'Ana Pérez', representanteLegalNombre: '' });
    expect(f.componentInstance.cargando()).toBe(false);
  });

  it('guarda normalizando espacios y envía null cuando el campo queda vacío', () => {
    const f = crear();
    http.expectOne(URL).flush({ contadorNombre: null, representanteLegalNombre: 'Antiguo' });
    f.componentInstance.form.setValue({ contadorNombre: '  Ana   María  Pérez ', representanteLegalNombre: '   ' });
    f.componentInstance.guardar();
    const req = http.expectOne((r) => r.url === URL && r.method === 'PATCH');
    expect(req.request.body).toEqual({ contadorNombre: 'Ana María Pérez', representanteLegalNombre: null });
    req.flush({ contadorNombre: 'Ana María Pérez', representanteLegalNombre: null });
    expect(f.componentInstance.mensajeOk()).toBe('Responsables guardados');
    expect(f.componentInstance.form.getRawValue().contadorNombre).toBe('Ana María Pérez');
  });

  it('un 403 muestra que solo el administrador puede gestionarlo y no marca como guardado', () => {
    const f = crear();
    http.expectOne(URL).flush({ contadorNombre: null, representanteLegalNombre: null });
    f.componentInstance.form.setValue({ contadorNombre: 'Alguien Más', representanteLegalNombre: '' });
    f.componentInstance.guardar();
    http.expectOne((r) => r.method === 'PATCH').flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    expect(f.componentInstance.errorMsg()).toContain('administrador');
    expect(f.componentInstance.mensajeOk()).toBeNull();
  });

  it('un nombre de más de 200 caracteres invalida el formulario y no envía nada', () => {
    const f = crear();
    http.expectOne(URL).flush({ contadorNombre: null, representanteLegalNombre: null });
    f.componentInstance.form.setValue({ contadorNombre: 'a'.repeat(201), representanteLegalNombre: '' });
    f.componentInstance.guardar();
    http.expectNone((r) => r.method === 'PATCH');
  });
});
