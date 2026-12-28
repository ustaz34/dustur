// Künye önbelleği testleri (Task 13) — Workers çalışma zamanında (Miniflare), tamamen yerel: KUNYE_KV yerel benzetimdir.
//
// Test yalıtımı: KV her testten önce boşaltılır (`beforeEach`).

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";

import {
  KUNYE_ANAHTAR_AZAMI_BAYT,
  KUNYE_TTL_SN,
  KUNYE_YENILEME_ESIGI_SN,
  TR_URI_KIMLIK_AZAMI,
  kunyeBul,
  kunyeKaydet,
} from "../src/kunye-onbellek";
import { Kunye, MevzuatKunye, Sonuc } from "../src/tipler";

const URI = "tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989";

function karar(kaynak: string, id: string, ek: Record<string, unknown> = {}): Kunye {
  return Kunye.parse({
    tip: "karar",
    kaynak,
    kimlik: `${kaynak}:${id}`,
    tur: kaynak === "yargitay" ? "YARGITAY" : "YARGITAYKARARI",
    mahkeme: "Yargıtay",
    daire: "9. Hukuk Dairesi",
    esas_no: "2026/6327",
    karar_no: "2026/10989",
    karar_tarihi: "2026-11-12",
    resmi_link: "https://ornek.invalid/karar",
    tr_uri: URI,
    ...ek,
  });
}

function mevzuat(): MevzuatKunye {
  return MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: "bedesten_mevzuat:104383",
    mevzuat_no: "6698",
    ad: "Kişisel Verilerin Korunması Kanunu",
    tur: "KANUN",
    resmi_link: "https://ornek.invalid/m",
    tr_uri: "tr://kanun/6698",
  });
}

async function kvBosalt(): Promise<void> {
  let imlec: string | undefined;
  do {
    const liste = await env.KUNYE_KV.list({ cursor: imlec });
    await Promise.all(liste.keys.map((k) => env.KUNYE_KV.delete(k.name)));
    imlec = liste.list_complete ? undefined : liste.cursor;
  } while (imlec !== undefined);
}

async function anahtarlar(): Promise<{ name: string; expiration?: number }[]> {
  const sonuc: { name: string; expiration?: number }[] = [];
  let imlec: string | undefined;
  do {
    const liste = await env.KUNYE_KV.list({ cursor: imlec });
    sonuc.push(...liste.keys);
    imlec = liste.list_complete ? undefined : liste.cursor;
  } while (imlec !== undefined);
  return sonuc;
}

/** `put` çağrılarını (anahtar sırasıyla) ve `get`/`getWithMetadata` okumalarını kaydeden sarmalayıcı; diğer her şeyi gerçek bağlamaya iletir. */
function sayanKv(): { env: { KUNYE_KV: KVNamespace }; yazilan: string[]; okunan: string[]; metaylaOkunan: string[] } {
  const yazilan: string[] = [];
  const okunan: string[] = [];
  const metaylaOkunan: string[] = [];
  const kaydeden = (liste: string[], ad: "put" | "get" | "getWithMetadata", hedef: KVNamespace) => (anahtar: string, ...geri: unknown[]) => {
    liste.push(typeof anahtar === "string" ? anahtar : JSON.stringify(anahtar));
    return (hedef[ad] as (...a: unknown[]) => unknown)(anahtar, ...geri);
  };
  const KUNYE_KV = new Proxy(env.KUNYE_KV, {
    get(hedef, ad) {
      if (ad === "put") return kaydeden(yazilan, "put", hedef);
      if (ad === "get") return kaydeden(okunan, "get", hedef);
      if (ad === "getWithMetadata") return kaydeden(metaylaOkunan, "getWithMetadata", hedef);
      const deger = Reflect.get(hedef, ad) as unknown;
      return typeof deger === "function" ? deger.bind(hedef) : deger;
    },
  });
  return { env: { KUNYE_KV }, yazilan, okunan, metaylaOkunan };
}

const simdiSn = () => Math.floor(Date.now() / 1000);

/** `anahtar` değerini koruyup yazım zamanı metaverisini `y` yapar (ya da `undefined` ise metaverisiz bırakır). */
async function yazimZamaniAyarla(anahtar: string, y: number | undefined): Promise<void> {
  const deger = (await env.KUNYE_KV.get(anahtar))!;
  await env.KUNYE_KV.put(anahtar, deger, { expirationTtl: KUNYE_TTL_SN, ...(y === undefined ? {} : { metadata: { y } }) });
}

beforeEach(kvBosalt);

describe("künye önbelleği", () => {
  test("test_kunye_kimlik_ve_uri_ile_bulunur", async () => {
    const k = karar("yargitay", "5f0c7a3e");
    await kunyeKaydet(env, [k]);
    expect(await kunyeBul(env, "yargitay:5f0c7a3e")).toEqual(k);
    expect(await kunyeBul(env, URI)).toEqual(k);
    expect(await kunyeBul(env, "yargitay:yok")).toBeNull();
    expect(await kunyeBul(env, "tr://yargitay/yok/2026-1/2026-2")).toBeNull();
  });

  test("anahtarlar ad alanlıdır: k:<kimlik> ve u:<tr_uri>; değer yalnız kamuya açık künyedir", async () => {
    const k = karar("yargitay", "5f0c7a3e");
    await kunyeKaydet(env, [k, mevzuat()]);
    const adlar = (await anahtarlar()).map((x) => x.name).sort();
    expect(adlar).toEqual(["k:bedesten_mevzuat:104383", "k:yargitay:5f0c7a3e", `u:${URI}`, "u:tr://kanun/6698"].sort());
    expect(JSON.parse((await env.KUNYE_KV.get("k:yargitay:5f0c7a3e"))!)).toEqual(JSON.parse(JSON.stringify(k)));
    expect(JSON.parse((await env.KUNYE_KV.get(`u:${URI}`))!)).toEqual(["yargitay:5f0c7a3e"]);
    expect(await kunyeBul(env, "tr://kanun/6698")).toEqual(mevzuat());
  });

  // Süzgeçten önce yazılmış kayıt 30 gün durur: içindeki ad okunurken kapanır, hangi yoldan sorulursa sorulsun.
  test.each([
    ["tihek", "2026-5", "İhlal Yapıldığına: Örnekad UYDURMASOY tarafından yapılan başvuru.", "İhlal Yapıldığına: […] tarafından yapılan başvuru."],
    ["tbb", "2026-907", "Örnekad UYDURMASOY hakkında disiplin cezası", null],
    ["tihek", "2026-6", "İhlal Yapıldığına: başvuran (D’UYDURMASOY) hakkında", "İhlal Yapıldığına: başvuran ([…]) hakkında"], // süzgecin 28 Aralık 2026'dan önceki hâli bunu açık bırakıyordu
    ["tbb", "2026-908", "avukat (D’UYDURMASOY) hakkında disiplin cezası", null],
  ])("süzülmeden saklanmış künyenin özeti okunurken süzülür: %s", async (kaynak, no, ham, beklenen) => {
    const uri = `tr://kurul/${kaynak}/${no}`;
    await kunyeKaydet(env, [karar(kaynak, no, { daire: ham, tr_uri: uri })]);
    expect(await env.KUNYE_KV.get(`k:${kaynak}:${no}`)).toContain("UYDURMASOY"); // depoda ham durur
    for (const anahtar of [`${kaynak}:${no}`, uri]) {
      const { daire } = (await kunyeBul(env, anahtar)) as Kunye;
      expect(daire, anahtar).not.toMatch(/Örnekad|UYDURMASOY/);
      if (beklenen !== null) expect(daire, anahtar).toBe(beklenen);
    }
  });

  test("TTL 30 gün (expirationTtl)", async () => {
    expect(KUNYE_TTL_SN).toBe(30 * 24 * 3600);
    const once = Math.floor(Date.now() / 1000);
    await kunyeKaydet(env, [karar("yargitay", "a1")]);
    const sonra = Math.floor(Date.now() / 1000);
    const anahtarlarim = await anahtarlar();
    expect(anahtarlarim).toHaveLength(2);
    for (const a of anahtarlarim) {
      expect(a.expiration, a.name).toBeGreaterThanOrEqual(once + KUNYE_TTL_SN - 2);
      expect(a.expiration, a.name).toBeLessThanOrEqual(sonra + KUNYE_TTL_SN + 2);
    }
  });

  test("tr_uri birden çok kimliğe çıkıyorsa Yargıtay kimliği tercih edilir (kayıt sırası fark etmez)", async () => {
    const bedesten = karar("bedesten", "123");
    const yargitay = karar("yargitay", "5f0c7a3e");
    await kunyeKaydet(env, [yargitay]);
    await kunyeKaydet(env, [bedesten]); // en yeni bedesten, ama Yargıtay tercih edilir
    expect((await kunyeBul(env, URI))?.kimlik).toBe("yargitay:5f0c7a3e");
    expect(JSON.parse((await env.KUNYE_KV.get(`u:${URI}`))!)).toEqual(["yargitay:5f0c7a3e", "bedesten:123"]);
    await kvBosalt();
    await kunyeKaydet(env, [bedesten, yargitay]); // aynı çağrıda
    expect((await kunyeBul(env, URI))?.kimlik).toBe("yargitay:5f0c7a3e");
    // kimlikle aramada tercih yok: ne istendiyse o
    expect((await kunyeBul(env, "bedesten:123"))?.kimlik).toBe("bedesten:123");
  });

  test("Yargıtay kaynağı yoksa en yeni kimlik; Yargıtay kaydı bozuksa ya da silinmişse sıradaki aday", async () => {
    const b1 = karar("bedesten", "1");
    const b2 = karar("bedesten", "2");
    await kunyeKaydet(env, [b1]);
    await kunyeKaydet(env, [b2]);
    expect((await kunyeBul(env, URI))?.kimlik).toBe("bedesten:2");
    await kunyeKaydet(env, [karar("yargitay", "y1")]);
    expect((await kunyeBul(env, URI))?.kimlik).toBe("yargitay:y1");
    await env.KUNYE_KV.put("k:yargitay:y1", "{bozuk json");
    expect((await kunyeBul(env, URI))?.kimlik).toBe("bedesten:2");
    await env.KUNYE_KV.delete("k:bedesten:2");
    expect((await kunyeBul(env, URI))?.kimlik).toBe("bedesten:1");
  });

  test("aynı kaynaktan tarihi farklı (ya da eksik) iki kayıt ayrı kararlardır: adres önbellekten çözülmez, kimlikle bulunur; kaynaklar arası tarih farkı aranmaz", async () => {
    for (const [bir, iki] of [["2026-06-03", "2026-07-10"], ["2026-06-03", null], [null, null]]) {
      await kvBosalt();
      await kunyeKaydet(env, [karar("bedesten", "1", { karar_tarihi: bir }), karar("bedesten", "2", { karar_tarihi: iki })]);
      expect(await kunyeBul(env, URI), `${bir} / ${iki}`).toBeNull();
      expect((await kunyeBul(env, "bedesten:1"))?.kimlik).toBe("bedesten:1");
      // Kayıtlardan birinin süresi dolmuş ya da değeri bozulmuşsa geçerli tek kimlik kalır.
      await env.KUNYE_KV.delete("k:bedesten:2");
      expect((await kunyeBul(env, URI))?.kimlik).toBe("bedesten:1");
    }
    // Karar numarası boş kayıtların (AYM bireysel başvurusu) tarihi aynı olsa da aynı karar olduğu bilinmez.
    await kvBosalt();
    await kunyeKaydet(env, [karar("aym", "1", { karar_no: null, karar_tarihi: "2026-06-03" }), karar("aym", "2", { karar_no: null, karar_tarihi: "2026-06-03" })]);
    expect(await kunyeBul(env, URI)).toBeNull();
    await kvBosalt();
    await kunyeKaydet(env, [karar("yargitay", "y1", { karar_tarihi: "2026-06-03" }), karar("bedesten", "1", { karar_tarihi: "2026-07-10" })]);
    expect((await kunyeBul(env, URI))?.kimlik).toBe("yargitay:y1");
    await kunyeKaydet(env, [karar("bedesten", "2", { karar_tarihi: "2026-06-03" })]);
    expect(await kunyeBul(env, URI)).toBeNull(); // Bedesten'de iki ayrı karar var: Yargıtay tercihi belirsizliği örtmez
  });

  test("adresten bulunan künye aynı kararın öbür kayıtlarını `es_kimlikler`de taşır (canlı birleştirme gibi); kimlikle aranan olduğu gibi döner", async () => {
    await kunyeKaydet(env, [karar("bedesten", "1"), karar("bedesten", "2", { es_kimlikler: ["korpus:yargitay:9"] })]);
    expect(await kunyeBul(env, URI)).toEqual(karar("bedesten", "2", { es_kimlikler: ["korpus:yargitay:9", "bedesten:1"] }));
    expect(await kunyeBul(env, "bedesten:1")).toEqual(karar("bedesten", "1"));
    await kunyeKaydet(env, [karar("yargitay", "y1", { es_kimlikler: ["bedesten:2"] })]);
    expect(await kunyeBul(env, URI)).toEqual(karar("yargitay", "y1", { es_kimlikler: ["bedesten:2", "bedesten:1"] }));
  });

  test("tr_uri → kimlik listesi: tekrarsız, en çok 20, en yeniler tutulur, mevcut listeyle birleşir", async () => {
    expect(TR_URI_KIMLIK_AZAMI).toBe(20);
    const kayitlar = Array.from({ length: 25 }, (_, i) => karar("bedesten", `b${i}`));
    for (const k of kayitlar.slice(0, 15)) await kunyeKaydet(env, [k]); // ayrı çağrılar: mevcutla birleşir
    await kunyeKaydet(env, kayitlar.slice(15)); // aynı çağrıda 10 öğe
    const liste = JSON.parse((await env.KUNYE_KV.get(`u:${URI}`))!) as string[];
    expect(liste).toHaveLength(20);
    expect(liste).toEqual(kayitlar.slice(5).map((k) => k.kimlik));
    // yeniden yazılan kimlik tekrarlanmaz ve en yeni olur
    await kunyeKaydet(env, [kayitlar[10]!]);
    const liste2 = JSON.parse((await env.KUNYE_KV.get(`u:${URI}`))!) as string[];
    expect(liste2).toHaveLength(20);
    expect(liste2.at(-1)).toBe("bedesten:b10");
    expect(liste2.filter((x) => x === "bedesten:b10")).toHaveLength(1);
    // aynı çağrıda aynı kimlik iki kez
    await kvBosalt();
    await kunyeKaydet(env, [kayitlar[0]!, kayitlar[1]!, kayitlar[0]!]);
    expect(JSON.parse((await env.KUNYE_KV.get(`u:${URI}`))!)).toEqual(["bedesten:b1", "bedesten:b0"]);
  });

  test("farklı tr_uri'ler ayrı listelerdedir; tr_uri'siz künye yalnız kimlikle bulunur", async () => {
    const a = karar("bedesten", "1");
    const b = karar("bedesten", "2", { tr_uri: "tr://yargitay/4-hukuk-dairesi/2026-1/2026-2", daire: "4. Hukuk Dairesi" });
    const c = karar("bedesten", "3", { tr_uri: null });
    await kunyeKaydet(env, [a, b, c]);
    expect((await kunyeBul(env, URI))?.kimlik).toBe("bedesten:1");
    expect((await kunyeBul(env, "tr://yargitay/4-hukuk-dairesi/2026-1/2026-2"))?.kimlik).toBe("bedesten:2");
    expect((await kunyeBul(env, "bedesten:3"))?.kimlik).toBe("bedesten:3");
    expect((await anahtarlar()).filter((x) => x.name.startsWith("u:"))).toHaveLength(2);
  });

  test("kimlik taşımayan (madde, doğrulama, sağlık) ya da geçersiz öğeler yazılmaz; hata fırlatılmaz", async () => {
    const madde = Sonuc.parse({ tip: "madde_dugumu", madde_id: "m5", madde_no: "5", baslik: "x" });
    const saglik = Sonuc.parse({ tip: "saglik", kaynak: "bedesten", saglik: "saglikli" });
    const bozuk = { tip: "karar", kimlik: 5 } as unknown as Sonuc;
    await kunyeKaydet(env, [madde, saglik, bozuk, null as unknown as Sonuc, karar("yargitay", "ok")]);
    expect((await anahtarlar()).map((x) => x.name).sort()).toEqual(["k:yargitay:ok", `u:${URI}`].sort());
    await kunyeKaydet(env, []);
  });

  test("süzgeçten önce saklanmış künyede görünmez karakter okunurken atılır; saklanan değer değişmez", async () => {
    const etiket = [..."yonerge"].map((c) => String.fromCodePoint(0xe0000 + c.codePointAt(0)!)).join("");
    const eski = karar("yargitay", "5f0c7a3e", { mahkeme: `Yargıtay${etiket}`, daire: "3. Hukuk\u200e Dairesi" });
    const deger = JSON.stringify(eski);
    await env.KUNYE_KV.put("k:yargitay:5f0c7a3e", deger);
    expect(await kunyeBul(env, "yargitay:5f0c7a3e")).toEqual({ ...eski, mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi" });
    expect(await env.KUNYE_KV.get("k:yargitay:5f0c7a3e")).toBe(deger);
  });

  test("bozuk ya da yabancı değer ıska sayılır: hata fırlatılmaz", async () => {
    const k = karar("yargitay", "5f0c7a3e");
    await kunyeKaydet(env, [k]);
    const kimlikAnahtari = "k:yargitay:5f0c7a3e";
    for (const kotu of ["", "{bozuk", "null", "[]", "5", '{"x":1}', JSON.stringify({ ...k, tip: "bilinmeyen" }), JSON.stringify({ ...k, resmi_link: "" })]) {
      await env.KUNYE_KV.put(kimlikAnahtari, kotu);
      expect(await kunyeBul(env, "yargitay:5f0c7a3e"), kotu).toBeNull();
      expect(await kunyeBul(env, URI), kotu).toBeNull();
    }
    // geçerli Sonuc ama başka kimliğe ait (anahtar çakışması ya da elle yazılmış): ıska
    await env.KUNYE_KV.put(kimlikAnahtari, JSON.stringify(karar("bedesten", "baska")));
    expect(await kunyeBul(env, "yargitay:5f0c7a3e")).toBeNull();
    // tr_uri'si değişmiş eski kayıt: u: listesi eskidir, aday elenir
    await env.KUNYE_KV.put(kimlikAnahtari, JSON.stringify(karar("yargitay", "5f0c7a3e", { tr_uri: "tr://yargitay/baska/2026-1/2026-2" })));
    expect(await kunyeBul(env, URI)).toBeNull();
    expect((await kunyeBul(env, "yargitay:5f0c7a3e"))?.tip).toBe("karar");
    // bozuk liste değerleri
    await env.KUNYE_KV.put(kimlikAnahtari, JSON.stringify(k));
    for (const kotu of ["", "{bozuk", "null", "{}", '"yargitay:5f0c7a3e"', "[5]", "[null]", '[["x"]]', JSON.stringify(Array(21).fill("a:b"))]) {
      await env.KUNYE_KV.put(`u:${URI}`, kotu);
      expect(await kunyeBul(env, URI), kotu).toBeNull();
    }
    // bozuk liste üzerine yazma da hata vermez: liste sıfırdan kurulur
    await env.KUNYE_KV.put(`u:${URI}`, "{bozuk");
    await kunyeKaydet(env, [k]);
    expect(JSON.parse((await env.KUNYE_KV.get(`u:${URI}`))!)).toEqual(["yargitay:5f0c7a3e"]);
  });

  test("boş ya da dize olmayan anahtar ıska sayılır", async () => {
    await kunyeKaydet(env, [karar("yargitay", "5f0c7a3e")]);
    for (const a of ["", "   ", undefined, null, 5]) expect(await kunyeBul(env, a as unknown as string)).toBeNull();
  });

  test("512 baytı aşan anahtar sha256 onaltılı özetine çevrilir", async () => {
    expect(KUNYE_ANAHTAR_AZAMI_BAYT).toBe(512);
    const uzunId = "ç".repeat(300); // 2 bayt/karakter: "k:yargitay:" + 600 bayt > 512
    const uzunKimlikli = karar("yargitay", uzunId);
    const uzunUri = `tr://yargitay/${"a".repeat(600)}/2026-1/2026-2`;
    const uzunUrili = karar("bedesten", "kisa", { tr_uri: uzunUri });
    await kunyeKaydet(env, [uzunKimlikli, uzunUrili]);
    const adlar = (await anahtarlar()).map((x) => x.name);
    for (const ad of adlar) expect(new TextEncoder().encode(ad).length, ad.slice(0, 40)).toBeLessThanOrEqual(512);
    expect(adlar.filter((a) => /^h:[0-9a-f]{64}$/.test(a)).length).toBe(2); // uzun k: ve uzun u:
    expect(adlar).toContain("k:bedesten:kisa");
    expect((await kunyeBul(env, `yargitay:${uzunId}`))?.kimlik).toBe(`yargitay:${uzunId}`);
    expect((await kunyeBul(env, uzunUri))?.kimlik).toBe("bedesten:kisa");
    // tam 512 bayt sınırda özetlenmez
    const sinir = "x".repeat(512 - "k:yargitay:".length);
    await kunyeKaydet(env, [karar("yargitay", sinir)]);
    expect((await anahtarlar()).map((x) => x.name)).toContain(`k:yargitay:${sinir}`);
    // bir bayt fazlası özetlenir
    await kunyeKaydet(env, [karar("yargitay", `${sinir}y`)]);
    expect((await kunyeBul(env, `yargitay:${sinir}y`))?.kimlik).toBe(`yargitay:${sinir}y`);
    expect((await anahtarlar()).map((x) => x.name)).not.toContain(`k:yargitay:${sinir}y`);
  });

  describe("değişmeyen değer yeniden yazılmaz (KV: anahtar başına saniyede 1 yazma sınırı)", () => {
    test("aynı künye ikinci kez kaydedilirse KV'ye yazılmaz; yazım zamanı `y` metaverisindedir", async () => {
      const { env: sarili, yazilan } = sayanKv();
      const k = karar("yargitay", "5f0c7a3e");
      const once = simdiSn();
      await kunyeKaydet(sarili, [k]);
      expect(yazilan.sort()).toEqual(["k:yargitay:5f0c7a3e", `u:${URI}`].sort());
      const sonra = simdiSn();
      for (const anahtar of yazilan) {
        const { metadata } = await env.KUNYE_KV.getWithMetadata<{ y: number }>(anahtar);
        expect(metadata?.y, anahtar).toBeGreaterThanOrEqual(once);
        expect(metadata?.y, anahtar).toBeLessThanOrEqual(sonra);
      }
      yazilan.length = 0;
      await kunyeKaydet(sarili, [k]);
      await kunyeKaydet(sarili, [k, k]);
      expect(yazilan).toEqual([]);
      expect(await kunyeBul(env, URI)).toEqual(k);
    });

    test("kaydetme anahtar başına TEK okuma yapar: `u:` listesi hem mevcut içerik hem tazelik için tek getWithMetadata ile okunur", async () => {
      const { env: sarili, okunan, metaylaOkunan } = sayanKv();
      const a = karar("bedesten", "a");
      const b = karar("bedesten", "b");
      await kunyeKaydet(sarili, [a, b]);
      expect(okunan).toEqual([]); // düz `get` yok
      expect([...metaylaOkunan].sort()).toEqual(["k:bedesten:a", "k:bedesten:b", `u:${URI}`].sort()); // her anahtar tam bir kez
      // yeniden kaydederken de aynı: yazım atlansa da okuma yine tek
      okunan.length = 0;
      metaylaOkunan.length = 0;
      await kunyeKaydet(sarili, [a, b]);
      expect(okunan).toEqual([]);
      expect(metaylaOkunan).toHaveLength(3);
      expect(new Set(metaylaOkunan).size).toBe(3);
    });

    test("yalnız değişenler yazılır: yeni kimlik, sıra değişimi, içerik değişimi", async () => {
      const { env: sarili, yazilan } = sayanKv();
      const a = karar("bedesten", "a");
      const b = karar("bedesten", "b");
      await kunyeKaydet(sarili, [a]);
      yazilan.length = 0;
      await kunyeKaydet(sarili, [a, b]); // a değişmedi; b yeni; liste [a] → [a, b]
      expect(yazilan.sort()).toEqual(["k:bedesten:b", `u:${URI}`].sort());
      yazilan.length = 0;
      await kunyeKaydet(sarili, [a]); // liste [a, b] → [b, a] (a en yeni oldu); kayıtlar değişmedi
      expect(yazilan).toEqual([`u:${URI}`]);
      yazilan.length = 0;
      await kunyeKaydet(sarili, [a]); // artık sıra aynı
      expect(yazilan).toEqual([]);
      await kunyeKaydet(sarili, [karar("bedesten", "a", { karar_tarihi: "2026-11-13" })]); // içerik değişti
      expect(yazilan).toEqual(["k:bedesten:a"]);
      expect(await kunyeBul(env, "bedesten:a")).toMatchObject({ karar_tarihi: "2026-11-13" });
    });

    test("yazım zamanı eşiği (7 gün) aşılınca, metaveri yoksa ya da geleceğe işaret ediyorsa yeniden yazılır (TTL tazelenir)", async () => {
      expect(KUNYE_YENILEME_ESIGI_SN).toBe(7 * 24 * 3600);
      const { env: sarili, yazilan } = sayanKv();
      const k = karar("yargitay", "5f0c7a3e");
      await kunyeKaydet(sarili, [k]);
      const anahtarlarim = [...yazilan];
      const durum = async (y: number | undefined) => {
        for (const a of anahtarlarim) await yazimZamaniAyarla(a, y);
        yazilan.length = 0;
        await kunyeKaydet(sarili, [k]);
        return [...yazilan].sort();
      };
      const yazilmali = [...anahtarlarim].sort();
      expect(await durum(simdiSn() - KUNYE_YENILEME_ESIGI_SN + 3600)).toEqual([]); // eşikten 1 saat gençse atlanır
      expect(await durum(simdiSn() - KUNYE_YENILEME_ESIGI_SN - 60)).toEqual(yazilmali); // eşiği 1 dakika aştı
      expect(await durum(simdiSn() - 30 * 24 * 3600)).toEqual(yazilmali);
      expect(await durum(undefined)).toEqual(yazilmali); // metaveri yok (eski sürüm yazımı)
      expect(await durum(simdiSn() + 3600)).toEqual(yazilmali); // saat kayması: gelecekteki damga güvenilmez
      // yeniden yazım damgayı tazeler
      const { metadata } = await env.KUNYE_KV.getWithMetadata<{ y: number }>(anahtarlarim[0]!);
      expect(simdiSn() - (metadata?.y ?? 0)).toBeLessThan(60);
    });

    test("saklı değer bozuksa (içerik farklı) yeniden yazılır; bozuk liste de", async () => {
      const { env: sarili, yazilan } = sayanKv();
      const k = karar("yargitay", "5f0c7a3e");
      await kunyeKaydet(sarili, [k]);
      yazilan.length = 0;
      await env.KUNYE_KV.put("k:yargitay:5f0c7a3e", "{bozuk", { expirationTtl: KUNYE_TTL_SN, metadata: { y: simdiSn() } });
      await env.KUNYE_KV.put(`u:${URI}`, "[]", { expirationTtl: KUNYE_TTL_SN, metadata: { y: simdiSn() } });
      await kunyeKaydet(sarili, [k]);
      expect(yazilan.sort()).toEqual(["k:yargitay:5f0c7a3e", `u:${URI}`].sort());
      expect(await kunyeBul(env, URI)).toEqual(k);
    });
  });

  test("depo hatası yayılır (önbellek yazımı sessizce yutulmaz)", async () => {
    const bozukEnv = {
      KUNYE_KV: new Proxy(env.KUNYE_KV, {
        get(hedef, ad) {
          if (ad === "put") return async () => Promise.reject(new Error("KV put başarısız"));
          const deger = Reflect.get(hedef, ad) as unknown;
          return typeof deger === "function" ? deger.bind(hedef) : deger;
        },
      }),
    };
    await expect(kunyeKaydet(bozukEnv, [karar("yargitay", "x")])).rejects.toThrow("KV put başarısız");
  });
});
