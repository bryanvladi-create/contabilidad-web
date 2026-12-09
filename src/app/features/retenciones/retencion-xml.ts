import type { LineaRetencion, SolicitudRetencion } from './retenciones.service';

export const MAX_XML_RETENCION = 1024 * 1024;

function analizar(xml: string): Element {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw new Error('El XML contiene una declaración no admitida.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagNameNS('*', 'parsererror').length) throw new Error('El archivo no es un XML bien formado.');
  return doc.documentElement;
}

function hijos(nodo: Element, nombre: string): Element[] {
  return Array.from(nodo.children).filter(e => e.localName === nombre && !e.namespaceURI);
}

function hijo(nodo: Element, nombre: string, obligatorio = true): Element | undefined {
  const coincidencias = hijos(nodo, nombre);
  if (coincidencias.length > 1 || (obligatorio && !coincidencias.length)) {
    throw new Error('Revisa el campo ' + nombre + ' del XML.');
  }
  return coincidencias[0];
}

function texto(nodo: Element, nombre: string): string {
  return hijo(nodo, nombre)?.textContent?.trim() ?? '';
}

function opcional(nodo: Element, nombre: string): string | undefined {
  return hijo(nodo, nombre, false)?.textContent?.trim() || undefined;
}

function fecha(valor: string): string {
  const grupos = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor);
  if (!grupos) throw new Error('Las fechas del XML deben tener formato DD/MM/AAAA.');
  return [grupos[3], grupos[2], grupos[1]].join('-');
}

function leerLinea(nodo: Element, sustento: Element): LineaRetencion {
  const impuesto = texto(nodo, 'codigo');
  if (impuesto !== '1' && impuesto !== '2') throw new Error('El auxiliar admite comprobantes con retenciones de Renta e IVA.');
  const tipoSustento = opcional(sustento, 'codDocSustento');
  const numeroSustento = opcional(sustento, 'numDocSustento');
  const autorizacion = opcional(sustento, 'numAutDocSustento');
  if (autorizacion && !/^(?:\d{10,49})$/.test(autorizacion)) {
    throw new Error('La autorización del sustento debe tener entre 10 y 49 dígitos.');
  }
  const fechaSustento = opcional(sustento, 'fechaEmisionDocSustento');
  return {
    impuesto, codigo: texto(nodo, 'codigoRetencion'), base: texto(nodo, 'baseImponible'),
    porcentaje: texto(nodo, 'porcentajeRetener'), valor: texto(nodo, 'valorRetenido'),
    ...(tipoSustento && { tipoSustento }), ...(numeroSustento && { numeroSustento }),
    ...(autorizacion?.length === 49 && { claveSustento: autorizacion }),
    ...(autorizacion && autorizacion.length < 49 && { autorizacionSustento: autorizacion }),
    ...(fechaSustento && { fechaSustento: fecha(fechaSustento) }),
  };
}

export function leerRetencionXml(xml: string): SolicitudRetencion {
  let raiz = analizar(xml);
  let autorizacion: string | undefined;
  if (raiz.localName === 'autorizacion' && !raiz.namespaceURI) {
    if (texto(raiz, 'estado') !== 'AUTORIZADO') throw new Error('El archivo indica que el comprobante no está autorizado.');
    autorizacion = opcional(raiz, 'numeroAutorizacion');
    const contenido = hijo(raiz, 'comprobante')!;
    raiz = contenido.firstElementChild ?? analizar(contenido.textContent?.trim() ?? '');
  }
  if (raiz.localName !== 'comprobanteRetencion' || raiz.namespaceURI) {
    throw new Error('Selecciona un comprobante de retención del SRI.');
  }
  const version = raiz.getAttribute('version');
  if (version !== '1.0.0' && version !== '2.0.0') throw new Error('Se admiten comprobantes SRI 1.0.0 y 2.0.0.');
  const tributos = hijo(raiz, 'infoTributaria')!;
  const info = hijo(raiz, 'infoCompRetencion')!;
  const claveAcceso = texto(tributos, 'claveAcceso');
  if (texto(tributos, 'codDoc') !== '07' || (autorizacion && autorizacion !== claveAcceso)) {
    throw new Error('El tipo de documento o la autorización no coincide con el comprobante.');
  }
  const periodo = /^(\d{2})\/(\d{4})$/.exec(texto(info, 'periodoFiscal'));
  if (!periodo) throw new Error('El período fiscal del XML debe tener formato MM/AAAA.');
  const lineas = version === '2.0.0'
    ? hijos(hijo(raiz, 'docsSustento')!, 'docSustento').flatMap(doc =>
        hijos(hijo(doc, 'retenciones')!, 'retencion').map(l => leerLinea(l, doc)))
    : hijos(hijo(raiz, 'impuestos')!, 'impuesto').map(l => leerLinea(l, l));
  if (!lineas.length || lineas.length > 200) throw new Error('El comprobante debe tener de 1 a 200 líneas.');
  return {
    claveAcceso, fechaEmision: fecha(texto(info, 'fechaEmision')), periodoFiscal: periodo[2] + '-' + periodo[1],
    rucEmisor: texto(tributos, 'ruc'), nombreEmisor: texto(tributos, 'razonSocial'),
    identificacionRetenido: texto(info, 'identificacionSujetoRetenido'),
    nombreRetenido: texto(info, 'razonSocialSujetoRetenido'), origen: 'XML', lineas,
  };
}
