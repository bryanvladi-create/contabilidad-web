import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { ShellComponent } from './shell.component';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (segundos: number) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;

interface Perfil { rol: string | null; superadmin?: boolean; empresaId?: string | null; permiso?: { vigente: boolean; expiraEn: string | null } }

function montar(p: Perfil) {
  sessionStorage.setItem('cg_token', jwt(3600));
  sessionStorage.setItem('cg_usuario', JSON.stringify({
    id: 'u1', email: 'x@example.test', nombreCompleto: 'X', esSuperadmin: p.superadmin === true, rol: p.rol,
    empresaId: p.empresaId === undefined ? 'e1' : p.empresaId, permisosExtra: p.permiso ?? { vigente: false, expiraEn: null },
  }));
  sessionStorage.setItem('cg_empresas', '[]');
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
  const f = TestBed.createComponent(ShellComponent);
  f.detectChanges();
  return f;
}

/** Etiquetas visibles del menú, con los subítems de cada grupo entre corchetes. */
function etiquetas(f: ReturnType<typeof montar>): string[] {
  return f.componentInstance.menuFiltrado().map((i) => (i.tipo === 'link' ? i.etiqueta : `${i.etiqueta}[${i.items.map((s) => s.etiqueta).join(', ')}]`));
}
function planas(f: ReturnType<typeof montar>): string[] {
  return f.componentInstance.menuFiltrado().flatMap((i) => (i.tipo === 'link' ? [i.etiqueta] : i.items.map((s) => s.etiqueta)));
}

const CONTABILIDAD = ['Plan de cuentas', 'Libro diario', 'Libro mayor', 'Balance de comprobación', 'Estados financieros', 'Períodos contables', 'Notas por período', 'IVA / Formulario 104', 'Retenciones'];
const TERCEROS = 'Terceros[Clientes, Proveedores]';
const vigente = () => ({ vigente: true, expiraEn: new Date(Date.now() + 30 * 60_000).toISOString() });
const vencido = () => ({ vigente: true, expiraEn: new Date(Date.now() - 60_000).toISOString() });

describe('Menú lateral — filtrado por rol, permiso temporal y empresa', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  it('CONTADOR: contabilidad completa con conciliación y terceros; sin gestión ni auditoría', () => {
    expect(etiquetas(montar({ rol: 'CONTADOR' }))).toEqual([
      'Panel de control', `Contabilidad[${[...CONTABILIDAD, 'Conciliación bancaria'].join(', ')}]`, TERCEROS,
    ]);
  });

  it('ADMIN: sin conciliación; con gestión de la empresa y auditoría', () => {
    expect(etiquetas(montar({ rol: 'ADMIN' }))).toEqual([
      'Panel de control', `Contabilidad[${CONTABILIDAD.join(', ')}]`, TERCEROS, 'Gestión[Usuarios, Responsables de informes]', 'Auditoría',
    ]);
  });

  it.each([['AUDITOR'], ['AUDITOR_INTERNO'], ['AUDITOR_EXTERNO']])('%s: consulta y auditoría; sin conciliación ni gestión', (rol) => {
    expect(etiquetas(montar({ rol }))).toEqual(['Panel de control', `Contabilidad[${CONTABILIDAD.join(', ')}]`, TERCEROS, 'Auditoría']);
  });

  it('LECTURA: ve todas las pantallas de consulta y ninguna opción de gestión o auditoría', () => {
    expect(etiquetas(montar({ rol: 'LECTURA' }))).toEqual([
      'Panel de control',
      `Contabilidad[${CONTABILIDAD.join(', ')}]`,
      TERCEROS,
    ]);
  });

  describe('permiso temporal de edición', () => {
    it('vigente: aparece la conciliación (el servidor la admite) pero NO la auditoría ni la gestión', () => {
      const m = planas(montar({ rol: 'LECTURA', permiso: vigente() }));
      expect(m).toContain('Conciliación bancaria');
      expect(m).not.toContain('Auditoría');
      expect(m).not.toContain('Usuarios');
    });

    it('vencido (la sesión aún dice «vigente» pero la fecha pasó): no aparece la conciliación', () => {
      expect(planas(montar({ rol: 'LECTURA', permiso: vencido() }))).not.toContain('Conciliación bancaria');
    });

    it('inactivo con fecha futura: no aparece la conciliación', () => {
      const m = planas(montar({ rol: 'LECTURA', permiso: { vigente: false, expiraEn: new Date(Date.now() + 60_000).toISOString() } }));
      expect(m).not.toContain('Conciliación bancaria');
    });

    it('un auditor con permiso vigente conserva la auditoría y gana la conciliación', () => {
      const m = planas(montar({ rol: 'AUDITOR', permiso: vigente() }));
      expect(m).toContain('Auditoría');
      expect(m).toContain('Conciliación bancaria');
    });

    describe('vencimiento con el paso del tiempo', () => {
      beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] }));
      afterEach(() => vi.useRealTimers());

      it('la conciliación sale del menú al vencer el permiso, sin recargar', () => {
        vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
        const f = montar({ rol: 'LECTURA', permiso: { vigente: true, expiraEn: '2026-11-01T12:00:40Z' } });
        expect(planas(f)).toContain('Conciliación bancaria');
        vi.advanceTimersByTime(30_000); // 12:00:30
        expect(planas(f)).toContain('Conciliación bancaria');
        vi.advanceTimersByTime(30_000); // 12:01:00 → vencido
        expect(planas(f)).not.toContain('Conciliación bancaria');
      });
    });
  });

  describe('SUPERADMIN', () => {
    it('con empresa: ve todo, incluidas la administración global, la auditoría y la conciliación', () => {
      expect(etiquetas(montar({ rol: null, superadmin: true }))).toEqual([
        'Panel de control', `Contabilidad[${[...CONTABILIDAD, 'Conciliación bancaria'].join(', ')}]`, TERCEROS,
        'Gestión[Usuarios, Responsables de informes, Superadmins, Empresas]', 'Auditoría',
      ]);
    });

    it('sin empresa: solo la administración global (Superadmins y Empresas)', () => {
      expect(etiquetas(montar({ rol: null, superadmin: true, empresaId: null }))).toEqual(['Gestión[Superadmins, Empresas]']);
    });
  });

  it('los roles de empresa nunca ven la administración global', () => {
    for (const rol of ['ADMIN', 'CONTADOR', 'AUDITOR', 'LECTURA']) {
      const m = planas(montar({ rol }));
      expect(m, rol).not.toContain('Superadmins');
      expect(m, rol).not.toContain('Empresas');
    }
  });
});
