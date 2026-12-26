// Adım: ölçüm dizininin BELGE kümesini kurar ve parçalar (.durum/belgeler.jsonl, .durum/parcalar.jsonl).
//   altın: değerlendirme setinin 50 belgesi (mevzuat maddesi, AYM kararı, Yargıtay Genel Kurul kararı) — HER ZAMAN dizinde.
//   çeldirici: hedef kanunların bütün maddeleri + rastgele diğer maddeler; rastgele AYM örneği; rastgele korpus kararları (satır grubu örneklemi).
// Kaynaklar sabit commit'lerdendir; Parquet yalnız aralık okumasıyla (satır grubu sütun parçası) okunur. Tohum sabit.
import { appendFileSync, readFileSync, writeFileSync, existsSync, unlinkSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { altbilgi, KORPUS, sayac } from "./lib/hf.mjs";
import { DEPO_KOKU, DURUM, KORPUS_DOSYALARI, durumOku, durumYaz } from "./lib/dosyalar.mjs";
import { gatewayYerel } from "./lib/derle.mjs";
import { rastgele, altKume, karistir } from "./lib/rastgele.mjs";
import { maddeleriIndir } from "./adim-mevzuat.mjs";
import { aymKunye, aymSatiriUri } from "./adim-aym.mjs";

// Bütçe (tahmini token = karakter / 3,5; gerçek sayım gömme sırasında kaydedilir). Kural: model başına ≤ 40M gömülen token.
// Çeldirici kaynak oranları korpusun gerçek oranını izler (yargitay %89, emsal %7,4, danistay %3,5): 20.000 karar = 17.800 + 1.480 + 720.
export const BUTCE = {
  aym_ornek_token: 5_500_000,
  diger_mevzuat_madde: 4000,
  gk_grup_basina_cerdirici: 1000, // 6 GK grubu x 1.000 = 6.000 Yargıtay (altın kararlar dâhil)
  diger_gruplar: { yargitay: { grup: 3, grup_basina: 3933 }, emsal: { grup: 1, grup_basina: 1480 }, danistay: { grup: 1, grup_basina: 720 } },
};
const METIN_SUTUNLARI = ["id", "source", "document_id", "court", "esas_no", "karar_no", "karar_tarihi", "year", "text_len", "masked_count", "text"];

const dosyaBilgisi = (yol) => KORPUS_DOSYALARI.find((d) => d.yol === yol);

/** Bir satır grubunu bir kez okur; `sec(satirNesnesi, grupIci)` true dönenleri tutar (metin dâhil). */
async function grupOku(yol, grup, sec) {
  const d = dosyaBilgisi(yol);
  const { dosya, metadata } = await altbilgi(KORPUS.depo, KORPUS.commit, d.yol, d.bayt);
  let bas = 0;
  for (let i = 0; i < grup; i++) bas += Number(metadata.row_groups[i].num_rows);
  const n = Number(metadata.row_groups[grup].num_rows);
  const veri = await parquetReadObjects({ file: dosya, metadata, compressors, columns: METIN_SUTUNLARI, rowStart: bas, rowEnd: bas + n });
  const secilen = [];
  for (const [i, r] of veri.entries()) if (sec(r, i)) secilen.push({ ...r, grup_ici: i });
  return { secilen, toplamSatir: n };
}

function belgeKaydi(r, g, ekstra) {
  const tur = r.source === "aym_norm" ? "norm" : r.source === "aym_bb" ? "bireysel" : null;
  let tr_uri = null;
  if (tur) tr_uri = g.aymUri(tur, r.esas_no);
  else if (r.source === "yargitay") tr_uri = g.kararUri("yargitay", r.court, r.esas_no, r.karar_no);
  else if (r.source === "danistay") tr_uri = g.kararUri("danistay", r.court, r.esas_no, r.karar_no);
  return {
    kimlik: `korpus:${r.source}:${r.document_id}`,
    tur: "karar",
    kaynak: r.source,
    tr_uri,
    altin: null,
    mahkeme: r.court,
    esas_no: r.esas_no,
    karar_no: r.karar_no,
    tarih: r.karar_tarihi,
    metin: r.text,
    ...ekstra,
  };
}

export async function veriHazirla() {
  const g = await gatewayYerel();
  const rnd = rastgele();
  const set = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", "arsiv-degerlendirme.json"), "utf8"));
  const belgeler = [];
  const goster = (s) => console.log(`[veri] ${s} | HF istek=${sayac.istek} bayt=${(sayac.bayt / 1e6).toFixed(0)}MB belge=${belgeler.length}`);

  // --- mevzuat ---
  const maddeler = await maddeleriIndir();
  const altinM = durumOku("altin-mevzuat.json");
  const altinSatir = new Map(altinM.map((r) => [r.satirlar[0], r.kimlik]));
  const hedefKanunlar = new Set(altinM.map((r) => r.beklenen.split("/")[3]));
  const maddeBelge = (m, i, altin) => ({
    kimlik: `mevzuat:${m.mevzuat_id}:${m.madde_no}:${i}`,
    tur: "mevzuat",
    kaynak: "deniz1923-maddeler",
    tr_uri: m.tur === "KANUN" ? g.kanunUri(String(m.mevzuat_no), String(m.madde_no)) : null,
    altin,
    mahkeme: m.mevzuat_adi,
    esas_no: m.mevzuat_no,
    karar_no: m.madde_no,
    tarih: null,
    metin: m.metin,
  });
  const secilenM = new Set();
  const digerler = [];
  for (const [i, m] of maddeler.entries()) {
    if (altinSatir.has(i) || (m.tur === "KANUN" && hedefKanunlar.has(String(m.mevzuat_no)))) secilenM.add(i);
    else digerler.push(i);
  }
  for (const k of altKume(digerler.length, BUTCE.diger_mevzuat_madde, rnd)) secilenM.add(digerler[k]);
  for (const i of [...secilenM].sort((a, b) => a - b)) belgeler.push(maddeBelge(maddeler[i], i, altinSatir.get(i) ?? null));
  goster(`mevzuat ${secilenM.size} madde (${altinSatir.size} altın)`);

  // --- AYM ---
  const kunye = await aymKunye();
  const altinA = durumOku("altin-aym.json");
  const altinAymId = new Map(altinA.map((r) => [r.satirlar[0].id, r.kimlik]));
  const aday = kunye.map((r, i) => i).filter((i) => !altinAymId.has(kunye[i].id));
  const sira = karistir(aday, rnd);
  let tok = 0;
  const secilenA = new Set(kunye.map((r, i) => i).filter((i) => altinAymId.has(kunye[i].id)));
  for (const i of sira) {
    if (tok >= BUTCE.aym_ornek_token) break;
    secilenA.add(i);
    tok += Math.ceil(kunye[i].text_len / 3.5);
  }
  const gruplar = new Map();
  for (const i of secilenA) {
    const k = `${kunye[i].dosya}#${kunye[i].grup}`;
    if (!gruplar.has(k)) gruplar.set(k, new Set());
    gruplar.get(k).add(kunye[i].grup_ici);
  }
  for (const [k, ic] of gruplar) {
    const [yol, grup] = k.split("#");
    const { secilen } = await grupOku(yol, Number(grup), (_r, i) => ic.has(i));
    for (const r of secilen) {
      const kid = `${r.source}:${r.document_id}`;
      const altin = altinAymId.get(r.id) ?? null;
      belgeler.push(belgeKaydi(r, g, { altin }));
      void kid;
    }
    goster(`AYM grup ${k}: ${secilen.length} karar`);
  }

  // --- Yargıtay Genel Kurul altın + korpus çeldiricileri ---
  const gk = durumOku("yargitay-genel-kurul.json");
  const gkGruplar = new Map();
  for (const r of gk) {
    const k = `${r.dosya}#${r.grup}`;
    if (!gkGruplar.has(k)) gkGruplar.set(k, new Map());
    gkGruplar.get(k).set(r.grup_ici, r.kimlik);
  }
  const celdiriciHedef = (yol, grup, adet, altinlar) => async () => {
    const onbellek = join(DURUM, "grup-onbellek", `${yol.split("/").slice(-2).join("_").replace(".parquet", "")}#${grup}#${adet}.json`);
    // Rastgele akışı onbellek vurusunda da aynı ilerlet (yinelenebilirlik): satır sayısı altbilgiden bilinir.
    const d = dosyaBilgisi(yol);
    const { metadata } = await altbilgi(KORPUS.depo, KORPUS.commit, d.yol, d.bayt);
    const n = Number(metadata.row_groups[grup].num_rows);
    const rg = altKume(n, adet, rnd);
    if (existsSync(onbellek)) return JSON.parse(readFileSync(onbellek, "utf8"));
    const rgSet = new Set(rg);
    const { secilen } = await grupOku(yol, grup, (_r, i) => rgSet.has(i) || altinlar.has(i));
    mkdirSync(join(DURUM, "grup-onbellek"), { recursive: true });
    writeFileSync(onbellek, JSON.stringify(secilen));
    return secilen;
  };
  for (const [k, altinlar] of gkGruplar) {
    const [yol, grup] = k.split("#");
    const secilen = await celdiriciHedef(yol, Number(grup), BUTCE.gk_grup_basina_cerdirici, altinlar)();
    for (const r of secilen) belgeler.push(belgeKaydi(r, g, { altin: altinlar.get(r.grup_ici) ?? null }));
    goster(`Yargıtay GK grubu ${k}: ${secilen.length} karar`);
  }
  // Diğer rastgele satır grupları (kaynak başına; GK grupları hariç).
  const adaylarGrup = (kaynak) => {
    const out = [];
    const sg = durumOku("satir-gruplari.json").dosyalar.filter((f) => f.kaynak === kaynak);
    for (const f of sg) for (const [gi] of f.gruplar.entries()) if (!gkGruplar.has(`${f.yol}#${gi}`)) out.push([f.yol, gi]);
    return out;
  };
  for (const [kaynak, { grup: grupSayisi, grup_basina }] of Object.entries(BUTCE.diger_gruplar)) {
    const adaylar = adaylarGrup(kaynak);
    const secim = altKume(adaylar.length, grupSayisi, rnd).map((i) => adaylar[i]);
    for (const [yol, grup] of secim) {
      const secilen = await celdiriciHedef(yol, grup, grup_basina, new Map())();
      for (const r of secilen) belgeler.push(belgeKaydi(r, g, { altin: null }));
      goster(`${kaynak} grubu ${yol.split("/").pop()}#${grup}: ${secilen.length} karar`);
    }
  }

  // Kopyaları ele (aynı kimlik): ilk geleni tut.
  const gorulen = new Set();
  const tekil = belgeler.filter((b) => (gorulen.has(b.kimlik) ? false : (gorulen.add(b.kimlik), true)));
  // Altın belgelerin hepsi var mı?
  const altinlar = set.map((q) => q.kimlik);
  const eksik = altinlar.filter((q) => !tekil.some((b) => b.altin === q));
  if (eksik.length) throw new Error(`altın belge eksik: ${eksik.join(",")}`);

  // Parçala ve yaz.
  const belgeDosya = join(DURUM, "belgeler.jsonl");
  const parcaDosya = join(DURUM, "parcalar.jsonl");
  for (const f of [belgeDosya, parcaDosya]) if (existsSync(f)) unlinkSync(f);
  let parcaSayisi = 0;
  let tahminToken = 0;
  const ozet = { belge: tekil.length, tur: {}, kaynak: {}, kesilen_belge: 0, altin_parca: 0 };
  for (const [bi, b] of tekil.entries()) {
    const sonuc = g.parcala(b.metin, b.tur === "mevzuat" ? "mevzuat" : "karar");
    if (sonuc.kesildi) ozet.kesilen_belge++;
    const kayitlar = sonuc.parcalar.map((p) => ({ b: bi, sira: p.sira, madde_no: p.madde_no, ham: p.ham }));
    for (const p of kayitlar) tahminToken += g.tokenTahmini(p.ham);
    parcaSayisi += kayitlar.length;
    if (b.altin) ozet.altin_parca += kayitlar.length;
    ozet.tur[b.tur] = (ozet.tur[b.tur] ?? 0) + 1;
    ozet.kaynak[b.kaynak] = (ozet.kaynak[b.kaynak] ?? 0) + 1;
    appendFileSync(parcaDosya, kayitlar.map((p) => JSON.stringify(p)).join("\n") + (kayitlar.length ? "\n" : ""));
    const { metin: _m, ...bm } = b;
    appendFileSync(belgeDosya, JSON.stringify({ ...bm, parca_sayisi: kayitlar.length, karakter: b.metin.length }) + "\n");
  }
  ozet.parca = parcaSayisi;
  ozet.tahmini_token = tahminToken;
  ozet.hf = { istek: sayac.istek, bayt: sayac.bayt };
  durumYaz("veri-ozet.json", ozet);
  console.log(JSON.stringify(ozet, null, 1));
}
