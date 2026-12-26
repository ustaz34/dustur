// Şema ve paket biçimlerinin okuyucusu (`tools/uyum-proje/bicimler.mjs`). Düz Node, ağ yok; örnekler uydurmadır.

import { describe, expect, test } from "vitest";

import { bicimCoz, dosyaSinifi } from "../../../tools/uyum-proje/bicimler.mjs";
import { diffOku } from "../../../tools/uyum-proje/diff.mjs";

/** Satırları `+`, `-` ya da boşlukla başlayan tek parçalık fark. */
const dosya = (yol: string, govde: string, baslik = "", ilk = 1) => {
  const satirlar = govde.replace(/^\n/, "").replace(/\n$/, "").split("\n");
  const say = (d: string): number => satirlar.filter((s) => s[0] !== d).length;
  const s = diffOku(`diff --git a/${yol} b/${yol}\n--- a/${yol}\n+++ b/${yol}\n@@ -${ilk},${say("+")} +${ilk},${say("-")} @@ ${baslik}\n${satirlar.join("\n")}\n`);
  expect(s.dosyalar).toHaveLength(1);
  return s.dosyalar[0]!;
};
const yeniDosya = (yol: string, metin: string) => dosya(yol, metin.replace(/^\n/, "").replace(/\n$/, "").replace(/^/gm, "+"));
type Sonuc = ReturnType<typeof bicimCoz>;
const yerler = (s: Pick<Sonuc, "tablolar">): string[] => s.tablolar.flatMap((t) => t.sutunlar.map((x) => `${t.tablo}.${x.ad}:${x.satir}`));
const adlar = (s: Pick<Sonuc, "tablolar">): string[] => s.tablolar.flatMap((t) => t.sutunlar.map((x) => `${t.tablo}.${x.ad}`));

describe("SQL", () => {
  test("yeni_tablo_ve_alter", () => {
    const s = bicimCoz(yeniDosya("db/001.sql", `
CREATE TABLE IF NOT EXISTS "public"."hasta" (
  id uuid PRIMARY KEY,
  "tckn" varchar(11) NOT NULL, -- kimlik
  CONSTRAINT hasta_tekil UNIQUE (tckn)
);
CREATE INDEX hasta_email ON hasta (email);
ALTER TABLE ONLY public.hasta
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN boy numeric(5,2);
`));
    expect(s.bicim).toBe("sql");
    expect(yerler(s)).toEqual(["hasta.id:2", "hasta.tckn:3", "hasta.email:8", "hasta.boy:9"]);
  });

  test("yalniz_eklenen_satirdaki_sutun: bağlamdaki ve başka tablodaki aynı ad sayılmaz", () => {
    const s = bicimCoz(dosya("sema.sql", `
 CREATE TABLE personel (
   id int,
   email text,
-  gorev text
+  gorev varchar(80)
 );
 CREATE TABLE hasta (
   id int,
+  email text
 );
`));
    expect(yerler(s)).toEqual(["personel.gorev:4", "hasta.email:8"]);
    expect(adlar(s.silinen)).toEqual(["personel.gorev"]);
  });

  test("govdenin_ortasi_parca_basligindan_okunur", () => {
    const govde = "\n   ad text,\n+  tckn text,\n   kayit date\n";
    expect(yerler(bicimCoz(dosya("sema.sql", govde, "CREATE TABLE public.hasta (", 40)))).toEqual(["hasta.tckn:41"]);
    expect(adlar(bicimCoz(dosya("sema.sql", "\n   ADD COLUMN ad text,\n+  ADD COLUMN tckn text;\n", "ALTER TABLE hasta")))).toEqual(["hasta.tckn"]);
    // başlık yoksa tablo bilinmez, sütun yine bulunur
    expect(adlar(bicimCoz(dosya("sema.sql", govde)))).toEqual(["?.tckn"]);
    // başlık kapanmış bir tablodan kalmış olabilir
    expect(adlar(bicimCoz(dosya("sema.sql", "\n \n+ALTER TABLE doktor ADD COLUMN tckn text;\n", "CREATE TABLE hasta (")))).toEqual(["doktor.tckn"]);
    expect(adlar(bicimCoz(dosya("tohum.sql", "\n   (1, 'a'),\n+  (2, 'tckn text'),\n", "INSERT INTO hasta (id, ad) VALUES")))).toEqual([]);
  });

  test("dolar_tirnakli_blok_okunur (PostgreSQL DO $$)", () => {
    const s = bicimCoz(yeniDosya("m.sql", `
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE column_name = 'iban') THEN
    ALTER TABLE musteri ADD COLUMN iban text;
  END IF;
END $$;
`));
    expect(yerler(s)).toEqual(["musteri.iban:3"]);
  });

  test("tablo_yeniden_kurulunca_kopyalanan_sutun_yeni_degil (Prisma ve Drizzle, SQLite)", () => {
    const s = bicimCoz(yeniDosya("prisma/migrations/2/migration.sql", `
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Hasta" (
    "id" INTEGER NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "tcNo" TEXT
);
INSERT INTO "new_Hasta" ("email", "id") SELECT "email", "id" FROM "Hasta";
DROP TABLE "Hasta";
ALTER TABLE "new_Hasta" RENAME TO "Hasta";
`));
    expect(yerler(s)).toEqual(["Hasta.tcNo:5"]);
  });

  test("geri_alma_bolumu_okunmaz", () => {
    for (const [ileri, geri] of [["-- +goose Up", "-- +goose Down"], ["-- migrate:up", "-- migrate:down"], ["-- +migrate Up", "-- +migrate Down"]]) {
      const s = bicimCoz(yeniDosya("m.sql", `${ileri}\nALTER TABLE hasta ADD COLUMN boy int;\n${geri}\nALTER TABLE hasta ADD COLUMN tckn text;\n`));
      expect([adlar(s), adlar({ tablolar: s.geriAlma })]).toEqual([["hasta.boy"], ["hasta.tckn"]]);
    }
    // araç işareti olmayan yorum bölüm açmaz
    expect(adlar(bicimCoz(yeniDosya("m.sql", "-- down\nALTER TABLE hasta ADD COLUMN tckn text;")))).toEqual(["hasta.tckn"]);
    expect(dosyaSinifi("db/003_hasta.down.sql")).toBe("geri alma betiği");
    expect(dosyaSinifi("migrations/U3__hasta.sql")).toBe("geri alma betiği");
    expect(dosyaSinifi("migrations/V3__hasta.sql")).toBeNull();
  });

  // Sütunun yerini tarayıcı verir: yorumun ve dizenin içi yer bulmayı bozmaz
  test.each([
    ["yorumda noktalı virgül", "CREATE TABLE hasta (\n  id int, -- anahtar; otomatik artar\n  tckn varchar(11),\n  email text\n);", ["hasta.id:2", "hasta.tckn:3", "hasta.email:4"]],
    ["blok yorumda noktalı virgül", "CREATE TABLE hasta (\n  id int, /* anahtar;\n  otomatik */\n  tckn varchar(11)\n);", ["hasta.id:2", "hasta.tckn:4"]],
    ["varsayılan değerde noktalı virgül", "CREATE TABLE hasta (\n  ayrac text DEFAULT 'a;b',\n  tckn varchar(11)\n);", ["hasta.ayrac:2", "hasta.tckn:3"]],
    ["MySQL açıklaması", "CREATE TABLE hasta (\n  id int COMMENT 'anahtar; otomatik',\n  tckn varchar(11)\n);", ["hasta.id:2", "hasta.tckn:3"]],
    ["adında nokta olan sütun", "CREATE TABLE [dbo].[Hasta] (\n  [T.C. Kimlik No] nvarchar(11),\n  [E.Posta] nvarchar(80)\n);", ["Hasta.T.C. Kimlik No:2", "Hasta.E.Posta:3"]],
    ["tek tırnakta şema öneki", 'CREATE TABLE "public.hasta" (\n  tckn text\n);\nCREATE TABLE [dbo.Randevu] (\n  email text\n);', ["hasta.tckn:2", "Randevu.email:5"]],
    ["girintisiz sütunlar", "CREATE TABLE hasta (\nid int,\ntckn varchar(11)\n);\nALTER TABLE hasta ADD\nemail text;", ["hasta.id:2", "hasta.tckn:3", "hasta.email:6"]],
    ["sütunun önünde yorum", "CREATE TABLE hasta (\n  /* kimlik */ tckn varchar(11),\n  boy int\n);", ["hasta.tckn:2", "hasta.boy:3"]],
    ["yorumda eski tablo", "CREATE TABLE hasta (\n  id int, -- eski: create table kisi\n  tckn varchar(11)\n);", ["hasta.id:2", "hasta.tckn:3"]],
    ["dizede tablo ifadesi", "CREATE TABLE hasta (\n  ad text DEFAULT 'create table kisi (',\n  tckn varchar(11)\n);", ["hasta.ad:2", "hasta.tckn:3"]],
    ["satır başında virgül", "ALTER TABLE hasta ADD\n  tckn varchar(11) -- no; zorunlu\n  , email text;", ["hasta.tckn:2", "hasta.email:3"]],
    ["kaçışlı tırnak", "CREATE TABLE hasta (\n  ad text DEFAULT 'O''nun; adı',\n  tckn text\n);", ["hasta.ad:2", "hasta.tckn:3"]],
  ])("sutunun_yeri_yorum_ve_dizeden_etkilenmez: %s", (_ad, sql, beklenen) => {
    const s = bicimCoz(yeniDosya("db/1.sql", sql));
    expect(yerler(s)).toEqual(beklenen);
    expect(s.kismen).toBeNull();
    // aynı SQL koda gömülü
    const kod = bicimCoz(yeniDosya("db/kur.ts", `db.exec(\`${sql.replaceAll("`", "")}\`);`));
    expect(yerler(kod)).toEqual(beklenen);
    expect(kod.kismen).toBeNull();
  });

  // Tablonun adını kod kuruyorsa sütunlar yine okunur
  test.each([
    ["ad bütünüyle değişken", "db.exec(`CREATE TABLE IF NOT EXISTS ${this.tablolar.uye} (\n  tckn TEXT PRIMARY KEY\n)`);", ["?.tckn:2"]],
    ["ön ek değişken", "db.exec(`ALTER TABLE ${onek}hasta ADD COLUMN tckn TEXT`);", ["hasta.tckn:1"]],
    ["iç içe ayraç", "db.exec(`CREATE TABLE ${ad({ tur })} (tckn TEXT)`);", ["?.tckn:1"]],
    ["art arda iki değişken", "db.exec(`CREATE TABLE ${a}${b} (tckn TEXT)`);", ["?.tckn:1"]],
  ])("tablo_adini_kod_kuruyorsa: %s", (_ad, kod, beklenen) => {
    const s = bicimCoz(yeniDosya("db/kur.ts", kod));
    expect([yerler(s), s.kismen]).toEqual([beklenen, null]);
  });

  test("sutun_adini_kod_kuruyorsa_soylenir", () => {
    const s = bicimCoz(yeniDosya("db/kur.ts", "db.exec(`ALTER TABLE hasta ADD COLUMN ${sutun} ${tur}`);"));
    expect(adlar(s)).toEqual([]);
    expect(s.kismen).toMatch(/^kısmen okundu: /);
  });

  test("yorumdaki_ters_tirnak_dize_acmaz", () => {
    const s = bicimCoz(yeniDosya("db/kur.ts", "// `CREATE TABLE eski (iban TEXT)` artık yok; `ALTER TABLE x RENAME COLUMN a TO b` da\nconst x = 1;"));
    expect([adlar(s), s.kismen]).toEqual([[], null]);
  });

  test("yorum_baglam_satirinda: sonraki sütun kaybolmaz", () => {
    expect(yerler(bicimCoz(dosya("a.sql", " CREATE TABLE hasta (\n   id int, -- anahtar; otomatik artar\n+  tckn varchar(11),\n   ad text\n );")))).toEqual(["hasta.tckn:3"]);
    expect(yerler(bicimCoz(dosya("a.sql", "   id int, -- anahtar; otomatik artar\n+  tckn varchar(11),\n   ad text", "CREATE TABLE hasta (", 5)))).toEqual(["hasta.tckn:6"]);
  });

  test("yorumdaki_ve_dizedeki_ddl_okunmaz", () => {
    expect(adlar(bicimCoz(yeniDosya("m.sql", "-- ALTER TABLE hasta ADD COLUMN tckn text;\n/* CREATE TABLE x (iban text); */\nCOMMENT ON TABLE hasta IS 'ALTER TABLE hasta ADD COLUMN email text';")))).toEqual([]);
  });
});

describe("Prisma", () => {
  test("prisma_modeli_sutunlara_doner", () => {
    const s = bicimCoz(yeniDosya("prisma/schema.prisma", `
model Hasta {
  id        String   @id @default(uuid())
  tcNo      String   @map("tc_kimlik_no") @db.VarChar(11)
  dogum     DateTime?
  cinsiyet  Cinsiyet
  adres     Adres?
  adresId   String?  @unique
  randevu   Randevu[]
  doktor    Doktor   @relation(fields: [doktorId], references: [id])
  etiketler String[] // email String
  @@index([tcNo], map: "tc_dizini")
  @@map("hastalar")
}

model Adres {
  sokak String
  hasta Hasta?
}

enum Cinsiyet {
  KADIN
  ERKEK
}
`));
    expect(s.bicim).toBe("prisma");
    expect(yerler(s)).toEqual(["hastalar.id:2", "hastalar.tc_kimlik_no:3", "hastalar.dogum:4", "hastalar.cinsiyet:5", "hastalar.adresId:7", "hastalar.etiketler:10", "Adres.sokak:16"]);
  });

  test("modelin_adi_parca_basligindan_okunur", () => {
    const s = bicimCoz(dosya("schema.prisma", "\n   ad    String\n-  tel   String\n+  tel   String @db.VarChar(20)\n+  iban  String?\n+  uyruk Uyruk?\n   kayit DateTime\n", "model Musteri {", 12));
    expect(yerler(s)).toEqual(["Musteri.tel:13", "Musteri.iban:14", "Musteri.uyruk:15"]);
    expect(adlar(s.silinen)).toEqual(["Musteri.tel"]);
  });

  test("model_disindaki_bloklar_sutun_vermez", () => {
    expect(adlar(bicimCoz(yeniDosya("schema.prisma", 'datasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}\ngenerator client {\n  provider = "prisma-client-js"\n}\nenum Kanal {\n  email\n  telefon\n}\n')))).toEqual([]);
  });
});

describe("kod içindeki şema", () => {
  test.each([
    ["Drizzle", "src/db/schema.ts", `
export const hastalar = pgTable("hastalar", {
  id: serial("id").primaryKey(),
  tcKimlik: varchar("tc_kimlik", { length: 11 }),
  email: text(),
}, (t) => [index("email_idx").on(t.email)]);
export const email = z.object({ telefon: z.string() });
`, ["hastalar.id", "hastalar.tc_kimlik", "hastalar.email"]],
    ["Drizzle, ad ayrı satırda", "src/db/schema.ts", `
export const hastalar = pgTable(
  "hastalar",
  {
    tcKimlik: text("tc_kimlik").notNull(),
  },
  (t) => ({ e: uniqueIndex("email").on(t.tcKimlik) }),
);
`, ["hastalar.tc_kimlik"]],
    ["TypeORM", "src/hasta.entity.ts", `
@Entity({ name: "hastalar" })
export class Hasta {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "tc_kimlik", length: 11 })
  tcKimlik: string;

  @Column() email: string;

  @OneToMany(() => Adres, (a) => a.hasta)
  adres: Adres[];
}
`, ["hastalar.id", "hastalar.tc_kimlik", "hastalar.email"]],
    ["Sequelize", "models/hasta.js", `
const Hasta = sequelize.define("Hasta", {
  tcKimlik: { type: DataTypes.STRING(11) },
  email: DataTypes.STRING,
  iban: {
    type: DataTypes.STRING,
    allowNull: true,
  },
});
`, ["Hasta.tcKimlik", "Hasta.email", "Hasta.iban"]],
    ["Sequelize göçü", "migrations/2-hasta.js", `
module.exports = {
  up: async (q, Sequelize) => {
    await q.addColumn("hastalar", "tc_kimlik", { type: Sequelize.STRING });
  },
  down: async (q, Sequelize) => {
    await q.addColumn("hastalar", "email", { type: Sequelize.STRING });
  },
};
`, ["hastalar.tc_kimlik"]],
    ["Mongoose", "models/hasta.ts", `
const hastaSchema = new mongoose.Schema({
  tcKimlik: { type: String, required: true },
  dogumTarihi: Date,
  adres: {
    type: String,
  },
});
`, ["hasta.tcKimlik", "hasta.dogumTarihi", "hasta.adres"]],
    ["Knex", "migrations/1.ts", `
export async function up(knex: Knex) {
  await knex.schema.alterTable("hastalar", (table) => {
    table.string("tc_kimlik", 11);
    table.dropColumn("email");
    table.index("iban");
  });
}
export async function down(knex: Knex) {
  await knex.schema.alterTable("hastalar", (table) => {
    table.string("email");
  });
}
`, ["hastalar.tc_kimlik"]],
    ["Django modeli", "klinik/models.py", `
class Hasta(models.Model):
    tc_kimlik = models.CharField(max_length=11)
    doktor = models.ForeignKey(Doktor, on_delete=models.CASCADE)
    etiket = models.ManyToManyField(Etiket)

class KayitFormu(forms.Form):
    email = forms.EmailField()
`, ["Hasta.tc_kimlik", "Hasta.doktor_id"]],
    ["Django, db_table", "klinik/models.py", `
class Hasta(models.Model):
    tc_kimlik = models.CharField(max_length=11, db_column="tckn")

    class Meta:
        db_table = "hastalar"
`, ["hastalar.tckn"]],
    ["Django göçü", "klinik/migrations/0002_hasta.py", `
class Migration(migrations.Migration):
    operations = [
        migrations.AddField(
            model_name='hasta',
            name='tc_kimlik',
            field=models.CharField(max_length=11),
        ),
        migrations.AlterField(
            model_name='hasta',
            name='email',
            field=models.CharField(max_length=99),
        ),
        migrations.CreateModel(
            name='Recete',
            fields=[
                ('id', models.BigAutoField(primary_key=True)),
                ('teshis', models.TextField()),
            ],
        ),
    ]
`, ["hasta.tc_kimlik", "Recete.id", "Recete.teshis"]],
    ["SQLAlchemy", "app/models.py", `
class Hasta(Base):
    __tablename__ = "hastalar"
    tc_kimlik: Mapped[str] = mapped_column(String(11))
    email = Column("eposta", String)
    boy: Mapped[int]
    adresler: Mapped[list["Adres"]] = relationship(back_populates="hasta")
`, ["hastalar.tc_kimlik", "hastalar.eposta", "hastalar.boy"]],
    ["SQLModel", "app/models.py", `
class Hasta(SQLModel, table=True):
    tc_kimlik: str = Field(max_length=11)
class HastaOku(SQLModel):
    email: str
`, ["Hasta.tc_kimlik"]],
    ["Alembic", "alembic/versions/1.py", `
def upgrade():
    op.add_column('hastalar', sa.Column('tc_kimlik', sa.String(11)))
    op.create_table(
        'recete',
        sa.Column('teshis', sa.Text()),
    )
    with op.batch_alter_table('doktor') as batch_op:
        batch_op.add_column(sa.Column('iban', sa.String()))
def downgrade():
    op.add_column('hastalar', sa.Column('email', sa.String()))
`, ["hastalar.tc_kimlik", "recete.teshis", "doktor.iban"]],
    ["Rails", "db/migrate/1_hasta.rb", `
class HastaEkle < ActiveRecord::Migration[7.1]
  def change
    create_table :hastalar do |t|
      t.string :tc_kimlik, null: false
      t.string "email"
      t.index ["iban"], name: "iban_dizini"
      t.timestamps
    end
    add_column :doktorlar, :telefon, :string
  end
end
`, ["hastalar.tc_kimlik", "hastalar.email", "doktorlar.telefon"]],
    ["Laravel", "database/migrations/1_hasta.php", `
return new class extends Migration {
    public function up(): void {
        Schema::table('hastalar', function (Blueprint $table) {
            $table->string('tc_kimlik', 11)->after('email');
            $table->dropColumn('iban');
        });
    }
    public function down(): void {
        Schema::table('hastalar', function (Blueprint $table) {
            $table->string('iban');
        });
    }
};
`, ["hastalar.tc_kimlik"]],
    ["koda gömülü SQL", "src/db.ts", `
db.exec(\`
  CREATE TABLE IF NOT EXISTS hasta (
    id INTEGER PRIMARY KEY,
    tckn TEXT
  );
\`);
await sql("ALTER TABLE doktor ADD COLUMN iban text");
// ALTER TABLE doktor ADD COLUMN email text
`, ["hasta.id", "hasta.tckn", "doktor.iban"]],
  ])("cati_semasi_okunur: %s", (_ad, yol, metin, beklenen) => {
    const s = bicimCoz(yeniDosya(yol, metin));
    expect(s.bicim).toBe("kod");
    expect(adlar(s)).toEqual(beklenen);
    expect(s.taninmayanSema).toBe(false);
  });

  // Çıktıdaki ad veritabanındaki addır: farkta açık ad varsa o, hiç yoksa model ya da sınıf adı
  test.each([
    ["Django, çok satırlı alan", "app/models.py", 'class Musteri(models.Model):\n    telefon = models.CharField(\n        max_length=20,\n        db_column="tel_no",\n    )\n    class Meta:\n        db_table = "musteriler"', ["musteriler.tel_no"]],
    ["Django, CreateModel seçeneği", "app/migrations/0001.py", 'migrations.CreateModel(\n    name="Musteri",\n    fields=[\n        ("telefon", models.CharField(db_column="tel_no")),\n    ],\n    options={\n        "db_table": "musteriler",\n    },\n)', ["musteriler.tel_no"]],
    ["SQLAlchemy, çok satırlı alan", "app/db.py", 'class Musteri(Base):\n    __tablename__: str = "musteriler"\n    telefon = mapped_column(\n        "tel_no",\n        String(20),\n    )', ["musteriler.tel_no"]],
    ["SQLAlchemy, Table", "app/db.py", 'musteri = Table(\n    "musteriler",\n    metadata,\n    Column("tel_no", String(20)),\n)', ["musteriler.tel_no"]],
    ["TypeORM, @Entity(ad)", "src/m.entity.ts", '@Entity("musteriler")\nexport class Musteri {\n  @Column({ name: "tel_no" })\n  telefon: string;\n}', ["musteriler.tel_no"]],
    ["TypeORM, çok satırlı seçenekler", "src/m.entity.ts", '@Entity({\n  name: "musteriler",\n  schema: "crm",\n})\nexport class Musteri {\n  @Column({\n    type: "varchar",\n    name: "tel_no",\n  })\n  telefon: string;\n}', ["musteriler.tel_no"]],
    ["Drizzle", "src/db.ts", 'export const musteri = pgTable("musteriler", {\n  telefonNo: text("tel_no"),\n  eposta: text(),\n});', ["musteriler.tel_no", "musteriler.eposta"]],
    ["Sequelize, tableName ve field", "src/m.js", 'const Musteri = sequelize.define("Musteri", {\n  telefon: { type: DataTypes.STRING, field: "tel_no" },\n  eposta: {\n    type: DataTypes.STRING,\n    validate: {\n      isEmail: true,\n    },\n    field: "e_posta",\n  },\n}, {\n  tableName: "musteriler",\n});', ["musteriler.tel_no", "musteriler.e_posta"]],
    ["Mongoose, collection", "src/m.js", 'const musteriSchema = new Schema({\n  telefon: String,\n}, { collection: "musteriler" });', ["musteriler.telefon"]],
    ["Knex, şema önekli", "migrations/1.js", 'await knex.schema.createTable("crm.musteriler", (t) => {\n  t.string("telefon");\n});', ["musteriler.telefon"]],
    ["açık ad yok: Sequelize", "src/m.js", 'Musteri.init({\n  telefon: DataTypes.STRING,\n}, { sequelize });', ["Musteri.telefon"]],
    ["açık ad yok: TypeORM", "src/m.entity.ts", "@Entity()\nexport class Musteri {\n  @Column()\n  telefon: string;\n}", ["Musteri.telefon"]],
  ])("veritabanindaki_ad_yazilir: %s", (_ad, yol, metin, beklenen) => {
    expect(adlar(bicimCoz(yeniDosya(yol, metin)))).toEqual(beklenen);
  });

  test("tablonun_adi_parca_basligindan_okunur: kod", () => {
    expect(yerler(bicimCoz(dosya("schema.ts", '\n   ad: text("ad"),\n+  iban: text("iban"),\n   boy: integer("boy"),\n', 'export const musteriler = pgTable("musteriler", {', 9)))).toEqual(["musteriler.iban:10"]);
    expect(adlar(bicimCoz(dosya("app/models.py", "\n     ad = Column(String)\n+    iban = Column(String)\n", "class Musteri(Base):")))).toEqual(["Musteri.iban"]);
  });

  // Tabloyu açan satır parçada da başlıkta da yok: türü kendini anlatan sütun yine okunur
  test.each([
    ["Laravel", "m/1.php", "             $table->id();\n+            $table->string('tckn', 11);\n+            $table->where('email');", "return new class extends Migration", ["?.tckn"]],
    ["Knex", "m/1.js", '     t.increments("id");\n+    t.string("tckn", 11);\n+    t.of("email");', "exports.up = function (knex) {", ["?.tckn"]],
    ["Drizzle, adı alt satırda kalmış", "db/schema.ts", '     ad: text("ad"),\n+    tckn: text("tckn"),', "export const hasta = pgTable(", ["?.tckn"]],
    ["Sequelize", "modeller.js", "       ad: DataTypes.STRING,\n+      tckn: DataTypes.STRING,", "module.exports = (sequelize, DataTypes) => {", ["?.tckn"]],
    ["Django", "models.py", "     ad = models.CharField(max_length=80)\n+    tckn = models.CharField(max_length=11)", "", ["?.tckn"]],
    ["SQLAlchemy", "db.py", "     ad = Column(String)\n+    tckn = Column(String(11))", "", ["?.tckn"]],
  ])("tablosu_gorunmeyen_kod_sutunu_okunur: %s", (_ad, yol, govde, baslik, beklenen) => {
    expect(adlar(bicimCoz(dosya(yol, govde, baslik, 40)))).toEqual(beklenen);
  });

  test("tablo_disindaki_alan_sutun_degildir", () => {
    for (const [yol, metin] of [
      ["src/form.ts", "export const sema = z.object({\n  email: z.string().email(),\n  telefon: text('telefon'),\n});\ninterface Kisi {\n  email: string;\n}\n"],
      ["src/tablo.tsx", 'const tablo = useReactTable({ columns: [{ accessorKey: "email" }] });\nconst satir = { email: text("email") };\n'],
      ["app/serializers.py", "class HastaSerializer(serializers.Serializer):\n    email = serializers.EmailField()\n"],
    ] as const) {
      const s = bicimCoz(yeniDosya(yol, metin));
      expect([yol, s.bicim, adlar(s)]).toEqual([yol, null, []]);
    }
  });

  test.each([
    ["raporlar.dbml", "Table hasta {\n  tckn varchar\n}"],
    ["Data/Migrations/1_Hasta.cs", 'migrationBuilder.AddColumn<string>(\n    name: "Tckn",\n    table: "Hastalar");'],
    ["src/main/java/Hasta.java", "@Entity\npublic class Hasta {\n    private String tckn;\n}"],
    ["model/hasta.go", 'type Hasta struct {\n\tTckn string `gorm:"column:tckn"`\n}'],
    ["priv/repo/migrations/1.exs", "alter table(:hastalar) do\n  add :tckn, :string\nend"],
    ["db/changelog.xml", '<addColumn tableName="hasta"><column name="tckn" type="varchar(11)"/></addColumn>'],
    ["go.mod", "require github.com/ornek/x v1.0.0"],
    ["pubspec.yaml", "dependencies:\n  firebase_analytics: ^11.0.0"],
    ["app/build.gradle.kts", 'implementation("com.ornek:sdk:1.0")'],
    ["composer.json", '"require": { "ornek/sdk": "^1.0" }'],
    ["setup.py", 'install_requires=["posthog"]'],
    ["rapor.ipynb", '{"cells": []}'],
  ])("okuyamadigi_sema_ve_paket_bicimini_soyler: %s", (yol, metin) => {
    const s = bicimCoz(yeniDosya(yol, metin));
    expect(s.taninmayanSema).toBe(true);
    expect(s.tablolar).toEqual([]);
  });
});

// Eklenen satırda şema tanımı belirtisi var ama okuyucu ondan sütun çıkaramıyorsa dosya nedeniyle söylenir; «okundu» sayılmaz
describe("kısmen okunan dosya", () => {
  test.each([
    ["RENAME COLUMN", "+ALTER TABLE hasta RENAME COLUMN alan_7 TO tckn;"],
    ["RENAME, sözcüksüz", "+ALTER TABLE hasta RENAME alan_7 TO tckn;"],
    ["CHANGE", "+ALTER TABLE hasta CHANGE alan_8 email varchar(80);"],
    ["MODIFY", "+ALTER TABLE hasta MODIFY (tckn varchar2(11));"],
    ["sp_rename", "+EXEC sp_rename 'hasta.alan_7', 'tckn', 'COLUMN';"],
    ["CREATE TABLE AS SELECT", "+CREATE TABLE yedek AS SELECT tckn FROM hasta;"],
    ["gövdeden sonra AS SELECT", "+CREATE TABLE yedek (id int) ENGINE=InnoDB AS SELECT tckn FROM hasta;"],
    ["CREATE TABLE LIKE", "+CREATE TABLE yedek LIKE hasta;"],
    ["CREATE OR REPLACE TABLE", "+CREATE OR REPLACE TABLE hasta (\n+  tckn string\n+);"],
    ["CREATE FOREIGN TABLE", "+CREATE FOREIGN TABLE hasta (tckn text) SERVER s;"],
    ["CREATE EXTERNAL TABLE", "+CREATE EXTERNAL TABLE IF NOT EXISTS hasta (tckn string) STORED AS PARQUET;"],
    ["CREATE GLOBAL TEMPORARY TABLE", "+CREATE GLOBAL TEMPORARY TABLE hasta (tckn text);"],
    ["ALTER FOREIGN TABLE", "+ALTER FOREIGN TABLE hasta ADD COLUMN tckn text;"],
    ["ADD COLUMNS", "+ALTER TABLE hasta ADD COLUMNS (tckn string);"],
    ["iç alanlı tür", "+ALTER TABLE hasta ADD COLUMN kisi STRUCT<tckn STRING, email STRING>;"],
    ["adı dizeyle yazılan sütun", "+CREATE TABLE hasta (\n+  'tckn' text\n+);"],
    ["şablon", "+CREATE TABLE {{ tablo }} (\n+  tckn text\n+);"],
    ["çalışırken kurulan ifade", "+EXECUTE 'ALTER TABLE hasta ADD COLUMN tckn text';"],
    ["yalnız eklenen satır gövdede", " CREATE OR REPLACE TABLE hasta (\n   id int,\n+  tckn string\n );"],
    ["dize parçadan önce başlamış", "   hastanın kaydı' WHERE id = 1;\n+ALTER TABLE hasta ADD COLUMN tckn text;"],
  ])("sql_okunmayan_ifade_soylenir: %s", (_ad, govde) => {
    expect(bicimCoz(dosya("db/1.sql", govde)).kismen).toMatch(/^kısmen okundu: /);
  });

  test("sql_basliktaki_okunmayan_ifade_soylenir", () => {
    expect(bicimCoz(dosya("db/1.sql", "   ad string,\n+  tckn string,\n   boy int", "CREATE OR REPLACE TABLE hasta (", 9)).kismen).toMatch(/^kısmen okundu: /);
  });

  test.each([
    ["dizin", "+CREATE UNIQUE INDEX hasta_tckn ON hasta (tckn);"],
    ["görünüm", "+CREATE OR REPLACE VIEW hasta_ozet AS SELECT id FROM hasta;"],
    ["işlev", "+CREATE FUNCTION say() RETURNS TABLE (adet int) LANGUAGE sql;"],
    ["tür ve tetikleyici", "+CREATE TYPE durum AS ENUM ('a');\n+CREATE TRIGGER t AFTER INSERT ON hasta EXECUTE FUNCTION f();"],
    ["yayın", "+CREATE PUBLICATION p FOR TABLE hasta;"],
    ["bölüm tablosu", "+CREATE TABLE IF NOT EXISTS kayit_2026 PARTITION OF kayit FOR VALUES IN (2026);\n+CREATE TABLE kayit_2027 PARTITION OF kayit DEFAULT;"],
    ["satır güvenliği", "+ALTER TABLE hasta ENABLE ROW LEVEL SECURITY;"],
    ["tablo adı değişti", "+ALTER TABLE hasta RENAME TO danisan;"],
    ["kısıt adı değişti", "+ALTER TABLE hasta RENAME CONSTRAINT a TO b;"],
    ["silme ve kısıt", "+ALTER TABLE hasta DROP COLUMN tckn, ADD CONSTRAINT tekil UNIQUE (id), ADD PRIMARY KEY (id);"],
    ["sütun özelliği", "+ALTER TABLE hasta ALTER COLUMN ad SET NOT NULL;"],
    ["veri ve yetki", "+INSERT INTO gecmis VALUES ('ALTER TABLE hasta ADD COLUMN tckn text');\n+GRANT SELECT ON hasta TO rapor;\n+COMMENT ON TABLE hasta IS 'CREATE TABLE hasta (tckn text)';\n+DROP TABLE eski;"],
    ["yorum", "+-- ALTER TABLE hasta RENAME COLUMN a TO tckn;\n+SELECT 1;"],
    ["okunmayan ifade değişmeyen satırda", " ALTER TABLE hasta RENAME COLUMN a TO tckn;\n+CREATE INDEX x ON hasta (id);"],
    ["parça tablonun ortasında bitiyor", "+CREATE TABLE hasta (\n+  boy int,\n+  kilo int,"],
  ])("sql_zararsiz_ifade_soylenmez: %s", (_ad, govde) => {
    expect(bicimCoz(dosya("db/1.sql", govde)).kismen).toBeNull();
  });

  test.each([
    ["şablonun başı ve sonu yok", "db/kur.ts", "     ad TEXT NOT NULL,\n     boy INTEGER,\n+    tckn TEXT,\n     kilo INTEGER,"],
    ["şablonun sonu yok", "db/kur.ts", " db.exec(`\n   CREATE TABLE IF NOT EXISTS hasta (\n     id INTEGER PRIMARY KEY,\n+    tckn TEXT,\n     ad TEXT,"],
    ["şablonun başı yok", "db/kur.ts", "     ad text,\n+    tckn varchar(11),\n     boy int\n   );\n `);"],
    ["Python, üç tırnak", "db/kur.py", "     ad text not null,\n+    tckn text,\n     boy int,"],
    ["son sütun", "db/kur.ts", "     ad TEXT NOT NULL,\n+    tckn text\n   )"],
    ["birleştirilen dizeler, ALTER", "Kur.java", '+        String sql = "ALTER TABLE hasta " +\n+            "ADD COLUMN tckn varchar(11)";'],
    ["birleştirilen dizeler, CREATE", "kur.php", "+$sql = 'CREATE TABLE hasta (' .\n+    'id int, ' .\n+    'tckn text, ' .\n+    'boy int)';"],
    ["tek satırda birleştirilen dizeler, ALTER", "db/kur.ts", '+  await db.run("ALTER TABLE hasta " + "ADD COLUMN tckn TEXT");'],
    ["tablo adı değişken", "db/kur.ts", '+  await db.run("ALTER TABLE " + tablo + " ADD COLUMN tckn TEXT");'],
    ["tablo adı değişken, CREATE", "db/kur.ts", '+  await db.run("CREATE TABLE " + tablo + " (tckn TEXT)");'],
    ["tablo adı değişken, varsa kurma", "kur.php", "+$sql = 'CREATE TABLE IF NOT EXISTS ' . $tablo . ' (tckn text)';"],
    ["tablo adı değişken, sonraki satırda", "Kur.java", '+        String sql = "CREATE TABLE "\n+            + tablo + " (tckn varchar(11))";'],
    ["tablonun adı sonraki satırda, dizenin sonu yok", "db/kur.go", "+\tsorgu := `CREATE TABLE\n+\t\thasta (\n"],
    ["sütunun adını değiştiren yordam", "Kur.cs", "+            migrationBuilder.Sql(\"EXEC sp_rename 'hasta.no', 'tckn', 'COLUMN'\");"],
    ["gömülü SQL'de kapanmayan tırnak", "db/kur.ts", "+db.exec(`\n+  UPDATE ayar SET ad = 'kapanmayan;\n+  CREATE TABLE hasta (\n+    tckn text\n+  );`);"],
    ["gömülü ifade okunmadı", "db/kur.ts", '+db.exec("ALTER TABLE hasta RENAME COLUMN a TO tckn");'],
    ...["check (length(tckn) = 11)", "unique", "unique not null", "default ''", "default bos not null", "default now()", "default 0", "references kisi(tckn)", "references kisi on delete cascade", "comment 'kimlik'", "generated always as (x) stored"].map((kisit) => [
      `yalnız kısıtından belli: ${kisit}`,
      "db/kur.ts",
      `+    tckn text ${kisit},`,
    ]),
  ])("bolunmus_gomulu_sql_soylenir: %s", (_ad, yol, govde) => {
    expect(bicimCoz(dosya(yol, govde)).kismen).toMatch(/^kısmen okundu: /);
  });

  test.each([
    ["kod satırları", "a.ts", "+const text = oku(a, b),\n+  date = simdi(),\n+  bit = 1;\n+return text\n+  let point,\n+  case text:"],
    ["Go parametreleri", "a.go", "+func Yaz(\n+\tboy int,\n+\taktif bool,\n+\tad string,\n+) error {"],
    ["ekrandaki yazı", "a.tsx", "+  <p>\n+    Örnek text\n+  </p>\n+  <Button>Create table</Button>\n+  <Button>Add column</Button>"],
    ["yorum", "a.ts", "+// CREATE TABLE hasta (tckn TEXT)\n+/*\n+  tckn TEXT NOT NULL,\n+*/\n+const x = 1;"],
    ["ifade sonraki, değişmeyen satırda", "a.ts", '+const table = ad;\n db.exec("CREATE TABLE hasta (" + govde);\n+bitir(table);'],
    ["zararsız gömülü SQL", "a.ts", "+db.exec(`\n+  ALTER TABLE hasta ENABLE ROW LEVEL SECURITY;\n+  CREATE INDEX x ON hasta (id);\n+  DROP TABLE eski;`);"],
    ["SQL'i anlatan metin", "a.ts", '+const aciklama = "DDL metni (yalnız CREATE TABLE ve ALTER TABLE … ADD COLUMN okunur)";\n+throw new Error("CREATE TABLE okunamadı");\n+const table = ad;'],
    ["okunan gömülü SQL", "a.ts", "+db.exec(`\n+  CREATE TABLE hasta (\n+    tckn TEXT NOT NULL,\n+    boy INTEGER,\n+    PRIMARY KEY (tckn)\n+  );`);"],
    ["yeniden kurulan tablo", "a.ts", "+db.exec(`\n+  CREATE TABLE yeni_x (\n+    tckn TEXT NOT NULL,\n+    boy INTEGER\n+  );\n+  INSERT INTO yeni_x (tckn, boy) SELECT tckn, boy FROM x;\n+  ALTER TABLE yeni_x RENAME TO x;`);"],
    ...["Please double check your model,", "Enter text comment here", "Release date default is today,", "Hasta number unique to you", "Doktor text references are missing,", "Rapor text generated by hand"].map((yazi) => ["düz yazı: " + yazi, "a.py", `+    "${yazi}"`]),
    ["değişmeyen satırlar", "a.ts", "     ad TEXT NOT NULL,\n     tckn TEXT NOT NULL,\n+    -- not\n     boy INTEGER,"],
  ])("sql_olmayan_ya_da_okunan_satir_soylenmez: %s", (_ad, yol, govde) => {
    const s = bicimCoz(dosya(yol, govde));
    expect([s.kismen, s.taninmayanSema]).toEqual([null, false]);
  });

  test.each([
    ["db/hasta.sq", "+CREATE TABLE hasta (\n+  tckn TEXT\n+);"],
    ["db/hasta.cql", " CREATE TABLE hasta (\n   id uuid PRIMARY KEY,\n+  tckn text,\n   ad text\n );"],
    ["etl/hasta.hql", "+ALTER TABLE hasta ADD COLUMNS (tckn string);"],
    ["db/paket.pks", "+CREATE TABLE hasta (tckn varchar2(11));"],
    ["db/1.sql.j2", "+CREATE TABLE {{ tablo }} (\n+  tckn text\n+);"],
    ["kur.sh", '+psql -c "ALTER TABLE hasta ADD COLUMN tckn text"'],
    ["k8s/kur.yaml", "+    CREATE TABLE hasta (tckn text);"],
  ])("sql_tasiyan_baska_dosya_soylenir: %s", (yol, govde) => {
    const s = bicimCoz(dosya(yol, govde));
    expect(s.kismen).toMatch(/^kısmen okundu: /);
  });

  test("uzun_ad_kesilerek_yazilir", () => {
    const s = bicimCoz(dosya("db/1.sql", `+ALTER TABLE ${"t".repeat(300)} ADD email_${"x".repeat(300)} text;`));
    expect(s.tablolar.map((t) => [t.tablo, t.sutunlar[0]!.ad])).toEqual([["t".repeat(128), `email_${"x".repeat(122)}`]]);
  });

  test("gomulu_sqlde_sutun_siniri_soylenir", () => {
    const s = bicimCoz(yeniDosya("a.ts", `db.exec(\`CREATE TABLE t (${Array.from({ length: 5001 }, (_, i) => `a${i} int`).join(",\n")})\`)`));
    expect(s.kirpildi).toBe(true);
  });

  test.each([
    ["Java, @Entity bağlamda", "Hasta.java", " @Entity\n public class Hasta {\n+    private String tckn;\n     private String ad;"],
    ["Java, belirti başka parçada", "Hasta.java", " import jakarta.persistence.Entity;\n \n public class Hasta {\n+    private String tckn;"],
    ["Kotlin", "Hasta.kt", " @Entity\n data class Hasta(\n     @Id val id: Long,\n+    val tckn: String,"],
    ["Kotlin Exposed", "Hastalar.kt", ' object Hastalar : IntIdTable("hastalar") {\n+    val tckn = varchar("tckn", 11)'],
    ["C#, [Table] bağlamda", "Hasta.cs", ' [Table("hastalar")]\n public class Hasta\n {\n+    public string Tckn { get; set; }'],
    ["C#, göç gövdesi", "1_Hasta.cs", " migrationBuilder.CreateTable(\n     columns: table => new {\n+        Tckn = table.Column<string>(nullable: false),"],
    ["Go, etiketsiz alan", "hasta.go", " type Hasta struct {\n \tgorm.Model\n+\tTckn string\n }"],
    ["Elixir şeması", "hasta.ex", ' schema "hastalar" do\n+    field :tckn, :string'],
    ["Rust Diesel", "schema.rs", " diesel::table! {\n     hastalar (id) {\n+        tckn -> Text,"],
    ["Dart Drift", "db.dart", " class Hastalar extends Table {\n+  TextColumn get tckn => text()();"],
    ["Liquibase", "db/1.yaml", " - addColumn:\n     tableName: hasta\n     columns:\n+      - column: { name: tckn, type: text }"],
    ["Swift", "Hasta.swift", " @Model\n final class Hasta {\n+    var tckn: String"],
    ["Scala Slick", "Hasta.scala", '+  def tckn = column[String]("tckn")'],
  ])("okunmayan_dilde_belirti_baglamda_da_aranir: %s", (_ad, yol, govde) => {
    expect(bicimCoz(dosya(yol, govde)).taninmayanSema).toBe(true);
  });

  test("okunmayan_dilde_belirti_basliktaysa", () => {
    expect(bicimCoz(dosya("Hastalar.kt", '     val ad = varchar("ad", 80)\n+    val tckn = varchar("tckn", 11)', 'object Hastalar : Table("hastalar") {', 20)).taninmayanSema).toBe(true);
  });

  test.each([
    ["alan eklenmedi", "Hasta.java", " @Entity\n public class Hasta {\n+    public String getAd() {\n+        String x = ad;\n+        return ad;\n+    }"],
    ["belirti silinen satırda", "Form.java", "-@Entity\n public class Form {\n+    private String tckn;"],
    ["belirti yok", "Form.java", " public class Form {\n+    private String tckn;"],
    ["C#, işlev", "Hasta.cs", ' [Table("hastalar")]\n public class Hasta\n {\n+    public static string Bul(int id) { return ""; }'],
    ["Go, işlev", "hasta.go", " type Hasta struct {\n \tgorm.Model\n }\n+func (h Hasta) Ad() string {\n+\treturn h.ad\n+}"],
    ["YAML", "a.yaml", " services:\n+  name: api"],
  ])("okunmayan_dilde_alan_degilse_soylenmez: %s", (_ad, yol, govde) => {
    expect(bicimCoz(dosya(yol, govde)).taninmayanSema).toBe(false);
  });

  test.each([
    ["Drizzle, tabloyla aynı satırda", "a.ts", '+export const h = pgTable("hasta", { tckn: text("tckn") });'],
    ["Mongoose, aynı satırda", "a.js", "+const hastaSchema = new Schema({ tckn: String });"],
    ["Sequelize, aynı satırda", "a.js", '+const Hasta = db.define("hasta", { tckn: DataTypes.STRING });'],
    ["Knex, aynı satırda", "a.js", '+knex.schema.createTable("hasta", (t) => { t.string("tckn"); });'],
    ["TypeORM göçü", "a.ts", '+await q.addColumn("hasta", new TableColumn({ name: "tckn", type: "varchar" }));'],
    ["TypeORM göçü, çok satır", "a.ts", ' await q.createTable(new Table({\n   name: "hasta",\n   columns: [\n+    { name: "tckn", type: "varchar" },'],
    ["Kysely", "a.ts", ' await db.schema.alterTable("hasta")\n+  .addColumn("tckn", "text")'],
    ["Drizzle, özel tür", "a.ts", ' export const h = pgTable("hasta", {\n   id: serial("id"),\n+  tckn: sifreliMetin("tckn").notNull(),\n });'],
    ["Mongoose, özel tür", "a.js", " const hastaSchema = new Schema({\n   ad: String,\n+  tckn: { type: SifreliMetin, required: true },\n });"],
    ["Django, özel alan", "models.py", " class Hasta(models.Model):\n+    tckn = EncryptedCharField(max_length=11)"],
    ["Django, başka taban", "models.py", " class Hasta(ZamanliModel):\n     ad = models.CharField(max_length=80)\n+    tckn = SifreliCharField(max_length=11)"],
    ["Tortoise", "models.py", " class Hasta(Model):\n+    tckn = fields.CharField(max_length=11)"],
  ])("okunan_catida_taninmayan_yazim_soylenir: %s", (_ad, yol, govde) => {
    expect(bicimCoz(dosya(yol, govde)).kismen).toMatch(/^kısmen okundu: /);
  });

  test.each([
    ["Drizzle dizinleri", "a.ts", ' export const h = pgTable("hasta", {\n+  boy: integer("boy"),\n+  olusma: timestamp("olusma").defaultNow().$onUpdate(() => new Date()),\n }, (t) => ({\n+  ix: index("ix").on(t.boy),\n }));'],
    ["Drizzle, üçüncü değer aynı girintide", "a.ts", ' export const h = pgTable(\n   "hasta",\n   {\n     boy: integer("boy"),\n   },\n   (t) => ({\n+    ix: uniqueIndex("ix").on(t.boy),\n+    pk: primaryKey({ columns: [t.boy] }),\n   }),\n );'],
    ["Sequelize seçenekleri", "a.js", ' const Hasta = db.define("hasta", {\n   boy: {\n     type: DataTypes.INTEGER,\n+    validate: { min: 1 },\n+    defaultValue: sifir(),\n   },\n }, {\n+  hooks: { beforeCreate: (x) => x },\n+  timestamps: true,\n });'],
    ["Mongoose seçenekleri", "a.js", " const s = new Schema({\n   boy: {\n     type: Number,\n+    get: yuvarla,\n+    min: 0,\n   },\n }, { timestamps: true });"],
    ["ilişki", "a.ts", ' export const h = pgTable("hasta", {\n   id: serial("id"),\n });\n+export const r = relations(h, ({ many }) => ({\n+  randevular: many(randevu),\n+}));'],
    ["Django formu ve sunucu alanı", "forms.py", " class HastaForm(forms.ModelForm):\n+    ad = forms.CharField()\n class HastaSerializer(serializers.ModelSerializer):\n+    ad = serializers.CharField()\n class Hasta(BaseModel):\n+    ad = Field(default='')"],
    ["Django yöneticisi ve ilişkisi", "models.py", " class Hasta(models.Model):\n+    objects = HastaManager()\n+    etiketler = models.ManyToManyField(Etiket)\n+    BOY = 5"],
  ])("okunan_catida_alan_olmayan_satir_soylenmez: %s", (_ad, yol, govde) => {
    expect(bicimCoz(dosya(yol, govde)).kismen).toBeNull();
  });

  test("dizedeki_parantez_sonraki_alanlari_dusurmez", () => {
    const s = bicimCoz(dosya("hasta.ts", ' @Entity("hastalar")\n export class Hasta {\n+  @Column({ comment: "11 hane :(" })\n+  tckn: string;\n+  @Column({ name: \'e_posta\', comment: \')\' })\n+  email: string;\n+  @Column() // eski :(\n+  boy: number;'));
    expect(adlar(s)).toEqual(["hastalar.tckn", "hastalar.e_posta", "hastalar.boy"]);
    expect(s.kismen).toBeNull();
  });

  test("cok_satirli_bezek_okunur", () => {
    const s = bicimCoz(dosya("hasta.ts", ' @Entity("hastalar")\n export class Hasta {\n+  @Column({\n+    type: "varchar",\n+    name: "e_posta",\n+  })\n+  email: string;\n+  @Column({\n+    type: "int",\n+  })\n+  boy: number;'));
    expect([yerler(s), s.kismen]).toEqual([["hastalar.e_posta:7", "hastalar.boy:11"], null]);
  });

  test("kapanmayan_bezek_soylenir", () => {
    const uzun = Array.from({ length: 30 }, (_, i) => `+    secenek${i}: x,`).join("\n");
    const s = bicimCoz(dosya("hasta.ts", ` @Entity("hastalar")\n export class Hasta {\n+  @Column({\n${uzun}\n+  @Column()\n+  tckn: string;`));
    expect(s.kismen).toMatch(/^kısmen okundu: /);
  });

  test("geri_alma_bolumu_baslikta: sütun yeni sayılmaz", () => {
    for (const [yol, govde, baslik] of [
      ["alembic/versions/1.py", '     bind = op.get_bind()\n+    op.add_column("hasta", sa.Column("tckn", sa.String()))', "def downgrade():"],
      ["migrations/1.js", '   knex.schema.table("hasta", (t) => {\n+    t.string("tckn");', "exports.down = async (knex) => {"],
    ] as const) {
      const s = bicimCoz(dosya(yol, govde, baslik, 30));
      expect([adlar(s), adlar({ tablolar: s.geriAlma })]).toEqual([[], ["hasta.tckn"]]);
    }
    // başlıktaki geri alma, parçanın içindeki ileri bölüme uzanmaz
    expect(adlar(bicimCoz(dosya("1.py", ' def upgrade():\n+    op.add_column("hasta", sa.Column("tckn", sa.String()))', "def downgrade():", 30)))).toEqual(["hasta.tckn"]);
  });
});

describe("paket dosyaları", () => {
  test("okunmayan_paket_dosyasi_soylenir", () => {
    for (const yol of ["package.yaml", "Ornek.podspec", "build.sbt"]) expect([yol, bicimCoz(yeniDosya(yol, 'ornek: "1.0"')).taninmayanSema]).toEqual([yol, true]);
  });

  test("package_json_etiket_ve_esit_surum: bölümü görünmeyen parça", () => {
    const s = bicimCoz(dosya("package.json", '     "react": "^18.0.0",\n+    "ornek-a": "beta",\n+    "ornek-b": "=2.0.0",\n+    "env": "dev",\n     "zod": "^3.0.0"', "", 20));
    expect(s.paketler).toEqual(["ornek-a", "ornek-b"]);
  });

  test("package_json_yalniz_bagimliliklar", () => {
    const s = bicimCoz(yeniDosya("web/package.json", `
{
  "name": "ornek",
  "version": "1.0.0",
  "packageManager": "pnpm@9.1.0",
  "scripts": { "stripe": "stripe listen", "posthog": "1.2.3" },
  "engines": { "node": ">=20" },
  "dependencies": {
    "posthog-js": "^1.200.0",
    "@sentry/node": "8.0.0",
    "ortak": "workspace:*",
    "analitik": "npm:mixpanel-browser@^2.0.0"
  },
  "devDependencies": {
    "vitest": "^3.0.0"
  },
  "peerDependenciesMeta": { "react": { "optional": true } },
  "pnpm": { "overrides": { "twilio": "5.0.0" } }
}
`));
    expect(s.bicim).toBe("package_json");
    expect(s.paketler).toEqual(["posthog-js", "@sentry/node", "ortak", "mixpanel-browser", "vitest"]);
    expect(s.paketSatirlari).toEqual([8, 9, 10, 11, 14]);
    // başka paketin sürümünü ezen bölüm bağımlılık eklemez; bölüm kapanınca sayım sürer
    const ezen = '{\n  "overrides": { "a": { "dependencies": { "posthog": "1.0.0" } } },\n  "dependencies": { "stripe": "1.0.0" }\n}';
    expect(bicimCoz(yeniDosya("package.json", ezen)).paketler).toEqual(["stripe"]);
  });

  test("yarim_json_parcasi_okunur", () => {
    const s = bicimCoz(dosya("package.json", '\n     "next": "15.0.0",\n+    "posthog-js": "^1.200.0",\n-    "react": "^18.0.0",\n+    "react": "^19.0.0"\n   },\n   "devDependencies": {\n+    "typescript": "~5.9.0"\n   }\n', "", 20));
    expect(s.paketler).toEqual(["posthog-js", "react", "typescript"]);
    expect(s.silinen.paketler).toEqual(["react"]);
    // bölümü görünmeyen parçada sürüm biçiminde olmayan değer ve bilinen üst alanlar paket değildir
    expect(bicimCoz(dosya("package.json", '\n     "build": "next build",\n+    "stripe": "stripe listen",\n   },\n+  "version": "1.2.0",\n+  "packageManager": "pnpm@9.0.0",\n')).paketler).toEqual([]);
    expect(bicimCoz(dosya("package.json", '\n   "name": "ornek",\n-  "version": "1.1.0",\n+  "version": "1.2.0",\n   "private": true,\n')).paketler).toEqual([]);
  });

  test("requirements_surum_ve_yorum", () => {
    const metin = `
# analitik: mixpanel
posthog==3.1.0  # ürün analitiği
sentry-sdk[django]>=2.0 ; python_version >= "3.10"
Boto3~=1.34
openai
-r ortak.txt
--extra-index-url https://paket.ornek-depo.com/simple
twilio==9.0.0 \\
    --hash=sha256:0000
git+https://github.com/ornek/arac.git#egg=arac
ozel @ https://dosya.ornek-depo.com/ozel.whl
`;
    const s = bicimCoz(yeniDosya("requirements.txt", metin));
    expect(s.bicim).toBe("requirements");
    expect(s.paketler).toEqual(["posthog", "sentry-sdk", "Boto3", "openai", "twilio", "arac", "ozel"]);
    for (const yol of ["requirements-dev.txt", "requirements/base.txt", "requirements.in", "api/dev-requirements.txt"]) expect([yol, bicimCoz(yeniDosya(yol, "posthog==3.1.0")).paketler]).toEqual([yol, ["posthog"]]);
    expect(bicimCoz(yeniDosya("notlar.txt", "posthog==3.1.0")).bicim).toBeNull();
  });

  test("pyproject_iki_bicim (PEP 621, Poetry)", () => {
    const pep = bicimCoz(yeniDosya("pyproject.toml", `
[build-system]
requires = ["setuptools>=61"]
[project]
name = "ornek"
requires-python = ">=3.11"
dependencies = [
  "posthog>=3.0",
  "sentry-sdk[django]>=2",  # hata izleme
]
[project.optional-dependencies]
odeme = ["stripe>=8", "iyzipay"]
[dependency-groups]
dev = ["pytest>=8"]
[tool.ruff.lint]
select = ["E501", "F"]
`));
    expect(pep.bicim).toBe("pyproject");
    expect(pep.paketler).toEqual(["posthog", "sentry-sdk", "stripe", "iyzipay", "pytest"]);
    const poetry = bicimCoz(yeniDosya("pyproject.toml", `
[tool.poetry]
version = "1.0.0"
[tool.poetry.dependencies]
python = "^3.11"
posthog = "^3.0"
sentry-sdk = { version = "^2.0", extras = ["django"] }
[tool.poetry.group.dev.dependencies]
pytest = "^8.0"
[tool.poetry.dependencies.boto3]
version = "^1.34"
[tool.black]
line-length = 100
`));
    expect(poetry.paketler).toEqual(["posthog", "sentry-sdk", "pytest", "boto3"]);
    expect(poetry.paketSatirlari).toEqual([5, 6, 8, 9]);
  });

  test("yarim_toml_parcasi_okunur", () => {
    expect(bicimCoz(dosya("pyproject.toml", '\n   "httpx>=0.27",\n+  "posthog",\n   "uvicorn",\n', "dependencies = [")).paketler).toEqual(["posthog"]);
    expect(bicimCoz(dosya("pyproject.toml", '\n   "E4",\n+  "E501",\n', "select = [")).paketler).toEqual([]);
    expect(bicimCoz(dosya("pyproject.toml", '\n httpx = "^0.27"\n+posthog = "^3.0"\n+line-length = 100\n \n', 'python = "^3.11"')).paketler).toEqual(["posthog"]);
    expect(bicimCoz(yeniDosya("Pipfile", '[packages]\nposthog = "*"\n[requires]\npython_version = "3.11"')).paketler).toEqual(["posthog"]);
  });
});

describe("dosyaSinifi", () => {
  test.each([
    ["package-lock.json", "kilit dosyası"],
    ["web/pnpm-lock.yaml", "kilit dosyası"],
    ["uv.lock", "kilit dosyası"],
    ["bun.lockb", "kilit dosyası"],
    ["public/js/app.min.js", "üretilmiş dosya"],
    ["dist/index.js", "üretilmiş dosya"],
    ["apps/web/.next/server.js", "üretilmiş dosya"],
    ["drizzle/meta/0001_snapshot.json", "üretilmiş dosya"],
    ["src/api.test.ts", "test"],
    ["tests/test_api.py", "test"],
    ["src/__tests__/Form.tsx", "test"],
    ["src/Form.stories.tsx", "test"],
    ["spec/models/hasta_spec.rb", "test"],
    ["README.md", "belge"],
    ["LICENSE", "belge"],
    ["docs/kurulum.rst", "belge"],
    [".github/workflows/ci.yml", "geliştirme ayarı"],
    [".npmrc", "geliştirme ayarı"],
    ["src/api.ts", null],
    ["app/vendor/page.tsx", null],
    ["requirements-test.txt", null],
    ["src/build/adres.ts", null],
    ["src/latest.ts", null],
    [".env.example", null],
    ["src/contest/kayit.tsx", null],
  ])("sinif: %s → %s", (yol, sinif) => {
    expect(dosyaSinifi(yol)).toBe(sinif);
  });
});
