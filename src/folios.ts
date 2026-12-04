// Folios consecutivos (V-170, OS-0012, CJ-0003…).
// En modo demostración se calcula el siguiente con los folios que ya hay.
// En modo conectado cada equipo aparta su siguiente folio en la base de datos,
// así dos cajas que venden al mismo tiempo nunca usan el mismo folio.
import { LIVE } from "./entorno";
import { rpc } from "./supabase";

let empresaId = "";
const apartados = new Map<string, number>();

/** Número más alto de los folios con ese prefijo; ignora los que tienen otro formato */
export function mayorFolio(ids: string[], prefijo: string) {
  const patron = new RegExp(`^${prefijo}-(\\d+)$`);
  return ids.reduce((max, id) => {
    const m = patron.exec(id);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
}

async function apartar(prefijo: string, minimo: number) {
  if (!LIVE || !empresaId) return;
  try {
    const n = await rpc<number>("reservar_folio", { p_empresa: empresaId, p_serie: prefijo, p_minimo: minimo });
    if (typeof n === "number") apartados.set(prefijo, n);
  } catch {
    // Sin conexión: el siguiente folio se calcula en el equipo y se aparta después
  }
}

/** Siguiente folio de la serie. `ids` son los folios que ya conoce la app; `minimo` el número desde el que empieza la serie */
export function siguienteFolio(prefijo: string, ids: string[], relleno = 0, minimo = 0) {
  const local = Math.max(mayorFolio(ids, prefijo), minimo);
  // Si los folios que ya existen llevan ceros a la izquierda (V-0169), los nuevos también
  const patron = new RegExp(`^${prefijo}-(0\\d+)$`);
  ids.forEach((id) => {
    const m = patron.exec(id);
    if (m) relleno = Math.max(relleno, m[1].length);
  });
  let n = local + 1;
  if (LIVE) {
    const apartado = apartados.get(prefijo);
    apartados.delete(prefijo);
    if (apartado !== undefined) n = apartado;
    void apartar(prefijo, Math.max(local, n));
  }
  return `${prefijo}-${String(n).padStart(relleno, "0")}`;
}

/** Al iniciar sesión: aparta el siguiente folio de cada serie */
export async function prepararFolios(empresa: string, series: Record<string, { ids: string[]; minimo?: number }>) {
  if (!LIVE) return;
  empresaId = empresa;
  apartados.clear();
  await Promise.all(Object.entries(series).map(([prefijo, s]) => apartar(prefijo, Math.max(mayorFolio(s.ids, prefijo), s.minimo ?? 0))));
}
