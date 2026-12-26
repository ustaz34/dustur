// `toplu_sorgu` ölçüm seti (K1): contract/fixtures/toplu-taslaklar.json. Sayacı tools/toplu-olcum/say.py'dir; canlıda yalnız elle koşar.
//
// Setin değeri `beklenen`lerin doğru olmasındadır: yanlışsa ölçüm aracın değil setin hatasını sayar. Bu test ağsız denetlenebilen her şeyi denetler: dağılım, atıfların kapının kendi ayıklayıcısıyla
// okunması, metin ile listenin aynılığı, sağlam maddelerin depoda daha önce doğrulanmış adreslerden gelmesi, bozukların gerçekten bozuk olması. Nasıl seçildikleri: toplu-taslaklar.KAYNAK.md.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

import { type Atif, atifAnahtari, atiflariAyiklaDetay, type KararAtfi, numaraAyir } from "../../src/atif-ayikla";
import { ayristir } from "../../src/tr-uri";

type Beklenen = "tutar" | "aday" | "yakin_kayit" | "tarih" | "bilinmiyor";
type TaslakAtifi = { ad: string; atif: string; konu: string; beklenen: Beklenen };
type Taslak = { no: number; metin: string; atiflar: TaslakAtifi[] };

const DEPO = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const oku = (yol: string): string => readFileSync(join(DEPO, yol), "utf8").replace(/\r\n/g, "\n");
const SET = JSON.parse(oku("contract/fixtures/toplu-taslaklar.json")) as Taslak[];
const KAYNAK_MD = oku("contract/fixtures/toplu-taslaklar.KAYNAK.md");

/** Tek atıf metnini kapının ayıklayıcısıyla okur; tam bir atıf çıkmazsa test kırılır. */
function tekAtif(metin: string): Atif {
  const { atiflar } = atiflariAyiklaDetay(metin);
  expect(atiflar, `"${metin}" tek atıf değil`).toHaveLength(1);
  return atiflar[0]!;
}

type Oge = TaslakAtifi & { yer: string; no: number; okunan: Atif };
const OGELER: Oge[] = SET.flatMap((t) => t.atiflar.map((a) => ({ ...a, yer: `taslak ${t.no} ${a.ad}`, no: t.no, okunan: tekAtif(a.atif) })));
const kanunlar = OGELER.flatMap((o) => (o.okunan.tur === "kanun" ? [{ ...o, okunan: o.okunan }] : []));
const kararlar = OGELER.flatMap((o) => (o.okunan.tur === "karar" ? [{ ...o, okunan: o.okunan }] : []));
const say = (l: readonly { beklenen: Beklenen }[], b: Beklenen): number => l.filter((o) => o.beklenen === b).length;

/** Kanunun son düz maddesi. Yerel mevzuat tohumundan (`maddeler-2dc6169aeac1`) okundu; KAYNAK.md aynı çizelgeyi taşır. */
const SON_MADDE: Readonly<Record<string, number>> = {
  "634": 76, "2004": 370, "2577": 65, "4721": 1030, "4857": 122, "5237": 345, "5271": 335, "5411": 171, "5651": 14, "6098": 649,
  "6102": 1535, "6493": 43, "6502": 88, "6563": 16, "6698": 33, "6769": 193, "7545": 21,
};

/** Ölçümün yapılacağı günlerin en erkeni: `kunye_dogrula` 180 günden yeni karara «yok» demez. */
const OLCUM_GUNU = Date.parse("2026-12-24T00:00:00+03:00");
const GUN_MS = 86_400_000;

/** Karar kapsamı tam mı: Yargıtay, 2013 ve sonrası, 180 günden eski (`kunye-dogrula.ts` `kapsamEksigi`). */
function kapsamTam(a: KararAtfi): boolean {
  const { yil } = numaraAyir(a.karar_no)!;
  return a.mahkeme === "Yargıtay" && yil >= 2013 && yil <= 2025 && OLCUM_GUNU - Date.parse(`${a.tarih ?? `${yil}-12-31`}T00:00:00+03:00`) >= 180 * GUN_MS;
}

describe("toplu-taslaklar.json: biçim ve dağılım", () => {
  test("yirmi_taslak_altmis_bozuk", () => {
    expect(SET.map((t) => t.no)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const t of SET) {
      expect(Object.keys(t), `taslak ${t.no}`).toEqual(["no", "metin", "atiflar"]);
      expect(t.atiflar.length, `taslak ${t.no}`).toBeGreaterThanOrEqual(10);
      expect(t.atiflar.length, `taslak ${t.no}`).toBeLessThanOrEqual(15);
      expect(t.atiflar.map((a) => a.ad), `taslak ${t.no}`).toEqual(t.atiflar.map((_, i) => `a${i + 1}`));
      for (const a of t.atiflar) expect(Object.keys(a), `taslak ${t.no} ${a.ad}`).toEqual(["ad", "atif", "konu", "beklenen"]);
      expect(t.atiflar.filter((a) => a.beklenen !== "tutar").length, `taslak ${t.no}: bozuk sayısı`).toBe(3);
    }
    expect(OGELER.filter((o) => o.beklenen !== "tutar")).toHaveLength(60);
  });

  test("dagilim_plandaki_gibi", () => {
    expect({ madde: say(kanunlar, "aday"), karar: say(kararlar, "aday") }).toEqual({ madde: 20, karar: 20 });
    expect({ yakin: say(kararlar, "yakin_kayit"), tarih: say(kararlar, "tarih") }).toEqual({ yakin: 8, tarih: 6 });
    expect({ danistay: say(kararlar, "bilinmiyor"), madde: say(kanunlar, "bilinmiyor") }).toEqual({ danistay: 3, madde: 3 });
    expect(say(kanunlar, "yakin_kayit") + say(kanunlar, "tarih"), "madde atıfında yakın kayıt ve tarih olmaz").toBe(0);
  });

  test("iki_yari_ayni_yukte: bozukların türü 1–10 ile 11–20 arasında aynı sayıdadır", () => {
    const dagilim = (l: Oge[]) => ({ adayMadde: say(l.filter((o) => o.okunan.tur === "kanun"), "aday"), adayKarar: say(l.filter((o) => o.okunan.tur === "karar"), "aday"), yakin: say(l, "yakin_kayit"), tarih: say(l, "tarih"), bilinmiyor: say(l, "bilinmiyor") });
    const ilk = dagilim(OGELER.filter((o) => o.no <= 10));
    expect(ilk).toEqual({ adayMadde: 10, adayKarar: 10, yakin: 4, tarih: 3, bilinmiyor: 3 });
    expect(dagilim(OGELER.filter((o) => o.no > 10))).toEqual(ilk);
  });

  test("toplu_girdisi_sinirlara_sigar (tasarım §3): atıf ≤ 200, konu ≤ 120, bütün girdi ≤ 8.000 karakter; konu taslakta tekil", () => {
    for (const t of SET) {
      for (const a of t.atiflar) {
        expect(a.ad, `taslak ${t.no}`).toMatch(/^[a-z0-9_-]{1,16}$/);
        expect(a.atif.length, `taslak ${t.no} ${a.ad}`).toBeLessThanOrEqual(200);
        expect(a.konu.trim().length, `taslak ${t.no} ${a.ad}`).toBeGreaterThan(2);
        expect(a.konu.length, `taslak ${t.no} ${a.ad}`).toBeLessThanOrEqual(120);
        expect(a.konu, "konu sayaçta tırnak içinde aranır").not.toContain('"');
      }
      // Sayaç, `kalanlar`daki aday aramasını atıfına konusundan bağlar.
      const aranan = t.atiflar.map((a) => a.konu);
      expect(new Set(aranan).size, `taslak ${t.no}: yinelenen konu`).toBe(aranan.length);
      expect(JSON.stringify({ atiflar: t.atiflar.map(({ ad, atif, konu }) => ({ ad, atif, konu })) }).length, `taslak ${t.no}`).toBeLessThanOrEqual(8_000);
    }
  });
});

describe("toplu-taslaklar.json: atıflar", () => {
  test("her_atif_tek_atif_okunur", () => {
    for (const o of OGELER) {
      const d = atiflariAyiklaDetay(o.atif);
      expect(d.atiflar, o.yer).toHaveLength(1);
      expect([d.ayiklanamayanNumara, d.cozulemeyenKanunMaddesi, d.gecersizFikra.size, d.tanimdanGelen.size, d.zincirdenGelen.size], o.yer).toEqual([0, 0, 0, 0, 0]);
    }
  });

  test("metindeki_atiflar_listeyle_ayni: sayı, sıra ve tarih birebir; metinde okunamayan atıf kalmaz", () => {
    for (const t of SET) {
      const d = atiflariAyiklaDetay(t.metin);
      expect(d.atiflar, `taslak ${t.no}`).toEqual(t.atiflar.map((a) => tekAtif(a.atif)));
      // Zincirden ya da tanımdan gelen atıfa «yok» denmez: `aday` beklenen madde metin yolunda `bilinmiyor` alırdı.
      expect([d.ayiklanamayanNumara, d.cozulemeyenKanunMaddesi, d.gecersizFikra.size, d.tanimdanGelen.size, d.zincirdenGelen.size], `taslak ${t.no}`).toEqual([0, 0, 0, 0, 0]);
    }
  });

  test("saglam_madde_dogrulanmis_adreste: arsiv-degerlendirme.json hedefleri ya da kurallar/ dayanakları", () => {
    const adresler = new Set((JSON.parse(oku("contract/fixtures/arsiv-degerlendirme.json")) as { beklenen: string[] }[]).flatMap((m) => m.beklenen));
    for (const e of readdirSync(join(DEPO, "kurallar"), { recursive: true, encoding: "utf8" })) {
      if (e.endsWith(".yaml")) for (const m of oku(join("kurallar", e)).matchAll(/^\s*(?:- )?tr_uri: "?(tr:\/\/kanun\/[^\s"]+)"?$/gm)) adresler.add(m[1]!);
    }
    const dogrulanmis = new Set([...adresler].flatMap((uri) => {
      const p = ayristir(uri);
      return p?.tur === "kanun" && p.parcalar.madde !== undefined && p.parcalar.onek === undefined ? [`${p.parcalar.no}|${p.parcalar.madde}`] : [];
    }));
    expect(dogrulanmis.size).toBeGreaterThan(50);
    const saglam = kanunlar.filter((o) => o.beklenen === "tutar");
    const disarida = saglam.filter((o) => !dogrulanmis.has(`${o.okunan.no}|${o.okunan.madde.toLowerCase().replace("/", "-")}`));
    expect(disarida.map((o) => `${o.yer}: ${o.atif}`)).toEqual([]);
    expect(saglam.length).toBeGreaterThan(100);
  });

  test("aday_madde_kanunun_son_maddesini_asar: kesin «yok» yalnız böyle çıkar", () => {
    for (const o of kanunlar.filter((k) => k.beklenen === "aday")) {
      expect(SON_MADDE[o.okunan.no], `${o.yer}: son madde bilinmiyor`).toBeDefined();
      expect(o.okunan.madde, o.yer).toMatch(/^\d+$/);
      expect(Number(o.okunan.madde), `${o.yer}: ${o.atif}`).toBeGreaterThan(SON_MADDE[o.okunan.no]!);
    }
  });

  test("bilinmiyor_beklenen_madde_aralik_icindedir: harfli madde; harfsizi vardır, kendisi yoktur", () => {
    for (const o of kanunlar.filter((k) => k.beklenen === "bilinmiyor")) {
      expect(o.okunan.madde, o.yer).toMatch(/^\d+\/[A-Z]$/);
      expect(Number.parseInt(o.okunan.madde, 10), o.yer).toBeLessThan(SON_MADDE[o.okunan.no]!);
    }
  });

  test("uydurma_karar_gercek_karara_denk_gelmez: numaralar hiçbir dairenin bir yılda ulaşamayacağı kadar büyük, yazım hatası uzaklığındaki her numara da öyle", () => {
    const uydurma = kararlar.filter((o) => o.beklenen === "aday" || o.beklenen === "bilinmiyor");
    expect(uydurma).toHaveLength(23);
    for (const o of uydurma) {
      for (const no of [o.okunan.esas_no, o.okunan.karar_no]) {
        const { sira } = numaraAyir(no)!;
        const rakamlar = String(sira);
        // `esasYakinMi` tek hane eksiği de yakın sayar: bir hanesi düşen numara da 80.000'in üstünde kalmalı (yerelde görülen en büyük Yargıtay numarası 48.777, Danıştay 58.837).
        for (let i = 0; i < rakamlar.length; i++) expect(Number(rakamlar.slice(0, i) + rakamlar.slice(i + 1)), `${o.yer}: ${no}`).toBeGreaterThan(80_000);
      }
    }
    for (const o of uydurma.filter((u) => u.beklenen === "aday")) expect(kapsamTam(o.okunan), `${o.yer}: kapsam dışı karara «yok» denmez`).toBe(true);
    for (const o of uydurma.filter((u) => u.beklenen === "bilinmiyor")) expect(o.okunan.mahkeme, o.yer).toBe("Danıştay");
  });

  test("bozulan_kunyeler_kaynakta_yazili: yakın kayıtta yalnız karar numarasının tek hanesi, tarihte yalnız gün değişir", () => {
    const satirlar = new Map([...KAYNAK_MD.matchAll(/^\| (\d+) (a\d+) \| (yakin_kayit|tarih) \| (.+?) \| (.+?) \|$/gm)].map((m) => [`taslak ${m[1]} ${m[2]}`, { tur: m[3], gercek: m[4]!, setteki: m[5]! }]));
    const bozulan = kararlar.filter((o) => o.beklenen === "yakin_kayit" || o.beklenen === "tarih");
    expect(satirlar.size).toBe(14);
    for (const o of bozulan) {
      const s = satirlar.get(o.yer);
      expect(s, `${o.yer}: KAYNAK.md satırı yok`).toMatchObject({ tur: o.beklenen, setteki: o.atif });
      const g = tekAtif(s!.gercek) as KararAtfi;
      const a = o.okunan;
      expect(g.tarih, `${o.yer}: gerçek künyenin tarihi yazılmalı`).toBeDefined();
      expect([a.mahkeme, a.daire, a.esas_no], o.yer).toEqual([g.mahkeme, g.daire, g.esas_no]);
      expect(kapsamTam(a), o.yer).toBe(true);
      if (o.beklenen === "yakin_kayit") {
        expect(a.karar_no.length, o.yer).toBe(g.karar_no.length);
        expect(a.karar_no.slice(0, 5), o.yer).toBe(g.karar_no.slice(0, 5));
        expect([...a.karar_no].filter((c, i) => c !== g.karar_no[i]), o.yer).toHaveLength(1);
        if (a.tarih !== undefined) expect(a.tarih, `${o.yer}: tarihi de çelişen kayıt yakın sayılmaz`).toBe(g.tarih);
      } else {
        expect(a.karar_no, o.yer).toBe(g.karar_no);
        expect(a.tarih, o.yer).toBeDefined();
        expect(a.tarih, o.yer).not.toBe(g.tarih);
      }
    }
  });

  test("gercek_kunye_bir_kez_gecer: 46 sağlam, 14 bozulmuş; hepsi Yargıtay, 2013 ve sonrası", () => {
    const gercek = kararlar.filter((o) => ["tutar", "yakin_kayit", "tarih"].includes(o.beklenen));
    expect(gercek).toHaveLength(60);
    expect(new Set(gercek.map((o) => `${o.okunan.daire}|${o.okunan.esas_no}`)).size).toBe(60);
    for (const o of gercek) {
      expect(o.okunan.mahkeme, o.yer).toBe("Yargıtay");
      expect(numaraAyir(o.okunan.karar_no)!.yil, o.yer).toBeGreaterThanOrEqual(2013);
    }
    expect(new Set(kararlar.map((o) => atifAnahtari(o.okunan))).size, "iki taslakta aynı karar").toBe(kararlar.length);
  });

  test("gercek_kunyeler_ana_oturumun_listesindendir: metin ve listede birlikte bozulan numara özeti değiştirir", () => {
    const saglam = kararlar.filter((o) => o.beklenen === "tutar").map((o) => o.okunan);
    const bozulanin = [...KAYNAK_MD.matchAll(/^\| \d+ a\d+ \| (?:yakin_kayit|tarih) \| (.+?) \| .+? \|$/gm)].map((m) => tekAtif(m[1]!) as KararAtfi);
    const satirlar = [...saglam, ...bozulanin].map((a) => [a.daire, a.esas_no, a.karar_no, a.tarih ?? ""].join("|")).sort();
    expect(satirlar).toHaveLength(60);
    const yazili = /^Künye özeti.*`([0-9a-f]{64})`/m.exec(KAYNAK_MD)?.[1];
    expect(createHash("sha256").update(satirlar.join("\n")).digest("hex"), "KAYNAK.md'deki künye özeti").toBe(yazili);
  });
});

describe("toplu-taslaklar.json: kişisel veri", () => {
  /** Cümle ortasında büyük harfle yazılabilecek sözcükler: kanun, mahkeme, kurum ve ay adları. Listede olmayan büyük harfli sözcük kişi, şirket ya da yer adı olabilir. */
  const IZINLI = new Set(
    ("Türk Borçlar Medeni Ticaret Ceza Hukuk Muhakemesi Muhakemeleri İcra İflas İş Kat Mülkiyeti Sınai Mülkiyet Tüketicinin Korunması Hakkında Bankacılık Siber Güvenlik Kanun Kanunu Anayasa " +
      "Yargıtay Danıştay Daire Dairesi Esas Karar Kurula Kuruma Kurumuna Sosyal Başkanlığının Ocak Şubat Mart Nisan Mayıs Haziran Temmuz Ağustos Eylül Ekim Kasım Aralık").split(" "),
  );
  /** Bugünkü metinlerde cümle, satır ya da konu başında duran sözcükler. Liste kapalıdır: yeni bir sözcük ("Ahmet için …") önce buraya bilerek yazılır. */
  const CUMLE_BASI = new Set(
    ("Adli Alacaklı Arızalı Arsadaki Aydınlatma Ayıbı Ayıp Bağımsız Belge Beraat Bilgi Borçlunun Bu Davacı Davalı Davalının Davanın Denetim Devrin Dosyada Faaliyet Fesih Fon " +
      "Görevlinin Görevsizlik Hakaret Hâkim Hâkimin Hükmün Hüküm İçeriğin İçtihat İdarenin İdari İfade İletilere İletinin İsnat İstenen İşlem İşlemin İtirazımız İtirazın Kamu Katılan " +
      "Kiralanana Kişi Kişisel Koruma Kullandırılmayan Kusurlu Maddi Malın Markanın Mirasbırakan Müşteri Müvekkil Müvekkile Müvekkilin Müvekkiller Müvekkillerin Olay Olayın Öbür " +
      "Ödeme Ödenmeyen Özgürlüğe Paydaşların Paydaşlığın Ret Sanık Sanıkların Satıcının Savunma Sigortacının Sipariş Siparişe Sitede Son Sonradan Soruşturmada Sözleşmedeki " +
      "Sözleşmenin Suç Süreli Şikâyete Şirket Şirketin Şüpheli Takip Taksitle Taraflar Taşınmaz Taşınmaza Taşınmazın Tutuklama Tutukluluğun Uyuşmazlık Uzlaştırma Ürünlerin Veri " +
      "Verilerin Yapının Yeni Yer Zarar Zararın Zimmet").split(" "),
  );
  const YASAK: readonly (readonly [string, RegExp])[] = [
    ["unvan + ad", /\b(?:Av|Sn|Dr|Prof|Doç)\.|\b(?:Avukat|Sayın|Bay|Bayan)\s+\p{Lu}/u],
    ["baş harfle ad", /(?<![\p{L}.])\p{Lu}\.\s?\p{Lu}\.(?!\s?\d)/u],
    ["şirket", /A\.\s?Ş\.|\bLtd\b|\bŞti\b|\bHolding\b|\bLimited\b/u],
    ["kimlik, hesap ya da telefon numarası", /(?<!\d)\d{10,}(?!\d)|\bTR\d{2}|\b0?5\d{2}[ -]\d{3}/u],
    ["e-posta ya da adres", /@|https?:|www\./u],
    ["dosya adı", /[Dd]osya\s+(?:[Nn]o|adı)|sor(?:uşturma)?\.?\s+[Nn]o/u],
  ];

  test("sette_kisi_adi_kalibi_yok", () => {
    for (const t of SET) {
      for (const metin of [t.metin, ...t.atiflar.flatMap((a) => [a.atif, a.konu])]) {
        for (const [ad, kalip] of YASAK) expect(kalip.exec(metin)?.[0], `taslak ${t.no}: ${ad}`).toBeUndefined();
        for (const m of metin.matchAll(/\p{Lu}\p{Ll}+/gu)) {
          const once = metin.slice(0, m.index);
          if (/\p{L}$/u.test(once)) continue; // sözcüğün içi ("TMK'nın", "İYUK'un")
          const basta = /(?:^|\n|(?<!\d)[.!?:]\s+)$/u.test(once); // "9. Hukuk"taki nokta cümleyi bitirmez
          expect(IZINLI.has(m[0]) || (basta && CUMLE_BASI.has(m[0])), `taslak ${t.no}: "${m[0]}" büyük harfle`).toBe(true);
        }
      }
    }
  });
});
