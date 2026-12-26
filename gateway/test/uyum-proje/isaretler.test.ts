// Farktaki uyum işaretleri (`tools/uyum-proje/isaretler.mjs`): yeni sütun, yeni paket, yeni adres. Düz Node, ağ yok; örnekler uydurmadır.

import { describe, expect, test } from "vitest";

import { diffOku } from "../../../tools/uyum-proje/diff.mjs";
import { eksikNotlari, etkilenenAlanlar, etkilenenKayitlar, isaretleriBul, raporMetni } from "../../../tools/uyum-proje/isaretler.mjs";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { katalogSiniflandirmasi } from "../../src/uyum/sema";
import { uyumYasakSozBul } from "../yardimci/uyum-yasak-sozler";

const SOZLUK = katalogSiniflandirmasi(kurallarJson);

/** Her dosya bir parçadır; satırlar `+`, `-` ya da boşlukla başlar. */
const fark = (dosyalar: Record<string, string>, baslik = "", ilk = 1): string =>
  Object.entries(dosyalar)
    .map(([yol, govde]) => {
      const satirlar = govde.replace(/^\n/, "").replace(/\n$/, "").split("\n");
      const say = (d: string): number => satirlar.filter((s) => s[0] !== d).length;
      return `diff --git a/${yol} b/${yol}\n--- a/${yol}\n+++ b/${yol}\n@@ -${ilk},${say("+")} +${ilk},${say("-")} @@ ${baslik}\n${satirlar.join("\n")}\n`;
    })
    .join("");
const bul = (dosyalar: Record<string, string>, baslik?: string, ilk?: number) => isaretleriBul(diffOku(fark(dosyalar, baslik, ilk)), SOZLUK);
const hepsi = (d: string, metin: string): string => metin.replace(/^\n/, "").replace(/\n$/, "").replace(/^/gm, d);
const sutunlar = (d: Record<string, string>): string[] => bul(d).sutunlar.map((s) => `${s.tablo}.${s.sutun}`);
const konaklar = (yol: string, metin: string): string[] => bul({ [yol]: hepsi("+", metin) }).adresler.map((a) => a.konak);

describe("yeni sütun", () => {
  test("yeni_sutun_ve_sinifi", () => {
    const s = bul({ "db/2.sql": "+ALTER TABLE hasta\n+  ADD COLUMN tani_kodu text,\n+  ADD COLUMN boy_cm int;" });
    expect(s.sutunlar).toEqual([{ dosya: "db/2.sql", satir: 2, tablo: "hasta", sutun: "tani_kodu", siniflar: ["saglik"], ozelNitelikli: true, guven: "yuksek" }]);
    expect(s.okunan).toBe(1);
    expect(bul({ "a.sql": "+ALTER TABLE x ADD cocuk_saglik_raporu text;" }).sutunlar[0]!.siniflar.sort()).toEqual(["cocuk", "saglik"]);
  });

  test("yalniz_tasinan_sutun_yeni_degil", () => {
    // aynı tablo içinde sıra ve tür değişikliği
    expect(sutunlar({ "schema.prisma": " model Musteri {\n-  email String\n   ad String\n+  email String? @db.Text\n }" })).toEqual([]);
    // başka dosyaya
    expect(sutunlar({ "eski.sql": "-CREATE TABLE hasta (\n-  tckn text\n-);", "yeni.sql": "+CREATE TABLE hasta (\n+  tckn varchar(11)\n+);" })).toEqual([]);
    // başka tabloya, ve modelin adı değişince
    expect(sutunlar({ "schema.prisma": "-model Hasta {\n-  tckn String\n-  email String\n-}\n+model Danisan {\n+  tckn String\n+  email String\n+  iban String\n+}" })).toEqual(["Danisan.iban"]);
    expect(sutunlar({ "schema.prisma": "-model Hasta {\n+model Danisan {\n   tckn String\n   email String\n }" })).toEqual([]);
  });

  test("prisma_iliskisi_sutun_degil: model başka dosyada", () => {
    expect(sutunlar({ "prisma/hasta.prisma": " model Hasta {\n+  adres Adres?\n+  cinsiyet Cinsiyet?\n }", "prisma/adres.prisma": "+model Adres {\n+  hasta Hasta @relation(fields: [h], references: [id])\n+  h String\n+}", "prisma/tur.prisma": "+enum Cinsiyet {\n+  K\n+}" })).toEqual(["Hasta.cinsiyet"]);
  });

  test("tasinan_ad_yalniz_bir_yeni_sutunu_karsilar", () => {
    // büyük farkta bir yerde silinen `email`, bütün yeni tablolardaki `email`leri örtmemeli
    const s = sutunlar({ "a.sql": "-CREATE TABLE eski (\n-  email text\n-);\n+CREATE TABLE uye (\n+  email text\n+);\n+CREATE TABLE personel (\n+  email text\n+);" });
    expect(s).toEqual(["personel.email"]);
  });

  test("ayni_sutun_bir_kez: göç ve şema dosyası birlikte değişince", () => {
    expect(sutunlar({ "prisma/schema.prisma": " model Musteri {\n+  iban String?\n }", "prisma/migrations/2/migration.sql": '+ALTER TABLE "Musteri" ADD COLUMN "iban" TEXT;' })).toEqual(["Musteri.iban"]);
    // tablosu görünmeyen parça, tablosu bilinen aynı sütunla birleşir
    expect(sutunlar({ "db/schema.rb": '     t.string "ad"\n+    t.string "iban"', "db/migrate/1.rb": "+    add_column :musteriler, :iban, :string", "sema.sql": "   ad text,\n+  iban text,\n   boy int" })).toEqual(["musteriler.iban"]);
  });

  test("goc_ile_model_tek_ad_altinda_birlesir", () => {
    const model = (ek: string) => ` class Musteri(models.Model):\n+    telefon = models.CharField(max_length=20)\n     class Meta:\n${ek}`;
    const goc = '+        migrations.AddField(\n+            model_name="musteri",\n+            name="telefon",\n+            field=models.CharField(max_length=20),\n+        ),';
    // göçteki model adı, öbür dosyadaki db_table ile eşlenir; sıra önemsizdir
    expect(sutunlar({ "crm/migrations/0004.py": goc, "crm/models.py": model('         db_table = "musteriler"') })).toEqual(["musteriler.telefon"]);
    expect(sutunlar({ "crm/a_models.py": model('         db_table = "musteriler"'), "crm/migrations/0004.py": goc })).toEqual(["musteriler.telefon"]);
    // açık ad farkta yok: model adı, bir kez
    expect(sutunlar({ "crm/migrations/0004.py": goc, "crm/models.py": model("         ordering = ['id']") })).toEqual(["Musteri.telefon"]);
    // aynı adlı iki model ayrı uygulamalarda: göç kendi uygulamasının tablosunu alır
    const iki = { "crm/models.py": model('         db_table = "crm_musteriler"'), "stok/models.py": model('         db_table = "stok_musteriler"').replace("+    telefon", "     telefon"), "crm/migrations/0004.py": goc };
    expect(sutunlar(iki)).toEqual(["crm_musteriler.telefon"]);
    // göç ikisinin de uygulamasında değilse hangi tablo olduğu bilinmez: model adı yazılır
    expect(sutunlar({ "crm/models.py": iki["crm/models.py"].replace("+    telefon", "     telefon"), "stok/models.py": iki["stok/models.py"], "ortak/migrations/0009.py": goc })).toEqual(["musteri.telefon"]);
    // Alembic ve SQL göçü, açık adlı modelle
    expect(sutunlar({ "alembic/versions/a.py": '+    op.add_column("musteriler", sa.Column("tel_no", sa.String()))', "crm/db.py": ' class Musteri(Base):\n     __tablename__ = "musteriler"\n+    telefon = Column("tel_no", String(20))' })).toEqual(["musteriler.tel_no"]);
  });

  test("acik_ad_ayni_dosyanin_baska_parcasindan_okunur", () => {
    const parca = (bas: string, satirlar: string) => {
      const s = satirlar.split("\n");
      const say = (d: string): number => s.filter((x) => x[0] !== d).length;
      return `@@ -${bas.split("|")[0]},${say("+")} +${bas.split("|")[0]},${say("-")} @@ ${bas.split("|")[1]}\n${satirlar}\n`;
    };
    const ilk = parca("1|", ' @Entity("musteriler")\n export class Musteri {\n+  @Column({ name: "e_posta" })\n+  eposta: string;');
    const ikinci = parca("40|export class Musteri {", '   @Column()\n   ad: string;\n+  @Column()\n+  telefon: string;');
    const s = isaretleriBul(diffOku(`diff --git a/m.entity.ts b/m.entity.ts\n--- a/m.entity.ts\n+++ b/m.entity.ts\n${ilk}${ikinci}`), SOZLUK);
    expect(s.sutunlar.map((x) => `${x.tablo}.${x.sutun}`)).toEqual(["musteriler.e_posta", "musteriler.telefon"]);
  });

  test("model_adi_ile_gocteki_tablo_ayni_sutunu_iki_kez_yazmaz", () => {
    const varlik = " export class Musteri {\n+  @Column()\n+  telefon: string;";
    expect(sutunlar({ "src/m.entity.ts": varlik, "db/1.sql": "+ALTER TABLE musteriler ADD COLUMN telefon text;" })).toEqual(["musteriler.telefon"]);
    expect(sutunlar({ "db/1.sql": "+ALTER TABLE crm_musteri ADD COLUMN telefon text;", "src/m.entity.ts": varlik })).toEqual(["crm_musteri.telefon"]);
    // başka tablo: ikisi de yazar
    expect(sutunlar({ "src/m.entity.ts": varlik, "db/1.sql": "+ALTER TABLE musteri_yakinlari ADD COLUMN telefon text;" })).toEqual(["Musteri.telefon", "musteri_yakinlari.telefon"]);
  });

  test("kisisel_olmayan_sutun_listede_yok", () => {
    expect(sutunlar({ "a.sql": "+CREATE TABLE urun (\n+  id int,\n+  fiyat numeric(10,2),\n+  stok_adedi int,\n+  email_count int\n+);" })).toEqual([]);
  });

  test("test_ve_belge_dosyasi_taranmaz_ama_adiyla_yazar", () => {
    const s = bul({ "tests/sema.sql": "+CREATE TABLE x (tckn text);", "README.md": "+CREATE TABLE x (tckn text);\n+https://api.ornek-sms.com", "src/a.ts": "+const a = 1;" });
    expect([s.sutunlar, s.adresler, s.okunan]).toEqual([[], [], 1]);
    expect(s.okunamayan).toEqual(["tests/sema.sql", "README.md"]);
  });
});

describe("yeni paket", () => {
  test("yeni_paket_sozlukten_taninir", () => {
    const s = bul({ "package.json": ' {\n   "dependencies": {\n+    "posthog-js": "^1.0.0",\n+    "@sentry/react": "^8.0.0",\n+    "ornek-arac": "^1.0.0",\n     "next": "15.0.0"\n   }\n }' });
    expect(s.paketler).toEqual([
      { dosya: "package.json", satir: 3, paket: "posthog-js", hizmet: "analitik", yurtDisi: true, dogrulanmadi: false },
      { dosya: "package.json", satir: 4, paket: "@sentry/react", hizmet: "hata_izleme", yurtDisi: true, dogrulanmadi: false },
    ]);
    expect(s.taninmayanPaketler).toEqual(["ornek-arac"]);
  });

  test("surumu_degisen_ve_tasinan_paket_yeni_degil", () => {
    expect(bul({ "package.json": ' {\n   "dependencies": {\n-    "stripe": "^15.0.0"\n+    "stripe": "^16.0.0"\n   }\n }' }).paketler).toEqual([]);
    const s = bul({ "requirements.txt": "-sentry_sdk==1.0\n-httpx==0.27", "pyproject.toml": '+[project]\n+dependencies = [\n+  "sentry-sdk>=2",\n+  "httpx",\n+]' });
    expect([s.paketler, s.taninmayanPaketler]).toEqual([[], []]);
  });

  test("kilit_dosyasi_ve_paket_adresi_isaret_vermez", () => {
    const s = bul({
      "package-lock.json": '+    "node_modules/twilio": {\n+      "resolved": "https://registry.ornek-depo.com/twilio.tgz"\n+    }',
      "package.json": '+{\n+  "name": "x",\n+  "homepage": "https://www.ornek-klinik.com",\n+  "repository": "https://git.ornek-depo.com/x"\n+}',
      "requirements.txt": "+--index-url https://paket.ornek-depo.com/simple",
    });
    expect([s.paketler, s.adresler]).toEqual([[], []]);
  });
});

describe("yeni adres", () => {
  test.each([
    ["istek", "src/sms.ts", 'await fetch("https://api.ornek-sms.com/v1/gonder", { method: "POST" });', ["api.ornek-sms.com"]],
    ["büyük harf, bağlantı noktası, kullanıcı bilgisi", ".env.example", "SENTRY_DSN=https://abc123@O1.Hata.Ornek-Izleme.com:8443/12", ["o1.hata.ornek-izleme.com"]],
    ["betik etiketi", "public/index.html", '<script async src="https://cdn.ornek-olcum.com/a.js"></script>', ["cdn.ornek-olcum.com"]],
    ["şemasız betik etiketi", "public/index.html", '<script src="//cdn.ornek-olcum.com/a.js"></script>', ["cdn.ornek-olcum.com"]],
    ["yazı tipi", "public/index.html", '<link rel="stylesheet" href="https://yazi.ornek-font.com/css2">', ["yazi.ornek-font.com"]],
    ["biçem", "src/a.css", '@import url("https://yazi.ornek-font.com/css2");', ["yazi.ornek-font.com"]],
    ["websocket", "src/a.ts", "const ws = new WebSocket(`wss://canli.ornek-sohbet.com/${oda}`);", ["canli.ornek-sohbet.com"]],
    ["veritabanı", ".env", "DATABASE_URL=postgresql+psycopg://kul:par@db.ornek-bulut.com:5432/x", ["db.ornek-bulut.com"]],
    ["şemasız ana makine", ".env.example", "SMTP_HOST=smtp.ornek-posta.com", ["smtp.ornek-posta.com"]],
    ["şemasız ana makine, kod", "src/posta.ts", 'const t = createTransport({ host: "smtp.ornek-posta.com", port: 587 });', ["smtp.ornek-posta.com"]],
    ["şablonlu alt alan", "src/a.ts", "const u = `https://${bolge}.api.ornek-depo.com/${ad}`;", ["api.ornek-depo.com"]],
    ["ardından şablon", "src/a.ts", "get(`https://api.ornek-depo.com${yol}`)", ["api.ornek-depo.com"]],
    ["içerik güvenlik ilkesi", "next.config.js", "\"connect-src 'self' https://*.ornek-olcum.com\"", ["ornek-olcum.com"]],
    ["python", "app/a.py", "    r = requests.post('https://api.ornek-sms.com/x')  # bkz. https://belge.ornek-sms.com", ["api.ornek-sms.com"]],
    ["yaml", "config/app.yml", "sms:\n  url: https://api.ornek-sms.com", ["api.ornek-sms.com"]],
    ["ters bölülü JSON", "config/a.json", '{ "uc": "https:\\/\\/api.ornek-sms.com\\/v1" }', ["api.ornek-sms.com"]],
    ["genel IP", "src/a.ts", 'fetch("http://203.0.113.10:8080/x")', ["203.0.113.10"]],
    ["görsel", "src/a.tsx", '<img src="https://gorsel.ornek-depo.com/a.png" />', ["gorsel.ornek-depo.com"]],
    ["dockerfile ortamı", "Dockerfile", "RUN curl -fsSL https://kur.ornek-arac.com | sh\nENV SMS_URL=https://api.ornek-sms.com", ["api.ornek-sms.com"]],
    ["aynı konak bir kez", "src/a.ts", 'a("https://api.ornek-sms.com/1");\nb("https://api.ornek-sms.com/2");', ["api.ornek-sms.com"]],
    ["tek satırlık html, kurallı adresin yanında", "a.html", '<link rel="canonical" href="https://www.ornek-klinik.com/"><script src="https://cdn.ornek-olcum.com/a.js"></script>', ["cdn.ornek-olcum.com"]],
    ["çok satırlı biçem bağlantısı", "a.tsx", '<link\n  rel="stylesheet"\n  href="https://yazi.ornek-font.com/css2"\n/>', ["yazi.ornek-font.com"]],
    ["jdbc", "a.properties", "spring.datasource.url=jdbc:postgresql://db.ornek-bulut.com:5432/x", ["db.ornek-bulut.com"]],
    ["veritabanı işlevindeki istek", "a.sql", "SELECT net.http_post(\n  'https://api.ornek-sms.com/x'", ["api.ornek-sms.com"]],
    ["kesme işareti yorum başlatmaz", "src/a.tsx", "<p>Türkiye'den</p>; gonder('https://api.ornek-sms.com/x')", ["api.ornek-sms.com"]],
  ])("adres_bulunur: %s", (_ad, yol, metin, beklenen) => {
    expect(konaklar(yol, metin)).toEqual(beklenen);
  });

  test.each([
    ["localhost", 'fetch("http://localhost:3000"); fetch("http://127.0.0.1"); fetch("http://[::1]:80")'],
    ["özel IP", 'a("http://10.0.0.5"); b("http://192.168.1.4:80"); c("http://172.16.0.1"); d("http://169.254.169.254"); e("http://0.0.0.0")'],
    ["example.*", 'a("https://example.com"); b("https://api.example.org/x"); c("https://www.example.com.tr"); d("https://x.example")'],
    ["ayrılmış uzantı", 'a("https://api.klinik.test"); b("http://x.invalid"); c("http://yazici.local"); d("http://api.internal")'],
    ["ad alanı", 'const a = "http://www.w3.org/2000/svg"; const b = "https://schema.org/Person";'],
    ["konteyner adı", 'a("http://api:8080"); b("redis://redis:6379");'],
    ["yalnız şablon", 'a(`https://${konak}/x`); b("https://" + konak); c("https://%s/x");'],
    ["yer tutucu", 'a("https://your-domain.com/x"); b("https://alanadiniz.com");'],
  ])("ornek_adres_atilir: %s", (_ad, metin) => {
    expect(konaklar("src/a.ts", metin)).toEqual([]);
  });

  test.each([
    ["satır yorumu", "src/a.ts", "// bkz. https://belge.ornek-sms.com\nconst a = 1; // https://belge.ornek-sms.com"],
    ["blok yorum", "src/a.ts", "/**\n * @see https://belge.ornek-sms.com\n */\n/* https://belge.ornek-sms.com */"],
    ["python yorumu ve belge dizesi", "a.py", '# https://belge.ornek-sms.com\ndef f():\n    """Bkz. https://belge.ornek-sms.com"""\n    return 1'],
    ["html yorumu", "a.html", "<!-- https://belge.ornek-sms.com -->"],
    ["yaml yorumu", "a.yml", "# https://belge.ornek-sms.com\na: 1"],
    ["kapalı env satırı", ".env.example", "# SMS_URL=https://api.ornek-sms.com"],
    ["tıklanan bağlantı", "src/a.tsx", '<a href="https://www.ornek-sosyal.com/klinik">Bizi izleyin</a>'],
    ["çok satırlı bağlantı", "src/a.tsx", '<Link\n  className="x"\n  href="https://www.ornek-sosyal.com/klinik"\n>'],
    ["bağlantı listesi", "src/a.ts", 'const b = [{ ad: "Sosyal", href: "https://www.ornek-sosyal.com/klinik" }];'],
    ["şema adresi", "a.json", '{ "$schema": "https://sema.ornek-arac.com/s.json" }'],
    ["xml ad alanı", "a.xml", '<x xmlns:a="http://schemas.ornek-arac.com/a">'],
    ["svg", "logo.svg", '<svg xmlns:x="http://ns.ornek-cizim.com/x"><metadata>http://ns.ornek-cizim.com</metadata></svg>'],
    ["projenin kendi adresi", ".env.example", "NEXT_PUBLIC_SITE_URL=https://www.ornek-klinik.com\nAPP_URL=https://app.ornek-klinik.com"],
    ["kurallı adres", "a.html", '<link rel="canonical" href="https://www.ornek-klinik.com/">\n<meta property="og:url" content="https://www.ornek-klinik.com/">'],
    ["çok satırlı kurallı adres", "a.tsx", '<link\n  rel="canonical"\n  href="https://www.ornek-klinik.com/"\n/>\n<meta\n  property="og:image"\n  content="https://www.ornek-klinik.com/a.png"\n/>'],
    ["örnek yazı", "a.tsx", '<Input placeholder="https://www.ornek-siteniz-buraya.com" />'],
    ["kabul edilen kaynak", "a.ts", 'app.use(cors({ origin: "https://panel.ornek-klinik.com" }));\nconst kaynaklar = { origins: ["https://panel.ornek-klinik.com"] };'],
    ["SQL tablo verisi", "tohum.sql", "INSERT INTO klinik (site) VALUES ('https://www.ornek-klinik.com');"],
    ["çeviri dosyası", "locales/tr.json", '{ "yardim": "Ayrıntı: https://yardim.ornek-klinik.com" }'],
    ["iletideki belge bağlantısı", "src/a.ts", 'throw new Error("Anahtar yok. Bkz. https://belge.ornek-sms.com/anahtar");'],
    ["cümle içindeki adres", "src/a.ts", "const m = `Please file an issue at https://belge.ornek-sms.com`;\nconst n = 'Ayarları şu adresten https://panel.ornek-sms.com yapın';"],
    ["düzenli ifade", "src/a.ts", "const r = /^https:\\/\\/api\\.ornek-sms\\.com/;"],
    ["kod değişkeni", "src/a.ts", "const host = config.host; const url = ayar.url;"],
    ["iş akışı", ".github/workflows/ci.yml", "run: curl https://kur.ornek-arac.com"],
  ])("veri_gonderilmeyen_adres_isaret_vermez: %s", (_ad, yol, metin) => {
    expect(konaklar(yol, metin)).toEqual([]);
  });

  test("bilinen_konak_yeni_degil: bağlamda, silinende ya da taşınmışsa", () => {
    expect(bul({ "a.ts": ' a("https://api.ornek-sms.com/1");\n+b("https://api.ornek-sms.com/2");' }).adresler).toEqual([]);
    expect(bul({ "a.ts": '-a("https://api.ornek-sms.com/v1");\n+a("https://api.ornek-sms.com/v2");' }).adresler).toEqual([]);
    expect(bul({ "a.ts": '-a("https://api.ornek-sms.com/v1");', "b.ts": '+a("https://api.ornek-sms.com/v1");' }).adresler).toEqual([]);
    // yorumda duran adres kullanılıyor sayılmaz: yorum açılınca yenidir
    expect(bul({ "a.ts": '-// a("https://api.ornek-sms.com/v1");\n+a("https://api.ornek-sms.com/v1");' }).adresler).toEqual([{ dosya: "a.ts", satir: 1, konak: "api.ornek-sms.com" }]);
  });

  // Kodlanmamış parola (`/`, `?`, `#`, `@` taşıyan) adresi böler: parolanın ya da kullanıcı adının parçası konak sanılmamalı
  test.each([
    ["parolada @ ve /", "postgres://app:GIZLI@gizli.parola/2024@db.ornek-iki.com/x", "db.ornek-iki.com"],
    ["noktalı kullanıcı adı, parolada /", "postgres://gizli.kisi:12345/7@db.ornek-uc.com/x", "db.ornek-uc.com"],
    ["kullanıcı adı yok", "redis://:gizli.token/x@cache.ornek-dort.com", "cache.ornek-dort.com"],
    ["parolada ?", "mysql://root:abc?gizli.parola@db.ornek-bes.com/x", "db.ornek-bes.com"],
    ["parolada #", "postgres://app:abc#gizli.parola@db.ornek-alti.com:5432/x", "db.ornek-alti.com"],
    ["web adresinde parola", "https://kul:pa/gizli.parola@api.ornek-yedi.com/x", "api.ornek-yedi.com"],
    ["yerel konak", "postgres://app:GIZLI@gizli.parola/2024@localhost:5432/x", null],
  ])("kodlanmamis_parola_konak_sanilmaz: %s", (_ad, adres, beklenen) => {
    for (const [yol, satir] of [[".env.example", `DATABASE_URL=${adres}`], ["src/db.ts", `baglan("${adres}");`], ["src/b.ts", `// ${adres}`]] as const) {
      const s = bul({ [yol]: `+${satir}` });
      const gorulen = [...s.adresler.map((a) => a.konak), ...s.sayilmayanKonaklar];
      expect([gorulen, s.okunamayanAdresler]).toEqual([beklenen === null ? [] : [beklenen], []]);
      expect(`${JSON.stringify(s)}${raporMetni(s, [])}`).not.toMatch(/gizli/i);
    }
  });

  test.each([
    ["web adresinde iki @", "https://app:GIZLI@gizli.parola/2024@api.ornek-iki.com/x"],
    ["sorguda @", "postgres://kul:par@gizli.db.ornek.net/x?secenek=a@gizli.org"],
    ["kapı mı parola mı", "https://gizli.kisi:12345/7@api.ornek-uc.com/x"],
    ["yalnız kullanıcı adı", "postgres://gizli.token/x@db.ornek-dort.com/x"],
  ])("konagi_secilemeyen_adres_adsiz_soylenir: %s", (_ad, adres) => {
    const s = bul({ ".env.example": `+A=1\n+DATABASE_URL=${adres}` });
    expect([s.adresler, s.sayilmayanKonaklar, s.okunamayanAdresler]).toEqual([[], [], [{ dosya: ".env.example", satir: 2 }]]);
    const metin = raporMetni(s, []);
    expect(metin).toMatch(/^Okunamayan adres 1: \.env\.example:2\./m);
    expect(`${JSON.stringify(s)}${metin}`).not.toMatch(/gizli|ornek-/i);
  });

  test("konagi_secilemeyen_adres_yorumda_ve_taninmayan_turde_de_soylenir", () => {
    const belirsiz = "kul:par@gizli.dizin.ornek-iki.com/x?secenek=a@gizli.org";
    const s = bul({ "src/a.ts": `+// eski: https://${belirsiz}\n+a();\n+baglan("ldaps://${belirsiz}");\n+baglan("clickhouse://${belirsiz}"); // https://${belirsiz}`, "src/F.tsx": `+<a href="https://${belirsiz}">x</a>`, "locales/tr.json": `+"a": "https://${belirsiz}"` });
    expect([s.adresler, s.sayilmayanKonaklar]).toEqual([[], []]);
    // kaçışlı yazılmış adres de (`https:\/\/…`)
    expect(bul({ "a.php": `+$x = "https:\\/\\/${belirsiz}";` }).okunamayanAdresler).toEqual([{ dosya: "a.php", satir: 1 }]);
    // aynı satır bir kez yazar
    expect(s.okunamayanAdresler.map((a) => `${a.dosya}:${a.satir}`)).toEqual(["src/a.ts:1", "src/a.ts:3", "src/a.ts:4", "src/F.tsx:1", "locales/tr.json:1"]);
    expect(`${JSON.stringify(s)}${raporMetni(s, [])}${eksikNotlari(s).join()}`).not.toMatch(/gizli|ornek-/i);
    // silinen ve yerinde duran satır yeni değildir
    expect(bul({ "src/a.ts": `-// https://${belirsiz}\n // https://${belirsiz}\n+a();` }).okunamayanAdresler).toEqual([]);
  });

  test("yolundaki_at_isareti_konagi_belirsiz_yapmaz", () => {
    const s = (adres: string) => bul({ "a.ts": `+yukle(\`${adres}\`);` });
    for (const adres of ["https://cdn.ornek-cdn.com/npm/@kapsam/paket@1.2.3/x.js", "https://cdn.ornek-cdn.com/logo@2x.png", "https://cdn.ornek-cdn.com/u/@kisi", "https://anahtar@cdn.ornek-cdn.com/12", "https://cdn.ornek-cdn.com:8443/@kapsam/x", "https://cdn.ornek-cdn.com:${kapi}/@kapsam/x"]) {
      expect([adres, s(adres).adresler.map((a) => a.konak), s(adres).okunamayanAdresler]).toEqual([adres, ["cdn.ornek-cdn.com"], []]);
    }
  });

  test("taninmayan_semali_konak_sayilmayanlarda_soylenir", () => {
    for (const sema of ["libsql", "neo4j+s", "clickhouse", "ldaps", "imaps", "file"]) {
      const s = bul({ "src/a.ts": `+baglan("${sema}://veri.ornek-bulut.com:1234/x");` });
      expect([sema, s.adresler, s.sayilmayanKonaklar]).toEqual([sema, [], ["veri.ornek-bulut.com"]]);
    }
  });

  test("ayar_dosyasinda_HOST_anahtari_yeterli_belirtidir", () => {
    expect(konaklar(".env.example", "SMTP_HOST=smtp.ornek-posta.ru")).toEqual(["smtp.ornek-posta.ru"]);
    expect(konaklar("config/app.yml", "posta:\n  mail_host: mail.ornek-posta.xyz\n  host: 'yedek.ornek-posta.xyz'")).toEqual(["mail.ornek-posta.xyz", "yedek.ornek-posta.xyz"]);
    // iki parçalı ve uzantısı bilinmeyen ad bir servis adı olabilir (`veri.uretim`); kodda dizeye yazılan ad da: ikisi de söylenir
    // uzantısı bilinmeyen adresin anahtarı HOST değilse de öyledir
    const sayilmayan = [
      [".env.example", "DB_HOST=veri.uretim"],
      ["src/a.ts", 'const t = kur({ host: "veri.uretim.ornek" });'],
      [".env.example", "SERVIS_URL=veri.ornek-bulut.xyz"],
      ["src/a.ts", 'const t = kur({ endpoint: "veri.ornek-bulut.xyz" });'],
    ] as const;
    for (const [yol, metin] of sayilmayan) {
      const s = bul({ [yol]: `+${metin}` });
      expect([metin, s.adresler, s.sayilmayanKonaklar.length]).toEqual([metin, [], 1]);
    }
    // küme içi servis, adres olmayan anahtar, projenin kendi adresi
    for (const metin of ["REDIS_HOST=redis.varsayilan.svc", "BASLIK_ANAHTARI=ortak.site.baslik", "SITE_HOST=www.ornek-klinik.xyz"]) {
      const s = bul({ ".env.example": `+${metin}` });
      expect([metin, s.adresler]).toEqual([metin, []]);
    }
  });

  test("adresten_onceki_uc_yuz_harfe_bakilir", () => {
    // istek işlevi adresten 200 harf önce
    expect(konaklar("a.sql", `SELECT net.http_post('${"x".repeat(200)}', 'https://api.ornek-sms.com/x');`)).toEqual(["api.ornek-sms.com"]);
  });

  test("yorumun_ortasinda_baslayan_parca", () => {
    expect(bul({ "a.ts": "  * eski satır\n+ * https://belge.ornek-sms.com\n  */\n+x('https://api.ornek-sms.com');" }).adresler.map((a) => a.konak)).toEqual(["api.ornek-sms.com"]);
    expect(bul({ "a.html": " açıklama\n+https://belge.ornek-sms.com\n -->" }).adresler).toEqual([]);
  });
});

describe("sessiz atlama yok: taranmayan her şey adıyla söylenir", () => {
  const BASLIK = "// Code generated by arac. DO NOT EDIT.";
  const nedeni = (s: ReturnType<typeof bul>, dosya: string): string | undefined => s.nedenler.find((n) => n.dosya === dosya)?.neden;

  test("uretilmis_basligi_eklenen_dosyada_tarama_durmaz", () => {
    // var olan dosyaya hem başlık hem adres ekleyen değişiklik
    const s = bul({ "src/Form.tsx": `+${BASLIK}\n import x from "x";\n+fetch("https://api.ornek-sms.com");` });
    expect(s.adresler.map((a) => a.konak)).toEqual(["api.ornek-sms.com"]);
    expect([s.okunan, s.okunamayan]).toEqual([1, []]);
  });

  test("uretilmis_basligi_yalniz_adresi_atlatir_ve_soyler", () => {
    // başlık değişiklikten önce de var: adres atlanır ve söylenir, sütun atlanmaz
    const s = bul({ "src/istemci.tsx": ` ${BASLIK}\n+fetch("https://api.ornek-sms.com");\n+db.exec("ALTER TABLE hasta ADD COLUMN tckn text");` });
    expect([s.adresler, s.sutunlar.map((x) => x.sutun)]).toEqual([[], ["tckn"]]);
    expect([s.okunan, s.okunamayan]).toEqual([0, ["src/istemci.tsx"]]);
    expect(nedeni(s, "src/istemci.tsx")).toBe("üretilmiş dosya, başlığına göre adresleri atlandı");
    expect(raporMetni(s, [])).toMatch(/^Okunan 0 dosya; okunamayan 1: src\/istemci\.tsx \(üretilmiş dosya, başlığına göre adresleri atlandı\)\./m);
    // atlanan adres yoksa dosya okunmuştur
    expect(bul({ "src/istemci.tsx": ` ${BASLIK}\n+const a = 1;` }).okunan).toBe(1);
  });

  test("butunuyle_yeni_uretilmis_dosyanin_sutunlari_taranir", () => {
    const s = isaretleriBul(diffOku("diff --git a/db/1.sql b/db/1.sql\nnew file mode 100644\n--- /dev/null\n+++ b/db/1.sql\n@@ -0,0 +1,3 @@\n+-- Code generated by arac. DO NOT EDIT.\n+ALTER TABLE hasta ADD tckn text;\n+SELECT net.http_post(url := 'https://api.ornek-sms.com');\n"), SOZLUK);
    expect(s.sutunlar.map((x) => x.sutun)).toEqual(["tckn"]);
    expect([s.adresler, s.okunamayan]).toEqual([[], ["db/1.sql"]]);
  });

  test("her_dosya_ya_okunan_ya_okunamayandir", () => {
    const metin = `${fark({ "src/a.ts": "+const a = 1;", "package-lock.json": '+"x": 1', "README.md": "+x", "a.test.ts": "+x", "dist/a.js": "+x", "x.dbml": "+Table a" })}diff --git a/tablo.png b/tablo.png\nBinary files a/tablo.png and b/tablo.png differ\n`;
    const diff = diffOku(metin);
    const s = isaretleriBul(diff, SOZLUK);
    expect(s.okunan + s.okunamayan.length).toBe(diff.dosyalar.length);
    expect(s.nedenler).toEqual([
      { dosya: "package-lock.json", neden: "kilit dosyası", turuGeregi: true },
      { dosya: "README.md", neden: "belge", turuGeregi: true },
      { dosya: "a.test.ts", neden: "test", turuGeregi: true },
      { dosya: "dist/a.js", neden: "üretilmiş dosya", turuGeregi: true },
      { dosya: "x.dbml", neden: "okunmayan biçim", turuGeregi: false },
      { dosya: "tablo.png", neden: "ikili", turuGeregi: false },
    ]);
  });

  test("taranan_dosya_taranmayan_yola_tasininca_soylenir", () => {
    const tasi = (eski: string, yeni: string, ek = ""): string => `diff --git a/${eski} b/${yeni}\nsimilarity index 90%\nrename from ${eski}\nrename to ${yeni}\n${ek}`;
    const s = isaretleriBul(diffOku(tasi("src/Form.tsx", "tests/Form.tsx") + tasi("tests/b.ts", "src/b.ts") + tasi("src/c.ts", "src/d.ts") + tasi("tests/e.ts", "tests/f.ts")), SOZLUK);
    expect([s.okunan, s.okunamayan]).toEqual([1, ["tests/Form.tsx", "src/b.ts", "tests/f.ts"]]);
    expect([nedeni(s, "tests/Form.tsx"), nedeni(s, "src/b.ts")]).toEqual(Array(2).fill("taşındı; bütün içeriği farkta görünmüyor"));
    // görünen satırlar yine taranır
    const satirli = tasi("src/Form.tsx", "tests/Form.tsx", `--- a/src/Form.tsx\n+++ b/tests/Form.tsx\n@@ -0,0 +1 @@\n+fetch("https://api.ornek-sms.com");\n`);
    expect(isaretleriBul(diffOku(satirli), SOZLUK).adresler).toHaveLength(1);
    const kopya = isaretleriBul(diffOku("diff --git a/src/a.ts b/src/b.ts\nsimilarity index 100%\ncopy from src/a.ts\ncopy to src/b.ts\n"), SOZLUK);
    expect(kopya.nedenler).toEqual([{ dosya: "src/b.ts", neden: "kopyalandı; bütün içeriği farkta görünmüyor", turuGeregi: false }]);
  });

  test("turu_degisen_dosya_soylenir: içeriği görünmeden okunur hâle gelir", () => {
    const tasi = (eski: string, yeni: string): string => `diff --git a/${eski} b/${yeni}\nsimilarity index 100%\nrename from ${eski}\nrename to ${yeni}\n`;
    const s = isaretleriBul(diffOku(tasi("db/1.sql.kapali", "db/1.sql") + tasi("src/a.js", "src/a.ts") + tasi("src/b.sql", "src/c.sql") + tasi("db/2.sql", "db/2.sql.kapali") + tasi("paket.json", "package.json")), SOZLUK);
    expect(s.nedenler).toEqual(["db/1.sql", "package.json"].map((dosya) => ({ dosya, neden: "türü değişti; bütün içeriği farkta görünmüyor", turuGeregi: false })));
    expect(s.okunan).toBe(3);
  });

  test("bozuk_harfli_dosya_soylenir", () => {
    // cp1254 ile yazılmış dosya UTF-8 diye okunmuş: Türkçe ad tanınmaz
    const s = bul({ "a.html": "-<p>A\ufffd\ufffdklama</p>", "b.html": " bozuk \ufffd bağlam\n+<p>x</p>" });
    expect(s.nedenler).toEqual([{ dosya: "a.html", neden: "bozuk harf var, UTF-8 olmayabilir", turuGeregi: false }]);
  });

  test("silinen_satir_da_uzunsa_soylenir", () => {
    const s = bul({ "a.tsx": `-${"x".repeat(5001)}\n+const a = 1;`, "b.tsx": `-${"x".repeat(5000)}` });
    expect(s.nedenler).toEqual([{ dosya: "a.tsx", neden: "çok uzun satır", turuGeregi: false }]);
    // paket listesinde de: package.json tek satır olabilir, o okunur
    const p = bul({ "requirements.txt": `+${"a".repeat(5001)}`, "package.json": `+{"dependencies":{${Array.from({ length: 400 }, (_, i) => `"ornek-paket-${i}":"^1.0.0"`).join(",")}}}` });
    expect([p.okunamayan, p.taninmayanPaketler.length]).toEqual([["requirements.txt"], 400]);
  });

  test("bozuk_parca_soylenir", () => {
    // sayılar gerçekte olduğundan küçük: kalan satırlar okunmaz
    const eksik = "diff --git a/a.sql b/a.sql\n--- a/a.sql\n+++ b/a.sql\n@@ -1 +1,2 @@\n a\n+b\n+ALTER TABLE hasta ADD tckn text;\n";
    // ya da büyük: fark yarıda kesilmiş
    const yarim = "diff --git a/b.sql b/b.sql\n--- a/b.sql\n+++ b/b.sql\n@@ -1 +1,9 @@\n a\n+b\n";
    const s = isaretleriBul(diffOku(eksik + yarim), SOZLUK);
    expect(s.nedenler).toEqual([{ dosya: "a.sql", neden: "fark bozuk ya da yarım", turuGeregi: false }, { dosya: "b.sql", neden: "fark bozuk ya da yarım", turuGeregi: false }]);
  });

  test("sayilmayan_adresler_adiyla_yazar", () => {
    const s = bul({ "src/a.ts": "+// https://belge.ornek-sms.com\n+fetch('https://api.ornek-sms.com'); // https://api.ornek-sms.com", "src/b.tsx": '+<a href="https://www.ornek-sosyal.com">x</a>', "locales/tr.json": '+"a": "https://yardim.ornek-klinik.com"', "src/c.ts": '+a("http://localhost:3000"); b("http://www.w3.org/2000/svg")' });
    expect(s.sayilmayanKonaklar).toEqual(["belge.ornek-sms.com", "www.ornek-sosyal.com", "yardim.ornek-klinik.com"]);
    expect(raporMetni(s, [])).toMatch(/^Sayılmayan adres 3 \(.*yorum.*\): belge\.ornek-sms\.com, www\.ornek-sosyal\.com, yardim\.ornek-klinik\.com\.$/m);
  });

  test("geri_alma_bolumundeki_sutun_soylenir", () => {
    const s = bul({ "db/1.sql": "+-- +goose Up\n+ALTER TABLE hasta ADD boy int;\n+-- +goose Down\n+ALTER TABLE hasta ADD tckn text;", "db/2.sql": "+-- +goose Up\n+ALTER TABLE hasta ADD iban text;\n+-- +goose Down\n+ALTER TABLE hasta DROP iban;" });
    expect([s.sutunlar.map((x) => x.sutun), s.geriAlmaSutunlari]).toEqual([["iban"], ["hasta.tckn"]]);
    expect(raporMetni(s, [])).toMatch(/^Geri alma bölümünde kaldığı için sayılmayan sütun 1: hasta\.tckn\.$/m);
  });

  test("mesaj_dizinindeki_kod_ceviri_sayilmaz", () => {
    expect(konaklar("src/messages/gonder.ts", 'fetch("https://api.ornek-sms.com")')).toEqual(["api.ornek-sms.com"]);
    expect(konaklar("messages/tr.json", '{ "a": "https://api.ornek-sms.com" }')).toEqual([]);
  });
});

describe("okunamayanlar", () => {
  test("okunamayan_dosya_adiyla_yazar", () => {
    const metin = `${fark({ "raporlar.dbml": "+Table hasta {\n+  tckn varchar", "src/a.ts": "+const a = 1;", "public/tek.js": `+${"a".repeat(6000)}https://api.ornek-sms.com` })}diff --git a/tablo.png b/tablo.png\nBinary files a/tablo.png and b/tablo.png differ\n`;
    const s = isaretleriBul(diffOku(metin), SOZLUK);
    expect(s.okunamayan).toEqual(["raporlar.dbml", "public/tek.js", "tablo.png"]);
    expect(s.okunan).toBe(1);
  });

  test("kesilen_farkta_okunmayan_dosya_da_yazar", () => {
    const s = isaretleriBul({ ...diffOku(fark({ "a.ts": "+const a = 1;", "b.ts": "+const b = 1;" })), kesildi: true, okunmayan: ["b.ts", "c.ts", "uv.lock"] }, SOZLUK);
    expect([s.okunan, s.okunamayan, s.kesildi]).toEqual([1, ["b.ts", "c.ts", "uv.lock"], true]);
  });
});

describe("profil alanları ve kayıtlar", () => {
  const kayit = (no: string, varsayim: Record<string, unknown>) => ({ no, tarih: "2027-01-01", varsayim, kurallar: [], katalog: "f299c404bf2e" }) as any;
  const isaretler = bul({ "package.json": ' {\n   "dependencies": {\n+    "posthog-js": "^1.0.0"\n   }\n }', "a.sql": "+ALTER TABLE hasta ADD tani_kodu text;\n+ALTER TABLE hasta ADD ogrenci_no text;", "src/a.ts": '+fetch("https://api.ornek-sms.com")' });

  test("isaret_hangi_profil_alanini_etkiler", () => {
    const a = etkilenenAlanlar(isaretler);
    expect([...a.keys()].sort()).toEqual(["cocuk_kullanici", "kisisel_veri", "ozel_nitelikli_veri", "yurt_disi_aktarim", "yurt_ici_aktarim"]);
    expect(a.get("yurt_disi_aktarim")).toHaveLength(2); // paket ve adres
    expect(etkilenenAlanlar(bul({ "a.ts": "+const a = 1;" })).size).toBe(0);
    expect([...etkilenenAlanlar(bul({ "requirements.txt": "+iyzipay==1.0\n+twilio==9.0" })).keys()].sort()).toEqual(["kisisel_veri", "odeme_alma", "ticari_ileti", "yurt_disi_aktarim", "yurt_ici_aktarim"]);
  });

  test("yalniz_celisen_varsayim_doner", () => {
    const k = etkilenenKayitlar(etkilenenAlanlar(isaretler), [
      kayit("0001", { yurt_disi_aktarim: true, kisisel_veri: true }),
      kayit("0002", { yurt_disi_aktarim: false, calisan_sayisi: 12, isleme_sartlari: ["sozlesme"] }),
      kayit("0003", { isleme_sartlari: ["acik_riza", "sozlesme"], ozel_nitelikli_veri: "bilinmiyor" }),
      kayit("0004", { ticari_ileti: [] }),
    ]);
    expect(k).toEqual([
      { no: "0002", alan: "yurt_disi_aktarim", deger: false },
      { no: "0003", alan: "ozel_nitelikli_veri", deger: "bilinmiyor" },
    ]);
    // yeni SMS paketi, «ileti gönderilmiyor» ya da «yalnız e-posta» varsayımıyla çelişir
    const sms = etkilenenAlanlar(bul({ "requirements.txt": "+twilio==9.0" }));
    expect(etkilenenKayitlar(sms, [kayit("0001", { ticari_ileti: ["eposta"] }), kayit("0002", { ticari_ileti: ["sms"] }), kayit("0003", { ticari_ileti: [] })]).map((x) => x.no)).toEqual(["0001", "0003"]);
  });
});

describe("rapor metni", () => {
  const isaretler = bul({ "a.sql": "+ALTER TABLE hasta ADD tani_kodu text;", "requirements.txt": "+posthog==3.0\n+ornek-arac==1.0", "src/a.ts": '+fetch("https://api.ornek-sms.com")', "notlar.md": "+x", "x.dbml": "+Table a" });

  test("satirlar", () => {
    const metin = raporMetni(isaretler, [{ no: "0003", alan: "yurt_disi_aktarim", deger: false }]);
    expect(metin).toMatch(/^Okunan 3 dosya; okunamayan 1: x\.dbml \(okunmayan biçim\)\. Eklenen 1 sütun okundu, sözlükte olmayan 0\. Ağ bağlantısı kurulmadı\.$/m);
    expect(metin).toMatch(/^Atlanan 1: notlar\.md \(belge\)\.$/m);
    expect(metin).toMatch(/^YENİ SÜTUN +hasta\.tani_kodu +sağlık verisi, özel nitelikli, güven yüksek +a\.sql:1$/m);
    expect(metin).toMatch(/^YENİ PAKET +posthog +yurt dışı analitik; .*kesin değil +requirements\.txt:1$/m);
    expect(metin).toMatch(/^YENİ ADRES +api\.ornek-sms\.com +ülkesi bilinmiyor, sorulacak +src\/a\.ts:1$/m);
    expect(metin).toMatch(/^Kayıt 0003 «yurt_disi_aktarim: false» varsayımına dayanıyor: yeniden bakın\.$/m);
    expect(metin).toMatch(/ornek-arac/);
  });

  test("belirsiz_saglik_sozcugu_guven_orta_yazar, cocuk_anahtari_yazar", () => {
    const metin = raporMetni(bul({ "a.sql": "+CREATE TABLE tarla (id int, ad text, soil_fertility real);\n+CREATE TABLE besin (id int, ad text, cholesterol_mg int);\n+CREATE TABLE notlar (id int, ogrenci_id int);" }), []);
    expect(metin).toMatch(/^YENİ SÜTUN +tarla\.soil_fertility +sağlık verisi, özel nitelikli, güven orta +a\.sql:1$/m);
    expect(metin).toMatch(/^YENİ SÜTUN +besin\.cholesterol_mg +sağlık verisi, özel nitelikli, güven orta +a\.sql:2$/m);
    expect(metin).toMatch(/^YENİ SÜTUN +notlar\.ogrenci_id +çocuk verisi, güven orta +a\.sql:3$/m);
  });

  test("okunan_sutun_sayisi_yazar", () => {
    const ilk = (d: Record<string, string>): string => raporMetni(bul(d), []).split("\n")[0]!;
    expect(ilk({ "a.sql": "+CREATE TABLE hasta (\n+  id int,\n+  tckn text,\n+  alan_7 text\n+);", "b.sql": "+ALTER TABLE hasta ADD alan_7 text, ADD alan_8 text;" })).toBe("Okunan 2 dosya; okunamayan 0. Eklenen 4 sütun okundu, sözlükte olmayan 3. Ağ bağlantısı kurulmadı.");
    expect(ilk({ "a.ts": "+const a = 1;" })).toBe("Okunan 1 dosya; okunamayan 0. Eklenen satırlarda sütun okunmadı. Ağ bağlantısı kurulmadı.");
  });

  test("sozlukte_olmayan_sutunlar_adiyla_yazar", () => {
    const satir = (d: Record<string, string>): string | undefined => raporMetni(bul(d), []).split("\n").find((x) => x.startsWith("Sözlükte olmayan sütun"));
    const son = (d: Record<string, string>): string => raporMetni(bul(d), []).trimEnd().split("\n").at(-1)!;
    const farklar = { "a.sql": "+ALTER TABLE hasta ADD tckn text, ADD alan_7 text;\n+ALTER TABLE randevu ADD alan_7 text;" };
    expect(satir(farklar)).toBe("Sözlükte olmayan sütun 2: hasta.alan_7, randevu.alan_7. Adlarından kişisel veri taşıyıp taşımadıkları anlaşılmadı.");
    expect(son(farklar)).toContain("sema_tara");
    expect(son({ "a.sql": "+ALTER TABLE hasta ADD alan_7 text;" })).toContain("sema_tara");
    // tablosu farkta görünmeyen sütunun yalnız adı yazar
    expect(satir({ "models.py": "     ad = models.CharField(max_length=80)\n+    alan_8 = models.CharField(max_length=11)" })).toBe("Sözlükte olmayan sütun 1: alan_8. Adlarından kişisel veri taşıyıp taşımadıkları anlaşılmadı.");
    // ad yoksa ad verilecek bir çağrı da önerilmez
    expect(satir({ "a.sql": "+ALTER TABLE hasta ADD tckn text;" })).toBeUndefined();
    expect(son({ "a.ts": "+const a = 1;" })).toBe("Boş liste «etkisi yok» demek değildir.");
    // ekranda elli ad, `--json`un yanında hepsi
    const cok = bul({ "a.sql": `+CREATE TABLE t (\n${Array.from({ length: 57 }, (_, i) => `+  alan_${i} text`).join(",\n")}\n+);` });
    expect(raporMetni(cok, [])).toMatch(/^Sözlükte olmayan sütun 57: t\.alan_0, .*t\.alan_49, … ve 7 tane daha \(tamamı --json ile\)\. Adlarından/m);
    expect(eksikNotlari(cok).join("\n")).toMatch(/^Sözlükte olmayan sütun 57: t\.alan_0, .*t\.alan_56\. Adlarından/m);
  });

  test("elliden_sonrasi_sayisiyla_yazar", () => {
    const metin = raporMetni(bul({ "a.ts": Array.from({ length: 57 }, (_, i) => `+a("https://a${i}.ornek.com");`).join("\n") }), []);
    expect(metin.match(/^YENİ ADRES/gm)).toHaveLength(50);
    expect(metin).toMatch(/^… ve 7 tane daha \(tamamı --json ile\)$/m);
    expect(raporMetni(bul({ "a.ts": Array.from({ length: 50 }, (_, i) => `+a("https://a${i}.ornek.com");`).join("\n") }), [])).not.toMatch(/tane daha/);
  });

  test("bos_liste_cumlesi_hep_yazar, silinen_onayin_taranmadigi_hep_yazar", () => {
    for (const i of [isaretler, bul({ "a.ts": "+const a = 1;" }), isaretleriBul(diffOku(""), SOZLUK)]) {
      expect(raporMetni(i, [])).toContain("Boş liste «etkisi yok» demek değildir.");
      expect(raporMetni(i, [])).toMatch(/^Silinen rıza ve onay kutuları TARANMADI\b.* elle bakın\.$/m);
    }
  });

  test("sabit_metinlerde_yasak_soz_yok", () => {
    for (const i of [isaretler, isaretleriBul(diffOku(""), SOZLUK), { ...isaretler, kesildi: true }]) expect(uyumYasakSozBul(raporMetni(i, [{ no: "0001", alan: "kisisel_veri", deger: false }], { okunamayanKayitlar: [{ dosya: "x", neden: "y" }] }))).toEqual([]);
  });

  test("denetim_karakteri_ekrana_yazilmaz", () => {
    const s = bul({ "a.sql": '+ALTER TABLE "ha\u001b[2Jsta" ADD tckn text;' });
    expect(s.sutunlar).toHaveLength(1);
    // eslint-disable-next-line no-control-regex
    expect(raporMetni(s, [])).not.toMatch(/[\u0000-\u0009\u000b-\u001f]/);
  });

  test("denetim_ve_yon_karakteri_hicbir_alandan_gecmez", () => {
    const k = "\u001b[2J\u009b\u202e\u061c\u2028";
    const ad = (x: string): string => `${x}${k}`;
    const s = {
      ...isaretler,
      sutunlar: [{ ...isaretler.sutunlar[0]!, dosya: ad("a.sql"), tablo: ad("t"), sutun: ad("s") }],
      paketler: [{ ...isaretler.paketler[0]!, dosya: ad("p"), paket: ad("p") }],
      adresler: [{ dosya: ad("d"), satir: 1, konak: ad("k") }],
      nedenler: [{ dosya: ad("n"), neden: "ikili", turuGeregi: false }, { dosya: ad("m"), neden: "belge", turuGeregi: true }],
      taninmayanPaketler: [ad("tp")],
      sayilmayanKonaklar: [ad("sk")],
      okunamayanAdresler: [{ dosya: ad("oa"), satir: 3 }],
      geriAlmaSutunlari: [ad("ga")],
      sozlukteOlmayanSutunlar: [ad("so")],
    };
    const metin = raporMetni(s, [{ no: "0001", alan: ad("x"), deger: ad("y") as never }], { okunamayanKayitlar: [{ dosya: ad("kd"), neden: ad("kn") }] });
    // eslint-disable-next-line no-control-regex
    expect(metin).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069]/);
    for (const x of ["a.sql", "t", "p", "d", "k", "n", "m", "tp", "sk", "oa", "ga", "so", "x", "kd", "kn"]) expect(metin).toContain(`${x}?`);
  });
});
