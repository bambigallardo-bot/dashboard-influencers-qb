// Carga la demografía REAL de QB (mayo 2026) extraída de los PDF de Modash.
// Reemplaza cualquier dato previo de audiencia. Uso:
//   DATABASE_URL="..." node scripts/load-qb-audience.cjs
const { neon } = require("@neondatabase/serverless");
const sql = neon(process.env.DATABASE_URL);

const MONTH = "2026-05";
// weights en 0..1 (followers-based, "a quién llega")
const DATA = {
  nataliabirkner: {
    followers: 41800, er: 0.08, avgLikes: null,
    genders: [["Femenino", 0.5381], ["Masculino", 0.4619]], // likers (audiencia que interactúa)
    ages: [["13-17", 0.0224], ["18-24", 0.2136], ["25-34", 0.5034], ["35-44", 0.2126], ["45-64", 0.048]],
    countries: [["Chile", 0.8178], ["Estados Unidos", 0.0305], ["México", 0.0237], ["Colombia", 0.0158], ["Brasil", 0.0156], ["Argentina", 0.0149]],
    cities: [["Santiago", 0.3209], ["Viña del Mar", 0.0349], ["Concepción", 0.016], ["La Serena", 0.0154], ["Antofagasta", 0.0149]],
    languages: [["Español", 0.9017], ["Inglés", 0.0541], ["Portugués", 0.0168]],
    interests: [["Amigos y familia", 0.3233], ["Viajes y turismo", 0.3132], ["Ropa y accesorios", 0.2683], ["Cámara y fotografía", 0.2438], ["Deportes", 0.2391]],
    brands: [["Apple", 0.1009], ["Movistar", 0.0769], ["GoPro", 0.0625], ["Adidas", 0.0612], ["Walt Disney", 0.0594]],
  },
  _latingirl: { // perfil Instagram (Anahí) — relevante para QB Chile
    followers: 38600, er: 1.48, avgLikes: 570,
    genders: [["Femenino", 0.599], ["Masculino", 0.401]], // likers
    ages: [["13-17", 0.0485], ["18-24", 0.3888], ["25-34", 0.4686], ["35-44", 0.0829], ["45-64", 0.0112]],
    countries: [["Chile", 0.8981], ["Estados Unidos", 0.0268], ["Argentina", 0.0106], ["México", 0.0094], ["España", 0.0081]],
    cities: [["Santiago", 0.4111], ["Viña del Mar", 0.0279], ["Valparaíso", 0.0246], ["Iquique", 0.0168], ["Antofagasta", 0.0168]],
    languages: [["Español", 0.9566], ["Inglés", 0.0345]],
    interests: [["Ropa y accesorios", 0.3324], ["Música", 0.2864], ["Cámara y fotografía", 0.2556], ["TV y cine", 0.2327], ["Belleza y cosmética", 0.225]],
    brands: [["Movistar", 0.0958], ["Lollapalooza", 0.091], ["Nike", 0.0892], ["Adidas", 0.0778], ["Apple", 0.0742]],
  },
  valentinaelenaaa: {
    followers: 166700, er: 0.93, avgLikes: 1600,
    genders: [["Femenino", 0.0626], ["Masculino", 0.9374]], // likers
    ages: [["13-17", 0.0457], ["18-24", 0.3993], ["25-34", 0.415], ["35-44", 0.1138], ["45-64", 0.0261]],
    countries: [["Chile", 0.559], ["México", 0.1252], ["Argentina", 0.0467], ["Colombia", 0.042], ["Perú", 0.0323], ["Estados Unidos", 0.0292], ["Ecuador", 0.0288]],
    cities: [["Santiago", 0.1854], ["Ciudad de México", 0.0238], ["Puente Alto", 0.0193], ["Viña del Mar", 0.0142], ["Lima", 0.0137]],
    languages: [["Español", 0.8998], ["Inglés", 0.0505], ["Portugués", 0.0178]],
    interests: [["Amigos y familia", 0.2556], ["Ropa y accesorios", 0.2396], ["Autos y motos", 0.2354], ["Deportes", 0.2325], ["Viajes y turismo", 0.2241]],
    brands: [["Apple", 0.0851], ["Nike", 0.0733], ["Adidas", 0.0657], ["Movistar", 0.0514], ["Walt Disney", 0.0489]],
  },
  valentinafloresvf: {
    followers: 301500, er: 0.61, avgLikes: 1900,
    genders: [["Femenino", 0.6432], ["Masculino", 0.3568]], // likers
    ages: [["13-17", 0.0255], ["18-24", 0.2694], ["25-34", 0.4869], ["35-44", 0.1807], ["45-64", 0.0375]],
    countries: [["Chile", 0.8574], ["Estados Unidos", 0.0181], ["Argentina", 0.0166], ["México", 0.0162], ["Perú", 0.0154], ["Colombia", 0.0111], ["Brasil", 0.0101]],
    cities: [["Santiago", 0.2925], ["Viña del Mar", 0.0364], ["Antofagasta", 0.0179], ["Concepción", 0.0175], ["La Serena", 0.017]],
    languages: [["Español", 0.9441], ["Inglés", 0.0311], ["Portugués", 0.0077]],
    interests: [["Amigos y familia", 0.3282], ["Viajes y turismo", 0.317], ["Cámara y fotografía", 0.2307], ["Ropa y accesorios", 0.2281], ["Deportes", 0.2076]],
    brands: [["Movistar", 0.0923], ["Walt Disney", 0.0737], ["Apple", 0.068], ["GoPro", 0.0567], ["Patagonia", 0.0546]],
  },
};

const J = (pairs) => JSON.stringify(pairs.map(([name, weight]) => ({ name, weight })));

(async () => {
  await sql`DELETE FROM audience_breakdowns`;
  for (const [handle, d] of Object.entries(DATA)) {
    const rows = await sql`SELECT id FROM creators WHERE handle=${handle} LIMIT 1`;
    if (!rows.length) { console.log("⚠ creator no encontrado:", handle); continue; }
    const id = rows[0].id;
    await sql`INSERT INTO audience_breakdowns
      (creator_id, source, period_month, followers, engagement_rate, avg_likes, genders, ages, countries, cities, languages, interests, brands)
      VALUES (${id}, 'modash', ${MONTH}, ${d.followers}, ${d.er}, ${d.avgLikes},
        ${J(d.genders)}::jsonb, ${J(d.ages)}::jsonb, ${J(d.countries)}::jsonb, ${J(d.cities)}::jsonb,
        ${J(d.languages)}::jsonb, ${J(d.interests)}::jsonb, ${J(d.brands)}::jsonb)`;
    console.log("✓ cargado:", handle);
  }
  console.log("Demografía real de QB cargada.");
})().catch((e) => { console.error("ERR:", e.message); process.exit(1); });
