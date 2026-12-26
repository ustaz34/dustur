// `karar_ara` metninde konunun yanına yazılan sonuç isteği (`emsal karar`, `Yargıtay kararları`, `içtihat`) ve daire adı: neyin çıktığı, neyin süzgeç olduğu, neyin dokunulmadan kaldığı.
// Kaynağa ve arşive giden istek: karar-ara-dili.test.ts, «1c». `karsi_tez_tara`nın konusu aynı ayıklamadan geçer (`konuyuSadelestir`, en altta); giden istek ve yanıt: karsi-tez/yurut-adimlar.test.ts.

import { describe, expect, test } from "vitest";
import type { KararAraGirdisi } from "../src/federasyon";
import { GirdiHatasi } from "../src/girdi-hatasi";
import { konuyuSadelestir, metniSadelestir } from "../src/karar-metni";
import { manifestler } from "../src/manifestler";

const DUZEY: KararAraGirdisi = { mahkeme_duzeyi: ["yuksek_yargi"] };
// Düzey ayrıca yazılmaz: yüksek yargı zaten varsayılandır, yazılsaydı varsayılan kapsamın notu ve uyarısı düşmezdi.
const YARGITAY: KararAraGirdisi = { alan: ["hukuk", "ceza"] };
const DANISTAY: KararAraGirdisi = { alan: ["idare"] };

describe("dolgu sözü: baştan ya da sondan düşer, süzgeç eklenmez", () => {
  test.each([
    ["kira tespit davası emsal karar", "kira tespit davası"],
    ["kira tespit davası emsal kararı", "kira tespit davası"],
    ["kira tespit davası emsal kararlar", "kira tespit davası"],
    ["kira tespit davası emsal kararları", "kira tespit davası"],
    ["emsal karar kira tespit davası", "kira tespit davası"],
    ["Emsal Kararlar: kira tespit davası", "kira tespit davası"],
    ["işe iade örnek karar", "işe iade"],
    ["örnek kararları işe iade", "işe iade"],
    ["kıdem tazminatı içtihat", "kıdem tazminatı"],
    ["kıdem tazminatı içtihadı", "kıdem tazminatı"],
    ["kıdem tazminatı içtihatlar", "kıdem tazminatı"],
    ["kıdem tazminatı içtihatları", "kıdem tazminatı"],
    ["kıdem tazminatı emsal içtihat", "kıdem tazminatı"],
    ["kıdem tazminatı ile ilgili emsal kararlar", "kıdem tazminatı"],
    ["muris muvazaası hakkında örnek karar", "muris muvazaası"],
    ["muris muvazaası konusunda emsal karar", "muris muvazaası"],
    ["muris muvazaası konulu emsal kararlar", "muris muvazaası"],
    ["kira tespitine ilişkin içtihatlar", "kira tespitine"],
    ["kira tespitine dair emsal karar", "kira tespitine"],
    ["emsal karar kira tespiti hakkında", "kira tespiti"],
    ["kira tespiti emsal karar içtihat", "kira tespiti"], // yinelemeli
    // geride kalan bağlaç tam ifadeyi bozardı
    ["kira tespitiyle ilgili emsal kararlar", "kira tespitiyle"],
    ["kira tespiti ve emsal kararlar", "kira tespiti"],
    ["emsal kararlar ve kira tespiti", "kira tespiti"],
    ["kira tespiti hakkında - emsal karar", "kira tespiti"],
    ["kira tespiti (emsal karar)", "kira tespiti"],
    ["KIRA TESPIT DAVASI EMSAL KARARLARI", "KIRA TESPIT DAVASI"],
    ["kira tespit davasi emsal karari", "kira tespit davasi"],
    ["kira tespit davası emsal karar?", "kira tespit davası"],
    ["kira tespit davası, emsal karar", "kira tespit davası"],
    ["kira tespit davası - emsal karar", "kira tespit davası"],
    ["TBK 344 emsal karar", "TBK 344"],
    // «kesin» ve «karşı» konunun ilk sözcüğü de olur: yalnız tekil «kararı»nın ardında ona bağlıdır
    ["emsal karar kesin süre", "kesin süre"],
    ["emsal kararlar karşı dava", "karşı dava"],
    ["kira tespiti -tahliye emsal karar", "kira tespiti -tahliye"],
    ["emsal karar -tahliye kira tespiti", "-tahliye kira tespiti"], // dışlama aramaya dönmez
    // sıfat yalnız düşen sözün hemen önündeyse onunla düşer
    ["kira tespit davası güncel emsal kararlar", "kira tespit davası"],
    ["kira tespit davası son emsal karar", "kira tespit davası"],
    ["kira tespit davası yerleşik içtihat", "kira tespit davası"],
    ["güncel emsal kararlar kira tespit davası", "kira tespit davası"],
    ["son kira artışı emsal karar", "son kira artışı"],
    ["kira tespit davası yeni emsal kararlar", "kira tespit davası yeni"], // «yeni» yalnız karsi_tez_tara konusunda düşer
  ])("%s → %s", (metin, kalan) => {
    expect(metniSadelestir({ metin }).girdi).toEqual({ metin: kalan });
  });
});

describe("mahkeme: «Yargıtay kararları» ve «Danıştay kararları» düşerken süzgeç olur", () => {
  test.each<[KararAraGirdisi, KararAraGirdisi]>([
    [{ metin: "muris muvazaası Yargıtay kararları" }, { metin: "muris muvazaası", ...YARGITAY }],
    [{ metin: "Yargıtay kararı muris muvazaası" }, { metin: "muris muvazaası", ...YARGITAY }],
    [{ metin: "muris muvazaası hakkında Yargıtay kararları" }, { metin: "muris muvazaası", ...YARGITAY }],
    [{ metin: "muris muvazaası emsal Yargıtay kararı" }, { metin: "muris muvazaası", ...YARGITAY }],
    [{ metin: "muris muvazaası Yargıtay emsal kararları" }, { metin: "muris muvazaası", ...YARGITAY }],
    [{ metin: "MURİS MUVAZAASI YARGITAY İÇTİHATLARI" }, { metin: "MURİS MUVAZAASI", ...YARGITAY }],
    [{ metin: "imar planı iptali Danıştay kararları" }, { metin: "imar planı iptali", ...DANISTAY }],
    [{ metin: "Danıştay kararı imar planı iptali" }, { metin: "imar planı iptali", ...DANISTAY }],
    [{ metin: "imar plani iptali danistay karari" }, { metin: "imar plani iptali", ...DANISTAY }],
    [{ metin: "Yargıtay kararları kesin hüküm" }, { metin: "kesin hüküm", ...YARGITAY }],
    [{ metin: "muris muvazaası güncel Yargıtay kararları" }, { metin: "muris muvazaası", ...YARGITAY }],
    [{ metin: "muris muvazaası en son Yargıtay kararları" }, { metin: "muris muvazaası", ...YARGITAY }],
    [{ metin: "En güncel Danıştay kararları imar planı iptali" }, { metin: "imar planı iptali", ...DANISTAY }],
    [{ metin: "muris muvazaası son HGK kararları" }, { metin: "muris muvazaası", daire: "Hukuk Genel Kurulu" }],
    [{ metin: "vekalet ücreti Yargıtay ve Danıştay kararları" }, { metin: "vekalet ücreti" }], // iki mahkeme = varsayılan kapsamın tamamı
    // Ajanın süzgeci korunur, yalnız boş olan dolar.
    [{ metin: "muris muvazaası Yargıtay kararları", alan: ["hukuk"] }, { metin: "muris muvazaası", alan: ["hukuk"] }],
    [{ metin: "imar planı iptali Danıştay kararları", ...DUZEY }, { metin: "imar planı iptali", ...DUZEY, ...DANISTAY }],
    [{ metin: "muris muvazaası Yargıtay kararları", daire: "1. HD" }, { metin: "muris muvazaası", daire: "1. HD" }],
    [{ metin: "muris muvazaası Yargıtay kararları", bedesten_turler: ["KYB"] }, { metin: "muris muvazaası", bedesten_turler: ["KYB"] }],
  ])("%j → %j", (girdi, beklenen) => {
    expect(metniSadelestir(girdi).girdi).toEqual(beklenen);
  });

  test("ajanın süzgeciyle çelişen mahkeme adı aranan sözdür: metin olduğu gibi kalır", () => {
    const celisen: KararAraGirdisi[] = [
      { metin: "muris muvazaası Danıştay kararları", alan: ["hukuk"] },
      { metin: "vekalet ücreti Yargıtay kararları", alan: ["hukuk", "idare"] }, // Danıştay'ı da istiyor
      { metin: "vekalet ücreti Yargıtay ve Danıştay kararları", alan: ["hukuk"] }, // Danıştay aranmıyor
      { metin: "vekalet ücreti Yargıtay ve Danıştay kararları", bedesten_turler: ["DANISTAYKARAR"] },
      { metin: "vekalet ücreti Yargıtay ve Danıştay kararları", daire: "3. HD" },
      { metin: "imar planı iptali Danıştay kararları", mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }, // süzgeç istinafı elerdi
      { metin: "vekalet ücreti Yargıtay kararları", bedesten_turler: ["DANISTAYKARAR"] },
      { metin: "vekalet ücreti Yargıtay kararları", bedesten_turler: ["YARGITAYKARARI", "KYB", "DANISTAYKARAR", "ISTINAFHUKUK", "YERELHUKUK"] }, // `ictihat_ara` emsal
      { metin: "muris muvazaası Danıştay kararları", daire: "1. HD" },
      { metin: "makul süre Yargıtay kararları", mahkeme_duzeyi: ["anayasa"] },
      { metin: "kira tespiti Yargıtay kararı", mahkeme_duzeyi: ["istinaf"] },
      { metin: "kira tespiti Yargıtay kararı", mahkeme_turu: ["Asliye Ticaret"] }, // yalnız ilk derecede var
    ];
    for (const g of celisen) expect(metniSadelestir(g), JSON.stringify(g)).toEqual({ girdi: g, notlar: [], suzgec: null });
  });
});

describe("daire: baştaki ya da sondaki daire ve kurul adı `daire` süzgeci olur", () => {
  test.each<[string, string, string]>([
    ["Yargıtay 3. Hukuk Dairesi kira tespit davası", "kira tespit davası", "3. Hukuk Dairesi"],
    ["kira tespit davası Yargıtay 3. Hukuk Dairesi", "kira tespit davası", "3. Hukuk Dairesi"],
    ["3. HD kira tespit davası", "kira tespit davası", "3. Hukuk Dairesi"],
    ["3.HD kira tespit davası", "kira tespit davası", "3. Hukuk Dairesi"],
    ["Yargıtay 3. H.D., kira tespit davası", "kira tespit davası", "3. Hukuk Dairesi"],
    ["taksirle yaralama 12. CD", "taksirle yaralama", "12. Ceza Dairesi"],
    ["HGK muris muvazaası", "muris muvazaası", "Hukuk Genel Kurulu"],
    ["muris muvazaası Yargıtay Hukuk Genel Kurulu", "muris muvazaası", "Hukuk Genel Kurulu"],
    ["Danıştay 10. Daire hizmet kusuru", "hizmet kusuru", "10. Daire"],
    ["hizmet kusuru Danıştay 10. D.", "hizmet kusuru", "10. Daire"],
    ["İDDK hizmet kusuru", "hizmet kusuru", "İdare Dava Daireleri Kurulu"],
    ["Danıştay Vergi Dava Daireleri Kurulu usulsüzlük cezası", "usulsüzlük cezası", "Vergi Dava Daireleri Kurulu"],
    ["YARGITAY 3. HUKUK DAIRESI KIRA TESPIT DAVASI", "KIRA TESPIT DAVASI", "3. Hukuk Dairesi"],
    ["Yargıtay 3. Hukuk Dairesi kesin hüküm", "kesin hüküm", "3. Hukuk Dairesi"],
    ["HGK karşı dava harcı", "karşı dava harcı", "Hukuk Genel Kurulu"],
    // yanındaki madde, bent ya da derece numarası ikinci daire değildir
    ["haksız fiil TBK 49, 4. HD", "haksız fiil TBK 49", "4. Hukuk Dairesi"],
    ["menfi tespit İİK 72, 19. HD", "menfi tespit İİK 72", "19. Hukuk Dairesi"],
    ["9. HD, 25. madde haklı fesih", "25. madde haklı fesih", "9. Hukuk Dairesi"],
    ["1. HD, 1. derece mirasçı", "1. derece mirasçı", "1. Hukuk Dairesi"],
    // «Yargıtay» yazıldıysa önündeki il konunun parçasıdır
    ["satış vaadi İstanbul Yargıtay 14. HD", "satış vaadi İstanbul", "14. Hukuk Dairesi"],
    // Ardındaki «kararı/kararları» daire adıyla birlikte düşer; dolgu ve daire birlikte de yazılabilir.
    ["kira tespit davası Yargıtay 3. Hukuk Dairesi kararları", "kira tespit davası", "3. Hukuk Dairesi"],
    ["HGK kararı muris muvazaası", "muris muvazaası", "Hukuk Genel Kurulu"],
    ["muris muvazaası hakkında HGK kararları", "muris muvazaası", "Hukuk Genel Kurulu"],
    ["Yargıtay 3. Hukuk Dairesi kira tespit davası emsal karar", "kira tespit davası", "3. Hukuk Dairesi"],
    ["emsal karar 3. HD kira tespit davası", "kira tespit davası", "3. Hukuk Dairesi"],
  ])("%s → %s, daire: %s", (metin, kalan, daire) => {
    expect(metniSadelestir({ metin }).girdi).toEqual({ metin: kalan, daire });
  });

  test("`daire` doluysa: aynıysa ad yalnız metinden çıkar, farklıysa ya da tanınmıyorsa metne dokunulmaz", () => {
    expect(metniSadelestir({ metin: "Yargıtay 3. Hukuk Dairesi kira tespiti", daire: "3. HD" }).girdi).toEqual({ metin: "kira tespiti", daire: "3. HD" });
    for (const daire of ["6. HD", "İstanbul Bölge Adliye Mahkemesi 3. Hukuk Dairesi"]) {
      const g = { metin: "Yargıtay 3. Hukuk Dairesi kira tespiti", daire };
      expect(metniSadelestir(g), daire).toEqual({ girdi: g, notlar: [], suzgec: null });
    }
  });

  test("ajanın düzey ya da alan süzgeciyle çelişen daire adı aranan sözdür", () => {
    const celisen: KararAraGirdisi[] = [
      { metin: "12. CD taksirle yaralama", alan: ["hukuk"] },
      { metin: "3. HD kira tespiti", mahkeme_duzeyi: ["istinaf"] },
      { metin: "3. HD kira tespiti", mahkeme_turu: ["Asliye Ticaret"] },
      { metin: "HGK ifade özgürlüğü", mahkeme_duzeyi: ["anayasa"] },
      { metin: "ecrimisil 3. HD", mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }, // istinafın da 3. Hukuk Dairesi vardır
      { metin: "Yargıtay 3. Hukuk Dairesi ecrimisil", mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }, // süzgeç, istenen istinafı elerdi
      { metin: "kira tespiti 3. HD", bedesten_turler: ["ISTINAFHUKUK"] },
      { metin: "kira tespiti 3. HD", bedesten_turler: ["YARGITAYKARARI", "DANISTAYKARAR"] },
      { metin: "kira tespiti 3. HD", bedesten_turler: ["DANISTAYKARAR"] },
    ];
    for (const g of celisen) expect(metniSadelestir(g), JSON.stringify(g)).toEqual({ girdi: g, notlar: [], suzgec: null });
    expect(metniSadelestir({ metin: "3. HD kira tespiti", alan: ["hukuk", "ceza"] }).girdi).toEqual({ metin: "kira tespiti", alan: ["hukuk", "ceza"], daire: "3. Hukuk Dairesi" });
    expect(metniSadelestir({ metin: "3. HD kira tespiti", bedesten_turler: ["YARGITAYKARARI", "KYB"] }).girdi).toEqual({ metin: "kira tespiti", bedesten_turler: ["YARGITAYKARARI", "KYB"], daire: "3. Hukuk Dairesi" });
  });

  test("Bedesten'in yüksek yargı türlerinin hepsi mahkemesine bağlıdır (manifest)", () => {
    const kapsam = manifestler.kaynaklar["bedesten"]!.kapsam.filter((k) => k.mahkeme_duzeyi === "yuksek_yargi");
    expect(kapsam.length).toBeGreaterThan(0);
    for (const k of kapsam) for (const tur of k.bedesten_tur ?? []) expect(metniSadelestir({ metin: `kira tespiti ${k.alan === "idare" ? "Danıştay" : "Yargıtay"} kararları`, bedesten_turler: [tur] }).girdi.metin, tur).toBe("kira tespiti");
  });

  test.each([
    ["işe iade 9. ve 22. Hukuk Dairesi", "9. ve 22. Hukuk Dairesi"],
    ["işe iade 9. ve 22. Hukuk Dairesi emsal karar", "9. ve 22. Hukuk Dairesi"],
    ["9. HD, 22. HD işe iade", "9. HD, 22. HD"],
    ["işe iade 9. HD / 22. HD", "9. HD / 22. HD"],
    ["9., 22. HD işe iade", "9., 22. HD"],
    ["işe iade Yargıtay 9. veya 22. HD kararları", "9. veya 22. HD"],
    ["HGK ve 9. HD işe iade", "HGK ve 9. HD"],
    ["işe iade Yargıtay 9. Hukuk ve 12. Ceza Dairesi", "9. Hukuk ve 12. Ceza Dairesi"],
    ["HGK kira tespiti 3. HD", "HGK kira tespiti 3. HD"],
    ["Danıştay 3. Daire ve 9. Daire vergi ziyaı cezası", "Danıştay 3. Daire ve 9. Daire"],
    ["vergi ziyaı cezası Danıştay 3. Daire ve 9.", "Danıştay 3. Daire ve 9"],
    ["3. HD kira tespiti İstanbul BAM 35. HD", "3. HD kira tespiti İstanbul BAM 35. HD"], // istinafın dairesi
  ])("birden çok daire adı: metne hiç dokunulmaz, not söyler: %s", (metin, soz) => {
    const g = { metin };
    const r = metniSadelestir(g);
    expect(r.girdi).toBe(g);
    expect(r.suzgec).toBeNull();
    expect(r.notlar).toEqual([`metin: «${soz}» birden çok daire adı olarak okundu: süzgeç kurulmadı, metin yazıldığı gibi arandı; her daire için daire alanıyla ayrı arayın`]);
  });
});

test("birden çok daire notu yalnız süzgeç kurulabilecek çağrıda düşer: süzgeci çağıran verdiyse sessizdir", () => {
  for (const suzgec of [{ daire: "9. HD" }, { mahkeme_duzeyi: ["istinaf"] }, { bedesten_turler: ["ISTINAFHUKUK"] }, { alan: ["idare"] }] as KararAraGirdisi[]) {
    const g = { metin: "9. HD, 22. HD işe iade", ...suzgec };
    expect(metniSadelestir(g), JSON.stringify(suzgec)).toEqual({ girdi: g, notlar: [], suzgec: null });
  }
});

/** Dolgu ya da süzgeç sanılabilecek konular: metin de girdi nesnesi de aynen kalır. */
const DUSMEYENLER: readonly string[] = [
  "emsal ücret",
  "kira tespit davası emsal",
  "kira tespit davası mahkeme kararları",
  "kira tespit davası güncel kararlar",
  "mülkiyet hakkı AYM kararları",
  "Danıştay imar para cezası",
  "emsal ücret araştırması",
  "emsal kira bedeli",
  "yabancı mahkeme kararı",
  "yabancı mahkeme kararının tenfizi",
  "kesinleşmiş yargı kararı",
  "içtihadı birleştirme",
  "içtihadı birleştirme kararı",
  "içtihat değişikliği",
  "hakem kararı",
  "yürütmenin durdurulması kararı",
  "genel kurul kararının iptali",
  "Yargıtay bozma kararı",
  "mahkeme kararı",
  "karar düzeltme",
  // ek almış biçim
  "Yargıtay kararının bağlayıcılığı",
  "emsal kararın bağlayıcılığı",
  "HGK kararının bağlayıcılığı",
  "Hukuk Genel Kurulu kararlarının bağlayıcılığı",
  "Yargıtay 3. Hukuk Dairesinin görüşü",
  // ardındaki söze bağlı
  "Yargıtay kararları ile çelişen hüküm",
  "Yargıtay kararları arasındaki çelişki",
  "Yargıtay kararı üzerine yeniden yargılama",
  "Yargıtay kararı aleyhine bireysel başvuru",
  "Yargıtay kararları hakkında eleştiri yazısı",
  "Yargıtay kararına karşı karar düzeltme",
  "Yargıtay kararı karşı oy gerekçesi",
  "Yargıtay kararı sonrası yeniden yargılama",
  "Yargıtay kararı uyarınca verilen hüküm",
  "HGK kararı gereği yapılacak işlem",
  "HGK görüşü bağlayıcı mı",
  "HGK kararı doğrultusunda ıslah",
  "Yargıtay 3. Hukuk Dairesi ile 6. Hukuk Dairesi arasındaki görüş farkı",
  // dolgu düşmediyse bağlaç da düşmez; ortadaki söz konunun parçasıdır
  "kira tespiti hakkında",
  "kira tespiti ile ilgili",
  "kira emsal karar tespiti",
  // geriye aranacak söz kalmıyor
  "emsal karar",
  "Yargıtay kararları",
  "hakkında emsal karar",
  "Yargıtay 3. Hukuk Dairesi",
  "HGK kararları",
  "-tahliye emsal karar",
  // tırnak ve işaret ajanın kendi sorgusudur
  '"kira tespit davası" emsal karar',
  "“kira tespit davası” Yargıtay kararları",
  "kira tespiti +emsal +karar",
  "kira tespiti emsal -karar",
  "muris muvazaası -HGK",
  // numara taşıyan metin
  "Yargıtay 3. HD 2019/1234 E. kira tespiti",
  "HGK 2017/4-1234 emsal karar",
  "Yargıtay 3. HD 2019 / 1234 E. kira tespiti",
  // başka kurul, var olmayan ya da daire olduğu belirsiz ad
  "muris muvazaası İçtihadı Birleştirme Hukuk Genel Kurulu",
  "Yargıtay İçtihadı Birleştirme Ceza Genel Kurulu suçta tekerrür",
  "bandrolsüz 50 CD",
  "bandrolsüz 20 CD",
  "24. HD kira tespiti",
  "taksirle yaralama 24. Ceza Dairesi",
  "Danıştay 18. Daire hizmet kusuru",
  "kira tespiti İzmir 14. HD", // istinafın da 14. Hukuk Dairesi vardır
  "istinaf başvurusu süre 3. HD",
  "firar suçu Askeri Yargıtay kararları",
  "firar suçu Askeri Yargıtay 3. Ceza Dairesi",
  "görev uyuşmazlığı Danıştay Yargıtay 14. HD",
  // öbür mahkeme ya da daire de anılıyor: süzgeç onu gizlerdi
  "3. HD kira tespiti Danıştay kararları",
  "Danıştay kararları kira tespiti 3. HD",
  "Danıştay görüşü imar planı Yargıtay kararları",
  "HGK -tahliye",
  // «karar» konunun kendi adı ya da geriye tek sözcük kalıyor
  "emsal karar araştırması",
  "müstakar içtihat",
  "ecrimisil emsal karar",
  "ecrimisil Yargıtay kararları",
  "ecrimisil HGK emsal karar",
  "kira -tahliye emsal karar",
  "emsal karar niteliği",
  "emsal karar araştırması yapılması",
  "Yargıtay kararı bağlayıcılığı",
  "Yargıtay kararı kesin mi",
  "HGK kararı kesin mi",
  "kesinleşmiş Yargıtay kararı",
  "çelişkili Yargıtay kararları",
  // daire adı değil
  "kat karşılığı inşaat 3 daire",
  "müteahhide bırakılan 5 daire",
  "kira tespiti İstanbul BAM 9. Hukuk Dairesi",
  "kira tespiti Ankara Bölge Adliye Mahkemesi 5. HD",
  "kira tespiti Danıştay 9. Hukuk Dairesi",
];

describe("düşmeyenler", () => {
  test.each(DUSMEYENLER)("%s", (metin) => {
    const g = { metin };
    const r = metniSadelestir(g);
    expect(r.girdi).toBe(g); // aynı nesne: giden istek değişemez
    expect(r.notlar).toEqual([]);
  });

  test("okunamayan dışlama burada da aynı girdi hatasıdır", () => {
    for (const metin of ["kira NOT tahliye emsal karar", "kira !tahliye emsal karar"]) expect(() => metniSadelestir({ metin }), metin).toThrow(GirdiHatasi);
  });

  test("metinsiz arama", () => {
    const g = { esas_no: "2024/1", daire: "3. HD" };
    expect(metniSadelestir(g)).toEqual({ girdi: g, notlar: [], suzgec: null });
  });
});

describe("notlar", () => {
  test("neyin aranmadığını, hangi süzgecin metinden kurulduğunu ve nasıl kaldırılacağını söyler", () => {
    const sonuc = (g: KararAraGirdisi) => { const { notlar, suzgec } = metniSadelestir(g); return { notlar, suzgec }; };
    const KALDIR = "süzgeci kaldırmak için adı metinden çıkarın";
    expect(sonuc({ metin: "kira tespit davası ile ilgili Emsal Kararlar" })).toEqual({ suzgec: null, notlar: ["metin: «ile ilgili Emsal Kararlar» aranmadı; aramak için tırnak içinde yazın"] });
    expect(sonuc({ metin: "emsal karar kira tespiti hakkında" }).notlar).toEqual(["metin: «emsal karar» aranmadı; aramak için tırnak içinde yazın", "metin: «hakkında» aranmadı; aramak için tırnak içinde yazın"]);
    expect(sonuc({ metin: "imar planı iptali hakkında Danıştay kararları" })).toEqual({ suzgec: 'alan: ["idare"]', notlar: [`metin: «hakkında Danıştay kararları» aranmadı, süzgeç metinden kuruldu: alan: ["idare"]; ${KALDIR}`] });
    expect(sonuc({ metin: "Yargıtay 3. Hukuk Dairesi kira tespit davası emsal karar" })).toEqual({
      suzgec: "daire: 3. Hukuk Dairesi",
      notlar: ["metin: «emsal karar» aranmadı; aramak için tırnak içinde yazın", `metin: «Yargıtay 3. Hukuk Dairesi» aranmadı, süzgeç metinden kuruldu: daire: 3. Hukuk Dairesi; ${KALDIR}`],
    });
    // Süzgeç eklenmediyse çağıranınki ya da varsayılan kapsam zaten yalnız o mahkemeyi arıyordur.
    expect(sonuc({ metin: "3. HD kira tespiti", daire: "3. Hukuk Dairesi" })).toEqual({ suzgec: null, notlar: ["metin: «3. HD» aranmadı: arama zaten onunla sınırlı"] });
    for (const suzgec of [{ alan: ["hukuk"] }, { bedesten_turler: ["YARGITAYKARARI"] }, { daire: "1. HD" }] as KararAraGirdisi[]) {
      expect(sonuc({ metin: "muris muvazaası Yargıtay kararları", ...suzgec }), JSON.stringify(suzgec)).toEqual({ suzgec: null, notlar: ["metin: «Yargıtay kararları» aranmadı: arama zaten onunla sınırlı"] });
    }
    expect(sonuc({ metin: "vekalet ücreti Yargıtay ve Danıştay kararları" })).toEqual({ suzgec: null, notlar: ["metin: «Yargıtay ve Danıştay kararları» aranmadı: arama zaten onunla sınırlı"] });
  });
});

describe("karsi_tez_tara konusu (konuyuSadelestir)", () => {
  const KALDIR = "süzgeci kaldırmak için adı konudan çıkarın";
  const kalan = (konu: string, daire?: string) => { const { notlar: _, ...r } = konuyuSadelestir(konu, daire); return r; };
  const ayni = (konu: string, daire?: string) => ({ konu, daire, suzgec: null, notlar: [] });

  test.each<[string, string, string | null]>([
    ["tahliye taahhüdü Yargıtay kararları", "tahliye taahhüdü", "Yargıtay"],
    ["Yargıtay 9. Hukuk Dairesi fazla mesai", "fazla mesai", "9. Hukuk Dairesi"],
    ["imar planı iptali Danıştay içtihatları", "imar planı iptali", "Danıştay"],
    ["emsal karar tahliye taahhüdü", "tahliye taahhüdü", null],
    ["tahliye taahhüdü içtihadı", "tahliye taahhüdü", null],
    ["Yargıtay ve Danıştay kararları vekalet ücreti", "vekalet ücreti", null], // iki mahkeme = varsayılan kapsam
    // karar_ara'dan ayrıldığı yer: kenardaki yalın mahkeme adı
    ["Danıştay imar para cezası", "imar para cezası", "Danıştay"],
    ["DANIŞTAY idari para cezası", "idari para cezası", "Danıştay"],
    ["imar para cezası Danıştay", "imar para cezası", "Danıştay"],
    ["imar para cezası, Danıştay", "imar para cezası", "Danıştay"],
    ["Yargıtay: manevi tazminat", "manevi tazminat", "Yargıtay"],
    ["Yargıtay kanun yararına bozma", "kanun yararına bozma", "Yargıtay"],
    ["Yargıtay ilamsız icra takibi", "ilamsız icra takibi", "Yargıtay"],
    ["Danıştay memur disiplin cezası", "memur disiplin cezası", "Danıştay"],
    ["Danıştay memurların yer değiştirmesi", "memurların yer değiştirmesi", "Danıştay"],
    ["Yargıtay genel kredi sözleşmesi kefalet", "genel kredi sözleşmesi kefalet", "Yargıtay"],
    ["Yargıtay 10 yıllık uzama süresi", "10 yıllık uzama süresi", "Yargıtay"],
    ["Yargıtay ve Danıştay vekalet ücreti", "vekalet ücreti", null],
    ["imar para cezası güncel Danıştay", "imar para cezası", "Danıştay"],
    // karar_ara'dan ayrıldığı yer: sondaki yalın «emsal» ve «örnek»; baştaki konunun kendisi olabilir
    ["kira tespit davası emsal", "kira tespit davası", null],
    ["kira tespit davası hakkında örnek", "kira tespit davası", null],
    ["kira tespit davası Yargıtay emsal", "kira tespit davası", "Yargıtay"],
    ["emsal kira bedeli", "emsal kira bedeli", null],
    // sondaki çoğul karar isteği, mahkemesi yazılmadan
    ["kira tespit davası mahkeme kararları", "kira tespit davası", null],
    ["kira tespit davası yargı kararları", "kira tespit davası", null],
    ["kira tespit davası yüksek yargı kararları", "kira tespit davası", null],
    ["kira tespit davası son kararlar", "kira tespit davası", null],
    ["kira tespit davası en güncel kararlar", "kira tespit davası", null],
    ["kira tespit davası yeni kararlar", "kira tespit davası", null],
    ["kira tespit davası örnek kararlar", "kira tespit davası", null],
    ["kira tespit davası güncel mahkeme kararları", "kira tespit davası", null],
    ["kira tespit davası hakkında yargı kararları", "kira tespit davası", null],
    ["kira tespit davası yeni Yargıtay kararları", "kira tespit davası", "Yargıtay"],
    ["ecrimisil mahkeme kararları", "ecrimisil", null],
    // «mahkeme» ya da «yargı» yazılmadıysa önceki söz kararın türü değil, konunun sözüdür
    ["uyuşturucu ceza güncel kararlar", "uyuşturucu ceza", null],
    ["gümrük vergi son kararlar", "gümrük vergi", null],
    ["ruhsata aykırı yeni kararlar", "ruhsata aykırı", null],
    // sondaki AYM kararları
    ["mülkiyet hakkı AYM kararları", "mülkiyet hakkı", null],
    ["mülkiyet hakkı Anayasa Mahkemesi kararları", "mülkiyet hakkı", null],
    ["mülkiyet hakkı güncel AYM içtihatları", "mülkiyet hakkı", null],
    ["mülkiyet hakkı AYM ve Yargıtay kararları", "mülkiyet hakkı", "Yargıtay"],
    ["mülkiyet hakkı Danıştay ve Anayasa Mahkemesi kararları", "mülkiyet hakkı", "Danıştay"],
    // karar_ara'dan ayrıldığı yer: tek sözcüklü konu
    ["ecrimisil Yargıtay kararları", "ecrimisil", "Yargıtay"],
    ["ecrimisil emsal karar", "ecrimisil", null],
    ["Danıştay ecrimisil", "ecrimisil", "Danıştay"],
    ["kira -tahliye emsal karar", "kira -tahliye", null],
  ])("%s → %s, süzgeç: %s", (konu, beklenen, suzgec) => {
    expect(kalan(konu)).toEqual({ konu: beklenen, daire: suzgec ?? undefined, suzgec });
  });

  test("kararın türünü söyleyen ad ve yalın «kararları» konunun kendisidir", () => {
    for (const konu of [
      "yabancı mahkeme kararları",
      "tanıma tenfiz yabancı mahkeme kararları",
      "tahkim hakem kararları",
      "hakem kararları",
      "genel kurul kararları",
      "anonim şirket genel kurul kararları",
      "yönetim kurulu kararları",
      "idare mahkemesi kararları",
      "iptal davası idari yargı kararları",
      "infaz kesinleşmiş mahkeme kararları",
      "çelişkili yargı kararları",
      "yargılamanın iadesi çelişen mahkeme kararları",
      "yargılamanın iadesi çelişen güncel mahkeme kararları",
      "çelişik mahkeme kararları",
      "birbirine aykırı mahkeme kararları",
      "bağlayıcı yargı kararları",
      "tenfiz yabancı ülke mahkeme kararları",
      "kira tespit davası kararları",
      "kira tespit davası yeni karar",
      "mahkeme kararlarının uygulanmaması",
      "mahkeme kararları kira tespiti", // yalnız sonda
      "AYM kararları mülkiyet hakkı",
      "bireysel başvuru Anayasa Mahkemesi",
      "bireysel başvuru Anayasa Mahkemesi ve kararları",
      '"kira tespiti mahkeme kararları"',
    ])
      expect(konuyuSadelestir(konu), konu).toEqual(ayni(konu));
  });

  test("AYM kararları aranmadıysa not nereden bulunacağını söyler", () => {
    const AYM = 'bu araç canlı kaynakta yalnız Yargıtay ve Danıştay kararlarını arar, AYM kararı yalnız sıcak arşivden ve mahkeme ya da daire süzgeci yokken gelir; AYM kararı için karar_ara kullanın (mahkeme_duzeyi: ["anayasa"])';
    expect(konuyuSadelestir("mülkiyet hakkı AYM kararları").notlar).toEqual([`konu: «AYM kararları» aranmadı: ${AYM}`]);
    expect(konuyuSadelestir("mülkiyet hakkı Anayasa Mahkemesi kararları", "Danıştay").notlar).toEqual([`konu: «Anayasa Mahkemesi kararları» aranmadı: ${AYM}`]);
    expect(konuyuSadelestir("mülkiyet hakkı AYM ve Yargıtay kararları").notlar).toEqual([`konu: «AYM ve Yargıtay kararları» aranmadı, süzgeç konudan kuruldu: daire: Yargıtay; ${KALDIR}`, `konu: ${AYM}`]);
    expect(konuyuSadelestir("kira tespiti yargı kararları").notlar).toEqual(["konu: «yargı kararları» aranmadı; aramak için tırnak içinde yazın"]);
  });

  test("imar emsali ve emsal kira konunun kendisidir", () => {
    for (const konu of ["imar emsal", "kat karşılığı inşaat emsal", "KAKS emsal", "TAKS emsal", "yapı emsal", "ecrimisil kira emsal"]) expect(konuyuSadelestir(konu), konu).toEqual(ayni(konu));
    expect(kalan("imar emsal karar")).toMatchObject({ konu: "imar" }); // «emsal karar» istektir
    expect(kalan("imar planı emsal")).toMatchObject({ konu: "imar planı" });
    expect(kalan("kaçak yapı örnek")).toMatchObject({ konu: "kaçak yapı" }); // yalnız «emsal»in böyle bir anlamı var
  });

  test("tırnak içindeki söz olduğu gibi kalır, dışındaki ayıklanır", () => {
    expect(kalan('"tahliye taahhüdü" Yargıtay kararları')).toEqual({ konu: '"tahliye taahhüdü"', daire: "Yargıtay", suzgec: "Yargıtay" });
    expect(kalan("emsal karar “tahliye taahhüdü” « boşanma »")).toMatchObject({ konu: "“tahliye taahhüdü” « boşanma »" });
    expect(kalan('Danıştay "imar para cezası"')).toMatchObject({ konu: '"imar para cezası"', daire: "Danıştay" });
    for (const konu of ['"Yargıtay kararları"', '"emsal karar" kira', 'kira "Yargıtay kararları"', '"kira tespiti Danıştay"', '"9. Hukuk Dairesi" fazla mesai', '" Danıştay " imar']) expect(konuyuSadelestir(konu), konu).toEqual(ayni(konu));
    // kapanmamış tırnak arama ifadesinde de tırnak sayılmaz
    expect(kalan('"tahliye taahhüdü Yargıtay kararları')).toMatchObject({ daire: "Yargıtay" });
  });

  test("daire alanı doluysa süzgeç konudan kurulmaz: aynı mahkeme ya da daireyse ad yalnız konudan çıkar, başkasıysa konuya dokunulmaz", () => {
    for (const [konu, daire, beklenen] of [
      ["Danıştay imar para cezası", "Danıştay", "imar para cezası"],
      ["Danıştay kararları imar para cezası", " DANIŞTAY ", "imar para cezası"],
      ["Yargıtay 9. Hukuk Dairesi fazla mesai", "9. HD", "fazla mesai"],
      ["fazla mesai Yargıtay kararları", "9. HD", "fazla mesai"],
      ["fazla mesai emsal karar", "Yargıtay", "fazla mesai"],
    ] as const)
      expect(kalan(konu, daire), konu).toEqual({ konu: beklenen, daire, suzgec: null });
    expect(konuyuSadelestir("Danıştay imar para cezası", "danıştay").notlar).toEqual(["konu: «Danıştay» aranmadı: arama zaten onunla sınırlı"]);
    for (const [konu, daire, ad] of [
      ["Danıştay imar para cezası", "Yargıtay", "Danıştay"],
      ["fazla mesai Danıştay kararları", "9. HD", "Danıştay kararları"],
      ["Yargıtay 9. Hukuk Dairesi fazla mesai", "22. HD", "Yargıtay 9. Hukuk Dairesi"],
      ["Danıştay imar para cezası", "Tanınmayan Kurul", "Danıştay"],
      ["mülkiyet hakkı AYM ve Yargıtay kararları", "Danıştay", "AYM ve Yargıtay kararları"],
    ] as const)
      expect(konuyuSadelestir(konu, daire), konu).toEqual({ ...ayni(konu, daire), notlar: [`konu: «${ad}» daire alanıyla uyuşmuyor: süzgeç yapılmadı, metinde arandı; adı konudan çıkarın ya da daire alanını değiştirin`] });
    // Konudan başka söz düşse de not yazılır.
    expect(konuyuSadelestir("Danıştay imar para cezası emsal karar", "Yargıtay")).toMatchObject({ konu: "Danıştay imar para cezası", notlar: [expect.stringContaining("«emsal karar» aranmadı"), expect.stringContaining("«Danıştay» daire alanıyla uyuşmuyor")] });
    // Adların biri düştüyse not kalanı anlatır: düşen söz «metinde arandı» diye anılmaz.
    expect(konuyuSadelestir("Yargıtay ve Danıştay kararları kira", "Yargıtay")).toEqual({
      ...ayni("Danıştay kararları kira", "Yargıtay"),
      notlar: ["konu: «Yargıtay ve» aranmadı: arama zaten onunla sınırlı", "konu: «Danıştay kararları» daire alanıyla uyuşmuyor: süzgeç yapılmadı, metinde arandı; adı konudan çıkarın ya da daire alanını değiştirin"],
    });
    // Konunun parçası olan ad için not düşmez.
    for (const konu of ["Danıştay üyesi hakkında soruşturma", "imar planı Danıştay görüşü iptal"]) expect(konuyuSadelestir(konu, "Yargıtay"), konu).toEqual(ayni(konu, "Yargıtay"));
    // «Yargıtay» yazılıyken konudaki dairesi aramayı daraltır
    expect(kalan("Yargıtay 9. Hukuk Dairesi fazla mesai", "Yargıtay")).toEqual({ konu: "fazla mesai", daire: "9. Hukuk Dairesi", suzgec: "9. Hukuk Dairesi" });
  });

  test("not neyin aranmadığını, hangi süzgecin kurulduğunu ve nasıl kaldırılacağını söyler", () => {
    expect(konuyuSadelestir("tahliye taahhüdü Yargıtay kararları").notlar).toEqual([`konu: «Yargıtay kararları» aranmadı, süzgeç konudan kuruldu: daire: Yargıtay; ${KALDIR}`]);
    expect(konuyuSadelestir("Danıştay imar para cezası").notlar).toEqual([`konu: «Danıştay» aranmadı, süzgeç konudan kuruldu: daire: Danıştay; ${KALDIR}`]);
    expect(konuyuSadelestir("Yargıtay 9. Hukuk Dairesi fazla mesai").notlar).toEqual([`konu: «Yargıtay 9. Hukuk Dairesi» aranmadı, süzgeç konudan kuruldu: daire: 9. Hukuk Dairesi; ${KALDIR}`]);
    expect(konuyuSadelestir("tahliye taahhüdü emsal").notlar).toEqual(["konu: «emsal» aranmadı; aramak için tırnak içinde yazın"]);
    expect(konuyuSadelestir("tahliye taahhüdü emsal karar").notlar).toEqual(["konu: «emsal karar» aranmadı; aramak için tırnak içinde yazın"]);
    expect(konuyuSadelestir("işe iade 9. ve 22. Hukuk Dairesi")).toEqual({
      ...ayni("işe iade 9. ve 22. Hukuk Dairesi"),
      notlar: ["konu: «9. ve 22. Hukuk Dairesi» birden çok daire adı olarak okundu: süzgeç kurulmadı, konu yazıldığı gibi arandı; her daire için daire alanıyla ayrı arayın"],
    });
  });

  test("geriye konu kalmıyorsa girdi hatası ne yazılacağını söyler", () => {
    for (const konu of ["Yargıtay kararları", "Danıştay", "emsal karar", "emsal", "mahkeme kararları", "güncel kararlar", "AYM kararları", "içtihat", "hakkında emsal karar", "Yargıtay 9. Hukuk Dairesi", "HGK kararları", "Yargıtay ve Danıştay kararları", "9. HD emsal karar", "-tahliye emsal karar"]) {
      let hata: unknown;
      try { konuyuSadelestir(konu); } catch (h) { hata = h; }
      expect(hata, konu).toBeInstanceOf(GirdiHatasi);
      expect((hata as GirdiHatasi).sorunlar, konu).toEqual([expect.stringMatching(/^konu: «.+» içinde aranacak konu yok: .*2–4 sözcük.*daire alanına/u)]);
      expect((hata as GirdiHatasi).message, konu).toContain(`«${konu}»`);
    }
    // Yazımı bozuk konunun hatası eskisi gibidir.
    for (const konu of ["???", "kira NOT tahliye"]) expect(() => konuyuSadelestir(konu), konu).toThrow(/^konu: (?!«)/u);
  });

  test("yalın mahkeme adı ardındaki söze bağlıysa ya da başka bir adın parçasıysa konuda kalır", () => {
    for (const konu of [
      "Yargıtay üyesi hakkında soruşturma",
      "Danıştay Başkanlığı işlemi",
      "Yargıtay Cumhuriyet Başsavcılığı itirazı",
      "Yargıtay ilamına aykırılık",
      "Danıştay savcısı düşüncesi",
      "Yargıtay C. Başsavcılığı itirazı",
      "Yargıtay C.Başsavcılığı itirazı",
      "Yargıtay Cumhuriyet savcısının görüşü",
      "Danıştay memurları",
      "Danıştay tetkik hakimi",
      "Danıştay Kanunu değişikliği",
      "Yargıtay denetimi kapsamı",
      "Yargıtay uygulaması faiz başlangıcı",
      "Yargıtay Büyük Genel Kurulu görevi",
      "Danıştay Genel Kurulu toplantısı",
      "Yargıtay ilamlarının kesinleşmesi",
      "Yargıtay 3. Hukuk Dairesinin görüşü",
      "Yargıtay 3.HD'nin görüşü",
      "Yargıtay 45. Hukuk Dairesi kira tespiti", // var olmayan daire
      "Yargıtay HGK kararının bağlayıcılığı", // kurul adı süzgeç olamadıysa kurumu da kalır
      "firar suçu Askeri Yargıtay",
      "imar planı Danıştay görüşü iptal",
    ])
      expect(konuyuSadelestir(konu), konu).toEqual(ayni(konu));
  });

  /** `karar_ara`nın dokunmadığı konulardan burada ayıklananlar: iki araç yalnız bu satırlarda ayrılır. `null`: geriye konu kalmaz. */
  const AYRILAN: Readonly<Record<string, string | null>> = {
    "Yargıtay bozma kararı": "bozma kararı",
    "Danıştay imar para cezası": "imar para cezası",
    "kira tespit davası emsal": "kira tespit davası",
    "kira tespit davası mahkeme kararları": "kira tespit davası",
    "kira tespit davası güncel kararlar": "kira tespit davası",
    "mülkiyet hakkı AYM kararları": "mülkiyet hakkı",
    "emsal karar": null,
    "Yargıtay kararları": null,
    "hakkında emsal karar": null,
    "Yargıtay 3. Hukuk Dairesi": null,
    "HGK kararları": null,
    "-tahliye emsal karar": null,
    "HGK -tahliye": null,
    '"kira tespit davası" emsal karar': '"kira tespit davası"',
    "“kira tespit davası” Yargıtay kararları": "“kira tespit davası”",
    "müstakar içtihat": "müstakar",
    "ecrimisil emsal karar": "ecrimisil",
    "ecrimisil Yargıtay kararları": "ecrimisil",
    "ecrimisil HGK emsal karar": "ecrimisil",
    "kira -tahliye emsal karar": "kira -tahliye",
    "kesinleşmiş Yargıtay kararı": "kesinleşmiş",
    "çelişkili Yargıtay kararları": "çelişkili",
  };
  test.each(DUSMEYENLER)("karar_ara'nın dokunmadığı konu: %s", (konu) => {
    const beklenen = konu in AYRILAN ? AYRILAN[konu]! : konu;
    if (beklenen === null) expect(() => konuyuSadelestir(konu)).toThrow(GirdiHatasi);
    else expect(konuyuSadelestir(konu).konu).toBe(beklenen);
  });

  test("ayrılan satırların hepsi karar_ara'nın listesindedir", () => {
    expect(Object.keys(AYRILAN).filter((k) => !DUSMEYENLER.includes(k))).toEqual([]);
  });
});
