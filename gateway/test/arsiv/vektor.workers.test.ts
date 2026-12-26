// Vektör katmanı (Görev 5): src/arsiv/vektor.ts, workerd'de gerçek yerel D1 üzerinde. Gömme ve Vectorize SAHTEDİR (ağ, Workers AI ve Vectorize yoktur); `upsert` yalnız `{ mutationId }` döner.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { KALICI_DONEM_BASI, donemBasi } from "../../src/arsiv/kota";
import { gemmaBelgeMetni, gemmaSorguMetni } from "../../src/arsiv/baglam";
import { GERCEK_SAAT } from "../../src/saat";
import { GOMME_PARCA_TAVANI_AYLIK, VEKTOR_BOYUTU, VEKTOR_SORGU_TAVANI_GUNLUK, VEKTOR_TAVANI } from "../../src/arsiv/tipler";
import {
  ANLAM_ALT_ESIK,
  ANLAM_TOPK_AZAMI,
  AnlamAramaHatasi,
  VEKTOR_UPSERT_PARTI,
  anlamAra,
  vektorBekleyenler,
  vektorKimligi,
  vektorKimligiOnEki,
  vektorle,
} from "../../src/arsiv/vektor";
import { DB, KANUN_METNI, KARAR_METNI, SAAT, adressizKarar, baglamEnv, embedKapisi, hataliDb, kanun, karar, maddeMetni, rgKalemi, sahteBaglam, sahteVektor, temizle, yazBelge, type SahteBaglam } from "./sicak-ortak";

let ab: SahteBaglam;
beforeEach(async () => {
  await temizle();
  ab = sahteBaglam();
});
afterEach(() => {
  vi.restoreAllMocks();
});

type Satir = { indeks_durumu: string; vektor_sayisi: number; tamlik: string };
const durum = async (kimlik: string): Promise<Satir> => (await DB.prepare("SELECT indeks_durumu, vektor_sayisi, tamlik FROM belge WHERE kimlik = ?1").bind(kimlik).first<Satir>())!;
const sayac = async (kalem: "vektor_saklanan" | "vektor_sorgu_gunluk"): Promise<number> =>
  (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = ?1").bind(kalem).first<{ kullanilan: number }>())?.kullanilan ?? 0;
const sayaciKur = (kalem: "vektor_saklanan" | "vektor_sorgu_gunluk", deger: number): Promise<unknown> =>
  DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES (?1, ?2, ?3) ON CONFLICT (kalem) DO UPDATE SET kullanilan = excluded.kullanilan")
    .bind(kalem, kalem === "vektor_saklanan" ? KALICI_DONEM_BASI : donemBasi(kalem, SAAT), deger)
    .run();
const kimlikler = (): string[] => [...ab.depo.kayitlar.keys()].sort();

describe("vektorle", () => {
  test("vektorle_tamam_yazar_ve_isaretler", async () => {
    // Sahte `upsert` yalnız `{ mutationId }` döner; `count`/`ids` okunursa test düşer.
    const orijinal = ab.depo.upsert;
    ab.depo.upsert = async (v) => {
      const sonuc = await orijinal(v);
      return new Proxy(sonuc, {
        get(hedef, ad, alici) {
          if (ad === "count" || ad === "ids") throw new Error("upsert_sonucundan_okunmamali");
          return Reflect.get(hedef, ad, alici);
        },
      });
    };
    await yazBelge(ab, kanun(), KANUN_METNI);
    expect((await durum("tr://kanun/6098")).indeks_durumu).toBe("vektor_bekliyor");
    expect(await vektorBekleyenler(ab, 10)).toEqual(["tr://kanun/6098"]);

    expect(await vektorle(ab, "tr://kanun/6098")).toBe("tamam");
    expect(await durum("tr://kanun/6098")).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 4 });
    expect(await sayac("vektor_saklanan")).toBe(4);
    expect(await vektorBekleyenler(ab, 10)).toEqual([]);
    expect(ab.depo.upsertBoyutlari).toEqual([4]);
    expect(kimlikler()).toEqual([0, 1, 2, 3].map((i) => `tr://kanun/6098#${i}`));
    const k = ab.depo.kayitlar.get("tr://kanun/6098#1")!;
    expect(k.values).toHaveLength(VEKTOR_BOYUTU);
    // Metadata: tur, yil (rg_tarihi), belge_kimlik, sira; mevzuatta mahkeme_duzeyi YOK.
    expect(k.metadata).toEqual({ tur: "mevzuat", yil: 2011, belge_kimlik: "tr://kanun/6098", sira: 1 });
    // Belge öneki uygulanır; sorgu öneki değil.
    expect(ab.gomulenler).toHaveLength(4);
    expect(ab.gomulenler.every((m) => m.startsWith("title: none | text: "))).toBe(true);
    expect(ab.gomulenler[1]).toBe(gemmaBelgeMetni("MADDE 1 – Kiracı kira bedelini ödemekle yükümlüdür."));
    // Zaten tamam olan belge için tekrar çağrı hiçbir şey yapmaz.
    ab.gomulenler.length = 0;
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("tamam");
    expect(ab.gomulenler).toEqual([]);
    expect(ab.depo.upsertBoyutlari).toEqual([4]);
    expect(await sayac("vektor_saklanan")).toBe(4);
  });

  test("karar_ve_rg_metadata_alanlari", async () => {
    const kk = await yazBelge(ab, karar(), KARAR_METNI);
    const rg = await yazBelge(ab, rgKalemi(), "Resmî Gazete 20 Ocak 2027 tarihli sayı: kanun yayımlandı.");
    const aym = await yazBelge(ab, karar({ kimlik: "aym:1", kaynak: "aym", tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null, esas_no: "2019/12", karar_no: "2020/34", karar_tarihi: "2020-05-06" }), KARAR_METNI);
    for (const s of [kk, rg, aym]) expect(await vektorle(ab, s.kimlik)).toBe("tamam");
    expect(ab.depo.kayitlar.get(`${kk.kimlik}#0`)!.metadata).toMatchObject({ tur: "karar", yil: 2021, mahkeme_duzeyi: "yargitay", belge_kimlik: kk.kimlik, sira: 0 });
    expect(ab.depo.kayitlar.get(`${rg.kimlik}#0`)!.metadata).toEqual({ tur: "rg", yil: 2027, belge_kimlik: rg.kimlik, sira: 0 });
    expect(ab.depo.kayitlar.get(`${aym.kimlik}#0`)!.metadata).toMatchObject({ tur: "karar", yil: 2020, mahkeme_duzeyi: "aym" });
  });

  test("adressiz_karar_metadatasi: künyesinden adres üretilemeyen kararda korpusun emsal kaydı `emsal`, öbürleri `adressiz` taşır", async () => {
    for (const [kimlik, no, beklenen] of [["korpus:emsal:1", 1, "emsal"], ["emsal:1", 2, "adressiz"], ["korpus:yargitay:1", 3, "adressiz"]] as const) {
      await yazBelge(ab, adressizKarar(kimlik, { esas_no: `2018/${no}`, karar_no: `2019/${no}` }), KARAR_METNI);
      expect(await vektorle(ab, kimlik)).toBe("tamam");
      expect(ab.depo.kayitlar.get(`${kimlik}#0`)!.metadata, kimlik).toEqual({ tur: "karar", yil: 2021, mahkeme_duzeyi: beklenen, belge_kimlik: kimlik, sira: 0 });
    }
  });

  test("vektor_kota_dolunca_yalniz_fts", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI); // 4 parça
    await sayaciKur("vektor_saklanan", VEKTOR_TAVANI - 3); // yalnız 3 vektörlük yer var
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("kota");
    expect((await durum("tr://kanun/6098")).indeks_durumu).toBe("yalniz_fts");
    expect(ab.gomulenler).toEqual([]); // gömme bile yapılmadı (ücretli iş)
    expect(ab.depo.upsertBoyutlari).toEqual([]);
    expect(await sayac("vektor_saklanan")).toBe(VEKTOR_TAVANI - 3); // ayırma reddedildi: sayaç değişmedi
    expect(await vektorBekleyenler(ab, 10)).toEqual([]); // yalniz_fts bekleyen sayılmaz
    // FTS ile hâlâ bulunur.
    const r = await DB.prepare("SELECT COUNT(*) AS n FROM parca_fts WHERE parca_fts MATCH 'kok:\"kira\"'").first<{ n: number }>();
    expect(r!.n).toBeGreaterThan(0);
    // Yer açılınca (kotaIade) açık çağrı yalniz_fts belgeyi yine vektörler.
    await sayaciKur("vektor_saklanan", 0);
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("tamam");
    expect((await durum("tr://kanun/6098")).indeks_durumu).toBe("tamam");
  });

  test("vektorle_false_ile_yazilan_yalniz_fts_belge_cron_listesinde_degildir", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI, { vektorle: false });
    expect(await vektorBekleyenler(ab, 10)).toEqual([]);
  });

  test("vektorle_yarida_kalirsa_bekliyor_kalir", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    ab.depo.upsertHatasi = true;
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("hata");
    expect(await durum("tr://kanun/6098")).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 0 });
    expect(await vektorBekleyenler(ab, 10)).toEqual(["tr://kanun/6098"]);
    expect(await sayac("vektor_saklanan")).toBe(0); // ayrılan kota iade edildi
    // Hata giderilince aynı belge yeniden denenir ve sayaç çift sayılmaz.
    ab.depo.upsertHatasi = false;
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(4);
  });

  test("buyuk_belge_partilere_bolunur_ve_ikinci_parti_dusunce_yazilan_vektorler_kayitli_kalir", async () => {
    await yazBelge(ab, kanun("1001"), maddeMetni(1001));
    expect(VEKTOR_UPSERT_PARTI).toBeLessThanOrEqual(1000); // Workers sınırı
    ab.depo.upsertHatasi = 2; // ikinci upsert çağrısı düşer
    expect(await vektorle(ab, "tr://kanun/1001")).toBe("hata");
    expect(ab.depo.upsertBoyutlari).toEqual([VEKTOR_UPSERT_PARTI]); // ilk parti yazılmıştı
    // İlk parti Vectorize'da KALIR: kayıt ve sayaç bunu yansıtır (sayaç gerçek vektör sayısıdır); yalnız kullanılmayan 501 iade edilir.
    expect(await durum("tr://kanun/1001")).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: VEKTOR_UPSERT_PARTI });
    expect(ab.depo.kayitlar.size).toBe(VEKTOR_UPSERT_PARTI);
    expect(await sayac("vektor_saklanan")).toBe(VEKTOR_UPSERT_PARTI);
    // Yeniden deneme yalnız kalan 501'i ayırır; sayaç tam 1001'de biter (ne eksik ne fazla).
    ab.depo.upsertHatasi = false;
    expect(await vektorle(ab, "tr://kanun/1001")).toBe("tamam");
    expect(ab.depo.upsertBoyutlari.slice(1)).toEqual([500, 500, 1]); // her çağrı ≤ 500, toplam 1001
    expect(ab.depo.kayitlar.size).toBe(1001); // aynı kimlikler yerinde değişti, çoğalmadı
    expect(await sayac("vektor_saklanan")).toBe(1001); // sayaç gerçek vektör sayısıdır
    expect(await durum("tr://kanun/1001")).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 1001 });
  });

  test("kismi_upsert_sonrasi_kayit_yazilamazsa_hicbir_sey_iade_edilmez", async () => {
    const { db, vurulan } = hataliDb(DB, /SET vektor_sayisi = MAX\(vektor_sayisi/);
    ab = sahteBaglam({ env: baglamEnv(db) });
    await yazBelge(ab, kanun("1001"), maddeMetni(1001));
    ab.depo.upsertHatasi = 2;
    expect(await vektorle(ab, "tr://kanun/1001")).toBe("hata");
    expect(vurulan.sayi).toBe(1); // kayıt denendi ve düştü
    // Kayıt yok ama 500 vektör Vectorize'da: ayrılan 1001'in HİÇBİRİ iade edilmez (sayaç yüksek kalır, eksik kalmaz).
    expect(await durum("tr://kanun/1001")).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 0 });
    expect(ab.depo.kayitlar.size).toBe(VEKTOR_UPSERT_PARTI);
    expect(await sayac("vektor_saklanan")).toBe(1001);
    expect(await sayac("vektor_saklanan")).toBeGreaterThanOrEqual(ab.depo.kayitlar.size);
  });

  test("son_guncelleme_dusunce_vektorler_kayitli_kalir_ve_sayac_gercek_sayiyi_tutar", async () => {
    // Tüm upsert'ler başarılı, nihai (CAS'lı) güncelleme düşer: 4 vektör Vectorize'da; kayıt yedek yolla yazılır, iade 0 olur.
    const { db, vurulan } = hataliDb(DB, /WHERE kimlik = \?1 AND vektor_sayisi = \?5/);
    ab = sahteBaglam({ env: baglamEnv(db) });
    await yazBelge(ab, kanun(), KANUN_METNI);
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("hata");
    expect(vurulan.sayi).toBe(1);
    expect(ab.depo.kayitlar.size).toBe(4);
    expect(await durum("tr://kanun/6098")).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 4 });
    expect(await sayac("vektor_saklanan")).toBe(4); // iade EDİLMEDİ: vektörler gerçekten saklanıyor
    // Hata giderilince yeniden deneme net artış ayırmaz (4 zaten kayıtlı) ve belge `tamam` olur; sayaç 4'te kalır.
    vurulan.etkin = false;
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(4);
    expect(await durum("tr://kanun/6098")).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 4 });
  });

  test("son_guncelleme_ve_yedek_kayit_birlikte_dusunce_iade_yok_sayac_asla_eksik_kalmaz", async () => {
    const { db } = hataliDb(DB, /SET vektor_sayisi = (?:\?2|MAX)/);
    ab = sahteBaglam({ env: baglamEnv(db) });
    await yazBelge(ab, kanun(), KANUN_METNI);
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("hata");
    expect(ab.depo.kayitlar.size).toBe(4);
    expect(await sayac("vektor_saklanan")).toBeGreaterThanOrEqual(ab.depo.kayitlar.size);
    expect((await durum("tr://kanun/6098")).vektor_sayisi).toBe(0);
  });

  test("esanli_vektorle_kuculen_belge_artani_bir_kez_iade_eder", async () => {
    const k = kanun("2002");
    const id = "tr://kanun/2002";
    await yazBelge(ab, k, maddeMetni(5));
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(5);
    await yazBelge(ab, k, maddeMetni(2), { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
    expect(await durum(id)).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 5 });

    // İki çağrı da belgeyi AYNI durumda (5 kayıtlı) okur: gömme kapısı ikisinin de okumayı bitirmesini bekler.
    const { gelenSayisi } = embedKapisi(ab, 2);
    const sonuclar = await Promise.all([vektorle(ab, id), vektorle(ab, id)]);
    expect(gelenSayisi()).toBe(2);
    expect([...sonuclar].sort()).toEqual(["hata", "tamam"]); // yalnız biri kaydeder; kaybeden `hata` döner (çağıran yeniden dener, o zaman `tamam`)
    expect(await sayac("vektor_saklanan")).toBe(2); // 5 − 3: artan 3 vektörün iadesi TAM BİR KEZ (çift iade 0'a düşürürdü)
    expect(await durum(id)).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 2 });
    expect(kimlikler()).toEqual([`${id}#0`, `${id}#1`]);
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(2);
  });

  /** İkinci bir bağlam: AYNI sahte Vectorize'ı ve AYNI D1'i paylaşır (iki eşzamanlı çalışma). */
  const ikinciBaglam = (birinci: SahteBaglam, env = birinci.env): SahteBaglam => ({ ...sahteBaglam({ env }), vektor: birinci.depo, depo: birinci.depo });
  /** İki bağlamın gömmesini ortak bir kapıya bağlar: ikisi de belgeyi aynı durumda okuyup ayırma yaptıktan sonra birlikte ilerler. */
  const ortakEmbedKapisi = (...baglamlar: SahteBaglam[]): void => {
    let gelen = 0;
    let birak!: () => void;
    const kapi = new Promise<void>((coz) => {
      birak = coz;
    });
    for (const b of baglamlar) {
      const orijinal = b.embed;
      b.embed = async (m) => {
        if (++gelen >= baglamlar.length) birak();
        await kapi;
        return orijinal(m);
      };
    }
  };

  test("cakisma_P1_kazanan_daha_azini_kaydettiyse_kaybeden_ayirdigini_iade_etmez_sayac_gerceginin_altina_inmez", async () => {
    const id = "tr://kanun/1001";
    await yazBelge(ab, kanun("1001"), maddeMetni(1001));
    const A = ab;
    const B = ikinciBaglam(A);
    // İkisi de belgeyi okur (`onceki = 0`) ve 1001 ayırır; ortak gömme kapısı ikisini bekletir.
    ortakEmbedKapisi(A, B);
    // A'nın İKİNCİ upsert'i ve üç yeniden denemesi düşer (ilk 500 yazıldı); B'nin upsert'leri A'nın çağrısı BİTENE KADAR gecikir.
    let aUpsert = 0;
    const depo = A.depo;
    A.vektor = {
      upsert: async (v) => {
        if (++aUpsert >= 2 && aUpsert <= 5) throw new Error("sahte_upsert_hatasi");
        return depo.upsert(v);
      },
      query: depo.query,
      deleteByIds: depo.deleteByIds,
    };
    const aSonuc = vektorle(A, id);
    const aBitti = aSonuc.then(() => undefined);
    B.vektor = {
      upsert: async (v) => {
        await aBitti;
        return depo.upsert(v);
      },
      query: depo.query,
      deleteByIds: depo.deleteByIds,
    };
    const [a, b] = await Promise.all([aSonuc, vektorle(B, id)]);
    expect([a, b]).toEqual(["hata", "hata"]);
    // A: 500 kayıtlı, 501 iade. B: 1001 yazdı, CAS'ı (`vektor_sayisi = 0`) kaçırdı; kayıt 500 < 1001 olduğundan kaydı BİZ tamamlar ve ayırdığını iade ETMEZ.
    expect(depo.kayitlar.size).toBe(1001);
    expect(await durum(id)).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 1001 });
    expect(await sayac("vektor_saklanan")).toBeGreaterThanOrEqual(depo.kayitlar.size); // asla eksik sayılmaz (eski kod: 500)
    // Yeniden deneme: kayıt 1001 = parça sayısı, net artış yok; belge `tamam` olur ve sayaç gerçek sayıdır ya da (güvenli yönde) üstündedir.
    expect(await vektorle(A, id)).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBeGreaterThanOrEqual(1001);
  });

  test("cakisma_kayit_guncellemesi_hata_verirse_kaybeden_iade_etmez", async () => {
    const k = kanun("2002");
    const id = "tr://kanun/2002";
    await yazBelge(ab, k, maddeMetni(3));
    expect(await vektorle(ab, id)).toBe("tamam");
    await yazBelge(ab, k, maddeMetni(5), { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
    // Kaybedenin "kayıt kapsıyor mu" güncellemesi düşer: belirsizlikte iade edilmez.
    const { db, vurulan } = hataliDb(DB, /SET vektor_sayisi = \?2 WHERE kimlik = \?1 AND vektor_sayisi < \?2/);
    const A = sahteBaglam({ env: baglamEnv(db) });
    const B = ikinciBaglam(A);
    ortakEmbedKapisi(A, B);
    const sonuclar = await Promise.all([vektorle(A, id), vektorle(B, id)]);
    expect([...sonuclar].sort()).toEqual(["hata", "tamam"]);
    expect(vurulan.sayi).toBe(1); // yalnız kaybeden denedi
    // İki çağrı +2 ayırdı (7); kaybeden iade etmedi: sayaç gerçek vektör sayısının (5) üstünde kalır, altına inmez.
    expect(await durum(id)).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 5 });
    expect(A.depo.kayitlar.size).toBe(5);
    expect(await sayac("vektor_saklanan")).toBe(7);
  });

  test("esanli_vektorle_buyuyen_belge_ayirdigini_yalniz_kaybeden_iade_eder", async () => {
    const k = kanun("2002");
    const id = "tr://kanun/2002";
    await yazBelge(ab, k, maddeMetni(3));
    expect(await vektorle(ab, id)).toBe("tamam");
    await yazBelge(ab, k, maddeMetni(5), { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
    expect(await sayac("vektor_saklanan")).toBe(3);

    embedKapisi(ab, 2);
    const sonuclar = await Promise.all([vektorle(ab, id), vektorle(ab, id)]);
    expect([...sonuclar].sort()).toEqual(["hata", "tamam"]);
    // İki çağrı da +2 ayırdı (7); kaybeden kendi 2'sini iade etti: gerçek vektör sayısı 5.
    expect(await sayac("vektor_saklanan")).toBe(5);
    expect(await durum(id)).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 5 });
    expect(ab.depo.kayitlar.size).toBe(5);
  });

  test("embed_hatasi_hata_doner_kota_iade_edilir_hicbir_sey_yazilmaz", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    ab.gomme.hata = true;
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("hata");
    expect(ab.depo.kayitlar.size).toBe(0);
    expect(await sayac("vektor_saklanan")).toBe(0);
    expect((await durum("tr://kanun/6098")).indeks_durumu).toBe("vektor_bekliyor");
  });

  test("belge_yok_ya_da_parcasiz_hata", async () => {
    expect(await vektorle(ab, "tr://kanun/404")).toBe("hata");
    await DB.prepare(
      "INSERT INTO belge (kimlik,tur,kaynak,kaynak_kolu,kunye_json,tamlik,alinma_zamani,indeks_durumu,kokleyici) VALUES ('bos','karar','x','canli','{}','tam','2027-01-01','vektor_bekliyor','k')",
    ).run();
    expect(await vektorle(ab, "bos")).toBe("hata");
    expect(await sayac("vektor_saklanan")).toBe(0);
  });

  test("yeniden_dizinleme_yalniz_net_artisi_ayirir_ve_artani_siler", async () => {
    const k = kanun("2002");
    const id = "tr://kanun/2002";
    // 3 parça → sayaç 3.
    await yazBelge(ab, k, maddeMetni(3));
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(3);

    // 5 parçaya büyür: belge `vektor_bekliyor` olur, eski vektörler kayıtlı kalır; yalnız +2 ayrılır (3'ü yerinde değişir).
    await yazBelge(ab, k, maddeMetni(5), { alinma_zamani: "2027-01-21T10:00:00.000+03:00" });
    expect(await durum(id)).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 3 });
    expect(await sayac("vektor_saklanan")).toBe(3);
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(5);
    expect(kimlikler()).toEqual([0, 1, 2, 3, 4].map((i) => `${id}#${i}`));

    // 2 parçaya küçülür: net artış yok; artan 3 vektör SİLİNİR ve iade tam bir kez yapılır.
    await yazBelge(ab, k, maddeMetni(2), { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
    expect(await sayac("vektor_saklanan")).toBe(5);
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(kimlikler()).toEqual([`${id}#0`, `${id}#1`]);
    expect(ab.depo.silinenler.sort()).toEqual([`${id}#2`, `${id}#3`, `${id}#4`]);
    expect(await sayac("vektor_saklanan")).toBe(2);
    expect(await durum(id)).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 2 });
    // Yeniden çağrı (zaten tamam) ikinci kez iade ETMEZ.
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(2);
  });

  test("silme_hatasi_belgeyi_bekliyor_birakir_yeniden_denemede_silinir_ve_iade_edilir", async () => {
    const k = kanun("2002");
    const id = "tr://kanun/2002";
    await yazBelge(ab, k, maddeMetni(3));
    await vektorle(ab, id);
    await yazBelge(ab, k, maddeMetni(1), { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
    ab.depo.silmeHatasi = true;
    expect(await vektorle(ab, id)).toBe("hata");
    // Silinemeyen vektörler hâlâ Vectorize'dadır: sayaçta KALIR (iade yok), kayıt gerçek sayıyı (3) tutar, belge `tamam` OLMAZ ve Cron listesinde kalır.
    expect(await sayac("vektor_saklanan")).toBe(3);
    expect(await durum(id)).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 3 });
    expect(ab.depo.kayitlar.size).toBe(3);
    expect(await vektorBekleyenler(ab, 10)).toEqual([id]);
    // `tamam` olmayan belge anlam aramasında bulunmaz (artık vektörler yanlış sonuç vermez).
    expect(await anlamAra(ab, "hüküm", {}, 10)).toEqual([]);
    // Silme düzelince aynı belge yeniden denenir: artan 2 vektör silinir, iade tam bir kez yapılır, belge `tamam` olur.
    ab.depo.silmeHatasi = false;
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(kimlikler()).toEqual([`${id}#0`]);
    expect(await sayac("vektor_saklanan")).toBe(1);
    expect(await durum(id)).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 1 });
    expect(await vektorBekleyenler(ab, 10)).toEqual([]);
    // Artık `tamam`: tekrar çağrı ikinci kez iade ETMEZ.
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(1);
  });

  test("tavan_doluyken_ayni_boyutlu_yeniden_dizinleme_gecer_net_artis_yok", async () => {
    const k = kanun("2002");
    await yazBelge(ab, k, maddeMetni(3));
    await vektorle(ab, "tr://kanun/2002");
    await sayaciKur("vektor_saklanan", VEKTOR_TAVANI); // tavan tam dolu
    await yazBelge(ab, k, maddeMetni(3, " değişti"), { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
    expect(await vektorle(ab, "tr://kanun/2002")).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(VEKTOR_TAVANI);
    // Ama büyüme tavana takılır: eski vektörler kalır, belge yalniz_fts olur.
    await yazBelge(ab, k, maddeMetni(4), { alinma_zamani: "2027-01-23T10:00:00.000+03:00" });
    expect(await vektorle(ab, "tr://kanun/2002")).toBe("kota");
    expect((await durum("tr://kanun/2002")).indeks_durumu).toBe("yalniz_fts");
    expect(await sayac("vektor_saklanan")).toBe(VEKTOR_TAVANI);
  });

  test("vektorlenirken_yeniden_yazilan_belge_tamam_olmaz", async () => {
    const k = kanun("2002");
    const id = "tr://kanun/2002";
    await yazBelge(ab, k, maddeMetni(4));
    // Gömme sürerken belge yeniden yazılır (2 parça).
    const orijinal = ab.embed;
    ab.embed = async (m) => {
      await yazBelge(ab, k, maddeMetni(2), { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
      return orijinal(m);
    };
    expect(await vektorle(ab, id)).toBe("hata");
    // Yazılan 4 vektör gerçektir: kayıtlı ve sayaçta; ama belge `tamam` OLMADI (eski parçaların vektörleri).
    expect(await durum(id)).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 4 });
    expect(await sayac("vektor_saklanan")).toBe(4);
    expect(await anlamAra(ab, "hüküm", {}, 10)).toEqual([]); // `tamam` olmayan belge anlam aramasında bulunmaz
    // Yeniden denenince 2 parçaya göre toparlanır: artan 2 vektör silinir ve iade edilir.
    ab.embed = orijinal;
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await sayac("vektor_saklanan")).toBe(2);
    expect(kimlikler()).toEqual([`${id}#0`, `${id}#1`]);
  });
});

// --- R1 M-1: gömme maliyeti (Workers AI) `gomme_parca_aylik` akış sayacından geçer ------------------------------------------------------------------------------------

describe("vektorle: gömme kotası gomme_parca_aylik (son inceleme R1 M-1)", () => {
  const gomme = async (): Promise<number> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'gomme_parca_aylik'").first<{ kullanilan: number }>())?.kullanilan ?? 0;
  const gommeKur = (deger: number, saat: Date = SAAT): Promise<unknown> =>
    DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('gomme_parca_aylik', ?1, ?2) ON CONFLICT (kalem) DO UPDATE SET donem_bas = excluded.donem_bas, kullanilan = excluded.kullanilan")
      .bind(donemBasi("gomme_parca_aylik", saat), deger)
      .run();
  const stok = async (): Promise<number> => sayac("vektor_saklanan");
  const YENIDEN = (n: number): { alinma_zamani: string } => ({ alinma_zamani: `2027-01-${20 + n}T10:00:00.000+03:00` });

  test("ilk_gomme_ve_yeniden_gomme_gomulen_parca_sayisi_kadar_sayaca_girer_ek_sifir_olsa_bile", async () => {
    const k = kanun("2002");
    const id = "tr://kanun/2002";
    await yazBelge(ab, k, maddeMetni(3));
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await gomme()).toBe(3);
    expect(await stok()).toBe(3);

    // İçerik değişti, parça sayısı AYNI (ek = 0: stok rezervi yok): gömme çağrısı yine de 3 parça gömer ve sayaçtan geçer.
    await yazBelge(ab, k, maddeMetni(3, " değişti"), YENIDEN(1));
    ab.gomulenler.length = 0;
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(ab.gomulenler).toHaveLength(3);
    expect(await gomme()).toBe(6);
    expect(await stok()).toBe(3); // stok değişmedi

    // Belge küçüldü (ek = 0): 2 parça gömülür, 2 sayılır.
    await yazBelge(ab, k, maddeMetni(2), YENIDEN(2));
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await gomme()).toBe(8);
    expect(await stok()).toBe(2);

    // Zaten `tamam` belge: gömme yok, sayaç da artmaz.
    expect(await vektorle(ab, id)).toBe("tamam");
    expect(await gomme()).toBe(8);
  });

  test("yeniden_gomme_sayac_doluysa_atlanir_belge_vektor_bekliyor_kalir_gomme_ve_vectorize_cagrisi_yok", async () => {
    const k = kanun("2002");
    const id = "tr://kanun/2002";
    await yazBelge(ab, k, maddeMetni(3));
    await vektorle(ab, id);
    await gommeKur(GOMME_PARCA_TAVANI_AYLIK - 2); // 3 parçalık yeniden gömme için yalnız 2 yer var
    await yazBelge(ab, k, maddeMetni(3, " değişti"), YENIDEN(1));
    ab.gomulenler.length = 0;
    const upsertOnce = [...ab.depo.upsertBoyutlari];

    expect(await vektorle(ab, id)).toBe("gomme_kotasi");
    expect(ab.gomulenler).toEqual([]); // ücretli gömme çağrısı HİÇ yapılmadı
    expect(ab.depo.upsertBoyutlari).toEqual(upsertOnce);
    expect(await gomme()).toBe(GOMME_PARCA_TAVANI_AYLIK - 2); // reddedilen ayırma sayaca yazmaz
    expect(await stok()).toBe(3);
    expect(await durum(id)).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 3 }); // `yalniz_fts` DEĞİL: yeni dönemde yeniden denenir
    expect(await vektorBekleyenler(ab, 10)).toEqual([id]);
    expect(ab.depo.kayitlar.size).toBe(3); // eski vektörler yerinde
    // Yeni içerik D1'de (FTS dizinine bağlı `parca` tablosunda) durur: kelime araması çalışmaya devam eder (canlı kaynak etkilenmez).
    const yeniParca = await DB.prepare("SELECT COUNT(*) AS n FROM parca WHERE belge_kimlik = ?1 AND ham LIKE '%değişti%'").bind(id).first<{ n: number }>();
    expect(yeniParca!.n).toBe(3);

    // Dönem değişince (fatura günü) sayaç sıfırlanır ve aynı belge gömülür.
    const yeniDonem = new Date("2027-02-18T00:00:00.000Z");
    const ab2 = sahteBaglam({ saat: () => yeniDonem });
    expect(await vektorle(ab2, id)).toBe("tamam");
    expect(await gomme()).toBe(3);
    expect(await durum(id)).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 3 });
  });

  test("tam_sigan_gomme_gecer_sinir_kucuk_esit", async () => {
    const k = kanun("2002");
    await yazBelge(ab, k, maddeMetni(3));
    await gommeKur(GOMME_PARCA_TAVANI_AYLIK - 3);
    expect(await vektorle(ab, "tr://kanun/2002")).toBe("tamam");
    expect(await gomme()).toBe(GOMME_PARCA_TAVANI_AYLIK);
    // Sayaç tam dolu: bir sonraki gömme (yeniden yazım) reddedilir.
    await yazBelge(ab, k, maddeMetni(3, " ikinci"), YENIDEN(1));
    expect(await vektorle(ab, "tr://kanun/2002")).toBe("gomme_kotasi");
  });

  test("buyuyen_belgede_gomme_reddedilirse_stok_ayirmasi_iade_edilir_vectorize_a_dokunulmaz", async () => {
    const k = kanun("2002");
    const id = "tr://kanun/2002";
    await yazBelge(ab, k, maddeMetni(3));
    await vektorle(ab, id);
    expect(await stok()).toBe(3);
    await gommeKur(GOMME_PARCA_TAVANI_AYLIK - 4); // 5 parçalık gömme için 4 yer
    await yazBelge(ab, k, maddeMetni(5), YENIDEN(1)); // net artış 2: stoktan ayrılır, sonra gömme reddedilir
    ab.gomulenler.length = 0;
    expect(await vektorle(ab, id)).toBe("gomme_kotasi");
    expect(await stok()).toBe(3); // ayrılan +2 geri verildi (hiçbir şey yazılmadı)
    expect(ab.gomulenler).toEqual([]);
    expect(await durum(id)).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 3 });
    expect(ab.depo.kayitlar.size).toBe(3);
  });

  test("stok_kotasi_dolu_olan_belge_yalniz_fts_olur_gomme_sayaci_harcanmaz", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI); // 4 parça
    await sayaciKur("vektor_saklanan", VEKTOR_TAVANI - 3);
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("kota");
    expect(await gomme()).toBe(0); // stok reddi gömmeden önce: sayaç dokunulmadı
    expect((await durum("tr://kanun/6098")).indeks_durumu).toBe("yalniz_fts");
  });

  test("embed_hatasi_gomme_ayirmasini_iade_etmez_temkinli_yon_stok_ayirmasi_iade_edilir", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    ab.gomme.hata = true;
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("hata");
    // Çağrı Workers AI'a gitmiş olabilir (zaman aşımı gibi belirsiz hatalar faturalanabilir): ayrılan gömme miktarı harcanmış sayılır (akış kalemi; kota.ts sözleşmesi). Stok iade edilir.
    expect(await gomme()).toBe(4);
    expect(await stok()).toBe(0);
    ab.gomme.hata = false;
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("tamam");
    expect(await gomme()).toBe(8); // tekrar deneme yeniden ayırır
  });

  test("gomme_kotasi_dolu_oldugunda_anlamAra_etkilenmez_sorgu_gomme_kotasini_kullanmaz", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    expect(await vektorle(ab, "tr://kanun/6098")).toBe("tamam");
    await gommeKur(GOMME_PARCA_TAVANI_AYLIK); // belge gömme sayacı tam dolu
    const isabet = await anlamAra(ab, "kira bedeli", {}, 10);
    expect(isabet.length).toBeGreaterThan(0); // sorgu gömmesi `vektor_sorgu_gunluk` ile sınırlıdır (günlük 9.600): ayrı kalem
    expect(await gomme()).toBe(GOMME_PARCA_TAVANI_AYLIK);
  });
});

// --- Vectorize yazma sınırı: yerinde yeniden deneme -----------------------------------------------------------------------------------------------------------------------

describe("vektorle: Vectorize yazması düşünce yerinde yeniden denenir", () => {
  const ID = "tr://kanun/6098";
  const HIZ_SINIRI = "VECTOR_UPSERT_ERROR: 429 Too Many Requests; MADDE 1 – Gizlimetin";
  let gunlukler: Array<Record<string, unknown>>;
  beforeEach(() => {
    gunlukler = [];
    vi.spyOn(console, "log").mockImplementation((satir: string) => void gunlukler.push(JSON.parse(satir) as Record<string, unknown>));
  });
  const olaylar = (olay: string) => gunlukler.filter((g) => g.olay === olay);
  const gommeSayaci = async (): Promise<number> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'gomme_parca_aylik'").first<{ kullanilan: number }>())?.kullanilan ?? 0;

  /** `duser(n)` doğruysa n. (1 tabanlı) `upsert` çağrısı hız sınırına takılır. */
  function yazmaSiniri(duser: (n: number) => boolean): { cagri: () => number } {
    const orijinal = ab.depo.upsert;
    let n = 0;
    ab.depo.upsert = async (v) => {
      if (duser(++n)) throw new Error(HIZ_SINIRI);
      return orijinal(v);
    };
    return { cagri: () => n };
  }
  /** Beklemeler sırayla ≈ 10, 20, 30 sn; rastgele pay yalnız uzatır (< 5 sn). */
  function beklemelerDogru(adet: number): void {
    expect(ab.beklemeler).toHaveLength(adet);
    ab.beklemeler.forEach((ms, i) => {
      expect(ms).toBeGreaterThanOrEqual((i + 1) * 10_000);
      expect(ms).toBeLessThan((i + 1) * 10_000 + 5_000);
    });
  }

  test("sınır geçince belge aynı gömmeyle tamamlanır; sayaçlar bir kez artar", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    const { cagri } = yazmaSiniri((n) => n <= 2);
    const embed = vi.spyOn(ab, "embed");
    expect(await vektorle(ab, ID)).toBe("tamam");
    expect(cagri()).toBe(3);
    beklemelerDogru(2);
    expect(embed).toHaveBeenCalledTimes(1); // gömme atılmadı, yeniden üretilmedi
    expect(await gommeSayaci()).toBe(4);
    expect(await sayac("vektor_saklanan")).toBe(4);
    expect(await durum(ID)).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 4 });
    expect(olaylar("vektorle_hata")).toEqual([]);
    expect(olaylar("vektorlendi")).toMatchObject([{ kimlik: ID, vektor: 4, yazma_yeniden: 2 }]);
  });

  test("ilk denemede yazılan belgede bekleme yoktur", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    expect(await vektorle(ab, ID)).toBe("tamam");
    expect(ab.beklemeler).toEqual([]);
    expect(olaylar("vektorlendi")).toMatchObject([{ yazma_yeniden: 0 }]);
  });

  test("sınır sürerse 4 denemede bırakılır: beklemeler dakikalık pencereyi aşar, ayrılan kota bir kez iade edilir, hata iletisi günlüğe girmez", async () => {
    // Başka bir belgenin 3 vektörü sayaçta: iki kez iade 0'da kırpılıp gizlenmesin.
    await yazBelge(ab, kanun("2002"), maddeMetni(3));
    expect(await vektorle(ab, "tr://kanun/2002")).toBe("tamam");
    await yazBelge(ab, kanun(), KANUN_METNI);
    const { cagri } = yazmaSiniri((n) => n <= 20); // sonsuz denemede de test biter
    const embed = vi.spyOn(ab, "embed");
    vi.spyOn(Math, "random").mockReturnValue(0); // en kısa beklemeler
    expect(await vektorle(ab, ID)).toBe("hata");
    expect(cagri()).toBe(4);
    beklemelerDogru(3);
    expect(ab.beklemeler.reduce((t, ms) => t + ms, 0)).toBeGreaterThanOrEqual(60_000);
    expect(embed).toHaveBeenCalledTimes(1);
    expect(await sayac("vektor_saklanan")).toBe(3);
    expect(await durum(ID)).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 0 });
    expect(olaylar("vektorle_hata")).toEqual([{ zaman: expect.any(String), olay: "vektorle_hata", kimlik: ID, ayrilan: 4, yazilan: 0, asama: "yazma", neden: "hiz_siniri", yazma_yeniden: 3 }]);
    expect(JSON.stringify(gunlukler)).not.toMatch(/Gizlimetin|Too Many/);
  });

  test("deneme hakkı belge başınadır: çok dilimli belgede dilimler aynı üç yeniden denemeyi paylaşır", async () => {
    await yazBelge(ab, kanun("1001"), maddeMetni(1001)); // 500 + 500 + 1
    const { cagri } = yazmaSiniri((n) => n % 2 === 1 && n <= 5); // her dilimin ilk denemesi düşer
    expect(await vektorle(ab, "tr://kanun/1001")).toBe("tamam");
    expect(cagri()).toBe(6);
    beklemelerDogru(3);
    expect(ab.depo.upsertBoyutlari).toEqual([500, 500, 1]); // yazılan dilim yeniden yazılmaz
    expect(await sayac("vektor_saklanan")).toBe(1001);

    // Hak ikinci dilimde biterse: ilk dilim kayıtlı kalır, yalnız yazılmayan kısım iade edilir.
    await yazBelge(ab, kanun("1002"), maddeMetni(1001));
    ab.beklemeler.length = 0;
    const ikinci = yazmaSiniri((n) => n === 1 || n >= 3);
    expect(await vektorle(ab, "tr://kanun/1002")).toBe("hata");
    expect(ikinci.cagri()).toBe(5); // 2 (ilk dilim) + 3 (ikinci dilim)
    beklemelerDogru(3);
    expect(await durum("tr://kanun/1002")).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 500 });
    expect(await sayac("vektor_saklanan")).toBe(1501);
  });

  test("beklerken belgeyi başka bir çağrı tamamlarsa sayaç gerçek vektör sayısında kalır", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    yazmaSiniri((n) => n === 1);
    ab.bekle = async () => {
      expect(await sayac("vektor_saklanan")).toBe(4); // ayırma bekleme boyunca durur
      expect(await vektorle({ ...ab, bekle: async () => undefined }, ID)).toBe("tamam");
    };
    expect(await vektorle(ab, ID)).toBe("hata"); // CAS'ı öbür çağrı kazandı; bu çağrı kendi ayırdığını iade eder
    expect(olaylar("vektorle_cakisma")).toMatchObject([{ ayrilan: 4, iade: 4 }]);
    expect(await sayac("vektor_saklanan")).toBe(4);
    expect(await durum(ID)).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 4 });
  });

  test("beklerken yeniden yazılan belge `tamam` olmaz", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    yazmaSiniri((n) => n === 1);
    ab.bekle = async () => void (await yazBelge(ab, kanun(), maddeMetni(4, " yeni"), { alinma_zamani: "2027-01-22T10:00:00.000+03:00" }));
    expect(await vektorle(ab, ID)).toBe("hata");
    expect(ab.depo.kayitlar.size).toBe(0); // eski metnin vektörü yazılmaz
    expect(await durum(ID)).toMatchObject({ indeks_durumu: "vektor_bekliyor", vektor_sayisi: 0 });
    expect(await sayac("vektor_saklanan")).toBe(0);
  });

  test("beklerken yeniden yazılıp vektörlenen belgenin vektörleri eskisiyle ezilmez", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    yazmaSiniri((n) => n === 1);
    const degerler = () => [...ab.depo.kayitlar.values()].map((v) => [...v.values]);
    let yeni: number[][] = [];
    ab.bekle = async () => {
      await yazBelge(ab, kanun(), maddeMetni(4, " yeni"), { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
      expect(await vektorle({ ...ab, bekle: async () => undefined }, ID)).toBe("tamam");
      yeni = degerler();
    };
    expect(await vektorle(ab, ID)).toBe("hata");
    expect(yeni).toHaveLength(4);
    expect(degerler()).toEqual(yeni);
    expect(await sayac("vektor_saklanan")).toBe(4);
    expect(await durum(ID)).toMatchObject({ indeks_durumu: "tamam", vektor_sayisi: 4 });
  });

  test("bağlam bekleme vermezse gerçek saat beklenir", async () => {
    await yazBelge(ab, kanun(), KANUN_METNI);
    yazmaSiniri((n) => n === 1);
    const bekle = vi.spyOn(GERCEK_SAAT, "bekle").mockResolvedValue(undefined);
    expect(await vektorle({ ...ab, bekle: undefined }, ID)).toBe("tamam");
    expect(bekle).toHaveBeenCalledTimes(1);
    expect(bekle.mock.calls[0]![0]).toBeGreaterThanOrEqual(10_000);
  });

  test("`vektorle_hata` düşülen adımı ve sabit nedeni yazar", async () => {
    const dene = async (hazirla: (b: SahteBaglam) => void, db?: D1Database): Promise<Record<string, unknown> | undefined> => {
      await temizle();
      const b = sahteBaglam(db === undefined ? {} : { env: baglamEnv(db) });
      await yazBelge(ab, kanun(), KANUN_METNI);
      hazirla(b);
      gunlukler.length = 0;
      expect(await vektorle(b, ID)).toBe("hata");
      return olaylar("vektorle_hata")[0];
    };
    const gommeHatasi = (ileti: string) => (b: SahteBaglam) => void (b.embed = async () => Promise.reject(new Error(ileti)));
    const yazmaHatasi = (ileti: string) => (b: SahteBaglam) => void (b.depo.upsert = async () => Promise.reject(new Error(ileti)));
    const yok = () => undefined;
    expect(await dene(yok, hataliDb(DB, /SELECT sira, ham FROM parca/).db)).toMatchObject({ asama: "hazirlik", neden: "diger" });
    expect(await dene(gommeHatasi("embed_yaniti_gecersiz"))).toMatchObject({ asama: "gomme", neden: "diger", yazma_yeniden: 0 });
    expect(await dene(gommeHatasi("3040: rate limit exceeded"))).toMatchObject({ asama: "gomme", neden: "hiz_siniri" });
    expect(await dene(yazmaHatasi("RATE_LIMITED"))).toMatchObject({ asama: "yazma", neden: "hiz_siniri" });
    expect(await dene(yazmaHatasi("Status 429"))).toMatchObject({ asama: "yazma", neden: "hiz_siniri" });
    expect(await dene(yazmaHatasi("too many requests"))).toMatchObject({ asama: "yazma", neden: "hiz_siniri" });
    expect(await dene(yazmaHatasi("failed to generate mutation 14290"))).toMatchObject({ asama: "yazma", neden: "diger" });
    expect(await dene(yok, hataliDb(DB, /WHERE kimlik = \?1 AND vektor_sayisi = \?5/).db)).toMatchObject({ asama: "kayit", neden: "diger", yazilan: 4 });
  });
});

describe("vektör kimliği", () => {
  test("uzun_kimlik_sha256_onekiyle_64_bayti_asmaz_ve_metadatada_tam_kimlik_durur", async () => {
    const uzun = `korpus:${"cok-uzun-belge-kimligi-".repeat(8)}`;
    expect(uzun.length).toBeGreaterThan(64);
    const s = await yazBelge(ab, adressizKarar(uzun), maddeMetni(3).replaceAll("MADDE ", "Madde ") + "\n\nİkinci paragraf.", { kaynak_kolu: "arsiv_soguk" });
    expect(s.kimlik).toBe(uzun);
    expect(await vektorle(ab, uzun)).toBe("tamam");
    const idler = kimlikler();
    expect(idler.length).toBeGreaterThan(0);
    const bayt = new TextEncoder();
    for (const id of idler) {
      expect(bayt.encode(id).length, id).toBeLessThanOrEqual(64);
      expect(id.startsWith("h~")).toBe(true);
      expect(id).not.toContain("cok-uzun"); // kimlik ham olarak id'de değil
    }
    expect(new Set(idler).size).toBe(idler.length);
    for (const k of ab.depo.kayitlar.values()) expect(k.metadata.belge_kimlik).toBe(uzun); // eşleme metadata'da
    // Kararlıdır (aynı belge → aynı kimlikler): yeniden dizinleme yerinde değiştirir.
    expect(await vektorKimligiOnEki(uzun)).toBe(await vektorKimligiOnEki(uzun));
    expect(idler[0]).toBe(vektorKimligi(await vektorKimligiOnEki(uzun), 0));
    // Aranınca doğru belgeye döner (id ayrıştırılmaz, metadata'dan okunur).
    const isabet = await anlamAra(ab, "ikinci paragraf", {}, 5);
    expect(isabet[0]).toMatchObject({ belge_kimlik: uzun });
  });

  test("sinir_59_bayt_dogrudan_60_bayt_ozetli_cok_baytli_karakterler_bayt_sayilir", async () => {
    const a59 = "a".repeat(59);
    const a60 = "a".repeat(60);
    expect(await vektorKimligiOnEki(a59)).toBe(a59); // `a59#1999` = 64 bayt
    expect(`${a59}#1999`.length).toBe(64);
    expect(await vektorKimligiOnEki(a60)).toMatch(/^h~[0-9a-f]{48}$/);
    const sh = "ş".repeat(30); // 30 karakter ama 60 bayt
    expect(sh.length).toBe(30);
    expect(await vektorKimligiOnEki(sh)).toMatch(/^h~/);
    // `h~` ile başlayan gerçek kimlik de özetlenir: özet düzeniyle çakışamaz.
    expect(await vektorKimligiOnEki("h~abc")).toMatch(/^h~[0-9a-f]{48}$/);
    expect(await vektorKimligiOnEki("h~abc")).not.toBe("h~abc");
    // Farklı kimlikler farklı önek.
    expect(await vektorKimligiOnEki(a60)).not.toBe(await vektorKimligiOnEki(`${a60}b`));
  });
});

describe("vektorBekleyenler", () => {
  test("en_eski_once_sinirli_ve_yalniz_vektor_bekliyor", async () => {
    for (const no of ["1001", "1002", "1003", "1004"]) await yazBelge(ab, kanun(no), maddeMetni(1));
    await yazBelge(ab, kanun("1005"), maddeMetni(1), { vektorle: false }); // yalniz_fts
    await vektorle(ab, "tr://kanun/1002"); // tamam
    expect(await vektorBekleyenler(ab, 10)).toEqual(["tr://kanun/1001", "tr://kanun/1003", "tr://kanun/1004"]);
    expect(await vektorBekleyenler(ab, 2)).toEqual(["tr://kanun/1001", "tr://kanun/1003"]);
    expect(await vektorBekleyenler(ab, 0)).toEqual([]);
    expect(await vektorBekleyenler(ab, -3)).toEqual([]);
    await expect(vektorBekleyenler(ab, 1.5)).rejects.toThrow(RangeError);
    await expect(vektorBekleyenler(ab, Number.NaN)).rejects.toThrow(RangeError);
  });
});

describe("anlamAra", () => {
  async function iki(): Promise<void> {
    await yazBelge(ab, kanun(), "MADDE 1 – Kira bedeli her ayın ilk günü ödenir.\nMADDE 2 – Ortaklık payı devredilemez.");
    await yazBelge(ab, karar(), "Davacı kira bedelinin tahsilini istemiştir. Mahkeme davayı kabul etmiştir.\n\nTazminat talebi reddedilmiştir.", { kaynak_kolu: "arsiv_sicak" });
    await vektorle(ab, "tr://kanun/6098");
    await vektorle(ab, "tr://yargitay/3-hukuk-dairesi/2020-100/2021-200");
  }

  test("anlam_ara_filtre_ve_isabet", async () => {
    await iki();
    const hepsi = await anlamAra(ab, "kira bedeli ödeme", {}, 10);
    expect(hepsi.length).toBe(ab.depo.kayitlar.size);
    // Skora göre azalan sıra; alanlar doğru.
    for (let i = 1; i < hepsi.length; i++) expect(hepsi[i - 1]!.skor).toBeGreaterThanOrEqual(hepsi[i]!.skor);
    const ilk = hepsi[0]!;
    expect(ilk).toEqual({
      belge_kimlik: "tr://kanun/6098",
      skor: expect.any(Number),
      kaynak_kolu: "canli",
      parca_sira: 0,
      madde_no: "1",
      alinti: "MADDE 1 – Kira bedeli her ayın ilk günü ödenir.",
    });
    // `tur` filtresi: yalnız o türün parçaları; Vectorize'a filtre aktarılır; D1 tarafı da türü doğrular.
    const sadeceKarar = await anlamAra(ab, "kira bedeli ödeme", { tur: "karar" }, 10);
    expect(sadeceKarar.length).toBeGreaterThan(0);
    expect(sadeceKarar.every((i) => i.belge_kimlik.startsWith("tr://yargitay/") && i.kaynak_kolu === "arsiv_sicak" && i.madde_no === null)).toBe(true);
    expect(ab.depo.sorgular.at(-1)!.secenek).toEqual({ topK: 10, returnValues: true, returnMetadata: "all", filter: { tur: { $eq: "karar" } } }); // `returnValues`: kesin puan (yoksa Vectorize yaklaşık puan verir)
    expect(ab.depo.sorgular[0]!.secenek).not.toHaveProperty("filter");
    const sadeceMevzuat = await anlamAra(ab, "ortaklık payı", { tur: "mevzuat" }, 10);
    expect(sadeceMevzuat.every((i) => i.belge_kimlik === "tr://kanun/6098")).toBe(true);
    expect(await anlamAra(ab, "kira", { tur: "rg" }, 10)).toEqual([]);
    // Sorgu vektörü sorgu önekiyle gömüldü (belge öneki DEĞİL) ve 256 boyutludur.
    expect(ab.gomulenler.at(-1)).toBe(gemmaSorguMetni("kira"));
    expect(ab.depo.sorgular[0]!.vektor).toHaveLength(VEKTOR_BOYUTU);
    // Alıntı en çok 400 karakter.
    expect(sadeceKarar.every((i) => i.alinti.length <= 400)).toBe(true);
  });

  test("mahkeme_suzgeci: istenen mahkemeler Vectorize süzgecine gider ve topK'dan önce uygulanır", async () => {
    const AYM = { kaynak: "aym", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: "Birinci Bölüm", karar_no: null };
    for (let i = 0; i < 4; i++) await yazBelge(ab, karar({ ...AYM, kimlik: `aym:${i}`, esas_no: `2019/${i + 1}` }), "Kira tahliye.");
    await yazBelge(ab, karar({ kimlik: "yargitay:1", esas_no: "2020/1", karar_no: "2021/1" }), "Kira sözleşmesinin sona ermesi nedeniyle tahliye istenmiştir.");
    await yazBelge(ab, karar({ kimlik: "bedesten:2", tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "5. Daire", esas_no: "2020/2", karar_no: "2021/2" }), "Lojmandan tahliye ve kira farkı istenmiştir.");
    await yazBelge(ab, adressizKarar("korpus:emsal:3", { mahkeme: "Ankara 3. Asliye Hukuk Mahkemesi", daire: null, esas_no: "2020/3", karar_no: "2021/3" }), "Kira tahliye emsal.");
    await yazBelge(ab, karar({ kimlik: "bedesten:4", tur: "YARGITAYKARARI", daire: null, esas_no: "2020/4", karar_no: "2021/4" }), "Kira nedeniyle tahliye.");
    for (const kimlik of (await DB.prepare("SELECT kimlik FROM belge").all<{ kimlik: string }>()).results.map((s) => s.kimlik)) expect(await vektorle(ab, kimlik)).toBe("tamam");
    const ara = async (mahkemeler: string[] | undefined, topK = 10) => (await anlamAra(ab, "kira tahliye", { tur: "karar", mahkemeler }, topK)).map((i) => i.belge_kimlik);
    const sonSuzgec = () => ab.depo.sorgular.at(-1)!.secenek!.filter;

    expect((await ara(undefined, 3)).some((k) => k.startsWith("tr://yargitay/"))).toBe(false); // önkoşul: süzgeçsiz ilk 3 aday Yargıtay'ı taşımıyor
    expect(sonSuzgec()).toEqual({ tur: { $eq: "karar" } });
    // Adresi üretilemeyen kararın mahkemesi bilinmiyor: her aramada gelir, çağıran künyesinden süzer. Korpusun emsal kaydı yalnız istenince gelir.
    expect((await ara(["yargitay"], 3)).sort()).toEqual(["bedesten:4", "tr://yargitay/3-hukuk-dairesi/2020-1/2021-1"]);
    expect(sonSuzgec()).toEqual({ tur: { $eq: "karar" }, mahkeme_duzeyi: { $in: ["yargitay", "adressiz"] } });
    expect((await ara(["yargitay", "danistay"], 3)).sort()).toEqual(["bedesten:4", "tr://danistay/5-daire/2020-2/2021-2", "tr://yargitay/3-hukuk-dairesi/2020-1/2021-1"]);
    expect(await ara(["istinaf", "yerel"])).toEqual(["bedesten:4"]);
    expect((await ara(["istinaf", "yerel", "emsal"])).sort()).toEqual(["bedesten:4", "korpus:emsal:3"]);
  });

  test("sorgu_gomulmeden_once_maskelenir_ham_kimlik_iban_kart_workers_AIya_gitmez", async () => {
    await iki();
    const tckn = "10000000146";
    const iban = "TR330006100519786457841326";
    const kart = "4111111111111111";
    // Maskeleme, belge metnini yazarken kullanılanla aynı işlevdir: bu üç değer gerçekten geçerli (sağlamalı) olduğundan maskelenir.
    const sorgu = `kira alacağı ${tckn} nolu kişi ${iban} hesabı ${kart} kartı`;
    const once = ab.gomulenler.length;
    await anlamAra(ab, sorgu, {}, 5);
    const gomulen = ab.gomulenler.slice(once);
    expect(gomulen).toHaveLength(1);
    expect(gomulen[0]).not.toContain(tckn);
    expect(gomulen[0]).not.toContain(iban);
    expect(gomulen[0]).not.toContain(kart);
    expect(gomulen[0]).toBe(gemmaSorguMetni("kira alacağı [TCKN] nolu kişi [IBAN] hesabı [KART] kartı"));
    // Hiçbir yerde ham değer yok: Vectorize'a giden vektör maskeli metinden türedi.
    expect(ab.gomulenler.join("\n")).not.toMatch(/10000000146|TR33\s?0006|4111\s?1111/);
    // Maskeli sorgu hâlâ eşleşir: belge metni de maskeli gömülür (aynı belirteçler).
    expect(ab.depo.sorgular.at(-1)!.vektor).toEqual(sahteVektor(gemmaSorguMetni("kira alacağı [TCKN] nolu kişi [IBAN] hesabı [KART] kartı")));
    // Günlüğe de sorgu yazılmaz.
    const g = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await anlamAra(ab, sorgu, {}, 5);
    expect(g.mock.calls.flat().join("\n")).not.toMatch(/10000000146|TR33\s?0006|4111\s?1111|kira alacağı/);
  });

  test("topK_sinirlari_ve_gecersiz_girdiler", async () => {
    await iki();
    await anlamAra(ab, "kira", {}, 1000);
    await anlamAra(ab, "kira", {}, 0);
    await anlamAra(ab, "kira", {}, 2.9);
    await anlamAra(ab, "kira", {}, Number.NaN);
    expect(ab.depo.sorgular.map((s) => s.secenek?.topK)).toEqual([ANLAM_TOPK_AZAMI, 1, 2, 10]);
    expect(ANLAM_TOPK_AZAMI).toBe(50); // dizinsiz metadata için returnMetadata "all" → topK ≤ 50
    await expect(anlamAra(ab, "kira", { tur: "ictihat" as "karar" }, 5)).rejects.toThrow(RangeError);
    // Boş sorgu: ne gömme ne kota.
    const n = ab.gomulenler.length;
    const kullanilan = await sayac("vektor_sorgu_gunluk");
    expect(await anlamAra(ab, "   ", {}, 5)).toEqual([]);
    expect(ab.gomulenler.length).toBe(n);
    expect(await sayac("vektor_sorgu_gunluk")).toBe(kullanilan);
  });

  test("yalniz_tamam_belgeler_doner", async () => {
    await iki();
    // Belge yeniden yazılınca (vektor_bekliyor) eski vektörleri aramada GÖRÜNMEZ.
    await yazBelge(ab, kanun(), "MADDE 1 – Yepyeni metin.", { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
    const r = await anlamAra(ab, "kira bedeli", {}, 10);
    expect(r.every((i) => i.belge_kimlik !== "tr://kanun/6098")).toBe(true);
    expect(r.length).toBeGreaterThan(0); // karar hâlâ bulunur
    await vektorle(ab, "tr://kanun/6098");
    const s = await anlamAra(ab, "yepyeni metin", { tur: "mevzuat" }, 10);
    expect(s[0]).toMatchObject({ belge_kimlik: "tr://kanun/6098", alinti: "MADDE 1 – Yepyeni metin." });
  });

  test("gunluk_sorgu_kotasi_sayilir_dolunca_AnlamAramaHatasi_kota_ve_embed_yok", async () => {
    await iki();
    const n = ab.gomulenler.length;
    await anlamAra(ab, "kira", {}, 5);
    expect(await sayac("vektor_sorgu_gunluk")).toBe(1);
    expect(ab.gomulenler.length).toBe(n + 1);
    await sayaciKur("vektor_sorgu_gunluk", VEKTOR_SORGU_TAVANI_GUNLUK);
    const gomulen = ab.gomulenler.length;
    const sorgular = ab.depo.sorgular.length;
    const hata = await anlamAra(ab, "kira", {}, 5).catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(AnlamAramaHatasi);
    expect((hata as AnlamAramaHatasi).asama).toBe("kota");
    expect((hata as AnlamAramaHatasi).message).toBe("anlam_ara_kota"); // sorgu iletide yok
    expect(ab.gomulenler.length).toBe(gomulen); // gömme yapılmadı
    expect(ab.depo.sorgular.length).toBe(sorgular); // Vectorize sorgulanmadı
    expect(await sayac("vektor_sorgu_gunluk")).toBe(VEKTOR_SORGU_TAVANI_GUNLUK);
    // Ertesi gün (UTC gece yarısı) tavan yenilenir.
    const yarin = sahteBaglam({ saat: () => new Date("2027-01-21T00:00:01.000Z") });
    expect(await anlamAra(yarin, "kira", {}, 5)).toBeDefined();
  });

  test("hata_asamalari_ayirt_edilir_ve_ileti_sorguyu_tasimaz", async () => {
    await iki();
    const sorgu = "çok gizli sorgu metni";
    const asama = async (): Promise<string> => {
      const e = await anlamAra(ab, sorgu, {}, 5).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(AnlamAramaHatasi);
      expect((e as Error).message).not.toContain("gizli");
      return (e as AnlamAramaHatasi).asama;
    };
    ab.gomme.hata = true;
    expect(await asama()).toBe("embed");
    ab.gomme.hata = false;
    ab.depo.sorguHatasi = true;
    expect(await asama()).toBe("vektor");
    ab.depo.sorguHatasi = false;
    // D1 birleştirmesi düşerse "d1".
    const d1Hatali = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare") {
          return (sql: string) => {
            if (sql.includes("json_each")) throw new Error("sahte_d1_hatasi");
            return hedef.prepare(sql);
          };
        }
        if (ad === "batch") return (d: D1PreparedStatement[]) => hedef.batch(d);
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const d1Ab = { ...ab, env: baglamEnv(d1Hatali) };
    const e = await anlamAra(d1Ab, sorgu, {}, 5).catch((x: unknown) => x);
    expect((e as AnlamAramaHatasi).asama).toBe("d1");
  });

  test("eksik_ya_da_bozuk_metadata_eslesmeleri_atlanir", async () => {
    await iki();
    const sorgu = ab.depo.query;
    ab.depo.query = async (v, s) => {
      const r = await sorgu(v, s);
      return { ...r, matches: [...r.matches, { id: "x", score: 0.9, metadata: {} }, { id: "y", score: 0.8, metadata: { belge_kimlik: "tr://kanun/6098", sira: "bir" } }, { id: "z", score: 0.79, metadata: { belge_kimlik: "yok", sira: 0 } }] as VectorizeMatch[] };
    };
    const r = await anlamAra(ab, "kira", {}, 10);
    expect(r.length).toBe(ab.depo.kayitlar.size); // bozuk ve D1'de olmayan eşleşmeler düştü
  });
});

describe("anlamAra: alt skor eşiği (`ANLAM_ALT_ESIK`)", () => {
  const KANUN = "tr://kanun/6098";
  const KARAR = "tr://yargitay/3-hukuk-dairesi/2020-100/2021-200";
  let gunlukler: Array<Record<string, unknown>>;
  beforeEach(async () => {
    await yazBelge(ab, kanun(), maddeMetni(4));
    await yazBelge(ab, karar(), KARAR_METNI);
    for (const kimlik of [KANUN, KARAR]) expect(await vektorle(ab, kimlik)).toBe("tamam");
    gunlukler = [];
    vi.spyOn(console, "log").mockImplementation((satir: string) => void gunlukler.push(JSON.parse(satir) as Record<string, unknown>));
  });

  /** Vectorize'ın yanıtını sabit skorlarla kurar (gerçekteki gibi skora göre azalan). */
  function skorla(...skorlar: Array<[kimlik: string, sira: number, skor: number]>): void {
    const matches = skorlar.map(([kimlik, sira, score]) => ({ id: vektorKimligi(kimlik, sira), score, metadata: ab.depo.kayitlar.get(vektorKimligi(kimlik, sira))!.metadata })) as VectorizeMatch[];
    ab.depo.query = async () => ({ matches, count: matches.length });
  }
  const ara = async () => (await anlamAra(ab, "kira", {}, 10)).map((i) => [i.belge_kimlik, i.parca_sira, i.skor]);

  test("0,75 geçer, 0,7499 elenir; kalanların sırası ve skoru değişmez, elenen sayısı günlüğe yazılır", async () => {
    expect(ANLAM_ALT_ESIK).toBe(0.75);
    skorla([KANUN, 3, 0.9], [KARAR, 0, 0.8], [KANUN, 0, 0.75], [KANUN, 2, 0.7499], [KANUN, 1, 0.2]);
    expect(await ara()).toEqual([[KANUN, 3, 0.9], [KARAR, 0, 0.8], [KANUN, 0, 0.75]]);
    expect(gunlukler.at(-1)).toMatchObject({ olay: "anlam_ara", eslesme: 5, elenen: 2, isabet: 3 });
  });

  test("hepsi elenince boş liste döner, D1'de parça aranmaz", async () => {
    skorla([KARAR, 0, 0.7499], [KANUN, 0, -0.1]);
    const prepare = vi.spyOn(DB, "prepare");
    expect(await ara()).toEqual([]);
    expect(prepare.mock.calls.filter(([sql]) => sql.includes("JOIN parca"))).toEqual([]);
    expect(gunlukler.at(-1)).toMatchObject({ olay: "anlam_ara", eslesme: 2, elenen: 2, isabet: 0 });
  });
});

describe("günlük", () => {
  test("vektor_gunlugu_yalniz_kimlik_ve_sayi_tasir", async () => {
    const satirlar: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void satirlar.push(a.map(String).join(" ")));
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void satirlar.push(a.map(String).join(" ")));
    vi.spyOn(console, "warn").mockImplementation((...a: unknown[]) => void satirlar.push(a.map(String).join(" ")));
    await yazBelge(ab, kanun(), "MADDE 1 – Gizlimetin ifadesi burada geçer.");
    await vektorle(ab, "tr://kanun/6098");
    await anlamAra(ab, "gizlisorgu ifadesi", { tur: "mevzuat" }, 5);
    ab.depo.upsertHatasi = true;
    await yazBelge(ab, kanun(), "MADDE 1 – Gizlimetin ikinci.", { alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
    await vektorle(ab, "tr://kanun/6098"); // hata yolu
    ab.depo.upsertHatasi = false;
    ab.gomme.hata = true;
    await anlamAra(ab, "gizlisorgu", {}, 5).catch(() => undefined);
    expect(satirlar.length).toBeGreaterThan(0);
    for (const s of satirlar) {
      expect(s).not.toMatch(/Gizlimetin|gizlisorgu|ifadesi/i);
      expect(() => JSON.parse(s)).not.toThrow();
    }
  });
});
