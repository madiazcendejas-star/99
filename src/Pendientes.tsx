// Pendiente por entregar (backorder): lo que no se pudo surtir de un pedido queda aquí
// hasta que se entrega en una remisión nueva (editable) o se cancela.
import { useMemo, useState } from "react";
import { PackageOpen, Plus, Search, Trash2, X } from "lucide-react";

export type PendienteLinea = { sku: string; name: string; unit: string; quantity: number; unitPrice: number };
export type Pendiente = {
  id: string;
  client: string;
  date: string;
  dateISO: string;
  saleId: string;
  orderId: string;
  quoteId?: string;
  seller?: string;
  lines: PendienteLinea[];
  status: "Pendiente" | "Entregado" | "Cancelado";
  /** Saldo a favor que se generó porque el cliente ya había pagado lo que no se entregó */
  creditGenerated?: number;
  /** Parte de ese saldo que se le devolvió en dinero */
  refunded?: number;
  refundMethod?: string;
  deliveredSaleId?: string;
  deliveredOrderId?: string;
  closedAt?: string;
  closedBy?: string;
  cancelReason?: string;
  user: string;
};
export type ProductoElegible = { sku: string; name: string; unit: string; stock: number; price: number; /** Costo con IVA */ cost?: number };
export type EntregaPendiente = { lines: PendienteLinea[]; fulfillment: "Ruta" | "Recoge en mostrador"; notes: string };

const money = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
export const importePendiente = (p: Pendiente) => Math.round(p.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0) * 100) / 100;
/** Saldo a favor de ese pendiente que todavía no se devuelve en dinero */
export const saldoPorDevolver = (p: Pendiente) => Math.max(0, Math.round(((p.creditGenerated ?? 0) - (p.refunded ?? 0)) * 100) / 100);

/** Lista de pendientes (de todos los clientes o de uno) con sus acciones */
export function PendientesLista({
  pendientes,
  saldoCliente,
  onEntregar,
  onCancelar,
  onDevolver,
  onOpen,
  vacio = "No hay nada pendiente por entregar.",
}: {
  pendientes: Pendiente[];
  /** Saldo a favor actual del cliente (para no devolver más de lo que tiene) */
  saldoCliente: (cliente: string) => number;
  onEntregar?: (p: Pendiente) => void;
  onCancelar?: (p: Pendiente, motivo: string) => void;
  onDevolver?: (p: Pendiente, monto: number, metodo: string) => void;
  onOpen?: (nav: string, focus: { query?: string; selectedId?: string }) => void;
  vacio?: string;
}) {
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [devolviendo, setDevolviendo] = useState<string | null>(null);
  const [metodo, setMetodo] = useState("Efectivo");
  const [monto, setMonto] = useState("");
  if (!pendientes.length) return <p className="p-6 text-center text-xs text-slate-400">{vacio}</p>;
  return (
    <div className="divide-y divide-slate-100">
      {pendientes.map((p) => {
        const porDevolver = Math.min(saldoPorDevolver(p), saldoCliente(p.client));
        const abierto = p.status === "Pendiente";
        return (
          <div key={p.id} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">
                  {p.id} · {p.client}
                  <span
                    className={`ml-2 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                      abierto ? "bg-[#fff6df] text-[#8a651e]" : p.status === "Entregado" ? "bg-[#edf6ef] text-[#2f6a45]" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {p.status === "Pendiente" ? "Por entregar" : p.status}
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {p.date} · faltó en la orden{" "}
                  <button className="font-semibold text-[var(--marca)]" onClick={() => onOpen?.("Órdenes", { selectedId: p.orderId })}>
                    {p.orderId}
                  </button>{" "}
                  · venta{" "}
                  <button className="font-semibold text-[var(--marca)]" onClick={() => onOpen?.("Ventas", { query: p.saleId })}>
                    {p.saleId}
                  </button>
                  {p.quoteId ? ` · ${p.quoteId}` : ""}
                  {p.deliveredSaleId ? ` · entregado en ${p.deliveredSaleId}${p.deliveredOrderId ? ` / ${p.deliveredOrderId}` : ""}` : ""}
                  {p.cancelReason ? ` · cancelado: ${p.cancelReason}` : ""}
                </p>
              </div>
              <p className="text-sm font-semibold">{money(importePendiente(p))}</p>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-slate-600">
              {p.lines.map((l) => (
                <li key={l.sku} className="flex justify-between gap-3">
                  <span>
                    <strong>
                      {l.quantity} {l.unit}
                    </strong>{" "}
                    {l.name} <span className="text-slate-400">· {l.sku}</span>
                  </span>
                  <span className="text-slate-400">{money(l.unitPrice)} c/u</span>
                </li>
              ))}
            </ul>
            {(p.creditGenerated ?? 0) > 0 && (
              <p className="mt-2 text-[11px] text-[#2f6a45]">
                Como ya estaba pagado, quedó {money(p.creditGenerated!)} de saldo a favor del cliente
                {p.refunded ? ` · devuelto ${money(p.refunded)}${p.refundMethod ? ` en ${p.refundMethod.toLowerCase()}` : ""}` : ""}.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {abierto && onEntregar && (
                <button className="primary-button py-1.5 text-xs" onClick={() => onEntregar(p)}>
                  <PackageOpen size={14} /> Entregar pendientes
                </button>
              )}
              {porDevolver > 0 && onDevolver && (
                <button
                  className="secondary-button bg-white py-1.5 text-xs"
                  onClick={() => {
                    setDevolviendo(p.id);
                    setMonto(String(porDevolver));
                  }}
                >
                  Devolver dinero
                </button>
              )}
              {abierto && onCancelar && (
                <button className="secondary-button bg-white py-1.5 text-xs text-[#9a4a35]" onClick={() => setCancelando(p.id)}>
                  Cancelar pendiente
                </button>
              )}
            </div>
            {cancelando === p.id && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#fff0eb] p-3 text-xs">
                <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (ej. el cliente ya no lo quiere)" className="form-input min-w-0 flex-1 py-1 text-xs" />
                <button
                  className="primary-button py-1.5 text-xs"
                  disabled={!motivo.trim()}
                  onClick={() => {
                    onCancelar?.(p, motivo.trim());
                    setCancelando(null);
                    setMotivo("");
                  }}
                >
                  Confirmar
                </button>
                <button className="text-slate-400" onClick={() => setCancelando(null)}>
                  No
                </button>
              </div>
            )}
            {devolviendo === p.id && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#f3f7f6] p-3 text-xs">
                Devolver
                <input type="number" min={0} max={porDevolver} step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} className="form-input w-28 py-1 text-xs" />
                en
                <select value={metodo} onChange={(e) => setMetodo(e.target.value)} className="form-input w-auto py-1 text-xs">
                  {["Efectivo", "Transferencia", "Tarjeta"].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                <button
                  className="primary-button py-1.5 text-xs"
                  disabled={!(Number(monto) > 0 && Number(monto) <= porDevolver + 0.001)}
                  onClick={() => {
                    onDevolver?.(p, Math.round(Number(monto) * 100) / 100, metodo);
                    setDevolviendo(null);
                  }}
                >
                  Devolver
                </button>
                <button className="text-slate-400" onClick={() => setDevolviendo(null)}>
                  Cancelar
                </button>
                <span className="w-full text-[10px] text-slate-400">Se descuenta del saldo a favor del cliente. En efectivo sale de la caja abierta.</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Remisión de los pendientes: se pueden cambiar cantidades, quitar partidas o agregar productos */
export function EntregarPendiente({
  pendiente,
  productos,
  saldoFavor,
  onClose,
  onConfirm,
}: {
  pendiente: Pendiente;
  productos: ProductoElegible[];
  saldoFavor: number;
  onClose: () => void;
  onConfirm: (e: EntregaPendiente) => void;
}) {
  const [lines, setLines] = useState<PendienteLinea[]>(pendiente.lines.map((l) => ({ ...l })));
  const [fulfillment, setFulfillment] = useState<EntregaPendiente["fulfillment"]>("Ruta");
  const [notes, setNotes] = useState("");
  const [busca, setBusca] = useState("");
  const stockDe = (sku: string) => productos.find((p) => p.sku === sku)?.stock;
  const resultados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (q.length < 2) return [];
    return productos.filter((p) => `${p.sku} ${p.name}`.toLowerCase().includes(q)).slice(0, 8);
  }, [busca, productos]);
  const validas = lines.filter((l) => l.quantity > 0);
  const costoDe = (sku: string) => productos.find((p) => p.sku === sku)?.cost;
  const bajoCosto = validas.filter((l) => (costoDe(l.sku) ?? 0) > 0 && l.unitPrice <= costoDe(l.sku)!);
  const total = Math.round(validas.reduce((s, l) => s + l.quantity * l.unitPrice, 0) * 100) / 100;
  const aplicado = Math.min(saldoFavor, total);
  const cambiar = (sku: string, cambios: Partial<PendienteLinea>) => setLines((ls) => ls.map((l) => (l.sku === sku ? { ...l, ...cambios } : l)));

  return (
    <>
      <button className="fixed inset-0 z-40 bg-[#102521]/40 backdrop-blur-[2px]" onClick={onClose} aria-label="Cerrar" />
      <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 p-6">
          <div>
            <p className="eyebrow">Entregar pendientes · {pendiente.id}</p>
            <h2 className="mt-1 text-xl font-semibold">{pendiente.client}</h2>
            <p className="mt-1 text-xs text-slate-400">
              Se genera una remisión nueva y su orden de surtido. Puedes cambiar cantidades, quitar partidas o agregar productos.
            </p>
          </div>
          <button className="grid size-8 place-items-center rounded-lg bg-slate-100 text-slate-500" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#fafcfb] text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-3 py-2.5">Producto</th>
                  <th className="px-3 py-2.5">Cantidad</th>
                  <th className="px-3 py-2.5">Precio</th>
                  <th className="px-3 py-2.5 text-right">Importe</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((l) => {
                  const stock = stockDe(l.sku);
                  return (
                    <tr key={l.sku}>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold">{l.name}</p>
                        <p className={`text-[10px] ${stock !== undefined && stock < l.quantity ? "font-semibold text-[#c9664f]" : "text-slate-400"}`}>
                          {l.sku} · existencia {stock ?? "—"}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min={0}
                          value={l.quantity}
                          onChange={(e) => cambiar(l.sku, { quantity: Math.max(0, Number(e.target.value) || 0) })}
                          className="form-input w-20 py-1 text-xs"
                          aria-label={`Cantidad de ${l.sku}`}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={l.unitPrice}
                          onChange={(e) => cambiar(l.sku, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                          className={`form-input w-24 py-1 text-xs ${bajoCosto.includes(l) ? "border-[#c9664f] text-[#c9664f]" : ""}`}
                          aria-label={`Precio de ${l.sku}`}
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">{money(l.quantity * l.unitPrice)}</td>
                      <td className="px-2">
                        <button className="text-slate-300 hover:text-[#c9664f]" onClick={() => setLines((ls) => ls.filter((x) => x.sku !== l.sku))} aria-label={`Quitar ${l.sku}`}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="relative mt-4">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Agregar producto (nombre o SKU)" className="form-input pl-9 text-xs" />
            {resultados.length > 0 && (
              <div className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                {resultados.map((p) => (
                  <button
                    key={p.sku}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-[#f7fbfa]"
                    onClick={() => {
                      setLines((ls) =>
                        ls.some((l) => l.sku === p.sku)
                          ? ls.map((l) => (l.sku === p.sku ? { ...l, quantity: l.quantity + 1 } : l))
                          : [...ls, { sku: p.sku, name: p.name, unit: p.unit, quantity: 1, unitPrice: p.price }],
                      );
                      setBusca("");
                    }}
                  >
                    <span>
                      <strong>{p.name}</strong> <span className="text-slate-400">· {p.sku} · existencia {p.stock}</span>
                    </span>
                    <span className="flex items-center gap-1 text-[var(--marca)]">
                      {money(p.price)} <Plus size={13} />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="form-label">
              Entrega
              <select value={fulfillment} onChange={(e) => setFulfillment(e.target.value as EntregaPendiente["fulfillment"])} className="form-input">
                <option value="Ruta">Ruta</option>
                <option value="Recoge en mostrador">Recoge en mostrador</option>
              </select>
            </label>
            <label className="form-label">
              Notas para almacén
              <input value={notes} onChange={(e) => setNotes(e.target.value)} className="form-input" />
            </label>
          </div>
        </div>
        <div className="border-t border-slate-100 p-6">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500">Total de la remisión</span>
            <strong>{money(total)}</strong>
          </div>
          {aplicado > 0 && (
            <p className="mt-1 text-right text-[11px] text-[#2f6a45]">
              Se aplica {money(aplicado)} de saldo a favor · por cobrar {money(total - aplicado)}
            </p>
          )}
          {bajoCosto.length > 0 && (
            <p className="mt-2 text-[11px] text-[#9a4a35]">
              El precio de {bajoCosto.map((l) => l.sku).join(", ")} queda en o por debajo del costo (con IVA). Debe ser mayor.
            </p>
          )}
          <button className="primary-button mt-4 w-full justify-center" disabled={!validas.length || bajoCosto.length > 0} onClick={() => onConfirm({ lines: validas, fulfillment, notes })}>
            Generar remisión y orden de surtido
          </button>
        </div>
      </aside>
    </>
  );
}
