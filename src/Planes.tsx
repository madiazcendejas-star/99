import { useState } from "react";
import { X } from "lucide-react";
import { linkWhatsApp99 } from "./Registro";

// Cobro de planes con enlaces de pago de Stripe (Payment Links).
// Las direcciones de los enlaces son públicas por diseño: no son claves.
// Mientras un enlace esté vacío, ese plan se activa por WhatsApp.
export const ENLACES_PAGO: Record<PlanId, { mensual: string; anual: string }> = {
  plan99: { mensual: "https://buy.stripe.com/14A28raEgc3v2DI8cP0kE00", anual: "https://buy.stripe.com/bJe7sL7s45F7a6a1Or0kE01" },
  basico: { mensual: "https://buy.stripe.com/4gMcN5fYAffH7Y29gT0kE02", anual: "https://buy.stripe.com/7sY6oH13G3wZcei3Wz0kE03" },
  profesional: { mensual: "https://buy.stripe.com/28EaEX7s47Nf6TY1Or0kE04", anual: "https://buy.stripe.com/4gM3cv8w85F7guybp10kE05" },
  empresarial: { mensual: "https://buy.stripe.com/9B6dR9eUw3wZ5PUbp10kE06", anual: "https://buy.stripe.com/00wdR9h2E4B3dim2Sv0kE07" },
};
/** Portal de Stripe donde el cliente cambia de plan, de tarjeta o cancela */
export const PORTAL_CLIENTE = "https://billing.stripe.com/p/login/14A28raEgc3v2DI8cP0kE00";

/** Enlace al portal de Stripe con el correo ya escrito */
export function enlacePortal(correo: string) {
  if (!PORTAL_CLIENTE) return "";
  const u = new URL(PORTAL_CLIENTE);
  if (correo) u.searchParams.set("prefilled_email", correo);
  return u.toString();
}

type PlanId = "plan99" | "basico" | "profesional" | "empresarial";
const PLANES: { id: PlanId; nombre: string; precio: number; ivaIncluido?: boolean; quien: string; incluye: string[]; destacado?: boolean }[] = [
  { id: "plan99", nombre: "Plan 99", precio: 99, ivaIncluido: true, quien: "1 usuario", incluye: ["Punto de venta y caja", "Inventario y kardex", "Clientes y reportes básicos"] },
  { id: "basico", nombre: "Básico", precio: 349, quien: "1 sucursal · 3 usuarios", incluye: ["Todo lo del Plan 99", "Cotizaciones y listas de precio", "Compras y proveedores"] },
  {
    id: "profesional",
    nombre: "Profesional",
    precio: 790,
    quien: "2 sucursales · 8 usuarios",
    incluye: ["Todo lo del Básico", "Surtido con firma y rutas", "Planeación, bancos, autorizaciones y chat"],
    destacado: true,
  },
  { id: "empresarial", nombre: "Empresarial", precio: 1490, quien: "3+ sucursales · 20 usuarios", incluye: ["Todo lo del Profesional", "Soporte prioritario", "Migración de datos incluida"] },
];

const pesos = (n: number) => `$${n.toLocaleString("es-MX", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Agrega al enlace de Stripe el correo del cliente y su empresa, para reconocer el pago */
export function enlaceConDatos(url: string, correo: string, empresaId: string) {
  const u = new URL(url);
  if (correo) u.searchParams.set("prefilled_email", correo);
  if (/^[A-Za-z0-9_-]{1,200}$/.test(empresaId)) u.searchParams.set("client_reference_id", empresaId);
  return u.toString();
}

export function ElegirPlan({ empresa, empresaId, correo, onClose }: { empresa: string; empresaId: string; correo: string; onClose: () => void }) {
  const [periodo, setPeriodo] = useState<"mensual" | "anual">("mensual");
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-4" role="dialog" aria-modal="true" aria-label="Elige tu plan">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-6">
          <div>
            <h2 className="text-2xl font-semibold tracking-[-0.03em]">Elige tu plan</h2>
            <p className="mt-1 text-sm text-slate-500">Precios en pesos. El Plan 99 incluye IVA; los demás, más IVA. Cancela cuando quieras; tus datos se quedan.</p>
          </div>
          <button className="grid size-10 place-items-center rounded-xl bg-slate-100 text-slate-500" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-6">
          <div className="mb-5 inline-flex rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="radiogroup" aria-label="Forma de pago">
            {(["mensual", "anual"] as const).map((p) => (
              <button
                key={p}
                role="radio"
                aria-checked={periodo === p}
                onClick={() => setPeriodo(p)}
                className={`rounded-lg px-4 py-2 ${periodo === p ? "bg-white shadow-sm" : "text-slate-500"}`}
              >
                {p === "mensual" ? "Mensual" : "Anual · 2 meses gratis"}
              </button>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {PLANES.map((pl) => {
              const base = periodo === "mensual" ? pl.precio : pl.precio * 10;
              const enlace = ENLACES_PAGO[pl.id][periodo];
              const whats = linkWhatsApp99(`Hola, quiero activar el plan ${pl.nombre} (${periodo}) de 99 ERP para ${empresa}`);
              const destino = enlace ? enlaceConDatos(enlace, correo, empresaId) : whats;
              return (
                <div key={pl.id} className={`flex flex-col rounded-2xl border p-5 ${pl.destacado ? "border-[var(--marca)] ring-2 ring-[var(--marca)]/15" : "border-slate-200"}`}>
                  <p className="font-semibold">{pl.nombre}</p>
                  <p className="mt-2 text-3xl font-bold tracking-[-0.03em]">
                    {pesos(base)}
                    <span className="ml-1 text-sm font-medium text-slate-400">{periodo === "mensual" ? "/mes" : "/año"}{pl.ivaIncluido ? "" : " + IVA"}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-400">{pl.ivaIncluido ? "IVA incluido" : `Total con IVA: ${pesos(Math.round(base * 116) / 100)}`}</p>
                  <p className="mt-3 text-sm font-semibold text-slate-600">{pl.quien}</p>
                  <ul className="mt-2 flex-1 space-y-1.5 text-sm text-slate-500">
                    {pl.incluye.map((i) => (
                      <li key={i}>• {i}</li>
                    ))}
                  </ul>
                  {destino ? (
                    <a
                      href={destino}
                      target="_blank"
                      rel="noreferrer"
                      className={`mt-4 ${pl.destacado ? "primary-button" : "secondary-button flex items-center justify-center"} w-full`}
                    >
                      {enlace ? "Pagar con tarjeta" : "Activar por WhatsApp"}
                    </a>
                  ) : (
                    <p className="mt-4 text-xs text-slate-400">Escríbenos para activarlo.</p>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-5 grid gap-3 text-sm text-slate-500 md:grid-cols-2">
            <p className="rounded-xl bg-[var(--marca-suave)] p-4">
              <strong className="text-slate-700">¿Eres negocio fundador?</strong> Escribe tu código en la pantalla de pago y se aplica tu 50% para siempre, también si después subes de plan.
            </p>
            <p className="rounded-xl bg-slate-50 p-4">
              Pagas en la página segura de Stripe. Al recibir tu pago activamos tu plan, normalmente en minutos y siempre antes de 24 horas.
              {PORTAL_CLIENTE && (
                <>
                  {" "}¿Ya pagaste?{" "}
                  <a className="font-semibold text-[var(--marca)] underline" href={enlacePortal(correo)} target="_blank" rel="noreferrer">
                    Administra tu suscripción
                  </a>
                  .
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
