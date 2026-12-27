// Liest Name und Adresse aus einem geteilten Google-Maps-Link.
//
// Der Kurzlink (maps.app.goo.gl/…) leitet auf eine lange Adresse weiter, in der
// beides steht. Der Browser darf dieser Weiterleitung nicht folgen (CORS),
// deshalb macht das der Server. Gelesen wird nur die Adresse der Weiterleitung,
// nie die Seite von Google Maps selbst.
//
// Die Google-Suche teilt andere Links (share.google/…, g.co/kgs/…). Sie enden
// bei einer Suche nach dem Namen, eine Adresse steht nicht darin, oder bei einer
// fremden Webseite. Die wird nur zurückgegeben, nie aufgerufen.
//
// Nur mit verify_jwt: false deployen: Die Anmeldung prüft die Funktion selbst.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
};

const KURZLINK = /^(maps\.app\.goo\.gl|goo\.gl|share\.google|g\.co)$/;
const GOOGLE = /^((www|maps|consent)\.)?google\.(com|de|at|ch)$/;

// Zwischenstation von share.google, auch ihr darf der Server folgen
const istKurzlink = (u: URL) => KURZLINK.test(u.hostname) || (GOOGLE.test(u.hostname) && u.pathname === "/share.google");

function alsUrl(text: string, basis?: string): URL | null {
  try {
    const u = new URL(text, basis);
    return u.protocol === "https:" ? u : null;
  } catch { return null; }
}

function dekodiert(text: string): string {
  try { return decodeURIComponent(text.replace(/\+/g, " ")).trim(); } catch { return ""; }
}

// "Name, Straße 1, 60329 Frankfurt": Der Teil vor der Postleitzahl ist die
// Straße, alles davor der Name (der selbst Kommas haben darf).
export function zerlegeOrt(text: string): { name: string; adresse: string } {
  const teile = text.split(",").map((t) => t.trim()).filter((t) => t && t !== "Deutschland" && t !== "Germany");
  if (!teile.length) return { name: "", adresse: "" };
  if (/^-?\d+\.\d+$/.test(teile[0]) || /^\d+°/.test(teile[0])) return { name: "", adresse: teile.join(", ") };
  const plz = teile.findIndex((t) => /^\d{5}\b/.test(t));
  if (plz === 0) return { name: teile[0], adresse: teile.join(", ") };
  // Nur eine Adresse, kein benannter Ort
  if (plz === 1 && /\s\d+\s?[a-z]?$/i.test(teile[0])) return { name: teile[0], adresse: teile.join(", ") };
  const grenze = plz > 1 ? plz - 1 : 1;
  return { name: teile.slice(0, grenze).join(", "), adresse: teile.slice(grenze).join(", ") };
}

export function ortAusUrl(u: URL): { name: string; adresse: string } | null {
  // Suchergebnis: nur ein Name, nicht zerlegen
  if (u.pathname === "/search") {
    const name = (u.searchParams.get("q") || "").trim();
    return name ? { name, adresse: "" } : null;
  }
  const weiter = u.searchParams.get("continue");          // Googles Cookie-Zwischenseite
  if (u.hostname.startsWith("consent.") && weiter) {
    const ziel = alsUrl(weiter);
    return ziel && GOOGLE.test(ziel.hostname) && !ziel.hostname.startsWith("consent.") ? ortAusUrl(ziel) : null;
  }
  const treffer = u.pathname.match(/^\/maps\/(?:place|search)\/([^/]+)/);
  if (!treffer && !u.pathname.startsWith("/maps")) return null;
  const text = treffer ? dekodiert(treffer[1]) : (u.searchParams.get("q") || u.searchParams.get("query") || "").trim();
  if (!text) return null;
  const ort = zerlegeOrt(text);
  return ort.name || ort.adresse ? ort : null;
}

async function angemeldet(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization");
  if (!auth) return false;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY")! },
  });
  return res.ok;
}

const antwort = (inhalt: unknown, status = 200) =>
  new Response(JSON.stringify(inhalt), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (!(await angemeldet(req))) return antwort({ error: "Bitte neu anmelden" }, 401);
    const { url } = await req.json().catch(() => ({}));
    let u = typeof url === "string" ? alsUrl(url) : null;
    if (!u || !(istKurzlink(u) || GOOGLE.test(u.hostname))) return antwort({ error: "Das ist kein Google-Maps-Link" }, 400);

    // Höchstens drei Weiterleitungen, und nur solange es ein Google-Kurzlink ist.
    // Zu anderen Adressen fragt der Server nie etwas an.
    for (let i = 0; i < 3 && u && istKurzlink(u); i++) {
      const res = await fetch(u.href, { redirect: "manual" });
      await res.body?.cancel();
      const ziel = res.headers.get("Location");
      u = ziel ? alsUrl(ziel, u.href) : null;
    }
    if (u && !istKurzlink(u) && !GOOGLE.test(u.hostname)) return antwort({ link: u.href });
    const ort = u && GOOGLE.test(u.hostname) ? ortAusUrl(u) : null;
    return ort ? antwort(ort) : antwort({ error: "In dem Link steckt kein Ort" }, 422);
  } catch (err) {
    console.error(err);
    return antwort({ error: "Der Link ließ sich nicht lesen" }, 500);
  }
});
