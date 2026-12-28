/**
 * Solicitudes de cotización del cotizador web (sin precios).
 * El PDF trae en sus propiedades ("Palabras clave" / Keywords) un JSON con este formato:
 * { tipo: "99ERP-SOLICITUD", version: 1, folio, fecha (AAAA-MM-DD), negocio, contacto, telefono, correo,
 *   partidas: [{ sku, producto, medida, cantidad, unidad }] }
 * Aquí se lee y se revisa contra el catálogo, los clientes y las cotizaciones del ERP, sin inventar nada.
 */
import { listForCustomer, listName, priceFor } from "./pricing";
import type { InventoryProduct } from "./InventoryModule";
import type { Customer } from "./CustomersModule";

export type PartidaSolicitud = { sku: string; producto: string; medida: string; cantidad: unknown; unidad: string };
export type SolicitudWeb = {
  folio: string;
  fecha: string;
  negocio: string;
  contacto: string;
  telefono: string;
  correo: string;
  partidas: PartidaSolicitud[];
};
/** Lo que se guarda en la cotización para saber de qué solicitud salió (y no importarla dos veces) */
export type OrigenSolicitud = { folio: string; fecha: string; importadaEl: string };

export const TIPO_SOLICITUD = "99ERP-SOLICITUD";

/** Cantidad válida: número, o texto que sea solo un número */
const esNumero = (c: unknown) => (typeof c === "number" && Number.isFinite(c)) || (typeof c === "string" && /^\s*\d+(\.\d+)?\s*$/.test(c));
const texto = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** Convierte el texto de "Palabras clave" en una solicitud. Si algo no cuadra, dice qué. */
export function parsearSolicitud(crudo: string): { ok: true; solicitud: SolicitudWeb; avisos: string[] } | { ok: false; error: string } {
  const t = (crudo ?? "").trim();
  if (!t) return { ok: false, error: "Este PDF no trae los datos de la solicitud en sus propiedades (Palabras clave). ¿Es el PDF del cotizador web?" };
  const ini = t.indexOf("{");
  const fin = t.lastIndexOf("}");
  if (ini < 0 || fin < ini) return { ok: false, error: "Las Palabras clave del PDF no traen los datos en el formato esperado (JSON)." };
  let datos: Record<string, unknown>;
  try {
    datos = JSON.parse(t.slice(ini, fin + 1));
  } catch {
    return { ok: false, error: "Los datos de la solicitud vienen incompletos o mal escritos (el JSON no se pudo leer)." };
  }
  if (datos.tipo !== TIPO_SOLICITUD) return { ok: false, error: `El PDF no es una solicitud del cotizador web (tipo "${texto(datos.tipo) || "sin tipo"}").` };
  if (Number(datos.version) !== 1) return { ok: false, error: `Versión de solicitud no reconocida (${texto(datos.version) || "sin versión"}). Este ERP lee la versión 1.` };
  const folio = texto(datos.folio);
  if (!folio) return { ok: false, error: "La solicitud no trae folio." };
  if (!Array.isArray(datos.partidas) || datos.partidas.length === 0) return { ok: false, error: "La solicitud no trae productos." };

  const avisos: string[] = [];
  const fecha = texto(datos.fecha);
  if (!fecha) avisos.push("La solicitud no trae fecha.");
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) avisos.push(`La fecha "${fecha}" no viene como año-mes-día.`);
  const solicitud: SolicitudWeb = {
    folio,
    fecha,
    negocio: texto(datos.negocio),
    contacto: texto(datos.contacto),
    telefono: texto(datos.telefono),
    correo: texto(datos.correo).toLowerCase(),
    partidas: (datos.partidas as unknown[]).map((p) => {
      const r = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
      return { sku: texto(r.sku), producto: texto(r.producto), medida: texto(r.medida), cantidad: r.cantidad, unidad: texto(r.unidad) };
    }),
  };
  if (!solicitud.negocio) avisos.push("La solicitud no trae nombre del negocio.");
  if (!solicitud.contacto) avisos.push("La solicitud no trae nombre de contacto.");
  if (!solicitud.telefono) avisos.push("La solicitud no trae teléfono.");
  else if (soloDigitos(solicitud.telefono).length < 10) avisos.push(`El teléfono "${solicitud.telefono}" tiene menos de 10 dígitos.`);
  if (solicitud.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(solicitud.correo)) avisos.push(`El correo "${solicitud.correo}" no parece válido.`);
  return { ok: true, solicitud, avisos };
}

/** Lee las Palabras clave del PDF (o su XMP) con pdf.js, que se carga solo cuando se usa */
export async function leerPalabrasClavePdf(archivo: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) });
  const doc = await tarea.promise;
  try {
    const meta = await doc.getMetadata();
    const info = (meta.info ?? {}) as Record<string, unknown>;
    const kw = typeof info.Keywords === "string" ? info.Keywords : "";
    if (kw.trim()) return kw;
    const xmp = meta.metadata?.get("pdf:keywords");
    return typeof xmp === "string" ? xmp : "";
  } finally {
    void tarea.destroy();
  }
}

// ---------- Revisión contra el ERP ----------
export const soloDigitos = (s: string) => (s ?? "").replace(/\D/g, "");
const tel10 = (s: string) => soloDigitos(s).slice(-10);
const norm = (s: string) =>
  (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
/** "Piezas" → "pieza", "TRAMOS" → "tramo" */
const unidadNormal = (u: string) => {
  const n = norm(u).replace(/\.$/, "");
  const alias: Record<string, string> = { pza: "pieza", pzas: "pieza", pz: "pieza", pzs: "pieza", piezas: "pieza", tramos: "tramo", rollos: "rollo", metros: "metro", m: "metro", cajas: "caja" };
  return alias[n] ?? n;
};
/** Unidades que solo se venden completas (sin decimales) */
const UNIDADES_ENTERAS = ["pieza", "tramo", "rollo", "caja", "kit"];

export type EstadoRenglon = "ok" | "aviso" | "error";
export type RenglonRevisado = {
  /** Número de renglón en el PDF (desde 1) */
  n: number;
  original: PartidaSolicitud;
  producto?: InventoryProduct;
  cantidad?: number;
  precio?: number;
  importe?: number;
  estado: EstadoRenglon;
  mensajes: string[];
  /** Entra a la cotización (los errores no entran) */
  entra: boolean;
};

export type Revision = {
  renglones: RenglonRevisado[];
  /** Cotización a la que ya se importó este folio */
  duplicada?: { id: string; status: string };
  candidatos: { cliente: Customer; por: ("teléfono" | "correo")[] }[];
  listaId: string;
  listaNombre: string;
};

/** Clientes que coinciden por teléfono (últimos 10 dígitos) o por correo */
export function buscarClientes(s: Pick<SolicitudWeb, "telefono" | "correo">, clientes: Customer[]) {
  const tel = tel10(s.telefono);
  const correo = norm(s.correo);
  const mapa = new Map<string, { cliente: Customer; por: ("teléfono" | "correo")[] }>();
  clientes.forEach((c) => {
    const por: ("teléfono" | "correo")[] = [];
    if (tel.length === 10 && tel10(c.phone ?? "") === tel) por.push("teléfono");
    if (correo && norm(c.email ?? "") === correo) por.push("correo");
    if (por.length) mapa.set(c.id, { cliente: c, por });
  });
  // Primero los que coinciden en las dos cosas
  return [...mapa.values()].sort((a, b) => b.por.length - a.por.length);
}

/** ¿El nombre del PDF se parece al del ERP? (al menos una palabra importante en común) */
function nombreParecido(pdf: string, erp: string) {
  const palabras = norm(pdf)
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length >= 3);
  if (!palabras.length) return true;
  const destino = norm(erp);
  return palabras.some((p) => destino.includes(p));
}

/** Números de una medida o nombre: fracciones primero ("20x1/2" → 20, 1/2) */
const numeros = (t: string) => (t ?? "").match(/\d+\/\d+|\d+(?:\.\d+)?/g) ?? [];
/**
 * ¿La medida del PDF aparece en el nombre del ERP? La medida puede traer dos formas, "20 mm (1/2\")":
 * basta con que una de las dos esté completa. Si el nombre del ERP no trae números, no se puede comparar.
 */
export function medidaCoincide(medida: string, nombreErp: string) {
  const enErp = new Set(numeros(nombreErp));
  if (!medida.trim() || enErp.size === 0) return true;
  const formas = medida.split("(").map((f) => numeros(f)).filter((n) => n.length);
  if (!formas.length) return true;
  return formas.some((n) => n.every((x) => enErp.has(x)));
}

/**
 * Revisa cada renglón contra el catálogo con la lista de precios del cliente.
 * `sumarRepetidos`: junta en un renglón los SKU que vienen más de una vez.
 */
export function revisarSolicitud(
  s: SolicitudWeb,
  opciones: { productos: InventoryProduct[]; clientes: Customer[]; cotizaciones: { id: string; status: string; solicitud?: OrigenSolicitud }[]; cliente?: Customer | null; clienteNuevo?: { type?: string; priceList?: string } | null; sumarRepetidos: boolean },
): Revision {
  // Precios: la lista del cliente elegido, o la del tipo/lista que se le asigne al cliente nuevo
  const listaId = listForCustomer(opciones.cliente ?? opciones.clienteNuevo ?? null);
  const porSku = new Map(opciones.productos.map((p) => [p.sku.trim().toUpperCase(), p]));
  const vecesSku = new Map<string, number[]>();
  s.partidas.forEach((p, i) => {
    const k = p.sku.trim().toUpperCase();
    if (k) vecesSku.set(k, [...(vecesSku.get(k) ?? []), i + 1]);
  });

  const revisar = (original: PartidaSolicitud, n: number, cantidadCruda: unknown): RenglonRevisado => {
    const mensajes: string[] = [];
    let estado: EstadoRenglon = "ok";
    const error = (m: string) => {
      mensajes.push(m);
      estado = "error";
    };
    const aviso = (m: string) => {
      mensajes.push(m);
      if (estado === "ok") estado = "aviso";
    };
    const sku = original.sku.trim();
    const producto = sku ? porSku.get(sku.toUpperCase()) : undefined;
    // Cantidad: número (o texto que sea solo número)
    const cantidad = esNumero(cantidadCruda) ? Number(cantidadCruda) : NaN;

    if (!sku) error("El renglón no trae SKU.");
    else if (!producto) error(`El SKU ${sku} no existe en el ERP.`);
    if (!Number.isFinite(cantidad)) error(`Cantidad no válida: "${texto(cantidadCruda) || "vacía"}".`);
    else if (cantidad <= 0) error(`La cantidad debe ser mayor a cero (viene ${cantidad}).`);

    let precio: number | undefined;
    if (producto) {
      const unidadErp = unidadNormal(producto.saleUnit || "pieza");
      const unidadPdf = unidadNormal(original.unidad);
      if (!unidadPdf) aviso(`El PDF no dice la unidad; el ERP vende por ${producto.saleUnit}.`);
      else if (unidadPdf !== unidadErp) error(`El PDF pide en "${original.unidad}" y el ERP vende por ${producto.saleUnit}. No se convierte.`);
      if (Number.isFinite(cantidad) && cantidad > 0 && UNIDADES_ENTERAS.includes(unidadErp) && !Number.isInteger(cantidad))
        error(`Se vende por ${producto.saleUnit}: la cantidad debe ser entera (viene ${cantidad}).`);
      precio = priceFor(producto, listaId);
      if (!(precio > 0)) {
        precio = 0;
        aviso(`Sin precio en la lista ${listName(listaId)}: entra en $0 para que lo revises.`);
      }
      if (producto.status === "Inactivo") aviso("El producto está inactivo en el ERP.");
      if (original.medida && !medidaCoincide(original.medida, producto.name))
        aviso(`La medida del PDF (${original.medida}) no coincide con el nombre del ERP. Revisa que el SKU sea el correcto.`);
      if (original.producto && !nombreParecido(`${original.producto} ${original.medida}`, producto.name))
        aviso(`El nombre del PDF ("${[original.producto, original.medida].filter(Boolean).join(" ")}") no se parece al del ERP. Revisa que el SKU sea el correcto.`);
    }
    const entra = estado !== "error" && !!producto;
    return {
      n,
      original,
      producto,
      cantidad: Number.isFinite(cantidad) ? cantidad : undefined,
      precio,
      importe: entra && precio !== undefined ? Math.round(precio * cantidad * 100) / 100 : undefined,
      estado,
      mensajes,
      entra,
    };
  };

  let renglones: RenglonRevisado[] = [];
  if (opciones.sumarRepetidos) {
    const hechos = new Set<string>();
    s.partidas.forEach((p, i) => {
      const k = p.sku.trim().toUpperCase();
      const veces = k ? vecesSku.get(k)! : [i + 1];
      if (k && veces.length > 1) {
        if (hechos.has(k)) return;
        hechos.add(k);
        const cantidades = veces.map((n) => s.partidas[n - 1].cantidad);
        const todasValidas = cantidades.every(esNumero);
        const suma = todasValidas ? cantidades.reduce<number>((t, c) => t + Number(c), 0) : NaN;
        const r = revisar(p, i + 1, todasValidas ? suma : cantidades.find((c) => !esNumero(c)));
        r.mensajes.unshift(`El SKU viene en los renglones ${veces.join(", ")}: se sumaron (${cantidades.map((c) => texto(c)).join(" + ")}).`);
        if (r.estado === "ok") r.estado = "aviso";
        renglones.push(r);
      } else renglones.push(revisar(p, i + 1, p.cantidad));
    });
  } else {
    renglones = s.partidas.map((p, i) => {
      const r = revisar(p, i + 1, p.cantidad);
      const veces = vecesSku.get(p.sku.trim().toUpperCase());
      if (veces && veces.length > 1) {
        r.mensajes.unshift(`El SKU se repite en los renglones ${veces.join(", ")}.`);
        if (r.estado === "ok") r.estado = "aviso";
      }
      return r;
    });
  }

  const folio = s.folio.trim().toUpperCase();
  const dup = opciones.cotizaciones.find((q) => q.solicitud?.folio?.trim().toUpperCase() === folio);
  return {
    renglones,
    duplicada: dup ? { id: dup.id, status: dup.status } : undefined,
    candidatos: buscarClientes(s, opciones.clientes),
    listaId,
    listaNombre: listName(listaId),
  };
}
