/**
 * Catálogo base de vehículos del mercado mexicano (marca → modelos).
 * Sirve para capturar a qué vehículos le queda una pieza y para buscar por vehículo en refaccionarias.
 * Si falta un modelo, la refaccionaria puede escribirlo a mano ("Otro").
 */
export const VEHICULOS: Record<string, string[]> = {
  Acura: ["ILX", "MDX", "RDX", "TLX"],
  Audi: ["A1", "A3", "A4", "A5", "A6", "Q2", "Q3", "Q5", "Q7", "Q8", "TT"],
  BAIC: ["BJ40", "D20", "X25", "X35", "X55", "X65"],
  BMW: ["Serie 1", "Serie 2", "Serie 3", "Serie 4", "Serie 5", "Serie 7", "X1", "X2", "X3", "X4", "X5", "X6", "Z4"],
  Buick: ["Enclave", "Encore", "Envision", "LaCrosse", "Regal"],
  BYD: ["Dolphin", "Dolphin Mini", "Han", "King", "Seal", "Shark", "Song Plus", "Song Pro", "Tang", "Yuan Plus"],
  Cadillac: ["CTS", "Escalade", "SRX", "XT4", "XT5", "XT6"],
  Changan: ["Alsvin", "CS35 Plus", "CS55 Plus", "Hunter", "UNI-K", "UNI-T"],
  Chevrolet: [
    "Astra", "Avalanche", "Aveo", "Beat", "Blazer", "Camaro", "Captiva", "Cavalier", "Chevy", "Cheyenne", "Colorado", "Corsa",
    "Cruze", "Equinox", "Express", "Groove", "Malibu", "Matiz", "Meriva", "Onix", "Optra", "S10", "Silverado", "Sonic",
    "Spark", "Suburban", "Tahoe", "Tornado", "Tracker", "Trailblazer", "Traverse", "Trax", "Uplander",
  ],
  Chirey: ["Arrizo 8", "Tiggo 2", "Tiggo 4", "Tiggo 7", "Tiggo 8"],
  Chrysler: ["200", "300", "Cirrus", "Pacifica", "PT Cruiser", "Sebring", "Town & Country", "Voyager"],
  Dodge: ["Attitude", "Avenger", "Caliber", "Challenger", "Charger", "Dakota", "Dart", "Durango", "Grand Caravan", "Journey", "Neon", "Nitro", "Stratus", "Verna", "Vision"],
  Fiat: ["500", "Ducato", "Mobi", "Palio", "Pulse", "Strada", "Uno"],
  Ford: [
    "Bronco", "Courier", "EcoSport", "Edge", "Escape", "Expedition", "Explorer", "F-150", "F-250", "F-350", "Fiesta", "Figo",
    "Focus", "Fusion", "Ikon", "Ka", "Lobo", "Maverick", "Mustang", "Ranger", "Ranger Raptor", "Territory", "Transit", "Windstar",
  ],
  Foton: ["Tunland", "View"],
  GMC: ["Acadia", "Canyon", "Sierra", "Terrain", "Yukon"],
  "Great Wall": ["Haval H6", "Haval Jolion", "Poer", "Wingle"],
  Honda: ["Accord", "BR-V", "City", "Civic", "CR-V", "Fit", "HR-V", "Odyssey", "Pilot"],
  Hyundai: ["Accent", "Creta", "Elantra", "Grand i10", "HB20", "Ioniq", "Santa Fe", "Sonata", "Starex", "Tucson"],
  Infiniti: ["Q50", "QX50", "QX60", "QX80"],
  Isuzu: ["D-Max", "ELF"],
  JAC: ["E10X", "Frison T6", "Frison T8", "J7", "Sei2", "Sei3", "Sei4", "Sei7"],
  Jeep: ["Cherokee", "Compass", "Gladiator", "Grand Cherokee", "Liberty", "Patriot", "Renegade", "Wrangler"],
  Kia: ["Forte", "K3", "Niro", "Rio", "Seltos", "Sonet", "Sorento", "Soul", "Sportage"],
  "Land Rover": ["Defender", "Discovery", "Discovery Sport", "Evoque", "Range Rover", "Range Rover Sport"],
  Lincoln: ["Aviator", "Corsair", "MKZ", "Nautilus", "Navigator"],
  Mazda: ["Mazda 2", "Mazda 3", "Mazda 5", "Mazda 6", "BT-50", "CX-3", "CX-30", "CX-5", "CX-50", "CX-7", "CX-9", "CX-90", "MX-5"],
  "Mercedes-Benz": ["Clase A", "Clase B", "Clase C", "Clase E", "Clase G", "Clase S", "GLA", "GLB", "GLC", "GLE", "Sprinter", "Vito"],
  MG: ["MG3", "MG4", "MG5", "MG GT", "HS", "RX5", "ZS"],
  Mini: ["Cooper", "Countryman"],
  Mitsubishi: ["ASX", "Eclipse Cross", "L200", "Lancer", "Mirage", "Montero", "Outlander"],
  Nissan: [
    "Altima", "Frontier", "Kicks", "March", "Maxima", "Murano", "Note", "NP300", "NV200", "NV350 Urvan", "Pathfinder", "Platina",
    "Sentra", "Tiida", "Tsuru", "Urvan", "Versa", "X-Trail", "Xterra",
  ],
  Omoda: ["C5", "O5"],
  Peugeot: ["206", "207", "208", "301", "308", "2008", "3008", "5008", "Expert", "Manager", "Partner", "Rifter"],
  RAM: ["700", "1200", "1500", "2500", "4000", "ProMaster"],
  Renault: ["Captur", "Clio", "Duster", "Kangoo", "Kardian", "Koleos", "Kwid", "Logan", "Megane", "Oroch", "Sandero", "Scala", "Stepway", "Trafic"],
  Seat: ["Arona", "Ateca", "Córdoba", "Ibiza", "León", "Tarraco", "Toledo"],
  Subaru: ["Crosstrek", "Forester", "Impreza", "Outback", "XV"],
  Suzuki: ["Ciaz", "Ertiga", "Grand Vitara", "Ignis", "Jimny", "S-Cross", "Swift", "Vitara"],
  Tesla: ["Model 3", "Model Y"],
  Toyota: ["Avanza", "Camry", "C-HR", "Corolla", "Corolla Cross", "Hiace", "Highlander", "Hilux", "Prius", "Raize", "RAV4", "Sequoia", "Sienna", "Tacoma", "Tundra", "Yaris"],
  Volkswagen: [
    "Amarok", "Bora", "Caddy", "Combi", "CrossFox", "Crafter", "Derby", "Gol", "Golf", "Jetta", "Lupo", "Nivus", "Passat",
    "Pointer", "Polo", "Saveiro", "Sedán (Vocho)", "Sharan", "T-Cross", "Taos", "Teramont", "Tiguan", "Touareg", "Transporter", "Vento", "Virtus",
  ],
  Volvo: ["S60", "XC40", "XC60", "XC90"],
};

export const MARCAS_VEHICULO = Object.keys(VEHICULOS);

/** Años que se pueden elegir (del más nuevo al más viejo) */
export const ANIOS_VEHICULO: number[] = (() => {
  const hasta = new Date().getFullYear() + 1;
  const lista: number[] = [];
  for (let a = hasta; a >= 1970; a--) lista.push(a);
  return lista;
})();
