// Registro de empresas nuevas en la plataforma 99 ERP: cuenta (correo y contraseña) + datos del negocio.
// La empresa se crea en la base con registrar_empresa (14 días de prueba, la persona queda como Administrador).
import { useState } from "react";
import { Building2, Eye, EyeOff, LogOut, MessageCircle } from "lucide-react";
import { SITIO_99, WHATSAPP_99 } from "./entorno";

export type DatosRegistro = {
  negocio: string;
  nombre: string;
  telefono: string;
  ciudad: string;
  giro: string;
  sucursales: string;
};
export const GIROS = ["Ferretería", "Materiales para construcción", "Plomería e hidráulica", "Material eléctrico", "Pinturas", "Refaccionaria (autopartes)", "Otro"];
const LLAVE = "99erp.registro.pendiente";

/** Datos del negocio que se capturaron al crear la cuenta, mientras la persona confirma su correo */
export const registroPendiente = {
  guardar: (correo: string, d: DatosRegistro) => {
    try {
      localStorage.setItem(LLAVE, JSON.stringify({ correo: correo.trim().toLowerCase(), ...d }));
    } catch {
      /* sin almacenamiento: se pedirán otra vez al entrar */
    }
  },
  leer: (correo: string): DatosRegistro | null => {
    try {
      const d = JSON.parse(localStorage.getItem(LLAVE) ?? "null");
      return d && d.correo === correo.trim().toLowerCase() ? d : null;
    } catch {
      return null;
    }
  },
  borrar: () => {
    try {
      localStorage.removeItem(LLAVE);
    } catch {
      /* nada */
    }
  },
};

export const linkWhatsApp99 = (texto: string) => (WHATSAPP_99 ? `https://wa.me/${WHATSAPP_99}?text=${encodeURIComponent(texto)}` : "");

function Marco({ children, pie }: { children: React.ReactNode; pie?: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f7f6] p-4 py-10">
      <div className="w-full max-w-[480px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-[var(--marca-oscuro)] text-lg font-black text-[var(--marca-acento)]">99</span>
          <h1 className="mt-3 text-xl font-semibold text-[#162523]">99 ERP</h1>
          <p className="text-xs text-slate-400">El sistema para ferreterías y materiales</p>
        </div>
        <div className="panel p-7">{children}</div>
        {pie}
      </div>
    </div>
  );
}

function CamposNegocio({ d, set }: { d: DatosRegistro; set: (c: Partial<DatosRegistro>) => void }) {
  return (
    <>
      <label className="form-label">
        Nombre de tu negocio
        <input required value={d.negocio} onChange={(e) => set({ negocio: e.target.value })} className="form-input" placeholder="Ferretería San José" autoComplete="organization" />
      </label>
      <label className="form-label">
        Tu nombre
        <input required value={d.nombre} onChange={(e) => set({ nombre: e.target.value })} className="form-input" autoComplete="name" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="form-label">
          WhatsApp
          <input required value={d.telefono} onChange={(e) => set({ telefono: e.target.value })} className="form-input" placeholder="55 1234 5678" inputMode="tel" autoComplete="tel" />
        </label>
        <label className="form-label">
          Ciudad
          <input required value={d.ciudad} onChange={(e) => set({ ciudad: e.target.value })} className="form-input" autoComplete="address-level2" />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="form-label">
          Giro
          <select value={d.giro} onChange={(e) => set({ giro: e.target.value })} className="form-input">
            {GIROS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="form-label">
          Sucursales
          <select value={d.sucursales} onChange={(e) => set({ sucursales: e.target.value })} className="form-input">
            {["1", "2 a 3", "4 o más"].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}

/** Giro que viene en la dirección (?giro=ferreteria), desde la página de cada giro del sitio */
const GIRO_URL: Record<string, string> = {
  ferreteria: "Ferretería",
  ferreterias: "Ferretería",
  materiales: "Materiales para construcción",
  plomeria: "Plomería e hidráulica",
  electrico: "Material eléctrico",
  pinturas: "Pinturas",
  refaccionaria: "Refaccionaria (autopartes)",
  refaccionarias: "Refaccionaria (autopartes)",
  refacciones: "Refaccionaria (autopartes)",
  autopartes: "Refaccionaria (autopartes)",
};
export function giroDeUrl(): string {
  if (typeof location === "undefined") return GIROS[0];
  const g = (new URLSearchParams(location.search).get("giro") ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return GIRO_URL[g] ?? GIROS[0];
}
const vacio: DatosRegistro = { negocio: "", nombre: "", telefono: "", ciudad: "", giro: giroDeUrl(), sucursales: "1" };
const legales = (
  <>
    Acepto los{" "}
    {SITIO_99 ? (
      <a href={`${SITIO_99}/terminos`} target="_blank" rel="noreferrer" className="font-semibold text-[var(--marca)]">
        términos del servicio
      </a>
    ) : (
      "términos del servicio"
    )}{" "}
    y el{" "}
    {SITIO_99 ? (
      <a href={`${SITIO_99}/privacidad`} target="_blank" rel="noreferrer" className="font-semibold text-[var(--marca)]">
        aviso de privacidad
      </a>
    ) : (
      "aviso de privacidad"
    )}
    .
  </>
);

/** Crear cuenta + negocio (antes de iniciar sesión) */
export function RegistroCuenta({
  onRegistrar,
  onEntrar,
}: {
  onRegistrar: (correo: string, contrasena: string, d: DatosRegistro) => Promise<{ ok: boolean; mensaje: string }>;
  onEntrar: () => void;
}) {
  const [d, setD] = useState<DatosRegistro>(vacio);
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [confirma, setConfirma] = useState("");
  const [ver, setVer] = useState(false);
  const [acepto, setAcepto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState("");
  const set = (c: Partial<DatosRegistro>) => setD((x) => ({ ...x, ...c }));
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (contrasena.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    if (contrasena !== confirma) return setError("Las contraseñas no coinciden.");
    if (!acepto) return setError("Para continuar acepta los términos y el aviso de privacidad.");
    setOcupado(true);
    const r = await onRegistrar(correo, contrasena, d);
    setOcupado(false);
    if (r.ok) setListo(r.mensaje);
    else setError(r.mensaje);
  };
  if (listo)
    return (
      <Marco>
        <p className="text-sm font-semibold text-[#162523]">Revisa tu correo</p>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">{listo}</p>
        <button className="primary-button mt-5 w-full justify-center" onClick={onEntrar}>
          Ya lo confirmé: entrar
        </button>
      </Marco>
    );
  return (
    <Marco
      pie={
        <p className="mt-4 text-center text-[11px] text-slate-500">
          ¿Ya tienes cuenta?{" "}
          <button className="font-semibold text-[var(--marca)]" onClick={onEntrar}>
            Entra aquí
          </button>
        </p>
      }
    >
      <p className="text-sm font-semibold text-[#162523]">Prueba 99 ERP gratis por 14 días</p>
      <p className="mt-1 text-xs text-slate-500">Sin tarjeta. Al terminar la prueba decides si sigues; tus datos no se borran.</p>
      <form onSubmit={enviar} className="mt-5 space-y-4">
        <CamposNegocio d={d} set={set} />
        <label className="form-label">
          Correo
          <input type="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} className="form-input" autoComplete="username" placeholder="tu@negocio.mx" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="form-label">
            Contraseña
            <div className="relative">
              <input type={ver ? "text" : "password"} required value={contrasena} onChange={(e) => setContrasena(e.target.value)} className="form-input pr-10" autoComplete="new-password" />
              <button type="button" aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setVer(!ver)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                {ver ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
          <label className="form-label">
            Confírmala
            <input type={ver ? "text" : "password"} required value={confirma} onChange={(e) => setConfirma(e.target.value)} className="form-input" autoComplete="new-password" />
          </label>
        </div>
        <label className="flex items-start gap-2 text-[11px] text-slate-500">
          <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} className="mt-0.5 accent-[var(--marca)]" />
          <span>{legales}</span>
        </label>
        <p className="min-h-4 text-[11px] font-semibold text-[#c9664f]">{error}</p>
        <button type="submit" disabled={ocupado} className="primary-button w-full justify-center disabled:opacity-50">
          {ocupado ? "Creando tu cuenta…" : "Crear mi cuenta gratis"}
        </button>
      </form>
    </Marco>
  );
}

/** Ya tiene sesión pero ninguna empresa: crea la suya (o espera a que su administrador lo registre) */
export function CrearEmpresa({
  correo,
  inicial,
  onCrear,
  onSalir,
}: {
  correo: string;
  inicial?: DatosRegistro | null;
  onCrear: (d: DatosRegistro) => Promise<string | null>;
  onSalir: () => void;
}) {
  const [d, setD] = useState<DatosRegistro>(inicial ?? vacio);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const set = (c: Partial<DatosRegistro>) => setD((x) => ({ ...x, ...c }));
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    setError("");
    const m = await onCrear(d);
    setOcupado(false);
    if (m) setError(m);
  };
  const ayuda = linkWhatsApp99(`Hola, necesito ayuda para entrar a 99 ERP con el correo ${correo}`);
  return (
    <Marco
      pie={
        <div className="mt-4 flex items-center justify-center gap-4 text-[11px] text-slate-500">
          {ayuda && (
            <a href={ayuda} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[var(--marca)]">
              <MessageCircle size={13} /> Pedir ayuda
            </a>
          )}
          <button className="inline-flex items-center gap-1 font-semibold text-slate-500" onClick={onSalir}>
            <LogOut size={13} /> Salir
          </button>
        </div>
      }
    >
      <p className="flex items-center gap-2 text-sm font-semibold text-[#162523]">
        <Building2 size={16} className="text-[var(--marca)]" /> Crea tu empresa
      </p>
      <p className="mt-1 text-xs text-slate-500">
        Entraste como <strong>{correo}</strong>. Si trabajas en un negocio que ya usa 99 ERP, no crees otra empresa: pide a tu administrador que te registre con este correo en Colaboradores.
      </p>
      <form onSubmit={enviar} className="mt-5 space-y-4">
        <CamposNegocio d={d} set={set} />
        <p className="min-h-4 text-[11px] font-semibold text-[#c9664f]">{error}</p>
        <button type="submit" disabled={ocupado} className="primary-button w-full justify-center disabled:opacity-50">
          {ocupado ? "Creando tu empresa…" : "Crear mi empresa y empezar la prueba"}
        </button>
      </form>
    </Marco>
  );
}

export type Suscripcion = {
  plan: string;
  activa: boolean;
  prueba_hasta: string | null;
  dias_restantes: number | null;
  vigente: boolean;
  motivo: string | null;
  origen: string;
  es_dueno: boolean;
};
export const nombrePlan: Record<string, string> = {
  prueba: "Prueba gratis",
  plan99: "Plan 99",
  basico: "Básico",
  profesional: "Profesional",
  empresarial: "Empresarial",
  piloto: "Piloto",
  cortesia: "Cortesía",
};

/** Franja de aviso: días de prueba o cuenta sin vigencia (consulta sí, cambios no) */
export function AvisoSuscripcion({ s, esAdmin, onActivar }: { s: Suscripcion | null; esAdmin: boolean; onActivar: () => void }) {
  if (!s) return null;
  const activar = true;
  if (!s.vigente)
    return (
      <div className="relative z-[60] bg-[#9a4a35] px-4 py-2 text-center text-[11px] font-medium text-white">
        <strong>{s.motivo || "Tu cuenta no está vigente"}.</strong> Puedes consultar y exportar tu información, pero no registrar ventas ni cambios.{" "}
        {esAdmin && activar ? (
          <button onClick={onActivar} className="font-semibold underline">
            Activar mi plan
          </button>
        ) : (
          !esAdmin && "Avisa al administrador."
        )}
      </div>
    );
  if (s.plan === "prueba" && s.dias_restantes !== null)
    return (
      <div className={`relative z-[60] px-4 py-1.5 text-center text-[11px] font-medium ${s.dias_restantes <= 3 ? "bg-[#fff0d6] text-[#8a651e]" : "bg-[#eef7f2] text-[#2f6a45]"}`}>
        Prueba gratis: {s.dias_restantes === 0 ? "termina hoy" : `te ${s.dias_restantes === 1 ? "queda 1 día" : `quedan ${s.dias_restantes} días`}`}.{" "}
        {esAdmin && activar && (
          <button onClick={onActivar} className="font-semibold underline">
            Activar mi plan
          </button>
        )}
      </div>
    );
  return null;
}

/** Después del enlace de "olvidé mi contraseña": crea la nueva */
export function NuevaContrasena({ correo, aviso, onGuardar }: { correo: string; aviso?: string; onGuardar: (pw: string) => Promise<string | null> }) {
  const [pw, setPw] = useState("");
  const [otra, setOtra] = useState("");
  const [ver, setVer] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  return (
    <Marco>
      <p className="text-sm font-semibold text-[#162523]">Crea tu contraseña nueva</p>
      {correo && <p className="mt-1 text-xs text-slate-500">Para {correo}</p>}
      {aviso && <p className="mt-3 rounded-xl bg-[#fff6df] px-3 py-2.5 text-[11px] text-[#8a651e]">{aviso}</p>}
      <form
        className="mt-5 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          if (pw.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
          if (pw !== otra) return setError("Las contraseñas no coinciden.");
          setOcupado(true);
          const m = await onGuardar(pw);
          setOcupado(false);
          if (m) setError(m);
        }}
      >
        <label className="form-label">
          Contraseña nueva
          <div className="relative">
            <input type={ver ? "text" : "password"} required value={pw} onChange={(e) => setPw(e.target.value)} className="form-input pr-10" autoComplete="new-password" />
            <button type="button" aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setVer(!ver)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
              {ver ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>
        <label className="form-label">
          Confírmala
          <input type={ver ? "text" : "password"} required value={otra} onChange={(e) => setOtra(e.target.value)} className="form-input" autoComplete="new-password" />
        </label>
        <p className="min-h-4 text-[11px] font-semibold text-[#c9664f]">{error}</p>
        <button type="submit" disabled={ocupado} className="primary-button w-full justify-center disabled:opacity-50">
          {ocupado ? "Guardando…" : "Guardar y entrar"}
        </button>
      </form>
    </Marco>
  );
}

/** Desde el perfil: cambiar la propia contraseña confirmando la actual */
export function CambiarMiContrasena({ correo, onClose, onGuardar }: { correo: string; onClose: () => void; onGuardar: (actual: string, nueva: string) => Promise<string | null> }) {
  const [actual, setActual] = useState("");
  const [pw, setPw] = useState("");
  const [otra, setOtra] = useState("");
  const [ver, setVer] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-[#102521]/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <form
        className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          if (pw.length < 8) return setError("La contraseña nueva debe tener al menos 8 caracteres.");
          if (pw !== otra) return setError("Las contraseñas nuevas no coinciden.");
          if (pw === actual) return setError("La contraseña nueva debe ser distinta de la actual.");
          setOcupado(true);
          const m = await onGuardar(actual, pw);
          setOcupado(false);
          if (m) setError(m);
        }}
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm font-semibold">Cambiar mi contraseña</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{correo}</p>
          </div>
          <button type="button" className="grid size-8 place-items-center rounded-lg bg-slate-100 text-slate-500" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </div>
        <div className="mt-5 space-y-3">
          <label className="form-label">
            Contraseña actual
            <input type={ver ? "text" : "password"} required value={actual} onChange={(e) => setActual(e.target.value)} className="form-input" autoComplete="current-password" />
          </label>
          <label className="form-label">
            Contraseña nueva
            <div className="relative">
              <input type={ver ? "text" : "password"} required value={pw} onChange={(e) => setPw(e.target.value)} className="form-input pr-10" autoComplete="new-password" />
              <button type="button" aria-label={ver ? "Ocultar contraseñas" : "Mostrar contraseñas"} onClick={() => setVer(!ver)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                {ver ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
          <label className="form-label">
            Confirma la nueva
            <input type={ver ? "text" : "password"} required value={otra} onChange={(e) => setOtra(e.target.value)} className="form-input" autoComplete="new-password" />
          </label>
        </div>
        <p className="mt-2 min-h-4 text-[11px] font-semibold text-[#c9664f]">{error}</p>
        <button type="submit" disabled={ocupado} className="primary-button mt-2 w-full justify-center disabled:opacity-50">
          {ocupado ? "Guardando…" : "Guardar contraseña"}
        </button>
        <p className="mt-3 text-center text-[10px] text-slate-400">¿No recuerdas la actual? Pide a tu administrador que te asigne una nueva.</p>
      </form>
    </div>
  );
}
