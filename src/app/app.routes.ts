import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';
import { ROLES_AUDITORIA } from './core/permisos.util';
import { rolGuard } from './core/rol.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'panel-control' },
      {
        path: 'panel-control',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'plan-cuentas',
        loadComponent: () =>
          import('./features/plan-cuentas/plan-cuentas.component').then(
            (m) => m.PlanCuentasComponent,
          ),
      },
      {
        path: 'libro-diario',
        loadComponent: () =>
          import('./features/asientos/asientos.component').then((m) => m.AsientosComponent),
      },
      {
        path: 'compras',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () => import('./features/compras/compras.component').then(m => m.ComprasComponent),
      },
      {
        path: 'ventas',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () => import('./features/ventas/ventas.component').then(m => m.VentasComponent),
      },
      {
        path: 'devoluciones',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () => import('./features/devoluciones/devoluciones.component').then(m => m.DevolucionesComponent),
      },
      {
        path: 'inventario/productos',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'], vista: 'productos' },
        loadComponent: () => import('./features/inventario/inventario.component').then(m => m.InventarioComponent),
      },
      {
        path: 'inventario/kardex',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'], vista: 'kardex' },
        loadComponent: () => import('./features/inventario/inventario.component').then(m => m.InventarioComponent),
      },
      {
        path: 'inventario/contabilizacion',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () => import('./features/inventario/contabilizacion.component').then(m => m.ContabilizacionComponent),
      },
      {
        path: 'reportes/compras',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'], vista: 'compras' },
        loadComponent: () => import('./features/reportes-operativos/reportes-operativos.component').then(m => m.ReportesOperativosComponent),
      },
      {
        path: 'reportes/ventas',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'], vista: 'ventas' },
        loadComponent: () => import('./features/reportes-operativos/reportes-operativos.component').then(m => m.ReportesOperativosComponent),
      },
      {
        path: 'reportes/antiguedad',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'], vista: 'antiguedad' },
        loadComponent: () => import('./features/reportes-operativos/reportes-operativos.component').then(m => m.ReportesOperativosComponent),
      },
      {
        path: 'configuracion/formas-pago',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () => import('./features/formas-pago/formas-pago.component').then(m => m.FormasPagoComponent),
      },
      {
        path: 'ayuda',
        loadComponent: () => import('./features/ayuda/ayuda.component').then(m => m.AyudaComponent),
      },
      {
        path: 'estados-financieros',
        loadComponent: () =>
          import('./features/reportes/reportes.component').then((m) => m.ReportesComponent),
      },
      {
        path: 'libro-mayor',
        loadComponent: () =>
          import('./features/libro-mayor/libro-mayor.component').then(
            (m) => m.LibroMayorComponent,
          ),
      },
      {
        path: 'balance-comprobacion',
        loadComponent: () =>
          import('./features/balance-comprobacion/balance-comprobacion.component').then(
            (m) => m.BalanceComprobacionComponent,
          ),
      },
      {
        path: 'clientes',
        loadComponent: () =>
          import('./features/clientes/clientes.component').then(
            (m) => m.ClientesComponent,
          ),
      },
      {
        path: 'proveedores',
        loadComponent: () =>
          import('./features/proveedores/proveedores.component').then(
            (m) => m.ProveedoresComponent,
          ),
      },
      {
        path: 'periodos-contables',
        canActivate: [rolGuard],
        data: {
          roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'],
        },
        loadComponent: () =>
          import('./features/periodos/periodos.component').then((m) => m.PeriodosComponent),
      },
      {
        path: 'activos-fijos',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () => import('./features/activos-fijos/activos-fijos.component').then(m => m.ActivosFijosComponent),
      },
      {
        path: 'notas-periodo',
        loadComponent: () =>
          import('./features/notas-periodo/notas-periodo.component').then(
            (m) => m.NotasPeriodoComponent,
          ),
      },
      {
        path: 'sri',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () => import('./features/sri/sri.component').then(m => m.SriComponent),
      },
      {
        path: 'formulario-103',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () =>
          import('./features/formulario-103/formulario-103.component').then(m => m.Formulario103Component),
      },
      {
        path: 'formulario-104',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () =>
          import('./features/formulario-104/formulario-104.component').then((m) => m.Formulario104Component),
      },
      {
        path: 'retenciones',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'] },
        loadComponent: () =>
          import('./features/retenciones/retenciones.component').then(m => m.RetencionesComponent),
      },
      {
        path: 'rol-pagos',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN', 'CONTADOR'], permiteExtra: true },
        loadComponent: () =>
          import('./features/rol-pagos/rol-pagos.component').then(m => m.RolPagosComponent),
      },
      {
        path: 'conciliacion-bancaria',
        canActivate: [rolGuard],
        data: { roles: ['CONTADOR'], permiteExtra: true },
        loadComponent: () =>
          import('./features/conciliacion/conciliacion.component').then(
            (m) => m.ConciliacionComponent,
          ),
      },
      {
        path: 'auditoria',
        canActivate: [rolGuard],
        data: { roles: ROLES_AUDITORIA },
        loadComponent: () =>
          import('./features/auditoria/auditoria.component').then((m) => m.AuditoriaComponent),
      },
      {
        path: 'usuarios',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN'] },
        loadComponent: () =>
          import('./features/usuarios/usuarios.component').then((m) => m.UsuariosComponent),
      },
      {
        path: 'responsables-empresa',
        canActivate: [rolGuard],
        data: { roles: ['ADMIN'] },
        loadComponent: () =>
          import('./features/responsables-empresa/responsables-empresa.component').then(
            (m) => m.ResponsablesEmpresaComponent,
          ),
      },
      {
        path: 'mi-perfil',
        loadComponent: () =>
          import('./features/mi-perfil/mi-perfil.component').then((m) => m.MiPerfilComponent),
      },
      {
        path: 'admin/empresas',
        canActivate: [rolGuard],
        data: { soloSuperadmin: true },
        loadComponent: () =>
          import('./features/admin-empresas/admin-empresas.component').then(
            (m) => m.AdminEmpresasComponent,
          ),
      },
      {
        path: 'admin/empresas/:id/editar',
        canActivate: [rolGuard],
        data: { soloSuperadmin: true },
        loadComponent: () =>
          import('./features/empresas/nueva-empresa.component').then(
            (m) => m.NuevaEmpresaComponent,
          ),
      },
      {
        path: 'admin/superadmins',
        canActivate: [rolGuard],
        data: { soloSuperadmin: true },
        loadComponent: () =>
          import('./features/admin-superadmins/admin-superadmins.component').then(
            (m) => m.AdminSuperadminsComponent,
          ),
      },
      {
        path: 'empresas/nueva',
        canActivate: [rolGuard],
        data: { soloSuperadmin: true },
        loadComponent: () =>
          import('./features/empresas/nueva-empresa.component').then(
            (m) => m.NuevaEmpresaComponent,
          ),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];