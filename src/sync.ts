// Guardado automático del modo conectado.
//
// La app trabaja con sus listas en memoria (ventas, caja, rutas…). Cada vez que
// una lista cambia, aquí se compara con la última versión guardada y solo los
// registros nuevos o modificados se mandan a la base, en la tabla `documentos`.
// Si no hay internet, los cambios esperan en el equipo (localStorage) y se
// mandan solos al volver la conexión. Cada 15 segundos se traen los cambios
// que hicieron otros equipos.
import { LIVE } from "./entorno";
import { SupabaseError, insert, select } from "./supabase";

type Item = { id: string };
type Pendiente = { coleccion: string; id: string; datos: unknown; eliminado: boolean; extra?: boolean };
export type CambiosRemotos = Map<string, { guardar: Item[]; quitar: string[] }>;
export type EstadoGuardado = { pendientes: number; error: string; guardando: boolean };

let empresaId = "";
let cursor = "";
const base = new Map<string, Map<string, string>>(); // colección → id → JSON guardado
const pendientes = new Map<string, Pendiente>(); // "colección|id" → cambio por mandar
/** Colecciones que además se guardan en sus tablas propias (clientes, productos…) */
const escritores = new Map<string, (item: any) => Promise<void>>();
const oyentes = new Set<(e: EstadoGuardado) => void>();
let estado: EstadoGuardado = { pendientes: 0, error: "", guardando: false };
let timer: number | undefined;

const clave = (c: string, id: string) => `${c}|${id}`;
const llaveLocal = () => `99erp.pendientes.${empresaId}`;
const json = (v: unknown) => JSON.stringify(v);

function avisar(cambio: Partial<EstadoGuardado>) {
  estado = { ...estado, ...cambio, pendientes: pendientes.size };
  oyentes.forEach((f) => f(estado));
}
export function alCambiarEstado(f: (e: EstadoGuardado) => void) {
  oyentes.add(f);
  f(estado);
  return () => void oyentes.delete(f);
}
export const hayPendientes = () => pendientes.size > 0;

function respaldarLocal() {
  try {
    const docs = [...pendientes.values()];
    if (docs.length) localStorage.setItem(llaveLocal(), JSON.stringify(docs));
    else localStorage.removeItem(llaveLocal());
  } catch {
    /* sin almacenamiento local: los cambios se reintentan mientras la página siga abierta */
  }
}

/** Al iniciar sesión: empresa y cambios que quedaron sin mandar en este equipo */
export function iniciar(empresa: string, desde: string) {
  empresaId = empresa;
  cursor = desde;
  base.clear();
  pendientes.clear();
  try {
    const guardados = JSON.parse(localStorage.getItem(llaveLocal()) ?? "[]") as Pendiente[];
    guardados.forEach((p) => pendientes.set(clave(p.coleccion, p.id), p));
  } catch {
    /* respaldo dañado: se ignora */
  }
  avisar({ error: "" });
  if (pendientes.size) programar(500);
}

/** Cambios de este equipo que todavía no llegan a la base (se aplican encima de lo que se cargó) */
export function pendientesLocales() {
  return [...pendientes.values()];
}

export function registrarEscritor<T>(coleccion: string, f: (item: T) => Promise<void>) {
  escritores.set(coleccion, f as (item: any) => Promise<void>);
}

/** Lo que se cargó de la base ya está guardado: punto de partida para detectar cambios */
export function fijarBase(coleccion: string, items: Item[], normalizar: (x: any) => unknown = (x) => x) {
  base.set(coleccion, new Map(items.map((i) => [i.id, json(normalizar(i))])));
}

/**
 * Compara la lista con lo guardado. `soloTabla`: la colección no va a documentos,
 * solo a su tabla propia (productos). `normalizar` quita lo que no se compara.
 */
export function detectar(coleccion: string, items: Item[], opciones: { soloTabla?: boolean; normalizar?: (x: any) => unknown; sinBajas?: boolean } = {}) {
  if (!LIVE || !empresaId) return;
  const anterior = base.get(coleccion);
  if (!anterior) return;
  const normalizar = opciones.normalizar ?? ((x: unknown) => x);
  const vistos = new Set<string>();
  let hubo = false;
  for (const item of items) {
    if (!item || typeof item.id !== "string") continue;
    vistos.add(item.id);
    const texto = json(normalizar(item));
    if (anterior.get(item.id) === texto) continue;
    const nuevo = !anterior.has(item.id);
    anterior.set(item.id, texto);
    if (opciones.soloTabla && nuevo) continue; // las altas de productos las guarda su propia pantalla
    pendientes.set(clave(coleccion, item.id), { coleccion, id: item.id, datos: item, eliminado: false, extra: opciones.soloTabla });
    hubo = true;
  }
  if (!opciones.sinBajas && !opciones.soloTabla)
    for (const id of [...anterior.keys()]) {
      if (vistos.has(id)) continue;
      anterior.delete(id);
      pendientes.set(clave(coleccion, id), { coleccion, id, datos: { id }, eliminado: true });
      hubo = true;
    }
  if (hubo) {
    respaldarLocal();
    avisar({});
    programar(700);
  }
}

/** Marca un registro como eliminado (para colecciones donde las bajas no se detectan solas, como clientes) */
export function eliminar(coleccion: string, id: string) {
  if (!LIVE || !empresaId) return;
  base.get(coleccion)?.delete(id);
  pendientes.set(clave(coleccion, id), { coleccion, id, datos: { id }, eliminado: true });
  respaldarLocal();
  avisar({});
  programar(400);
}

/** Encola un registro que solo va a su tabla propia (movimientos del kardex) */
export function encolar(coleccion: string, id: string, datos: unknown) {
  if (!LIVE || !empresaId) return;
  pendientes.set(clave(coleccion, id), { coleccion, id, datos, eliminado: false, extra: true });
  respaldarLocal();
  avisar({});
  programar(400);
}

function programar(ms: number) {
  if (timer) window.clearTimeout(timer);
  timer = window.setTimeout(() => void mandar(), ms);
}

/** Error que no se arregla reintentando (permiso, dato inválido): el registro se aparta para no trabar los demás */
const definitivo = (err: unknown) => err instanceof SupabaseError && err.status >= 400 && err.status < 500 && ![401, 408, 429].includes(err.status);

function apartarRechazado(p: Pendiente, err: unknown) {
  try {
    const k = `99erp.rechazados.${empresaId}`;
    const lista = JSON.parse(localStorage.getItem(k) ?? "[]") as unknown[];
    lista.push({ ...p, motivo: err instanceof Error ? err.message : String(err), fecha: new Date().toISOString() });
    localStorage.setItem(k, JSON.stringify(lista.slice(-200)));
  } catch {
    /* sin almacenamiento local */
  }
  console.error("[99] No se pudo guardar", p.coleccion, p.id, err);
}

const filaDoc = (p: Pendiente) => ({ empresa_id: empresaId, coleccion: p.coleccion, id: p.id, datos: p.datos, eliminado: p.eliminado });

let mandando = false;
async function mandar() {
  if (mandando) return programar(300);
  if (!pendientes.size) return;
  mandando = true;
  avisar({ guardando: true });
  const lote = [...pendientes.values()];
  const listos: Pendiente[] = [];
  let rechazados = 0;
  try {
    const docs = lote.filter((p) => !p.extra);
    for (let i = 0; i < docs.length; i += 200) {
      const grupo = docs.slice(i, i + 200);
      try {
        await insert("documentos", grupo.map(filaDoc), { upsertOn: "empresa_id,coleccion,id", minimal: true });
      } catch (err) {
        if (!definitivo(err)) throw err;
        // Uno del grupo tiene problema: se mandan uno por uno
        for (const p of grupo) {
          try {
            await insert("documentos", [filaDoc(p)], { upsertOn: "empresa_id,coleccion,id", minimal: true });
          } catch (e) {
            if (!definitivo(e)) throw e;
            apartarRechazado(p, e);
            rechazados++;
          }
        }
      }
    }
    for (const p of lote) {
      const f = escritores.get(p.coleccion);
      if (f && !p.eliminado)
        try {
          await f(p.datos);
        } catch (e) {
          if (!definitivo(e)) throw e;
          apartarRechazado(p, e);
          rechazados++;
        }
      listos.push(p);
    }
    avisar({ error: rechazados ? `${rechazados} cambio(s) no se pudieron guardar. Avísale al administrador.` : "" });
  } catch (err) {
    avisar({ error: err instanceof Error ? `Sin conexión: ${err.message}` : "Sin conexión" });
  } finally {
    // Se quitan solo los que no cambiaron otra vez mientras se mandaban
    const hechos = listos.length === lote.length ? lote : listos;
    hechos.forEach((p) => {
      const k = clave(p.coleccion, p.id);
      if (pendientes.get(k) === p) pendientes.delete(k);
    });
    respaldarLocal();
    mandando = false;
    avisar({ guardando: false });
    if (pendientes.size) programar(listos.length === lote.length ? 300 : 8_000);
  }
}

/** Fuerza el envío inmediato (por ejemplo, antes de cerrar sesión) */
export async function mandarYa() {
  if (timer) window.clearTimeout(timer);
  await mandar();
}

/** Cambios hechos por otros equipos desde la última consulta */
export async function traerCambios(): Promise<CambiosRemotos> {
  const cambios: CambiosRemotos = new Map();
  if (!LIVE || !empresaId) return cambios;
  // Se pide con 30 s de margen por si un guardado tardó en confirmarse; lo repetido se descarta abajo
  const desde = new Date(new Date(cursor).getTime() - 30_000).toISOString();
  const filas = await select<{ coleccion: string; id: string; datos: Item; eliminado: boolean; actualizado_en: string }>(
    "documentos",
    `select=coleccion,id,datos,eliminado,actualizado_en&empresa_id=eq.${empresaId}&coleccion=neq.mensajes&actualizado_en=gt.${encodeURIComponent(desde)}&order=actualizado_en`,
  );
  for (const f of filas) {
    if (f.actualizado_en > cursor) cursor = f.actualizado_en;
    if (pendientes.has(clave(f.coleccion, f.id))) continue; // lo de este equipo sin mandar tiene prioridad
    const mapa = base.get(f.coleccion);
    if (!mapa) continue;
    const c = cambios.get(f.coleccion) ?? { guardar: [], quitar: [] };
    if (f.eliminado) {
      if (!mapa.has(f.id)) continue;
      mapa.delete(f.id);
      c.quitar.push(f.id);
    } else {
      const texto = json(f.datos);
      if (mapa.get(f.id) === texto) continue;
      mapa.set(f.id, texto);
      c.guardar.push(f.datos);
    }
    cambios.set(f.coleccion, c);
  }
  return cambios;
}

/** Actualiza la base de comparación cuando un cambio llega de otro equipo por otra vía (existencias) */
export function actualizarBase(coleccion: string, item: Item, normalizar: (x: any) => unknown = (x) => x) {
  base.get(coleccion)?.set(item.id, json(normalizar(item)));
}

/** Aplica cambios remotos a una lista de la app */
export function aplicar<T extends Item>(lista: T[], c?: { guardar: Item[]; quitar: string[] }, alInicio = true): T[] {
  if (!c || (!c.guardar.length && !c.quitar.length)) return lista;
  const nuevos = new Map(c.guardar.map((i) => [i.id, i as T]));
  const quitar = new Set(c.quitar);
  const resultado = lista.filter((i) => !quitar.has(i.id)).map((i) => nuevos.get(i.id) ?? i);
  const faltan = c.guardar.filter((i) => !lista.some((x) => x.id === i.id)) as T[];
  return alInicio ? [...faltan, ...resultado] : [...resultado, ...faltan];
}
