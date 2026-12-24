import { useId, useMemo, useState } from "react";
import { Car, Plus, ShieldCheck, X } from "lucide-react";
import { ANIOS_VEHICULO, MARCAS_VEHICULO, VEHICULOS } from "./vehiculos";

// ---------- Tipos ----------
/** Vehículo al que le queda una pieza */
export type Aplicacion = { marca: string; modelo: string; desde?: number; hasta?: number; motor?: string };
/** Datos de una pieza en refaccionarias */
export type Autoparte = {
  aplicaciones?: Aplicacion[];
  /** Números de parte de otras marcas que equivalen a esta pieza */
  equivalencias?: string[];
  garantiaDias?: number;
  garantiaKm?: number;
};
export type FiltroVehiculoValor = { marca: string; modelo: string; anio: string };
export const sinFiltroVehiculo: FiltroVehiculoValor = { marca: "", modelo: "", anio: "" };

// ---------- Búsqueda ----------
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Código sin espacios, guiones ni puntos: "BR-1234 A" → "br1234a" */
const compacto = (s: string) => norm(s).replace(/[^a-z0-9]/g, "");

export const textoAplicacion = (a: Aplicacion) => {
  const anios = a.desde && a.hasta ? (a.desde === a.hasta ? `${a.desde}` : `${a.desde}–${a.hasta}`) : a.desde ? `${a.desde} en adelante` : a.hasta ? `hasta ${a.hasta}` : "";
  return [a.marca, a.modelo, anios].filter(Boolean).join(" ") + (a.motor ? ` · ${a.motor}` : "");
};

/** ¿El texto buscado coincide con la pieza? Busca en el texto normal, en sus vehículos y en sus números equivalentes */
export function coincideBusqueda(query: string, textoBase: string, a?: Autoparte) {
  const q = norm(query.trim());
  if (!q) return true;
  if (norm(textoBase).includes(q)) return true;
  if (!a) return false;
  if ((a.aplicaciones ?? []).some((ap) => norm(textoAplicacion(ap)).includes(q))) return true;
  const c = compacto(q);
  return c.length >= 3 && (compacto(textoBase).includes(c) || (a.equivalencias ?? []).some((e) => compacto(e).includes(c)));
}

/** ¿La pieza le queda al vehículo elegido? Sin vehículo elegido, todas pasan */
export function leQueda(a: Autoparte | undefined, f: FiltroVehiculoValor) {
  if (!f.marca) return true;
  const anio = Number(f.anio) || 0;
  return (a?.aplicaciones ?? []).some(
    (ap) =>
      ap.marca === f.marca &&
      (!f.modelo || ap.modelo === f.modelo) &&
      (!anio || ((ap.desde ?? 0) <= anio && anio <= (ap.hasta ?? 9999))),
  );
}

export const hayFiltroVehiculo = (f: FiltroVehiculoValor) => !!f.marca;
export const textoFiltroVehiculo = (f: FiltroVehiculoValor) => [f.marca, f.modelo, f.anio].filter(Boolean).join(" ");

// ---------- Garantías ----------
export const tieneGarantia = (a?: Autoparte) => !!(a?.garantiaDias || a?.garantiaKm);
export const textoGarantia = (a?: Autoparte) =>
  [a?.garantiaDias ? `${a.garantiaDias} ${a.garantiaDias === 1 ? "día" : "días"}` : "", a?.garantiaKm ? `${a.garantiaKm.toLocaleString("es-MX")} km` : ""]
    .filter(Boolean)
    .join(" o ");
/** Estado de la garantía según los días que pasaron desde la venta (los km se revisan en el mostrador) */
export function estadoGarantia(a: Autoparte | undefined, diasDesdeVenta: number) {
  if (!tieneGarantia(a)) return { tiene: false, vigente: false, restantes: 0 };
  if (!a?.garantiaDias) return { tiene: true, vigente: true, restantes: Infinity };
  return { tiene: true, vigente: diasDesdeVenta <= a.garantiaDias, restantes: a.garantiaDias - diasDesdeVenta };
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** "23 dic 2026" + 90 días → "23 mar 2027" (fechas como las guarda la app) */
export function fechaMasDias(fecha: string, dias: number) {
  const [d, m, y] = fecha.split(" ");
  const base = new Date(Number(y), Math.max(0, MESES.indexOf((m ?? "").toLowerCase().slice(0, 3))), Number(d), 12);
  if (Number.isNaN(base.getTime())) return "";
  base.setDate(base.getDate() + dias);
  return `${base.getDate()} ${MESES[base.getMonth()]} ${base.getFullYear()}`;
}
/** Texto de garantía para la nota de venta */
export function garantiaEnNota(a: Autoparte | undefined, fechaVenta: string) {
  if (!tieneGarantia(a)) return "";
  const hasta = a?.garantiaDias ? fechaMasDias(fechaVenta, a.garantiaDias) : "";
  return `Garantía ${textoGarantia(a)}${hasta ? ` · hasta ${hasta}` : ""}`;
}

// ---------- Catálogo: lo que trae 99 ERP más lo que capturó la refaccionaria ----------
function catalogoCon(productos: { autoparte?: Autoparte }[]) {
  const mapa = new Map<string, Set<string>>(MARCAS_VEHICULO.map((m) => [m, new Set(VEHICULOS[m])]));
  productos.forEach((p) =>
    (p.autoparte?.aplicaciones ?? []).forEach((ap) => {
      if (!ap.marca) return;
      if (!mapa.has(ap.marca)) mapa.set(ap.marca, new Set());
      if (ap.modelo) mapa.get(ap.marca)!.add(ap.modelo);
    }),
  );
  return mapa;
}

// ---------- Filtro por vehículo (ventas, cotizaciones, inventario) ----------
export function FiltroVehiculo({
  value,
  onChange,
  productos,
  soloConPiezas = true,
}: {
  value: FiltroVehiculoValor;
  onChange: (v: FiltroVehiculoValor) => void;
  productos: { autoparte?: Autoparte }[];
  /** Mostrar solo marcas y modelos que tengan al menos una pieza capturada */
  soloConPiezas?: boolean;
}) {
  const conPiezas = useMemo(() => {
    const mapa = new Map<string, Set<string>>();
    productos.forEach((p) =>
      (p.autoparte?.aplicaciones ?? []).forEach((ap) => {
        if (!ap.marca) return;
        if (!mapa.has(ap.marca)) mapa.set(ap.marca, new Set());
        if (ap.modelo) mapa.get(ap.marca)!.add(ap.modelo);
      }),
    );
    return mapa;
  }, [productos]);
  const todos = useMemo(() => catalogoCon(productos), [productos]);
  const fuente = soloConPiezas && conPiezas.size ? conPiezas : todos;
  const marcas = [...fuente.keys()].sort((a, b) => a.localeCompare(b));
  const modelos = value.marca ? [...(fuente.get(value.marca) ?? [])].sort((a, b) => a.localeCompare(b)) : [];
  const sel = "h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-[var(--marca)]";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--marca)]/20 bg-[var(--marca-suave)] p-2">
      <span className="flex items-center gap-1.5 px-1.5 text-[11px] font-semibold text-[var(--marca)]">
        <Car size={15} /> Vehículo
      </span>
      <select aria-label="Marca del vehículo" className={sel} value={value.marca} onChange={(e) => onChange({ marca: e.target.value, modelo: "", anio: value.anio })}>
        <option value="">Marca</option>
        {marcas.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <select aria-label="Modelo del vehículo" className={sel} value={value.modelo} disabled={!value.marca} onChange={(e) => onChange({ ...value, modelo: e.target.value })}>
        <option value="">{value.marca ? "Todos los modelos" : "Modelo"}</option>
        {modelos.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <select aria-label="Año del vehículo" className={`${sel} max-w-28`} value={value.anio} disabled={!value.marca} onChange={(e) => onChange({ ...value, anio: e.target.value })}>
        <option value="">Año</option>
        {ANIOS_VEHICULO.map((a) => (
          <option key={a}>{a}</option>
        ))}
      </select>
      {hayFiltroVehiculo(value) && (
        <button type="button" onClick={() => onChange(sinFiltroVehiculo)} className="grid size-9 place-items-center rounded-xl text-slate-500 hover:bg-white" title="Quitar vehículo">
          <X size={15} />
        </button>
      )}
    </div>
  );
}

// ---------- Captura en el producto ----------
export function EditorAutoparte({ value, onChange, productos = [] }: { value?: Autoparte; onChange: (v: Autoparte) => void; productos?: { autoparte?: Autoparte }[] }) {
  const a = value ?? {};
  const aplicaciones = a.aplicaciones ?? [];
  const equivalencias = a.equivalencias ?? [];
  const [nueva, setNueva] = useState<{ marca: string; modelo: string; desde: string; hasta: string; motor: string }>({ marca: "", modelo: "", desde: "", hasta: "", motor: "" });
  const [equiv, setEquiv] = useState("");
  const id = useId();
  const catalogo = useMemo(() => catalogoCon(productos), [productos]);
  const marcas = [...catalogo.keys()].sort((x, y) => x.localeCompare(y));
  const modelos = [...(catalogo.get(nueva.marca.trim()) ?? [])].sort((x, y) => x.localeCompare(y));
  const set = (cambio: Partial<Autoparte>) => onChange({ ...a, ...cambio });

  const agregarAplicacion = () => {
    const marca = nueva.marca.trim();
    if (!marca) return;
    let desde = Number(nueva.desde) || undefined;
    let hasta = Number(nueva.hasta) || undefined;
    if (desde && hasta && desde > hasta) [desde, hasta] = [hasta, desde];
    set({ aplicaciones: [...aplicaciones, { marca, modelo: nueva.modelo.trim(), desde, hasta, motor: nueva.motor.trim() || undefined }] });
    setNueva({ marca, modelo: "", desde: "", hasta: "", motor: "" });
  };
  const agregarEquivalencias = () => {
    const nuevas = equiv
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter((s) => s && !equivalencias.some((e) => compacto(e) === compacto(s)));
    if (nuevas.length) set({ equivalencias: [...equivalencias, ...nuevas] });
    setEquiv("");
  };
  const input = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-[var(--marca)]";

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold text-slate-700">Vehículos a los que le queda</p>
        <p className="mt-0.5 text-[10px] text-slate-400">Agrega una línea por cada marca, modelo y rango de años. Si falta un modelo en la lista, escríbelo.</p>
        {aplicaciones.length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {aplicaciones.map((ap, i) => (
              <li key={i} className="flex items-center gap-2 px-3 py-2 text-xs">
                <Car size={13} className="shrink-0 text-[var(--marca)]" />
                <span className="flex-1">{textoAplicacion(ap)}</span>
                <button type="button" className="grid size-7 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#c9664f]" onClick={() => set({ aplicaciones: aplicaciones.filter((_, j) => j !== i) })} title="Quitar">
                  <X size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_88px_88px_1fr_auto]">
          <input list={`${id}-marcas`} className={input} placeholder="Marca" value={nueva.marca} onChange={(e) => setNueva((n) => ({ ...n, marca: e.target.value, modelo: "" }))} />
          <input list={`${id}-modelos`} className={input} placeholder="Modelo" value={nueva.modelo} onChange={(e) => setNueva((n) => ({ ...n, modelo: e.target.value }))} />
          <select aria-label="Desde el año" className={input} value={nueva.desde} onChange={(e) => setNueva((n) => ({ ...n, desde: e.target.value }))}>
            <option value="">Desde</option>
            {ANIOS_VEHICULO.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
          <select aria-label="Hasta el año" className={input} value={nueva.hasta} onChange={(e) => setNueva((n) => ({ ...n, hasta: e.target.value }))}>
            <option value="">Hasta</option>
            {ANIOS_VEHICULO.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
          <input className={input} placeholder="Motor (opcional, ej. 1.6 L)" value={nueva.motor} onChange={(e) => setNueva((n) => ({ ...n, motor: e.target.value }))} />
          <button type="button" className="secondary-button flex h-10 items-center justify-center gap-1 bg-white disabled:opacity-40" disabled={!nueva.marca.trim()} onClick={agregarAplicacion}>
            <Plus size={14} /> Agregar
          </button>
          <datalist id={`${id}-marcas`}>
            {marcas.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <datalist id={`${id}-modelos`}>
            {modelos.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-slate-700">Números equivalentes (otras marcas)</p>
        <p className="mt-0.5 text-[10px] text-slate-400">Al buscar cualquiera de estos números en ventas o cotizaciones aparece esta pieza. Puedes pegar varios separados por coma.</p>
        {equivalencias.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {equivalencias.map((e) => (
              <span key={e} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 py-1 pl-2.5 pr-1 text-[11px] font-semibold text-slate-600">
                {e}
                <button type="button" className="grid size-5 place-items-center rounded text-slate-400 hover:text-[#c9664f]" onClick={() => set({ equivalencias: equivalencias.filter((x) => x !== e) })} title="Quitar">
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="mt-2 flex gap-2">
          <input
            className={input}
            placeholder="Ej. BOSCH 0986AB1234, FRITEC 1234"
            value={equiv}
            onChange={(e) => setEquiv(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                agregarEquivalencias();
              }
            }}
          />
          <button type="button" className="secondary-button flex h-10 shrink-0 items-center gap-1 bg-white disabled:opacity-40" disabled={!equiv.trim()} onClick={agregarEquivalencias}>
            <Plus size={14} /> Agregar
          </button>
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-slate-700">Garantía</p>
        <p className="mt-0.5 text-[10px] text-slate-400">Se imprime en la nota de venta y se revisa al registrar una devolución por garantía. Deja en blanco si no tiene.</p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-sm">
          <label className="text-[10px] font-semibold text-slate-500">
            Días
            <input type="number" min={0} className={`${input} mt-1`} placeholder="Ej. 90" value={a.garantiaDias ?? ""} onChange={(e) => set({ garantiaDias: Number(e.target.value) || undefined })} />
          </label>
          <label className="text-[10px] font-semibold text-slate-500">
            Kilómetros
            <input type="number" min={0} step={1000} className={`${input} mt-1`} placeholder="Ej. 10000" value={a.garantiaKm ?? ""} onChange={(e) => set({ garantiaKm: Number(e.target.value) || undefined })} />
          </label>
        </div>
      </div>
    </div>
  );
}

// ---------- Vista en el detalle del producto ----------
export function ResumenAutoparte({ value }: { value?: Autoparte }) {
  const aplicaciones = value?.aplicaciones ?? [];
  const equivalencias = value?.equivalencias ?? [];
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4 text-xs">
      <div>
        <p className="font-semibold">Le queda a</p>
        {aplicaciones.length ? (
          <ul className="mt-1.5 space-y-1 text-slate-600">
            {aplicaciones.map((ap, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <Car size={12} className="shrink-0 text-[var(--marca)]" /> {textoAplicacion(ap)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[11px] text-slate-400">Sin vehículos capturados. Edita el producto para agregarlos.</p>
        )}
      </div>
      {equivalencias.length > 0 && (
        <div>
          <p className="font-semibold">Equivale a</p>
          <p className="mt-1 text-slate-600">{equivalencias.join(" · ")}</p>
        </div>
      )}
      <p className="flex items-center gap-1.5 text-slate-600">
        <ShieldCheck size={13} className="text-[var(--marca)]" /> {tieneGarantia(value) ? `Garantía de ${textoGarantia(value)}` : "Sin garantía"}
      </p>
    </div>
  );
}
