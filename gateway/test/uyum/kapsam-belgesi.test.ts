// `docs/uyum-kapsam.md` katalogla birlikte yaşar: belgedeki dayanak tablosu (§1) ve kuralı olmayan profil alanları (§4) derlenmiş katalogdan hesaplananla, boşluk numaraları (§2–§3) kart
// sözlüğündekilerle AYNI olmalıdır. Kural eklenince, bir alan bir tetiğe girince ya da boşluk satırı değişince test kırılır ve belge aynı değişiklikte güncellenir; aksi hâlde belge kapanmış bir
// boşluğu açık, açılmış birini kapalı gösterirdi. Düz Node, ağ yok.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

import { ayristir } from "../../src/tr-uri";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { uyumDegerlendir } from "../../src/uyum/motor";
import { tetikAlanlari } from "../../src/uyum/tetik";
import { ISLETME_TURLERI, Katalog, PROFIL_ALANLARI, ProjeProfili, type Tetik } from "../../src/uyum/tipler";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const BELGE = readFileSync(join(KOK, "docs", "uyum-kapsam.md"), "utf-8").replace(/\r\n/g, "\n");
const KATALOG: Katalog = Katalog.parse(kurallarJson as unknown);
const DONEBILIR = KATALOG.kurallar.filter((k) => k.durum !== "taslak");
const satirlar = (no: number): string[] => bolum(no).split("\n").filter((s) => s.startsWith("| "));
/** Bölümdeki tablonun, `No`dan sonraki sütunu tam bu söz olan satırı. */
const hukumSatiri = (no: number, hukum: string): string => satirlar(no).find((s) => s.split(" | ")[1] === hukum) ?? "";
const BOSLUKLAR = (parse(readFileSync(join(KOK, "kurallar", "kart", "bosluklar.yaml"), "utf-8")) as { bosluklar: { no: string; tetik?: Tetik }[] }).bosluklar;
const bolum = (no: number): string => new RegExp(`^## ${no}\\. [\\s\\S]*?(?=^## ${no + 1}\\. |(?![\\s\\S]))`, "m").exec(BELGE)?.[0] ?? "";

describe("docs/uyum-kapsam.md katalogla aynı şeyi söyler", () => {
  test("§1: her kanun, dayanılan maddeleri ve kural sayısı; fazlası ya da eksiği yok", () => {
    const beklenen = new Map<string, { maddeler: Set<string>; kurallar: Set<string> }>();
    for (const k of DONEBILIR) {
      for (const { tr_uri } of [...k.dayanaklar, ...(k.istisnalar ?? []).map((i) => i.dayanak)]) {
        const m = /^tr:\/\/kanun\/(\d+)\/m(\d+)(?:-([a-z]))?/.exec(tr_uri);
        expect(m, `${k.kimlik}: ${tr_uri} kanun maddesi değil: §1 ve §3 güncellenmeli`).not.toBeNull();
        const giris = beklenen.get(m![1]!) ?? { maddeler: new Set<string>(), kurallar: new Set<string>() };
        giris.maddeler.add(m![3] === undefined ? m![2]! : `${m![2]}/${m![3].toUpperCase()}`);
        giris.kurallar.add(k.kimlik);
        beklenen.set(m![1]!, giris);
      }
    }
    const sirala = (a: string, b: string): number => Number.parseInt(a, 10) - Number.parseInt(b, 10) || (a < b ? -1 : 1);
    const hesaplanan = [...beklenen].map(([no, g]) => `${no}: ${[...g.maddeler].sort(sirala).join(", ")} (${g.kurallar.size})`).sort();
    const yazili = [...bolum(1).matchAll(/^\| (\d+) [^|]+\| ([^|]+) \| (\d+) \|$/gm)].map((m) => `${m[1]}: ${m[2]!.trim()} (${m[3]})`).sort();
    expect(yazili).toEqual(hesaplanan);
    expect(bolum(1)).toContain(`${KATALOG.kurallar.length} kural vardır: ${DONEBILIR.length}'`);
  });

  test("§2–§3: her satırın tekil bir numarası var ve numaralar kurallar/kart/bosluklar.yaml ile aynı; konu ya belgede ya sözlükte eksik kalamaz", () => {
    const numaralar = [2, 3].flatMap((no) => {
      const [baslik, ...gerisi] = satirlar(no);
      expect(baslik, `§${no}`).toMatch(/^\| No \|/);
      return gerisi.map((s) => /^\| (B[1-9][0-9]*) \|/.exec(s)?.[1] ?? s); // numarasız satır kendisi olarak görünür
    });
    expect(numaralar.filter((n, i) => numaralar.indexOf(n) !== i)).toEqual([]);
    expect([...new Set(BOSLUKLAR.map((b) => b.no))].sort()).toEqual([...numaralar].sort());
  });

  test("§4: dolu bir profilde kapsam_disi kalan alanların tam listesi", () => {
    const dolu = {
      sektor: "saas", kisisel_veri: true, veri_isleme_rolu: "sorumlu", ozel_nitelikli_veri: true, cocuk_kullanici: true, kullanici_ulkeleri: ["TR"], sunucu_ulkeleri: ["TR"],
      yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme", odeme_alma: true, elektronik_ticaret: true, ticari_ileti: ["eposta"], calisan_sayisi: 10, yillik_bilanco_tl: 1,
      kamu_kurumu_musterisi: true, log_tutma: true, b2c_satis: true, aracilik_hizmeti: true, internet_hizmet_rolleri: ["yer_saglayici"], dijital_icerik: true, aktarim_kurul_izni: true,
      odeme_hizmeti_sunma: true, elektronik_para_ihraci: true, banka_hizmet_saglayicisi: true, kritik_altyapi: true, siber_guvenlik_urun_hizmeti_sunma: true, abonelik_modeli: true,
      isleme_sartlari: ["acik_riza"], yurt_ici_aktarim: true, isletme_turu: "sirket",
    };
    expect(Object.keys(dolu).sort()).toEqual([...PROFIL_ALANLARI].sort()); // şemaya yeni alan eklenince burada da doldurulur
    const hesaplanan = uyumDegerlendir(KATALOG, ProjeProfili.parse(dolu), { simdi: new Date("2026-12-22T09:00:00Z") }).kapsam_disi;
    const yazili = [...bolum(4).matchAll(/^- `([a-z_]+)`/gm)].map((m) => m[1]!);
    expect(yazili.sort()).toEqual([...hesaplanan].sort());
    // Kuralların bakmadığı ama boşluk satırlarının sorduğu alanlar
    const sorulan = new Set<string>(BOSLUKLAR.flatMap((b) => (b.tetik === undefined ? [] : tetikAlanlari(b.tetik))));
    expect(bolum(4)).toContain(`(${yazili.filter((a) => sorulan.has(a)).map((a) => `\`${a}\``).join(", ")}) yalnız iş kartının boşluk satırları sorar`);
  });

  // Yönetmelik ve tebliğ dayanak değildir; kural cümlesi yalnız adresini taşır (kit planı, Görev 3g). Belge, kurala adresi giren her düzenlemenin neyinin yazılı, neyinin eksik olduğunu söyler.
  test("§3: kurallarda (taslaklar dâhil) adresi geçen her yönetmelik ve tebliğin tam bir satırı vardır; belgedeki her adres geçerlidir", () => {
    const anilan = new Set<string>();
    for (const k of KATALOG.kurallar) for (const metin of [k.baslik, k.yukumluluk, ...(k.istisnalar ?? []).map((i) => i.ozet)]) for (const [adres] of metin.matchAll(/tr:\/\/(?:yonetmelik|teblig)\/\d+/g)) anilan.add(adres);
    expect(anilan.size, "desen bir şey yakalıyor").toBeGreaterThan(10);
    for (const adres of anilan) expect(satirlar(3).filter((s) => s.includes(`\`${adres}\``)), adres).toHaveLength(1);
    const adresler = [...BELGE.matchAll(/`(tr:\/\/[^`]+)`/g)].map((m) => m[1]!);
    for (const adres of adresler) expect(ayristir(adres), adres).not.toBeNull();
  });

  // Adres verilen yerde metinde görülen son değişiklik söylenir: okuyan, açtığı metnin o değişikliği taşıyıp taşımadığına bakar. Metin 28/12/2026'da resmî sitenin birleştirilmiş hâliyle okundu.
  test("§3: düzenlemenin metinde görülen son değişikliği ve Kanunun gerisinde kalan hükmü satırında söylenir; belge «güncel metin» vaat etmez", () => {
    const satir = (adres: string): string => satirlar(3).find((s) => s.includes(`\`${adres}\``)) ?? "";
    for (const p of ["24/5/2025-32909", "1/1/2026", "m.5/1-g, k", "m.12/4–5", "m.13/3", "m.15/1-i", "m.15/1-ı, j, k"]) expect(satir("tr://yonetmelik/20237"), p).toContain(p);
    expect(satir("tr://yonetmelik/20237")).not.toMatch(/10\/8\/2024|orada yoktur/u); // resmî birleştirilmiş metin 28/12/2026'da okundu, değişiklik orada
    for (const [adres, sozler] of [
      ["tr://yonetmelik/39927", ["RG 8/3/2025-32835"]],
      ["tr://yonetmelik/39080", ["RG 31/12/2025-33124 m.83/6", "RG 19/3/2026-33201 m.34/2–3, 35/3–4, 36/A", "RG 4/9/2026-33360 m.41/4"]],
      ["tr://teblig/39081", ["RG 4/9/2026-33360 m.3, 10, 22"]],
      ["tr://yonetmelik/200713012", ["RG 7/10/2026-33393; m.5, 16, 24, 24/A ve 38'i değiştirdi, m.5'teki kimlik tespiti tutarları 370.000 ve 30.000 TL oldu"]],
    ] as const) for (const soz of sozler) expect(satir(adres), `${adres}: ${soz}`).toContain(soz);
    expect(BELGE).not.toMatch(/metin geride|kapıdaki metinde .* yok/u); // 2.9.3'ten beri kapı bu metinleri resmî siteden okuyor
    for (const [adres, madde] of [["tr://yonetmelik/11746", "m.7/1-c"], ["tr://yonetmelik/11679", "m.16/1-c"]] as const) {
      expect(satir(adres), adres).toContain(`altı ay yazar (${madde})`);
      expect(satir(adres), adres).toContain("Kanundaki en az bir yıl geçerlidir (5651 m.5/3)");
    }
    expect(BELGE).not.toMatch(/güncel metin(?:ler)?i adres|güncel liste/); // adres, kaynak yanıt vermezse eski metni açabilir
    expect(bolum(1)).toContain("Adresteki metin güncel olmayabilir");
  });

  test("§2: para cezaları satırı, kurallara giren yönetmelik ve tebliğ hükümlerine aykırılığın cezasını da sayar", () => {
    const satir = hukumSatiri(2, "6502 m.77, 6563 m.12, 6698 m.18, 6493 m.27, 7545 m.16");
    for (const p of ["siber güvenlik denetimine açık tutmama (B9; 7545 m.16/11", "şirket devri hükümlerine aykırılık (B11; 7545 m.16/10", "Bakanlığın yönetmeliklerine aykırılık (6563 m.12/1-d: ticari ileti kurallarındaki ceza yalnız Kanuna aykırılık içindir; tutarı aracılık sözleşmesi kuralında yazılı)", "TCMB'nin yönetmelik ve tebliğine aykırılık (6493 m.27/1; ödeme bildirimi, fon koruma ve kimlik doğrulama kurallarında yazılı)"]) expect(satir, p).toContain(p);
  });

  // Ek maddenin adresi yazılabilir (ör. `tr://kanun/6563/ek-m1`); engel, dayanağı sınayan aracın ek maddeyi desteklememesidir. Belge nedeni yanlış söylerse kimse aracı düzeltmeyi düşünmez.
  test("ek maddeye dayanan kuralın neden yazılmadığı doğru söylenir: adres değil, kural-dogrula", () => {
    expect(ayristir("tr://kanun/6563/ek-m1")).not.toBeNull();
    expect(BELGE).not.toContain("adreslenemediği");
    for (const hukum of ["6493 ek m.1/1", "5651 ek m.4", "5651 ek m.5", "6563 ek maddeleri"]) expect(hukumSatiri(2, hukum), hukum).toMatch(/oğrulama aracı .*ek madde.* sınayamadığı için/u);
  });

  // Ajan yalnız araç açıklamasını görür; değerlerin tam tanımı §6'dadır, kısası JSON Şemadadır. Yanlış tanım kuralı sessizce düşürür: kapanan işletme «yok» yazarsa saklama kuralı dönmez.
  test("§6: tablo isletme_turu değerlerini şemadaki adlarıyla ve sırasıyla sayar; şemadaki açıklama aynı tanımı verir", () => {
    const [baslik, ...degerler] = satirlar(6);
    expect(baslik).toBe("| Değer | Kim yazar |");
    expect(degerler.map((s) => /^\| `([a-z_]+)` \|/.exec(s)?.[1] ?? s)).toEqual([...ISLETME_TURLERI, "bilinmiyor"]);
    const sema = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "proje-profili.schema.json"), "utf-8")) as { $defs: { IsletmeTuru: { description: string } } };
    const aciklama = sema.$defs.IsletmeTuru.description;
    const TANIM: Record<string, string[]> = {
      sirket: ["irket ve kooperatif", "dernek ve vakıf", "ticari şekilde işletilmek üzere kurulmuş kamu kuruluşu", "m.16/1"],
      tacir_sahis: ["icari işletmesi olan", "esnaf sınırını aşan gelir hedefleyen gerçek kişi", "m.11/1, 12"],
      esnaf_serbest_meslek: ["snaf (6102 m.15", "serbest meslek sahibi", "çiftçi", "ticari işletme işleten"],
      yok: ["şletmesi olmayan, geçmişte de olmamış ve kurmayacak olan kişi ya da proje"],
      bilinmiyor: ["amu kurumu", "Türkiye'de şubesi ve iş yeri olmayan yabancı şirket", "emin olunmayan"],
    };
    expect(Object.keys(TANIM)).toEqual([...ISLETME_TURLERI, "bilinmiyor"]);
    for (const [deger, sozler] of Object.entries(TANIM)) {
      const satir = degerler.find((s) => s.startsWith(`| \`${deger}\` |`))!;
      const parca = deger === "bilinmiyor" ? aciklama : (aciklama.split("; ").find((p) => p.includes(`${deger} = `)) ?? "");
      for (const soz of sozler) {
        expect(satir, `§6 ${deger}`).toContain(soz);
        expect(parca, `şema ${deger}`).toContain(soz);
      }
    }
    expect(bolum(6)).toContain("İşletme kapandıysa kapanmadan önceki, kurulacaksa kurulacak türü yazın; `yok` yazmayın.");
    expect(aciklama).toContain("Kapanan işletme önceki, kurulacak işletme kurulacak türü yazar");
    // Defter tutma kayıtsız söylenmez: kurumlar vergisinden muaf dernek ve vakıf işletmesi defter tutmaz (213 m.173/3-b).
    expect(bolum(6)).toContain("iktisadi işletmedir (5520 m.2/5–6) ve kurumlar vergisinden muaf değilse defter tutar (213 m.172/4, 173/3-b).");
    expect(bolum(6)).toContain("Bu iş ticari işletme sayılmıyorsa ya da sayılıp sayılmadığı bilinmiyorsa `bilinmiyor` yazar. Vergiden muaf olan da `yok` yazmaz: başka bir vergi için defter tutması gerekebilir (213 m.173 son fıkra).");
  });

  test("§2: toplu kullanım, ETBİS ve 6563 ek maddeleri satırları muhatabını doğru söyler", () => {
    const satir = (hukum: string): string => hukumSatiri(2, hukum);
    expect(satir("5651 m.7")).toContain("izin belgesi ve m.7/4 yalnız ücretli internet salonu"); // 23501 m.3/1-l, 5/1-a: kafe ve otel izin belgesi almaz
    expect(satir("5651 m.7")).toContain("`tr://yonetmelik/23501/m4`"); // filtre, iki yıllık kayıt ve kullanıcı tanımlama onları da bağlar
    for (const p of ["Her pazaryeri (ek m.1, 2/1)", "eşiği aşan pazaryeri (ek m.2/2–4, 4)", "satıcı (ek m.3)"]) expect(satir("6563 ek maddeleri"), p).toContain(p);
    for (const p of ["`tr://teblig/23842`", "m.12/1-f", "güncelliği kuşkuludur", "e-ticaret altyapısı satan yazılım şirketi"]) expect(satir("6563 m.11/4"), p).toContain(p);
  });
});
