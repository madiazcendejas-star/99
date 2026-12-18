// Asistente de arranque: lo que una empresa nueva hace en sus primeros días para operar en 99 ERP.
// Cada paso se marca solo cuando el dato ya existe (productos cargados, equipo dado de alta…).
import { Check, ChevronRight, Rocket, X } from "lucide-react";

export type PasoArranque = {
  id: string;
  titulo: string;
  detalle: string;
  listo: boolean;
  accion: string;
  opcional?: boolean;
  ir: () => void;
};

export default function Arranque({ pasos, onOcultar }: { pasos: PasoArranque[]; onOcultar: () => void }) {
  const obligatorios = pasos.filter((p) => !p.opcional);
  const hechos = obligatorios.filter((p) => p.listo).length;
  const pct = obligatorios.length ? Math.round((hechos / obligatorios.length) * 100) : 100;
  const siguiente = pasos.find((p) => !p.listo && !p.opcional);
  return (
    <section className="panel mb-6 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 bg-[#f7fbf9] p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--marca-oscuro)] text-[var(--marca-acento)]">
            <Rocket size={18} />
          </span>
          <div>
            <p className="eyebrow">Primeros pasos</p>
            <h2 className="panel-title">{siguiente ? "Deja lista tu empresa para operar" : "¡Tu empresa ya está lista!"}</h2>
            <p className="mt-1 text-xs text-slate-500">
              {hechos} de {obligatorios.length} pasos · {siguiente ? `Sigue: ${siguiente.titulo.toLowerCase()}` : "Puedes ocultar esta guía."}
            </p>
          </div>
        </div>
        <button className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-slate-600" onClick={onOcultar}>
          <X size={13} /> Ocultar guía
        </button>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
          <div className="h-full rounded-full bg-[var(--marca)] transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ol className="divide-y divide-slate-100">
        {pasos.map((p, i) => (
          <li key={p.id}>
            <button className="group flex w-full items-center gap-4 px-5 py-3.5 text-left hover:bg-[#fafcfb]" onClick={p.ir}>
              <span
                className={`grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                  p.listo ? "bg-[var(--marca)] text-white" : p === siguiente ? "border-2 border-[var(--marca)] text-[var(--marca)]" : "border border-slate-300 text-slate-400"
                }`}
              >
                {p.listo ? <Check size={14} /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-semibold ${p.listo ? "text-slate-400 line-through" : ""}`}>
                  {p.titulo}
                  {p.opcional && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500 no-underline">Si haces entregas</span>}
                </span>
                <span className="mt-0.5 block text-xs text-slate-400">{p.detalle}</span>
              </span>
              {!p.listo && <span className="hidden text-[11px] font-semibold text-[var(--marca)] sm:inline">{p.accion}</span>}
              <ChevronRight size={16} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[var(--marca)]" />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
