// Precio de una partida que se puede cambiar a mano (cotizaciones, punto de venta y ventas sin cobrar).
// Regla: el precio siempre debe ser mayor al costo del producto.
import { useState } from "react";

const money = (value: number) => value.toLocaleString("es-MX", { style: "currency", currency: "MXN" });

export function PrecioEditable({
  value,
  cost,
  onChange,
  listPrice,
  suffix = "c/u",
  disabled = false,
}: {
  value: number;
  /** Costo del producto; si no se conoce, solo se pide que sea mayor a 0 */
  cost?: number;
  onChange: (price: number) => void;
  /** Precio de lista, para mostrar que se cambió y poder regresar a él */
  listPrice?: number;
  suffix?: string;
  disabled?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const cambiado = listPrice !== undefined && Math.abs(listPrice - value) > 0.004;

  const abrir = () => {
    if (disabled) return;
    setText(value.toFixed(2));
    setError("");
    setEditing(true);
  };
  const aceptar = () => {
    const n = Math.round(Number(text.replace(/[$,\s]/g, "")) * 100) / 100;
    if (!Number.isFinite(n) || n <= 0) return setError("Escribe un precio válido.");
    if (cost !== undefined && cost > 0 && n <= cost) return setError("Ese precio queda en o por debajo del costo (con IVA). Debe ser mayor.");
    onChange(n);
    setEditing(false);
  };

  if (!editing)
    return (
      <span className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={abrir}
          disabled={disabled}
          title={disabled ? undefined : "Cambiar precio"}
          className={`rounded px-0.5 ${disabled ? "" : "underline decoration-dotted underline-offset-2 hover:bg-[var(--marca-suave)] hover:text-[var(--marca)]"} ${cambiado ? "font-semibold text-[#b26a00]" : ""}`}
        >
          {money(value)} {suffix}
        </button>
        {cambiado && !disabled && (
          <button type="button" className="text-[9px] text-slate-400 hover:text-[var(--marca)]" title={`Precio de lista: ${money(listPrice!)}`} onClick={() => onChange(listPrice!)}>
            (lista {money(listPrice!)})
          </button>
        )}
      </span>
    );

  return (
    <span className="inline-flex flex-col gap-1">
      <span className="inline-flex items-center gap-1">
        <span className="text-slate-400">$</span>
        <input
          autoFocus
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") aceptar();
            if (e.key === "Escape") setEditing(false);
          }}
          className="w-20 rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-800 outline-none focus:border-[var(--marca)]"
          aria-label="Nuevo precio"
        />
        <button type="button" className="rounded bg-[var(--marca)] px-1.5 py-0.5 text-[10px] font-semibold text-white" onClick={aceptar}>
          OK
        </button>
        <button type="button" className="text-[10px] text-slate-400" onClick={() => setEditing(false)}>
          Cancelar
        </button>
      </span>
      {error && <span className="max-w-[220px] text-[10px] font-medium text-[#c9664f]">{error}</span>}
    </span>
  );
}
