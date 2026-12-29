// Kaynak denemesi: seçilen kümenin adımları, her biri BİR KEZ, ölçüm Worker'ı (Cloudflare çıkışı) üzerinden.
//   --kume kaynak-acma (varsayılan, Tur 7 O): Resmî Gazete ve mevzuat.gov.tr, en çok dört istek
//   --kume kurul       (Tur 7 KD): Reklam Kurulu, Rekabet Kurumu, SPK; site başına bir istek
//   --kume diyanet     (Tur 11): dini günler takvimi; robots.txt ve yıl başına bir sayfa
//   --kume yeni-kaynaklar-2 | yeni-kaynaklar-3 (Tur 13): SİTE SİTE. Her sitede önce robots.txt, kural izin veriyorsa ardından tek liste sayfası
//   --kume yeni-kaynaklar-2b (Tur 13): ilk iki kümenin devamı: üç kurulun birer örnek belgesi, yönlendirilen adresler, görünen veri uçları, bir gün sonra tek yeniden deneme
//   --kume yeni-kaynaklar-4 (Tur 17): listesi 24 Aralık'ta görülen on kaynağın birer örnek belgesi; robots.txt yenilenir, ardından tek belge
//   --kume yeni-kaynaklar-5 (Tur 17): 2. dilimin kalanı (TİHEK ucu ve bir kararı, KGK, gümrük genelgeleri) ile 3. dilimin veri uçları ve koşul sayfaları
//   --kume yeni-kaynaklar-6 (Tur 17): 3. dilimin örnekleri: AB Başkanlığı, Lahey sözleşmeleri, OpenAIRE
//   --kume yeni-kaynaklar-7 (Tur 34): HUDOC, BDDK, TCMB, CEPEJ-STAT, ICSID, Sigorta Tahkim, KDK, BTK, Sayıştay, KİK; site başına robots.txt ve tek sayfa ya da uç
//   --kume yeni-kaynaklar-8 (Tur 34): 7'de açılan sitelerde belge, arama, sayfalama ve veri ucu; Sayıştay'da jetonlu form. Aynı sitenin adımları tek robots kaydını kullanır
//   --kume yeni-kaynaklar-9 (Tur 34): yalnız BDDK, TLS köprüsünden: robots.txt ve üç mevzuat listesi
//   --kume yeni-kaynaklar-10 (Tur 34): uyarlayıcıların ölçülmeyen yanları: Sayıştay'ın süzgeçleri ve 2. sayfası, TCMB'nin bir PDF'i ve kalan bölümleri, BTK'da numarayla ve sayfalı arama
//   --kume yeni-kaynaklar-11 (Tur 34): yalnız BDDK, köprüden: kalan altı mevzuat listesi, üç belge (karar, en eski karar, taslak) ve sitenin arama formu
//   --kume yeni-kaynaklar-12 (2.12): canlıda `json_bicimi` veren HUDOC İngilizce araması ve `bolumler_okunamadi` veren iki TBB kararı
//   --kume yeni-kaynaklar-13 (2.12): HUDOC aramalarına basın bülteni dışlaması eklenmiş üç sorgu
//   --kume yeni-kaynaklar-14 (Tur 43): TÜFE oranı: TÜİK veri portalı (bülten ve ana sayfa), eski portal, kurum sayfası ve TCMB tüketici fiyatları
//   --kume yeni-kaynaklar-15 (Tur 43): TÜİK veri portalının bülten JSON'u ve son bültenler listesi, kurum sitesinin yasal uyarı sayfası
//   --kume yeni-kaynaklar-16 (Tur 43): TÜİK veri portalının iki betiği (bülten sayfasının veriyi hangi adresten aldığı)
//   --kume ad-denetimi-tbb  (Tur 17): on disiplin kararında açık kişi adı ADAYI sayılır; ekrana yalnız sayı yazılır, adaylar çıktı dizinindeki `tbb_ad_adaylari.json`dadır
//
//   node tools/olcum/deneme-kaynak-acma.mjs --kuru   --cikti <git dışı dizin>            hiçbir ağ isteği yok; planı yazar
//   node tools/olcum/deneme-kaynak-acma.mjs fihrist ara --cikti <git dışı dizin>
//   node tools/olcum/deneme-kaynak-acma.mjs kalem metin --cikti <git dışı dizin>         kalem, kaydedilmiş fihristten seçilir (elle: --sira N)
//   node tools/olcum/deneme-kaynak-acma.mjs --kume kurul reklam rekabet spk --cikti <git dışı dizin>
//   node tools/olcum/deneme-kaynak-acma.mjs --kume yeni-kaynaklar-2 hepsi --cikti <git dışı dizin>      ya da site adlarıyla: … rtuk hsk
//
// Betik yalnız yerel ölçüm Worker'ına (`http://localhost:8787/__olcum`) gider, kaynağa kendisi gitmez. Worker `OLCUM_HAM` kipinde çıkışı denetler: Cloudflare çıkışı değilse
// kaynağa gidilmez. İlk durma işaretinde `DUR.json` yazılır ve kalan adımlar bir daha çalışmaz; başarısız adım yeniden denenmez. Yazılanlar: `<adım>.bin` (özgün baytlar), `<adım>.json`.
//
// Site site kümede durma işaretleri aynıdır ama yalnız o siteyi durdurur (`<site>.DUR.json`); öbür siteler sürer. Adımlar `<site>_robots` ve `<site>_liste`dir. Robots kuralı listenin yolunu yasaklıyorsa,
// okunamadıysa (403, 5xx, ağ hatası, başka adrese yönlendirme) ya da bizden 60 sn'den uzun aralık istiyorsa liste isteği GÖNDERİLMEZ. Dosya yoksa (404; yerine HTML, ana sayfa ya da 404 sayfası) kural yoktur.
// Sitenin robots.txt'si 24 saat içinde okunduysa yeniden istenmez, eldeki kayıt geçerlidir (RFC 9309 §2.4); eskiyse yenilenir (`<ad>_robots_2`, sonra `_3`). Eski kayıtlar ezilmez; listesi gitmiş site için robots yeniden istenmez.
// Bir istek engel işareti alırsa (403, 429, 5xx, ağ hatası, CAPTCHA, engel sayfası) aynı ana makineye giden kalan istekler de gitmez; 404, yönlendirme ve beklenmeyen tür yalnız o adresi durdurur.
// Yarıda kesilen koşu aynı komutla kaldığı yerden sürer. Worker'a ulaşılamaması, Worker'ın reddi ve kapalı ham kip bütün kümeyi durdurur.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const PDF = ["application/pdf", "application/octet-stream"];
const DOCX = ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/octet-stream"];
const XML = ["application/xml", "text/xml"];
const BETIK = ["application/javascript", "text/javascript", "application/x-javascript"];
const AKSAM = Date.parse("2026-12-24T16:59:00Z"); // üç kurula 23 Aralık'taki son temastan 24 saat sonra
const ERTESI_AKSAM = Date.parse("2026-12-25T17:01:00Z"); // akşamki denemeden 24 saat sonra; deneme gecikirse `ayniSite` daha da geriye atar
const ERTESI_GUN = Date.parse("2026-12-25T09:43:00Z"); // ilk iki kümenin son isteğinden 24 saat sonra: aynı siteye günde bir kez gidilir
const OGLE_KUMESI = Date.parse("2026-12-25T09:51:06Z"); // 2b'nin son isteğinin bitişi
/** ticaret.gov.tr'ye 25 Aralık akşamı bir istek daha gider (`reklam_docx`): kaydı varsa süre ondan sayılır, yoksa planlanan saatten. */
const TICARET = { robots: "ticaret", sonTemas: Date.parse("2026-12-25T17:10:00Z"), ayniSite: ["reklam_docx_liste"] };
const BIR_SAAT_SONRA = Date.parse("2026-12-29T03:22:00+03:00"); // 7'nin son isteğinden bir saat sonra
const JSON_TURU = ["application/json", "text/html", "text/plain"]; // PHP uçları JSON'u çoğu kez text/html diye yollar
const TIHEK_KAYDI = /"karar"\s*:\s*"[^"]+/g;
/** Dilimin örnek belgesi: robots.txt'si listeninkidir, listenin kaydından 24 saat geçmeden gitmez. */
const ornekBelge = (ad, tur, ek = {}) => [`${ad}_belge`, { robots: ad, tur, ayniSite: [`${ad}_robots`, `${ad}_liste`], ...ek }];
/** `sonTemas`: kümenin sitelerine kayıtlı son temas (24 saat kuralı); hiç gidilmemişse yoktur. `yokOlabilir`: 404 durma işareti değildir. `tabloYili`: sayfa o yılın gün tablosunu taşımalıdır. `liste`: yanıtta sayılacak belge bağlantıları; sayı yalnız bilgidir, durma işareti değildir. */
const KUMELER = {
  "kaynak-acma": {
    sonTemas: Date.parse("2026-12-21T10:31:25Z"), // docs/izinler/resmi_gazete-2026-12-21.md §2
    adimlar: {
      fihrist: { hedef: "rg_fihrist", tur: "text/html" },
      ara: { hedef: "mevzuat_gov_ara", tur: "application/json" },
      kalem: { hedef: "rg_kalem_htm", tur: "text/html" },
      metin: { hedef: "mevzuat_gov_metin", tur: "text/html" },
    },
  },
  kurul: {
    sonTemas: Date.parse("2026-12-20T00:00:00+03:00"), // docs/olcum/2026-12-19-tr-f12-olcumu.md: kayıt gün düzeyinde, günün sonu alındı
    adimlar: {
      reklam: { hedef: "kurul_reklam", tur: "text/html", liste: /\/data\/[0-9a-f]{24}\/[^"'<>]+\.(?:pdf|docx?|zip)/gi },
      rekabet: { hedef: "kurul_rekabet", tur: "text/html", liste: /\/Karar\?kararId=[0-9a-f-]{36}/gi },
      spk: { hedef: "kurul_spk", tur: "text/html", liste: /\/data\/[0-9a-f]{24}\/[^"'<>]+\.pdf/gi },
    },
  },
  diyanet: {
    sonTemas: Date.parse("2026-12-24T00:55:16Z"), // son istek (`aralik`), kümenin kendi kaydı
    adimlar: {
      robots: { hedef: "diyanet_robots", tur: "text/plain", yokOlabilir: true },
      // Yıl adresleri sitenin menüsünden (kayıtlı ana sayfa, 2026-12-24). 2017–2021 menüde ayrı sayfa değildir: `aralik` («1900-2027 Dini Günler»).
      ...Object.fromEntries(["2022", "2023", "2024", "2025", "2026"].map((yil) => [yil, { hedef: "diyanet_yil", tur: "text/html", parametreler: { yil }, tabloYili: yil }])),
      2027: { hedef: "diyanet_gunler", tur: "text/html", parametreler: { icerik: "154" }, tabloYili: "2027" },
      2028: { hedef: "diyanet_gunler", tur: "text/html", parametreler: { icerik: "185" }, tabloYili: "2028" },
      aralik: { hedef: "diyanet_aralik", tur: "text/html" },
    },
  },
  // Site alanları (2b): `robots` / `belge`: hedefi ve robots kaydı başka addan alınır (`kurul_<ad>_robots`, `kurul_<ad>_liste`); `acilis`: bundan önce istek gitmez; `ayniSite`: aynı siteye giden adımlar, sonuncusunun kaydından 24 saat geçmeden de gitmez; `tur` birden çok olabilir.
  // Site başına en çok bir belge isteği (EPDK: betiği ve gösterdiği veri ucu); robotsla birlikte bir günde en çok iki istek (EPDK üç).
  "yeni-kaynaklar-2b": {
    siteler: {
      reklam_belge: { robots: "ticaret", tur: PDF, acilis: AKSAM },
      rekabet_belge: { robots: "rekabet", tur: PDF, acilis: AKSAM },
      spk_belge: { robots: "spk", tur: PDF, acilis: AKSAM },
      reklam_docx: { robots: "ticaret", tur: DOCX, acilis: ERTESI_AKSAM, ayniSite: ["ticaret_robots", "ticaret_liste", "reklam_belge_liste"] },
      tihek_www: { acilis: ERTESI_GUN },
      kgk_2: { robots: "kgk", belge: "kgk", acilis: ERTESI_GUN },
      epdk_betik: { robots: "epdk", tur: BETIK, acilis: ERTESI_GUN },
      epdk_veri: { robots: "epdk", tur: ["application/json", "text/html"], acilis: ERTESI_GUN },
      bedk_2: { robots: "bedk", acilis: ERTESI_GUN },
      sigorta_tahkim_2: { robots: "sigorta_tahkim", tur: BETIK, acilis: ERTESI_GUN },
      cellar_op: { tur: ["application/sparql-results+json", "application/json"], acilis: ERTESI_GUN },
      ilo_normlex: { acilis: ERTESI_GUN },
      tbmm_oai: { tur: XML, acilis: ERTESI_GUN },
      untc_2: { robots: "untc", acilis: ERTESI_GUN },
      dagm_2: { robots: "dagm", acilis: ERTESI_GUN },
      clout_2: { robots: "clout", acilis: ERTESI_GUN },
      oecd_2: { robots: "oecd", tur: BETIK, acilis: ERTESI_GUN },
      cepej: { robots: "coe", acilis: ERTESI_GUN },
      izmir_2: { robots: "izmir", tur: XML, acilis: ERTESI_GUN },
      konya_2: { robots: "konya", tur: XML, acilis: ERTESI_GUN },
      cte_2: { robots: "cte", acilis: ERTESI_GUN },
      tuik_2: { robots: "tuik", tur: BETIK, acilis: ERTESI_GUN },
      tr_dizin_2: { robots: "tr_dizin", tur: BETIK, acilis: ERTESI_GUN },
      // 24 Aralık'ta 522, 504 ya da zaman aşımı verenler: bir kez daha
      kdk_2: { robots: "kdk", belge: "kdk", acilis: ERTESI_GUN },
      masak_2: { robots: "masak", belge: "masak", acilis: ERTESI_GUN },
      tnb_2: { robots: "tnb", belge: "tnb", acilis: ERTESI_GUN },
      seddk_2: { robots: "seddk", belge: "seddk", acilis: ERTESI_GUN },
      ibb_2: { robots: "ibb", acilis: ERTESI_GUN },
      seffaf_ankara_2: { robots: "seffaf_ankara", belge: "seffaf_ankara", acilis: ERTESI_GUN },
      bilgi_arsiv_2: { robots: "bilgi_arsiv", belge: "bilgi_arsiv", acilis: ERTESI_GUN },
    },
  },
  "yeni-kaynaklar-4": {
    sonTemas: Date.parse("2026-12-24T09:35:04Z"), // on siteden sonuncusunun (yok) liste isteği; her site ayrıca kendi kaydına bakar
    siteler: Object.fromEntries([
      ornekBelge("rtuk", "text/html"),
      ornekBelge("hsk", PDF),
      ornekBelge("tbb", "text/html"),
      ornekBelge("csgb", PDF),
      ornekBelge("uyusmazlik", PDF),
      ornekBelge("cigm", PDF),
      ornekBelge("higm", PDF),
      ornekBelge("adb", PDF),
      ornekBelge("bilirkisilik", PDF),
      ornekBelge("yok", PDF),
    ]),
  },
  // `once`: o adım kayıt (`liste`) vermeden istek gitmez.
  "yeni-kaynaklar-5": {
    sonTemas: OGLE_KUMESI,
    siteler: {
      tihek_veri: { robots: "tihek_www", tur: JSON_TURU, liste: TIHEK_KAYDI },
      tihek_suz: { robots: "tihek_www", tur: JSON_TURU, liste: TIHEK_KAYDI, once: "tihek_veri" },
      tihek_belge: { robots: "tihek_www", tur: PDF, once: "tihek_veri" },
      kgk_pdf: { robots: "kgk", tur: PDF },
      kgk_html: { robots: "kgk" },
      ilo_yeni: { robots: "ilo_normlex", liste: /\bC\d{3}\b/g },
      tbmm_kayit: { robots: "tbmm_oai", tur: XML, liste: /<identifier>[^<]+/g },
      tuik_harita: { robots: "tuik", tur: XML, liste: /<loc>[^<]+/g },
      konya_harita: { robots: "konya", belge: "konya_2", tur: XML, liste: /<loc>[^<]+/g },
      tr_dizin_uc: { tur: JSON_TURU, liste: /"_id"\s*:\s*"[^"]+/g },
      tr_dizin_kosul: {},
      bm_kosul: {},
      gumruk_yil: TICARET,
      gumruk_belge: { ...TICARET, tur: PDF },
    },
  },
  "yeni-kaynaklar-6": {
    sonTemas: Date.parse("2026-12-24T09:38:05Z"), // iki sitenin son liste isteği (hcch)
    siteler: Object.fromEntries([
      ornekBelge("ab_baskanligi", PDF),
      ornekBelge("hcch", "text/html", { liste: /status-table\/[a-z]+\/\?c?sid=\d+/g }),
      ["openaire", { tur: "application/json", liste: /"mainTitle"\s*:\s*"[^"]+/g }],
    ]),
  },
  // Kullanıcı onayı (2026-12-29): yalnız kendi kullanımı için deneme. GİB (`Disallow: /`) ve EPDK (iki kez 418) yoktur. `coe` ve `sigorta_tahkim` robots hedefleri eski kümelerindir.
  "yeni-kaynaklar-7": {
    sonTemas: Date.parse("2026-12-22T00:00:00+03:00"), // kaynak haritası, 21 Aralık: gün düzeyinde, günün sonu alındı
    siteler: {
      hudoc: { tur: JSON_TURU, liste: /"itemid"\s*:\s*"[^"]+/g },
      bddk: { liste: /\/Mevzuat\/(?:DokumanGetir|Detay)\/\d+/g },
      tcmb: { liste: /\/wps\/wcm\/connect\/[^"'<>\s]+\.pdf/gi },
      cepej: { robots: "coe", belge: "cepej_stat", sonTemas: OGLE_KUMESI }, // `kurul_cepej_liste` 2b kümesinin başka adresidir
      icsid: { liste: /case-detail\?CaseNo=[^"'&<>]+/gi },
      sigortatahkim: { robots: "sigorta_tahkim", tur: PDF, sonTemas: OGLE_KUMESI },
      kdk: { sonTemas: OGLE_KUMESI },
      btk: {},
      sayistay: { liste: /\/KararlarDaire\/Detay\/\d+/g },
      kik: {},
    },
  },
  // `sonTemas`: 7'nin koşusu. Aynı gün ikinci kez gidilir (kullanıcının oturumu, 29 Aralık): bekleme bir saattir (`acilis`).
  "yeni-kaynaklar-8": {
    sonTemas: Date.parse("2026-12-29T02:22:00+03:00"),
    siteler: Object.fromEntries(
      Object.entries({
        // `liste`: başvurunun adı görünüyorsa gelen sayfa karardır; karardaki «erişim engellendi» engel sayılmaz.
        hudoc_belge: { robots: "hudoc", liste: /KORKMAZ/g },
        hudoc_basvuru: { robots: "hudoc", tur: JSON_TURU, liste: /"itemid"\s*:\s*"[^"]+/g },
        hudoc_konu: { robots: "hudoc", tur: JSON_TURU, liste: /"itemid"\s*:\s*"[^"]+/g },
        hudoc_kimlik: { robots: "hudoc", tur: JSON_TURU, liste: /"itemid"\s*:\s*"[^"]+/g },
        hudoc_yedek: { robots: "hudoc", tur: JSON_TURU, liste: /"itemid"\s*:\s*"[^"]+/g },
        tcmb_odeme: { robots: "tcmb", liste: /\/wps\/wcm\/connect\/[^"'<>\s]+\.pdf/gi },
        tcmb_kambiyo: { robots: "tcmb", liste: /\/wps\/wcm\/connect\/[^"'<>\s]+\.pdf/gi },
        btk_ikinci: { robots: "btk", liste: /\/s3\/[^"'\\<>\s]+\.pdf/g },
        btk_arama: { robots: "btk", liste: /\/s3\/[^"'\\<>\s]+\.pdf/g },
        btk_karar: { robots: "btk", tur: PDF },
        sayistay_ara: { robots: "sayistay", tur: JSON_TURU, liste: /"Id"\s*:\s*\d+/g },
        cepej_profil: { robots: "coe" },
        cepej_rm: { tur: PDF },
        icsid_betik: { robots: "icsid", tur: BETIK, liste: /["'`]\/[a-z][^"'`\s]*["'`]/gi },
      }).map(([ad, alanlar]) => [ad, { ...alanlar, acilis: BIR_SAAT_SONRA }]),
    ),
  },
  // `sonTemas`: 7'deki 526. Aynı gün köprüden bir kez daha: bekleme bir saattir (`acilis`).
  "yeni-kaynaklar-9": {
    sonTemas: Date.parse("2026-12-29T02:20:00+03:00"),
    siteler: Object.fromEntries(
      ["55", "58", "49"].map((no) => [`bddk_${no}`, { robots: "bddk_kopru", liste: /\/Mevzuat\/(?:DokumanGetir|Detay)\/\d+/g, acilis: Date.parse("2026-12-29T03:20:00+03:00") }]),
    ),
  },
  // `sonTemas`: 8'in koşusu; aynı gün üçüncü kez gidilir, bekleme bir saattir (`acilis`).
  "yeni-kaynaklar-10": {
    sonTemas: Date.parse("2026-12-29T03:26:00+03:00"),
    siteler: Object.fromEntries(
      Object.entries({
        ...Object.fromEntries(["ilam", "kararno", "sayfa", "yil"].map((a) => [`sayistay_${a}`, { robots: "sayistay", tur: JSON_TURU, liste: /"Id"\s*:\s*\d+/g }])),
        tcmb_belge: { robots: "tcmb", tur: PDF },
        ...Object.fromEntries(["bankacilik", "disticaret", "emisyon", "iscidoviz", "piyasalar", "istatistik", "operasyon", "tarife", "esas", "kanun6493"].map((a) => [`tcmb_${a}`, { robots: "tcmb", liste: /\/wps\/wcm\/connect\/[^"'<>\s]+\.pdf/gi }])),
        ...Object.fromEntries(["numara", "sayfali", "sonucsuz"].map((a) => [`btk_${a}`, { robots: "btk", liste: /\/s3\/[^"'\\<>\s]+\.pdf/g }])),
      }).map(([ad, alanlar]) => [ad, { ...alanlar, acilis: Date.parse("2026-12-29T04:30:00+03:00") }]),
    ),
  },
  // `sonTemas`: 9'un koşusu (05.44). Aynı gün bir kez daha, bir saat sonra (`acilis`). Belgenin PDF mi Word mü olduğu bilinmiyor: tür geniş tutulur.
  "yeni-kaynaklar-11": {
    sonTemas: Date.parse("2026-12-29T05:44:00+03:00"),
    siteler: Object.fromEntries(
      [
        ...["50", "51", "52", "54", "56", "63"].map((no) => [no, { liste: /\/Mevzuat\/(?:DokumanGetir|Detay)\/\d+/g }]),
        ...["karar", "eski", "taslak"].map((ad) => [ad, { tur: [...PDF, ...DOCX, "application/msword", "text/html"] }]),
        ["arama", { liste: /\/Mevzuat\/(?:DokumanGetir|Detay)\/\d+/g }], // formun adresi ham sayfadan: `GET /Home/Ara?metin=`
      ].map(([ad, alanlar]) => [`bddk_${ad}`, { robots: "bddk_kopru", ...alanlar, acilis: Date.parse("2026-12-29T06:45:00+03:00") }]),
    ),
  },
  // `sonTemas`: 2.11'in canlı denemesi (06.4x). Aynı gün bir saat sonra (`acilis`).
  "yeni-kaynaklar-12": {
    sonTemas: Date.parse("2026-12-29T06:50:00+03:00"),
    siteler: Object.fromEntries(
      Object.entries({
        hudoc_ing: { robots: "hudoc", tur: JSON_TURU, liste: /"itemid"\s*:\s*"[^"]+/g },
        tbb_169: { robots: "tbb" },
        tbb_233: { robots: "tbb" },
      }).map(([ad, alanlar]) => [ad, { ...alanlar, acilis: Date.parse("2026-12-29T07:50:00+03:00") }]),
    ),
  },
  // `sonTemas`: 12'nin koşusu (07.50). Aynı gün bir saat sonra (`acilis`).
  "yeni-kaynaklar-13": {
    sonTemas: Date.parse("2026-12-29T07:51:00+03:00"),
    siteler: Object.fromEntries(
      ["ing", "konu", "appno"].map((ad) => [`hudoc_haric_${ad}`, { robots: "hudoc", tur: JSON_TURU, liste: /"itemid"\s*:\s*"[^"]+/g, acilis: Date.parse("2026-12-29T08:51:00+03:00") }]),
    ),
  },
  // TÜFE oranı (kira artışı, TBK m.344). TÜİK siteleri için saat koşulu yok; TCMB'ye son temas 2.12 sonrası canlı denemeler (en geç 09.36): bir saat sonra. `/api/` hedefi yoktur.
  "yeni-kaynaklar-14": {
    sonTemas: Date.parse("2026-12-29T09:36:00+03:00"),
    siteler: {
      tuik_bulten: { robots: "tuik", acilis: 0 },
      tuik_ana: { robots: "tuik", liste: /\/press\/\d+/g, acilis: 0 },
      tuik_eski: { acilis: 0 },
      tuik_kurum: { acilis: 0 },
      tcmb_tufe: { robots: "tcmb", acilis: Date.parse("2026-12-29T10:36:00+03:00") },
    },
  },
  // `sonTemas`: 14'ün koşusu (09.43). Aynı gün bir saat sonra (`acilis`). Robots kayıtları 14'ünkilerdir (`tuik`: `Allow: /`; `tuik_kurum`: 404). İstekler ek üst bilgisizdir; 403 dönerse sonuç odur.
  "yeni-kaynaklar-15": {
    sonTemas: Date.parse("2026-12-29T09:43:00+03:00"),
    siteler: Object.fromEntries(
      Object.entries({
        tuik_bulten_api: { robots: "tuik", tur: JSON_TURU },
        tuik_son_api: { robots: "tuik", tur: JSON_TURU },
        tuik_yasal: { robots: "tuik_kurum" },
      }).map(([ad, alanlar]) => [ad, { ...alanlar, acilis: Date.parse("2026-12-29T10:44:00+03:00") }]),
    ),
  },
  // `sonTemas`: 15'in koşusu (10.45); oradaki iki uç 404 verdi. Betikler bülten sayfasının (14) kendi yüklediği dosyalardır.
  "yeni-kaynaklar-16": {
    sonTemas: Date.parse("2026-12-29T10:45:30+03:00"),
    siteler: Object.fromEntries(["tuik_betik", "tuik_betik_adres"].map((ad) => [ad, { robots: "tuik", tur: ["text/javascript", "application/javascript", "application/x-javascript"], acilis: Date.parse("2026-12-29T11:46:00+03:00") }])),
  },
  // `tbb_belge` (2148) 25 Aralık'ta okundu: kaydı çıktı dizinindeyse yeniden istenmez, denetime girer.
  "ad-denetimi-tbb": {
    sonTemas: Date.parse("2026-12-25T10:05:38Z"),
    adDosyasi: "tbb_ad_adaylari.json",
    siteler: Object.fromEntries(["belge", "2149", "2147", "2115", "2118", "2123", "2124", "2125", "2126", "2127"].map((no) => [`tbb_${no}`, { robots: "tbb", liste: /<article class="dk-doc"/g }])),
  },
  // Hedef kimlikleri addan kurulur: `kurul_<site>_robots`, `kurul_<site>_liste` (hedefi olmayan sitede yalnız robots okunur). Site alanları: `liste` (sayılacak bağlantı), `tur`, `sonTemas`.
  "yeni-kaynaklar-2": {
    sonTemas: Date.parse("2026-12-22T00:00:00+03:00"), // kaynak haritası, 21 Aralık: gün düzeyinde, günün sonu alındı
    siteler: {
      ticaret: { sonTemas: Date.parse("2026-12-23T16:58:42Z") }, // docs/olcum/2026-12-23-kurul-siteleri.md
      rekabet: { sonTemas: Date.parse("2026-12-23T16:58:50Z") },
      spk: { sonTemas: Date.parse("2026-12-23T16:58:58Z") },
      rtuk: { liste: /\/UstKurulKarar\/Detay\/\d+/gi },
      epdk: { liste: /DownloadDocument\?id=[^"'&<>]+/gi },
      kdk: {},
      tihek: {},
      tbb: { liste: /\/disiplin-kararlari\/\d+/gi },
      hsk: {},
      bedk: {},
      seddk: {},
      ysk: {},
      uyusmazlik: {},
      sigorta_tahkim: {},
      csgb: {},
      cigm: {},
      higm: {},
      adb: {},
      bilirkisilik: {},
      tnb: {},
      masak: {},
      kgk: {},
      yok: {},
      meb: {},
    },
  },
  "yeni-kaynaklar-3": {
    sonTemas: Date.parse("2026-12-22T00:00:00+03:00"),
    siteler: {
      tbmm: {},
      cellar: {},
      coe: {},
      hudoc_exec: {},
      untc: {},
      ohchr_juris: {},
      tbinternet: {},
      ilo: {},
      dagm: {},
      ab_baskanligi: {},
      unctad: {},
      wto: {},
      clout: {},
      hcch: {},
      oecd: {},
      ibb: { tur: "application/json" },
      izmir: { tur: "application/json" },
      konya: { tur: "application/json" },
      seffaf_ankara: {},
      rayp: {},
      cte: {},
      aym_istatistik: {},
      tuik: {},
      etbis: {},
      vgm: {},
      tr_dizin: {},
      aperta: { tur: "application/json" },
      bilgi_arsiv: {},
      taad: {},
    },
  },
};
const BELGE_BAGLANTISI = /href\s*=\s*(?:["'][^"']+|[^\s"'>]+)\.(?:pdf|docx?|zip)(?=["'?#\s>])/gi; // tırnaksız href de sayılır (hsk.gov.tr)
const VARSAYILAN_UC = "http://localhost:8787/__olcum";
/** Worker'ın kaynağa GİTMEDEN verdiği retler: adım harcanmış sayılmaz, düzeltilip yeniden çalıştırılabilir. */
const YEREL_RET = /^(bulunamadi|kova_kapali|ham_kipi_gerekli|cikis_cloudflare_degil|hiz_siniri|izin_listesi_disi|kopru_yok|parametre_eksik:.*|yapilandirma: .*)$/;
/** 200 ile de gelebilen engel sayfaları (F5, Cloudflare ve benzerleri); küçük harfli gövdede aranır. */
const WAF = ["request rejected", "the requested url was rejected", "support id", "access denied", "just a moment", "_cf_chl_opt", "attention required", "erişim engellen", "erişiminiz engellen"];

const { values: s, positionals } = parseArgs({
  allowPositionals: true,
  options: { kume: { type: "string", default: "kaynak-acma" }, kuru: { type: "boolean" }, cikti: { type: "string" }, sira: { type: "string" }, uc: { type: "string", default: VARSAYILAN_UC }, simdi: { type: "string" } },
});
/** Asıl uçta her zaman 6 sn; yalnız testlerin sahte ucunda kısaltılabilir. */
const ARALIK_MS = s.uc === VARSAYILAN_UC ? 6000 : Number(process.env.OLCUM_TEST_ARALIK_MS ?? 6000);
const EN_UZUN_ARALIK_MS = 60_000;
/** `--simdi` yalnız testlerin sahte ucunda geçerlidir: asıl uçta saat kaydırılıp bekleme kuralı aşılamaz. */
const simdi = () => (s.simdi && s.uc !== VARSAYILAN_UC ? Date.parse(s.simdi) : Date.now());
if (s.simdi && s.uc === VARSAYILAN_UC) console.log("--simdi yok sayıldı (yalnız test ucunda)");
const cik = (ileti, kod = 1) => {
  console.log(ileti);
  process.exit(kod);
};
if (!Object.hasOwn(KUMELER, s.kume)) cik(`bilinmeyen küme: ${s.kume} (var olanlar: ${Object.keys(KUMELER).join(", ")})`);
const { sonTemas: SON_TEMAS, adimlar: ADIMLAR, siteler: SITELER, adDosyasi: AD_DOSYASI } = KUMELER[s.kume];
if (!s.cikti) cik("--cikti <git dışı dizin> gerekli");
const DIZIN = resolve(s.cikti);
const yol = (ad) => join(DIZIN, ad);
const uyu = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Kaydedilmiş fihristten ilk yönetmelik/tebliğ kalemi (HTM). Atama, karar ve ilan kalemleri kişi adı taşıyabilir: seçilmez. */
function kalemSec() {
  const html = new TextDecoder("windows-1254").decode(readFileSync(yol("fihrist.bin")));
  const adaylar = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']?[^"'>\s]*20261218-(\d{1,3})\.htm["']?[^>]*>([\s\S]*?)<\/a>/gi)].map(([, sira, ic]) => ({
    sira,
    baslik: ic.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim(),
  }));
  return (
    adaylar.find(({ baslik }) => {
      const k = baslik.toLocaleLowerCase("tr"); // `İ` → `i`: büyük harfli başlık da eşleşsin
      return /yönetmeli|tebliğ/.test(k) && !/atama|görevden|kararı(?!\p{L})|ilan|disiplin/u.test(k);
    }) ?? null
  );
}

/** Diyanet sitesi bulamadığı adrese 200 ile ana sayfasını verir; menüde yıl birkaç kez geçer, tabloda her satırda. */
function yilTablosuVar(bayt, yil) {
  const metin = bayt.toString("utf-8").replace(/<[^>]*>/g, "").replace(/\s+/g, "");
  return metin.split(yil).length - 1 >= 15 && metin.includes("KURBANBAYRAMI");
}

/** Yalnız o adresin sorunu: site bizi engellemiş sayılmaz. */
const ADRES_SORUNU = /^(?:HTTP (?:3\d\d|404|410)$|beklenmeyen içerik türü|boş gövde)/;

/** `kayitVar`: aranan kayıt gövdede görünüyor; engel sayfası sözcükleri (bir kararda «erişim engellendi») artık işaret değildir. */
function durmaIsareti(y, bayt, { tur, yokOlabilir, tabloYili, kayitVar }) {
  if (y.hata) return `ağ hatası: ${y.hata}`;
  if (yokOlabilir && y.http_kodu === 404) return null;
  if (y.http_kodu !== 200) return `HTTP ${y.http_kodu}`;
  const betik = BETIK.includes(y.icerik_turu); // betik dosyasında «captcha» ya da «access denied» geçmesi engel sayfası olduğunu göstermez
  if (y.captcha_isaretleri.length > 0 && !betik) return `CAPTCHA işareti: ${y.captcha_isaretleri.join(", ")}`;
  if (y.ham.basliklar["cf-mitigated"]) return "cf-mitigated başlığı";
  const turu = ![tur].flat().includes(y.icerik_turu) ? `beklenmeyen içerik türü: ${y.icerik_turu}` : bayt.length === 0 ? "boş gövde" : null;
  if (betik || kayitVar) return turu;
  const metin = `${new TextDecoder("utf-8").decode(bayt.subarray(0, 65536))}\n${new TextDecoder("windows-1254").decode(bayt.subarray(0, 65536))}`.toLowerCase();
  const iz = WAF.find((w) => metin.includes(w));
  if (iz) return `engel sayfası izi: ${iz}`; // PDF beklenirken gelen engel sayfası da engeldir, yanlış tür değil
  if (turu) return turu;
  return tabloYili && !yilTablosuVar(bayt, tabloYili) ? `${tabloYili} tablosu yok (ana sayfa ya da başka sayfa döndü)` : null;
}

/**
 * Adımı BİR KEZ gönderir ve yanıtı yazar. Worker'a ulaşılamadıysa, Worker reddettiyse ya da ham kip kapalıysa betik biter: bunlar siteyle ilgili değildir. İlk ikisinde kaynağa gidilmemiştir, hak harcanmaz.
 */
function gonder(ad, { hedef, liste }, parametreler, aralikMs = ARALIK_MS) {
  const govde = { hedef_kimligi: hedef, ...(parametreler ? { parametreler } : {}) };
  const son = existsSync(yol("son.txt")) ? Number(readFileSync(yol("son.txt"), "utf8")) : 0;
  uyu(Math.max(0, son + aralikMs - Date.now()));

  const zaman = new Date(simdi()).toISOString();
  writeFileSync(yol(`${ad}.gonderildi`), zaman);
  let y = null;
  let cikti = "";
  try {
    // curl: 21 Aralık'ta PowerShell istemcisini wrangler «Disallowed remote preview request» ile reddetti, curl çalıştı.
    cikti = execFileSync("curl", ["-sS", "--max-time", "60", "-X", "POST", "-H", "content-type: application/json", "--data-binary", JSON.stringify(govde), s.uc], { encoding: "utf8", maxBuffer: 32 << 20 });
    y = JSON.parse(cikti);
  } catch (hata) {
    if (hata.status === 7 || /Disallowed remote preview request/.test(cikti)) {
      rmSync(yol(`${ad}.gonderildi`));
      cik(`${ad}: ölçüm Worker'ına ulaşılamadı; kaynağa gidilmedi`);
    }
    y = { hata: `yerel yanıt okunamadı (${hata.name})` };
  } finally {
    writeFileSync(yol("son.txt"), String(Date.now()));
  }
  if (typeof y.http_kodu === "undefined" && YEREL_RET.test(y.hata ?? "")) {
    rmSync(yol(`${ad}.gonderildi`));
    cik(`${ad}: Worker reddetti (${y.hata}); kaynağa gidilmedi`);
  }
  const bayt = Buffer.from(y.ham?.govde_b64 ?? "", "base64");
  if (y.ham) {
    writeFileSync(yol(`${ad}.bin`), bayt);
    delete y.ham.govde_b64;
  }
  const baglanti = liste && new Set(bayt.toString("latin1").match(liste)).size;
  writeFileSync(yol(`${ad}.json`), `${JSON.stringify({ adim: ad, zaman_utc: zaman, istek: govde, yanit: y, liste_baglantisi: baglanti }, null, 2)}\n`);
  console.log(`${ad}: HTTP ${y.http_kodu ?? "-"}, ${y.icerik_turu ?? "-"}, ${bayt.length} bayt, ${y.sure_ms ?? "-"} ms${liste ? `, liste: ${baglanti} bağlantı` : ""}`);
  if (!y.ham && !y.hata) dur("DUR.json", ad, "ham yanıt yok (OLCUM_HAM kapalı)");
  return { y, bayt, baglanti };
}

function dur(dosya, ad, neden, engel) {
  writeFileSync(yol(dosya), `${JSON.stringify({ adim: ad, zaman_utc: new Date().toISOString(), neden, engel }, null, 2)}\n`);
  if (dosya === "DUR.json") cik(`DUR: ${neden}. Kalan istek atılmaz, yeniden denenmez.`, 2);
}

// --- robots.txt (RFC 9309) ------------------------------------------------------------------------------

const UA_ADI = "loop-hukuk-altyapi";
/** Robots yanıtı: `dur` (kural okunamadı: liste gitmez) ya da `metin` (`null`: dosya yok, kural yok). */
function robotsOku(y, bayt, host) {
  if (y.hata) return { dur: `ağ hatası: ${y.hata}` };
  const kod = y.http_kodu;
  if (kod === 404 || kod === 410) return { metin: null };
  if (kod >= 300 && kod < 400) {
    const hedef = URL.parse(y.ham.basliklar.location ?? "", `https://${host}/robots.txt`);
    const ayniSite = hedef !== null && hedef.host.replace(/^www\./, "") === host.replace(/^www\./, "");
    return ayniSite && /^\/(?:$|(?:.*\/)?(?:404\b|[a-z_-]*404(?:\.[a-z]+)?\/?$))/i.test(hedef.pathname) ? { metin: null } : { dur: `robots.txt yönlendirdi (kural okunmadı): ${hedef?.href ?? "adres yok"}` };
  }
  const isaret = bayt.length === 0 && kod === 200 ? null : durmaIsareti(y, bayt, { tur: y.icerik_turu });
  if (isaret) return { dur: `robots.txt: ${isaret}` };
  const metin = new TextDecoder("utf-8").decode(bayt); // BOM'u atar
  return { metin: /^\s*</.test(metin) ? null : metin };
}

/** Bize uygulanan kurallar: adımız geçen gruplar, yoksa `*` grupları. Ardışık User-agent satırları tek gruptur; aralarındaki tanınmayan satır (Crawl-delay) grubu bölmez. */
function robotsKurallari(metin) {
  const gruplar = [];
  let kuralGoruldu = true;
  for (const satir of metin.split(/\r\n|\r|\n/)) {
    const e = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(satir.replace(/#.*$/, ""));
    if (e === null) continue;
    const [alan, deger] = [e[1].toLowerCase(), e[2]];
    if (alan === "user-agent") {
      if (kuralGoruldu) gruplar.push({ adlar: [], kurallar: [], aralikMs: 0 });
      kuralGoruldu = false;
      gruplar.at(-1).adlar.push(deger.toLowerCase());
    } else if (gruplar.length > 0 && (alan === "allow" || alan === "disallow")) {
      kuralGoruldu = true;
      if (deger !== "") gruplar.at(-1).kurallar.push({ izin: alan === "allow", kalip: deger });
    } else if (gruplar.length > 0 && alan === "crawl-delay" && Number(deger) > 0) {
      gruplar.at(-1).aralikMs = Number(deger) * 1000;
    }
  }
  const bizim = gruplar.filter((g) => g.adlar.includes(UA_ADI));
  const uyan = bizim.length > 0 ? bizim : gruplar.filter((g) => g.adlar.includes("*"));
  return { kurallar: uyan.flatMap((g) => g.kurallar), aralikMs: Math.max(0, ...uyan.map((g) => g.aralikMs)) };
}

/** Yolu yasaklayan kural ya da `null`. En uzun kalıp kazanır, eşitlikte izin. */
function yasaklayanKural(kurallar, adres) {
  const coz = (metin) => {
    try {
      return decodeURI(metin);
    } catch {
      return metin;
    }
  };
  const hedef = coz(adres.pathname + adres.search);
  const uyan = kurallar.filter(({ kalip }) => new RegExp(`^${coz(kalip).replace(/[.+?^{}()|[\]\\]|\$(?!$)/g, "\\$&").replace(/\*+/g, ".*")}`, "u").test(hedef));
  const kazanan = uyan.sort((a, b) => b.kalip.length - a.kalip.length || Number(b.izin) - Number(a.izin))[0];
  return kazanan === undefined || kazanan.izin ? null : kazanan.kalip;
}

// --- kişi adı denetimi ----------------------------------------------------------------------------------
// Kaba kalıplar: aday, kişi adı DEMEK DEĞİLDİR (yer ve kurum adı da uyar), sıfır aday da «ad yok» demek değildir (küçük harfle yazılmış ya da yaygın olmayan tek ad görülmez).

const VARLIKLAR = { nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
const YAYGIN_ADLAR = `Ahmet Mehmet Mustafa Ali Hüseyin Hasan İbrahim İsmail Osman Yusuf Murat Ömer Ramazan Halil Süleyman Abdullah Mahmut Recep Salih Fatih Kadir Emre Hakan Serkan Burak Cem Kemal Volkan
  Selim Tolga Onur Gökhan Kerem Arda Mert Fatma Ayşe Emine Hatice Zeynep Elif Meryem Şerife Zehra Sultan Hanife Merve Esra Özlem Hülya Yasemin Büşra Kübra Selin Ebru Tuğba Gamze Derya Pınar Sibel Seda
  Gizem Aslı Ceren Dilara Melike Sevgi Songül Leyla`.split(/\s+/);
/** Ad olmayan kurum ve usul sözcükleri; ek almış yazımları da uyar (`Kurulunun`), türemişleri uymaz (`Türkoğlu` addır). Ad da olabilen sözcük (`Adalet`, `Eylül`, `Kural`) yazılmaz. */
const AD_DEGIL = `türkiye türk cumhuriyet ankara istanbul izmir avrupa millet meclis baro barolar birlik birliğ kurul başkan başkanlık başkanlığ disiplin avukat avukatlık avukatlığ kanun yasa yönetmelik yönetmeliğ tebliğ
  meslek madde fıkra bent mahkeme yargıtay danıştay daire ceza hukuk genel asliye ağır sulh icra iflas idare vergi bölge adliye savcı savcılık savcılığ başsavcı başsavcılık başsavcılığ bakanlık bakanlığ müdür müdürlük
  müdürlüğ hâkim hakim resmî resmi gazete karar esas tarih sayı dosya numara şikâyet şikayet şikâyetli şikayetli şikâyetçi şikayetçi müşteki sanık davacı davalı vekil müvekkil müdafi taraf tanık itiraz gerekçe sonuç hüküm
  konu özet usul temyiz istinaf dava soruşturma kovuşturma uyarma kınama anayasa sözleşme medeni borçlar ticaret muhakeme muhakemeleri noter banka şirket limited anonim üye sayın stajyer
  görev kötüye kullanma kullanmak güveni ihmal suretiyle nedeniyle tedbiren geçici işten meslekten çıkarma çıkarılma yasaklama yasaklanma verilmesine yer olmadığına sahtecilik dolandırıcılık asgari ücret tarife kuralları
  ve ile bu bir olarak ancak ayrıca her av dr prof doç no ltd şti aş tc tcmb tbb uyap cmk hmk tck tmk tbk aym aihm aihs`.split(/\s+/);
const EK = "(?:l[ae]r)?(?:s?[ıiuü])?(?:n?[ıiuü]n|[ny]?[ae]|n?[dt][ae]n?|y?l[ae]|[ny][ıiuü])?";
const KURUM_SOZCUGU = new RegExp(`^(?:${AD_DEGIL.join("|")})${EK}$`, "u");
const UST = "A-ZÇĞİÖŞÜÂÎÛ";
const SOZCUK = `[${UST}]\\p{L}+(?:-[${UST}]\\p{L}+)?`;
const kucuk = (sozcuk) => sozcuk.toLocaleLowerCase("tr");
const YAYGIN = new Set(YAYGIN_ADLAR.map(kucuk));
/** Tek sözcüğü de aday yapan komşular: önünde unvan, sıfat ya da baş harf; ardında baş harf ya da «isimli», «Bey». */
const ONUNDE = /(?:(?<!\p{L})(?:Av|Dr|Prof|Doç|Stj|\p{Lu})\.|(?<!\p{L})(?:avukat|sayın|stajyer|hâkim|hakim|savcı|noter|(?:şik[âa]yet|dava)(?:l[ıi]|c[ıi]|ç[ıi])|müşteki|sanık|tanık|müvekkili?|vekili?)) ?$/iu;
const ARDINDA = /^["”»'’]? ?(?:\p{Lu}\.|(?:isimli|adlı|Bey|Hanım|BEY|HANIM)(?!\p{L}))/u;

/** Kararın düz metni; karar metni bulunamadıysa ya da bir harf çözülemediyse `null` (sayfa «adsız» sayılmaz). */
function kararMetni(bayt) {
  const govde = /<article class="dk-doc"[^>]*>([^]*?)<\/article>/.exec(bayt.toString("utf-8"))?.[1];
  if (govde === undefined) return null;
  const metin = govde
    .replace(/<\/?(?:p|div|br|h\d|li|tr|td)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (ham, on6, on, ad) => (ad ? (VARLIKLAR[ad.toLowerCase()] ?? ham) : String.fromCodePoint(parseInt(on6 ?? on, on6 ? 16 : 10))))
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, "") // adı bölen görünmez karakterler
    .replace(/[^\S\n]+/g, " ")
    .normalize("NFC");
  return metin.trim().length < 500 || /&[a-z]+;/i.test(metin) ? null : metin;
}

/** Açık ad adayları (yinelenen söz bir kez) ve sitenin kapattığı yerlerin sayısı (`A…`, `...`, `K.L.`). */
function adAra(metin) {
  const adaylar = new Map();
  for (const e of metin.matchAll(new RegExp(`(?<!\\p{L})${SOZCUK}(?: ${SOZCUK})*`, "gu"))) {
    // Kurum sözcükleri diziyi böler: «Şikâyetli Avukat Ad Soyad» → «Ad Soyad».
    let dizi = [];
    const kapat = () => {
      if (dizi.length === 0) return;
      const [bas, bit] = [dizi[0].index + e.index, dizi.at(-1).index + e.index + dizi.at(-1)[0].length];
      const isaretli = ONUNDE.test(metin.slice(Math.max(0, bas - 14), bas)) || ARDINDA.test(metin.slice(bit, bit + 12)) || YAYGIN.has(kucuk(dizi[0][0]));
      const aday = metin.slice(bas, bit);
      if ((dizi.length > 1 || isaretli) && !adaylar.has(aday)) adaylar.set(aday, metin.slice(Math.max(0, bas - 80), bit + 80).replace(/\s+/g, " "));
      dizi = [];
    };
    for (const s of e[0].matchAll(/\S+/g)) KURUM_SOZCUGU.test(kucuk(s[0])) ? kapat() : dizi.push(s);
    kapat();
  }
  const kapatilan = metin.match(/…|\.{3,}|(?<!\p{L})\p{Lu}\. ?(?:\p{Lu}\. ?)+/gu)?.length ?? 0;
  return { adaylar: [...adaylar].map(([aday, cevre]) => ({ aday, cevre })), kapatilan };
}

// --- site site küme -------------------------------------------------------------------------------------

function siteKumesi() {
  const { hedefler } = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "gateway", "src", "uretilen", "olcum-hedefleri.json"), "utf8"));
  /** Adımın hedef kimliği; `robots` ve `belge` alanları başka sitenin hedefini gösterebilir. */
  const hedefi = (site, adim) => `kurul_${(adim === "robots" ? SITELER[site].robots : SITELER[site].belge) ?? site}_${adim}`;
  const adresi = (site, adim) => hedefler[hedefi(site, adim)]?.url;
  const secilen = s.kuru || (positionals.length === 1 && positionals[0] === "hepsi") ? Object.keys(SITELER) : positionals;
  if (secilen.length === 0 || secilen.some((a) => !Object.hasOwn(SITELER, a))) cik(`site gerekli: hepsi ya da ${Object.keys(SITELER).join(", ")}`);
  const saat = (ms) => new Date(ms).toISOString();
  const gonderildi = (ad) => existsSync(yol(`${ad}.gonderildi`));
  /** Kaydın zamanı; okunamıyorsa şimdi gönderilmiş sayılır (istek açılmaz). */
  const kayitZamani = (ad) => Date.parse(readFileSync(yol(`${ad}.gonderildi`), "utf8")) || simdi();
  const acilis = (site) => Math.max(SITELER[site].acilis ?? (SITELER[site].sonTemas ?? SON_TEMAS) + 24 * 3600_000, ...(SITELER[site].ayniSite ?? []).filter(gonderildi).map((ad) => kayitZamani(ad) + 24 * 3600_000));
  /** Sitenin robots kaydının adı. Kendi adıyla kurulan kümede (2, 3) hep aynıdır; başka siteden alınan son kayıt 24 saatten eskiyse ve liste daha gitmemişse yenisi sıradaki ekle (`_2`, `_3`) durur. */
  const robotsKaydi = (site) => {
    const kok = `${SITELER[site].robots ?? site}_robots`;
    const adi = (sira) => (sira === 1 ? kok : `${kok}_${sira}`);
    let sira = 1;
    while (gonderildi(adi(sira + 1))) sira++;
    if (!SITELER[site].robots || !gonderildi(adi(sira)) || gonderildi(`${site}_liste`)) return SITELER[site].robots ? adi(sira) : kok;
    return Math.max(simdi(), acilis(site)) - Date.parse(readFileSync(yol(`${adi(sira)}.gonderildi`), "utf8")) < 24 * 3600_000 ? adi(sira) : adi(sira + 1);
  };
  const durKaydi = (site) => (existsSync(yol(`${site}.DUR.json`)) ? JSON.parse(readFileSync(yol(`${site}.DUR.json`), "utf8")) : null);
  const makine = (site) => new URL(adresi(site, "liste") ?? adresi(site, "robots")).host;
  /** Aynı ana makinede engel işareti almış öbür adım. */
  const engelliKomsu = (site) => Object.keys(SITELER).find((o) => o !== site && makine(o) === makine(site) && durKaydi(o)?.engel);
  const kayitSayisi = (site) => (existsSync(yol(`${site}_liste.json`)) && durKaydi(site) === null ? JSON.parse(readFileSync(yol(`${site}_liste.json`), "utf8")).liste_baglantisi : 0);

  if (s.kuru) {
    // `ayniSite`li adımın sırası gelince ilk robots kaydı 24 saati doldurmuş olur: daha yazılmamışsa da yenilenecek sayılır.
    const robotsAdi = (site) => (SITELER[site].ayniSite && !gonderildi(`${SITELER[site].robots}_robots`) ? `${SITELER[site].robots}_robots_2` : robotsKaydi(site));
    const adimAdi = (site, adim) => (adim === "robots" ? robotsAdi(site) : `${site}_liste`);
    const istek = new Set(secilen.flatMap((site) => ["robots", "liste"].filter((adim) => adresi(site, adim) && !(SITELER[site].robots && gonderildi(adimAdi(site, adim)))).map((adim) => adimAdi(site, adim)))).size;
    const yazilan = new Set();
    console.log(`Kuru: ağ isteği yok. ${secilen.length} site, en çok ${istek} istek, istekler arası en az ${ARALIK_MS / 1000} sn. Çıktı: ${DIZIN}`);
    for (const site of secilen) {
      const durum = existsSync(yol(`${site}.DUR.json`)) ? " (DURDU, yinelenmez)" : simdi() < acilis(site) ? ` (zamanı gelmedi: ${saat(acilis(site))} sonrası)` : "";
      console.log(`${site}${durum}`);
      for (const adim of ["robots", "liste"]) {
        const ad = adimAdi(site, adim);
        if (adresi(site, adim) && !yazilan.has(ad)) console.log(`  ${hedefi(site, adim)}: ${adresi(site, adim)}${gonderildi(ad) ? " (GÖNDERİLMİŞ, yinelenmez)" : ""}`);
        yazilan.add(ad);
      }
    }
    return;
  }

  mkdirSync(DIZIN, { recursive: true });
  if (existsSync(yol("DUR.json"))) cik("DUR.json var: kalan istek atılmaz");
  const ozet = [...secilen].sort((a, b) => Number(!!SITELER[a].once) - Number(!!SITELER[b].once)).map((site) => {
    if (simdi() < acilis(site)) return [site, "BEKLİYOR", `zamanı gelmedi (${saat(acilis(site))} sonrası)`];
    if (durKaydi(site)) return [site, "DURDU", `${durKaydi(site).neden} (önceki koşu)`];
    const durdu = (adim, neden, engel = false) => {
      dur(`${site}.DUR.json`, `${site}_${adim}`, neden, engel);
      return [site, "DURDU", neden];
    };
    const once = SITELER[site].once;
    if (once && !kayitSayisi(once)) return [site, "BEKLİYOR", `önce ${once} kayıt vermeli`];

    const robotsAdi = robotsKaydi(site);
    if (!gonderildi(robotsAdi)) gonder(robotsAdi, { hedef: hedefi(site, "robots") });
    if (!existsSync(yol(`${robotsAdi}.json`))) return durdu("robots", "robots yanıtı kaydedilmemiş (önceki koşu yarıda kesilmiş)");
    const { yanit } = JSON.parse(readFileSync(yol(`${robotsAdi}.json`), "utf8"));
    const robots = robotsOku(yanit, existsSync(yol(`${robotsAdi}.bin`)) ? readFileSync(yol(`${robotsAdi}.bin`)) : Buffer.alloc(0), new URL(adresi(site, "robots")).host);
    if (robots.dur) return durdu("robots", robots.dur);
    const { kurallar, aralikMs } = robotsKurallari(robots.metin ?? "");
    const robotsNotu = robots.metin === null ? "robots.txt yok" : `robots.txt: bize ${kurallar.length} kural${aralikMs > 0 ? `, Crawl-delay ${aralikMs / 1000} sn` : ""}`;

    const listeUrl = adresi(site, "liste");
    const kural = yasaklayanKural(kurallar, new URL(listeUrl ?? "/", adresi(site, "robots"))); // liste hedefi yoksa kök yol: tam yasak «temiz» görünmesin
    if (kural !== null) return durdu("liste", `robots.txt yasaklıyor (Disallow: ${kural}): liste isteği gönderilmedi`);
    if (!listeUrl) return [site, "TEMİZ", `${robotsNotu}; liste istenmedi`];
    if (aralikMs > EN_UZUN_ARALIK_MS) return durdu("liste", `Crawl-delay ${aralikMs / 1000} sn: liste isteği gönderilmedi`);
    const listeAdi = `${site}_liste`;
    if (gonderildi(listeAdi)) return [site, "TEMİZ", `${robotsNotu}; liste daha önce gönderildi`];
    const komsu = engelliKomsu(site);
    if (komsu) return durdu("liste", `aynı sitede ${komsu} durdu (${durKaydi(komsu).neden}): istek gönderilmedi`);
    const { y, bayt, baglanti } = gonder(listeAdi, { hedef: hedefi(site, "liste"), liste: SITELER[site].liste ?? BELGE_BAGLANTISI }, null, Math.max(ARALIK_MS, aralikMs));
    const isaret = durmaIsareti(y, bayt, { tur: SITELER[site].tur ?? "text/html", kayitVar: SITELER[site].liste && baglanti > 0 });
    return isaret ? durdu("liste", isaret, !ADRES_SORUNU.test(isaret)) : [site, "TEMİZ", `${robotsNotu}; liste: ${baglanti} bağlantı, ${bayt.length} bayt${y.ham.govde_kesildi ? ", KESİLDİ" : ""}`];
  });
  const say = (durum) => ozet.filter((o) => o[1] === durum).length;
  console.log(`\nÖzet: ${say("TEMİZ")} site temiz, ${say("DURDU")} site durdu, ${say("BEKLİYOR")} site bekliyor`);
  for (const [site, durum, not] of ozet) console.log(`  ${site}: ${durum}, ${not}`);
  if (AD_DOSYASI) adDenetimi();
}

/** Kayıtlı sayfalarda ad adaylarını sayar (istek atmaz). Okunamayan sayfa «adsız» sayılmaz. */
function adDenetimi() {
  const siteler = Object.keys(SITELER);
  const satirlar = siteler.map((site) => {
    const kayit = existsSync(yol(`${site}_liste.json`)) ? JSON.parse(readFileSync(yol(`${site}_liste.json`), "utf8")).yanit : null;
    const metin = kayit?.http_kodu === 200 && !kayit.ham?.govde_kesildi && !existsSync(yol(`${site}.DUR.json`)) ? kararMetni(readFileSync(yol(`${site}_liste.bin`))) : null;
    return { site, ...(metin === null ? { adaylar: null } : adAra(metin)) };
  });
  const okunan = satirlar.filter((x) => x.adaylar);
  const bulunan = okunan.flatMap((x) => x.adaylar.map((a) => ({ sayfa: x.site, ...a })));
  writeFileSync(yol(AD_DOSYASI), `${JSON.stringify(bulunan, null, 2)}\n`);
  console.log(`\nAd denetimi: ${okunan.length}/${siteler.length} sayfa okundu, açık ad adayı ${bulunan.length} (${okunan.filter((x) => x.adaylar.length > 0).length} sayfada)${okunan.length < siteler.length ? "; DENETİM TAMAMLANMADI" : ""}`);
  for (const x of satirlar) console.log(x.adaylar ? `  ${x.site}: açık ad adayı ${x.adaylar.length}, kapatılmış yer ${x.kapatilan}` : `  ${x.site}: okunamadı`);
  console.log(`Adaylar kişi adı taşıyabilir, git dışında kalır: ${yol(AD_DOSYASI)}. Her aday elle bakılır; kalıba uymayan ad için en az iki sayfa baştan sona okunur.`);
}

if (SITELER) {
  siteKumesi();
  process.exit(0);
}

const secilen = s.kuru ? Object.keys(ADIMLAR) : positionals;
if (secilen.length === 0 || secilen.some((a) => !Object.hasOwn(ADIMLAR, a))) cik(`adım gerekli: ${Object.keys(ADIMLAR).join(", ")}`);
if (SON_TEMAS && Date.now() - SON_TEMAS < 24 * 3600_000) cik("kümenin son temasından 24 saat geçmedi");
if (s.kuru) {
  console.log(`Kuru: ağ isteği yok. ${SON_TEMAS ? `Son temastan bu yana ${Math.floor((Date.now() - SON_TEMAS) / 3600_000)} saat` : "Kayıtlı temas yok"}. Çıktı: ${DIZIN}`);
  for (const ad of secilen) console.log(`  ${ad}: ${ADIMLAR[ad].hedef}${ADIMLAR[ad].parametreler ? ` ${JSON.stringify(ADIMLAR[ad].parametreler)}` : ""}, beklenen 200 ${ADIMLAR[ad].tur}${existsSync(yol(`${ad}.gonderildi`)) ? " (GÖNDERİLMİŞ, yinelenmez)" : ""}`);
  if (existsSync(yol("fihrist.bin"))) console.log(`  seçilecek kalem: ${JSON.stringify(kalemSec())}`);
  process.exit(0);
}

mkdirSync(DIZIN, { recursive: true });
for (const ad of secilen) {
  if (existsSync(yol("DUR.json"))) cik(`DUR.json var: kalan istek atılmaz (${ad})`);
  if (existsSync(yol(`${ad}.gonderildi`))) cik(`${ad} daha önce gönderildi: yinelenmez`);
  let parametreler = ADIMLAR[ad].parametreler ?? null;
  if (ad === "kalem") {
    const secim = s.sira ? { sira: s.sira, baslik: "(elle)" } : existsSync(yol("fihrist.bin")) ? kalemSec() : null;
    if (secim === null) cik("kalem seçilemedi (önce fihrist; olmazsa --sira N): istek atılmadı");
    console.log(`kalem: sıra ${secim.sira}, ${secim.baslik}`);
    parametreler = { rg_sira: secim.sira };
  }
  const { y, bayt } = gonder(ad, ADIMLAR[ad], parametreler);
  const neden = durmaIsareti(y, bayt, ADIMLAR[ad]);
  if (neden !== null) dur("DUR.json", ad, neden);
}
console.log("Temiz.");
