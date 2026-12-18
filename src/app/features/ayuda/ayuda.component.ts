import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-ayuda',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-4xl space-y-5">
      <header>
        <h1 class="text-2xl font-semibold text-slate-900">Ayuda</h1>
      </header>
      <section class="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="manual">
        <h2 id="manual" class="text-lg font-semibold text-slate-900">Manual de usuario</h2>
        <p class="mt-2 text-sm text-slate-700">Consulta las funciones de cada rol y el recorrido contable de la empresa demo. Los archivos están incluidos en la aplicación y pueden abrirse en una instalación local.</p>
        <div class="mt-4 flex flex-wrap gap-3">
          <a href="ayuda/Manual_Usuario_Contabilidad_General.pdf" target="_blank" rel="noopener"
             class="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">Abrir manual en PDF</a>
          <a href="ayuda/Manual_Usuario_Contabilidad_General.docx" download
             class="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-900">Descargar manual en Word</a>
        </div>
      </section>
      <section class="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="operaciones">
        <h2 id="operaciones" class="text-lg font-semibold text-slate-900">Rutas de trabajo</h2>
        <dl class="mt-3 space-y-3 text-sm">
          <div><dt class="font-semibold">Facturas, pagos y cobros</dt><dd class="text-slate-700">Operaciones → Compras o Ventas. El detalle de la factura muestra su asiento y los pagos o cobros registrados.</dd></div>
          <div><dt class="font-semibold">Devoluciones</dt><dd class="text-slate-700">Operaciones → Devoluciones. Selecciona la factura de origen para ver qué líneas se pueden devolver.</dd></div>
          <div><dt class="font-semibold">Existencias y costo de venta</dt><dd class="text-slate-700">Inventario → Kardex. Selecciona el producto para ver los movimientos, el costo promedio y el costo de venta neto.</dd></div>
          <div><dt class="font-semibold">Saldos pendientes y vencimientos</dt><dd class="text-slate-700">Reportes → Antigüedad de saldos. Indica la fecha de corte y elige por cobrar o por pagar.</dd></div>
        </dl>
      </section>
    </div>
  `,
})
export class AyudaComponent {}
