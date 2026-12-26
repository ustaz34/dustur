// Kararın kendi sonucundan TEK etiket (karşı görüş tasarımı §6.1). Saf ve eşzamanlıdır; hükmü `hukum-ozeti.ts` okur, burada yalnız onun yazdığı kalemler sınıflanır.
//
// Yanlış etiket, etiketsizlikten kötüdür: kalıbı tanınmayan ya da iki kuralı çelişen hüküm `okunamadi` olur ve sayılır.
//
// Türlerin anlamı (`tools/sonuc-olcum/README.md`deki okuma kuralı da budur)
//   onama             incelenen karar onandı (gerekçesi eklenerek de olsa)
//   duzelterek_onama  hüküm düzeltilip onandı; önünde geçiş sözü olan "BOZULMASINA, bu husus yeniden yargılamayı gerektirmediğinden … DÜZELTİLEREK ONANMASINA" da budur.
//                     Bir hüküm düz, öbürü düzeltilerek onandıysa da budur
//   bozma             karar bozuldu (başka bir tarafın ya da hükmün temyiz istemi süre, kesinlik ya da yetki yüzünden ayrıca reddedilmiş olabilir)
//   karma             birbirinin yerine geçmeyen iki sonuç: onama + bozma; bozma (ya da onama) + davanın merciince bitirilmesi, yönü ne olursa olsun (düşme, beraat, ceza, davanın
//                     reddi ya da kabulü, feshin geçersizliği ve işe iade, iptal); bozma + öbür istemin esastan reddi (Danıştay'da esasa ilişkin her ret); AYM'de iptal + ret,
//                     ihlal + ihlal yok
//   istemin_reddi     kanun yolu istemi reddedildi (temyiz, karar düzeltme, itiraz, esastan olmayan istinaf reddi). Danıştay'ın "temyiz isteminin reddi" de budur; onamaya KATILMAZ
//   esastan_ret       istinaf başvurusu ya da temyiz istemi esastan reddedildi
//   kaldirma          istinaf mercii, incelediği kararı kaldırdı (yerine ne hükmettiği ayrıca yazılmaz)
//   iptal, ret        işlem ya da kural iptal edildi; dava ya da iptal istemi reddedildi
//   ihlal, ihlal_yok, kabul_edilemez   AYM bireysel başvuru (ihlal, yanındaki kabul edilemezlikten önce gelir)
//   gonderme          dosya başka bir yere gönderildi, tevdi edildi (görevsizlik dahil). Görüş eksiği için ek tebliğname düzenlensin diye Başsavcılığa yollanan dosya da budur: oradaki
//                     "iadesi için" sözü alt mahkemeye değil, Daireye dönüştür
//   usul              geri çevirme ve incelenmeden iade ("iade edilmek üzere … GÖNDERİLMESİNE" de budur), devir, düşme, karar verilmesine yer olmadığı, görev/yetki uyuşmazlığının
//                     çözümü, dava dilekçesinin reddi
//   okunamadi         hüküm bulunamadı, tanınmadı, çelişti ya da türü yok (ilk derecenin kabulü, maddi hata düzeltimi, yürütmenin durdurulması); özet yazmadığı bir hükmü "; …" ile
//                     haber verdiğinde istemin reddi
//
// Özet kesikse ("; …") ikinci bir hüküm gizli olabilir; ölçülen pay: kesik özetli Yargıtay bozmalarından okunan 36'sının 2'si aslında karmaydı (≈ %5). Bunlar yine `bozma` sayılır: kesik
// özetliler Yargıtay bozmalarının %5,2'sidir, beklenen yanlış bütün bozmaların ≈ %0,3'ü. Onama ve düzelterek onama da olduğu gibi kalır.
// Ek kararın (alt mahkemenin temyiz istemini reddeden yan kararı) bozularak kaldırılması, asıl hüküm hakkında bir sonuç varsa sayılmaz.
// İlk derece kararı (`diger`) burada etiketlenir, ama karşı görüş gruplarına ve sonuç dağılımına girmez; orada ayrı sayılır.
// Esas hakkındaki sonuç, yanındaki usul kaleminden önce gelir: "(1) sayılı kuralın İPTALİNE; (2) hakkında KARAR VERİLMESİNE YER OLMADIĞINA" iptaldir.

import type { KararOzeti } from "./hukum-ozeti";
import type { Kunye, SonucTuru } from "./tipler";
import { trKucuk } from "./turkce";

export type SonucMahkemesi = "yargitay" | "danistay" | "aym_norm" | "aym_bireysel" | "bam" | "bim" | "diger";

const TUR_MAHKEMESI: ReadonlyMap<string, SonucMahkemesi> = new Map([
  ["YARGITAY", "yargitay"],
  ["YARGITAYKARARI", "yargitay"],
  ["KYB", "yargitay"],
  ["DANISTAYKARAR", "danistay"],
  ["AYM_NORM", "aym_norm"],
  ["AYM_BIREYSEL", "aym_bireysel"],
]);

/** Etiket kurallarının seçildiği mahkeme. Yüksek mahkemede künye türü, ötekilerde mahkemenin adı belirler; tanınmayan (ilk derece, Kurul kararı) `diger`dir. */
export function sonucMahkemesi(kunye: Pick<Kunye, "kaynak" | "tur" | "mahkeme">): SonucMahkemesi {
  const bilinen = TUR_MAHKEMESI.get(kunye.tur);
  if (bilinen !== undefined) return bilinen;
  const ad = trKucuk(kunye.mahkeme ?? ""); // sayım ham künye okur; eksik alan işi düşürmez
  if (/bölge\s+adliye/u.test(ad)) return "bam";
  if (/bölge\s+idare/u.test(ad)) return "bim";
  return (kunye.tur ?? "").startsWith("ISTINAF") ? "bam" : "diger";
}

// --- kalemler --------------------------------------------------------------------------------------------------------

/** Özetin en çok boyu: hükmün bütün kalemleri sığsın diye geniş tutulur. */
const OZET_AZAMI = 3_000;

type Fiil =
  | "onama"
  | "bozma"
  | "ret"
  | "kaldirma"
  | "iptal"
  | "aykiri_degil"
  | "dusme"
  | "bitirme"
  | "kabul"
  | "ihlal"
  | "ihlal_yok"
  | "kabul_edilemez"
  | "yer_yok"
  | "cevirme"
  | "devir"
  | "merci"
  | "gorevsizlik"
  | "gonderme"
  | "acilmamis";

/** Kalemin SON sözü (küçük harfli, parantezsiz). Sıra önemlidir: "ortadan kaldırılmasına" ve "ceza verilmesine yer olmadığına" genel biçimlerinden önce bakılır. */
const SON_FIIL: readonly (readonly [RegExp, Fiil])[] = [
  [/(?:onan(?:ma|mala)(?:sına|rına|sı)|onamasına|onaylanmasına)$/u, "onama"],
  [/bozul(?:ma|mala)(?:sına|rına|sı)$/u, "bozma"],
  [/ihl[aâ]l\s?edildi[ğg]ine$/u, "ihlal"],
  [/ihl[aâ]l\s?edilmedi[ğg]ine$/u, "ihlal_yok"],
  [/kabul\s?edilemez\solduğuna$/u, "kabul_edilemez"],
  [/ceza\s(?:verilmesine|tayinine)\s(?:yer|mahal|gerek)\solmadığına$/u, "bitirme"],
  [/(?:yer|mahal|gerek|lüzum)\s?(?:olmadığına|bulunmadığına)$/u, "yer_yok"],
  [/dava(?:nın|sının|ların|larının)\s(?:(?!karar|hük|ilam|redd|kabul|yönünden)[^\s;]+\s){0,40}ortadan\skaldırılmasına$/u, "dusme"],
  [/düş(?:me|mele|ürülme|ürülmele)(?:sine|rine)(?:$|\sve\s(?![^;]*\s(?:ilişkin|dair|yönelik)\s)[^;]*müsaderesine$)/u, "dusme"],
  [/geçersizliğin(?:e|in\stespitine)$|işe\siade(?:sine|lerine)$/u, "bitirme"],
  [/(?:beraat[a-zçğıöşü]*n[ae]|cezalandırılması?na|ceza[a-zçğıöşü]*\skaldırılmasına|mahk[uû]miyet(?:ine|lerine))$/u, "bitirme"],
  [/kaldırılma(?:sına|larına)$/u, "kaldirma"],
  [/redd(?:ine|i)$|redlerine$|reddedilmesine$/u, "ret"],
  [/iptal(?:ine|lerine|\sedilmesine)$/u, "iptal"],
  [/aykırı\s(?:olma|bulunma)(?:dığına|dıklarına)$/u, "aykiri_degil"],
  [/kabul(?:üne|lerine|\sedilmesine)$/u, "kabul"],
  [/açılmamış\ssayılma(?:sına|larına)$|birleştirilmesine$/u, "acilmamis"],
  [/çevrilme(?:sine|lerine)$/u, "cevirme"],
  [/devr(?:ine|edilmesine)(?:\sve\s[a-zçğıöşü\s]{0,40}kapatılmasına)?$/u, "devir"],
  [/belirlenmesine$|(?:görevli|yetkili)\s(?:olduğuna|kılınmasına|kılınmalarına)$/u, "merci"],
  [/(?:görevsiz|yetkisiz)li(?:ği|kleri)ne$/u, "gorevsizlik"],
  [/iade(?:sine|lerine|\sedilmesine)$/u, "cevirme"],
  [/(?:gönderil|iletil|aktarıl|sunul)m(?:esine|asına)$|tevdi+(?:ne|sine)?$|tevdi\sedilmesine$/u, "gonderme"],
];

/** Gönderme sözüyle yazılmış geri çevirme: "iade edilmek üzere … GÖNDERİLMESİNE", "iadesinin temini için … TEVDİİNE", "mahkemesine GERİ GÖNDERİLMESİNE". Dosyanın iadesidir, paranın ya da işçinin değil. */
const GERI_CEVIRME =
  /(?<!(?:bedel|vergi|harc|tutar|para|işe|taşınmaz)[a-zçğıöşü]*\s)(?<![a-zçğıöşüâîû])(?:iade(?:si|sinin|ten|\sed[a-zçğıöşü]+|\solun[a-zçğıöşü]+)?\s(?:[^\s;]+\s){0,2}?(?:üzere|için|amacıyla|kaydıyla|suretiyle|sağlan|temini)|geri\s(?:çevril|gönderil))/u;

const EK_TEBLIGNAME = /ek\stebliğname/u;
/** Dosyanın alt mahkemeye döndüğünü gösteren söz: yeri, tebliğ işlemi ya da oradan beklenen temyiz ("temyiz edilmesi hâlinde"). */
const ALT_MAHKEMEYE = /mahall|mahkeme(?:sine|since)|adliye\smahkemesi\s[^;]{0,40}dairesine\sgönder|tebliğ(?!name)|tebligat|h[aâ]linde|tak[dt]irde|durumunda/u;

function sonFiil(k: string): Fiil | null {
  if (/disiplin\spara\sceza/u.test(k)) return null;
  const f = SON_FIIL.find(([re]) => re.test(k))?.[1] ?? null;
  return f === "gonderme" && GERI_CEVIRME.test(k) && !(EK_TEBLIGNAME.test(k) && !ALT_MAHKEMEYE.test(k)) ? "cevirme" : f;
}

/** `k`: küçük harfli, parantezsiz kalem; `son`: son fiili (tanınmıyorsa `null`). */
type Kalem = { k: string; son: Fiil | null };

const KENAR = " .,\"“”'’";
/** Sondaki noktalama; düzenli ifadeyle karesel sürerdi. */
function sonuKirp(x: string): string {
  let n = x.length;
  while (n > 0 && KENAR.includes(x[n - 1]!)) n--;
  return x.slice(0, n);
}

/** `eksik`: özet yazmadığı bir hüküm kaldığını sonuna koyduğu "…" ile haber verdi. */
function kalemler(metin: string): { l: Kalem[]; eksik: boolean } {
  const c = trKucuk(metin)
    .replace(/[()]/g, "")
    .split(";")
    .map((x) => sonuKirp(x.replace(/\s+/g, " ").replace(/ \d+ kez ?$/u, "")).trim())
    .filter((k) => k !== "");
  return { l: c.filter((k) => k !== "…").map((k) => ({ k, son: sonFiil(k) })), eksik: c.includes("…") };
}

// --- onama ve bozma --------------------------------------------------------------------------------------------------

/**
 * Kanun yolu fiili kalemin ortasında da olabilir ("BOZULMASINA ve davanın DÜŞMESİNE"). Anlatıdaki söz hüküm değildir: ardından gelen onu bir ada bağlıyorsa ("onanmasına ilişkin
 * ilamın", "onanmasına veya bozulmasına ilişkin", "onanarak kesinleşen"), tırnak içinde aktarılıyorsa ya da yalın ad ("hükmün bozulması üzerine") kalemin sonunda değilse sayılmaz.
 */
const ONAMA_BOZMA =
  /(?<![a-zçğıöşüâîû])(?<!["“”'‘’](?=[a-zçğıöşü]+["”’']))(?:(onan(?:ması(?=[^\p{L}]*$)|masına|malarına)|onamasına|onaylanmasına|onanarak)|bozul(?:ması(?=[^\p{L}]*$)|masına|malarına)|bozularak)(?![a-zçğıöşüâîû])(?!\W{0,3}(?:(?:ve|veya|ya\sda)\s(?:onan|bozul)[a-zçğıöşü]*\W{1,3})?(?:ilişkin|dair|yönelik|yolunda|yönünde|şeklinde|karar\sveril|hükm|karşı\s|istem|tale[bp]|kesinleş(?:en|ti|mi)))/gu;
/** Düzelterek onama sözü; "kararın düzeltilmesi istemi" karar düzeltmedir. */
const DUZELTME = /düzelt(?:il|er)(?!mesi\s(?:istem|iste[ğk]|tale[bp]|yol|dilek))|değiştirilerek\s(?:[a-zçğıöşü]+\s){0,3}$|bu\s(?:şekliyle|şekli\sile|haliyle|hâliyle)\s$/u;
/** Bozma sözünden düzelterek onamaya geçiş: hüküm bozulup geri gönderilmemiş, merciince düzeltilmiştir. */
const GECIS = /yeniden\s(?:yargılama|duruşma)|gerektirmedi|gerektirmeyen|düzeltilmesi\s(?:mümkün|olanaklı)|(?:322|303|438|370)\s?['’.]/u;
/** Hükmün metninde yapılan düzeltme: "… ibaresinin çıkarılması", "… cümlesinin eklenmesi suretiyle". */
const METIN_DUZELTMESI = /(?:çıkar|ekle|yazıl|değiştiril|ilave)[a-zçğıöşü]*/u;
/** Bozmadan sonra ayrı bir hükmün incelendiğini gösteren söz: araya girdiyse bozma o hükmün değildir. */
const AYRI_HUKUM = /suç(?:un|ların)dan\s(?:kurulan|verilen|hük|mahk)|incele(?:n?mesinde|mede)|yönelik\s[^;]{0,80}temyiz|(?:yönünden|bakımından|gelince)\s?[,:]|hük(?:üm|mü|ümler)\s(?:yönünden|bakımından)|davada|davaya/u;

type KanunYolu = "O" | "D" | "B" | "?";

/** Hükümdeki onama/bozma dizisi; `?`: bozma ile düzelterek onamanın tek hüküm mü iki hüküm mü olduğu belli değil. */
function kanunYoluDizisi(l: readonly Kalem[]): KanunYolu[] {
  const c: KanunYolu[] = [];
  let bozmadanBeri = "";
  for (const { k } of l) {
    let bas = 0;
    for (const m of k.matchAll(ONAMA_BOZMA)) {
      const once = k.slice(bas, m.index);
      bas = m.index + m[0].length;
      if (m[1] === undefined) {
        c.push("B");
        bozmadanBeri = "";
        continue;
      }
      bozmadanBeri += ` ${once}`;
      const duzeltme = DUZELTME.test(once);
      if (c.at(-1) === "B" && GECIS.test(bozmadanBeri)) c[c.length - 1] = "D";
      else if (c.at(-1) === "B" && duzeltme && !AYRI_HUKUM.test(bozmadanBeri)) c[c.length - 1] = METIN_DUZELTMESI.test(bozmadanBeri) ? "D" : "?";
      else c.push(duzeltme ? "D" : "O");
    }
    bozmadanBeri += ` ${k.slice(bas)}`;
  }
  return c;
}

/** Ek kararın kaldırılması: "… tarihli ek kararının BOZULARAK ORTADAN KALDIRILMASINA". Kanun yararına bozulan ek karar (uyarlama, infaz) burada geçmez: o, incelenen kararın kendisidir. */
const EK_KARAR_KALDIRMA = /ek\skarar(?:ı|ın|ının|ların|larının)\s(?:(?!hük|karar)[^\s;]+\s){0,12}bozularak\s(?:ortadan\s)?kaldırılmasına(?:\sve\s)?/u;

/** Asıl hüküm hakkında bir kanun yolu sonucu varsa ek kararın kaldırılmasını hükümden çıkarır; tek sonuç oysa olduğu gibi bırakır. */
function ekKararsiz(l: readonly Kalem[]): readonly Kalem[] {
  const kalan = l.flatMap((x) => {
    const m = EK_KARAR_KALDIRMA.exec(x.k);
    if (m === null) return [x];
    const k = x.k.slice(m.index + m[0].length).trim();
    return k === "" ? [] : [{ k, son: x.son }];
  });
  const sonuclu = kanunYoluDizisi(kalan).length > 0 || kalan.some((x) => x.son === "ret" && ["yol", "istem", "dilekce"].includes(reddedilen(x.k) ?? ""));
  return sonuclu ? kalan : l;
}

// --- nesneler --------------------------------------------------------------------------------------------------------

/**
 * Reddedilen şeyin adı; kalemde sondaki geçerlidir. "Temyiz davasının esastan reddi" bir kanun yolu istemidir (`yol`); duruşma, tahliye, adli yardım, yürütmenin durdurulması istemi
 * kararın sonucu değildir (`yan`).
 */
const NESNE =
  /(?<yan>(?:yürütme|duruşma|murafaa|tahliye|adli yardım|vek[aâ]let ücreti|tedbir|tazminat(?! dava))(?:(?!temyiz|istinaf|düzeltme)[^;]){0,60}?(?:istem|iste[ğk]|tale[bp])[a-zçğıöşü]*)|(?<yol>(?:temyiz|istinaf|düzeltme|düzeltilmesi|itiraz|muhakeme|yenilenmesi|yararına bozma)[^;,]{0,90}?(?:istem|iste[ğk]|tale[bp]|başvuru|dilekçe|itiraz|dava)[a-zçğıöşü]*|itiraz(?:ın|ının|larının|ları)(?![a-zçğıöşü])|başvuru(?:nun|sunun|larının))|(?<dilekce>dilekçe(?:nin|sinin))|(?<dava>dava(?:nın|sının|ların|larının))|(?<istem>(?:istem|iste[ğk]|tale[bp])[a-zçğıöşü]*n)(?![a-zçğıöşü])/gu;
type Nesne = "yan" | "yol" | "dilekce" | "dava" | "istem";
/** Nesnesi özet sınırında kırpılmış ret: "… CMUK'nın 317. maddesi uyarınca REDDİNE". Bunlar temyiz/istinaf isteminin reddine ilişkin maddelerdir. */
const YOL_MADDESI = /(?<!\d)(?:317|298|426|427|432|346|352|362|366)(?!\d)/u;
/** "İstinaf başvuru TALEBİNİN": kanun yolu adının hemen ardındaki istem sözü onun parçasıdır. */
const BITISIK_AZAMI = 25;
const YOL_ADI = /temyiz|istinaf|düzeltme|itiraz/u;

function reddedilen(k: string): Nesne | null {
  let ne: Nesne | null = null;
  let sonu = 0;
  for (const m of k.matchAll(NESNE)) {
    const bu = Object.entries(m.groups!).find(([, v]) => v !== undefined)![0] as Nesne;
    if (!((bu === "istem" || bu === "dilekce") && ne === "yol" && m.index - sonu <= BITISIK_AZAMI)) ne = bu;
    sonu = m.index + m[0].length;
  }
  if (ne === "dilekce" && YOL_ADI.test(k)) return "yol";
  return ne ?? (YOL_MADDESI.test(k) || /esastan\sredd/u.test(k) ? "yol" : null);
}

/** Süre, kesinlik ya da yetki yüzünden ret: istem esastan incelenmemiştir. Aktarılan ret ("davanın süre aşımı yönünden reddine ilişkin hüküm fıkrasına yönelik temyiz isteminin REDDİNE") değil. */
const INCELENMEDEN =
  /(?<![a-zçğıöşüâîû])(?:süre(?:den|\s(?:aşımı|yönünden|bakımından)|sinde\s(?:yapıl|veril|ol)ma|si\s(?:geç|içinde\s(?:yapıl|veril|ol)ma))|incelenmeksizin|incelenmeden|kesin(?:lik|\solduğu|\solma)|miktar(?:dan|\s(?:yönünden|itibar))|yetki\s(?:yönünden|nedeniyle|bakımından))[a-zçğıöşü]*(?![a-zçğıöşü])(?!\s(?:[a-zçğıöşü]+\s){0,3}redd[a-zçğıöşü]*[\s,]+(?:dair|ilişkin|yönelik|karar|yolunda|hakkında|şeklinde))/u;
/** Kararın kendi esastan reddi; aktarılan ret ("istinaf başvurusunun esastan reddine dair karara yönelik temyiz isteminin … REDDİNE") değil. HMK 353/1-b-1 istinafın esastan reddidir. */
const ESASTAN = /esas(?:tan|dan)(?![a-zçğıöşü])(?!\s(?:[a-zçğıöşü]+\s){0,3}redd[a-zçğıöşü]*[\s,]+(?:dair|ilişkin|yönelik|karar|yolunda|hakkında|şeklinde))|353\s?\/\s?1\s?[-./]{0,2}\s?\(?b\)?\s?[-./]{0,2}\s?1(?!\d)/u;
/** Ret nedeni görev ya da yetki; "görevine son verilmesine ilişkin işlem" değil. */
const GOREV_NEDENI = /(?:görev|yetki)\s(?:yönünden|nedeniyle|bakımından|noktasından)|görevsiz|yetkisiz/u;
const KARAR_ADI = /(?:karar|hükm|hüküm|ilam|ilâm)[a-zçğıöşü]*n[ıiuü]?n?(?![a-zçğıöşü])/u;
const GOREV_KARARI = /(?:görevsizlik|yetkisizlik|birleştirme|merci)[^;]{0,40}karar/u;

// --- mahkemelere göre ------------------------------------------------------------------------------------------------

/** Usul sonuçları: esas hakkında bir hüküm yoksa. */
function usulTuru(l: readonly Kalem[]): SonucTuru {
  const var_ = (...f: Fiil[]): boolean => l.some((x) => x.son !== null && f.includes(x.son));
  if (var_("merci")) return "usul";
  if (var_("gorevsizlik")) return "gonderme";
  if (var_("dusme", "cevirme", "devir", "yer_yok", "acilmamis")) return "usul";
  return var_("gonderme") ? "gonderme" : "okunamadi";
}

/** Yargıtay ve Danıştay. */
function kanunYoluTuru(hepsi: readonly Kalem[], danistay: boolean, eksik: boolean): SonucTuru {
  const l = ekKararsiz(hepsi);
  const dizi = kanunYoluDizisi(l);
  const retler = l.filter((x) => x.son === "ret").map((x) => ({ k: x.k, ne: reddedilen(x.k) }));
  /** Davayı merciin kendisi bitirdi. */
  const bitirdi =
    l.some((x) => x.son === "dusme" || x.son === "bitirme" || (danistay && x.son === "iptal") || (x.son === "kabul" && reddedilen(x.k) === "dava")) || retler.some((x) => x.ne === "dava");
  if (dizi.length > 0) {
    if (dizi.includes("?")) return "okunamadi";
    const bozma = dizi.includes("B");
    const onama = dizi.some((x) => x !== "B");
    if ((bozma && onama) || bitirdi) return "karma";
    // Öbür istemin reddi o hükmü ayakta tutar: Yargıtay'da esastan ret, Danıştay'da süre, kesinlik ya da yetkiden başka nedenle ret.
    if (bozma) {
      const ayakta = retler.filter((x) => x.ne === "yol" && (danistay ? !INCELENMEDEN.test(x.k) : ESASTAN.test(x.k)));
      if (ayakta.some((x) => DUZELTME.test(x.k))) return "okunamadi"; // "BOZULMASINA; … DÜZELTİLEREK ESASTAN REDDİNE": tek hüküm mü, iki hüküm mü belli değil
      if (ayakta.length > 0) return "karma";
      return "bozma"; // özet kesikse de: ölçülen pay modül başlığında
    }
    return dizi.includes("D") ? "duzelterek_onama" : "onama";
  }

  const kabul = l.some((x) => x.son === "kabul");
  const iptal = l.some((x) => x.son === "iptal");
  const kaldirma = l.filter((x) => x.son === "kaldirma");
  if (kaldirma.length > 0) return kaldirma.every((x) => GOREV_KARARI.test(x.k)) && !iptal && retler.length === 0 ? "usul" : "okunamadi";
  const yol = retler.filter((x) => x.ne === "yol" || (!danistay && (x.ne === "istem" || x.ne === "dilekce")));
  const dava = retler.filter((x) => x.ne === "dava" || (danistay && x.ne === "istem"));
  if (retler.some((x) => x.ne === null)) return "okunamadi";
  if (yol.length > 0) {
    if (dava.length > 0 || iptal || kabul) return "okunamadi";
    const esastan = !danistay && yol.some((x) => ESASTAN.test(x.k));
    if (!esastan) return eksik ? "okunamadi" : "istemin_reddi";
    return l.some((x) => DUZELTME.test(x.k)) ? "okunamadi" : "esastan_ret";
  }
  if (iptal) return dava.length > 0 ? "karma" : "iptal";
  if (dava.length > 0) {
    if (kabul) return "okunamadi";
    return dava.every((x) => GOREV_NEDENI.test(x.k)) && l.some((x) => x.son === "gonderme") ? "gonderme" : "ret";
  }
  if (retler.some((x) => x.ne === "dilekce")) return "usul";
  return kabul && !l.some((x) => x.son === "merci") ? "okunamadi" : usulTuru(l);
}

/** "İstinafa konu kararın … kaldırılarak / kaldırılmasıyla": kaldırma, kalemin son fiili değildir. */
const KALDIRARAK = /(?:karar|hük(?:üm|m))[a-zçğıöşü]*(?![a-zçğıöşü])[^;]{0,200}?\skaldırıl(?:arak|masıyla|ması\s(?:ile|suretiyle)|mak\ssuretiyle)/u;
/** Bölge adliye ve bölge idare mahkemesi. */
function istinafTuru(l: readonly Kalem[]): SonucTuru {
  if (l.some((x) => x.son === "merci")) return "usul";
  if (kanunYoluDizisi(l).length > 0) return "okunamadi"; // istinaf mercii onamaz, bozmaz: aktarım ya da başka bir belge
  const kaldirma = l.filter((x) => (x.son === "kaldirma" && KARAR_ADI.test(x.k)) || KALDIRARAK.test(x.k));
  if (kaldirma.length > 0) return kaldirma.every((x) => GOREV_KARARI.test(x.k)) ? "okunamadi" : "kaldirma";
  const retler = l.filter((x) => x.son === "ret").map((x) => ({ k: x.k, ne: reddedilen(x.k) }));
  const kabul = l.some((x) => x.son === "kabul") || l.some((x) => /kabul(?:ü|leri)\sile|kabulüyle|düzeltilerek|yeniden\s(?:esas|hüküm|karar)/u.test(x.k));
  if (retler.some((x) => x.ne === null) || kabul || l.some((x) => x.son === "iptal")) return "okunamadi";
  const yol = retler.filter((x) => x.ne === "yol");
  const dava = retler.filter((x) => x.ne === "dava");
  if (yol.length > 0) return dava.length > 0 ? "okunamadi" : yol.some((x) => ESASTAN.test(x.k)) ? "esastan_ret" : "istemin_reddi";
  if (dava.length > 0) return "ret";
  return retler.length > 0 ? "okunamadi" : usulTuru(l);
}

const NORM_USULDEN = /yetkisizli|yöntemine\suygun|usulüne\suygun|dilekçe|görevli\solma|incelenmeksizin|esas\sinceleme|uygulanacak\skural|uygulama\solanağı/u;
function normTuru(l: readonly Kalem[]): SonucTuru {
  const asil = l.filter((x) => !/yürürlü[ğk][a-zçğıöşü]*\s(?:[a-zçğıöşü]+\s)?durdur/u.test(x.k) || /aykırı/u.test(x.k)); // yürürlüğü durdurma istemi yan karardır
  const iptal = asil.some((x) => x.son === "iptal");
  const retler = asil.filter((x) => x.son === "ret" || x.son === "aykiri_degil");
  const ret = retler.some((x) => !NORM_USULDEN.test(x.k));
  if (iptal && ret) return "karma";
  if (iptal) return "iptal";
  if (ret) return "ret";
  return retler.length > 0 ? "usul" : usulTuru(asil);
}

function bireyselTuru(l: readonly Kalem[]): SonucTuru {
  const var_ = (f: Fiil): boolean => l.some((x) => x.son === f);
  if (var_("ihlal")) return var_("ihlal_yok") ? "karma" : "ihlal";
  if (var_("ihlal_yok")) return "ihlal_yok";
  if (var_("kabul_edilemez")) return "kabul_edilemez";
  if (l.some((x) => x.son === "ret" && /başvuru(?:nun|ların)(?![a-zçğıöşü])[^;]{0,120}$/u.test(x.k) && !/tale[bp]|istem/u.test(x.k))) return "ret";
  return var_("dusme") || l.some((x) => /işlemden\skaldırılmasına$/u.test(x.k)) ? "usul" : "okunamadi";
}

const GOREVSIZLIK = /(?:görevli|yetkili)\s(?:ve\s(?:görevli|yetkili)\s)?(?:olan\s)?mahkeme|görevsiz|yetkisiz|(?:görevli|yetkili)\solma(?:ma|dı)/u;
/** İlk derece ve öbür kurullar: yalnız bütünüyle ret ve usul sonuçları; kabulün türü yoktur. */
function ilkDereceTuru(l: readonly Kalem[]): SonucTuru {
  if (kanunYoluDizisi(l).length > 0 || l.some((x) => x.son === "kabul" || x.son === "iptal" || x.son === "bitirme" || /kabul(?:ü|leri)(?![a-zçğıöşü])|kabulüyle|kısmen/u.test(x.k))) return "okunamadi";
  const retler = l.filter((x) => x.son === "ret").map((x) => ({ k: x.k, ne: reddedilen(x.k) }));
  if (l.some((x) => x.son === "gorevsizlik" || GOREVSIZLIK.test(x.k))) return "gonderme";
  if (retler.some((x) => x.ne === "dava" || x.ne === "istem")) return "ret";
  return retler.length > 0 ? "okunamadi" : usulTuru(l);
}

/** Tek etiket. Girdi yalnız `ozet.yaz`, `ozet.bulundu` ve `ozet.birdenCok`tur. */
export function sonucTuru(ozet: KararOzeti, mahkeme: SonucMahkemesi): SonucTuru {
  if (!ozet.bulundu || ozet.birdenCok) return "okunamadi"; // birden çok kararda hangisinin künyedeki karar olduğu belli değil
  const metin = ozet.yaz(OZET_AZAMI);
  if (metin === null) return "okunamadi";
  const { l, eksik } = kalemler(metin);
  switch (mahkeme) {
    case "yargitay":
      return kanunYoluTuru(l, false, eksik);
    case "danistay":
      return kanunYoluTuru(l, true, eksik);
    case "bam":
    case "bim":
      return istinafTuru(l);
    case "aym_norm":
      return normTuru(l);
    case "aym_bireysel":
      return bireyselTuru(l);
    case "diger":
      return ilkDereceTuru(l);
  }
}
