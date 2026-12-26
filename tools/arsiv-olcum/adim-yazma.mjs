// Adım: D1 `rows_written` ölçümü (planlanan şema, plan Task 4): 10.000 FTS parçası + 100.000 künye. İki ölçü yan yana: (1) Worker'ın her batch için
// aldığı `meta.rows_written` toplamı, (2) `wrangler d1 info` rows_written_24h (faturalanan sayaç; birkaç dk gecikmeli). Ayrıca veritabanı boyutu.
import { cagir } from "./lib/istemci.mjs";
import { durumYaz, uyku } from "./lib/dosyalar.mjs";
import { parcalariOku, belgeleriOku } from "./lib/parcalar.mjs";
import { rastgele, altKume } from "./lib/rastgele.mjs";
import { wrangler } from "./lib/wrangler.mjs";

function d1Bilgi(ad) {
  const j = JSON.parse(wrangler(["d1", "info", ad, "--json"]));
  return { rows_written_24h: j.rows_written_24h ?? j.rowsWritten24h ?? null, write_queries_24h: j.write_queries_24h ?? null, database_size: j.database_size ?? j.file_size ?? null, num_tables: j.num_tables ?? null };
}

export async function yazmaOlc(adetParca = "10000", adetKunye = "100000") {
  const parcalar = parcalariOku();
  const belgeler = belgeleriOku();
  const sonuc = { hazirlik: await cagir("/yazma/hazirla") };
  sonuc.baslangic = d1Bilgi("arsiv-olcum-yazma");
  // --- 10.000 parça ---
  const idx = altKume(parcalar.length, Number(adetParca), rastgele(777));
  const eklenenBelge = new Set();
  let belgeRows = 0;
  let parcaRows = 0;
  let belgeSayi = 0;
  const t0 = Date.now();
  for (let i = 0; i < idx.length; i += 50) {
    const kesit = idx.slice(i, i + 50).map((k) => parcalar[k]);
    const yeniBelge = [];
    for (const p of kesit) {
      if (!eklenenBelge.has(p.belge)) {
        eklenenBelge.add(p.belge);
        yeniBelge.push({ kimlik: belgeler[p.belge].kimlik, tur: belgeler[p.belge].tur });
      }
    }
    const r = await cagir("/yazma/parca", {
      belgeler: yeniBelge,
      parcalar: kesit.map((p) => ({ rowid: p.rowid, belge: belgeler[p.belge].kimlik, sira: p.sira, madde_no: p.madde_no, ham: p.ham })),
    });
    belgeRows += r.belge_rows_written;
    parcaRows += r.parca_rows_written;
    belgeSayi += r.belge;
    if ((i / 50) % 40 === 0) console.log(`[yazma] ${i + kesit.length}/${idx.length} parça, belge satırı ${belgeSayi}, rows_written belge=${belgeRows} parça=${parcaRows}`);
  }
  sonuc.parca = { adet: idx.length, belge_adet: belgeSayi, belge_rows_written: belgeRows, parca_rows_written: parcaRows, sure_sn: (Date.now() - t0) / 1000 };
  console.log("[yazma] parça aşaması:", JSON.stringify(sonuc.parca));
  await uyku(90_000);
  sonuc.parca_sonrasi = d1Bilgi("arsiv-olcum-yazma");
  console.log("[yazma] d1 info (parça sonrası):", JSON.stringify(sonuc.parca_sonrasi));
  // --- 100.000 künye ---
  let kunyeRows = 0;
  const t1 = Date.now();
  const adet = Number(adetKunye);
  for (let b = 0; b < adet; b += 1000) {
    const r = await cagir("/yazma/kunye", { bas: b, adet: Math.min(1000, adet - b) });
    kunyeRows += r.rows_written;
    if ((b / 1000) % 20 === 0) console.log(`[yazma] künye ${b + 1000}/${adet}, rows_written=${kunyeRows}`);
  }
  sonuc.kunye = { adet, rows_written: kunyeRows, sure_sn: (Date.now() - t1) / 1000 };
  console.log("[yazma] künye aşaması:", JSON.stringify(sonuc.kunye));
  sonuc.sayim = await cagir("/yazma/sayim");
  await uyku(120_000);
  sonuc.bitis = d1Bilgi("arsiv-olcum-yazma");
  console.log("[yazma] d1 info (bitiş):", JSON.stringify(sonuc.bitis));
  durumYaz("yazma-olcumu.json", sonuc);
  console.log(JSON.stringify(sonuc, null, 1));
}

export async function yazmaDogrula() {
  const g = d1Bilgi("arsiv-olcum-yazma");
  console.log(JSON.stringify(g));
  return g;
}
