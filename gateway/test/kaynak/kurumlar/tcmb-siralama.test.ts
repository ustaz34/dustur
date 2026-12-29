// `kurum: tcmb` başlık sıralaması, bölüm genişletme ve anlam kolu. Adlar ve numaralar uydurmadır; yalnız sayfanın biçimi gerçektir. AI sahtedir.

import { describe, expect, test } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { baslikAnlami } from "../../../src/araclar/baslik-anlami";
import { bolumSec } from "../../../src/tcmb";
import { html } from "../yardimci";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

const uuid = (n: number): string => `${String(n).padStart(8, "0")}-1111-4222-8333-444444444444`;
const k = (n: number): string => `tcmb:b${uuid(n)}`;
const satir = (n: number, ad: string): string => {
  const yol = `/wps/wcm/connect/${uuid(n)}/b.pdf?MOD=AJPERES`;
  return `<div><a href="${yol}"></a> <a href="${yol}">${ad}</a></div>`;
};
const sekme = (tur: string, ...satirlar: string[]): string => `<div data-w-tab="${tur}">${satirlar.join("")}</div>`;
const sayfa = (...govde: string[]): string => `<html><body><div id="tcmbMainContent">${govde.join("")}</div></main></body></html>`;
const bolumu = (url: string): string => (/Mevzuat\/([^/?]+)\//.exec(url)?.[1] ?? "").replaceAll("+", " ");

/** Bölüm adı → sayfa; adı yazmayan bölümde ilgisiz tek belge durur. */
function duzen(sayfalar: Record<string, string>) {
  return aracDuzeni("tcmb", ({ url }) => html(sayfalar[bolumu(url)] ?? sayfa(satir(900, "Uydurma Zeplin Talimatı"))));
}
const okunan = (d: ReturnType<typeof duzen>): string[] => d.istekler().map((i) => bolumu(i.url));

const KARARLAR = sayfa(
  sekme("Yonetmelikler", satir(1, "Ödeme Hizmetleri Örnek Yönetmeliği"), satir(2, "Ödeme Kuruluşları Örnek Lisans Yönetmeliği")),
  sekme("Karar", satir(3, "01.02.2026 - Zeta Ödeme A.Ş.’ye Faaliyet İzni Verilmesine İlişkin Karar"), satir(4, "02.02.2026 - Gama Ödeme A.Ş.’ye Faaliyet İzni Verilmesine İlişkin Karar")),
);
const HUKUMET = sayfa(
  sekme("Teblig", satir(11, "Mevduat Faiz Örnek Tebliği"), satir(12, "Zorunlu Karşılık Örnek Tebliği")),
  sekme("Karar", satir(13, "Mevduat Faiz Oranları Hakkında 2006/1 sayılı Bakanlar Kurulu Kararı")),
);
const MULGA = sayfa(
  sekme("Yonetmelikler", satir(21, "Elektronik Para Kuruluşları Örnek Yönetmeliği (Mülga)"), satir(22, "Elektronik Para Kuruluşları Örnek Yönetmeliği")),
);
const YAKIN = sayfa(
  sekme("Yonetmelikler", satir(31, "Karekod Örnek Yönetmeliği")),
  sekme("Diger Duzenleyici Dokumanlar", satir(32, "Karekod Teknik Örnek Rehberi"), satir(33, "Başka Örnek Rehber")),
);

describe("tcmb sıralaması", () => {
  test("adı sorulan şirketin kararı genel düzenlemenin arkasına atılmaz; öbür şirket kararları arkadadır", async () => {
    const z = await duzen({ "Odeme Sistemleri": KARARLAR }).ara({ sorgu: "Zeta ödeme sermayesi" });
    expect(kimlikler(z)[0]).toBe(k(3));
    const s = kimlikler(z);
    expect(s.indexOf(k(4))).toBeGreaterThan(s.indexOf(k(2)));
  });

  test("şirket kararı olmayan karar (hükümet kararı) arkaya atılmaz", async () => {
    const z = await duzen({ Bankacilik: HUKUMET }).ara({ sorgu: "bankacılık: mevduat faiz 2006 kararnamesi" });
    expect(kimlikler(z)[0]).toBe(k(13));
  });

  test.each([["yürürlükten kaldırılan elektronik para yönetmeliği"], ["yürürlükten kalkan e-para yönetmeliği"], ["eski e-para kuruluşu yönetmeliği"]])("«%s» mülgayı arar: mülga metin öndedir", async (sorgu) => {
    const z = await duzen({ "Odeme Sistemleri": MULGA }).ara({ sorgu });
    expect(kimlikler(z)).toEqual([k(21), k(22)]);
  });

  test("tam eşleşen azsa yakınlar da verilir, tam eşleşen öndedir", async () => {
    const z = await duzen({ "Odeme Sistemleri": YAKIN }).ara({ sorgu: "ödeme: karekod yönetmeliği" });
    expect(kimlikler(z)).toEqual([k(31), k(32)]);
  });
});

const DORDUNCU = sayfa(sekme("Talimatlar", satir(40, "Gergedan Zürafa Örnek Talimatı")));

describe("tcmb bölüm genişletme", () => {
  test("sonuç zayıfsa sıradaki bölümlere de bakılır, toplam en çok sekiz istek", async () => {
    const d = duzen({ "Dis Ticaret": sayfa(sekme("Talimatlar", satir(41, "Gergedan Zürafa Örnek Talimatı"))) });
    const z = await d.ara({ sorgu: "gergedan zürafa talimatı" });
    expect(kimlikler(z)[0]).toBe(k(41));
    expect(okunan(d)).toHaveLength(8);
    const uzak = duzen({ Istatistik: sayfa(sekme("Talimatlar", satir(41, "Gergedan Zürafa Örnek Talimatı"))) });
    await uzak.ara({ sorgu: "gergedan zürafa talimatı" });
    expect(okunan(uzak)).toHaveLength(8);
  });

  test("bulunan yerde durulur", async () => {
    const d = duzen({ Piyasalar: DORDUNCU });
    await d.ara({ sorgu: "gergedan zürafa talimatı" });
    expect(okunan(d)).toHaveLength(4);
  });

  test("seçilen bölümde sonuç zayıf değilse genişlemez; bölümü kullanıcı yazdıysa da", async () => {
    const d = duzen({ "Odeme Sistemleri": YAKIN });
    await d.ara({ sorgu: "karekod yönetmeliği ödeme" });
    expect(okunan(d)).toEqual(["Odeme Sistemleri"]);
    const y = duzen({});
    await y.ara({ sorgu: "kambiyo: gergedan" });
    expect(okunan(y)).toEqual(["Kambiyo"]);
  });

  test("toplu işte fazladan bölümler yalnız önbellekten okunur ve bu yazılır", async () => {
    const d = duzen({});
    (d.baglam as { eldeki?: () => undefined }).eldeki = () => undefined;
    const z = await d.ara({ sorgu: "gergedan zürafa talimatı" });
    expect(okunan(d)).toHaveLength(3);
    expect(notlar(z)).toContain("toplu sorguda kalan bölümlere gidilmez");
    expect(notlar(z)).toContain("bakılmayan: ");
  });
});

/** Sahte gömme: aynı kümeden söz taşıyan metinler aynı yöndedir. */
const YONLER = [/rating|derecelendirme/iu, /sigorta/iu];
const vektor = (metin: string): number[] => Array.from({ length: 256 }, (_, i) => (i < YONLER.length ? (YONLER[i]!.test(metin) ? 1 : 0) : i === 255 ? 0.1 : 0));
const ANLAM = sayfa(sekme("Talimatlar", satir(51, "Örnek Sigorta Şirketi Talimatı"), satir(52, "Başka Şirketi Örnek Talimatı"), satir(53, "Örnek Derecelendirme Kuruluşları Talimatı")));

function anlamli(liste: string = ANLAM) {
  const d = duzen({ "Odeme Sistemleri": liste });
  const arkada: Promise<unknown>[] = [];
  const anahtarlar: string[] = [];
  const gomulen: string[] = [];
  const kv = d.baglam.env.KUNYE_KV as unknown as { put: (k: string, v: string) => Promise<void> };
  const asil = kv.put;
  kv.put = async (k, v) => {
    if (k.startsWith("a1:")) anahtarlar.push(k);
    await asil(k, v);
  };
  const baglam = d.baglam as unknown as { arsiv: unknown; arkaPlan: (s: Promise<unknown>) => void };
  baglam.arkaPlan = (s) => void arkada.push(s);
  baglam.arsiv = { embed: async (m: string[]) => (gomulen.push(...m), m.map(vektor)) };
  return { ...d, anahtarlar, gomulen, bekle: async () => void (await Promise.all(arkada.splice(0))) };
}

describe("tcmb anlam kolu", () => {
  test("soğukta söz koluyla; başlıklar arkada a1:tcmb'ye gömülür, sonraki aramada anlamca yakın başlık öne gelir", async () => {
    const d = anlamli();
    const sorgu = "ödeme: rating firması";
    const ilk = await d.ara({ sorgu });
    expect(kimlikler(ilk)).not.toContain(k(53));
    expect(notlar(ilk)).toContain("tcmb: anlam sıralaması henüz hazır değil");
    await d.bekle();
    expect(d.anahtarlar).toEqual(["a1:tcmb"]);
    const ikinci = await d.ara({ sorgu });
    expect(kimlikler(ikinci)[0]).toBe(k(53));
    expect(notlar(ikinci)).toContain("tcmb: sorgunun hiçbir sözü hiçbir başlıkta geçmiyor; anlamca en yakın 3 belge verildi");
  });
});

describe("tcmb eslesme_belirsiz yalnız gerçekten belirsizken", () => {
  test("ilk belge en ayırt edici sözü ve sözlerin yarısını taşıyorsa uyarı yok", async () => {
    const z = await duzen({ "Odeme Sistemleri": YAKIN }).ara({ sorgu: "ödeme: karekod rehberi zeplin" });
    expect(kimlikler(z)[0]).toBe(k(32));
    expect(z.uyari).not.toContain("eslesme_belirsiz");
    expect(notlar(z)).toContain("tam eşleşme yok");
  });

  test("ilk belge sözlerin yarısını taşımıyorsa uyarı var", async () => {
    const z = await duzen({ "Odeme Sistemleri": YAKIN }).ara({ sorgu: "ödeme: gergedan zürafa rehberi" });
    expect(z.uyari).toContain("eslesme_belirsiz");
  });
});

test("adı genel bir sözle aynı olan şirketin kararı, sözlerin hepsini taşıyan düzenlemenin önüne geçmez", async () => {
  const s = sayfa(
    sekme("Talimatlar", satir(61, "Karekod Logosu Örnek Talimatı"), satir(63, "Karekod Örnek Rehberi"), satir(64, "Karekod Örnek Kuralları")),
    sekme("Karar", satir(62, "01.02.2026 - Logo Ödeme A.Ş.’ye Faaliyet İzni Verilmesine İlişkin Karar")),
  );
  const z = await duzen({ "Odeme Sistemleri": s }).ara({ sorgu: "ödeme: karekod logosu" });
  expect(kimlikler(z)[0]).toBe(k(61));
});

describe("tcmb anlam kolu: düşen gömme ve sözsüz sonuç", () => {
  test("BDDK'nın düşen gömmesi TCMB'yi durdurmaz", async () => {
    const d = anlamli();
    const baglam = d.baglam as unknown as { arsiv: { embed: (m: string[]) => Promise<number[][]> } };
    const asil = baglam.arsiv.embed;
    baglam.arsiv.embed = async () => {
      throw new Error("uydurma");
    };
    const bddk = await baslikAnlami(d.baglam as never, ["Uydurma Başlık"], "uydurma", 10_000, "bddk");
    expect(bddk).toBe("hazir_degil");
    await d.bekle().catch(() => undefined);
    expect(await baslikAnlami(d.baglam as never, ["Uydurma Başlık"], "uydurma", 10_000, "bddk")).toBe("calismadi");
    baglam.arsiv.embed = asil;
    expect(await baslikAnlami(d.baglam as never, ["Uydurma Başlık"], "uydurma", 10_000, "tcmb")).toBe("hazir_degil");
  });

  test("hiçbir söz hiçbir başlıkta yoksa anlamca en yakın en çok beş belge verilir ve bu söylenir", async () => {
    const s = sayfa(sekme("Talimatlar", ...Array.from({ length: 8 }, (_, i) => satir(70 + i, `Örnek Belge ${i}`))), sekme("Yonetmelikler", satir(80, "Örnek Derecelendirme Yönetmeliği")));
    const d = anlamli(s);
    const sorgu = "ödeme: rating firması";
    await d.ara({ sorgu });
    await d.bekle();
    const z = await d.ara({ sorgu });
    expect(z.sonuclar).toHaveLength(5);
    expect(kimlikler(z)[0]).toBe(k(80));
    expect(notlar(z)).toContain("tcmb: sorgunun hiçbir sözü hiçbir başlıkta geçmiyor; anlamca en yakın 5 belge verildi, ilgisiz olabilir");
    expect(notlar(z)).not.toMatch(/ayırt edici söz başlıklarda geçmedi|sözlerin hepsi tek başlıkta yok/);
    expect(z.uyari).toContain("eslesme_belirsiz");
  });
});

describe("iki harfli büyük kısaltma konu sözüdür", () => {
  const s = sayfa(sekme("Talimatlar", satir(91, "Örnek Ay Sonu İşlemleri Talimatı"), satir(92, "Örnek QZ İşlemleri Talimatı")));
  const ara = (sorgu: string) => duzen({ "Odeme Sistemleri": s }).ara({ sorgu });

  test.each([["ödeme: QZ işlemleri"], ["ödeme: qz işlemleri"]])("«%s»: büyük yazılan ya da başlıkta büyük geçen kısaltma sayılır", async (sorgu) => {
    expect(kimlikler(await ara(sorgu))[0]).toBe(k(92));
  });

  test("başlıkta büyük harfle geçmeyen küçük iki harfli söz sayılmaz", async () => {
    expect(kimlikler(await ara("ödeme: ay işlemleri"))).toEqual([k(91), k(92)]);
  });
});

describe("tcmb bölüm seçimi ünsüz yumuşamasını tanır", () => {
  test.each([
    ["konut fiyatı istatistiği", ["istatistik"]],
    ["zorunlu karşılığı tutma", ["bankacilik"]],
    ["bankacılığın denetimi", ["bankacilik"]],
    ["açık bankacılığı", ["odeme"]],
  ])("«%s»", (sorgu, bolumler) => {
    expect(bolumSec(sorgu).bolumler).toEqual(bolumler);
  });
});

describe("inceleme turu: not, mülga niyeti, şirket adı, büyük harf", () => {
  const ara = (sorgu: string, s: string) => duzen({ "Odeme Sistemleri": s }).ara({ sorgu });

  test("«eklendi» sayısı yalnız öne alınan ya da eklenen ana düzenlemedir; «geçen» sayısı o sözü taşıyanlardır", async () => {
    const s = sayfa(
      sekme("Teblig", ...Array.from({ length: 4 }, (_, i) => satir(110 + i, `Ödeme Kuruluşları Örnek Tebliği ${i}`))),
      sekme("Talimatlar", satir(120, "Zeplin Örnek Talimatı")),
      sekme("Yonetmelikler", satir(121, "Ödeme Kuruluşları Örnek Yönetmeliği")),
    );
    const n = notlar(await ara("ödeme: zeplin ödeme kuruluşu sermaye", s));
    expect(n).toContain("başlığında «zeplin» geçen 1 belge verildi; bölümün yürürlükteki ana düzenlemeleri de eklendi: 1; sık geçen sözlerle eşleşen 4 belge daha verildi");
  });

  const BANKNOT = sayfa(
    sekme("Yonetmelikler", satir(131, "Elektronik Para Örnek Yönetmeliği (Mülga)"), satir(132, "Eskimiş Banknotların Değiştirilmesi Örnek Yönetmeliği"), satir(133, "Elektronik Para Örnek Yeni Yönetmeliği")),
  );
  test("«eski» düzenlemeyi nitelemiyorsa mülga aranmaz", async () => {
    const z = await ara("ödeme: eski paraların değiştirilmesi için yönetmelik var mı", BANKNOT);
    expect(kimlikler(z)[0]).toBe(k(132));
  });

  test("«eski»nin yanında tek konu sözü varsa mülga aranmaz: yürürlükteki öndedir", async () => {
    const s = sayfa(sekme("Teblig", satir(134, "Elektronik Para Örnek Tebliği (Mülga)"), satir(135, "Banknotların Para Örnek Tebliği")));
    expect(kimlikler(await ara("ödeme: eski paralar hakkında tebliğ", s))[0]).toBe(k(135));
  });

  test.each([["ödeme: eski yönetmelik elektronik para"], ["ödeme: eski e-para yönetmeliği"], ["ödeme: eski elektronik para yönetmeliğinin metni"], ["ödeme: eski tarihli e-para yönetmeliği hangisiydi"]])("«%s» mülgayı arar", async (sorgu) => {
    expect(kimlikler(await ara(sorgu, BANKNOT))[0]).toBe(k(131));
  });

  test("başlıklarda çoğunlukla genel belgede geçen söz şirket adı sayılmaz", async () => {
    const s = sayfa(
      sekme("Teblig", satir(141, "Türk Lirası Örnek Tebliği"), satir(142, "Türk Lirası İşlemleri Örnek Tebliği")),
      sekme("Yonetmelikler", ...[143, 145, 146, 147].map((n) => satir(n, `Ödeme Kuruluşları Sermaye Örnek Yönetmeliği ${n}`))),
      sekme("Karar", satir(144, "01.02.2026 - Türk Zeta Ödeme Kuruluşu A.Ş.’ye Faaliyet İzni Kararı")),
    );
    expect(kimlikler(await ara("ödeme: Türk ödeme kuruluşu sermaye", s))[0]).not.toBe(k(144));
  });

  test.each([["ödeme: İHRACAT BEDELİ NE ZAMAN"], ["ödeme: Zeta A.Ş. ihracat bedeli"], ["ödeme: Zeta AŞ ihracat bedeli"]])("«%s»: soru sözü ve şirket eki konu sayılmaz", async (sorgu) => {
    const n = notlar(await ara(sorgu, sayfa(sekme("Talimatlar", satir(151, "İhracat Bedeli Örnek Talimatı")))));
    expect(n).not.toMatch(/«(?:NE|AŞ|A\.Ş\.)»/u);
  });

  test("tek tek şirket kararı, eşit eşleşen genel düzenlemenin arkasındadır", async () => {
    const s = sayfa(
      sekme("Karar", satir(161, "01.02.2026 - Gama Ödeme A.Ş.’ye Faaliyet İzni Verilmesine İlişkin Karar")),
      sekme("Yonetmelikler", satir(162, "Ödeme Faaliyet İzni Örnek Yönetmeliği")),
    );
    expect(kimlikler(await ara("ödeme: faaliyet izni", s))).toEqual([k(162), k(161)]);
  });

  test("adı değişen yürürlükteki karşılık, sözü taşımasa da mülga metinle birlikte ve ondan önce verilir", async () => {
    const s = sayfa(
      sekme(
        "Yonetmelikler",
        satir(171, "Elektronik Para Ödeme Kuruluşları Zeplin Örnek Yönetmeliği (Mülga)"),
        satir(172, "Elektronik Para Ödeme Kuruluşları Örnek Yönetmeliği"),
      ),
    );
    expect(kimlikler(await ara("ödeme: zeplin", s))).toEqual([k(172), k(171)]);
  });
});

test("yalnız bir şirket adında geçse de «Türk» şirket adı sayılmaz", async () => {
  const s = sayfa(
    sekme("Yonetmelikler", satir(181, "Ödeme Kuruluşları Sermaye Örnek Yönetmeliği")),
    sekme("Karar", satir(182, "01.02.2026 - Türk Zeta Ödeme Kuruluşu A.Ş.’ye Faaliyet İzni Kararı")),
  );
  const z = await duzen({ "Odeme Sistemleri": s }).ara({ sorgu: "ödeme: Türk ödeme kuruluşu sermaye" });
  expect(kimlikler(z)[0]).toBe(k(181));
});
