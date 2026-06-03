// Parser del reporte PDF de Modash (perfil de creator) -> data estructurada.
//
// El PDF trae tablas "X Likers Followers" con filas tipo:
//   Chile 1,438 / 77.70% 258,517 / 85.74%
// Tomamos SIEMPRE el % de la columna Followers (= "a quién llega"), que es el
// último grupo "n / pct%" de la fila. Si la fila termina en "-", el dato de
// followers no está y se omite.
//
// También extrae header: handle, nombre, seguidores, engagement rate, avg likes.

export type Slice = { name: string; weight: number };
export type ParsedReport = {
  handle: string | null;
  name: string | null;
  followers: number | null;
  engagementRate: number | null;
  avgLikes: number | null;
  genders: Slice[];
  ages: Slice[];
  countries: Slice[];
  cities: Slice[];
  languages: Slice[];
  interests: Slice[];
  brands: Slice[];
};

const COUNTRY_ES: Record<string, string> = {
  "United States": "Estados Unidos",
  Mexico: "México",
  Peru: "Perú",
  Brazil: "Brasil",
  Spain: "España",
  Panama: "Panamá",
};

function num(s: string): number {
  const m = s.trim().replace(/,/g, "").match(/^([\d.]+)\s*([kKmM]?)/);
  if (!m) return NaN;
  let n = parseFloat(m[1]);
  if (/[kK]/.test(m[2])) n *= 1_000;
  if (/[mM]/.test(m[2])) n *= 1_000_000;
  return Math.round(n);
}

// De una fila "label  a / b%  c / d%" -> { name, weight=d/100 }.
// weight = % de la ÚLTIMA pareja "n / pct"; si la fila cierra con "-", null.
function parseRow(row: string): Slice | null {
  // Solo parejas "n / pct%" (NO confundir con el guion de "13-17").
  const groups = [...row.matchAll(/([\d,]+)\s*\/\s*([\d.]+)%/g)];
  if (!groups.length) return null;
  const last = groups[groups.length - 1];
  // Si después del último % la fila cierra en "-", el dato de followers no está.
  const tail = row.slice((last.index ?? 0) + last[0].length).trim();
  if (tail === "-") return null;
  const weight = parseFloat(last[2]) / 100;
  if (!isFinite(weight)) return null;
  // Etiqueta = lo previo al primer número; limpia guiones/espacios sobrantes
  // (caso "Colombia - 3,361 / 1.11%" donde likers viene "-").
  const label = row.slice(0, groups[0].index).replace(/[-\s/]+$/, "").trim();
  if (!label) return null;
  return { name: label, weight };
}

// Extrae las filas de una tabla cuyo encabezado de datos matchea headerRe.
// `firstOnly`: para "Age" hay 3 tablas (total + male + female); queremos la 1ª.
function table(lines: string[], headerRe: RegExp, max: number): Slice[] {
  const idx = lines.findIndex((l) => headerRe.test(l.trim()));
  if (idx === -1) return [];
  const out: Slice[] = [];
  for (let i = idx + 1; i < lines.length && out.length < max; i++) {
    const row = parseRow(lines[i]);
    if (row) out.push(row);
    else if (out.length) break; // terminó la tabla
  }
  return out;
}

export function parseModashReport(text: string): ParsedReport {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const handle = (text.match(/@([A-Za-z0-9._]+)/) || [])[1] ?? null;
  const name = lines[0] && !lines[0].startsWith("@") ? lines[0].replace(/powered by/i, "").trim() || null : null;

  const followersM = text.match(/Followers[\s\n]+([\d.,]+\s*[kKmM])\b/);
  const erM = text.match(/Engagement rate[\s\n]+([\d.]+)%/);
  const alM = text.match(/Avg\. likes[\s\n]+([\d.,]+\s*[kKmM]?)\b/);

  const genders = table(lines, /^Gender\s+(Likers\s+)?Followers$/, 3).map((g) => ({
    name: /female/i.test(g.name) ? "Femenino" : /male/i.test(g.name) ? "Masculino" : g.name,
    weight: g.weight,
  }));
  const ages = table(lines, /^Age\s+(Likers\s+)?Followers$/, 6);
  const countries = table(lines, /^Country\s+(Likers\s+)?Followers$/, 8).map((c) => ({
    name: COUNTRY_ES[c.name] ?? c.name,
    weight: c.weight,
  }));
  const cities = table(lines, /^City\s+(Likers\s+)?Followers$/, 6);
  const languages = table(lines, /^Language\s+(Likers\s+)?Followers$/, 5);
  const interests = table(lines, /^Interests\s+(Likers\s+)?Followers$/, 8);
  const brands = table(lines, /^Brand\s+(Likers\s+)?Followers$/, 8);

  return {
    handle,
    name,
    followers: followersM ? num(followersM[1]) : null,
    engagementRate: erM ? parseFloat(erM[1]) : null,
    avgLikes: alM ? num(alM[1]) : null,
    genders,
    ages,
    countries,
    cities,
    languages,
    interests,
    brands,
  };
}
