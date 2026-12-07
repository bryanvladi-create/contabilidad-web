import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { AdminEmpresasService } from '../admin-empresas/admin-empresas.service';
import { NuevaEmpresaComponent } from './nueva-empresa.component';

const empresa = {
  id: 'empresa',
  ruc: '1799991235001',
  tipoCompania: 'SAS',
  razonSocial: 'Empresa de prueba',
  numeroExpediente: 'DEMO-001',
  provincia: 'Pichincha',
  ciudad: 'Quito',
  direccionMatriz: 'Calle de prueba',
  representanteLegalNombre: 'Representante Demo',
  representanteLegalTipoDoc: 'PASAPORTE',
  representanteLegalNumero: 'AB123456',
  representanteLegalNacionalidad: 'EXTRANJERA',
  contadorNombre: 'Contador Demo',
  contadorIdentificacion: '1700006545',
  contadorRegistroProfesional: 'DEMO-CP-001',
  tipoDeclaracionIva: 'MENSUAL',
};

function montar(editar: boolean) {
  const crearEmpresaCliente = vi.fn(() => NEVER);
  const actualizar = vi.fn(() => NEVER);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(editar ? { id: empresa.id } : {}) } } },
      { provide: AuthService, useValue: { esSuperadmin: () => true } },
      { provide: AdminEmpresasService, useValue: { crearEmpresaCliente, actualizar, obtenerPorId: () => of(empresa) } },
    ],
  });
  const componente = TestBed.createComponent(NuevaEmpresaComponent).componentInstance;
  componente.form.patchValue(empresa);
  return { componente, crearEmpresaCliente, actualizar };
}

it('da de alta una empresa con la fecha opcional en blanco', () => {
  const { componente, crearEmpresaCliente } = montar(false);
  componente.guardar();
  expect(crearEmpresaCliente.mock.calls).toHaveLength(1);
  const payload = crearEmpresaCliente.mock.calls[0] as unknown as [Record<string, unknown>];
  expect(JSON.parse(JSON.stringify(payload[0]))).not.toHaveProperty('fechaInicioActividades');
});

it('envía el borrado de los campos opcionales cuando se edita la empresa', () => {
  const { componente, actualizar } = montar(true);
  componente.form.patchValue({ telefono: '', emailContacto: '', nombreComercial: '' });
  componente.guardar();
  expect(actualizar).toHaveBeenCalledWith(empresa.id, expect.objectContaining({
    telefono: '', emailContacto: '', nombreComercial: '', fechaInicioActividades: null,
  }));
});
