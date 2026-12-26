// Ham baytlardan belge metni: kaynağa göre çıkarıcı kaydı (arşiv kuyruğu tüketicisi, `kuyruk.ts`; Görev 10 düzeltme turu 1, I-2).
//
// SORUN. Kuyruk iletisi metni taşımaz; tüketici metni R2'deki ham baytlardan yeniden çıkarır. Yalnız içerik türüne (`mime`) bakan tek bir çıkarım, kaynakların kendi metnini ÜRETME biçimini
// bilemez: AYM `icerik` dizgisini (JSON'dan gelen hazır metin) bayt çözmeden `htmlMetne`'ye verir; mojibake denetimi canlıda taşıma katmanında JSON gövdesine uygulanmıştır, `icerik`'e değil
// (`baytlariCoz`'dan geçirilseydi ≥ 200 harfte %0,5'ten çok `Ã`/`Å`/`Ä±` içeren, canlıda kabul edilmiş bir karar tüketicide kalıcı `kodlama` hatası olurdu); Bedesten içerik türüne göre HTML/PDF
// seçer; KVKK `makaleKutusu` kullanır. Uydurma metin arşive girmesin diye her kaynağın
// çıkarıcısı O KAYNAĞIN ADAPTÖRÜNÜN KENDİ işlevidir (adaptör modüllerinden içe aktarılır, burada kopyası yoktur); parite testleri canlı adaptör metni = tüketici metni eşitliğini bayt bayt korur
// (`test/arsiv/ham-metin-parite.test.ts`, `*.workers.test.ts`).
//
// KAYIT. Yalnız ham baytı R2'ye yazılıp kuyruğa giren kaynaklar kayıtlıdır: `bedesten` (karar ve mevzuat), `aym`, `mevzuat_gov`, `resmi_gazete` (kuyruğa bağlanması Görev 12b'dedir; çıkarıcısı
// şimdiden kayıtlıdır ve paritesi sınanır). KVKK Kurul kayıtlı DEĞİLDİR: `ham_saklama: false` (FSEK m.31), ham kopya yazılmaz, kuyruğa ileti de gitmez; adaptörü (`kvkk.ts`) metni `makaleKutusu` ile
// çıkarır ve ham baytlardan yeniden üretilemez. Kayıtsız kaynak (ör. kapalı `yargitay`, bilinmeyen ad) için `hamdanMetin` `null` döner: çağıran metin UYDURMAZ.

import { AdaptorHatasi } from "../kaynak/hata";
import { belgeMetniCikar } from "../kaynak/bedesten-ortak";
import { hamdanIcerikMetni } from "../kaynak/adaptorler/aym";
import { hamdanMetin as mevzuatGovHamdanMetin } from "../kaynak/adaptorler/mevzuat-gov";
import { kalemHamdanMetin } from "../kaynak/adaptorler/resmi-gazete";

/** Ham baytlardan metin; gövdesi resim olan PDF'in uyarısı `uyarilar`a eklenir. `mime`: R2 nesnesinin içerik türü (parametresiz, küçük harfli). Çıkarım hatası `AdaptorHatasi` (ya da `TypeError`) olarak yayılır. */
export type HamMetinCikarici = (bayt: Uint8Array, mime: string, uyarilar: string[]) => string | Promise<string>;

/** HTML bekleyen adaptörlerin canlı yolda yazdığı içerik türleri (`belgeKur(…, "text/html", …)`). */
function htmlBekleyen(cikar: (bayt: Uint8Array) => string): HamMetinCikarici {
  return (bayt, mime) => {
    if (mime !== "text/html") throw new AdaptorHatasi("ayristirma", "desteklenmeyen_mime"); // adaptör yalnız `text/html` yazar; başka tür metne zorlanmaz
    return cikar(bayt);
  };
}

const CIKARICILAR: ReadonlyMap<string, HamMetinCikarici> = new Map<string, HamMetinCikarici>([
  ["bedesten", belgeMetniCikar],
  ["aym", htmlBekleyen(hamdanIcerikMetni)],
  ["mevzuat_gov", htmlBekleyen(mevzuatGovHamdanMetin)],
  ["resmi_gazete", kalemHamdanMetin],
]);

/** Kaynağın ham-metin çıkarıcısı kayıtlı mı? (İleti işlenmeden, R2 okunmadan önce sorulur.) */
export function hamMetinCikaricisiVarMi(kaynak: string): boolean {
  return CIKARICILAR.has(kaynak);
}

/** İçerik türünü çıkarıcıların beklediği biçime getirir: parametresiz, küçük harfli (`text/html; charset=utf-8` → `text/html`). */
function mimeNormalle(mime: string): string {
  return mime.split(";", 1)[0]!.trim().toLowerCase();
}

/**
 * `kaynak`ın kendi adaptör işleviyle ham baytlardan metni çıkarır; metnin eksik olduğunu söyleyen uyarı `uyarilar`a eklenir (belgesine taşımayan çağıran eksik gövdeyi «tam» diye yazardı: liste zorunludur). Çıkarıcısı olmayan kaynak için `null` (metin uydurulmaz). Çıkarım hatası (`AdaptorHatasi`, `TypeError`) yayılır.
 */
export async function hamdanMetin(kaynak: string, bayt: Uint8Array, mime: string, uyarilar: string[]): Promise<string | null> {
  const cikarici = CIKARICILAR.get(kaynak);
  if (cikarici === undefined) return null;
  return cikarici(bayt, mimeNormalle(mime), uyarilar);
}
