// One door per supplier. Whatever is behind it, every door returns the same shape:
//   { supplier, sku, fits, price, stock }
// To adapt this to another business, this is the file you replace.
import fs from "node:fs/promises";

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

const get = async (url, timeout) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res;
};

/** Pages change without telling you. A row that looks wrong stops the door, so it is reported and never guessed. */
const row = (supplier, cells) => {
  const [sku, fits, item, price, stock] = cells, offer = { supplier, sku, fits, price: Number(price?.replace("$", "") || NaN), stock: Number(stock || NaN) };
  if (cells.length !== 5 || !sku || !fits || !item || !(offer.price > 0) || !Number.isInteger(offer.stock)) throw new Error("the page has changed");
  return { item, offer };
};

export const doors = (base, timeout = 10_000) => [
  { // a door made for machines
    supplier: "Northlight Parts",
    async ask({ part }) {
      const rows = await (await get(`${base}/api/parts?item=${encodeURIComponent(part)}`, timeout)).json();
      return rows.map((r) => ({ supplier: this.supplier, sku: r.sku, fits: r.fits, price: r.price, stock: r.stock }));
    },
  },
  { // a page made for people (read it only with the owner's permission)
    supplier: "Old Town Camera Spares",
    async ask({ part }) {
      const html = await (await get(`${base}/catalogue`, timeout)).text();
      return [...html.matchAll(/<tr>(.*?)<\/tr>/g)]
        .map((row) => [...row[1].matchAll(/<td>(.*?)<\/td>/g)].map((c) => c[1]))
        .map((cells) => row(this.supplier, cells))
        .filter(({ item }) => same(item, part))
        .map(({ offer }) => offer);
    },
  },
  { // a price list from Monday's email
    supplier: "Berger & Daughter",
    async ask({ part }) {
      const [, ...lines] = (await fs.readFile(`${import.meta.dirname}/price-list.csv`, "utf8")).trim().split("\n");
      return lines
        .map((l) => row(this.supplier, l.split(",")))
        .filter(({ item }) => same(item, part))
        .map(({ offer }) => offer);
    },
  },
];

/** Try, wait, try again. Each wait is longer, with some chance in it, so many workers don't return together. */
export async function patiently(fn, { tries = 3, firstWait = 500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i === tries) throw error;
      const longest = firstWait * 2 ** (i - 1);
      await sleep(longest / 2 + Math.random() * (longest / 2));
    }
  }
}
