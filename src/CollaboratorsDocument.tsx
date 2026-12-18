import { useEffect, useState } from "react";
import { Printer, X } from "lucide-react";
import CompanyLogo from "./CompanyLogo";
import { amountInWords, company } from "./QuoteDocument";
import { money, type Collaborator, type PayrollLine, type PayrollRun } from "./CollaboratorsModule";

export default function PayrollPrintView({ run, collaborators, onClose }: { run: PayrollRun; collaborators: Collaborator[]; onClose: () => void }) {
  const total = run.lines.reduce((s, l) => s + l.net, 0);
  const cost = run.lines.reduce((s, l) => s + l.employerCost, 0);
  // Qué se imprime: todos o una persona; resumen (con el costo para la empresa) solo si se pide; 1 o 2 recibos por hoja
  const [quien, setQuien] = useState<string>("todos");
  const [resumen, setResumen] = useState(false);
  const [porHoja, setPorHoja] = useState<1 | 2>(2);
  const lineas = run.lines.filter((l) => quien === "todos" || l.collaboratorId === quien);
  const hojas: PayrollLine[][] = porHoja === 2 ? lineas.reduce<PayrollLine[][]>((acc, l, i) => (i % 2 ? (acc[acc.length - 1].push(l), acc) : [...acc, [l]]), []) : lineas.map((l) => [l]);
  useEffect(() => {
    const titulo = document.title;
    document.title = quien === "todos" ? `Recibos de pago ${run.label}` : `Recibo de pago ${lineas[0]?.name ?? ""} ${run.label}`;
    return () => {
      document.title = titulo;
    };
  }, [quien, run.label, lineas]);
  return (
    <div className="print-overlay fixed inset-0 z-[80] overflow-y-auto bg-[#2b3633]/80 backdrop-blur-sm">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-white/10 bg-[var(--marca-oscuro)] px-6 py-3 text-white">
        <div>
          <p className="text-sm font-semibold">Recibos de pago · {run.label}</p>
          <p className="text-[10px] text-white/50">
            {lineas.length} {lineas.length === 1 ? "recibo" : "recibos"} · {hojas.length + (resumen ? 1 : 0)} {hojas.length + (resumen ? 1 : 0) === 1 ? "hoja" : "hojas"} tamaño carta
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <select value={quien} onChange={(e) => setQuien(e.target.value)} className="h-9 rounded-lg border border-white/15 bg-white/10 px-2 text-white" aria-label="Colaborador">
            <option value="todos" className="text-slate-800">
              Todos ({run.lines.length})
            </option>
            {run.lines.map((l) => (
              <option key={l.collaboratorId} value={l.collaboratorId} className="text-slate-800">
                {l.name}
              </option>
            ))}
          </select>
          <select value={porHoja} onChange={(e) => setPorHoja(Number(e.target.value) as 1 | 2)} className="h-9 rounded-lg border border-white/15 bg-white/10 px-2 text-white" aria-label="Recibos por hoja">
            <option value={2} className="text-slate-800">
              2 recibos por hoja
            </option>
            <option value={1} className="text-slate-800">
              1 recibo por hoja
            </option>
          </select>
          <label className="flex items-center gap-1.5 text-white/80">
            <input type="checkbox" checked={resumen} onChange={(e) => setResumen(e.target.checked)} className="accent-[var(--marca-acento)]" />
            Hoja de resumen (uso interno)
          </label>
        </div>
        <div className="ml-auto flex gap-2">
          <button className="flex min-h-10 items-center gap-2 rounded-xl border border-white/15 px-4 text-xs font-semibold text-white/80 hover:bg-white/10" onClick={onClose}>
            <X size={15} /> Cerrar
          </button>
          <button className="flex min-h-10 items-center gap-2 rounded-xl bg-[var(--marca-acento)] px-4 text-xs font-semibold text-[var(--marca-oscuro)] hover:bg-[#c6f76a]" onClick={() => window.print()}>
            <Printer size={15} /> Imprimir / Guardar PDF
          </button>
        </div>
      </div>
      <div className="space-y-8 py-8">
        {resumen && (
          <article className="print-sheet mx-auto flex flex-col bg-white px-[0.6in] py-[0.55in] text-[#162523] shadow-2xl">
            <Header title="RESUMEN DE PAGOS" subtitle={`${run.label} · ${run.frequency}`} />
            <section className="mt-5 grid grid-cols-3 gap-3 text-[10px]">
              {[
                ["Colaboradores", String(run.lines.length)],
                ["Total neto pagado", money(total)],
                ["Costo para la empresa", money(cost)],
              ].map(([l, v]) => (
                <div key={l} className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[8.5px] font-bold uppercase tracking-[0.14em] text-[var(--marca)]">{l}</p>
                  <p className="mt-1 text-[14px] font-bold">{v}</p>
                </div>
              ))}
            </section>
            <table className="mt-5 w-full border-collapse text-[9.5px]">
              <thead>
                <tr className="bg-[var(--marca-oscuro)] text-left text-[8px] uppercase tracking-wider text-white">
                  <th className="rounded-l-md px-2 py-2">Colaborador</th>
                  <th className="px-2 py-2 text-right">Sueldo</th>
                  <th className="px-2 py-2 text-right">Faltas</th>
                  <th className="px-2 py-2 text-right">Comisión</th>
                  <th className="px-2 py-2 text-right">Bono</th>
                  <th className="px-2 py-2 text-right">Préstamo</th>
                  <th className="px-2 py-2 text-right">Neto</th>
                  <th className="rounded-r-md px-2 py-2 text-right">Costo empresa</th>
                </tr>
              </thead>
              <tbody>
                {run.lines.map((l, i) => (
                  <tr key={l.collaboratorId} className={i % 2 ? "bg-[#f6f8f7]" : ""}>
                    <td className="px-2 py-1.5 font-medium">
                      {l.name}
                      <span className="block text-[8px] text-slate-500">{l.position}</span>
                    </td>
                    <td className="px-2 py-1.5 text-right">{money(l.base)}</td>
                    <td className="px-2 py-1.5 text-right">{l.absenceDiscount ? `−${money(l.absenceDiscount)}` : "—"}</td>
                    <td className="px-2 py-1.5 text-right">{l.commission ? money(l.commission) : "—"}</td>
                    <td className="px-2 py-1.5 text-right">{l.bonus ? money(l.bonus) : "—"}</td>
                    <td className="px-2 py-1.5 text-right">{l.advance ? `−${money(l.advance)}` : "—"}</td>
                    <td className="px-2 py-1.5 text-right font-bold">{money(l.net)}</td>
                    <td className="px-2 py-1.5 text-right">{money(l.employerCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-[9px] text-slate-500">
              Pagado el {run.paidAt} por {run.paidBy} · {run.method}. Control administrativo interno; no es un comprobante fiscal.
            </p>
            <Footer />
          </article>
        )}

        {hojas.map((hoja) =>
          porHoja === 2 ? (
            <article key={hoja[0].collaboratorId} className="print-sheet mx-auto flex flex-col bg-white px-[0.5in] text-[#162523] shadow-2xl">
              {hoja.map((l, i) => (
                <div key={l.collaboratorId} className={`flex h-[5.5in] flex-col py-[0.35in] ${i === 1 ? "border-t border-dashed border-slate-300" : ""}`}>
                  <Recibo run={run} l={l} c={collaborators.find((x) => x.id === l.collaboratorId)} compacto />
                </div>
              ))}
            </article>
          ) : (
            <article key={hoja[0].collaboratorId} className="print-sheet mx-auto flex flex-col bg-white px-[0.6in] py-[0.55in] text-[#162523] shadow-2xl">
              <Recibo run={run} l={hoja[0]} c={collaborators.find((x) => x.id === hoja[0].collaboratorId)} />
              <Footer />
            </article>
          ),
        )}
      </div>
    </div>
  );
}

/** Folio que se imprime: sin el prefijo interno "NOM-" */
const folio = (id: string) => id.replace(/^NOM-/i, "");

/** Recibo de pago interno de un colaborador, con firma de conformidad (no es comprobante fiscal) */
function Recibo({ run, l, c, compacto = false }: { run: PayrollRun; l: PayrollLine; c?: Collaborator; compacto?: boolean }) {
  const perceptions = l.base - l.absenceDiscount + l.commission + l.bonus;
  const gap = compacto ? "mt-3" : "mt-5";
  return (
    <>
      <Header title="RECIBO DE PAGO" subtitle={`${run.label} · Folio ${folio(run.id)}-${(run.lines.findIndex((x) => x.collaboratorId === l.collaboratorId) + 1).toString().padStart(2, "0")}`} compacto={compacto} />
      <section className={`${gap} grid grid-cols-2 gap-4 text-[10px]`}>
        <div className={`rounded-lg border border-slate-200 ${compacto ? "p-2.5" : "p-3.5"}`}>
          <p className="text-[8.5px] font-bold uppercase tracking-[0.16em] text-[var(--marca)]">Colaborador</p>
          <p className="mt-1 text-[12px] font-bold">{l.name}</p>
          <p className="text-slate-500">
            {l.position}
            {c?.area ? ` · ${c.area}` : ""}
          </p>
          {c?.startISO && <p className="text-slate-500">Ingreso {c.startISO}</p>}
        </div>
        <div className={`rounded-lg border border-slate-200 ${compacto ? "p-2.5" : "p-3.5"}`}>
          <p className="text-[8.5px] font-bold uppercase tracking-[0.16em] text-[var(--marca)]">Pago</p>
          <dl className="mt-1 space-y-0.5">
            {[
              ["Periodo", run.label],
              ["Forma de pago", run.method === "Efectivo" || !c?.bank || /efectivo/i.test(c.bank) ? run.method : `Transferencia · ${c.bank}`],
              ["Fecha de pago", run.paidAt],
            ].map(([a, b]) => (
              <div key={a} className="flex justify-between gap-3">
                <dt className="text-slate-500">{a}</dt>
                <dd className="text-right font-semibold">{b}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <section className={`${gap} grid grid-cols-2 gap-4 text-[10px]`}>
        <div>
          <p className="rounded-t-md bg-[var(--marca-oscuro)] px-3 py-1 text-[8.5px] font-bold uppercase tracking-wider text-white">Percepciones</p>
          <table className="w-full">
            <tbody>
              <Row label="Sueldo del periodo" value={l.base} compacto={compacto} />
              {l.absenceDiscount > 0 && <Row label={`Faltas (${l.absences} días)`} value={-l.absenceDiscount} compacto={compacto} />}
              {l.commission > 0 && <Row label={`Comisión sobre ventas (${c?.commissionRate ?? 0} %)`} value={l.commission} compacto={compacto} />}
              {l.bonus > 0 && <Row label="Bono" value={l.bonus} compacto={compacto} />}
              <Row label="Total percepciones" value={perceptions} strong compacto={compacto} />
            </tbody>
          </table>
        </div>
        <div>
          <p className="rounded-t-md bg-[var(--marca-oscuro)] px-3 py-1 text-[8.5px] font-bold uppercase tracking-wider text-white">Descuentos</p>
          <table className="w-full">
            <tbody>
              {l.advance > 0 ? <Row label="Préstamo / adelanto" value={l.advance} compacto={compacto} /> : <Row label="Sin descuentos" value={0} compacto={compacto} />}
              <Row label="Total descuentos" value={l.advance} strong compacto={compacto} />
            </tbody>
          </table>
        </div>
      </section>
      <section className={`${gap} flex items-center justify-between rounded-lg bg-[var(--marca-suave)] px-4 ${compacto ? "py-2" : "py-3"}`}>
        <div>
          <p className="text-[8.5px] font-bold uppercase tracking-[0.16em] text-[var(--marca)]">Neto recibido</p>
          <p className="mt-0.5 text-[9px] text-slate-600">({amountInWords(l.net)})</p>
        </div>
        <p className={`${compacto ? "text-[18px]" : "text-[22px]"} font-bold text-[var(--marca-oscuro)]`}>{money(l.net)}</p>
      </section>
      <p className={`${compacto ? "mt-2" : "mt-4"} text-[8.5px] leading-relaxed text-slate-500`}>
        Recibí de {company.legalName || company.commercialName} la cantidad neta indicada por el periodo señalado, a mi entera conformidad. Comprobante interno de pago; no es un comprobante
        fiscal.
      </p>
      <section className={`mt-auto grid grid-cols-2 gap-14 ${compacto ? "pt-8" : "pt-12"} text-center text-[9.5px]`}>
        <div className="border-t border-slate-400 pt-1.5">
          <p className="font-semibold">{run.paidBy}</p>
          <p className="text-slate-500">Entregó · {company.commercialName}</p>
        </div>
        <div className="border-t border-slate-400 pt-1.5">
          <p className="font-semibold">{l.name}</p>
          <p className="text-slate-500">Firma de conformidad</p>
        </div>
      </section>
    </>
  );
}

function Row({ label, value, strong, compacto }: { label: string; value: number; strong?: boolean; compacto?: boolean }) {
  const py = compacto ? "py-1" : "py-1.5";
  return (
    <tr className={strong ? "border-t border-slate-300 font-bold" : ""}>
      <td className={`px-3 ${py}`}>{label}</td>
      <td className={`px-3 ${py} text-right ${value < 0 ? "text-[#c9664f]" : ""}`}>{money(value)}</td>
    </tr>
  );
}

function Header({ title, subtitle, compacto = false }: { title: string; subtitle: string; compacto?: boolean }) {
  return (
    <>
      <header className="flex items-start justify-between gap-6">
        <div className="flex items-start gap-3">
          <CompanyLogo className={`grid ${compacto ? "size-11" : "size-14"} shrink-0 place-items-center rounded-xl bg-[var(--marca-oscuro)] text-lg font-black text-[var(--marca-acento)]`} />
          <div>
            <p className="text-[18px] font-bold leading-tight">{company.commercialName}</p>
            <p className="mt-0.5 text-[9.5px] text-slate-500">{company.legalName}</p>
            <p className="text-[9.5px] text-slate-500">RFC {company.rfc}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[20px] font-bold tracking-[0.14em] text-[var(--marca)]">{title}</p>
          <p className="text-[10px] font-semibold text-slate-500">{subtitle}</p>
        </div>
      </header>
      <div className={`${compacto ? "mt-3" : "mt-5"} h-[3px] rounded-full bg-[var(--marca)]`} />
    </>
  );
}

function Footer() {
  return (
    <footer className="mt-6 flex justify-between border-t border-slate-200 pt-2 text-[8px] text-slate-400">
      <span>{company.legalName}</span>
      <span>Generado con 99 ERP</span>
    </footer>
  );
}
