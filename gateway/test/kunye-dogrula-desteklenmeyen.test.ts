// Tur 33 §1: `kunye_dogrula` doğrulamadığı atfı sessizce atlamaz.

import { describe, expect, test } from "vitest";

import { desteklenmeyenAtiflar, desteklenmeyenNotu } from "../src/desteklenmeyen-atif";

const say = (metin: string): Record<string, number> => Object.fromEntries(desteklenmeyenAtiflar(metin).turler);

describe("desteklenmeyenAtiflar", () => {
  test.each([
    ["Rekabet Kurulunun 26-32/939-397 sayılı kararı", { rekabet: 1 }],
    ["Reklam Kurulunun 345 sayılı toplantı kararı", { reklam: 1 }],
    ["Kişisel Verileri Koruma Kurulunun 2019/10 sayılı kararı", { kvkk: 1 }],
    ["KVKK Kurulu 12.03.2026 tarihli kararında", { kvkk: 1 }],
    ["SPK'nın 2026/92 sayılı bülteni", { spk: 1 }],
    ["RTÜK'ün 2026/12-3 sayılı kararı ve TİHEK'in 2024/5 sayılı kararı", { rtuk: 1, tihek: 1 }],
    ["AİHM 61496/08 başvuru numaralı karar", { aihm: 1 }],
    ["AİHM'in Salduz/Türkiye kararı", { aihm: 1 }],
    ["Anayasa Mahkemesi, B. No: 2019/1234", { aym: 1 }],
    ["Anayasa Mahkemesinin E. 2023/1, K. 2023/2 sayılı kararı", { aym: 1 }],
    ["Uyuşmazlık Mahkemesi 2020/15 E., 2020/20 K.", { uyusmazlik: 1 }],
    ["Ankara Bölge Adliye Mahkemesi 3. Hukuk Dairesi 2021/100 E., 2022/200 K.", { istinaf: 1 }],
    ["İstanbul BAM 12. HD, 2021/100 E.", { istinaf: 1 }],
    ["Sayıştay Temyiz Kurulunun 2020/33 sayılı kararı", { sayistay_kurul: 1 }],
    ["2019/5 sayılı Cumhurbaşkanlığı Genelgesi", { genelge: 1 }],
    ["Adalet Bakanlığının 154/1 sayılı Genelgesi", { genelge: 1 }],
    // I2: kurumların kendi numara biçimi
    ["Sermaye Piyasası Kurulunun 12.03.2026 tarihli ve 14/382 sayılı kararı", { spk: 1 }],
    ["SPK 14/382 sayılı kararı", { spk: 1 }],
    ["KİK'in 12.03.2026 tarihli ve 2023/UM.II-77 sayılı kararı", { kik: 1 }],
    ["BTK'nın 2023/DK-TED/12 sayılı kararı", { btk: 1 }],
    ["BTK'nın 2026/İK-YED/262 sayılı kararı", { btk: 1 }],
    // Numara önce
    ["2024/55 sayılı Reklam Kurulu kararı", { reklam: 1 }],
    ["Rekabet Kurulu'nun 2024/1, 2024/2 ve 2024/3 sayılı kararları", { rekabet: 3 }],
    ["BİM 3. İdari Dava Dairesi 2024/10 E.", { istinaf: 1 }],
  ])("%s", (metin, beklenen) => {
    expect(say(metin)).toEqual(beklenen);
  });

  // I1: kurum adının yakınındaki ilgisiz numara o kuruma sayılmaz.
  test.each([
    ["KVKK uyarınca açılan davada Ankara 5. İş Mahkemesinin 2022/100 E. sayılı dosyasında bilirkişi raporu alındı.", {}],
    ["AİHM kararları ışığında İstanbul 3. Asliye Ticaret Mahkemesi 2021/250 E., 2022/310 K. sayılı kararı verdi.", {}],
    ["Rekabet Kurulu soruşturması devam ederken müvekkil şirket 2023/45 sayılı ihtarnameyi gönderdi.", {}],
    ["Sayıştay raporunda değinilen uyuşmazlıkta Ankara 1. İdare Mahkemesi'nin 2022/55 E. sayılı dosyası beklenmektedir.", {}],
    ["HSK kararnamesiyle atanan hâkim, 2023/12 E. sayılı dosyada karar verdi.", {}],
    ["BİM A.Ş. hakkında 12.03.2024 tarihli karar: Reklam Kurulu 2024/55 sayılı kararıyla durdurdu.", { reklam: 1 }],
    ["AİHM'e göre taraflar arasındaki 12/24 vardiya düzeni makuldür.", {}],
    ["Danıştay 13. Dairesi, Rekabet Kurulunun 26-32/939-397 sayılı kararını iptal etti (E. 2024/1, K. 2025/2).", { rekabet: 1 }],
    ["SPK başvurusu için 12/24 sayılı ara karar beklenmektedir.", {}],
    ["2021/2 K. ve Rekabet Kurulu uygulaması", {}],
    ["2021/2 sayılı ve Rekabet Kurulu uygulaması", {}],
  ])("ilgisiz numara: %s", (metin, beklenen) => {
    expect(say(metin)).toEqual(beklenen);
  });

  test("ayrık İ (I + nokta) yerleri kaydırmaz", () => {
    expect(say(`${"I\u0307 ".repeat(40)}Rekabet Kurulu toplandı. Sonraki dosya 2024/5 E.`)).toEqual({});
  });

  test("not: sayı alt sınırdır; kapalı kurum için araç önerilmez, açılınca metin kendiliğinden değişir", () => {
    const d = desteklenmeyenAtiflar("KİK'in 2023/UM.II-77 sayılı kararı ve BTK'nın 2023/DK-TED/12 sayılı kararı; 154/1 sayılı Genelge");
    const kapali = desteklenmeyenNotu(d, true, new Set(["kik", "btk"]))!;
    expect(kapali).toContain("en az 3 atıf");
    expect(kapali).not.toContain("kurum: kik");
    expect(kapali).toContain("1 BTK kararı (bu araçlarda yok, kurumun kendi sitesinden denetleyin)");
    expect(kapali).toContain("Adalet Bakanlığı genelgesi kurum_karari_ara (kurum: cigm, higm)");
    expect(kapali).toContain("öbür kurumların genelgesi kurumun kendi sitesinde");
    expect(desteklenmeyenNotu(d, true, new Set(["kik"]))).toContain("1 BTK kararı (kurum_karari_ara, kurum: btk)");
  });

  // Tur 2 incelemesi: I3 (çok sözcüklü dava adı, Türkiye dışı devlet) ve M5.
  test.each([
    ["AİHM, Yılmaz ve Kılıç/Türkiye, Başvuru No: 68514/01, 17.07.2008.", { aihm: 1 }],
    ["AİHM'in Ahmet Yıldırım/Türkiye kararı", { aihm: 1 }],
    ["AİHM (2. Daire), 05.09.2017, Bărbulescu/Romanya, 61496/08", { aihm: 1 }],
    ["Ahmet Yıldırım/Türkiye kararında erişim engeli tartışıldı.", { aihm: 1 }],
    ["Büyük Dairenin Barbulescu v. Romanya davası, Başvuru No: 61496/08", { aihm: 1 }],
    ["AİHM başvurusu, Başvuru No: 68514/01 sayılı dosya", { aihm: 1 }],
    ["AİHM, Salduz/Türkiye, 36391/02 ve Dayanan/Türkiye, 7377/03", { aihm: 2 }],
    ["AİHM'in Salduz/Türkiye kararı (Başvuru No: 36391/02)", { aihm: 1 }],
    ["SPK, 1/3 oranındaki pay için çağrı arar.", {}],
    ["SPK'nın 2/3 çoğunluk şartı uygulanır.", {}],
    ["SPK 3/5 sayılı kararı", { spk: 1 }],
    ["Reklam Kurulunun\n354 sayılı toplantı kararı", { reklam: 1 }],
  ])("tur 2: %s", (metin, beklenen) => {
    expect(say(metin)).toEqual(beklenen);
  });

  // I4: dilbilgisinin tanımadığı yazım sessiz kalmaz; uyarı kodu ve sayı yoktur.
  test.each([
    ["SPK Kurul Karar Organı'nın 14/382 sayılı kararı", "SPK"],
    ["Sermaye Piyasası Kurulu'nun emsal nitelikteki 14/382 sayılı kararı", "SPK"],
    ["Sermaye Piyasası Kurulunun 12.03.2026 tarihli toplantısında alınan 14/382 sayılı karar", "SPK"],
    ["Reklam Kurulu'nun emsal nitelikteki 354 sayılı toplantı kararı", "Reklam Kurulu"],
    ["Rekabet Kurulunun yerleşik içtihadı bu yöndedir.", "Rekabet Kurulu"],
    ["KVKK'nın konuya ilişkin ilke kararı vardır.", "KVKK Kurulu"],
  ])("hafif kademe: %s", (metin, ad) => {
    const d = desteklenmeyenAtiflar(metin);
    expect([...d.turler]).toEqual([]);
    const not = desteklenmeyenNotu(d, true, new Set())!;
    expect(not).toMatch(/^metinde .+ kararı anılıyor olabilir; kunye_dogrula bunları denetlemez: /u);
    expect(not).toContain(ad);
    expect(not).not.toMatch(/en az|\d+ \p{Lu}/u);
  });

  test("kesin ve hafif kademe tek notta", () => {
    const not = desteklenmeyenNotu(desteklenmeyenAtiflar("Rekabet Kurulunun 26-32/939-397 sayılı kararı. Reklam Kurulunun emsal kararı da böyledir."), true, new Set())!;
    expect(not).toContain("en az 1 atıf");
    expect(not).toContain("Reklam Kurulu kararı anılıyor olabilir");
    expect(not).not.toContain("Rekabet Kurulu kararı anılıyor");
  });

  test.each([
    "KVKK uyarınca açık rıza gerekir; aksi karar geçersizdir.",
    "KVKK m. 5 işleme şartlarını sayar, şirket buna göre karar alır.",
    "SPK m. 107 piyasa dolandırıcılığını düzenler; mahkeme karar verir.",
    "6362 sayılı SPK hükümleri yönetim kurulu kararı arar.",
    "BİM A.Ş. yönetim kurulu kararıyla şube açtı.",
    "Rekabet A.Ş. genel kurul kararını tescil ettirdi.",
    "Payların 2/3 çoğunluğu ile karar alınır.",
    "Teslim adresi: Çankaya, Ankara/Türkiye.",
    "AB - Türkiye Gümrük Birliği 1995 yılında kuruldu.",
    "Sermaye Piyasası Kurulu halka arzı onaylar.",
    "Taraflar kararlı biçimde anlaştı ve Rekabet Kurulu'na bildirimde bulundu.",
  ])("sıradan cümle: ne uyarı ne not: %s", (metin) => {
    const d = desteklenmeyenAtiflar(metin);
    expect([...d.turler]).toEqual([]);
    expect(desteklenmeyenNotu(d, true, new Set())).toBeNull();
  });

  test("aynı atıf iki kez yazılsa bir sayılır; iki ayrı karar iki sayılır", () => {
    expect(say("Rekabet Kurulu 26-32/939-397. Sonra yine 26-32/939-397 ve 26-33/940-398 sayılı kararlar.")).toEqual({ rekabet: 2 });
    expect(say("AİHM, 61496/08 ve 12345/10 sayılı başvurular")).toEqual({ aihm: 2 });
  });

  test("Yargıtay ve Danıştay atfının numarası kuruma sayılmaz", () => {
    expect(say("Rekabet Kurulu kararına karşı Danıştay 13. Daire 2020/1 E., 2021/2 K. sayılı ilamı")).toEqual({});
    expect(say("Yargıtay 9. HD 2020/1 E., 2021/2 K. ve Rekabet Kurulunun 26-32/939-397 sayılı kararı")).toEqual({ rekabet: 1 });
  });

  test.each([
    "Kurul bu konuda karar verdi.",
    "Yönetim kurulu kararı olmadan sözleşme imzalanamaz.",
    "Mahkeme ara karar kurdu ve duruşmayı erteledi.",
    "Rekabet Kurulu kararları yargı denetimine tabidir.",
    "Reklam Kurulu aldatıcı reklamı durdurabilir.",
    "KVKK m. 5 açık rızayı arar.",
    "6698 sayılı Kanun uyarınca Kişisel Verileri Koruma Kurulu karar alır.",
    "4054 sayılı Kanun'un 4. maddesi Rekabet Kurulu tarafından uygulanır.",
    "Anayasa Mahkemesi bireysel başvuruda ölçülülük arar.",
    "AİHM içtihadı bu yönde gelişmiştir.",
    "AİHM, Türkiye aleyhine birçok ihlal kararı vermiştir.",
    "Sermaye Piyasası Kurulu halka arzı onaylar.",
    "Şirket yönetim kurulu 2026 yılı için karar aldı.",
    "Genelge yayımlandıktan sonra uygulama değişti.",
    "Bölge adliye mahkemesi istinaf başvurusunu reddetti.",
    "İşveren 12.03.2026 tarihli fesih kararını işçiye bildirdi.",
    "Davacı 2024/15 sayılı dosyada karar bekliyor.",
    "Disiplin kurulu 30 gün içinde karar verir.",
    "Kurum ve kuruluş yönetmelikleri Resmî Gazete'de yayımlanır.",
    "BİM mağazasından alınan ürün için tüketici hakem heyetine başvurdu.",
    "Sayıştay denetimi her yıl yapılır.",
    "Uyuşmazlık Mahkemesi görev uyuşmazlığını çözer.",
    "Taraflar 2025/2026 öğretim yılı için anlaştı.",
    "Barolar Birliği disiplin kurallarını belirler; karar kesindir.",
  ])("yanlış alarm yok: %s", (metin) => {
    expect(say(metin)).toEqual({});
  });

  test.each([
    "Müvekkile ait poliçede başvuru no: 345/24 yazılıdır.",
    "Tüketici hakem heyetine yapılan başvuru no: 345/24 reddedildi.",
    "Sigorta tahkim başvuru numarası 15/23 olan dosyada karar verildi.",
    "İlgili kurum: KVKK\n- 2023/77 sayılı icra takibi başlatıldı.",
  ])("AİHM anılmadan başvuru numarası ve ayrı liste satırı sayılmaz: %s", (metin) => {
    expect(say(metin)).toEqual({});
  });

  test("kapanan atıftan sonraki numara o kuruma sayılmaz", () => {
    expect(say("KVKK'nın 2018/10 sayılı ilke kararı ve 2019/81165 başvuru numaralı AYM kararı")).toEqual({ kvkk: 1 });
  });

  test("Sayıştay kararının olağan adı ilamdır: hafif not düşer, ilamlı icra düşürmez", () => {
    expect(desteklenmeyenAtiflar("Sayıştay 5. Dairesinin 123 sayılı ilamı uyarınca kamu zararı oluştu.").anilan).toEqual(["sayistay"]);
    expect(desteklenmeyenAtiflar("Sayıştay denetiminden sonra ilamlı icra takibi başlatıldı.").anilan).toEqual([]);
  });

  test("uzun girdide süre doğrusal kalır", () => {
    for (const parca of ["Rekabet Kurulu 2020/1 sayılı karar ", "AİHM 123/08 ", "1 sayılı ilke ", "genelge no ", "a/türkiye AİHM ", "Ahmet Yılmaz ve Ali ", "A Türkiye ", "karar SPK ", "Rekabet Kurulu karar ", "SPK, 1/2, ", "Rekabet Kurulu ve ve ve 2020/1, ", "2020/1 sayılı ve BİM '", "KİK 2023/um.ii-77 ", "SPK Ab - Türkiye; ", "AİHM Ab - Türkiye; "]) {
      const metin = parca.repeat(Math.ceil(200_000 / parca.length));
      const once = performance.now();
      desteklenmeyenAtiflar(metin);
      expect(performance.now() - once).toBeLessThan(2_000);
    }
  });
});

describe("AİHM atfında hangi araç", () => {
  const d = desteklenmeyenAtiflar("AİHM, Başvuru no: 1111/11 sayılı kararında ihlal buldu.");
  test("kaynak açıkken karar_ara, kapalıyken HUDOC", () => {
    expect(desteklenmeyenNotu(d, true, new Set(), true)).toContain('karar_ara, mahkeme_duzeyi: ["aihm"]');
    expect(desteklenmeyenNotu(d, true, new Set(), false)).toContain("bu araçlarda yok, HUDOC'tan denetleyin");
  });
});
