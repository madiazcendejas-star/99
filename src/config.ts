// Configuración de la empresa y políticas del negocio.
// App guarda el estado y llama a applyConfig en cada render; módulos y documentos leen
// `company` y `policies` (igual que staff.ts), así cada empresa define sus propias reglas.

export type CompanyConfig = {
  commercialName: string;
  legalName: string;
  rfc: string;
  taxRegime: string;
  phone: string;
  email: string;
  website: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  branch: string;
  warehouse: string;
  /** Logotipo como data URL (vacío = iniciales) */
  logo: string;
  /** Color de la interfaz (hex). Vacío = verde de 99 ERP */
  colorMarca?: string;
  /** Giro del negocio: activa funciones propias ("refaccionaria"). Vacío = ferretería / materiales */
  giro?: string;
};

export type PriceList = { id: string; name: string };

export type ModoFirma = "autografo" | "nombre" | "cualquiera";
export const MODOS_FIRMA: { id: ModoFirma; nombre: string; detalle: string }[] = [
  { id: "autografo", nombre: "Firma autógrafa", detalle: "Se dibuja con el dedo o el mouse" },
  { id: "nombre", nombre: "Escribiendo el nombre", detalle: "Se escribe el nombre completo; más rápido en computadora" },
  { id: "cualquiera", nombre: "Que elija quien firma", detalle: "Cada vez puede dibujar o escribir" },
];

export type Policies = {
  /** Listas de precios (la primera, "publico", es el precio de mostrador) */
  priceLists: PriceList[];
  /** Minutos sin uso antes de pedir el PIN otra vez (0 = nunca) */
  lockMinutes: number;
  /** Apartados */
  layawayMinPct: number;
  layawayDays: number;
  layawayExtensionDays: number;
  /** Pedidos especiales */
  specialDepositPct: number;
  specialPickupDays: number;
  /** Devoluciones */
  returnDays: number;
  returnAuthLimit: number;
  /** Kits */
  kitDiscountPct: number;
  kitMinMarginPct: number;
  /** Cotizaciones */
  quoteValidityDays: number;
  /** Cómo se firman el surtido (picking) y la recepción: dibujando la firma, escribiendo el nombre o lo que elija quien firma */
  modoFirma?: ModoFirma;
  /** Mostrar subtotal e IVA por separado en cotizaciones, notas y devoluciones (si no, solo "Total con IVA incluido") */
  taxBreakdown?: boolean;
  /** Rutas: ubicación del almacén (de donde salen las camionetas) */
  warehouseLocation?: { lat: number; lng: number };
  /** Rutas: precio por litro de combustible */
  fuelPrices?: Partial<Record<Fuel, number>>;
  /** Rutas: camionetas de reparto */
  vehicles?: Vehicle[];
  /** Rutas: clave de Google Maps de la empresa (restringida a su dominio) */
  googleMapsKey?: string;
  /** Se ocultó la guía de primeros pasos en Inicio */
  arranqueOculto?: boolean;
};

export type Fuel = "Magna" | "Premium" | "Diésel";
export type Vehicle = { id: string; name: string; plate: string; kmPerLiter: number; fuel: Fuel; active: boolean };

export const initialCompany: CompanyConfig = {
  commercialName: "Ferretería Demo",
  legalName: "Ferretería Demo, S.A. de C.V.",
  rfc: "FDE180624KQ2",
  taxRegime: "601 · General de Ley Personas Morales",
  phone: "55 4182 9050",
  email: "operaciones@ferreteriademo.mx",
  website: "ferreteriademo.mx",
  street: "Av. Central 145, Col. Industrial",
  city: "Ciudad de México",
  state: "CDMX",
  postalCode: "02300",
  branch: "Sucursal principal",
  warehouse: "Almacén principal",
  logo: "",
};

export const initialPolicies: Policies = {
  priceLists: [
    { id: "publico", name: "Público" },
    { id: "mayoreo", name: "Mayoreo" },
    { id: "plomero", name: "Plomero" },
    { id: "distribuidor", name: "Distribuidor" },
  ],
  lockMinutes: 10,
  layawayMinPct: 20,
  layawayDays: 30,
  layawayExtensionDays: 15,
  specialDepositPct: 50,
  specialPickupDays: 7,
  returnDays: 30,
  returnAuthLimit: 5000,
  kitDiscountPct: 5,
  kitMinMarginPct: 20,
  quoteValidityDays: 7,
  taxBreakdown: false,
};

export const fullAddress = (c: CompanyConfig) => [c.street, c.city, c.postalCode && `C.P. ${c.postalCode}`].filter(Boolean).join(", ");

/** Datos vivos de la empresa (los documentos leen `company.address` ya armado) */
export const company: CompanyConfig & { address: string } = { ...initialCompany, address: fullAddress(initialCompany) };
/** Políticas vivas del negocio */
export const policies: Policies = { ...initialPolicies };

export function applyConfig(c: CompanyConfig, p: Policies) {
  Object.assign(company, c, { address: fullAddress(c) });
  Object.assign(policies, p);
}

/** Giros con funciones propias */
export const GIROS_APP: { id: string; nombre: string; detalle: string }[] = [
  { id: "", nombre: "Ferretería y materiales", detalle: "Inventario, ventas, cotizaciones, rutas y pedidos especiales" },
  { id: "refaccionaria", nombre: "Refaccionaria (autopartes)", detalle: "Además: vehículos por pieza, buscador por vehículo, números equivalentes y garantías" },
];
/** Giro guardado a partir del giro que eligió al registrarse */
export const giroDeRegistro = (texto?: string) => (/refacci|autopart/i.test(texto ?? "") ? "refaccionaria" : "");
export const esRefaccionaria = () => company.giro === "refaccionaria";

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "99";
