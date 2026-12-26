// Şema ve paket tarayıcı testleri (Task 3): `src/uyum/sema.ts` + gerçek sözlükler (`kurallar/siniflandirma/*.yaml` → `src/uretilen/kurallar.json`).
// Ağ yok. Sözlüğün kendisinin kalitesi (≥40 desen/paket, yanlış pozitif, ReDoS) `sema-sozluk.test.ts`'tedir.

import v8 from "node:v8";
import vm from "node:vm";
import { describe, expect, test, vi } from "vitest";

import { ddlSutunlari, SEMA_AZAMI_BAYT, SEMA_AZAMI_SUTUN, semaTara, sutunAdiKatla, sutunAdiSurumleri, type Siniflandirma } from "../../src/uyum/sema";
import { ProjeProfili } from "../../src/uyum/tipler";
import { enIyiSure, siniflar, SOZLUK, sutunTara, tara, yerler } from "./sema-ortak";

describe("sütun adı katlama", () => {
  test("turkce_ve_camelcase_katlama", () => {
    expect(sutunAdiKatla("İletişim_Telefonu")).toBe("iletisim_telefonu");
    expect(sutunAdiKatla("DOĞUM_TARİHİ")).toBe("dogum_tarihi");
    expect(sutunAdiKatla("TCKimlikNo")).toBe("tc_kimlik_no");
    expect(sutunAdiKatla("phoneNumber")).toBe("phone_number");
    expect(sutunAdiKatla("clientIP")).toBe("client_ip");
    expect(sutunAdiKatla("IPAdresi")).toBe("ip_adresi");
    expect(sutunAdiKatla("ISIM")).toBe("isim"); // I → ı → i
    expect(sutunAdiKatla("Doğum Tarihi")).toBe("dogum_tarihi");
    expect(sutunAdiKatla("  --e-posta--  ")).toBe("e_posta");
    expect(sutunAdiKatla("__a__b__")).toBe("a_b");
    expect(sutunAdiKatla("çğıöşü")).toBe("cgiosu");
    expect(sutunAdiKatla("")).toBe("");
    expect(sutunAdiKatla("___")).toBe("");
    expect(sutunAdiKatla("成都")).toBe(""); // ASCII'ye katlanamayan ad eşleşmez
  });

  test("uyumluluk_bicimleri_katlanir", () => {
    expect(sutunAdiKatla("ＴＣＫＮ")).toBe("tckn"); // tam genişlikli
    expect(sutunAdiKatla("ｅｍａｉｌ")).toBe("email");
    expect(sutunAdiKatla("ｅ－ｍａｉｌ")).toBe("e_mail");
    expect(sutunAdiKatla("telefon²")).toBe("telefon2");
    expect(sutunAdiKatla("İŞ_ADRESİ")).toBe("is_adresi"); // Türkçe harfler NFKC'den etkilenmez
    expect(siniflar(sutunTara("ＴＣＫＮ"))).toEqual(["kimlik"]);
    expect(siniflar(sutunTara("ｅｍａｉｌ"))).toEqual(["iletisim"]);
  });

  test("eslestirme_surumleri_rakamsiz_ve_tekil", () => {
    expect(sutunAdiSurumleri("Phones2")).toEqual(["phones2", "phones", "phone"]);
    expect(sutunAdiSurumleri("address_line1")).toEqual(["address_line1", "address_line"]);
    expect(sutunAdiSurumleri("adresler")).toEqual(["adresler", "adres"]);
    expect(sutunAdiSurumleri("epostalar")).toEqual(["epostalar", "eposta"]);
    expect(sutunAdiSurumleri("addresses")).toEqual(["addresses", "address"]);
    expect(sutunAdiSurumleri("emails")).toEqual(["emails", "email"]);
    expect(sutunAdiSurumleri("2fa_kodu")).toEqual(["2fa_kodu", "fa_kodu"]);
    expect(sutunAdiSurumleri("ipv4")).toEqual(["ipv4", "ipv"]);
    expect(sutunAdiSurumleri("tc_kimlik_2")).toEqual(["tc_kimlik_2", "tc_kimlik"]);
    // çoğul olmayan `s`/`ss`/`us` sonları ve kısa kökler dokunulmaz
    for (const ad of ["address", "status", "class", "process", "axis", "bus", "ips", "has", "kimlik"]) expect(sutunAdiSurumleri(ad), ad).toEqual([ad]);
    expect(sutunAdiSurumleri("")).toEqual([]);
    expect(sutunAdiSurumleri("123")).toEqual(["123"]); // yalnız rakam: rakamsız sürüm boş kalır, eklenmez
  });

  test("cok_uzun_ad_kirpilir", () => {
    expect(sutunAdiKatla("a".repeat(10_000)).length).toBe(128);
  });
});

describe("sema_tara: sütunlar", () => {
  test("tckn_ve_turkce_buyuk_harf", () => {
    const sonuc = tara(`CREATE TABLE Kisi (
      TCKN varchar(11),
      tc_kimlik_no varchar(11),
      İletişim_Telefonu varchar(20),
      doğum_tarihi date,
      ADRES text,
      EPOSTA text
    );`);
    const sinifBicimi = Object.fromEntries(sonuc.isaretler.map((i) => [i.yer, i.sinif]));
    expect(sinifBicimi).toEqual({
      "Kisi.TCKN": "kimlik",
      "Kisi.tc_kimlik_no": "kimlik",
      "Kisi.İletişim_Telefonu": "iletisim",
      "Kisi.doğum_tarihi": "dogum_tarihi",
      "Kisi.ADRES": "iletisim",
      "Kisi.EPOSTA": "iletisim",
    });
    expect(sonuc.isaretler.every((i) => i.guven === "yuksek" || i.guven === "orta")).toBe(true);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("ozel_nitelikli_saglik", () => {
    const sonuc = tara("CREATE TABLE hasta_kayit (saglik_raporu text, urun_adi text);");
    expect(sonuc.isaretler).toEqual([{ yer: "hasta_kayit.saglik_raporu", sinif: "saglik", ozel_nitelikli: true, guven: "yuksek" }]);
    expect(sonuc.profil_katkisi).toEqual({ kisisel_veri: true, ozel_nitelikli_veri: true });
  });

  test("kisisel_olmayan_sutunlar_isaretlenmez", () => {
    const sonuc = tara("CREATE TABLE urun (id int PRIMARY KEY, urun_adi text, fiyat numeric(10,2), stok int, created_at timestamp);");
    expect(sonuc.isaretler).toEqual([]);
    expect(sonuc.profil_katkisi).toEqual({});
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("yorum_ve_tirnakli_tanimlayici", () => {
    const sonuc = tara(`
      -- tckn text,  (yorum satırındaki ad işaretlenmez)
      CREATE TABLE /* email text, */ "Musteri Bilgisi" (
        id int,            -- telefon text,
        /* iban text,
           kart_no text, */
        "E-Posta" text,
        \`doğum tarihi\` date,
        [Telefon No] varchar(20),
        "iç ""tırnak"" saglik" text,
        urun text DEFAULT '-- tckn; /* iban */'
      );`);
    expect(yerler(sonuc)).toEqual(["Musteri Bilgisi.E-Posta", "Musteri Bilgisi.doğum tarihi", "Musteri Bilgisi.Telefon No", 'Musteri Bilgisi.iç "tırnak" saglik']);
    expect(siniflar(sonuc)).toEqual(["iletisim", "dogum_tarihi", "iletisim", "saglik"]);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("create_disi_ifade_ayristirma_kismi", () => {
    const sonuc = tara(`
      CREATE INDEX ix_kisi_tckn ON kisi (tckn);
      INSERT INTO kisi (tckn, email) VALUES ('11111111110', 'a@b.c');
      ALTER TABLE kisi ADD COLUMN iban text;
      CREATE TABLE kisi (email text);
      DROP TABLE eski;`);
    expect(sonuc.uyarilar).toEqual(["ayristirma_kismi"]); // üç ifade (CREATE INDEX, INSERT, DROP) atlandı, uyarı yine tek; ALTER … ADD COLUMN okunur
    expect(yerler(sonuc)).toEqual(["kisi.iban", "kisi.email"]);
    expect(sonuc.taranan).toEqual({ tablo: 1, sutun: 2, paket: 0 });

    // yalnız CREATE TABLE → uyarı yok; tablo seçenekleri (ENGINE, PARTITION) sessizce atlanır
    expect(tara("CREATE TABLE a (email text) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4; CREATE TABLE b (iban text) PARTITION BY HASH (iban);").uyarilar).toEqual([]);
    // hiçbir sütun okunamadı → sessiz kalmaz (işaret yokluğu "tarandı, bulunmadı" ile karışmasın)
    expect(tara("").uyarilar).toEqual(["sutun_bulunamadi"]);
    expect(tara("-- yalnız yorum\n/* ve bir tane daha */").uyarilar).toEqual(["sutun_bulunamadi"]);
    // CREATE TABLE … AS SELECT / LIKE gövdesiz: ifade atlanır
    expect(tara("CREATE TABLE a AS SELECT 1; CREATE TABLE b (email text);").uyarilar).toEqual(["ayristirma_kismi"]);
  });

  test("diyalektler_ve_kenar_durumlar", () => {
    // MySQL
    const mysql = tara("CREATE TABLE IF NOT EXISTS `db`.`kisi` (`tckn` varchar(11) NOT NULL COMMENT 'it\\'s; tc', `ad_soyad` varchar(100), PRIMARY KEY (`tckn`), KEY `ix` (`ad_soyad`)) ENGINE=InnoDB;");
    expect(yerler(mysql)).toEqual(["kisi.tckn", "kisi.ad_soyad"]);
    expect(mysql.uyarilar).toEqual([]);

    // SQL Server: köşeli parantez, GO ayracı, noktalı virgül yok
    const mssql = tara("CREATE TABLE [dbo].[Kisi] ([Id] int IDENTITY(1,1), [DoğumTarihi] date, CONSTRAINT [PK] PRIMARY KEY ([Id]))\nGO\nCREATE TABLE [dbo].[Odeme] ([IBAN] nvarchar(34))\nGO");
    expect(yerler(mssql)).toEqual(["Kisi.DoğumTarihi", "Odeme.IBAN"]);

    // Postgres: şema önekli, geçici tablo, dizi türü, dolar tırnaklı gövde (içindeki CREATE TABLE tablo değildir), CHECK içinde parantez ve virgül
    const pg = tara(`
      CREATE OR REPLACE FUNCTION f() RETURNS void AS $f$ BEGIN CREATE TABLE gizli (email text); END; $f$ LANGUAGE plpgsql;
      CREATE TEMP TABLE IF NOT EXISTS public.musteri (
        etiketler text[],
        telefon text CHECK (telefon IN ('1', '2') AND length(telefon) > (1 + 2)),
        UNIQUE (telefon),
        EXCLUDE USING gist (telefon WITH =),
        konum geography(Point, 4326)
      );`);
    expect(yerler(pg)).toEqual(["musteri.telefon", "musteri.konum"]);
    expect(pg.uyarilar).toEqual(["ayristirma_kismi"]); // CREATE FUNCTION atlandı

    // noktalı virgülsüz ardışık CREATE TABLE
    expect(yerler(tara("CREATE TABLE a (email text)\nCREATE TABLE b (iban text)"))).toEqual(["a.email", "b.iban"]);

    // kapanmayan gövde: okunanlar işaretlenir, kısmi uyarısı verilir
    const kesik = tara("CREATE TABLE a (email text, tckn text, ad");
    expect(yerler(kesik)).toEqual(["a.email", "a.tckn"]);
    expect(kesik.uyarilar).toEqual(["ayristirma_kismi"]);

    // kapanmayan yorum / dize / tırnak
    expect(tara("CREATE TABLE a (email text); /* kapanmıyor").uyarilar).toEqual(["ayristirma_kismi"]);
    expect(tara("CREATE TABLE a (email text); SELECT 'kapanmıyor").uyarilar).toEqual(["ayristirma_kismi"]);
    expect(tara('CREATE TABLE a (email text); SELECT "kapanmıyor').uyarilar).toEqual(["ayristirma_kismi"]);

    // sütunsuz tablo ve sütun olmayan öğeler
    expect(yerler(tara("CREATE TABLE a (); CREATE TABLE b (PRIMARY KEY (x), FOREIGN KEY (y) REFERENCES z (tckn));"))).toEqual([]);

    // aynı (yer, sınıf) bir kez
    expect(yerler(tara("CREATE TABLE a (email text, email text); CREATE TABLE a (email text);"))).toEqual(["a.email"]);

    // `#tmp` T-SQL geçici tablo adıdır, `# ` MySQL yorumudur
    expect(yerler(tara("# tckn text\nCREATE TABLE #tmp (email text)"))).toEqual(["#tmp.email"]);
  });

  test("bir_sutun_birden_cok_sinifa_girebilir", () => {
    const sonuc = sutunTara("cocuk_saglik_raporu");
    expect(sonuc.isaretler.map((i) => [i.sinif, i.ozel_nitelikli])).toEqual([
      ["saglik", true],
      ["cocuk", false],
    ]);
    expect(sonuc.profil_katkisi).toEqual({ kisisel_veri: true, ozel_nitelikli_veri: true, cocuk_kullanici: "bilinmiyor" });
    // aynı sınıf için özel nitelikli eşleşme kazanır: `din` (özel, orta) `kimlik` sınıfındaki genel eşleşmeyi geçer
    const din = sutunTara("din_bilgisi_kisi_adi");
    expect(din.isaretler.filter((i) => i.sinif === "kimlik").map((i) => i.ozel_nitelikli)).toEqual([true]);
  });

  test("ip_adresi_posta_adresi_sayilmaz", () => {
    expect(siniflar(sutunTara("ip_adresi"))).toEqual(["cevrimici_kimlik"]);
    expect(siniflar(sutunTara("client_ip_address"))).toEqual(["cevrimici_kimlik"]);
    expect(siniflar(sutunTara("mac_adresi"))).toEqual(["cevrimici_kimlik"]);
    expect(sutunTara("wallet_address").isaretler).toEqual([]);
    expect(siniflar(sutunTara("teslimat_adresi"))).toEqual(["iletisim"]);
    expect(siniflar(sutunTara("email_address"))).toEqual(["iletisim"]); // eposta + adres: aynı sınıf bir kez
    expect(sutunTara("email_address").isaretler[0]!.guven).toBe("yuksek");
  });

  test("json_sema_girdisi", () => {
    const ddl = tara(`CREATE TABLE kisi (tckn varchar(11), "Doğum Tarihi" date, urun_adi text, saglik_raporu text);
                      CREATE TABLE odeme (iban varchar(34), fiyat int);`);
    const liste = semaTara(
      {
        sema: [
          { tablo: "kisi", sutunlar: [{ ad: "tckn", tur: "varchar(11)" }, { ad: "Doğum Tarihi", tur: "date" }, { ad: "urun_adi" }, { ad: "saglik_raporu" }] },
          { tablo: "odeme", sutunlar: [{ ad: "iban" }, { ad: "fiyat" }] },
        ],
      },
      SOZLUK,
    );
    expect(liste).toEqual(ddl);
    expect(ddl.isaretler.length).toBe(4);

    // JSON metni olarak da verilebilir (aynı sonuç)
    const metin = JSON.stringify([
      { tablo: "kisi", sutunlar: [{ ad: "tckn" }, { ad: "Doğum Tarihi" }, { ad: "urun_adi" }, { ad: "saglik_raporu" }] },
      { tablo: "odeme", sutunlar: ["iban", "fiyat"] }, // düz ad listesi de kabul
    ]);
    expect(tara(metin)).toEqual(ddl);

    // bozuk öğeler atlanır ve kısmi uyarısı verir; hiçbir girdide fırlatmaz
    const bozuk = semaTara({ sema: [{ tablo: "a", sutunlar: [{ ad: "email" }, { ad: 5 } as never] }, { yok: 1 } as never, null as never] }, SOZLUK);
    expect(yerler(bozuk)).toEqual(["a.email"]);
    expect(bozuk.uyarilar).toEqual(["ayristirma_kismi"]);
    expect(semaTara({ sema: '{"tablo":"a"}' }, SOZLUK).uyarilar).toEqual(["ayristirma_kismi", "sutun_bulunamadi"]);
    const sifir = { tablo: 0, sutun: 0, paket: 0 };
    expect(semaTara({ sema: 42 as never, paketler: "x" as never }, SOZLUK)).toEqual({
      isaretler: [],
      profil_katkisi: {},
      taranan: sifir,
      uyarilar: ["sutun_bulunamadi", "paket_bulunamadi"],
    });
    // hiçbir şey verilmediyse taranacak bir şey de yok: uyarı yok
    expect(semaTara({}, SOZLUK)).toEqual({ isaretler: [], profil_katkisi: {}, taranan: sifir, uyarilar: [] });
  });

  test("taranan_ve_bulunamadi_uyarilari", () => {
    // "işaret yok" ile "hiçbir şey taranmadı" ayrılır: taranan sayıları ve uyarılar
    const tarandi = tara("CREATE TABLE a (email text, fiyat int); CREATE TABLE b (kullanici_bilgisi text)");
    expect(tarandi.taranan).toEqual({ tablo: 2, sutun: 3, paket: 0 });
    expect(yerler(tarandi)).toEqual(["a.email"]);
    expect(tarandi.uyarilar).toEqual([]); // paketler verilmedi: paket_bulunamadi yok

    // taranan, hiçbir şeyle eşleşmese de sütunları sayar
    const eslesmeyen = tara("CREATE TABLE a (kullanici_bilgisi text)");
    expect(eslesmeyen.isaretler).toEqual([]);
    expect(eslesmeyen.taranan).toEqual({ tablo: 1, sutun: 1, paket: 0 });
    expect(eslesmeyen.uyarilar).toEqual([]);

    // sema verildi ama sütun yok
    for (const bos of ["", "   ", "CREATE TABLE t ()", "CREATE TABLE t (PRIMARY KEY (x))", "SELECT 1", "[]", "-- yorum"]) {
      const sonuc = tara(bos);
      expect(sonuc.taranan.sutun, bos).toBe(0);
      expect(sonuc.uyarilar, bos).toContain("sutun_bulunamadi");
    }
    expect(tara("CREATE TABLE t ()").taranan).toEqual({ tablo: 1, sutun: 0, paket: 0 });
    expect(semaTara({ sema: [] }, SOZLUK).uyarilar).toEqual(["sutun_bulunamadi"]);
    expect(semaTara({ sema: [{ tablo: "a", sutunlar: [] }] }, SOZLUK)).toMatchObject({ taranan: { tablo: 1, sutun: 0, paket: 0 }, uyarilar: ["sutun_bulunamadi"] });

    // katlanınca boş kalan adlar (Kiril, CJK, Arapça) eşleşemez: sayılmaz ve `ayristirma_kismi` verir (inceleme N-4)
    const kiril = tara("CREATE TABLE a (почта text, 电话 text, телефон text)");
    expect(kiril.taranan).toEqual({ tablo: 1, sutun: 0, paket: 0 });
    expect(kiril.uyarilar).toEqual(["ayristirma_kismi", "sutun_bulunamadi"]);
    const karisik = tara("CREATE TABLE a (почта text, email text, fiyat int)");
    expect(karisik.taranan).toEqual({ tablo: 1, sutun: 2, paket: 0 });
    expect(yerler(karisik)).toEqual(["a.email"]);
    expect(karisik.uyarilar).toEqual(["ayristirma_kismi"]);
    const liste = semaTara({ sema: [{ tablo: "a", sutunlar: [{ ad: "почта" }, { ad: "email" }] }] }, SOZLUK);
    expect(liste.taranan).toMatchObject({ sutun: 1 });
    expect(liste.uyarilar).toEqual(["ayristirma_kismi"]);
    // yalnız noktalama/alt çizgiden oluşan ad da eşleşemez
    expect(tara("CREATE TABLE a (\"__\" int, email text)")).toMatchObject({ taranan: { sutun: 1 }, uyarilar: ["ayristirma_kismi"] });

    // paketler verildi ama hiçbir paket adı çıkmadı; tekil adlar sayılır
    expect(semaTara({ paketler: [] }, SOZLUK).uyarilar).toEqual(["paket_bulunamadi"]);
    expect(semaTara({ paketler: ["", "  ", "@", 5 as never] }, SOZLUK)).toMatchObject({ taranan: { paket: 0 }, uyarilar: ["paket_bulunamadi"] });
    const paketler = semaTara({ paketler: ["lodash", "Lodash==4", "stripe", "stripe@7", "zod"] }, SOZLUK);
    expect(paketler.taranan).toEqual({ tablo: 0, sutun: 0, paket: 3 });
    expect(paketler.uyarilar).toEqual([]);
    // paket adları var ama bilinmiyor: işaret yok, uyarı yok, taranan>0
    expect(semaTara({ paketler: ["lodash"] }, SOZLUK)).toMatchObject({ isaretler: [], taranan: { paket: 1 }, uyarilar: [] });

    // ikisi birden, uyarı sırası sabit
    expect(semaTara({ sema: "", paketler: [] }, SOZLUK).uyarilar).toEqual(["sutun_bulunamadi", "paket_bulunamadi"]);
  });

  test("yurt_disi_dogrulanmadi_isareti_ve_uyarisi", () => {
    const sonuc = semaTara({ paketler: ["iyzipay", "stripe", "ollama", "@netgsm/sms", "Iyzipay==2"] }, SOZLUK);
    expect(sonuc.isaretler.map((i) => [i.yer, i.yurt_disi, i.dogrulanmadi])).toEqual([
      ["paket:iyzipay", false, true],
      ["paket:stripe", true, undefined],
      ["paket:ollama", false, undefined], // yerel varsayılan: doğrulanmış sayılır, uyarı yok
      ["paket:@netgsm/sms", false, true],
    ]);
    expect(sonuc.isaretler[1]).not.toHaveProperty("dogrulanmadi");
    // her paket için bir kez, girdi sırasında, sabit uyarılardan sonra
    expect(sonuc.uyarilar).toEqual(["yurt_disi_dogrulanmadi:iyzipay", "yurt_disi_dogrulanmadi:@netgsm/sms"]);
    // 4 paket işareti → kisisel_veri kesin (≥ 2); TEK yurt dışı paket (stripe) → yurt_disi_aktarim "bilinmiyor" (R2 M-4: tek paket işareti kesin değil); iyzipay/netgsm/ollama yurt dışı üretmez
    expect(sonuc.profil_katkisi).toEqual({ kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" });

    // sabit uyarılarla birlikte
    expect(tara("", ["iyzipay"]).uyarilar).toEqual(["sutun_bulunamadi", "yurt_disi_dogrulanmadi:iyzipay"]);

    // yurt_disi true + dogrulanmadi: işarette taşınır ama uyarı yok (uyarı yalnız false için)
    const kendi: Siniflandirma = { sutunlar: [], paketler: [{ ad: "x-sdk", hizmet: "analitik", yurt_disi: true, dogrulanmadi: true }] };
    const k = semaTara({ paketler: ["x-sdk"] }, kendi);
    expect(k.isaretler).toEqual([{ yer: "paket:x-sdk", sinif: "analitik", ozel_nitelikli: false, guven: "yuksek", yurt_disi: true, dogrulanmadi: true }]);
    expect(k.uyarilar).toEqual([]);
  });

  test("ad_eslestirme_icin_kesilirse_kismi_uyarisi", () => {
    const tam = "a".repeat(123) + "_tckn"; // tam 128 kod birimi
    expect(tam.length).toBe(128);
    const t128 = semaTara({ sema: [{ tablo: "t", sutunlar: [{ ad: tam }] }] }, SOZLUK);
    expect(t128.isaretler.map((i) => i.sinif)).toEqual(["kimlik"]);
    expect(t128.uyarilar).toEqual([]);
    const t129 = semaTara({ sema: [{ tablo: "t", sutunlar: [{ ad: "a" + tam }] }] }, SOZLUK); // kuyruktaki tckn eşleştirmeye girmedi
    expect(t129.isaretler).toEqual([]);
    expect(t129.uyarilar).toEqual(["ayristirma_kismi"]);
    // DDL yolunda da
    expect(tara(`CREATE TABLE t (${"b".repeat(200)}_iban text)`).uyarilar).toEqual(["ayristirma_kismi"]);
  });

  test("aci_parantezli_turler", () => {
    // iç alanlar taranmaz ama sessiz kalmaz; virgüller öğeyi bölmez, sonraki sütun doğru okunur
    const struct = tara("CREATE TABLE t (id int, kisi STRUCT<tckn STRING, email STRING, telefon STRING>, iban STRING);");
    expect(yerler(struct)).toEqual(["t.iban"]);
    expect(struct.taranan.sutun).toBe(3);
    expect(struct.uyarilar).toEqual(["ayristirma_kismi"]);
    expect(tara("CREATE TABLE t (kisi ARRAY<STRUCT<tckn:STRING, email:STRING>>, iban STRING)").uyarilar).toEqual(["ayristirma_kismi"]); // ad:tür biçimi
    expect(tara("CREATE TABLE t (kisi STRUCT<ad STRUCT<ilk STRING>>, iban STRING)").uyarilar).toEqual(["ayristirma_kismi"]);
    // iç alansız türler uyarı vermez
    const duz = tara("CREATE TABLE t (a ARRAY<STRING>, b MAP<STRING, INT64>, c ARRAY<ARRAY<INT64>>, email STRING)");
    expect(yerler(duz)).toEqual(["t.email"]);
    expect(duz.uyarilar).toEqual([]);
    expect(duz.taranan.sutun).toBe(4);
    // parantez içindeki karşılaştırma `<`/`>` açı parantezi sayılmaz
    const kontrol = tara("CREATE TABLE t (a int CHECK (a < 5 AND a > 1), b int CHECK (b>0), email text)");
    expect(yerler(kontrol)).toEqual(["t.email"]);
    expect(kontrol.uyarilar).toEqual([]);
    // kapanmayan `<` sonraki sütunları yutar ama gövde sonunda biter ve uyarır
    const acik = tara("CREATE TABLE t (a STRUCT<x INT, email text, tckn text)");
    expect(acik.uyarilar).toContain("ayristirma_kismi");
  });

  test("diyez_mysql_yorumudur", () => {
    const sonuc = tara("CREATE TABLE a (\n #tckn text,\n email text, # iban text\n telefon text,#pasaport text\n)");
    expect(yerler(sonuc)).toEqual(["a.email", "a.telefon"]);
    // yorum içindeki dengesiz parantez tabloyu bozmaz
    expect(yerler(tara("CREATE TABLE a (email text, # not (kapanmıyor\n iban text)"))).toEqual(["a.email", "a.iban"]);
    // T-SQL geçici nesne adları yorum değildir
    expect(yerler(tara("CREATE TABLE #tmp (email text); CREATE TABLE ##g (iban text); CREATE TABLE dbo.#t3 (tckn text)"))).toEqual(["#tmp.email", "##g.iban", "#t3.tckn"]);
    expect(yerler(tara("SELECT * INTO #x FROM #y; CREATE TABLE a (email text)"))).toEqual(["a.email"]);
    // sözcük ortasındaki `#` sözcüğün parçasıdır
    expect(yerler(tara("CREATE TABLE a (col#1 text, email text)"))).toEqual(["a.email"]);
  });

  test("diyez_postgres_json_islecleri_yorum_degildir", () => {
    // `#>`, `#>>`, `#-` PostgreSQL işleçleridir (inceleme N-5): satır sonuna kadar yorum sayılırsa `)` kaybolur ve sonraki sütunlar atlanırdı
    for (const islec of ["#>>", "#>", "#-"]) {
      const sonuc = tara(`CREATE TABLE a (x jsonb CHECK (x ${islec} '{a}' IS NOT NULL), email text, tckn text)`);
      expect(yerler(sonuc), islec).toEqual(["a.email", "a.tckn"]);
      expect(sonuc.uyarilar, islec).toEqual([]);
    }
    // işlenen `)` ya da dize olabilir; alt satırdaki sütunlar korunur
    expect(yerler(tara("CREATE TABLE a (x jsonb, CHECK ((x) #>> '{a}' = 'b'),\n iban text,\n y text CHECK (y #- '{b}' IS NULL),\n email text)"))).toEqual(["a.iban", "a.email"]);
    // işlenensiz `#>`/`#-` (virgül ya da ifade başı) hâlâ MySQL yorumudur; `#--` ve `#---` süslü yorumlar da
    expect(yerler(tara("CREATE TABLE a (\n #> not\n email text,\n #- not\n tckn text,\n #---- bölüm\n iban text\n)"))).toEqual(["a.email", "a.tckn", "a.iban"]);
    expect(yerler(tara("CREATE TABLE a (id int #-- not\n, email text)"))).toEqual(["a.email"]);
  });
});

describe("sema_tara: ALTER TABLE … ADD COLUMN", () => {
  const KISMI = ["ayristirma_kismi"];

  // [yazım, cümle, işaretlenen yerler, okunan sütun sayısı, uyarılar]
  const CUMLELER: Array<[string, string, string[], number, string[]]> = [
    ["PostgreSQL: tek sütun", "ALTER TABLE kisi ADD COLUMN email text;", ["kisi.email"], 1, []],
    ["PostgreSQL: IF EXISTS, ONLY, şema, IF NOT EXISTS", "ALTER TABLE IF EXISTS ONLY public.kisi ADD COLUMN IF NOT EXISTS iban varchar(34) NOT NULL DEFAULT '';", ["kisi.iban"], 1, []],
    ["PostgreSQL: COLUMN yazılmadan, karışık", "alter table kisi add telefon text, add column tckn char(11) unique, add column fiyat int;", ["kisi.telefon", "kisi.tckn"], 3, []],
    ["PostgreSQL: sütun içi kısıt", 'ALTER TABLE "public"."Kisi" ADD COLUMN "E-Posta" text COLLATE "tr_TR" CONSTRAINT dolu CHECK (length("E-Posta") > 3);', ["Kisi.E-Posta"], 1, []],
    ["PostgreSQL: REFERENCES … SET NULL ve dizi türü", "ALTER TABLE kisi ADD COLUMN ust_id int REFERENCES kisi (id) ON DELETE SET NULL ON UPDATE CASCADE, ADD COLUMN etiketler text[] DEFAULT '{}', ADD COLUMN email text;", ["kisi.email"], 3, []],
    ["PostgreSQL: ALTER COLUMN ile birlikte", "ALTER TABLE kisi ALTER COLUMN urun_adi TYPE text, ADD COLUMN email text;", ["kisi.email"], 1, KISMI],
    ["MySQL: ters tırnak, COMMENT, AFTER, FIRST", "ALTER TABLE `db`.`kisi` ADD COLUMN `iban` varchar(34) CHARACTER SET utf8mb4 COMMENT 'IBAN, boşluksuz; (TR)' AFTER `id`, ADD `fiyat` decimal(10,2) FIRST;", ["kisi.iban"], 2, []],
    ["MySQL: parantezli liste", "ALTER TABLE kisi ADD COLUMN (email varchar(100), telefon varchar(20));", ["kisi.email", "kisi.telefon"], 2, []],
    ["MySQL: dizin, ALGORITHM ve LOCK", "ALTER TABLE kisi ADD COLUMN durum enum('a','b'), ADD COLUMN tckn char(11), ADD INDEX ix_email (email), ALGORITHM=INPLACE, LOCK=NONE;", ["kisi.tckn"], 2, KISMI],
    ["MySQL: tablo seçenekleri", "ALTER TABLE kisi ADD email varchar(100), ENGINE=InnoDB, COMMENT='telefon, iban', AUTO_INCREMENT 5;", ["kisi.email"], 1, KISMI],
    ["SQL Server: ADD yinelenmez", "ALTER TABLE [dbo].[Kisi] ADD [DoğumTarihi] date NULL, [Telefon No] nvarchar(20) NULL;", ["Kisi.DoğumTarihi", "Kisi.Telefon No"], 2, []],
    ["SQL Server: adlı varsayılan", "ALTER TABLE dbo.Kisi ADD email nvarchar(100) CONSTRAINT df_email DEFAULT ('') WITH VALUES, iban [nvarchar](34);", ["Kisi.email", "Kisi.iban"], 2, []],
    ["SQL Server: WITH CHECK ADD CONSTRAINT", "ALTER TABLE dbo.Kisi WITH CHECK ADD CONSTRAINT fk_email FOREIGN KEY (email) REFERENCES dbo.Eposta (email);", [], 0, ["ayristirma_kismi", "sutun_bulunamadi"]],
    ["SQL Server: GO ayracı, noktalı virgül yok", "ALTER TABLE Kisi ADD email nvarchar(100)\nGO\nALTER TABLE Odeme ADD iban nvarchar(34)\nGO\n", ["Kisi.email", "Odeme.iban"], 2, []],
    ["Oracle: parantezli liste", "ALTER TABLE hr.kisi ADD (email VARCHAR2(100) DEFAULT 'a,b' NOT NULL, fiyat NUMBER(10,2));", ["kisi.email"], 2, []],
    ["Oracle: tek sütun, eğik çizgi", "ALTER TABLE kisi ADD tckn VARCHAR2(11 CHAR);\n/\n", ["kisi.tckn"], 1, KISMI], // tek başına duran "/" okunamayan ifadedir
    ["Oracle: virgülsüz eylemler", "ALTER TABLE kisi ADD (email VARCHAR2(100)) MODIFY (fiyat NUMBER(12,2)) ADD (iban VARCHAR2(34));", ["kisi.email", "kisi.iban"], 2, KISMI],
    ["Oracle: listede kısıt", "ALTER TABLE kisi ADD (iban VARCHAR2(34), CONSTRAINT uq_iban UNIQUE (iban));", ["kisi.iban"], 1, KISMI],
    ["SQLite: türsüz sütun", "ALTER TABLE kisi ADD COLUMN email;", ["kisi.email"], 1, []],
    ["SQLite: varsayılan değerde virgül ve parantez", "ALTER TABLE kisi ADD telefon TEXT DEFAULT '+90, (212); x'", ["kisi.telefon"], 1, []],
  ];

  test("yirmi_alter_cumlesi", () => {
    expect(CUMLELER).toHaveLength(20);
    for (const [yazim, ddl, yer, sutun, uyarilar] of CUMLELER) {
      const sonuc = tara(ddl);
      expect({ yer: yerler(sonuc), sutun: sonuc.taranan.sutun, uyarilar: sonuc.uyarilar }, yazim).toEqual({ yer, sutun, uyarilar });
    }
  });

  test("virgullu_uc_sutun", () => {
    const sonuc = tara("ALTER TABLE kisi ADD COLUMN email text, ADD COLUMN iban text, ADD COLUMN tckn text;");
    expect(yerler(sonuc)).toEqual(["kisi.email", "kisi.iban", "kisi.tckn"]);
    expect(sonuc.taranan).toEqual({ tablo: 1, sutun: 3, paket: 0 });
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("parantezli_liste", () => {
    const sonuc = tara("ALTER TABLE kisi ADD (email text, fiyat numeric(10,2)), ADD COLUMN (iban text), ADD COLUMN IF NOT EXISTS (tckn text);");
    expect(yerler(sonuc)).toEqual(["kisi.email", "kisi.iban", "kisi.tckn"]);
    expect(sonuc.taranan).toEqual({ tablo: 1, sutun: 4, paket: 0 });
    expect(sonuc.uyarilar).toEqual([]);
    // listeden sonra okunamayan bir şey geliyorsa sessiz kalmaz
    expect(tara("ALTER TABLE kisi ADD (email text) LOB (email) STORE AS dosya;").uyarilar).toEqual(KISMI);
  });

  test("tirnakli_ve_semali_ad", () => {
    for (const ad of ['"public"."kisi"', "`kisi`", "[kisi]", "vt.sema.kisi", '"kisi"', "[dbo].[kisi]", "ONLY kisi", "IF EXISTS kisi"]) {
      const sonuc = tara("ALTER TABLE " + ad + ' ADD COLUMN "e-posta" text, ADD `iban` text, ADD [tckn] text;');
      expect(yerler(sonuc), ad).toEqual(["kisi.e-posta", "kisi.iban", "kisi.tckn"]);
      expect(sonuc.uyarilar, ad).toEqual([]);
    }
    // tırnaklı ad anahtar sözcük olsa da sütundur
    expect(tara('ALTER TABLE kisi ADD "check" int, ADD [index] int, ADD `key` int')).toMatchObject({ taranan: { sutun: 3 }, uyarilar: [] });
  });

  test("kisit_sutun_sayilmaz", () => {
    const kisitlar = [
      "CONSTRAINT email CHECK (email <> '')",
      "PRIMARY KEY (email)",
      "FOREIGN KEY (email) REFERENCES x (email)",
      "UNIQUE (email)",
      "UNIQUE KEY email (email)",
      "CHECK (email <> '')",
      "INDEX email (email)",
      "KEY email (email)",
      "FULLTEXT INDEX email (email)",
      "SPATIAL INDEX konum (konum)",
      "PARTITION (PARTITION p1 VALUES LESS THAN (10))",
      "PERIOD FOR SYSTEM_TIME (a, b)",
      "EXCLUDE USING gist (email WITH =)",
      "DEFAULT getdate() FOR email",
      "constraint email unique (email)",
    ];
    for (const kisit of kisitlar) {
      const sonuc = tara("ALTER TABLE kisi ADD " + kisit + ";");
      // hiçbir sütun eklenmedi: tablo da sayılmaz; okunmayan eylem sessiz geçmez
      expect(sonuc, kisit).toMatchObject({ isaretler: [], taranan: { tablo: 0, sutun: 0 }, uyarilar: ["ayristirma_kismi", "sutun_bulunamadi"] });
    }
  });

  test("kisit_ve_sutun_birlikte_kismi_uyarisi_verir", () => {
    for (const ddl of [
      "ALTER TABLE kisi ADD COLUMN email text, ADD CONSTRAINT iban UNIQUE (iban), ADD COLUMN tckn text;",
      "ALTER TABLE kisi ADD email text, CONSTRAINT iban UNIQUE (iban), tckn text;", // SQL Server listesi
      "ALTER TABLE kisi ADD (email text, CONSTRAINT iban UNIQUE (iban), tckn text);",
    ]) {
      const sonuc = tara(ddl);
      expect(yerler(sonuc), ddl).toEqual(["kisi.email", "kisi.tckn"]);
      expect(sonuc.taranan, ddl).toEqual({ tablo: 1, sutun: 2, paket: 0 });
      expect(sonuc.uyarilar, ddl).toEqual(KISMI);
    }
  });

  test("sutun_adi_constraint_ile_baslayabilir", () => {
    const sonuc = tara("ALTER TABLE kisi ADD constraint_notu text, ADD COLUMN primary_email text, ADD COLUMN period text, ADD key_telefon text, unique_iban text;");
    expect(sonuc.taranan.sutun).toBe(5); // COLUMN yazılınca sıradaki sözcük anahtar sözcük de olsa sütun adıdır (period)
    expect(yerler(sonuc)).toEqual(["kisi.primary_email", "kisi.key_telefon", "kisi.unique_iban"]);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("create_ve_alter_tek_tablo_sayilir", () => {
    const once = tara('CREATE TABLE kisi (email text); ALTER TABLE kisi ADD COLUMN iban text; ALTER TABLE public."KISI" ADD tckn text;');
    expect(yerler(once)).toEqual(["kisi.email", "kisi.iban", "kisi.tckn"]);
    expect(once.taranan).toEqual({ tablo: 1, sutun: 3, paket: 0 });
    // sıra tersse de tek tablodur; başka tablo ayrı sayılır
    const sonra = tara("ALTER TABLE kisi ADD COLUMN iban text; CREATE TABLE kisi (email text); ALTER TABLE odeme ADD COLUMN kart_no text;");
    expect(yerler(sonra)).toEqual(["kisi.iban", "kisi.email", "odeme.kart_no"]);
    expect(sonra.taranan).toEqual({ tablo: 2, sutun: 3, paket: 0 });
    // Türkçe harf farkı ayrı tablodur; iki CREATE TABLE eskisi gibi iki kez sayılır
    expect(tara("ALTER TABLE kişi ADD email text; ALTER TABLE kisi ADD email text").taranan.tablo).toBe(2);
    expect(tara("CREATE TABLE a.kisi (email text); CREATE TABLE b.kisi (iban text); ALTER TABLE b.kisi ADD tckn text").taranan).toEqual({ tablo: 2, sutun: 3, paket: 0 });
    // aynı sütun iki kez eklenirse işaret bir kezdir
    expect(yerler(tara("CREATE TABLE kisi (email text); ALTER TABLE kisi ADD COLUMN IF NOT EXISTS email text"))).toEqual(["kisi.email"]);
  });

  test("yalniz_alter_varsa_sutun_bulunamadi_yok", () => {
    const sonuc = tara("ALTER TABLE kisi ADD COLUMN urun_adi text;");
    expect(sonuc).toEqual({ isaretler: [], profil_katkisi: {}, taranan: { tablo: 1, sutun: 1, paket: 0 }, uyarilar: [] });
  });

  test("sayisal_tur_parantezi_bolmez", () => {
    const sonuc = tara("ALTER TABLE kisi ADD COLUMN fiyat numeric(10,2), ADD COLUMN email text; ALTER TABLE odeme ADD fiyat decimal(10, 2) DEFAULT round(1.5, 1), iban varchar(34);");
    expect(yerler(sonuc)).toEqual(["kisi.email", "odeme.iban"]);
    expect(sonuc.taranan).toEqual({ tablo: 2, sutun: 4, paket: 0 });
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("kapanmayan_parantez_kismi", () => {
    for (const [ddl, yer] of [
      ["ALTER TABLE kisi ADD COLUMN email varchar(100; ALTER TABLE kisi ADD iban text;", ["kisi.email"]],
      ["ALTER TABLE kisi ADD (email text, iban text", ["kisi.email", "kisi.iban"]],
      ["ALTER TABLE kisi ADD COLUMN email text); ALTER TABLE kisi ADD iban text;", ["kisi.email", "kisi.iban"]], // eşi olmayan kapanış
      ["ALTER TABLE kisi ADD COLUMN email text DEFAULT 'kapanmıyor; ALTER TABLE kisi ADD iban text;", ["kisi.email"]],
      ['ALTER TABLE kisi ADD COLUMN email text, ADD COLUMN "iban', ["kisi.email", "kisi.iban"]],
      ["ALTER TABLE kisi ADD COLUMN email STRUCT<a INT, b INT; ALTER TABLE kisi ADD iban text;", ["kisi.email", "kisi.iban"]],
      ["ALTER TABLE kisi ADD COLUMN email ARRAY<text; ALTER TABLE kisi ADD iban text;", ["kisi.email", "kisi.iban"]], // iç alan yok, yalnız `<` kapanmıyor
    ] as Array<[string, string[]]>) {
      const sonuc = tara(ddl);
      expect(yerler(sonuc), ddl).toEqual(yer);
      expect(sonuc.uyarilar, ddl).toEqual(KISMI);
    }
  });

  test("okunmayan_eylemler_sutun_vermez", () => {
    for (const eylem of [
      "RENAME COLUMN ad TO email",
      "RENAME TO email",
      "MODIFY email text",
      "MODIFY (email text, iban text)",
      "CHANGE eski email text",
      "ALTER COLUMN email TYPE text",
      "ALTER COLUMN email SET DEFAULT 'a'",
      "DROP COLUMN email, iban",
      "DROP COLUMN email, DROP COLUMN iban",
      "OWNER TO email",
      "ENABLE ROW LEVEL SECURITY",
      "ADD",
      "ADD COLUMN",
      "ADD COLUMN IF email text",
      "ADD COLUMNS (email string, iban string)", // Hive/Spark: okunmaz ama sessiz de kalmaz
      "ADD COLUMN kisi.email string", // iç alan (Spark)
      "",
    ]) {
      const sonuc = tara("ALTER TABLE kisi " + eylem + ";");
      expect(sonuc, eylem).toMatchObject({ isaretler: [], taranan: { tablo: 0, sutun: 0 }, uyarilar: ["ayristirma_kismi", "sutun_bulunamadi"] });
    }
    // okunan bir ADD'den sonra gelen eylemler de SQL Server listesinin sütunu sanılmaz
    for (const eylem of ["DROP email", "MODIFY email text", "RENAME COLUMN ad TO email", "OWNER TO email", "SET SCHEMA email", "ENABLE TRIGGER email", "VALIDATE CONSTRAINT email", "ORDER BY email", "CONVERT TO CHARACTER SET email", "ALGORITHM INPLACE", "COMMENT 'email'", "FORCE"]) {
      const sonuc = tara("ALTER TABLE kisi ADD iban text, " + eylem + ";");
      expect(yerler(sonuc), eylem).toEqual(["kisi.iban"]);
      expect(sonuc.taranan.sutun, eylem).toBe(1);
      expect(sonuc.uyarilar, eylem).toEqual(KISMI);
    }
    // TABLE dışındaki ALTER ifadeleri
    for (const ddl of ["ALTER INDEX ix RENAME TO email;", "ALTER TYPE durum ADD VALUE 'email';", "ALTER VIEW v AS SELECT email FROM kisi;", "ALTER TABLE", "ALTER", "ALTER TABLE IF kisi ADD email text", "ALTER TABLE 'kisi' ADD email text"]) {
      expect(tara(ddl), ddl).toMatchObject({ isaretler: [], taranan: { tablo: 0, sutun: 0 }, uyarilar: ["ayristirma_kismi", "sutun_bulunamadi"] });
    }
  });

  // `ADD` ardından gelip sütun eklemeyen, ama sütun adı da olabilen sözcükler
  const OZELLIK_EYLEMLERI: Array<[string, string]> = [
    ["GENERATED", "ALTER TABLE public.kisi ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (SEQUENCE NAME public.kisi_id_seq START WITH 1);"], // pg_dump
    ["MASKED", "ALTER TABLE dbo.Kisi ALTER COLUMN Email ADD MASKED WITH (FUNCTION = 'email()');"],
    ["PERSISTED", "ALTER TABLE dbo.Kisi ALTER COLUMN Yas ADD PERSISTED;"],
    ["ROWGUIDCOL", "ALTER TABLE dbo.Kisi ALTER COLUMN Id ADD ROWGUIDCOL;"],
    ["SPARSE", "ALTER TABLE dbo.Kisi ALTER COLUMN Yas ADD SPARSE;"],
    ["HIDDEN", "ALTER TABLE dbo.Kisi ALTER COLUMN Bas ADD HIDDEN;"],
    ["SYSTEM", "ALTER TABLE kisi ADD SYSTEM VERSIONING;"], // MariaDB
    ["SUPPLEMENTAL", "ALTER TABLE hr.kisi ADD SUPPLEMENTAL LOG DATA (ALL) COLUMNS;"], // Oracle
    ["ROW", "ALTER TABLE kisi ADD ROW ACCESS POLICY p ON (email);"], // Snowflake
  ];

  test("ozellik_ekleyen_add_sutun_sayilmaz", () => {
    for (const [sozcuk, ddl] of OZELLIK_EYLEMLERI) {
      expect(tara(ddl), sozcuk).toMatchObject({ isaretler: [], taranan: { tablo: 0, sutun: 0 }, uyarilar: ["ayristirma_kismi", "sutun_bulunamadi"] });
      // aynı ifadede sonra gelen gerçek sütun okunur
      const sonuc = tara(ddl.replace(/;$/, ", ADD COLUMN tckn text;"));
      expect(sonuc.isaretler.map((i) => i.sinif), sozcuk).toEqual(["kimlik"]);
      expect(sonuc, sozcuk).toMatchObject({ taranan: { tablo: 1, sutun: 1 }, uyarilar: KISMI });
    }
  });

  test("ozellik_sozcuguyle_adlandirilmis_sutun_sessizce_kaybolmaz", () => {
    for (const [sozcuk] of OZELLIK_EYLEMLERI) {
      const ad = sozcuk.toLowerCase();
      // `COLUMN` yazılmışsa, ad tırnaklıysa ya da parantezli listedeyse sütundur
      for (const ekle of ["ADD COLUMN " + ad + " text", 'ADD "' + ad + '" int', "ADD [" + ad + "] int", "ADD (" + ad + " text)", "ADD COLUMN IF NOT EXISTS " + ad + " boolean"]) {
        expect(tara("ALTER TABLE kisi " + ekle + ";"), ekle).toMatchObject({ taranan: { tablo: 1, sutun: 1 }, uyarilar: [] });
      }
      // yalın `ADD hidden boolean` belirsizdir: okunmaz ama uyarı verir; yanındaki sütunlar okunur
      expect(tara("ALTER TABLE kisi ADD " + ad + " boolean;"), ad).toMatchObject({ taranan: { sutun: 0 }, uyarilar: ["ayristirma_kismi", "sutun_bulunamadi"] });
      const liste = tara("ALTER TABLE kisi ADD email text, " + ad + " bit, tckn text;");
      expect(yerler(liste), ad).toEqual(["kisi.email", "kisi.tckn"]);
      expect(liste.uyarilar, ad).toEqual(KISMI);
    }
    expect(tara("CREATE TABLE kisi (hidden boolean, row int, system text, masked text)")).toMatchObject({ taranan: { tablo: 1, sutun: 4 }, uyarilar: [] });
  });

  test("ic_ice_dizi_degismezi_uyari_verir", () => {
    // `]]` SQL Server adında kaçıştır, PostgreSQL'de iç içe dizinin sonudur: ikincisinde aradaki sütunlar tek bir ada karışır
    for (const ddl of [
      "ALTER TABLE a ADD COLUMN m int[][] DEFAULT ARRAY[[1,2],[3,4]], ADD COLUMN tckn text, ADD COLUMN e text[] NOT NULL;",
      "CREATE TABLE a (m int[][] DEFAULT ARRAY[[1,2],[3,4]], tckn text, e text[] NOT NULL);",
    ]) {
      expect(tara(ddl).uyarilar, ddl).toEqual(KISMI);
    }
    const duz = tara("ALTER TABLE [a] ADD m int[][], ADD [e-posta] text[], ADD tckn text;");
    expect(yerler(duz)).toEqual(["a.e-posta", "a.tckn"]);
    expect(duz.uyarilar).toEqual([]);
  });

  test("if_not_exists_var_olan_sutunu_ikinci_kez_saymaz", () => {
    for (const ddl of [
      "CREATE TABLE kisi (tckn text); ALTER TABLE kisi ADD COLUMN IF NOT EXISTS tckn text;",
      'CREATE TABLE kisi (tckn text); ALTER TABLE KISI ADD IF NOT EXISTS "TCKN" text;',
      "ALTER TABLE kisi ADD COLUMN IF NOT EXISTS tckn text; ALTER TABLE kisi ADD COLUMN IF NOT EXISTS tckn text;",
      "CREATE TABLE kisi (tckn text); ALTER TABLE kisi ADD COLUMN IF NOT EXISTS (tckn text);",
    ]) {
      const sonuc = tara(ddl);
      expect(sonuc, ddl).toMatchObject({ taranan: { tablo: 1, sutun: 1 }, uyarilar: [] });
      expect(sonuc.isaretler, ddl).toHaveLength(1);
    }
    // `IF NOT EXISTS` yazılmamışsa sayım eskisi gibidir (aynı adlı tablo başka şemada olabilir)
    expect(tara("CREATE TABLE a.kisi (tckn text); ALTER TABLE b.kisi ADD COLUMN tckn text;").taranan).toEqual({ tablo: 1, sutun: 2, paket: 0 });
    // yeni sütun ve başka tablodaki aynı ad sayılır
    expect(tara("CREATE TABLE kisi (tckn text); ALTER TABLE kisi ADD COLUMN IF NOT EXISTS email text; ALTER TABLE odeme ADD COLUMN IF NOT EXISTS tckn text;").taranan).toEqual({ tablo: 2, sutun: 3, paket: 0 });
  });

  test("okunan_eylemden_sonraki_okunmayan_eylem_sessiz_gecmez", () => {
    // SQL Server listesi sanılsaydı ilk sözcük sütun olur, yeni ad (`tckn`) uyarısız kaybolurdu
    for (const eylem of ["CHANGE eski tckn text", "CHANGE COLUMN eski tckn text", "WITH CHECK CHECK CONSTRAINT tckn", "DISABLE TRIGGER tckn", "ATTACH PARTITION tckn DEFAULT", "INHERIT tckn", "REPLICA IDENTITY FULL", "CHARACTER SET utf8mb4", "ENGINE InnoDB"]) {
      expect(tara("ALTER TABLE a ADD x int, " + eylem + ";"), eylem).toMatchObject({ isaretler: [], taranan: { tablo: 1, sutun: 1 }, uyarilar: KISMI });
    }
  });

  test("rakamla_baslayan_sozcuk_tur_degildir", () => {
    // tablo seçeneği (`AUTO_INCREMENT 5`) sütun sayılmaz, uyarı verir
    expect(tara("ALTER TABLE a ADD email text, AUTO_INCREMENT 5;")).toMatchObject({ isaretler: [{ yer: "a.email" }], taranan: { tablo: 1, sutun: 1 }, uyarilar: KISMI });
  });

  test("add_column_ardindan_ifade_sozcugu_sutundur", () => {
    const sonuc = tara("ALTER TABLE a ADD COLUMN print text, ADD COLUMN merge int, ADD COLUMN tckn text");
    expect(yerler(sonuc)).toEqual(["a.tckn"]);
    expect(sonuc).toMatchObject({ taranan: { tablo: 1, sutun: 3 }, uyarilar: [] });
  });

  test("go_ayraci_uyari_vermez_sonraki_ifade_verir", () => {
    // Entity Framework biçimi: `;` ardından `GO`
    const ef = tara("CREATE TABLE [Kisi] ([Id] int);\nGO\n\nALTER TABLE [Kisi] ADD [Email] nvarchar(100);\nGO\n\ngo\nALTER TABLE [Kisi] ADD [Tckn] char(11);\nGO\n");
    expect(yerler(ef)).toEqual(["Kisi.Email", "Kisi.Tckn"]);
    expect(ef.uyarilar).toEqual([]);
    // `GO` ya da ifade sözcüğü `ALTER`ı ve `CREATE TABLE`ı bitirir: sıradaki okunmayan ifade sessiz geçmez
    for (const bas of ["ALTER TABLE a ADD x int", "CREATE TABLE a (x int)"]) {
      for (const devam of ["GO\nUPDATE a SET x = 1", "GO\nEXEC sp_rename 'a.x', 'tckn', 'COLUMN'", "EXEC dbo.SutunEkle", "EXECUTE dbo.SutunEkle", "DECLARE @a int", "PRINT 'bitti'", "INSERT INTO a VALUES (1)", "GRANT SELECT ON a TO b", "TRUNCATE TABLE b", "MERGE INTO a USING b ON a.x = b.x WHEN MATCHED THEN DELETE"]) {
        expect(tara(bas + "\n" + devam), bas + " / " + devam).toMatchObject({ isaretler: [], taranan: { tablo: 1, sutun: 1 }, uyarilar: KISMI });
      }
    }
    // tablo seçenekleri yine sessizdir
    expect(tara("CREATE TABLE a (email text) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='x'\nGO\nCREATE TABLE b (iban text) WITH (fillfactor=70) ON COMMIT DELETE ROWS;").uyarilar).toEqual([]);
  });

  test("tek_tirnakli_sutun_adi_ve_cr_satir_sonu_sessiz_kaybolmaz", () => {
    // SQLite tek tırnaklı adı kabul eder; ad okunmaz ama uyarı verilir
    const sqlite = tara("CREATE TABLE kisi (id int, 'tckn' text, email text)");
    expect(yerler(sqlite)).toEqual(["kisi.email"]);
    expect(sqlite.uyarilar).toEqual(KISMI);
    // yalnız CR satır sonu: yorum dosyanın sonuna kadar uzamaz
    for (const son of ["\r", "\n", "\r\n"]) {
      for (const yorum of ["-- iban text", "# iban text", "#iban text"]) {
        const metin = ["CREATE TABLE a (", yorum, "email text", ");", yorum, "ALTER TABLE a ADD tckn text;"].join(son);
        expect(yerler(tara(metin)), JSON.stringify(yorum + son)).toEqual(["a.email", "a.tckn"]);
        expect(tara(metin).uyarilar, JSON.stringify(yorum + son)).toEqual([]);
      }
    }
  });

  test("noktali_virgulsuz_betikte_sonraki_ifade_yutulmaz", () => {
    // CREATE TABLE gövdesinden sonra gelen ALTER tablo seçeneği sanılmaz
    const go = tara("CREATE TABLE kisi (id int)\nGO\nALTER TABLE kisi ADD email text\nGO\nCREATE TABLE odeme (iban text)\nGO\nALTER TABLE odeme ADD kart_no text");
    expect(yerler(go)).toEqual(["kisi.email", "odeme.iban", "odeme.kart_no"]);
    expect(go.uyarilar).toEqual([]);
    expect(yerler(tara("ALTER TABLE kisi ADD email text ALTER TABLE odeme ADD iban text CREATE TABLE a (tckn text)"))).toEqual(["kisi.email", "odeme.iban", "a.tckn"]);
    // sonda kalan virgül ya da yarım kalan eylem sıradaki ifadeyi yutmaz
    for (const ayrac of [",\n", ",\nGO\n", " ADD ", " ADD COLUMN ", ", ADD\nGO\n"]) {
      const sonuc = tara("ALTER TABLE kisi ADD email text" + ayrac + "CREATE TABLE odeme (iban text)");
      expect(yerler(sonuc)).toEqual(["kisi.email", "odeme.iban"]);
      expect(sonuc).toMatchObject({ taranan: { tablo: 2, sutun: 2 }, uyarilar: KISMI });
    }
    expect(yerler(tara("ALTER TABLE kisi ADD COLUMN\nALTER TABLE odeme ADD iban text"))).toEqual(["odeme.iban"]);
    // atlanan ifadeden sonraki ALTER de okunur
    expect(yerler(tara("SET NOCOUNT ON\nALTER TABLE kisi ADD email text"))).toEqual(["kisi.email"]);
    // sonraki SELECT'in sütunları ALTER'ın listesine karışmaz
    for (const ayrac of ["\n", "\nGO\n"]) {
      const sonuc = tara("ALTER TABLE odeme ADD fiyat int" + ayrac + "SELECT ad, email FROM kisi");
      expect(sonuc).toMatchObject({ isaretler: [], taranan: { tablo: 1, sutun: 1 }, uyarilar: KISMI });
    }
  });

  test("bes_bin_sutun_siniri_alterda_da", () => {
    const ekle = (bas: number, n: number) => Array.from({ length: n }, (_, i) => "ADD COLUMN email_" + (bas + i) + " text").join(", ");
    expect(tara("ALTER TABLE t " + ekle(0, SEMA_AZAMI_SUTUN)).uyarilar).toEqual([]);
    let sonuc = tara("ALTER TABLE t " + ekle(0, SEMA_AZAMI_SUTUN + 1) + "; INSERT INTO t VALUES (1);");
    expect(sonuc.uyarilar).toEqual(["girdi_kirpildi"]); // sınırda okuma durur
    expect(sonuc.taranan).toEqual({ tablo: 1, sutun: SEMA_AZAMI_SUTUN, paket: 0 });
    expect(sonuc.isaretler.at(-1)!.yer).toBe("t.email_" + (SEMA_AZAMI_SUTUN - 1));
    // sınır CREATE ve ALTER toplamıdır; parantezli listede de geçerlidir
    const liste = (n: number) => Array.from({ length: n }, (_, i) => "iban_" + i + " text").join(",");
    sonuc = tara("CREATE TABLE a (" + liste(3000) + "); ALTER TABLE b ADD (" + liste(3000) + ");");
    expect(sonuc.uyarilar).toEqual(["girdi_kirpildi"]);
    expect(sonuc.taranan).toEqual({ tablo: 2, sutun: SEMA_AZAMI_SUTUN, paket: 0 });
    // iki MiB sınırı: kırpılan yerden sonraki ALTER okunmaz
    sonuc = tara("ALTER TABLE a ADD email text;\n-- " + "x".repeat(SEMA_AZAMI_BAYT) + "\nALTER TABLE a ADD iban text;");
    expect(yerler(sonuc)).toEqual(["a.email"]);
    expect(sonuc.uyarilar).toEqual(["girdi_kirpildi"]);
  });

  // süre sınırı yalnız asılı kalma korumasıdır; ölçüt AZAMI_MS'tir (bkz. dogrusal_sure)
  test("alter_dogrusal_sure", { timeout: 300_000 }, () => {
    const AZAMI_MS = 500;
    const doldur = (bas: string, parca: string): string => bas + parca.repeat(Math.floor((SEMA_AZAMI_BAYT - bas.length) / parca.length));
    const say = (parca: (i: number) => string): string => {
      const parcalar: string[] = [];
      for (let i = 0, boy = 0; ; i++) {
        const p = parca(i);
        if ((boy += p.length) > SEMA_AZAMI_BAYT) return parcalar.join("");
        parcalar.push(p);
      }
    };
    const girdiler: Array<[string, string]> = [
      ["ALTER", doldur("", "ALTER ")],
      ["ALTER TABLE t ADD", doldur("", "ALTER TABLE t ADD ")],
      ["ALTER TABLE", doldur("", "ALTER TABLE ")],
      ["noktalı ad", doldur("ALTER TABLE ", "a.")],
      ["ADD", doldur("ALTER TABLE t ", "ADD ")],
      ["DROP", doldur("ALTER TABLE t ", "DROP ")],
      ["GO", doldur("ALTER TABLE t ADD a int ", "GO ")],
      ["virgül", doldur("ALTER TABLE t ADD a int", ",")],
      ["ADD ve virgül", doldur("ALTER TABLE t ", "ADD,")],
      ["kısıt eylemleri", doldur("ALTER TABLE t ", "ADD CHECK (a),")],
      ["okunmayan öğeler", doldur("ALTER TABLE t ADD a int", ",bb=c")],
      ["iç içe parantez (tür)", doldur("ALTER TABLE t ADD a numeric", "(")],
      ["iç içe parantez (liste)", doldur("ALTER TABLE t ADD ", "(")],
      ["eşi olmayan kapanış", doldur("ALTER TABLE t ADD a int", ")")],
      ["açı parantezi", doldur("ALTER TABLE t ADD a b", "<c")],
      ["köşeli parantez", doldur("ALTER TABLE t ADD a int", "[")],
      ["kapanmayan çift tırnak", doldur('ALTER TABLE t ADD "', "a, ")],
      ["kapanmayan çift tırnaklar", doldur("", 'ALTER TABLE t ADD "a int, ')],
      ["kapanmayan tek tırnak", doldur("ALTER TABLE t ADD a text DEFAULT '", "a, ")],
      ["uzun ad", doldur("ALTER TABLE t ADD ", "email")],
      ["uzun tablo adı", doldur("ALTER TABLE ", "Kisi") + " ADD a int"],
      ["türden sonra sözcükler", doldur("ALTER TABLE t ADD a int", " add_ x")],
      ["çok tablo, sütunsuz ALTER", say((i) => "ALTER TABLE t" + i + " DROP x;")],
      ["çok tablo, sütunsuz CREATE", say((i) => "CREATE TABLE t" + i + "();")],
      ["var olan sütunlar", "CREATE TABLE t (" + Array.from({ length: SEMA_AZAMI_SUTUN - 1 }, (_, i) => "k" + i + " int").join(",") + ");" + "ALTER TABLE t ADD COLUMN IF NOT EXISTS k4998 int;".repeat(40_000)],
      ["satır yorumları, CR", doldur("", "--\r")],
      ["satır yorumları, LF", doldur("", "# a\n")],
      ["iç içe dizi", doldur("ALTER TABLE t ADD a int DEFAULT ARRAY", "[[1]]")],
      ["GO yığını", doldur("", "GO ")],
      ["çok tabloya birer sütun", Array.from({ length: SEMA_AZAMI_SUTUN }, (_, i) => "ALTER TABLE t" + i + " ADD email text;").join("")],
    ];
    tara("ALTER TABLE ısınma ADD email text"); // sözlük derlemesi ve JIT ısınması süreye girmesin
    for (const [ad, metin] of girdiler) {
      const sure = enIyiSure(() => tara(metin), AZAMI_MS);
      expect(sure, ad + ": " + sure.toFixed(0) + " ms").toBeLessThan(AZAMI_MS);
    }
  });
});

describe("ddlSutunlari: sütunun metindeki yeri", () => {
  const oku = (sql: string) => {
    const s = ddlSutunlari(sql);
    for (const x of s.sutunlar) expect(sql.slice(x.konum).replace(/^["'`[]/, "").startsWith(x.ad)).toBe(true);
    return s;
  };

  test("her_sutun_adinin_yerini_tasir", () => {
    const sql = 'CREATE TABLE "public"."hasta" (\n  id int, -- anahtar; create table kisi\n  /* no */ "tckn" text DEFAULT \'a;b\',\n  [E.Posta] text\n);\nALTER TABLE hasta ADD COLUMN IF NOT EXISTS tckn text, ADD (boy int, kilo int);\nALTER TABLE doktor ADD a int, b int;';
    expect(oku(sql).sutunlar.map((x) => [x.tablo, x.ad, sql.slice(0, x.konum).split("\n").length])).toEqual([
      ["hasta", "id", 2], ["hasta", "tckn", 3], ["hasta", "E.Posta", 4], ["hasta", "boy", 6], ["hasta", "kilo", 6], ["doktor", "a", 7], ["doktor", "b", 7],
    ]);
  });

  test("okunmayan_parcalar_turuyle_bildirilir", () => {
    const parcalar = (sql: string) => ddlSutunlari(sql).okunmayan.map((x) => [x.tur, sql.slice(x.konum, x.bitis)]);
    expect(parcalar("CREATE TABLE a (id int); CREATE INDEX i ON a (id);")).toEqual([["ifade", "CREATE INDEX i ON a (id);"]]);
    expect(parcalar("ALTER TABLE a ADD b int, RENAME COLUMN c TO d, DROP e;")).toEqual([["eylem", "RENAME COLUMN c TO d,"], ["eylem", "DROP e"]]);
    expect(parcalar("CREATE TABLE a ('tckn' text, id int)")).toEqual([["oge", "'tckn' text,"]]);
    expect(parcalar("CREATE TABLE a (k STRUCT<tckn STRING>)")).toEqual([["ic", "STRING"]]);
    expect(parcalar("CREATE TABLE a (id int, ad text DEFAULT 'x)")).toEqual([["acik", "'x)"]]);
    expect(parcalar("INSERT INTO a VALUES (1)")).toEqual([["ifade", "INSERT INTO a VALUES (1)"]]);
    expect(parcalar("CREATE TABLE a (id int, PRIMARY KEY (id)) ENGINE=InnoDB;")).toEqual([]);
  });

  test("sinirlar_sema_tara_ile_ayni", () => {
    const cok = `CREATE TABLE t (${Array.from({ length: SEMA_AZAMI_SUTUN + 1 }, (_, i) => `a${i} int`).join(", ")})`;
    expect(oku(cok).sutunlar).toHaveLength(SEMA_AZAMI_SUTUN);
    expect(oku(cok).kirpildi).toBe(true);
    expect(ddlSutunlari(`CREATE TABLE t (a int); -- ${"x".repeat(SEMA_AZAMI_BAYT)}`).kirpildi).toBe(true);
    expect(oku("CREATE TABLE t (a int)").kirpildi).toBe(false);
  });
});

describe("sema_tara: bellek", () => {
  const SIKI_BELLEK_SINIRI = 20 * 1024 * 1024;

  function gcAl(): () => void {
    v8.setFlagsFromString("--expose-gc");
    return vm.runInNewContext("gc") as () => void;
  }
  const yigin = (gc: () => void): number => {
    gc();
    gc();
    return process.memoryUsage().heapUsed;
  };
  const adlar = (tur: number) => Array.from({ length: SEMA_AZAMI_SUTUN }, (_, i) => ({ ad: `kolon_${tur}_${i}_${"x".repeat(100)}` }));

  test("ad_onbellegi_cagriya_ozgu_bellek_sinirli", { timeout: 60_000 }, () => {
    const gc = gcAl();
    expect(typeof gc).toBe("function");

    // 60 istek × 5000 FARKLI uzun sütun adı, TEK sözlük nesnesi (üretimdeki şekil). Çağrılar arası bir ad önbelleği olsaydı ≈ 60 MB tutardı.
    semaTara({ sema: [{ tablo: "t", sutunlar: adlar(-1) }] }, SOZLUK); // sözlük derlemesi ve JIT ısınması
    const once = yigin(gc);
    for (let k = 0; k < 60; k++) semaTara({ sema: [{ tablo: "t", sutunlar: adlar(k) }] }, SOZLUK);
    const buyume = yigin(gc) - once;
    expect(buyume, `büyüme ${(buyume / 1048576).toFixed(1)} MB`).toBeLessThan(SIKI_BELLEK_SINIRI);

    // Pozitif kontrol: aynı ölçüm, eski davranışı (çağrılar arası Map) taklit edince büyümeyi GÖRÜR; ölçüm körlüğü yok
    const tutulan = new Map<string, unknown>();
    const baslangic = yigin(gc);
    for (let k = 0; k < 60; k++) for (const { ad } of adlar(1000 + k)) tutulan.set(sutunAdiKatla(ad), sutunAdiSurumleri(ad));
    const sizinti = yigin(gc) - baslangic;
    expect(sizinti, `taklit büyüme ${(sizinti / 1048576).toFixed(1)} MB`).toBeGreaterThan(SIKI_BELLEK_SINIRI);
    expect(tutulan.size).toBe(60 * SEMA_AZAMI_SUTUN);
  });
});

describe("sema_tara: sınırlar", () => {
  test("boyut_kirpma", () => {
    const bas = "CREATE TABLE a (email text);\n";
    const son = "\nCREATE TABLE b (tckn text);";

    // tam sınırda: kırpma yok, ikinci tablo da okunur
    const dolgu = (n: number) => `-- ${"x".repeat(n - 3)}`; // tam n bayt
    let metin = bas + dolgu(SEMA_AZAMI_BAYT - bas.length - son.length) + son;
    expect(Buffer.byteLength(metin, "utf-8")).toBe(SEMA_AZAMI_BAYT);
    let sonuc = tara(metin);
    expect(sonuc.uyarilar).toEqual([]);
    expect(yerler(sonuc)).toEqual(["a.email", "b.tckn"]);

    // 2 MB + 1 bayt: uyarı verilir; yalnız son bayt (`;`) kesildiği için ikinci tablo hâlâ okunur
    metin = bas + dolgu(SEMA_AZAMI_BAYT - bas.length - son.length + 1) + son;
    expect(Buffer.byteLength(metin, "utf-8")).toBe(SEMA_AZAMI_BAYT + 1);
    sonuc = tara(metin);
    expect(sonuc.uyarilar).toEqual(["girdi_kirpildi"]);
    expect(yerler(sonuc)).toEqual(["a.email", "b.tckn"]);

    // sınırın ötesindeki ifade hiç okunmaz
    metin = bas + dolgu(SEMA_AZAMI_BAYT - bas.length) + son;
    expect(Buffer.byteLength(metin, "utf-8")).toBe(SEMA_AZAMI_BAYT + son.length);
    sonuc = tara(metin);
    expect(sonuc.uyarilar).toEqual(["girdi_kirpildi"]);
    expect(yerler(sonuc)).toEqual(["a.email"]);

    // bayt sayılır, karakter değil: 1 M "ş" = 2 MB tam; bir tane daha → kırpılır (çok baytlı karakter ortasında kesilebilir, fırlatmaz)
    const sBas = "CREATE TABLE a (email text);\n-- ";
    const tamS = sBas + "ş".repeat((SEMA_AZAMI_BAYT - sBas.length) / 2);
    expect(Buffer.byteLength(tamS, "utf-8")).toBe(SEMA_AZAMI_BAYT);
    expect(tara(tamS).uyarilar).toEqual([]);
    const fazlaS = tamS + "ş";
    expect(tara(fazlaS).uyarilar).toEqual(["girdi_kirpildi"]);

    // 5001 sütun: ilk 5000 işlenir
    const sutunlar = (n: number) => Array.from({ length: n }, (_, i) => `email_${i} text`).join(",");
    sonuc = tara(`CREATE TABLE t (${sutunlar(SEMA_AZAMI_SUTUN + 1)});`);
    expect(sonuc.uyarilar).toEqual(["girdi_kirpildi"]);
    expect(sonuc.isaretler.length).toBe(SEMA_AZAMI_SUTUN);
    expect(sonuc.isaretler.at(-1)!.yer).toBe(`t.email_${SEMA_AZAMI_SUTUN - 1}`);

    // tam 5000 sütun: uyarı yok. Tavan bütün tablolar toplamıdır
    expect(tara(`CREATE TABLE t (${sutunlar(SEMA_AZAMI_SUTUN)});`).uyarilar).toEqual([]);
    sonuc = tara(`CREATE TABLE a (${sutunlar(3000)}); CREATE TABLE b (${sutunlar(3000)});`);
    expect(sonuc.uyarilar).toEqual(["girdi_kirpildi"]);
    expect(sonuc.isaretler.length).toBe(SEMA_AZAMI_SUTUN);

    // dizi biçimi de aynı tavanı uygular
    const dizi = semaTara({ sema: [{ tablo: "t", sutunlar: Array.from({ length: SEMA_AZAMI_SUTUN + 1 }, (_, i) => ({ ad: `email_${i}` })) }] }, SOZLUK);
    expect(dizi.uyarilar).toEqual(["girdi_kirpildi"]);
    expect(dizi.isaretler.length).toBe(SEMA_AZAMI_SUTUN);

    // uyarılar tekildir ve sıralıdır
    const ikisi = tara(`CREATE TABLE t (${sutunlar(SEMA_AZAMI_SUTUN + 1)}); INSERT INTO t VALUES (1);`);
    expect(ikisi.uyarilar).toEqual(["girdi_kirpildi"]); // sütun tavanında okuma durur; kalan INSERT hiç görülmez
    expect(tara(`INSERT INTO t VALUES (1); CREATE TABLE t (${sutunlar(SEMA_AZAMI_SUTUN + 1)});`).uyarilar).toEqual(["girdi_kirpildi", "ayristirma_kismi"]);
  });

  test("sure_olcumu: eşiğin altına inen ilk ölçümde durur, yük altında yinelenir; gerçek gerileme yine yakalanır", () => {
    // sahte saat: her deneme `sureler`deki sıradaki süre kadar "sürer" (liste biterse son değer yinelenir)
    const olc = (sureler: number[]) => {
      let t = 0;
      let deneme = 0;
      const saat = vi.spyOn(performance, "now").mockImplementation(() => t);
      try {
        const sure = enIyiSure(() => void (t += sureler[Math.min(deneme++, sureler.length - 1)]!), 500);
        return { sure, deneme };
      } finally {
        saat.mockRestore();
      }
    };
    expect(olc([100])).toEqual({ sure: 100, deneme: 1 }); // olağan durum: tek ölçüm yeter
    expect(olc([900, 700, 600, 650, 480])).toEqual({ sure: 480, deneme: 5 }); // yük altında ilk üç ölçüm eşiği aşsa da test kırılmaz
    expect(olc([900])).toEqual({ sure: 900, deneme: 10 }); // gerçek bir gerileme her denemede aşar
  });

  // süre sınırı yalnız asılı kalma korumasıdır (20 girdi × en çok 10 deneme); ölçüt `AZAMI_MS`tir
  test("dogrusal_sure", { timeout: 300_000 }, () => {
    const AZAMI_MS = 500;
    const iki_mb = SEMA_AZAMI_BAYT;
    const girdiler: Array<[string, string]> = [
      ["tekrarlı sütun", "CREATE TABLE t (" + "a int,".repeat(Math.ceil(iki_mb / 6))],
      ["tekrarlı eşleşen sütun", "CREATE TABLE t (" + "email text,".repeat(Math.ceil(iki_mb / 11))],
      ["kapanmayan parantez", "CREATE TABLE t (" + "(".repeat(iki_mb)],
      ["kapanmayan parantez, atlanan ifade", "INSERT INTO t VALUES " + "(".repeat(iki_mb)],
      ["1M tire", "-".repeat(1_000_000)],
      ["1M tek tire", "- ".repeat(500_000)],
      ["kapanmayan blok yorum", "/*".repeat(1_000_000)],
      ["1M köşeli parantez", "[".repeat(1_000_000)],
      ["1M tek tırnak", "'".repeat(1_000_000)],
      ["1M çift tırnak", '"'.repeat(1_000_000)],
      ["1M ters tırnak", "`".repeat(1_000_000)],
      ["1M dolar", "$".repeat(1_000_000)],
      ["dolar etiketleri", "$a$ ".repeat(250_000)],
      ["1M CREATE", "CREATE ".repeat(300_000)],
      ["1M CREATE TABLE t(", "CREATE TABLE t(".repeat(120_000)],
      ["1M noktalı virgül", ";".repeat(1_000_000)],
      ["1M kaçış", "'\\".repeat(500_000)],
      ["uzun sütun adları", "CREATE TABLE t (" + Array.from({ length: SEMA_AZAMI_SUTUN }, (_, i) => `${"telefon_".repeat(15)}${i}`).join(" int,") + ")"],
      ["uzun tek sütun adı", `CREATE TABLE t (${"email".repeat(400_000)} int)`],
      ["çok büyük harfli ad", `CREATE TABLE t (${"AbCdEf".repeat(300_000)} int)`],
    ];
    tara("CREATE TABLE ısınma (email text)"); // sözlük derlemesi ve JIT ısınması süreye girmesin
    for (const [ad, metin] of girdiler) {
      const sure = enIyiSure(() => tara(metin), AZAMI_MS);
      expect(sure, `${ad}: ${sure.toFixed(0)} ms`).toBeLessThan(AZAMI_MS);
    }
  });
});

describe("sema_tara: paketler", () => {
  test("paket_kapsam_joker", () => {
    const sonuc = semaTara({ paketler: ["@sentry/node"] }, SOZLUK);
    expect(sonuc.isaretler).toEqual([{ yer: "paket:@sentry/node", sinif: "hata_izleme", ozel_nitelikli: false, guven: "orta", yurt_disi: true }]);
    expect(sonuc.profil_katkisi).toEqual({ kisisel_veri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor" }); // tek paket işareti kesin değil (R2 M-4; eski: ikisi de true)

    // tam ad, kapsam eşleşmesinden önce gelir ve yüksek güven verir
    const ses = semaTara({ paketler: ["@aws-sdk/client-ses", "@aws-sdk/client-s3", "@aws-sdk/client-dynamodb"] }, SOZLUK);
    expect(ses.isaretler.map((i) => [i.yer, i.sinif, i.guven])).toEqual([
      ["paket:@aws-sdk/client-ses", "eposta", "yuksek"],
      ["paket:@aws-sdk/client-s3", "depolama", "yuksek"],
      ["paket:@aws-sdk/client-dynamodb", "depolama", "orta"],
    ]);

    // kapsam kaydı olmayan kapsam ve kapsamsız ad
    expect(semaTara({ paketler: ["@tipi/yok", "lodash", "@sentry"] }, SOZLUK).isaretler).toEqual([]);
  });

  test("paket_adi_ayiklama", () => {
    const sonuc = semaTara(
      {
        paketler: [
          "Stripe==7.0.1", // PyPI sürüm belirteci, büyük harf
          "stripe", // yineleme
          "@Sentry/Node@7.1.0", // npm sürümü
          " posthog-js ",
          "requests[security]>=2",
          "firebase/app", // alt yol
          "@firebase/app/dist/esm", // kapsamlı alt yol
          "google_cloud_storage ; python_version>'3'", // PEP 508 işareti, alt çizgi
          "openai ~=1.0",
          "",
          "   ",
          "@",
          "x".repeat(5000),
          5 as never,
        ],
      },
      SOZLUK,
    );
    expect(sonuc.isaretler.map((i) => [i.yer, i.sinif])).toEqual([
      ["paket:stripe", "odeme"],
      ["paket:@sentry/node", "hata_izleme"],
      ["paket:posthog-js", "analitik"],
      ["paket:firebase", "analitik"],
      ["paket:@firebase/app", "analitik"],
      ["paket:google_cloud_storage", "depolama"],
      ["paket:openai", "yapay_zeka"],
    ]);
    expect(sonuc.uyarilar).toEqual([]);
  });

  test("yurt_ici_paket_yurt_disi_aktarim_uretmez", () => {
    const sonuc = semaTara({ paketler: ["iyzipay", "ollama", "@netgsm/sms"] }, SOZLUK);
    expect(sonuc.isaretler.map((i) => [i.yer, i.sinif, i.yurt_disi])).toEqual([
      ["paket:iyzipay", "odeme", false],
      ["paket:ollama", "yapay_zeka", false],
      ["paket:@netgsm/sms", "sms", false],
    ]);
    expect(sonuc.profil_katkisi).toEqual({ kisisel_veri: true }); // yurt_disi_aktarim YOK
  });

  test("paket_tavani", () => {
    const cok = Array.from({ length: 5001 }, () => "stripe");
    expect(semaTara({ paketler: cok }, SOZLUK).uyarilar).toEqual(["girdi_kirpildi"]);
    expect(semaTara({ paketler: cok.slice(0, 5000) }, SOZLUK).uyarilar).toEqual([]);
    // tavandan sonrakiler işlenmez
    expect(semaTara({ paketler: [...Array.from({ length: 5000 }, () => "lodash"), "stripe"] }, SOZLUK).isaretler).toEqual([]);
  });
});

describe("sema_tara: profil katkısı", () => {
  test("profil_katkisi_birlesimi", () => {
    // sütun + paket birlikte
    const hepsi = tara("CREATE TABLE a (tckn text, saglik_raporu text, veli_adi text);", ["stripe"]);
    // sütun işareti kisisel_veri'yi kesin yapar; TEK yurt dışı paket (stripe) yurt_disi_aktarim'ı "bilinmiyor" bırakır (R2 M-4)
    expect(hepsi.profil_katkisi).toEqual({ kisisel_veri: true, ozel_nitelikli_veri: true, cocuk_kullanici: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor" });

    // yalnız sıradan sütun
    expect(tara("CREATE TABLE a (email text);").profil_katkisi).toEqual({ kisisel_veri: true });
    // yalnız özel nitelikli olmayan çocuk sınıfı: cocuk_kullanici bilinmiyor, özel nitelikli yok
    expect(tara("CREATE TABLE a (cocuk_adi text);").profil_katkisi).toEqual({ kisisel_veri: true, cocuk_kullanici: "bilinmiyor" });
    // yalnız TEK yurt dışı paket: ikisi de "bilinmiyor" (R2 M-4); iki yurt dışı paket: ikisi de kesin
    expect(semaTara({ paketler: ["mixpanel-browser"] }, SOZLUK).profil_katkisi).toEqual({ kisisel_veri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor" });
    expect(semaTara({ paketler: ["mixpanel-browser", "stripe"] }, SOZLUK).profil_katkisi).toEqual({ kisisel_veri: true, yurt_disi_aktarim: true });
    // hiçbir işaret
    expect(tara("CREATE TABLE a (fiyat int);", ["lodash"]).profil_katkisi).toEqual({});

    // sonuç profil şemasına uyar (kapalı sözlük, bilinmeyen alan yok)
    for (const s of [hepsi, tara("CREATE TABLE a (fiyat int);"), semaTara({ paketler: ["iyzipay"] }, SOZLUK)]) {
      expect(ProjeProfili.safeParse(s.profil_katkisi).success).toBe(true);
    }
  });

  test("tek_paket_isareti_kesin_degildir (R2 M-4): tek paket → kisisel_veri/yurt_disi_aktarim 'bilinmiyor'; sütun işareti ya da ≥ 2 paket kesin; tek yurt içi paket yurt_disi üretmez", () => {
    const k = (paketler: string[], ddl?: string) => semaTara({ ...(ddl === undefined ? {} : { sema: ddl }), paketler }, SOZLUK).profil_katkisi;
    expect(k(["stripe"])).toEqual({ kisisel_veri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor" });
    expect(k(["@sentry/node"])).toEqual({ kisisel_veri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor" });
    expect(k(["iyzipay"])).toEqual({ kisisel_veri: "bilinmiyor" }); // yurt içi paket: yurt_disi_aktarim katkısı yok
    expect(k(["stripe", "@sentry/node"])).toEqual({ kisisel_veri: true, yurt_disi_aktarim: true });
    expect(k(["stripe", "iyzipay"])).toEqual({ kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" }); // 2 paket (kisisel_veri kesin), yurt dışı yalnız biri
    expect(k(["stripe"], "CREATE TABLE a (email text);")).toEqual({ kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" }); // sütun işareti kisisel_veri'yi kesin yapar, yurt dışı yine tek paket
    expect(k(["stripe", "stripe", "STRIPE"])).toEqual({ kisisel_veri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor" }); // aynı paketin tekrarı tek işarettir
  });

  test("N-M4 ayni_saticinin_paketleri_tek_isarettir: alt paketler kesinlik üretmez; iki AYRI satıcı kesin", () => {
    const k = (paketler: string[]) => semaTara({ paketler }, SOZLUK).profil_katkisi;
    const tek = { kisisel_veri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor" };
    expect(k(["@sentry/node", "@sentry/browser"])).toEqual(tek);
    expect(k(["@sentry/node", "sentry-sdk"])).toEqual(tek);
    expect(k(["@aws-sdk/client-ses", "@aws-sdk/client-s3", "aws-sdk", "boto3", "botocore"])).toEqual(tek);
    expect(k(["@react-native-firebase/crashlytics", "firebase-admin"])).toEqual(tek);
    // çerçeve öneki (react-, node-) satıcı sayılmaz
    expect(k(["react-hotjar", "react-facebook-pixel"])).toEqual({ kisisel_veri: true, yurt_disi_aktarim: true });
    expect(k(["@sentry/node", "@sentry/browser", "stripe"])).toEqual({ kisisel_veri: true, yurt_disi_aktarim: true });
    // işaretler düşmez: her paket yine listelenir
    expect(semaTara({ paketler: ["@sentry/node", "@sentry/browser"] }, SOZLUK).isaretler).toHaveLength(2);
  });

  test("N-M4 satici_aileleri: adı benzemeyen ama aynı satıcıya giden sözlük paketleri tek satıcı sayılır", () => {
    const AILELER = [
      ["dd-trace", "ddtrace", "datadog", "@datadog/browser-rum"],
      ["analytics-node", "analytics-python", "@segment/analytics-next", "segment-analytics-python"],
      ["react-ga", "react-ga4", "react-gtm-module", "universal-analytics", "@google-analytics/data", "@next/third-parties", "googlemaps", "@googlemaps/js-api-loader", "@react-google-maps/api", "@vis.gl/react-google-maps", "firebase", "@langchain/google-genai", "@ai-sdk/google"],
      ["clarity-js", "@microsoft/clarity", "applicationinsights", "@azure/storage-blob", "azure-maps-control"],
      ["mailchimp3", "mailchimp-marketing", "@mailchimp/mailchimp_transactional"],
      ["sib-api-v3-sdk", "@getbrevo/brevo"],
      ["nexmo", "vonage", "@vonage/server-sdk"],
      ["paypalrestsdk", "paypal-rest-sdk", "@paypal/checkout-server-sdk"],
      ["square", "squareup"],
      ["react-native-fbsdk-next", "react-facebook-pixel", "facebook-business"],
      ["openai", "@langchain/openai", "langchain-openai", "@ai-sdk/openai"],
      ["anthropic", "@anthropic-ai/sdk", "@langchain/anthropic", "langchain-anthropic"],
    ];
    for (const paketler of AILELER) {
      const t = semaTara({ paketler }, SOZLUK);
      expect(t.isaretler, paketler[0]).toHaveLength(paketler.length); // hepsi sözlükte (test boşa geçmesin)
      expect(t.profil_katkisi, paketler.join(", ")).toEqual({ kisisel_veri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor" });
    }
    // ayrı satıcılar kesin kalır (sarmalayıcı kapsamı iki sağlayıcıyı birleştirmez)
    expect(semaTara({ paketler: ["@langchain/openai", "@langchain/anthropic"] }, SOZLUK).profil_katkisi).toEqual({ kisisel_veri: true, yurt_disi_aktarim: true });
  });

  describe("S2-M6: @ai-sdk kapsamındaki yardımcı paketler satıcı sayılmaz", () => {
    const k = (...paketler: string[]) => semaTara({ paketler }, SOZLUK).profil_katkisi;
    const BELIRSIZ = { kisisel_veri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor" };
    const KESIN = { kisisel_veri: true, yurt_disi_aktarim: true };
    // Hiçbir satıcıya bağlanmayan ya da satıcısı adından anlaşılmayan paketler. Son ikisi: sağlayıcı listesinde olmayan (yeni) bir ad da satıcı sayılmaz.
    const YARDIMCILAR = ["react", "vue", "svelte", "solid", "angular", "rsc", "ui-utils", "provider", "provider-utils", "openai-compatible", "open-responses", "mcp", "devtools", "codemod", "langchain", "llamaindex", "valibot", "test-server", "openai-yeni-ek", "henuz-bilinmeyen"].map((ad) => `@ai-sdk/${ad}`);
    const SAGLAYICILAR = ["openai", "anthropic", "google", "google-vertex", "azure", "amazon-bedrock", "mistral", "cohere", "groq", "xai", "deepseek", "togetherai", "fireworks", "cerebras", "perplexity", "replicate", "fal", "luma", "elevenlabs", "deepinfra", "deepgram", "assemblyai", "huggingface", "vercel", "gateway"].map((ad) => `@ai-sdk/${ad}`);

    test("yardimci_paket_ikinci_satici_degildir_ama_isareti_kaybolmaz", () => {
      expect(k("ai", "@ai-sdk/openai", "@ai-sdk/react")).toEqual(BELIRSIZ); // bulgunun senaryosu: tek satıcı (OpenAI)
      for (const y of YARDIMCILAR) {
        expect(k("@ai-sdk/openai", y), y).toEqual(BELIRSIZ);
        expect(k("stripe", y), y).toEqual(BELIRSIZ);
        expect(k("stripe", "@sentry/node", y), y).toEqual(KESIN); // iki gerçek satıcı varken yardımcı paket sonucu bozmaz
        expect(semaTara({ paketler: ["stripe", y] }, SOZLUK).isaretler[1], y).toEqual({ yer: `paket:${y}`, sinif: "yapay_zeka", ozel_nitelikli: false, guven: "orta", yurt_disi: true });
      }
    });

    test("yalniz_yardimci_paket_varsa_sonuc_belirsizdir: ne kesin olur ne de katkı kaybolur", () => {
      for (const y of YARDIMCILAR) expect(k(y), y).toEqual(BELIRSIZ);
      expect(k(...YARDIMCILAR)).toEqual(BELIRSIZ);
      expect(k("iyzipay", "@ai-sdk/react")).toEqual(BELIRSIZ); // yurt içi satıcı + yapay zekâ işareti
    });

    test("saglayici_paketi_satici_sayilir: başka bir satıcıyla birlikte kesindir", () => {
      for (const s of SAGLAYICILAR) {
        expect(k(s), s).toEqual(BELIRSIZ);
        expect(k(s, "stripe"), s).toEqual(KESIN);
      }
      expect(k("@ai-sdk/openai", "@ai-sdk/anthropic")).toEqual(KESIN);
      expect(k("@ai-sdk/openai", "@ai-sdk/azure")).toEqual(KESIN); // OpenAI ile Microsoft ayrı satıcıdır
      expect(k("@ai-sdk/xai", "@ai-sdk/deepseek")).toEqual(KESIN);
    });

    test("ayni_satici_iki_anahtarla_sayilmaz: sağlayıcı paketi ile aynı satıcının kendi paketi; aynı şirketin öbür markası", () => {
      const AILELER = [
        ["@ai-sdk/amazon-bedrock", "@aws-sdk/client-bedrock-runtime", "boto3"],
        ["@ai-sdk/mistral", "@mistralai/mistralai", "mistralai"],
        ["@ai-sdk/togetherai", "together-ai", "together"],
        ["@ai-sdk/azure", "@azure/openai"],
        ["@ai-sdk/google-vertex", "@ai-sdk/google", "@google-cloud/vertexai"],
        ["@ai-sdk/gateway", "@ai-sdk/vercel", "@vercel/blob"], // Vercel AI Gateway
        ["@ai-sdk/openai", "openai"],
        ["@ai-sdk/anthropic", "@anthropic-ai/sdk"],
        ["@ai-sdk/groq", "groq-sdk"],
        ["@ai-sdk/cohere", "cohere-ai"],
        ["@ai-sdk/replicate", "replicate"],
        ["@ai-sdk/elevenlabs", "elevenlabs"],
        ["@ai-sdk/deepgram", "@deepgram/sdk"],
        ["@ai-sdk/assemblyai", "assemblyai"],
        ["@ai-sdk/huggingface", "@huggingface/inference"],
        ["twilio", "@sendgrid/mail", "@segment/analytics-next", "analytics-node"], // Twilio SendGrid, Twilio Segment
        ["braintree", "braintree-web", "@paypal/checkout-server-sdk"], // Braintree bir PayPal hizmetidir
      ];
      for (const paketler of AILELER) {
        const t = semaTara({ paketler }, SOZLUK);
        expect(t.isaretler, paketler[0]).toHaveLength(paketler.length); // hepsi sözlükte (test boşa geçmesin)
        expect(t.profil_katkisi, paketler.join(", ")).toEqual(BELIRSIZ);
      }
    });
  });

  test("belirlenimci_ve_girdi_sirasinda", () => {
    const ddl = "CREATE TABLE b (tckn text); CREATE TABLE a (email text, iban text);";
    const ilk = tara(ddl, ["stripe", "@sentry/node"]);
    for (let i = 0; i < 20; i++) expect(tara(ddl, ["stripe", "@sentry/node"])).toEqual(ilk);
    expect(yerler(ilk)).toEqual(["b.tckn", "a.email", "a.iban", "paket:stripe", "paket:@sentry/node"]);
  });
});

describe("sema_tara: sözlük girdisi", () => {
  test("ozel_sozluk_ve_bozuk_desen", () => {
    const kendi: Siniflandirma = {
      sutunlar: [{ desen: "(^|_)gizli(_|$)", sinif: "kimlik", ozel_nitelikli: true, guven: "orta" }],
      paketler: [{ ad: "bizim-sdk", hizmet: "analitik", yurt_disi: false }],
    };
    const sonuc = semaTara({ sema: "CREATE TABLE a (gizli_alan text, email text)", paketler: ["bizim_sdk"] }, kendi);
    expect(sonuc.isaretler.map((i) => i.yer)).toEqual(["a.gizli_alan", "paket:bizim_sdk"]); // `_` ve `-` aynı sayılır
    expect(sonuc.profil_katkisi).toEqual({ kisisel_veri: true, ozel_nitelikli_veri: true });

    expect(() => semaTara({ sema: "CREATE TABLE a (x int)" }, { sutunlar: [{ desen: "(", sinif: "kimlik", ozel_nitelikli: false, guven: "orta" }], paketler: [] })).toThrow(
      /sutunlar\[0\]\.desen/,
    );
  });

  test("hiz_yolu_tek_tek_yurutmeyle_ayni_sonucu_verir", () => {
    // Sözlük birleşik desenlerle hızlandırılır (eleme süzgeci + (sınıf, özel, güven) grupları); geri başvuru içeren bir desen hız yolunu kapatır ve her deseni tek tek yürütür.
    // İki yol aynı çıktıyı vermelidir (inceleme N-6: hız yolu sonucu değiştirmemeli). Belirlenimci sahte-rastgele ad kümesi sözlüğün kendi sözcüklerinden kurulur.
    const yavas: Siniflandirma = { ...SOZLUK, sutunlar: [...SOZLUK.sutunlar, { desen: "(^|_)(zzqq)\\1(_|$)", sinif: "kimlik", ozel_nitelikli: false, guven: "orta" }] };
    const sozcukler = [...new Set(SOZLUK.sutunlar.flatMap((k) => k.desen.match(/[a-z][a-z0-9]+/g) ?? []))];
    const ekler = ["count", "sayisi", "adedi", "ratio", "policy", "group", "neutral", "list", "listesi", "id", "no", "adi", "data", "v2", "type", "tipi", "label", "template", "sablonu", "ilce", "status"];
    let tohum = 20261220;
    const rastgele = (): number => (tohum = (Math.imul(tohum, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const sec = <T>(a: T[]): T => a[Math.floor(rastgele() * a.length)]!;
    const adlar = Array.from({ length: 6000 }, () => {
      const parcalar = Array.from({ length: 1 + Math.floor(rastgele() * 4) }, () => (rastgele() < 0.25 ? sec(ekler) : sec(sozcukler)));
      if (rastgele() < 0.3) parcalar.push(sec(ekler));
      let ad = rastgele() < 0.2 ? parcalar.map((p) => p[0]!.toUpperCase() + p.slice(1)).join("") : parcalar.join("_");
      if (rastgele() < 0.2) ad += Math.floor(rastgele() * 30);
      if (rastgele() < 0.1) ad += "s";
      return { ad };
    });
    const girdi = { sema: [{ tablo: "t", sutunlar: adlar }] };
    const hizli = semaTara(girdi, SOZLUK);
    expect(hizli.isaretler.length).toBeGreaterThan(1000); // küme gerçekten eşleşme üretiyor (boş eşitlik olmasın)
    expect(semaTara(girdi, yavas)).toEqual(hizli);
  });
});
