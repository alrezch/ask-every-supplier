// One language. Every supplier names the same camera differently, so we translate before we compare.
const NUMERAL = { i: "1", ii: "2", iii: "3", iv: "4" };

export function translate(name, brand = "Halmar") {
  const words = name
    .toLowerCase()
    .replace(new RegExp(`\\b${brand.toLowerCase()}\\b`, "g"), " ")
    .replace(/\b(mark|mk)\s*/g, " ")
    .replace(/([a-z])[\s-]*(\d)/g, "$1$2") // "hx-35" and "hx 35" become "hx35"
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => NUMERAL[w] ?? w);
  return { model: words[0] ?? "", version: words[1] ?? null };
}

/** "certain", "probable" (the supplier left the version out) or "no". */
export function compare(ours, theirs) {
  const a = translate(ours), b = translate(theirs);
  if (!a.model || a.model !== b.model) return "no";
  if (a.version === b.version) return "certain";
  return a.version === null || b.version === null ? "probable" : "no";
}
