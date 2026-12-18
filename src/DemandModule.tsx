// Planeación de la demanda: calcula qué material se necesita y genera las órdenes de compra por proveedor.
//
// Por producto:
//   comprometido = lo que piden las órdenes de surtido abiertas (aún no entregadas) + lo pendiente por entregar
//   pronóstico   = promedio semanal de lo vendido de verdad en las últimas 4 semanas (kits desglosados)
//   proyección   = existencia + en camino − comprometido − pronóstico × (semanas a cubrir + entrega del proveedor + 1 de seguridad)
//   a pedir      = lo que falte para que la proyección no quede debajo del stock mínimo
import { useMemo, useState } from "react";
import { CircleCheck, Info, ShoppingBasket, TrendingDown, TrendingUp } from "lucide-react";
import { MESES, TODAY_ISO, TODAY_TEXT } from "./entorno";
import { siguienteFolio } from "./folios";
import type { InventoryProduct } from "./InventoryModule";
import { explodeLines, type Kit } from "./KitsModule";
import type { Order } from "./OrdersModule";
import type { PurchaseLine, PurchaseOrder, Supplier } from "./PurchasesModule";
import type { Sale } from "./SalesModule";

const money = (value: number) => value.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const SEMANAS_HISTORIA = 8;
const DIA = 86_400_000;

/** "4 dic 2026" → milisegundos (las ventas guardan la fecha como texto) */
const fechaMs = (texto?: string) => {
  const m = /^(\d{1,2}) (\w{3}) (\d{4})/.exec(texto ?? "");
  if (!m || !MESES.includes(m[2])) return NaN;
  return new Date(Number(m[3]), MESES.indexOf(m[2]), Number(m[1])).getTime();
};
const sumarDias = (iso: string, dias: number) => new Date(new Date(`${iso}T12:00:00`).getTime() + dias * DIA).toISOString().slice(0, 10);

/** Órdenes que todavía van a sacar material del almacén */
const ordenAbierta = (o: Order) => o.kind !== "Recepción" && !["Entregada", "Cancelada", "Por reacomodar"].includes(o.status);

type Fila = {
  product: InventoryProduct;
  supplier?: Supplier;
  existencia: number;
  comprometido: number;
  enCamino: number;
  enBorrador: number;
  semanal: number;
  tendencia: number;
  historia: number[];
  sugerido: number;
  motivo: string;
};

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values);
  const points = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 70},${22 - ((v - min) / Math.max(1, max - min)) * 18}`).join(" ");
  return (
    <svg viewBox="0 0 70 24" className="h-6 w-[70px]">
      <polyline points={points} fill="none" stroke="#2f7468" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export default function DemandModule({
  products,
  suppliers,
  sales,
  orders,
  porEntregar = [],
  purchases,
  kits = [],
  userName,
  onCreatePurchases,
  onNavigate,
}: {
  products: InventoryProduct[];
  suppliers: Supplier[];
  sales: Sale[];
  orders: Order[];
  /** Pendiente por entregar a clientes (faltó al surtir): también es demanda comprometida */
  porEntregar?: { sku: string; quantity: number }[];
  purchases: PurchaseOrder[];
  kits?: Kit[];
  userName: string;
  onCreatePurchases: (pos: PurchaseOrder[]) => void;
  onNavigate?: (nav: string, focus?: { selectedId?: string; status?: string }) => void;
}) {
  const [semanas, setSemanas] = useState(2);
  const [verTodos, setVerTodos] = useState(false);
  const [buscar, setBuscar] = useState("");
  const [familias, setFamilias] = useState<string[]>([]); // categorías elegidas; vacío = todas
  const [cantidades, setCantidades] = useState<Record<string, string>>({});
  const [excluidos, setExcluidos] = useState<string[]>([]);
  const [proveedorDe, setProveedorDe] = useState<Record<string, string>>({}); // SKU sin proveedor → proveedor elegido

  // Ventas reales por semana (de la más antigua a la más reciente)
  const ventasSemana = useMemo(() => {
    const hoy = new Date(`${TODAY_ISO}T23:59:59`).getTime();
    const porSku: Record<string, number[]> = {};
    sales
      .filter((s) => s.status !== "Cancelada")
      .forEach((s) => {
        const t = fechaMs(s.date);
        if (Number.isNaN(t)) return;
        const semanaAtras = Math.floor((hoy - t) / (7 * DIA));
        if (semanaAtras < 0 || semanaAtras >= SEMANAS_HISTORIA) return;
        explodeLines(s.lines ?? [], kits).forEach((l) => {
          const fila = (porSku[l.sku] ??= Array(SEMANAS_HISTORIA).fill(0));
          fila[SEMANAS_HISTORIA - 1 - semanaAtras] += l.quantity;
        });
      });
    return porSku;
  }, [sales, kits]);

  // Comprometido en órdenes de surtido abiertas
  const comprometido = useMemo(() => {
    const r: Record<string, number> = {};
    orders.filter(ordenAbierta).forEach((o) =>
      o.items.forEach((i) => {
        r[i.sku] = (r[i.sku] ?? 0) + (o.signedBy ? i.pickedQty ?? i.quantity : i.quantity);
      }),
    );
    porEntregar.forEach((l) => (r[l.sku] = (r[l.sku] ?? 0) + l.quantity));
    return r;
  }, [orders, porEntregar]);

  // Ya pedido a proveedores: en camino (aprobadas/enviadas/en recepción) y en borrador
  const { enCamino, enBorrador } = useMemo(() => {
    const camino: Record<string, number> = {};
    const borrador: Record<string, number> = {};
    purchases
      .filter((po) => !po.specialOrderId)
      .forEach((po) => {
        const destino = po.status === "Borrador" ? borrador : ["Aprobada", "Enviada", "En recepción"].includes(po.status) ? camino : null;
        if (!destino) return;
        po.lines.forEach((l) => (destino[l.sku] = (destino[l.sku] ?? 0) + Math.max(0, l.quantity - (l.received ?? 0))));
      });
    return { enCamino: camino, enBorrador: borrador };
  }, [purchases]);

  const filas: Fila[] = useMemo(
    () =>
      products
        .filter((p) => p.status === "Activo")
        .map((product) => {
          const supplier = suppliers.find((s) => s.name === product.supplier);
          const historia = ventasSemana[product.sku] ?? Array(SEMANAS_HISTORIA).fill(0);
          const recientes = historia.slice(-4);
          const anteriores = historia.slice(0, 4);
          const semanal = recientes.reduce((a, b) => a + b, 0) / 4;
          const previo = anteriores.reduce((a, b) => a + b, 0) / 4;
          const tendencia = previo ? ((semanal - previo) / previo) * 100 : 0;
          const comp = comprometido[product.sku] ?? 0;
          const camino = enCamino[product.sku] ?? 0;
          const borrador = enBorrador[product.sku] ?? 0;
          const entregaSem = (supplier?.leadTimeDays ?? 7) / 7;
          const horizonte = semanas + entregaSem + 1;
          const proyeccion = product.stock + camino + borrador - comp - semanal * horizonte;
          const minimo = Math.max(0, product.minimumStock || 0);
          const sugerido = Math.max(0, Math.ceil(minimo - proyeccion));
          const partes = [
            `Existencia ${product.stock}`,
            camino ? `+ ${camino} en camino` : "",
            borrador ? `+ ${borrador} en OC borrador` : "",
            comp ? `− ${comp} comprometido en pedidos` : "",
            semanal ? `− ${semanal.toFixed(1)}/sem × ${horizonte.toFixed(1)} sem (${semanas} a cubrir + ${supplier?.leadTimeDays ?? 7} días de entrega + 1 de seguridad)` : "",
            `= ${Math.round(proyeccion)}`,
            minimo ? `· mínimo ${minimo}` : "",
          ];
          return {
            product,
            supplier,
            existencia: product.stock,
            comprometido: comp,
            enCamino: camino,
            enBorrador: borrador,
            semanal,
            tendencia,
            historia,
            sugerido,
            motivo: partes.filter(Boolean).join(" "),
          };
        }),
    [products, suppliers, ventasSemana, comprometido, enCamino, enBorrador, semanas],
  );

  const texto = buscar.trim().toLowerCase();
  const familiaDe = (f: Fila) => (f.product.category || "").trim() || "Sin categoría";
  // Familias con cuántos productos hay que pedir en cada una (respeta "ver todos")
  const listaFamilias = Object.entries(
    filas.reduce<Record<string, number>>((acc, f) => {
      const k = familiaDe(f);
      acc[k] = (acc[k] ?? 0) + (f.sugerido > 0 ? 1 : 0);
      return acc;
    }, {}),
  )
    .filter(([, n]) => verTodos || n > 0)
    .sort(([a], [b]) => (a === "Sin categoría" ? 1 : b === "Sin categoría" ? -1 : a.localeCompare(b, "es")));
  const visibles = filas.filter(
    (f) =>
      (verTodos || f.sugerido > 0) &&
      (!familias.length || familias.includes(familiaDe(f))) &&
      (!texto || f.product.name.toLowerCase().includes(texto) || f.product.sku.toLowerCase().includes(texto) || familiaDe(f).toLowerCase().includes(texto)),
  );
  const cantidad = (f: Fila) => (cantidades[f.product.sku] !== undefined ? Math.max(0, Number(cantidades[f.product.sku]) || 0) : f.sugerido);
  const proveedorFila = (f: Fila) => f.supplier ?? suppliers.find((s) => s.id === proveedorDe[f.product.sku]);
  const grupos = Object.entries(
    visibles.reduce<Record<string, Fila[]>>((acc, f) => {
      const k = f.supplier?.id ?? "__sin__";
      (acc[k] ??= []).push(f);
      return acc;
    }, {}),
  ).sort(([a], [b]) => (a === "__sin__" ? 1 : b === "__sin__" ? -1 : 0));

  const aPedir = visibles.filter((f) => !excluidos.includes(f.product.sku) && cantidad(f) > 0);
  const sinProveedor = aPedir.filter((f) => !proveedorFila(f));
  const importe = aPedir.reduce((sum, f) => sum + cantidad(f) * f.product.cost, 0);
  const faltantesPedidos = filas.filter((f) => f.comprometido > f.existencia + f.enCamino).length;

  const generar = () => {
    const porProveedor = new Map<string, Fila[]>();
    aPedir.forEach((f) => {
      const s = proveedorFila(f);
      if (!s) return;
      porProveedor.set(s.id, [...(porProveedor.get(s.id) ?? []), f]);
    });
    const ids = purchases.map((po) => po.id);
    const nuevas: PurchaseOrder[] = [...porProveedor.entries()].map(([supplierId, lista]) => {
      const s = suppliers.find((x) => x.id === supplierId)!;
      const id = siguienteFolio("OC", ids, 4);
      ids.push(id);
      const lines: PurchaseLine[] = lista.map((f) => ({ sku: f.product.sku, name: f.product.name, unit: f.product.saleUnit, quantity: cantidad(f), unitCost: f.product.cost }));
      return {
        id,
        supplierId,
        supplierName: s.name,
        date: TODAY_TEXT,
        dateISO: TODAY_ISO,
        requiredISO: sumarDias(TODAY_ISO, s.leadTimeDays || 7),
        status: "Borrador",
        origin: "Planeación",
        lines,
        notes: `Generada por Planeación de la demanda (${semanas} semana${semanas === 1 ? "" : "s"} a cubrir).`,
        createdBy: userName,
      };
    });
    if (!nuevas.length) return;
    onCreatePurchases(nuevas);
    setCantidades({});
    setExcluidos([]);
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="eyebrow">Compras</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Planeación de la demanda</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Qué material se necesita según los pedidos por surtir, lo que se vende cada semana y lo que ya viene en camino. Revisa, ajusta y genera las órdenes de compra por proveedor.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Cubrir</span>
          {[1, 2, 4, 8].map((n) => (
            <button
              key={n}
              onClick={() => setSemanas(n)}
              className={`rounded-lg px-3 py-2 font-semibold ${semanas === n ? "bg-[var(--marca-oscuro)] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
            >
              {n} sem
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-4">
        {[
          { label: "Productos por pedir", value: String(visibles.filter((f) => f.sugerido > 0).length), detail: `Para cubrir ${semanas} semana${semanas === 1 ? "" : "s"}${familias.length ? ` · ${familias.length === 1 ? familias[0] : familias.length + " familias"}` : ""}` },
          { label: "Faltan para pedidos", value: String(faltantesPedidos), detail: "Lo comprometido supera lo que hay y viene" },
          { label: "Importe a comprar", value: money(importe), detail: "A costo, sin IVA" },
          { label: "Proveedores", value: String(new Set(aPedir.map((f) => proveedorFila(f)?.id).filter(Boolean)).size), detail: sinProveedor.length ? `${sinProveedor.length} producto(s) sin proveedor` : "Una OC por proveedor" },
        ].map((k) => (
          <div key={k.label} className="panel p-4">
            <p className="text-[11px] font-semibold text-slate-500">{k.label}</p>
            <p className="mt-1 text-xl font-semibold">{k.value}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{k.detail}</p>
          </div>
        ))}
      </section>

      <section className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <input
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          placeholder="Buscar producto o SKU…"
          className="h-10 flex-1 rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-[var(--marca)]"
        />
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={verTodos} onChange={(e) => setVerTodos(e.target.checked)} className="size-4 accent-[var(--marca)]" />
          Ver también los que no hace falta pedir
        </label>
        <button className="primary-button flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-40" disabled={!aPedir.length || aPedir.length === sinProveedor.length} onClick={generar}>
          <ShoppingBasket size={15} /> Generar órdenes de compra
        </button>
      </section>
      {listaFamilias.length > 1 && (
        <section className="panel -mt-2 p-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-slate-600">Filtrar por familia</p>
            {familias.length > 0 && (
              <button className="text-xs font-semibold text-[var(--marca)]" onClick={() => setFamilias([])}>
                Ver todas
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Familias de producto">
            {listaFamilias.map(([nombre, n]) => {
              const activa = familias.includes(nombre);
              return (
                <button
                  key={nombre}
                  aria-pressed={activa}
                  onClick={() => setFamilias((x) => (activa ? x.filter((k) => k !== nombre) : [...x, nombre]))}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    activa ? "border-[var(--marca-oscuro)] bg-[var(--marca-oscuro)] text-white" : "border-slate-200 bg-white text-slate-600 hover:border-[var(--marca)]"
                  }`}
                >
                  {nombre}
                  <span className={`rounded-full px-1.5 text-[10px] ${activa ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}>{n}</span>
                </button>
              );
            })}
          </div>
          {familias.length > 0 && (
            <p className="mt-2 text-[11px] text-slate-500">Las órdenes de compra se generan solo con los productos de {familias.length === 1 ? "esta familia" : "estas familias"}.</p>
          )}
        </section>
      )}
      {sinProveedor.length > 0 && (
        <p className="-mt-3 flex items-center gap-2 text-xs text-[#9a4a35]">
          <Info size={14} /> {sinProveedor.length} producto(s) no tienen proveedor: elige uno en su fila o quedarán fuera de las órdenes.
        </p>
      )}

      {grupos.map(([supplierId, lista]) => {
        const s = suppliers.find((x) => x.id === supplierId);
        const subtotal = lista.filter((f) => !excluidos.includes(f.product.sku)).reduce((sum, f) => sum + cantidad(f) * f.product.cost, 0);
        return (
          <section key={supplierId} className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <p className="text-sm font-semibold">{s ? s.name : "Sin proveedor asignado"}</p>
                <p className="text-[11px] text-slate-400">
                  {s ? `Entrega en ${s.leadTimeDays || 7} días · ${lista.length} producto(s)` : "Asigna un proveedor a cada producto (o en Inventario para la próxima vez)"}
                </p>
              </div>
              <p className="text-sm font-semibold">{money(subtotal)}</p>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[900px]">
                <div className="grid grid-cols-[28px_minmax(0,1.6fr)_90px_80px_90px_80px_110px_110px] gap-3 bg-slate-50 px-5 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <span />
                  <span>Producto</span>
                  <span>Venta / semana</span>
                  <span className="text-right">Existencia</span>
                  <span className="text-right">Comprometido</span>
                  <span className="text-right">En camino</span>
                  <span>{s ? "Mín · Máx" : "Proveedor"}</span>
                  <span className="text-right">A pedir</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {lista.map((f) => {
                    const incluido = !excluidos.includes(f.product.sku);
                    return (
                      <div key={f.product.sku} className={`grid grid-cols-[28px_minmax(0,1.6fr)_90px_80px_90px_80px_110px_110px] items-center gap-3 px-5 py-3 text-xs ${incluido ? "" : "opacity-50"}`}>
                        <input
                          type="checkbox"
                          checked={incluido}
                          onChange={() => setExcluidos((x) => (incluido ? [...x, f.product.sku] : x.filter((k) => k !== f.product.sku)))}
                          className="size-4 accent-[var(--marca)]"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{f.product.name}</p>
                          <p className="mt-0.5 truncate text-[10px] text-slate-400" title={f.motivo}>
                            {f.product.sku} · {familiaDe(f)} · {f.motivo}
                          </p>
                        </div>
                        <div>
                          <Sparkline values={f.historia} />
                          <p className="flex items-center gap-1 text-[10px] text-slate-500">
                            <strong className="text-slate-700">{f.semanal.toFixed(1)}</strong>
                            {f.tendencia !== 0 && (
                              <span className={`flex items-center ${f.tendencia >= 0 ? "text-[#347652]" : "text-[#c9664f]"}`}>
                                {f.tendencia >= 0 ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
                                {Math.abs(Math.round(f.tendencia))}%
                              </span>
                            )}
                          </p>
                        </div>
                        <p className={`text-right font-semibold ${f.existencia - f.comprometido < 0 ? "text-[#c9664f]" : ""}`}>{f.existencia}</p>
                        <p className="text-right text-slate-600">{f.comprometido || "—"}</p>
                        <p className="text-right text-slate-500">{f.enCamino + f.enBorrador || "—"}</p>
                        {s ? (
                          <p className="text-slate-500">
                            {f.product.minimumStock || 0} · {f.product.maximumStock || 0}
                          </p>
                        ) : (
                          <select
                            value={proveedorDe[f.product.sku] ?? ""}
                            onChange={(e) => setProveedorDe((x) => ({ ...x, [f.product.sku]: e.target.value }))}
                            className="h-8 rounded-lg border border-slate-200 bg-white px-1 text-[11px]"
                          >
                            <option value="">Elegir…</option>
                            {suppliers.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <div className="flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min={0}
                            value={cantidades[f.product.sku] ?? String(f.sugerido)}
                            onChange={(e) => setCantidades((x) => ({ ...x, [f.product.sku]: e.target.value }))}
                            className="h-9 w-[72px] rounded-lg border border-slate-200 bg-white text-center text-sm font-bold outline-none focus:border-[var(--marca)]"
                          />
                          <span className="w-8 text-[10px] text-slate-400">{f.product.saleUnit}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        );
      })}

      {grupos.length === 0 && (
        <section className="panel grid place-items-center px-5 py-14 text-center">
          <CircleCheck size={22} className="text-[var(--marca)]" />
          <p className="mt-3 text-sm font-semibold">No hace falta pedir nada</p>
          <p className="mt-1 text-xs text-slate-400">Con la existencia y lo que viene en camino se cubren los pedidos y las próximas {semanas} semanas.</p>
          {onNavigate && (
            <button className="mt-4 text-xs font-semibold text-[var(--marca)] hover:underline" onClick={() => onNavigate("Compras", { status: "Abiertas" })}>
              Ver órdenes de compra abiertas
            </button>
          )}
        </section>
      )}
    </div>
  );
}
