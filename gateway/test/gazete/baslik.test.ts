// Gazete başlığından kalemin türü, kurulun adı ve taşınan başlık işlevleri. Başlıklar gerçek kalıptadır; kişi adları uydurmadır (`Deneme ÖRNEK`).
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import { describe, expect, it } from "vitest";

import * as takip from "../../src/arsiv/takip";
import * as baslik from "../../src/gazete/baslik";
import { atiflariCikar, baslikAnahtari, degisiklikMi, degisiklikTemeli, kalemTuru, type KalemTuru, kendiNumaralari, kurulAdi, metniOkunur, mevzuatGrubu, olayKimligi, sayilariCikar } from "../../src/gazete/baslik";
import type { KalemTuru as OlaydakiTur } from "../../src/gazete/olay";
import aralik from "../fixtures/gazete/aralik-2026-basliklar.json";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("Aralık 2026'nın bütün başlıkları", () => {
  it("elle verilen etiketlerin hepsi tutar", () => {
    expect(aralik).toHaveLength(214); // 216'nın ikisi kişi adı taşır, kümeye alınmadı
    expect(aralik.filter((k) => kalemTuru(k.baslik) !== k.tur).map((k) => ({ ...k, bulunan: kalemTuru(k.baslik) }))).toEqual([]);
  });

  it("bütünüyle büyük harfle yazılsa da tür değişmez", () => {
    const buyuk = (s: string): string => s.replace(/i/g, "İ").replace(/ı/g, "I").toUpperCase();
    expect(aralik.filter((k) => kalemTuru(buyuk(k.baslik)) !== k.tur).map((k) => k.baslik)).toEqual([]);
  });

  it("başındaki çizgi ve çift boşluk türü değiştirmez", () => {
    expect(aralik.filter((k) => kalemTuru(`––  ${k.baslik.replaceAll(" ", "  ")} `) !== k.tur).map((k) => k.baslik)).toEqual([]);
  });

  it("kümede kişi adı yok: seçilme, atanma ve vekâlet kararı alınmadı", () => {
    expect(aralik.filter((k) => /seçilme|vekâlet|vekalet|atanma/iu.test(k.baslik))).toEqual([]);
  });
});

describe("kalemTuru", () => {
  const TURLER: Record<KalemTuru, string[]> = {
    kanun: [
      "7599 Yenilenebilir Enerji Kaynaklarının Elektrik Enerjisi Üretimi Amaçlı Kullanımına İlişkin Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun",
      "7601 Türkiye Cumhuriyeti Anayasasında Değişiklik Yapılmasına Dair Kanun",
      "Sentetik Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanun",
      "Türkiye Cumhuriyeti Hükümeti ile Örnek Cumhuriyeti Hükümeti Arasında Ticaret Anlaşmasının Onaylanmasının Uygun Bulunduğuna Dair Kanun",
      "2027 Yılı Merkezî Yönetim Bütçe Kanunu",
      "Örnek Üniversitesi Kurulması Hakkında Kanun",
      "7601 Sentetik Depolama Kanunu Kanun No: 7601",
      "Kanun No: 7601",
      "Madalya ve Nişanlar Kanununda Değişiklik Yapılmasına Dair Kanun",
    ],
    khk: ["Bazı Düzenlemeler Yapılması Hakkında Kanun Hükmünde Kararname (KHK/702)", "703 Sayılı Kanun Hükmünde Kararname"],
    cbk: [
      "Bazı Cumhurbaşkanlığı Kararnamelerinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 192)",
      "Bazı Kanun Hükmünde Kararnamelerin Yürürlükten Kaldırılmasına Dair Cumhurbaşkanlığı Kararnamesi Kararname Numarası: 193",
    ],
    cb_karari: [
      "Eğitim Süreçlerinin Güvenliği ile İlgili 2026/15 Sayılı Cumhurbaşkanlığı Genelgesi",
      "Genelge (2026/16)",
      "9903 Sayılı Cumhurbaşkanı Kararı",
      "Yatırımlarda Devlet Yardımları Hakkında Karar",
      "Yatırımlarda Devlet Yardımları Hakkında Kararda Değişiklik Yapılmasına Dair Karar Karar Sayısı: 12200",
      "2002/3654 Sayılı Bakanlar Kurulu Kararı",
      "Örnek İli Sınırları İçerisinde Bulunan Bazı Taşınmazların Acele Kamulaştırılması Hakkında Karar (Karar Sayısı: 12201)",
      "Rekabet Kurumuna Ait Boş Kadrolarda Değişiklik Yapılması Hakkında Karar (Karar: 2026/434)",
      "Örnek Üniversitesinin Adının Değiştirilmesi Hakkında Karar (Karar Sayısı: 12202)",
      "2027 Yılı Cumhurbaşkanlığı Yıllık Programı (Karar Sayısı: 12203)",
      "Kadınlara Yönelik Şiddetin Önlenmesine Dair Örnek Avrupa Konseyi Sözleşmesinin Feshedilmesi Hakkında Karar (Karar Sayısı: 3718)", // onay değil, fesih: haber
      "Örnek Limanı İmtiyaz Sözleşmesinin Onaylanması Hakkında Karar (Karar Sayısı: 12204)", // iç hukuk sözleşmesi
      "Sentetik Bölge Planının Onaylanması Hakkında Karar (Karar Sayısı: 12205)",
      // Uluslararası anlaşma, sözleşme ve protokolün onayı iç hukuku değiştirir: sessiz düşmez
      "Kişisel Verilerin Otomatik İşleme Tabi Tutulması Karşısında Bireylerin Korunmasına İlişkin Avrupa Konseyi Sözleşmesinde Değişiklik Yapan Protokolün Onaylanması Hakkında Karar (Karar Sayısı: 12401)",
      "Türkiye Cumhuriyeti Hükümeti ile Örnek Cumhuriyeti Hükümeti Arasında Kültür İşbirliği Anlaşmasının Onaylanması Hakkında Karar (Karar Sayısı: 12300)",
      "Türkiye Cumhuriyeti Hükümeti ile Örnek Krallığı Hükümeti Arasında Çifte Vergilendirmeyi Önleme Protokolünün Onaylanması Hakkında Karar",
      "Kamu Kurumlarına Sözleşmeli Personel Atanması Hakkında Karar (Karar Sayısı: 12206)", // kişi değil, kural
      "Meslek Odası Organlarının Seçilmesine İlişkin Karar (Karar Sayısı: 12207)",
      "Danıştay Dairelerinin Sayısının Artırılması Hakkında Karar (Karar Sayısı: 12208)",
      "Üyeliklerin Seçilmesine Dair Karar", // kişi değil, kural
      "Rekabet Kurulunun Kadroları Hakkında Karar",
      // Kişi kararına benzeyen genel düzenleme ve belirli kişiyi göstermeyen başlık okunur
      "Devlet Nişanı ve Madalyası Verilmesine İlişkin Esasların Belirlenmesi Hakkında Karar",
      "Şehit Yakınlarına Devlet Övünç Madalyası Verilmesi Hakkında Karar",
      "Yatırımcıların Türk Vatandaşlığına Alınması Hakkında Karar (Karar Sayısı: 12221)",
      "Bazı İdari Para Cezalarının Kaldırılması Hakkında Karar",
      "375 Sayılı KHK’nin Ek 5 inci Maddesindeki Disiplin Cezasının Kaldırılması Hakkında Karar",
      "Toplu Konut İdaresi TOKİ’ye Yeni Konut Üretimi Görevi Verilmesi Hakkında Karar",
      "Elektrik Üretimi İçin EÜAŞ’a Görev Verilmesi Hakkında Karar",
      "Yerli Uydu TÜRKSAT’ın Görevlendirilmesi Hakkında Karar",
      "Kamu Görevlilerinin Yurt Dışında Görevlendirilmesi Hakkında Karar",
      "Deneme ÖRNEK’in Eserlerinin Korunması Hakkında Karar",
      "Hükûmet ile Örnek Konfederasyonu Arasında Yapılan Protokolün Onaylanması Hakkında Karar",
      "Uluslararası Taşımacılık Toplu Sözleşmesinin Onaylanması Hakkında Karar",
      "Avrupa Birliği Katılım Öncesi Programı Değişikliğinin Onaylanması Hakkında Karar (Karar Sayısı: 12209)",
      "Hudut Anlaşmazlıklarının Giderilmesine Dair Sözleşmenin Onaylanması Hakkında Karar",
    ],
    yonetmelik: [
      "Tek Kullanımlık Plastiklere İlişkin Yönetmelik",
      "Sentetik Taşıma Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik",
      "Kamu Konutları Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik Karar Sayısı: 12110",
      "Tapu Sicili Tüzüğünde Değişiklik Yapılmasına Dair Tüzük",
      "Vakıflar Tüzüğü",
      "Türkiye Büyük Millet Meclisi İçtüzüğünde Değişiklik Yapılmasına Dair İçtüzük",
      "Yükseköğretim Kurumları Öğrenci Disiplin Yönetmeliği",
      "Üniversite Hastaneleri Döner Sermaye Yönetmeliği",
      "Üniversitelerde Akademik Teşkilât Yönetmeliği",
      "Kamu Personelinin Örnek Üniversitesi Hastanesinden Yararlanması Hakkında Yönetmelik",
      "Sağlık Bakanlığı ile Örnek Üniversitesi Arasında Ortak Kullanım Yönetmeliği",
      "Örnek Üniversitesi ile Sağlık Bakanlığı Tesislerinin Birlikte Kullanımı Hakkında Yönetmelik",
      "Yargıtay Başkanlığı Personeli Görevde Yükselme Yönetmeliği",
      "Hâkim ve Savcı Adaylarının Atama Yönetmeliği",
      "Devlet Nişanları Yönetmeliği",
      "Devlet Madalya ve Nişanları Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
      "Denetimli Serbestlik Tedbiri Uygulanarak Cezaların İnfazı Hakkında Yönetmelik",
      "Türk Vatandaşlığı Kanununun Uygulanmasına İlişkin Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik",
      "Resmî İlan ve Reklam Yönetmeliği",
    ],
    teblig: [
      "Vergi Usul Kanunu Genel Tebliği (Sıra No: 474)",
      "Vergi Usul Kanunu Genel Tebliği Sıra No: 474",
      "İthalatta Haksız Rekabetin Önlenmesine İlişkin Tebliğ No: 2026/33",
      "Sentetik Alımlara İlişkin Usul ve Esaslar",
      "Sentetik Alımlara İlişkin Usul ve Esaslar (Karar Sayısı: 12092)",
      "Yatırım Kararının Uygulanmasına İlişkin Usul ve Esaslarda Değişiklik Yapılmasına Dair Usul ve Esaslar",
      "Kasko Sigortası Genel Şartları",
      "Reeskont ve Avans İşlemlerinde Uygulanacak Faiz Oranlarının Tespiti",
      "2027 Yılında Uygulanacak İdari Para Cezası Tutarları",
      "Hazine ve Maliye Bakanlığı Genelgesi",
      // Tanınmayan: `diger` değil, okunan tür
      "Sentetik Sektörde Yeni Dönem",
      "Resmî Gazete 2026-12-27 sayfa 3", // adını okuyamadığımız kalem
      "Uygunluk Belgeleri Listesi",
      "Olağanüstü Hâl İlanı",
      "Kamu Görevlilerinin Mali ve Sosyal Haklarına İlişkin Uluslararası Karşılaştırmalı Toplu Sözleşme",
      "Sentetik Tezkere",
      "Sentetik Projesine İlişkin Olarak Uluslararası İmar ve Kalkınma Bankası ile İmzalanan Hibe Anlaşması",
      "MİLLETLERARASI SÖZLEŞME",
      "Elektronik Ortamda Yapılacak Satış İlanları",
      "Türkiye Cumhuriyeti Hükûmeti ile Örnek Konfederasyonu Arasında Çerçeve Protokolü",
      "",
      "2026",
      "()",
    ],
    kurul_karari: [
      "Enerji Piyasası Düzenleme Kurulunun 03/12/2026 Tarihli ve 15089, 15090, 15091, 15092 ve 15093 Sayılı Kararları",
      "Sağlık Hizmetleri Fiyatlandırma Komisyonu Kararı",
      "Asgari Ücret Tespit Komisyonu Kararı (Karar No: 2026/1)",
      "Türkiye Büyük Millet Meclisi Kararı",
      "Türkiye Cumhuriyet Merkez Bankasının 17/12/2026 Tarihli ve 12 Sayılı Kararı",
      "Yüksek Seçim Kurulunun 5/12/2026 Tarihli ve 2026/900 Sayılı Kararı",
      "Rekabet Kurulunca Alınan 5/12/2026 Tarihli ve 26-40/980 Sayılı Karar",
      "Radyo ve Televizyon Üst Kurulunun 1/12/2026 Tarihli Toplantısında Alınan Karar",
      "Bankacılık Düzenleme ve Denetleme Kurulundan: Karar",
      "Danıştay Başkanlık Kurulunun 18/12/2026 Tarihli ve 2026/63 Sayılı Kararı", // iş bölümü: düzenleme
      "Yargıtay Büyük Genel Kurulunun 20/12/2026 Tarihli ve 2026/1 Sayılı Kararı",
      "Anayasa Mahkemesi Genel Kurulunun 24/12/2026 Tarihli ve 2026/5 Sayılı Kararı", // esas numarası yok: iptal kararı değil
      "Kamu Görevlileri Hakem Kurulu Kararı",
      "Yargıtay Başkanlar Kurulu Kararı",
      "Danıştay Genel Kurulunun 20/12/2026 Tarihli ve 2026/7 Sayılı Kararı",
      "Sayıştay Genel Kurulunun 20/12/2026 Tarihli ve 5400 Sayılı Kararı",
      "Danıştay İkinci Dairesinin İş Bölümü Kararı",
      "Anayasa Mahkemesi Bölümlerinin Oluşumu Kararı",
    ],
    aym: [
      "Anayasa Mahkemesinin 28/7/2026 Tarihli ve E: 2025/254, K: 2026/178 Sayılı Kararı",
      "Anayasa Mahkemesinin 13/5/2026 Tarihli ve E: 2023/71 (Siyasi Parti Mali Denetimi), K: 2026/69 Sayılı Kararı",
      "Anayasa Mahkemesinin 12/5/2026 Tarihli ve 2021/55302 Başvuru Numaralı Kararı",
      "Anayasa Mahkemesi Genel Kurulunun 12/5/2026 Tarihli ve 2021/55302 Başvuru Numaralı Kararı",
      "Anayasa Mahkemesi Kararı (E: 2026/1, K: 2026/2)",
      "Anayasa Mahkemesine Ait Kararlar",
      "Anayasa Mahkemesinin 28/7/2026 Tarihli Kararı", // numarasız: iptal olabilir
    ],
    universite: [
      "Kastamonu Üniversitesi Uzaktan Eğitim Uygulama ve Araştırma Merkezi Yönetmeliği",
      "Millî Savunma Üniversitesi Harp Okulları Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
      "Türk-Alman Üniversitesi Ön Lisans ve Lisans Eğitim-Öğretim Yönetmeliği",
      "İstanbul 29 Mayıs Üniversitesi Ana Yönetmeliği",
      "Türk Hava Kurumu Üniversitesi Yaz Öğretimi Yönetmeliği",
      "Aydın Adnan Menderes Üniversitesi Sentetik Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik",
      "Örnek Üniversitesi Hastaneleri Yönetmeliği",
    ],
    atama: [
      "Hâkimler ve Savcılar Kuruluna Ait Atama Kararları",
      "Cumhurbaşkanlığı Tarafından Yapılan Atamalar Hakkında Kararlar (Karar: 2026/415, 416, 417)",
      "Millî Savunma Bakanlığına Ait Atama Kararı",
      "Cumhurbaşkanlığınca Yapılan Atamalara İlişkin Karar (Karar: 2026/430)",
      "Örnek Üniversitesi Rektörlüğüne Deneme ÖRNEK’in Atanması Hakkında Karar (Karar: 2026/431)",
      "Vali Atama Kararnamesi",
    ],
    ilan: ["Yargı İlânları", "Artırma, Eksiltme ve İhale İlânları", "Çeşitli İlânlar", "a - Yargı İlânları", "Örnek Üniversitesi Öğretim Üyesi Alım İlanı", "T.C. Merkez Bankasınca Belirlenen Devlet İç Borçlanma Senetlerinin Günlük Değerleri"],
    yargi: [
      "Yargıtay 9. Hukuk Dairesine Ait Karar",
      "Yargıtay 9. Hukuk Dairesine Ait Kararlar",
      "Danıştay Onüçüncü Dairesine Ait Karar",
      "Danıştay İdari Dava Daireleri Kurulunun E: 2026/1, K: 2026/2 Sayılı Kararı",
      "Yargıtay İçtihatları Birleştirme Büyük Genel Kurulunun E: 2025/1, K: 2026/1 Sayılı Kararı",
      "Uyuşmazlık Mahkemesine Ait Kararlar",
      "Yargıtay Hukuk Genel Kuruluna Ait Karar",
      "Danıştay İçtihatları Birleştirme Kurulunun E: 2025/1, K: 2026/1 Sayılı Kararı",
      "Danıştaya Ait Kararlar",
      "Örnek 5. Asliye Ceza Mahkemesi Kararı",
    ],
    diger: [
      "Resmî Gazete 2026-12-27 PDF",
      "Resmî Gazete 2026-12-27 mükerrer 2 PDF",
      "İşkolu Tespit Kararları (No: 2026/70, 71)",
      "İşkolu Tespit Kararı (No: 2026/70)",
      "2026 Yılı Kasım Ayına Ait Dahilde İşleme İzin Belgelerinin (D1) Listesi",
      "2026 Yılı Kasım Ayına Ait Yatırım Teşvik Belgeleri Listesi",
      "Anayasa Mahkemesi Başkanlığına Deneme ÖRNEK’in Seçilmesine Dair Karar",
      "Anayasa Mahkemesi Üyeliğine Deneme Sınama ÖRNEK'nin Seçilmesi Hakkında Karar",
      "Radyo ve Televizyon Üst Kurulu Üyeliklerine Seçilmesine İlişkin Karar",
      "Radyo ve Televizyon Üst Kurulunda Boş Bulunan Üyeliklere Seçim Yapılmasına Dair Karar (Karar No: 1460)",
      "Cumhurbaşkanlığına, Cumhurbaşkanı Yardımcısı Deneme ÖRNEK’in Vekâlet Etmesine Dair Tezkere",
      // Yalnız belirli kişiye ilişkin Cumhurbaşkanı kararları
      "Hükümlü Deneme ÖRNEK’in Kalan Cezasının Kaldırılması Hakkında Karar (Karar: 2026/440)",
      "Deneme ÖRNEK'in Cezasının Sürekli Hastalık Sebebiyle Hafifletilmesine Dair Cumhurbaşkanı Kararı",
      "Deneme ÖRNEK ile Sınama ÖRNEK’in Cezalarının Kaldırılmasına İlişkin Karar",
      "Deneme ÖRNEK’e Devlet Nişanı Verilmesi Hakkında Karar (Karar: 2026/441)",
      "Deneme Sınama ÖRNEK’e Devlet Övünç Madalyası Verilmesine Dair Karar",
      "Deneme ÖRNEK’e Verilen Liyakat Nişanının Geri Alınması Hakkında Karar",
      "Deneme ÖRNEK’in Türk Vatandaşlığına Alınması Hakkında Karar (Karar Sayısı: 12220)",
      "Deneme ÖRNEK’in Türk Vatandaşlığından Çıkarılmasına Dair Karar",
      "Deneme ÖRNEK’e Büyükelçi Unvanı Verilmesi Hakkında Karar (Karar: 2026/442)",
      "Deneme ÖRNEK’e Özel Temsilcilik Görevi Verilmesine İlişkin Karar",
      "Deneme ÖRNEK’in Özel Temsilci Olarak Görevlendirilmesi Hakkında Karar",
      "Örnek Bakanlığına Vekâlet Etme İşlemi",
    ],
  };
  it.each(Object.entries(TURLER).flatMap(([tur, basliklar]) => basliklar.map((b) => [b, tur])))("%s → %s", (b, tur) => expect(kalemTuru(b)).toBe(tur));

  it("adı 500 karakterde kesilen kanun kanun kalır; kesik karar ve yönetmelik de okunur", () => {
    const uzun = "Sentetik Depolama ve Taşıma Hizmetlerinin Düzenlenmesi ile ".repeat(12);
    expect(kalemTuru(`7601 ${uzun}`.slice(0, 500))).toBe("kanun");
    expect(kalemTuru("7601 Sentetik Depolama Hizmetleri")).toBe("teblig"); // kısa başlık kesilmiş olamaz
    for (const b of [`Örnek İli ${uzun}`, `2026 Yılı ${uzun}`, `4734 Sayılı ${uzun}`]) expect(metniOkunur(kalemTuru(b.slice(0, 500)))).toBe(true);
  });

  it("metni okunmayan türler", () => {
    const okunmayan = (Object.keys(TURLER) as KalemTuru[]).filter((t) => !metniOkunur(t)).sort();
    expect(okunmayan).toEqual(["atama", "diger", "ilan", "universite", "yargi"]);
  });

  it("olay.ts aynı tipi dışa açar", () => {
    const t: OlaydakiTur = kalemTuru("Vakıflar Tüzüğü");
    expect(t satisfies KalemTuru).toBe("yonetmelik");
  });
});

describe("kurulAdi", () => {
  it.each([
    ["Kişisel Verileri Koruma Kurulunun 10/12/2026 Tarihli ve 2026/2500 Sayılı Kararı", "Kişisel Verileri Koruma Kurulu"],
    ["Hâkimler ve Savcılar Kurulu Genel Kurulunun 02/12/2026 Tarihli ve 1715 Sayılı Kararı", "Hâkimler ve Savcılar Kurulu"],
    ["Hâkimler ve Savcılar Kurulu Birinci Dairesinin 02/12/2026 Tarihli ve 15 Sayılı Kararı", "Hâkimler ve Savcılar Kurulu"],
    ["Tasarruf Mevduatı Sigorta Fonu Fon Kurulunun 03/12/2026 Tarihli ve 2026/880 Sayılı Kararı", "Tasarruf Mevduatı Sigorta Fonu Fon Kurulu"],
    ["Sağlık Hizmetleri Fiyatlandırma Komisyonu Kararı", "Sağlık Hizmetleri Fiyatlandırma Komisyonu"],
    ["Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurumunun 5/12/2026 Tarihli ve 12 Sayılı Kararı", "Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurumu"],
    ["––  5/12/2026 Tarihli ve 12 Sayılı Rekabet Kurulu Kararı", "Rekabet Kurulu"],
    ["SERMAYE PİYASASI KURULUNUN 5/12/2026 TARİHLİ VE 12 SAYILI KARARI", "SERMAYE PİYASASI KURULU"],
    ["Rekabet Kurulunca Alınan 5/12/2026 Tarihli ve 26-40/980 Sayılı Karar", "Rekabet Kurulu"],
    ["6446 Sayılı Kanun Kapsamında Enerji Piyasası Düzenleme Kurulunca Alınan Kararlar", "Enerji Piyasası Düzenleme Kurulu"],
    ["Türkiye Cumhuriyet Merkez Bankasının 17/12/2026 Tarihli ve 12 Sayılı Kararı", "Türkiye Cumhuriyet Merkez Bankası"],
    ["Rekabet Kurumuna Ait Boş Kadrolarda Değişiklik Yapılması Hakkında Karar (Karar: 2026/434)", null], // karar Cumhurbaşkanının
    ["Kurul Kararı", null],
    ["Rekabet Kurulu Tebliği", null],
    ["2002/3654 Sayılı Bakanlar Kurulu Kararı", null],
    ["", null],
  ])("%s → %s", (b, ad) => expect(kurulAdi(b)).toBe(ad));

  it("Aralık'ın kurul kararlarının hepsinde ad okunur", () => {
    expect(new Set(aralik.filter((k) => k.tur === "kurul_karari").map((k) => kurulAdi(k.baslik)))).toEqual(
      new Set(["Hâkimler ve Savcılar Kurulu", "Enerji Piyasası Düzenleme Kurulu", "Sağlık Hizmetleri Fiyatlandırma Komisyonu", "Tasarruf Mevduatı Sigorta Fonu Fon Kurulu"]),
    );
  });
});

describe("olayKimligi", () => {
  it("asıl sayıda mükerrer 0 yazılır", () => {
    expect(olayKimligi({ gun: "2026-12-10", mukerrer: null, sira: 1 })).toBe("rg:2026-12-10/0/1");
    expect(olayKimligi({ gun: "2026-12-10", mukerrer: 2, sira: 3 })).toBe("rg:2026-12-10/2/3");
  });
});

describe("degisiklikTemeli: yürürlükten kaldırma", () => {
  it.each([
    ["Sentetik Taşıma Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik", "Sentetik Taşıma Yönetmeliği"],
    ["Sentetik Taşıma Hakkında Yönetmeliğin Yürürlükten Kaldırılmasına Dair Yönetmelik", "Sentetik Taşıma Hakkında Yönetmelik"],
    ["Sentetik Gümrük Tebliğinin Yürürlükten Kaldırılmasına İlişkin Tebliğ (Seri No: 3)", "Sentetik Gümrük Tebliği"],
    ["Sentetik Taşımaya Dair Tebliğin  Yürürlükten Kaldırılması Hakkında Tebliğ", "Sentetik Taşımaya Dair Tebliğ"],
    ["SENTETİK TAŞIMA YÖNETMELİĞİNİN YÜRÜRLÜKTEN KALDIRILMASINA DAİR YÖNETMELİK", "SENTETİK TAŞIMA Yönetmeliği"],
    ["4734 Sayılı Sentetik Alımlar Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik", "Sentetik Alımlar Yönetmeliği"],
    ["Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik", null],
    ["Sentetik A Yönetmeliği ile Sentetik B Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik", null], // iki belge
    ["Sentetik Vergi Kanununun Yürürlükten Kaldırılmasına Dair Kanun", null], // `mevzuat_takip` metni okunmuş sayardı
    ["Bazı Yönetmeliklerin Yürürlükten Kaldırılmasına Dair Yönetmelik", null],
  ])("%s → %s", (b, ad) => expect(degisiklikTemeli(b)).toBe(ad));

  it("değişiklik başlığının çözümü aynı kalır", () => {
    expect(degisiklikTemeli("Sentetik Taşıma Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")).toBe("Sentetik Taşıma Yönetmeliği");
    expect(degisiklikMi("Sentetik Taşıma Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik")).toBe(false);
  });
});

describe("taşıma", () => {
  it("takip.ts işlevleri aynı adla yeniden dışa açar", () => {
    for (const ad of ["mevzuatGrubu", "baslikAnahtari", "degisiklikMi", "degisiklikTemeli", "atiflariCikar", "sayilariCikar", "kendiNumaralari", "ATIF_AZAMI"] as const) expect(takip[ad], ad).toBe(baslik[ad]);
  });

  /** Paketleyicinin gerçekten içeri aldığı kaynak dosyaları (yalnız tip içe aktarması sayılmaz). */
  const zincir = async (giris: string): Promise<string[]> => {
    const s = await build({
      stdin: { contents: `export * from "./${giris}"`, resolveDir: GATEWAY, loader: "ts" },
      bundle: true,
      write: false,
      metafile: true,
      format: "esm",
      platform: "neutral",
      logLevel: "silent",
      treeShaking: false,
      plugins: [
        {
          name: "ham-metin",
          setup: (b) => {
            b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: join(a.resolveDir, a.path.replace(/\?raw$/, "")), namespace: "ham" }));
            b.onLoad({ filter: /.*/, namespace: "ham" }, (a) => ({ contents: readFileSync(a.path, "utf8"), loader: "text" }));
          },
        },
      ],
    });
    return Object.keys(s.metafile.inputs)
      .filter((y) => y !== "<stdin>")
      .map((y) => (y.startsWith("ham:") ? y : relative(GATEWAY, join(process.cwd(), y)).replaceAll("\\", "/")))
      .sort();
  };

  it("baslik.ts hafiftir: bildirim Worker'ına yalnız kendisi ve harf işlevleri girer", async () => {
    expect(await zincir("src/gazete/baslik")).toEqual(["src/gazete/baslik.ts", "src/turkce.ts"]);
  });

  it("eşleştirme de arşivi, kapının ortamını ve kaynak çağrısını içeri çekmez", async () => {
    const dosyalar = await zincir("kaplar/bildirim/src/esles");
    expect(dosyalar).toContain("src/gazete/baslik.ts");
    expect(dosyalar.filter((y) => /arsiv\/(?!normal\.ts)|federasyon|env\.ts|kaynak\/|manifest|node_modules/.test(y))).toEqual([]);
  });
});

describe("uzun ve düşmanca başlık", () => {
  const BOY = 100_000;
  const doldur = (parca: string, son = ""): string => parca.repeat(Math.ceil(BOY / parca.length)).slice(0, BOY) + son;
  it.each([
    ["boşluk", doldur(" ", "Karar")],
    ["tek sözcük", doldur("a", " Yönetmelik")],
    ["ayraç", doldur("(", " Karar")],
    ["ayraç çifti", doldur("() ", " Karar")],
    ["rakam", doldur("1 ", " No: 5 Karar")],
    ["numara etiketi", doldur("karar no 5 ", "x")],
    ["üniversite", doldur("Örnek ", "Üniversitesi Yönetmeliği")],
    ["yinelenen üniversite", doldur("Üniversitesi ", "Yönetmeliği")],
    ["büyük küçük harf", doldur("Aa AA-", " Seçilmesine Dair Karar")],
    ["kişi adı", doldur("Deneme ÖRNEK’in ", " Atanması Hakkında Karar")],
    ["ceza", doldur("Deneme ÖRNEK’in Cezasının ", " Kaldırılması Hakkında Karar")],
    ["kurul", doldur("Kurulunun ", " Sayılı Karar")],
    ["kurula ait", doldur("Kuruluna Ait ", "Karar")],
    ["mahkeme", doldur("Yargıtay Dairesi ", "Kararı")],
    ["Anayasa Mahkemesi", doldur("Anayasa Mahkemesi ", "Kararı")],
    ["anlaşma", doldur("anlaşma sözleşme ", "Onaylanması Hakkında Karar")],
    ["değişiklik", doldur("Yönetmeliğinde Değişiklik Yapılmasına Dair ", "Yönetmelik")],
    ["kaldırma", doldur("Yönetmeliğinin Yürürlükten Kaldırılmasına Dair ", "Yönetmelik")],
    ["uygun bulma", doldur("uygun bulunduğuna dair ", "kanun x")],
    ["karar", doldur("karar ", "x")],
  ])("%s: 100 bin karakter 200 ms'yi aşmaz", (_, b) => {
    for (const islev of [kalemTuru, kurulAdi, degisiklikTemeli, degisiklikMi, baslikAnahtari, mevzuatGrubu, kendiNumaralari, (x: string) => atiflariCikar(x), (x: string) => sayilariCikar(x)]) {
      // Üç ölçümün en kısası: makinenin o anki yükü değil, kalıbın kendi süresi sınanır.
      const sureler = [1, 2, 3].map(() => {
        const bas = performance.now();
        islev(b);
        return performance.now() - bas;
      });
      expect(Math.min(...sureler), islev.name).toBeLessThan(200);
    }
  });
});
