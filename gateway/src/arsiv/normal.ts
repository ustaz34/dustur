// Türkçe normalleştirme, kökleyici, güvenli FTS5 sorgu kurucu ve kişisel veri maskeleme (Arşiv temeli, Görev 1).
//
// Saf ve eşzamanlıdır: ağ, depo, saat ve günlük yok. Aynı işlevler hem dizinleme hem sorgu tarafında kullanılır; bu yüzden çıktıları sürümlüdür
// (hangi sabitin artacağı değişikliğin türüne bağlıdır): KÖKLEYİCİ (algoritma, ek tabloları ya da seçilen kökleyici) değişirse `KOKLEYICI_SURUMU` artar; `normalMetin` (ya da `maskele`/`parcala`) kuralı
// değişirse `sicak-depo.ts` `ISLEME_SURUMU` artar. İkisi de "özdeş belge" kararına girer: biri değişince aynı `ham_sha256`li belge yeniden işlenir ve dizin yeniden kurulur.
//
// Kökleyici seçimi (Adım 1)
//   İki aday da bu dosyadadır ve `KOKLEYICILER` kaydının arkasında durur (Görev 3 ikisini de ölçer):
//   - `snowball`: Snowball "turkish" kökleyicisinin (`algorithms/turkish.sbl`) saf TypeScript portu. ÇALIŞMA ZAMANI BAĞIMLILIĞI YOK.
//   - `hafif`:    bu depoya özgü, elle yazılmış hafif ek atıcı (aşağıda). Üçüncü taraf kodu içermez.
//   Varsayılan `snowball` (`KOKLEYICI_SURUMU = "snowball@1"`).
//
// Lisans ve köken (Snowball portu)
//   Özgün kökleyici: Evren (Kapusuz) Çilden'in Snowball Türkçe kökleyicisi (`algorithms/turkish.sbl`; Eryiğit ve Adalı, 2004, "An Affix Stripping Morphological
//   Analyzer for Turkish" makalesindeki ek zincirine dayanır). Snowball projesi: https://snowballstem.org/ ; depo: https://github.com/snowballstem/snowball
//   Lisans: BSD 3-Maddeli Lisans (depodaki `COPYING`). Bu dosyadaki `snowball` kodu o kaynağın elle yapılmış bir TypeScript çevirisidir (türetilmiş eser);
//   lisansın gerektirdiği bildirim aşağıda aynen korunmuştur.
//
//     Copyright (c) 2001, Dr Martin Porter
//     Copyright (c) 2004,2005, Richard Boulton
//     Copyright (c) 2013, Yoshiki Shibukawa
//     Copyright (c) 2006-2025, Olly Betts
//     All rights reserved.
//
//     Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
//       1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
//       2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation
//          and/or other materials provided with the distribution.
//       3. Neither the name of the copyright holders nor the names of its contributors may be used to endorse or promote products derived from this software
//          without specific prior written permission.
//     THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
//     IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDERS OR CONTRIBUTORS BE
//     LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
//     OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
//     LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH
//     DAMAGE.
//
//   Port yöntemi: Snowball çalışma zamanı ya da derleyici çıktısı kopyalanmadı. `or` / `try` / `do` / `test` / `not` / `[` `]` / `delete` işleçlerinin geriye
//   doğru (backward mode) anlamları küçük birleştiriciler olarak yeniden uygulandı; ek tabloları ve zincir yapısı .sbl'dekini izler.
//   Doğrulama: çıktı, Snowball tabanlı BAĞIMSIZ bir başvuru gerçeklemesiyle (rust-stemmers 'turkish', MIT; yalnız yerelde bir sınama aracı olarak koşturuldu,
//   depoya girmez ve bağımlılık değildir) ~3,5 milyon sözcükte (depodaki gerçek metin belirteçleri + sentetik ek zincirleri) karşılaştırıldı: 0 fark.
//   Başvuru gerçeklemesinin Snowball sürümü eskidir: apostrofla ayrılan özel ad eki temizliği (`remove_proper_noun_suffix`, yeni sürümlerde var) ona ve bu
//   porta YOKTUR; zaten belirteçler buraya `normalMetin`'den (apostrofsuz, yalnız harf) gelir. `snowball@1` bu davranışı adlandırır.
//
// `normalMetin` kuralları (sırayla)
//   1. `INDEKSLENMEYEN_BELIRTECLER` (`[TCKN]` ... ve korpusun `[AD]` maskesi) atılır (indekslenmez).
//   2. `trKucuk` (NFC, `İ→i`, `I→ı`, küçük harf), ardından şapkalı ünlüler düzleşir (`â→a`, `î→i`, `û→u`, `ê→e`, `ô→o`). `ç ğ ı ö ş ü` KORUNUR.
//   3. Sıralı madde göndermeleri `madde_N` olur (apostrofu atmadan ÖNCE): `49. madde`, `49. maddesi`, `49 uncu madde`, `49'uncu maddesi`, `5 inci madde` ...
//   4. Apostroflu ek atılır: `Ankara'dan` → `ankara`, `TBK'nın` → `tbk`.
//   5. Madde biçimleri tekleşir: `m.5`, `m. 5`, `md. 5`, `madde 5`, `Madde-5` → `madde_5`; `madde 5/A` → `madde_5_a`.
//   6. Kanun biçimleri tekleşir: `6098 sayılı`, `6098 sayili`, `6098 S.K.` → `kanun_6098` (numara `kanunNoNormallestir`'den geçer).
//   7. Harf, rakam ve `_` dışındaki her şey boşluk olur; boşluklar tekleşir.
//   Çıktı tek boşlukla ayrılmış belirteçlerdir.
//   Not (Görev 4/5): FTS5 `unicode61`, `_` karakterini ayırıcı sayar; `madde_5` dizinde `madde` + `5` olur. Sorgu da aynı belirteçleyiciden geçtiği için
//   tırnaklı terim (`"madde_5"`) iki belirteçlik bir ifade olarak eşleşir; `tokenchars '_'` verilirse tek belirteç olur. İkisi de tutarlıdır.
//
// `ftsSorgusu` çıktısı, `parca_fts MATCH ?` parametresine DOĞRUDAN bağlanabilir: yalnız `normal:"..."` ve `kok:"..."` terimleri `OR` ile bağlanır; her terim
// çift tırnaklı bir dizgidir ve içindeki `"` ikiye katlanır. Kullanıcı metni hiçbir zaman işleç (`OR`, `NEAR`, `*`, `^`, `-`, `:`) olarak yorumlanmaz.
// Yalnız sorguda, tırnaksız durak sözcükler (`SORGU_DURAK_SOZCUKLERI`: `ve`, `ile`, `and`, `near` ...) başka terim kalıyorsa atılır; dizin tarafı değişmez.
// Yalnız sorguda, `hükûmet` iki yazımıyla aranır (`yazimlar`): 2. kural onu `hükumet` yapar, yaygın yazım `hükümet` ise dizinde ayrı sözcüktür.
// Yalnız sorguda, büyük `I` hem `ı` hem `i` okunur (`okunuslar`): Türkçe klavyesi olmayan `Ihale` yazar, 2. kural onu dizinde olmayan `ıhale` yapar.
// Yalnız sorguda, sözcük dizindeki öbür kökleriyle birlikte aranır (`oburTerimler`): `fesih` yazan `feshi`, `feshin` geçen kararı da bulur. Tırnaklı ifade yazıldığı gibi aranır.
// TERİMLER `OR` İLE BAĞLANIR (`AND` DEĞİL): doğal dil sorgularında (12-16 terim) `AND` hemen hiçbir parçayı eşleştirmez (ölçüm: 50 sorunun 48'inde 0 sonuç, recall@10 %0);
// `OR` + bm25 sıralaması %88-92'ye çıkar. Tırnaklı ifade tek bir terimdir (`normal:"..."`), o da `OR` ile bağlıdır: ifade ZORUNLU değil, yalnız sıralamayı yükseltir.
// ÇAĞIRAN SIRALAMAK ZORUNDADIR: `... WHERE parca_fts MATCH ? ORDER BY bm25(parca_fts)` (`FTS_SIRALAMA`; FTS5'te DÜŞÜK değer daha iyidir). Sıralamasız `OR` sorgusu ilgisiz
// sonuç döker.
//
// `maskele`: `[TCKN]`, `[IBAN]`, `[KART]`, `[TELEFON]`, `[EPOSTA]`. TCKN yalnız resmî T.C. kimlik sağlama toplamına uyan 11 hanede maskelenir
// (esas/karar numaraları `2016/57111` hiçbir zaman maskelenmez); kart numarası Luhn, yabancı IBAN mod-97 sağlamasından geçmelidir. IBAN/kartın ardındaki
// sözcük ya da rakam (`... DEUTSCHE BANK`, `... 12/25`) maskeye katılmaz.

import { trKucuk } from "../turkce";
import { kanunNoNormallestir } from "../tr-uri";

// ====================================================================================================================
// 1. Snowball Türkçe kökleyicisi (saf TS portu)
// ====================================================================================================================

// Snowball'un geriye doğru (backward mode) çalışan küçük bir yorumlayıcısı. Durum `Z`'dedir; imleç `c` sözcüğün SONUNDAN başlar ve sola gider.
// Kaydetme/geri alma imlecin sözcük SONUNA uzaklığı (`l - c`) üzerinden yapılır: silme sonrası imleç doğru yere döner (Snowball çalışma zamanındaki gibi).
type Z = {
  b: string[]; // sözcüğün karakterleri
  c: number; // imleç
  lb: number; // geriye doğru sınır (sözcük başı)
  ket: number; // dilim sağ ucu
  bra: number; // dilim sol ucu
  devam: boolean; // `continue_stemming_noun_suffixes`
};
type R = (z: Z) => boolean;

const DOGRU: R = () => true;
const mesafe = (z: Z): number => z.b.length - z.c;
const geriAl = (z: Z, m: number): void => {
  z.c = z.b.length - m;
};

/** `A B C ...` (dizi): biri başarısız olursa başarısız; imleç geri ALINMAZ (geri alma `veya`/`dene`/`sina`/`degil`/`yap`'ındır). */
const ve =
  (...f: R[]): R =>
  (z) => {
    for (const g of f) if (!g(z)) return false;
    return true;
  };
/** `A or B or C`: her seçenek öncesi imleç kaydedilir; başarısız olan seçenek imleci geri alır (kalan durum geri alınmaz). Sonuncu seçenek doğrudan çalışır. */
const veya =
  (...f: R[]): R =>
  (z) => {
    for (let i = 0; i < f.length - 1; i++) {
      const m = mesafe(z);
      if (f[i]!(z)) return true;
      geriAl(z, m);
    }
    return f[f.length - 1]!(z);
  };
/** `try A`. */
const dene =
  (f: R): R =>
  (z) => {
    const m = mesafe(z);
    if (!f(z)) geriAl(z, m);
    return true;
  };
/** `test A`: A'yı dener, imleci HER DURUMDA geri alır, A'nın sonucunu verir. */
const sina =
  (f: R): R =>
  (z) => {
    const m = mesafe(z);
    const s = f(z);
    geriAl(z, m);
    return s;
  };
/** `not A`. */
const degil =
  (f: R): R =>
  (z) => {
    const m = mesafe(z);
    const s = f(z);
    geriAl(z, m);
    return !s;
  };
/** `do A`: A'nın sonucu ne olursa olsun başarılı; imleç geri alınır. */
const yap =
  (f: R): R =>
  (z) => {
    const m = mesafe(z);
    f(z);
    geriAl(z, m);
    return true;
  };

/** Sözcüğün sonunda (imlecin solunda) tam olarak `s` varsa tüketir. */
const harf =
  (s: string): R =>
  (z) => {
    const n = s.length;
    if (z.c - n < z.lb) return false;
    for (let i = 0; i < n; i++) if (z.b[z.c - n + i] !== s[i]) return false;
    z.c -= n;
    return true;
  };
/** `among(...)`: eşleşen EN UZUN dizeyi tüketir. */
const icinden = (...liste: string[]): R => {
  const sirali = [...liste].sort((a, b) => b.length - a.length);
  const secenekler = sirali.map(harf);
  return (z) => {
    const c0 = z.c;
    for (const s of secenekler) {
      if (s(z)) return true;
      z.c = c0;
    }
    return false;
  };
};
/** Bir karakter grubuna ait tek karakter tüketir (`vowel` vb.). */
const grup =
  (kume: string): R =>
  (z) => {
    if (z.c <= z.lb || !kume.includes(z.b[z.c - 1]!)) return false;
    z.c--;
    return true;
  };
/** Gruba ait OLMAYAN tek karakter tüketir (`non-vowel`). */
const grupDisi =
  (kume: string): R =>
  (z) => {
    if (z.c <= z.lb || kume.includes(z.b[z.c - 1]!)) return false;
    z.c--;
    return true;
  };
/** `goto G`: solda gruba ait bir karakter bulunana dek ilerler; imleç o karakterin SAĞINDA kalır (tüketmez). */
const git =
  (kume: string): R =>
  (z) => {
    while (z.c > z.lb) {
      if (kume.includes(z.b[z.c - 1]!)) return true;
      z.c--;
    }
    return false;
  };
/** `next`. */
const ileri: R = (z) => {
  if (z.c <= z.lb) return false;
  z.c--;
  return true;
};
/** `[`. */
const ac: R = (z) => {
  z.ket = z.c;
  return true;
};
/** `]`. */
const kapa: R = (z) => {
  z.bra = z.c;
  return true;
};
/** `delete`. */
const sil: R = (z) => {
  if (z.bra < 0 || z.bra > z.ket || z.ket > z.b.length) return false;
  const n = z.ket - z.bra;
  z.b.splice(z.bra, n);
  if (z.c >= z.ket) z.c -= n;
  else if (z.c > z.bra) z.c = z.bra;
  z.ket -= n;
  return true;
};
const devamEt: R = (z) => {
  z.devam = true;
  return true;
};
const devamEtme: R = (z) => {
  z.devam = false;
  return true;
};

const UNLU = "aeıioöuü";
const U = "ıiuü";
const UNLU1 = "aıou";
const UNLU2 = "eiöü";
const UNLU3 = "aı";
const UNLU4 = "ei";
const UNLU5 = "ou";
const UNLU6 = "öü";

const unlu = grup(UNLU);
const unluDegil = grupDisi(UNLU);
const buU = grup(U);

/** `check_vowel_harmony`: sözcüğün son ünlüsüne (ekin ünlüsü) göre solda uyumlu bir ünlü var mı. */
const unluUyumu: R = sina(
  ve(
    git(UNLU),
    veya(
      ve(harf("a"), git(UNLU1)),
      ve(harf("e"), git(UNLU2)),
      ve(harf("ı"), git(UNLU3)),
      ve(harf("i"), git(UNLU4)),
      ve(harf("o"), git(UNLU5)),
      ve(harf("ö"), git(UNLU6)),
      ve(harf("u"), git(UNLU5)),
      ve(harf("ü"), git(UNLU6)),
    ),
  ),
);

const istegeBagliUnsuz = (c: string): R =>
  veya(ve(harf(c), sina(unlu)), ve(degil(harf(c)), sina(ve(ileri, unlu))));
const istegeBagliN = istegeBagliUnsuz("n");
const istegeBagliS = istegeBagliUnsuz("s");
const istegeBagliY = istegeBagliUnsuz("y");
const istegeBagliU: R = veya(ve(buU, sina(unluDegil)), ve(degil(buU), sina(ve(ileri, unluDegil))));

// Ek işaretçileri: `mX` adları .sbl'deki `mark_X` yordamlarının karşılığıdır (`mYDU` = `mark_yDU`, `mNUn` = `mark_nUn`, `mYmUs` = `mark_ymUs_` ...).
// Büyük harf (`A`, `U`, `D`) ünlü uyumlu alternatifleri, küçük harf (`y`, `n`, `s`) isteğe bağlı kaynaştırma ünsüzünü gösterir.
const mPossessives: R = ve(icinden("mız", "miz", "muz", "müz", "nız", "niz", "nuz", "nüz", "m", "n"), istegeBagliU);
const mSU: R = ve(unluUyumu, buU, istegeBagliS);
const mLArI: R = icinden("leri", "ları");
const mYU: R = ve(unluUyumu, buU, istegeBagliY);
const mNU: R = ve(unluUyumu, icinden("nı", "ni", "nu", "nü"));
const mNUn: R = ve(unluUyumu, icinden("ın", "in", "un", "ün"), istegeBagliN);
const mYA: R = ve(unluUyumu, icinden("a", "e"), istegeBagliY);
const mNA: R = ve(unluUyumu, icinden("na", "ne"));
const mDA: R = ve(unluUyumu, icinden("da", "de", "ta", "te"));
const mNDA: R = ve(unluUyumu, icinden("nda", "nde"));
const mDAn: R = ve(unluUyumu, icinden("dan", "den", "tan", "ten"));
const mNDAn: R = ve(unluUyumu, icinden("ndan", "nden"));
const mYLA: R = ve(unluUyumu, icinden("la", "le"), istegeBagliY);
const mKi: R = harf("ki");
const mNCA: R = ve(unluUyumu, icinden("ca", "ce"), istegeBagliN);
const mYUm: R = ve(unluUyumu, icinden("ım", "im", "um", "üm"), istegeBagliY);
const mSUn: R = ve(unluUyumu, icinden("sın", "sin", "sun", "sün"));
const mYUz: R = ve(unluUyumu, icinden("ız", "iz", "uz", "üz"), istegeBagliY);
const mSUnUz: R = icinden("sınız", "siniz", "sunuz", "sünüz");
const mLAr: R = ve(unluUyumu, icinden("ler", "lar"));
const mNUz: R = ve(unluUyumu, icinden("nız", "niz", "nuz", "nüz"));
const mDUr: R = ve(unluUyumu, icinden("tır", "tir", "tur", "tür", "dır", "dir", "dur", "dür"));
const mCAsInA: R = icinden("casına", "cesine");
const mYDU: R = ve(
  unluUyumu,
  icinden(
    ...["tım", "tim", "tum", "tüm", "dım", "dim", "dum", "düm"],
    ...["tın", "tin", "tun", "tün", "dın", "din", "dun", "dün"],
    ...["tık", "tik", "tuk", "tük", "dık", "dik", "duk", "dük"],
    ...["tı", "ti", "tu", "tü", "dı", "di", "du", "dü"],
  ),
  istegeBagliY,
);
const mYsA: R = ve(icinden("sam", "san", "sak", "sem", "sen", "sek", "sa", "se"), istegeBagliY);
const mYmUs: R = ve(unluUyumu, icinden("mış", "miş", "muş", "müş"), istegeBagliY);
const mYken: R = ve(harf("ken"), istegeBagliY);

const nominalFiilEkleri: R = ve(
  ac,
  devamEt,
  veya(
    veya(mYmUs, mYDU, mYsA, mYken),
    ve(mCAsInA, veya(mSUnUz, mLAr, mYUm, mSUn, mYUz, DOGRU), mYmUs),
    ve(mLAr, kapa, sil, dene(ve(ac, veya(mDUr, mYDU, mYsA, mYmUs))), devamEtme),
    ve(mNUz, veya(mYDU, mYsA)),
    ve(veya(mSUnUz, mYUz, mSUn, mYUm), kapa, sil, dene(ve(ac, mYmUs))),
    ve(mDUr, kapa, sil, dene(ve(ac, veya(mSUnUz, mLAr, mYUm, mSUn, mYUz, DOGRU), mYmUs))),
  ),
  kapa,
  sil,
);

// `stem_suffix_chain_before_ki` özyinelemelidir: gövde kendini `kiZinciri` aracılığıyla çağırır.
const kiZinciri: R = (z) => kiOncesiZincir(z);
const kiOncesiZincir: R = ve(
    ac,
    mKi,
    veya(
      ve(
        mDA,
        kapa,
        sil,
        dene(
          ve(
            ac,
            veya(
              ve(mLAr, kapa, sil, dene(kiZinciri)),
              ve(mPossessives, kapa, sil, dene(ve(ac, mLAr, kapa, sil, kiZinciri))),
            ),
          ),
        ),
      ),
      ve(
        mNUn,
        kapa,
        sil,
        dene(
          ve(
            ac,
            veya(
              ve(mLArI, kapa, sil),
              ve(ac, veya(mPossessives, mSU), kapa, sil, dene(ve(ac, mLAr, kapa, sil, kiZinciri))),
              kiZinciri,
            ),
          ),
        ),
      ),
      ve(
        mNDA,
        veya(
          ve(mLArI, kapa, sil),
          ve(mSU, kapa, sil, dene(ve(ac, mLAr, kapa, sil, kiZinciri))),
          kiZinciri,
        ),
      ),
    ),
  );

const adEkleri: R = veya(
  ve(ac, mLAr, kapa, sil, dene(kiZinciri)),
  ve(
    ac,
    mNCA,
    kapa,
    sil,
    dene(
      veya(
        ve(mLArI, kapa, sil),
        ve(ac, veya(mPossessives, mSU), kapa, sil, dene(ve(ac, mLAr, kapa, sil, kiZinciri))),
        ve(ac, mLAr, kapa, sil, kiZinciri),
      ),
    ),
  ),
  ve(
    ac,
    veya(mNDA, mNA),
    veya(
      ve(mLArI, kapa, sil),
      ve(mSU, kapa, sil, dene(ve(ac, mLAr, kapa, sil, kiZinciri))),
      kiZinciri,
    ),
  ),
  ve(
    ac,
    veya(mNDAn, mNU),
    veya(ve(mSU, kapa, sil, dene(ve(ac, mLAr, kapa, sil, kiZinciri))), ve(mLArI, kapa, sil)),
  ),
  ve(
    ac,
    mDAn,
    kapa,
    sil,
    dene(
      ve(
        ac,
        veya(
          ve(mPossessives, kapa, sil, dene(ve(ac, mLAr, kapa, sil, kiZinciri))),
          ve(mLAr, kapa, sil, dene(kiZinciri)),
          kiZinciri,
        ),
      ),
    ),
  ),
  ve(
    ac,
    veya(mNUn, mYLA),
    kapa,
    sil,
    dene(
      veya(
        ve(ac, mLAr, kapa, sil, kiZinciri),
        ve(ac, veya(mPossessives, mSU), kapa, sil, dene(ve(ac, mLAr, kapa, sil, kiZinciri))),
        kiZinciri,
      ),
    ),
  ),
  ve(ac, mLArI, kapa, sil),
  kiZinciri,
  ve(
    ac,
    veya(mDA, mYU, mYA),
    kapa,
    sil,
    dene(
      ve(
        ac,
        veya(ve(mPossessives, kapa, sil, dene(ve(ac, mLAr))), mLAr),
        kapa,
        sil,
        dene(kiZinciri),
      ),
    ),
  ),
  ve(ac, veya(mPossessives, mSU), kapa, sil, dene(ve(ac, mLAr, kapa, sil, kiZinciri))),
);

/** `is_reserved_word`: sözcük tam olarak `ad` ya da `soyad`. */
const ayrilmisSozcuk: R = ve(harf("ad"), dene(harf("soy")), (z) => z.c === z.lb);

/** `append_U_to_stems_ending_with_d_or_g`. */
const dgSonrasiUnluEkle: R = (z) => {
  const son = z.b[z.b.length - 1];
  if (son !== "d" && son !== "g") return false;
  const sonUnlu = ((): string | null => {
    for (let i = z.b.length - 1; i >= z.lb; i--) if (UNLU.includes(z.b[i]!)) return z.b[i]!;
    return null;
  })();
  if (sonUnlu === null) return false;
  if ("aı".includes(sonUnlu)) z.b.push("ı");
  else if ("ei".includes(sonUnlu)) z.b.push("i");
  else if ("ou".includes(sonUnlu)) z.b.push("u");
  else z.b.push("ü"); // ö, ü
  return true;
};

/** `post_process_last_consonants`: son `b c d ğ` → `p ç t k`. */
const sonUnsuzYumusa: R = (z) => {
  const i = z.b.length - 1;
  if (i < z.lb) return false;
  const k = { b: "p", c: "ç", d: "t", ğ: "k" }[z.b[i]! as "b"];
  if (k === undefined) return false;
  z.b[i] = k;
  return true;
};

/** `more_than_one_syllable_word`: en az iki ünlü. */
const ikidenFazlaHece = (b: string[]): boolean => {
  let n = 0;
  for (const ch of b) if (UNLU.includes(ch) && ++n === 2) return true;
  return false;
};

const nominalFiilEkleriYap = yap(nominalFiilEkleri);
const adEkleriYap = yap(adEkleri);
const ayrilmisDegil = degil(ayrilmisSozcuk);

/** Snowball Türkçe: tek bir küçük harfli sözcüğü köklendirir. */
export function snowballKok(kelime: string): string {
  const z: Z = { b: Array.from(kelime), c: 0, lb: 0, ket: 0, bra: 0, devam: true };
  if (!ikidenFazlaHece(z.b)) return kelime; // `more_than_one_syllable_word`
  z.c = z.b.length;
  nominalFiilEkleriYap(z);
  if (!z.devam) return z.b.join(""); // `continue_stemming_noun_suffixes` yanlış: `stem` başarısız olur, postlude koşmaz
  adEkleriYap(z);
  // postlude (`backwards (not is_reserved_word do append_U_to_stems_ending_with_d_or_g do post_process_last_consonants)`)
  z.c = z.b.length;
  if (!ayrilmisDegil(z)) return z.b.join("");
  dgSonrasiUnluEkle(z);
  sonUnsuzYumusa(z);
  return z.b.join("");
}

// ====================================================================================================================
// 2. Hafif ek atıcı (`hafif`)
// ====================================================================================================================

// Bu depoya özgü, elle yazılmış hafif kökleyici (üçüncü taraf kodu yok). Yalnız çekim eklerini (çoğul, iyelik, hâl) ve birkaç yaygın ek-fiili atar; yapım eklerine
// (`-lık`, `-cı`, `-sız` ...) ve geçmiş zaman/kişi eklerine DOKUNMAZ (`tazminatı` içindeki `-tı` gibi isim sonlarıyla karışır). Ünlü uyumu denetlemez:
// ek tablosu uyum biçimleriyle açık yazılıdır.
// Kurallar: en uzun ek önce; her turda tek ek; en çok 4 tur; kalan gövde ünlü içermeli ve en az 3 harf olmalı (çoğul `-lar/-ler` ile başlayan eklerde 2 harf yeter: `evler` → `ev`).
// Hiç ek atıldıysa sonda yumuşamış ünsüz sertleşir (`b c d ğ` → `p ç t k`), böylece `kitabı` ile `kitap` buluşur.

const HAFIF_EKLER: readonly string[] = [
  // çoğul + iyelik/hâl birleşimleri
  "larının", "lerinin", "larında", "lerinde", "larından", "lerinden", "larına", "lerine", "larını", "lerini",
  "ların", "lerin", "ları", "leri", "lar", "ler",
  // bulunma/çıkma/yönelme/ilgi ekleri ve "-ki"
  "ndaki", "ndeki", "daki", "deki", "taki", "teki", "ndan", "nden", "dan", "den", "tan", "ten", "nda", "nde", "da", "de", "ta", "te", "na", "ne",
  "nın", "nin", "nun", "nün", "ya", "ye", "yı", "yi", "yu", "yü", "yla", "yle", "la", "le", "ca", "ce", "ça", "çe", "ki",
  // iyelik
  "ımız", "imiz", "umuz", "ümüz", "ınız", "iniz", "unuz", "ünüz", "sı", "si", "su", "sü", "ım", "im", "um", "üm", "ın", "in", "un", "ün",
  // fiil: mastar, ortaç, ek-fiil
  "ması", "mesi", "mak", "mek", "ma", "me", "mış", "miş", "muş", "müş", "yor", "tır", "tir", "tur", "tür", "dır", "dir", "dur", "dür", "ken",
  // tek harfli hâl ekleri
  "ı", "i", "u", "ü", "a", "e",
].sort((a, b) => b.length - a.length);

const HAFIF_YUMUSAMA: Readonly<Record<string, string>> = { b: "p", c: "ç", d: "t", ğ: "k" };

/** Hafif ek atıcı: tek bir küçük harfli sözcüğü köklendirir. */
export function hafifKok(kelime: string): string {
  let k = kelime;
  let atildi = false;
  for (let tur = 0; tur < 4; tur++) {
    const ek = HAFIF_EKLER.find((e) => {
      if (!k.endsWith(e)) return false;
      const govde = k.slice(0, k.length - e.length);
      return govde.length >= (/^l[ae]r/.test(e) ? 2 : 3) && [...govde].some((ch) => UNLU.includes(ch));
    });
    if (ek === undefined) break;
    k = k.slice(0, k.length - ek.length);
    atildi = true;
  }
  const yumusak = atildi ? HAFIF_YUMUSAMA[k[k.length - 1] ?? ""] : undefined;
  return yumusak === undefined ? k : k.slice(0, -1) + yumusak;
}

// ====================================================================================================================
// 3. Kökleyici kaydı
// ====================================================================================================================

export type KokleyiciAdi = "snowball" | "hafif";

/** Ad → tek sözcük köklendiren işlev (girdi: `normalMetin` çıktısındaki küçük harfli, yalnız harflerden oluşan bir belirteç). */
export const KOKLEYICILER: Record<KokleyiciAdi, (kelime: string) => string> = {
  snowball: snowballKok,
  hafif: hafifKok,
};

/**
 * Dizinin hangi kökleyiciyle kurulduğunu adlandırır; YALNIZ kökleyici (algoritma, ek tabloları ya da seçilen kökleyici) değişirse bu sürüm artar ve dizin yeniden kurulur.
 * `normalMetin` kuralı değişirse artan sabit bu değil, `sicak-depo.ts` `ISLEME_SURUMU`dur (`parca.normal` ve `parca.kok` normalleştirme çıktısından üretilir).
 */
export const KOKLEYICI_SURUMLERI: Record<KokleyiciAdi, string> = { snowball: "snowball@1", hafif: "hafif@1" };

/** Seçilen kökleyici (Görev 3 ölçümünün sonucuna göre değişebilir). */
export const SECILEN_KOKLEYICI: KokleyiciAdi = "snowball";
export const KOKLEYICI_SURUMU: string = KOKLEYICI_SURUMLERI[SECILEN_KOKLEYICI];

/** Çok uzun belirteçlere (ör. ikili veri sızıntısı) kökleyici uygulanmaz. */
const KOKLEME_AZAMI_UZUNLUK = 64;

/**
 * `normalMetin` çıktısındaki her saf harf belirtecini köklendirir; rakam ya da `_` içeren belirteçler (`madde_5`, `kanun_6098`, `2016`) aynen kalır.
 * Çıktı tek boşlukla ayrılmış belirteçlerdir; belirteç sayısı değişmez. Kökleyici boş dize verirse sözcük aynen kalır.
 */
export function kokMetin(normal: string, kokleyici: KokleyiciAdi = SECILEN_KOKLEYICI): string {
  if (normal === "") return "";
  const kok = KOKLEYICILER[kokleyici];
  return normal
    .split(" ")
    .map((t) => (t.length <= KOKLEME_AZAMI_UZUNLUK && SAF_HARF_RE.test(t) ? kok(t) || t : t))
    .join(" ");
}
const SAF_HARF_RE = /^[\p{L}\p{M}]+$/u;

// ====================================================================================================================
// 4. Maskeleme
// ====================================================================================================================

export const MASKE_BELIRTECLERI = ["[TCKN]", "[IBAN]", "[KART]", "[TELEFON]", "[EPOSTA]"] as const;

/**
 * `normalMetin`'in dizine HİÇ almadığı belirteçler: `maskele`'nin ürettikleri + korpusun kendi kişi adı maskesi `[AD]` (`maskele` onu ÜRETMEZ; yalnız korpustan gelir).
 */
export const INDEKSLENMEYEN_BELIRTECLER = [...MASKE_BELIRTECLERI, "[AD]"] as const;

/** T.C. kimlik numarası sağlaması: 11 hane, ilki 0 değil, 10. hane ((tek*7 - çift) mod 10), 11. hane (ilk 10'un toplamı mod 10). */
function tcknGecerli(s: string): boolean {
  if (!/^[1-9][0-9]{10}$/.test(s)) return false;
  const d = Array.from(s, Number) as number[];
  const tek = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!;
  const cift = d[1]! + d[3]! + d[5]! + d[7]!;
  if ((((tek * 7 - cift) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

/** Luhn sağlaması (yalnız rakam dizisi). */
function luhnGecerli(rakamlar: string): boolean {
  let toplam = 0;
  let cift = false;
  for (let i = rakamlar.length - 1; i >= 0; i--) {
    let n = rakamlar.charCodeAt(i) - 48;
    if (cift) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    toplam += n;
    cift = !cift;
  }
  return toplam % 10 === 0;
}

/** IBAN kayıt defterindeki ülke başına toplam uzunluk (ülke kodu dâhil). Tabloda olmayan ülkelerde 15-34 arası her uzunluk denenir. */
const IBAN_UZUNLUKLARI: ReadonlyMap<string, number> = new Map(
  Object.entries({
    AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, BR: 29, BY: 28, CH: 21, CR: 22, CY: 28, CZ: 24, DE: 22, DK: 18, DO: 28,
    EE: 20, EG: 29, ES: 24, FI: 18, FO: 18, FR: 27, GB: 22, GE: 22, GI: 23, GL: 18, GR: 27, GT: 28, HR: 21, HU: 28, IE: 22, IL: 23, IQ: 23, IS: 26,
    IT: 27, JO: 30, KW: 30, KZ: 20, LB: 28, LC: 32, LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MD: 24, ME: 22, MK: 19, MR: 27, MT: 31, MU: 30, NL: 18,
    NO: 15, PK: 24, PL: 28, PS: 29, PT: 25, QA: 29, RO: 24, RS: 22, SA: 24, SC: 31, SE: 24, SI: 19, SK: 24, SM: 27, ST: 25, SV: 28, TL: 23, TN: 24,
    TR: 26, UA: 29, VA: 22, VG: 24, XK: 20,
  }),
);

/** 10^6 mod 97: yeniden sıralanan IBAN sayısında baştaki dört karakter (ülke harfleri 2+2 hane, sağlama haneleri 1+1 hane) sona taşınır, yani 6 hane. */
const IBAN_BASLIK_CARPANI = 1_000_000 % 97;

/**
 * `IBAN_GENEL_RE` eşleşmesinin BAŞINDAKİ geçerli IBAN'ın özgün metindeki uzunluğu (ayırıcılar dâhil); yoksa -1. Eşleşme açgözlüdür ve IBAN'ın ardındaki sözcükleri de
 * (`... 00 DEUTSCHE BANK`) yutabilir; bu yüzden adaylar mod-97 geçene dek KISALTILIR (ülke uzunluğu biliniyorsa yalnız o uzunluk denenir).
 * Mod-97 tek geçişte, artımlı hesaplanır (her uzunluk için baştan hesaplamak zararlı girdide yavaştır): sayı = BBAN kısmı + (ülke harfleri ve sağlama haneleri).
 */
function ibanOnEki(m: string): number {
  const kod: number[] = []; // büyük harfe çevrilmiş karakter kodları (ayırıcılar atılmış)
  const bitis: number[] = []; // i. IBAN karakterinden sonraki özgün konum
  for (let i = 0; i < m.length; i++) {
    const c = m.charCodeAt(i);
    if (c === 32 || c === 45) continue; // boşluk, tire
    kod.push(c >= 97 ? c - 32 : c); // regex yalnız ASCII harf/rakam eşler
    bitis.push(i + 1);
  }
  const deger = (c: number): number => (c >= 65 ? c - 55 : c - 48); // A=10 ... Z=35, rakam kendisi
  const baslik = deger(kod[0]!) * 10_000 + deger(kod[1]!) * 100 + deger(kod[2]!) * 10 + deger(kod[3]!);
  const beklenen = IBAN_UZUNLUKLARI.get(String.fromCharCode(kod[0]!, kod[1]!));
  let bulunan = -1;
  let govde = 0; // BBAN kısmının mod 97 değeri
  for (let n = 5; n <= kod.length; n++) {
    const d = deger(kod[n - 1]!);
    govde = (govde * (d >= 10 ? 100 : 10) + d) % 97;
    if (n < 15 || (beklenen !== undefined && n !== beklenen)) continue;
    if ((govde * IBAN_BASLIK_CARPANI + baslik) % 97 === 1) {
      bulunan = bitis[n - 1]!;
      if (beklenen !== undefined) break; // bilinen ülkede tek uzunluk
    }
  }
  return bulunan; // bilinmeyen ülkede en uzun geçerli önek (döngü büyüdükçe üzerine yazılır)
}

// Her desen, başında harf/rakama bitişik eşleşmez (sözcük ortasından parça koparmaz) ve doğrusal sürede çalışır: değişken uzunluklu nicelikler sabit üst
// sınırlıdır ya da başlangıç lookbehind ile bir "koşu"nun başına bağlanmıştır. IBAN ve kart desenleri AÇGÖZLÜDÜR (ardındaki sözcük/rakamı yutabilir):
// doğrulama ve kısaltma `maskele`'dedir. Sınıflar ASCII olarak yazılıdır (`i` bayrağı yok: `ſ`/`K` gibi Unicode katlamaları sınıfa girmesin).
const EPOSTA_RE = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const IBAN_TR_RE = /(?<![\p{L}\p{N}])[Tt][Rr][0-9]{2}(?:[ -]?[0-9]){22}/gu;
const IBAN_GENEL_RE = /(?<![\p{L}\p{N}])[A-Za-z]{2}[0-9]{2}(?:[ -]?[A-Za-z0-9]){11,30}/gu;
const KART_BITISIK_RE = /(?<![0-9])[0-9]{13,19}(?![0-9])/g;
// 4-4-4-4 (ayırıcı: boşluk, nokta, tire) + isteğe bağlı 1-3 haneli uzantı (19 haneli kartlar). Uzantı yalnız uzun biçim de Luhn'u geçerse karta dâhildir.
const KART_GRUPLU_RE = /(?<![0-9])([0-9]{4}(?:[ .-][0-9]{4}){3})(?:[ .-]?([0-9]{1,3}))?(?![0-9])/g;
const TCKN_RE = /(?<![0-9])[0-9]{11}(?![0-9])/g;
// Yalnız ön ekli (0, +90, 0090) Türkiye numaraları: 10 haneli ön eksiz sayılar (vergi no gibi) telefon sayılmaz.
const TELEFON_RE = /(?<![0-9+])\(?(?:(?:\+90|0090)[ .-]?\(?0?|0[ .-]?\(?)[2-58][0-9]{2}\)?[ .-]?[0-9]{3}[ .-]?[0-9]{2}[ .-]?[0-9]{2}(?![0-9])/g;

/**
 * Kişisel veriyi maskeler: `[EPOSTA]`, `[IBAN]` (TR IBAN ya da mod-97'den geçen yabancı IBAN; büyük/küçük harf, boşluk ve tire ayırıcı), `[KART]` (Luhn; boşluk/nokta/tire),
 * `[TCKN]` (resmî sağlama), `[TELEFON]`. IBAN ya da kartın ardındaki sözcük/rakam (`... DEUTSCHE BANK`, `... 12/25`) maskeye KATILMAZ.
 * Esas/karar numaraları (`2016/57111`) ve rastgele rakam dizileri maskelenmez. Saftır; `sayi` yapılan değişiklik sayısıdır. İdempotenttir.
 */
export function maskele(s: string): { metin: string; sayi: number } {
  let sayi = 0;
  const degistir = (m: string, belirtec: string, gecerli?: (m: string) => boolean): string => {
    if (gecerli !== undefined && !gecerli(m)) return m;
    sayi++;
    return belirtec;
  };
  let t = s.replace(EPOSTA_RE, (m) => degistir(m, "[EPOSTA]"));
  t = t.replace(IBAN_TR_RE, (m) => degistir(m, "[IBAN]"));
  {
    // Açgözlü eşleşme IBAN'ın ardındaki metni (hatta ikinci bir IBAN'ı) yutabilir: geçerli önek maskelenir, tarama IBAN'ın bittiği yerden DEVAM eder.
    const re = new RegExp(IBAN_GENEL_RE);
    let cikti = "";
    let son = 0;
    for (let m = re.exec(t); m !== null; m = re.exec(t)) {
      const k = ibanOnEki(m[0]);
      if (k < 0) {
        re.lastIndex = m.index + 1; // bu aday IBAN değil; içinde başlayan bir IBAN olabilir
        continue;
      }
      cikti += t.slice(son, m.index) + "[IBAN]";
      son = re.lastIndex = m.index + k;
      sayi++;
    }
    t = cikti + t.slice(son);
  }
  t = t.replace(KART_BITISIK_RE, (m) => degistir(m, "[KART]", luhnGecerli));
  t = t.replace(KART_GRUPLU_RE, (m, cekirdek: string, ek: string | undefined) => {
    const rakamlar = cekirdek.replace(/[ .-]/g, "");
    if (ek !== undefined && luhnGecerli(rakamlar + ek)) {
      sayi++;
      return "[KART]"; // uzun (17-19 haneli) biçim geçerli
    }
    if (!luhnGecerli(rakamlar)) return m;
    sayi++;
    return "[KART]" + m.slice(cekirdek.length); // 16 haneli çekirdek geçerli; uzantı (`12/25` gibi) kalır
  });
  t = t.replace(TCKN_RE, (m) => degistir(m, "[TCKN]", tcknGecerli));
  t = t.replace(TELEFON_RE, (m) => degistir(m, "[TELEFON]"));
  return { metin: t, sayi };
}

// Canlı belgenin ek kalıpları. Önünde 0, 90 ya da ayraç olmayan sabit hat maskelenmez, cep numarası yalnız öbek öbek yazılmış ve yanında başka sayı yoksa maskelenir: bitişik on hane vergi numarası, boşluklu rakamlar tablo satırı olabilir.
const TELEFON_CANLI_RE =
  /(?<![\d+]|\d[.,](?=\d))(?:(?:0\s?[2-58]\d{2}|(?:0\s?)?\(0?\s?[2-58]\d{2}\)|90\s?5\d{2})[\s./–-]{0,3}\d{3}[\s.–-]{0,2}\d{2}[\s.–-]{0,2}|(?<!\p{L}|\d[ .,/-])5\d{2}[ -]\d{3}[ -]\d{2}[ -](?=\d{2}(?![ .,/-]?\d|\s?(?:TL|₺))))\d{2}(?!\d)/gu;
/** Kimlik numarası olduğu yanında yazan sayı: sağlaması tutmasa da (yazım hatası), öbeklenmiş olsa da. */
const TCKN_CANLI_RE = /((?:TCKN|[Kk]imlik|K[Iİ]ML[Iİ]K|T\.?C\.? ?[Nn]o)\D{0,20})[1-9](?:\d{10}|\d{2}(?:[ -]\d{3}){2}[ -]\d{2}|(?: \d){10})(?!\d)/g;

/** Üçlü yazılmış kimlik numarası (`123 456 789 01`), sözsüz de: yalnız sağlaması tutuyorsa; yanında başka sayı (tablo satırı) ya da para birimi yoksa. */
const TCKN_OBEKLI_RE = /(?<![\p{L}\d]|\d[ .,/-])[1-9]\d{2} \d{3} \d{3} \d{2}(?![\p{L}\d]|[ .,/-]\d|\s?(?:TL|₺|€|\$|(?:EUR|Euro|USD|Dolar|Türk Lirası|lira|adet)(?!\p{L})))/gu;
/** Dışarıya giden sorguda nokta, tire, bölünmez ya da çift boşlukla öbeklenmiş kimlik numarası (sağlaması tutan). */
const TCKN_SORGU_RE = /(?<![\p{L}\d]|\d[ .,/-])[1-9]\d{2}[ \u00a0.-]{1,2}\d{3}[ \u00a0.-]{1,2}\d{3}[ \u00a0.-]{1,2}\d{2}(?![\p{L}\d]|[ .,/-]\d|\s?(?:TL|₺|€|\$|(?:EUR|Euro|USD|Dolar|Türk Lirası|lira|adet)(?!\p{L})))/gu;
/** `trKalir`: belgede «TR» ile başlayan öbekli numara (marka, tescil) kimlik sayılmaz. */
const tcknObekli = (t: string, trKalir: boolean): string =>
  t.replace(TCKN_OBEKLI_RE, (m, yer: number) => ((trKalir && /(?<!\p{L})TR $/u.test(t.slice(Math.max(0, yer - 4), yer))) || !tcknGecerli(m.replaceAll(" ", "")) ? m : "[TCKN]"));
/** Başında 0 olmayan cep numarası (50x, 53x–55x): bitişik ya da 3-3-4 / 3-3-2-2 öbekli (`5510 81 2026` ve `506 507 508 5` kanun ve madde numarasıdır). Vergi ve dosya numarası da on hanedir: yalnız dışarıya giden sorguda kullanılır. */
const CEP_SORGU_RE = /(?<![\p{L}\d]|\d[.,/-])5(?:0\d|[345]\d)[ \u00a0.-]{0,2}\d{3}[ \u00a0.-]{0,2}\d{2}[ \u00a0.-]{0,2}\d{2}(?![\p{L}\d]|[.,/-]\d|\s?(?:TL|₺))/gu;

/** Canlı okunan belgenin maskesi: `maskele` ve onun tanımadığı yazımlar. `maskele`ye eklenmez: onun çıktısı arşive yazılan metindir, değişirse `ISLEME_SURUMU` artar. */
export const maskeleCanli = (s: string): string => canliYazimlar(maskele(s).metin);
/** Yalnız ek yazımlar: ortak maskeden geçmiş metne uygulanır (kaynak/gizlilik.ts). */
export const canliYazimlar = (t: string): string =>
  tcknObekli(t.replace(TCKN_CANLI_RE, "$1[TCKN]"), true).replace(TELEFON_CANLI_RE, "[TELEFON]");
/** Gömülmek üzere dışarıya giden sorgunun maskesi: fazla maskelemek zararsızdır, kaçırmak değildir. */
export const maskeleSorgu = (s: string): string =>
  tcknObekli(maskeleCanli(s), false)
    .replace(TCKN_SORGU_RE, (m) => (tcknGecerli(m.replace(/[^0-9]/g, "")) ? "[TCKN]" : m))
    .replace(CEP_SORGU_RE, "[TELEFON]");

// ====================================================================================================================
// 5. Normalleştirme
// ====================================================================================================================

const MASKE_BELIRTEC_RE = new RegExp(INDEKSLENMEYEN_BELIRTECLER.map((m) => m.replace(/[[\]]/g, "\\$&")).join("|"), "g");
const SAPKALI: Readonly<Record<string, string>> = { â: "a", î: "i", û: "u", ê: "e", ô: "o" };
const SAPKALI_RE = /[âîûêô]/g;
// `Ankara'dan`, `TBK'nın`, `49'uncu`: apostrof ve ardındaki harf dizisi (ek) atılır. Apostrof sözcüğe bitişik değilse (`'kira'`) ayırıcı olur.
const APOSTROF_EKI_RE = /(?<=[\p{L}\p{N}])['’‘`´ʼ]\p{L}+/gu;
// `madde 5`, `Madde-5`, `md. 5`, `mad.5`, `m.5`, `m. 5`, isteğe bağlı `/A`. Yalın `m` yalnız noktayla kabul edilir (`m2` metrekare bir madde değildir).
const MADDE_RE = /(?<![\p{L}\p{N}_])(?:(?:madde|mad|md)[\s.:-]*|m\s*\.\s*)([0-9]+)(?:\s*[/-]\s*([a-zçğıöşü])(?![\p{L}\p{N}]))?/gu;
// Sıralı madde göndermeleri (`madde 49` ile aynı belirtece iner): `49. madde`, `49. maddesi`, `49 uncu madde`, `49'uncu maddesi`, `5 inci madde`, `6 ncı madde` ...
// Sıra eki varsa (`'uncu`) gönderme kesindir. Yalnız noktalıysa (`49. madde`) ve ardından rakam geliyorsa bu bir önceki cümlenin sayısı ve yeni bir başlıktır
// (`... 12.05.2020. MADDE 3`): dokunulmaz, `MADDE_RE` başlığı alır. `(?![\p{L}])` geri izlemenin `madd` + `e 3` gibi kısa eşleşmeye düşmesini önler.
const SIRALI_MADDE_RE = /(?<![\p{L}\p{N}_])([0-9]+)\s*(?:['’]\s*)?(?:ıncı|inci|uncu|üncü|ncı|nci|ncu|ncü)\s+madde\p{L}*/gu;
const NOKTALI_MADDE_RE = /(?<![\p{L}\p{N}_])([0-9]+)\s*\.\s*madde\p{L}*(?![\p{L}])(?!\s*(?:[.:-]+\s*)?[0-9])/gu;
// `6098 sayılı`, `6098 sayili`, `6098 S.K.`
// `/` lookbehind'de: `2023/567 sayılı karar` esas numarasının ikinci yarısıdır, kanun numarası DEĞİL (`kanun_567` olmaz).
const KANUN_RE = /(?<![\p{L}\p{N}_/])([0-9]{1,9})\s*(?:sayılı|sayili|s\s*\.\s*k\s*\.?)(?![\p{L}\p{N}])/gu;
const AYIRICI_RE = /[^\p{L}\p{N}\p{M}_]+/gu;

/**
 * Dizin ve sorgu için ortak normal biçim. Çıktı: tek boşlukla ayrılmış küçük harfli belirteçler (bkz. dosya başı kuralları). Saftır; aynı girdi → aynı çıktı.
 * Boş ya da yalnız ayırıcıdan oluşan girdi `""` verir.
 */
export function normalMetin(s: string): string {
  let t = trKucuk(s.replace(MASKE_BELIRTEC_RE, " "));
  t = t.replace(SAPKALI_RE, (c) => SAPKALI[c]!);
  t = t.replace(SIRALI_MADDE_RE, (_m, no: string) => `madde_${no.replace(/^0+(?=[0-9])/, "")}`); // apostrofu atmadan ÖNCE: `49'uncu maddesi`
  t = t.replace(NOKTALI_MADDE_RE, (_m, no: string) => `madde_${no.replace(/^0+(?=[0-9])/, "")}`);
  t = t.replace(APOSTROF_EKI_RE, "");
  t = t.replace(MADDE_RE, (_m, no: string, harf: string | undefined) => `madde_${no.replace(/^0+(?=[0-9])/, "")}${harf === undefined ? "" : `_${harf}`}`);
  t = t.replace(KANUN_RE, (m, no: string) => {
    const n = kanunNoNormallestir(no);
    return n === null ? m : `kanun_${n}`;
  });
  return t.replace(AYIRICI_RE, " ").trim();
}

// ====================================================================================================================
// 6. Güvenli FTS5 sorgusu
// ====================================================================================================================

/**
 * `ftsSorgusu` çıktısını çalıştıran sorgunun SIRALAMA ifadesi: `SELECT ... FROM parca_fts WHERE parca_fts MATCH ? ORDER BY ${FTS_SIRALAMA}`. FTS5 bm25 değeri DÜŞÜK = daha ilgili
 * (negatif döner); bu yüzden artan sırada sıralanır. Terimler `OR` ile bağlı olduğundan sıralama olmadan sonuç anlamsızdır.
 */
export const FTS_SIRALAMA = "bm25(parca_fts)";

/** Sorgudan en çok bu kadar karakter okunur (FTS5 ifade derinliği ve D1 sorgu boyutu için). */
export const SORGU_AZAMI_KARAKTER = 2000;
/**
 * Bir sorgunun en çok bu kadar terimi (sözcük ya da tırnaklı ifade; öbür kökleri sayılmaz) aranır (kalanlar atılır: SIRAYLA ilk `SORGU_AZAMI_TERIM` terim). Terimler `OR` ile bağlandığından her yaygın terim eşleşen parça kümesini büyütür ve D1 okunan satır
 * maliyeti eşleşen parçayla orantılıdır (≈ 2 × eşleşen parça; son inceleme R1 I-1). 32 → 12 (denetçi kararı): doğal dil sorusunun içerik terimlerini korur, aşırı uzun sorgunun kümeyi şişirmesini keser.
 */
export const SORGU_AZAMI_TERIM = 12;

/**
 * Yalnız SORGU tarafında, tırnaksız terimlerden atılan sözcükler (dizin tarafı değişmez): Türkçe bağlaç/edat/soru eki ve FTS işleç sözcükleri (`and or not near`:
 * kullanıcı bunları işleç sanıp yazar, oysa her terim işlevsiz bir sözcüktür ve `OR` ile bağlanan terimler arasında yalnız gürültü olur). Tırnaklı ifadenin İÇİNDE hiçbir şey atılmaz. Atılacak olmayan hiçbir terim kalmadıysa
 * (`ve` ya da `bir ile` gibi yalnız durak sözcükler) durak sözcükler korunur; sorgu boşalmaz.
 */
export const SORGU_DURAK_SOZCUKLERI = [
  ...["ve", "veya", "ile", "ya", "da", "de", "ki", "bu", "şu", "bir", "için", "mi", "mı", "mu", "mü", "gibi", "olan"],
  ...["and", "or", "not", "near"],
] as const;
const SORGU_DURAK_KUMESI: ReadonlySet<string> = new Set(SORGU_DURAK_SOZCUKLERI);

/** `normalMetin` çıktısında `hükûmet` sözcüğü, ekli biçimleriyle: yaygın yazımı `hükümet`, şapkası düzleşmiş yazımı `hükumet`. */
const HUKUMET_RE = /(?<![^ ])hük[üu]met/g;
/**
 * Metnin aranacak yazımları: `hükûmet` geçiyorsa iki yazımı, geçmiyorsa kendisi. Yazım köklemeden ÖNCE çoğaltılır (`hükümete` dizinde `hüküme` kökündedir); iki yazımı karıştıran ifade yazıldığı gibi de aranır.
 * Yalnız bu sözcük içindir: genel bir eş anlam düzeneği değildir.
 */
const yazimlar = (normal: string): string[] => [...new Set([normal.replace(HUKUMET_RE, "hükümet"), normal.replace(HUKUMET_RE, "hükumet"), normal])];

const tirnakla = (terim: string): string => `"${terim.replace(/"/g, '""')}"`;
const ALFANUMERIK_RE = /[\p{L}\p{N}]/u;

// Sorgu sözcüğünün öbür kökleri (yalnız SORGU; dizin ve `KOKLEYICI_SURUMU` değişmez)
//   Kökleyici bir sözcüğün çekimlerini tek köke indirmez: `nafaka` → `nafak` ama `nafakasının` → `nafaka`; `fesih` → `fesih` ama `feshi` → `feshi`. Sözcüğün tipik ad çekimleri üretilir, dizindekiyle aynı kökleyiciden
//   geçirilir, çıkan farklı kökler de aranır. Çıkan kök sözcüğün gövdesi ya da gövde + dar ünlü değilse başka sözcüğün de kökü olabilir (`kaydı` ile `kaya` → `ka`; `akde` ile `Akdeniz` → `akde`): kök değil, o biçimin
//   kendisi `normal` sütununda aranır. Sorgu sözcüğü çekimli yazılmışsa (`feshin`) önce olası yalınları (`fesih`) bulunur, aynısı onlar için de yapılır.
//   Kural ses bilgisine dayanır, sözlüğe değil; var olmayan biçimin terimi hiçbir şeyle eşleşmez.
const unluMu = (c: string | undefined): boolean => c !== undefined && UNLU.includes(c);
const sonUnlu = (s: string): string | undefined => [...s].reverse().find(unluMu);
const heceSayisi = (s: string): number => [...s].filter(unluMu).length;
const DAR_UNLU: Readonly<Record<string, string>> = { a: "ı", ı: "ı", e: "i", i: "i", o: "u", u: "u", ö: "ü", ü: "ü" };
const YUMUSAYAN: Readonly<Record<string, string>> = { p: "b", ç: "c", t: "d", k: "ğ" };
const SERTLESEN: Readonly<Record<string, string>> = { b: "p", c: "ç", d: "t", ğ: "k" };
/** Ek alınca son ünsüzü ikizleşen sözcükler. Bu, sözcüğe özgüdür (kapalı küme): `hak` → `hakkı` ama `kat` → `katı`. */
const IKIZLESEN: ReadonlyMap<string, string> = new Map(
  Object.entries({ af: "aff", had: "hadd", hak: "hakk", hat: "hatt", ret: "redd", sır: "sırr", tıp: "tıbb", zam: "zamm", zan: "zann", zıt: "zıdd" }),
);
const IKIZ_YALINI: ReadonlyMap<string, string> = new Map([...IKIZLESEN].map(([yalin, govde]) => [govde, yalin]));
const DUSEN_UNLU_RE = /^(.*[aeıioöuü])([^aeıioöuü])[ıiuü]([^aeıioöuü])$/u;
/** Bu iki ünsüz sözcük sonunda yan yana duramaz, araya dar ünlü girer (`fesh` → `fesih`); `tank`, `tarh`, `kalp` durur, `madd` ikizdir. */
const unluDuser = (a: string, b: string): boolean => a !== b && a !== YUMUSAYAN[b] && "bcdfhlmnprstz".includes(b) && !("lrn".includes(a) && !"lrmn".includes(b));
/** Düşme biçimi eyleme benziyorsa alınmaz: `geçit` → `geçti`, `kurum` → `kurma`. */
const EYLEME_BENZER_RE = /(?:[çfhkpsşt]t[ıiuü]|[^aeıioöuü]m[ae])$/u;

/** Sözcüğün ek alan gövdeleri; ilki kendisidir: yumuşama (`harç` → `harc`), ünlü düşmesi (`fesih` → `fesh`, `kayıt` → `kayd`), ikizleşme (`zam` → `zamm`). */
function govdeler(s: string): string[] {
  const ikiz = IKIZLESEN.get(s);
  if (ikiz !== undefined) return [s, ikiz];
  const son = s[s.length - 1]!;
  const yumusak = YUMUSAYAN[son];
  const g = [s];
  if (yumusak !== undefined && (heceSayisi(s) > 1 || son === "ç" || son === "p")) g.push(s.slice(0, -1) + yumusak); // tek heceli `t`, `k` yumuşamaz: `kat` → `kadı` değil
  const d = heceSayisi(s) === 2 ? DUSEN_UNLU_RE.exec(s) : null;
  // `boyun` → `boyn`, `beyin` → `beyn`; ama `oyun` → `oyna`, `ayın` → `aynı` değil
  if (d !== null && unluDuser(d[2]!, d[3]!) && !/^.y.n$/u.test(s)) {
    if (son !== "t" || "çfhkpsşt".includes(d[2]!)) g.push(d[1]! + d[2]! + son);
    if (yumusak !== undefined) g.push(d[1]! + d[2]! + yumusak);
  }
  return g;
}

// Tipik ad çekimleri; `dar`/`genis`: ekin ünlüleri. Seyrek olanlar (`-ki`, `-yla`) yok: ölçümde karar kazandırmadılar, her biri ayrı bir terimdir.
const ekle = (s: string, ...ekler: string[]): string[] => ekler.map((ek) => s + ek);
const iyelikli = (s: string, dar: string, genis: string): string[] => ekle(s, "", `n${dar}`, `n${genis}`, `nd${genis}`, `nd${genis}n`, `n${dar}n`);
/** Gövdeyi değiştirebilen ekler: belirtme, yönelme, ilgi ve üçüncü kişi iyelik (`feshi`, `feshe`, `feshin`, `feshinde`). */
function halVeIyelik(govde: string, dar: string, genis: string): string[] {
  const son = govde[govde.length - 1]!;
  if (!unluMu(son)) return [...iyelikli(govde + dar, dar, genis), ...ekle(govde, genis, `${dar}n`)];
  return [...iyelikli(`${govde}s${dar}`, dar, genis), ...ekle(govde, `y${dar}`, `y${genis}`, `n${dar}n`), ...(U.includes(son) ? iyelikli(govde, dar, genis) : [])]; // sonuncusu: `zamanaşımı` → `zamanaşımına`
}
/** Yalın sözcüğe gelen ekler: bulunma, çıkma ve çoğul (`fesihte`, `fesihler`, `fesihlerin`). */
function bulunmaVeCogul(yalin: string, genis: string): string[] {
  const de = `${"çfhkpsşt".includes(yalin[yalin.length - 1]!) ? "t" : "d"}${genis}`;
  const cogul = `${yalin}l${genis}r`;
  const dar = genis === "a" ? "ı" : "i";
  return [...ekle(yalin, de, `${de}n`), ...ekle(cogul, "", genis, `d${genis}`, `d${genis}n`, `${dar}n`), ...iyelikli(cogul + dar, dar, genis)];
}

/** Başka bir sözcüğün çekimi gibi görünen ayrı sözcükler (`asla` ile `asıl`, `adli` ile `adil`): çekim diye üretilmez, bölünmez, kökleri başka sözcüğe eklenmez. Gerçek kararların sık sözcükleri taranarak bulundu. */
const AYRI_SOZCUKLER: ReadonlySet<string> = new Set(["hakkında", "hatta", "asla", "fazla", "göre", "ona", "adli", "asli", "aslında", "resmi", "çevre", "devre", "taşra", "kanada", "ayda"]);
const AYRI_KOKLER: ReadonlySet<string> = new Set([...AYRI_SOZCUKLER].map((s) => kokMetin(s)));

/**
 * Yumuşamış `t`li yönelme, sondaki `t`si olmayan adın bulunma hâliyle aynı yazılıyorsa alınmaz: `konuda` `konu`nundur, `ölçüde` `ölçü`nün. İki heceli ve son ünlüsü ilkinin dar uyumlusu olan sözcükte (`konut`, `ölçüt`,
 * `yapıt`, `kanıt`) `t` çoğunlukla ektir, onsuz da addır; öbürlerinde (`temerrüde`, `vücuda`) değildir.
 */
const bulunmaSanilan = (yalin: string, bicim: string): boolean =>
  heceSayisi(yalin) === 2 && /[ıiuü]t$/u.test(yalin) && DAR_UNLU[[...yalin].find(unluMu)!] === sonUnlu(yalin) && bicim.slice(0, -1) === `${yalin.slice(0, -1)}d` && !U.includes(bicim[bicim.length - 1]!);

/** Yalın sözcüğün kendisi ve çekimleri; `govdeKokleri`: bunların kökü olunca yalnız bu sözcüğü anlatan dizgiler (gövde, gövde + dar ünlü, çoğul). */
export function sozcukBicimleri(yalin: string): { bicimler: string[]; govdeKokleri: Set<string> } {
  const bicimler = [yalin];
  const govdeKokleri = new Set<string>();
  const son = sonUnlu(yalin)!;
  const uyumlar = [{ dar: DAR_UNLU[son]!, genis: UNLU1.includes(son) ? "a" : "e", tabanlar: govdeler(yalin) }];
  if (heceSayisi(yalin) > 1 && /[aou][lt]$/u.test(yalin)) uyumlar.push({ dar: son === "a" ? "i" : "ü", genis: "e", tabanlar: [yalin] }); // ince ek alan alıntılar: `iptali`, `kabulü`, `menfaati`
  for (const { dar, genis, tabanlar } of uyumlar) {
    const cogul = `${yalin}l${genis}r`;
    for (const k of [...tabanlar.flatMap((t) => (unluMu(t[t.length - 1]) ? [t] : [t, t + dar])), cogul, cogul + (genis === "a" ? "ı" : "i")]) govdeKokleri.add(k);
    for (const taban of IKIZLESEN.has(yalin) ? tabanlar.slice(1) : tabanlar) bicimler.push(...halVeIyelik(taban, dar, genis).filter((b) => (taban.length >= yalin.length || !EYLEME_BENZER_RE.test(b)) && !bulunmaSanilan(yalin, b)));
    bicimler.push(...bulunmaVeCogul(yalin, genis));
  }
  return { bicimler, govdeKokleri };
}

/**
 * Yalını kökü olarak aramak başka sözcükleri de getirir mi: kökleyici ek sandığı `-im`, `-m`, `-n`yi atınca `hâkim` `hak`a, `adam` ile `Adana` `ada`ya, `kazanmış` `kaza`ya iner. Tek heceli ya da ünlüyle biten iki heceli
 * yalında olur; onun kökü yerine biçimleri aranır. (Ünlüsü düşen gövde, `şekl`, başka sözcüğün kökü değildir.) Dar ünlülü ek almış sözcüğün kendisine uygulanmaz: «reddiyle» `reddi` kökündedir.
 */
const kokuOrtak = (yalin: string): boolean => heceSayisi(yalin) === 1 || (heceSayisi(yalin) === 2 && unluMu(yalin[yalin.length - 1]));

/** Üretilen en uzun ek: `-larından`. */
const EN_UZUN_EK = 8;
/** `govde` + `ek` diye bölünen sözcüğün yalını; bu bölünmeyle üretilemiyorsa `undefined`. */
function bolunmeninYalini(govde: string, ek: string): string | undefined {
  if (heceSayisi(govde) > 1 && /(?:[çfhpsşt]k|[^aeıioöuü][lr])$/u.test(govde)) return undefined; // çok heceli ad böyle bitmez: `ilişki` `ilişk` + `i`, `hükümlü` `hüküml` + `ü` değildir
  const son = govde[govde.length - 1]!;
  const adaylar = [IKIZ_YALINI.get(govde)];
  if (heceSayisi(govde) === 1) for (const u of U) adaylar.push(`${govde.slice(0, -1)}${u}${SERTLESEN[son] ?? son}`); // düşen ünlü: `feshi` → `fesih`
  if (heceSayisi(govde) > 1 || /[lnr]c$/u.test(govde)) adaylar.push(govde.slice(0, -1) + (SERTLESEN[son] ?? son));
  else if (!"bcdg".includes(son)) adaylar.push(govde);
  return adaylar.find((y) => y !== undefined && sozcukBicimleri(y).bicimler.includes(govde + ek));
}

/**
 * Çekimli yazılmış sözcüğün olası yalınları: onu kendi çekimleri arasında üreten en kısa gövde ve bir harf uzunu (`mirasının`: `mira` + `sının` ya da `miras` + `ının`; `konuda`: yalnız `konu` + `da`). Tek heceli gövde
 * bulunursa bölünme belirsizdir (`altın`, `yakın`, `izin`): çoğul eki yoksa tahmin yapılmaz. `-iye` (`tahliye`, `maliye`) ek değildir.
 */
function yalinlar(sozcuk: string): string[] {
  const bulunan: string[] = [];
  for (let n = Math.max(2, sozcuk.length - EN_UZUN_EK); n < sozcuk.length && !sozcuk.endsWith("iye"); n++) {
    const govde = sozcuk.slice(0, n);
    const ek = sozcuk.slice(n);
    const yalin = heceSayisi(govde) === 0 || (bulunan.length > 0 && /[dt]$/u.test(govde)) ? undefined : bolunmeninYalini(govde, ek);
    if (yalin === undefined) {
      if (bulunan.length > 0) break;
      continue;
    }
    if (heceSayisi(yalin) === 1 && yalin === govde && !IKIZLESEN.has(yalin) && !(n > 2 && /^l[ae]r/u.test(ek))) return [];
    bulunan.push(yalin);
    if (bulunan.length === 2 || heceSayisi(govde) === 1) break;
  }
  return bulunan;
}

/** Sözcüğün kendi kökü dışındaki FTS5 terimleri: öbür kökleri ve (kökü başka sözcükle ortak olabilen) biçimleri; çekimli yazılmışsa yalınınınkiler de. Yalnız harften oluşmayan, durak ya da çok kısa sözcükte yoktur. */
function oburTerimler(sozcuk: string): string[] {
  if (!SAF_HARF_RE.test(sozcuk) || sozcuk.length > KOKLEME_AZAMI_UZUNLUK || heceSayisi(sozcuk) === 0 || SORGU_DURAK_KUMESI.has(sozcuk) || AYRI_SOZCUKLER.has(sozcuk) || (sozcuk.length <= 2 && !IKIZLESEN.has(sozcuk))) return [];
  const kendi = kokMetin(sozcuk);
  const kokler = new Set([kendi]);
  const bicimler = new Map<string, string>(); // biçim → kökü
  const yalin = yalinlar(sozcuk);
  const uzunEkli = yalin.length > 0 && sozcuk.length - yalin[0]!.length > 2; // `davasının`: kendisi yalın olamaz
  const darEkli = yalin.length > 0 && U.includes(sozcuk[sozcuk.length - 1]!); // `reddi`, `kaydı`; `topla`, `işle` değil: sonu `a`, `e` olan çoğunlukla eylemdir, kökünde «toplam», «işlem» durur
  for (const y of uzunEkli ? yalin : [sozcuk, ...yalin]) {
    const uretilen = sozcukBicimleri(y);
    for (const bicim of uretilen.bicimler) {
      if (bicimler.has(bicim) || SORGU_DURAK_KUMESI.has(bicim) || AYRI_SOZCUKLER.has(bicim)) continue;
      const kok = kokMetin(bicim);
      if (uretilen.govdeKokleri.has(kok) && !AYRI_KOKLER.has(kok) && !(kok === y && kokuOrtak(y) && !(y === sozcuk && darEkli))) kokler.add(kok);
      else bicimler.set(bicim, kok);
    }
  }
  return [...[...kokler].filter((k) => k !== kendi).map((k) => `kok:${tirnakla(k)}`), ...[...bicimler].filter(([, kok]) => !kokler.has(kok)).map(([b]) => `normal:${tirnakla(b)}`)];
}

/**
 * Öbür terimler eklenince sorgunun kendi terimleri ifadeye bu kadar kez yazılır: FTS5 yinelenen terimi yeniden puanlar, yani bu bir ağırlıktır; eşleşen parça kümesi değişmez. bm25 seyrek terime yüksek puan verdiğinden
 * ağırlıksızken bir kez geçen seyrek biçim (`feshe`) sözcüğün kendisinin önüne geçiyordu: cevabı bilinen 50 soruda doğru kararı ilk 10'da olanlar 48'den 42'ye iniyordu.
 */
const KENDI_TERIM_AGIRLIGI = 4;
/** Büyük `I`nın dizindekinden ayrı okunuşunun ağırlığı, `KENDI_TERIM_AGIRLIGI`na göre: `SINIR` yazan çoğunlukla «sınır» arar; seyrek «sinir» eşit ağırlıkta onun önüne geçiyordu. */
const OBUR_OKUNUS_ORANI = 1 / 2;
/** Bundan çok terimli sorguya (soru cümlesi) öbür terimler eklenmez: terimlerden biri zaten eşleşir, öbürleri doğru kararın sırasını iyileştirmeden süreyi 1,5 katına çıkarıyor (aynı 50 soruda ölçüldü). */
const OBUR_TERIM_AZAMI_TERIM = 8;

// Bitişik geçiş: `kısmi dava` yazan, iki sözcüğün art arda geçtiği metni arar; bm25 sözcüklerin yan yana olup olmadığına bakmaz. Komşu sözcüklerin kökleri `kok` sütununda ifade olarak da yazılır (`kok:"kısmi dav"`; dizinde
//   de kök durduğundan ekli geçişler eşleşir). İki kökten en az biri zaten tek başına aranan terimdir: eşleşen parça kümesi değişmez, yalnız sıra değişir. Öbürü sözcüğün kendisi de olabilir: `dava`nın kökü `dav`,
//   «davanın»ınki `dava`dır; `dava` tek başına başka sözcükleri de getirdiği için aranmaz (`kokuOrtak`), komşusuyla birlikte o tehlike yoktur.
/** İfadelerin ağırlığı, `KENDI_TERIM_AGIRLIGI`na göre. Kararda büyüğü biraz daha iyidir, kanunda kötüdür: konuyu düzenleyen madde değil en çok anan madde öne geçer (190 konu, 40 karar sorgusu; ölçüldü). */
const BITISIK_ORANI = 1 / 2;
/** Komşu iki sözcüğün en çok bu kadar kök ikilisi aranır; önce sorgunun kendi köklerine en yakın olanlar. Büyük `I`nın okunuşları kökleri çoğaltır. */
const BITISIK_AZAMI_IKILI = 32;
/** Bitişik geçişin arandığı sorgu: yalnız tek boşlukla ayrılan 2–4 sözcük (tırnak, işleç, noktalama yok). Çift boşluk, aradan dışlanan sözcüğün çıkarıldığı yerdir (`dislananlarsiz`). Daha uzun sorguda kazanç ölçülmedi. */
const BITISIK_SORGU_RE = /^[\p{L}\p{N}]+(?:['’]\p{L}+)?(?: [\p{L}\p{N}]+(?:['’]\p{L}+)?){1,3}$/u;

/** Metindeki büyük `I`ları okur; `oku`: sözcüğün ilk `I`sından başlayarak son ünlü (ilk `I`da `undefined`) ve sözcüğün son harfi mi. */
const iOku = (metin: string, oku: (onceki: string | undefined, sonHarf: boolean) => string): string =>
  metin.replace(/\p{L}*I\p{L}*/gu, (sozcuk) => {
    let onceki: string | undefined;
    return [...sozcuk]
      .map((c, i, harfler) => {
        const harf = c === "I" ? oku(onceki, i === harfler.length - 1) : c;
        if (c === "I" || (onceki !== undefined && unluMu(trKucuk(c)))) onceki = trKucuk(harf);
        return harf;
      })
      .join("");
  });
const uyumlu = (onceki: string): string => (UNLU1.includes(onceki) ? "ı" : "i");
/** Yalnız baş harfi büyük sözcük: `ı` ile başlayan sözcük az olduğundan `Ihale` çoğunlukla programın büyüttüğü `ihale`dir. */
const BAS_HARF_I_RE = /(?<!\p{L})I(?=\p{Ll}+(?!\p{L}))/gu;
/** Metnin belirteçleri, büyük `I`nın her okunuşu için bir dizi: ilki dizindeki gibi (`I` → `ı`), ikincisi baş harfi `i` olan. İkisi sorgunun kendi okunuşudur, kalanlar öbürleri. Dizilerin aynı sırasında aynı sözcük vardır. */
function okunuslar(metin: string): string[][] {
  const metinler = metin.includes("I")
    ? [
        metin,
        metin.replace(BAS_HARF_I_RE, "i"),
        iOku(metin, () => "i"),
        iOku(metin, (onceki) => (onceki === undefined ? "i" : uyumlu(onceki))), // `ISTINAFININ` → `istinafının`
        iOku(metin, (onceki) => (onceki === undefined ? "ı" : uyumlu(onceki))), // `KIRACININ TAHLIYESI` → `kiracının`
        iOku(metin, (_, sonHarf) => (sonHarf ? "i" : "ı")), // `KISMI` → `kısmi`
      ]
    : [metin];
  const diziler = metinler.map((m) => normalMetin(m).split(" "));
  const ilk = diziler[0]!;
  return diziler.map((d) => (d.length === ilk.length ? d : ilk).filter((_, i) => ALFANUMERIK_RE.test(ilk[i]!)));
}
/** Tırnaklı ifade en çok bu kadar okunuşuyla aranır; birleşimler bunu aşarsa bütün sözcükleri aynı türlü okunanlarla. */
const IFADE_OKUNUSU_AZAMI = 32;

/**
 * Kullanıcı sorgusunu `parca_fts MATCH ?` parametresine doğrudan bağlanabilen güvenli bir FTS5 ifadesine çevirir.
 *   - `"..."` içindeki ifade `normalMetin`'den geçer ve `normal` sütununda TAM ifade olarak aranır (`normal:"haksız fiil"`).
 *   - Geri kalan metin `normalMetin` + `kokMetin`'den geçer; her kök belirteç `kok` sütununda ayrı terimdir (`kok:"tazminat"`). Harf ya da rakam içermeyen belirteçler
 *     (`_`, yalnız birleşik işaret) ve (başka terim kalıyorsa) tırnaksız durak sözcükler (`SORGU_DURAK_SOZCUKLERI`) atılır.
 *   - En çok `OBUR_TERIM_AZAMI_TERIM` terimli sorguda sözcüklerin öbür kökleri de eklenir (`oburTerimler`); sıralamada sorgunun kendi terimleri ağır basar (`KENDI_TERIM_AGIRLIGI`).
 *   - Tırnaksız, işleçsiz 2–4 sözcükte komşu sözcüklerin kökleri ifade olarak da eklenir: art arda geçtikleri parça öne gelir (`BITISIK_ORANI`).
 *   - Terimler `OR` ile bağlanır (tırnaklı ifade de tek bir terimdir); sonuçlar `ORDER BY ${FTS_SIRALAMA}` ile sıralanmalıdır. Kapanmayan tırnak düz metin sayılır.
 *     `hükûmet` iki yazımıyla (`yazimlar`), büyük `I` geçen sözcük okunuşlarıyla (`okunuslar`) yazılır ama tavanda tek terimdir. Sorguda `İ` de geçiyorsa yazan iki harfi ayırıyor demektir: `I` yalnız `ı` okunur
 *     (`Ş`, `Ğ`, küçük `ı` bunu göstermez: İngilizce ayarlı büyütme `kişisel`i `KIŞISEL` yapar). Aranacak terim yoksa `ifade: null`. `kesilen`: `SORGU_AZAMI_TERIM` tavanı yüzünden aranMAYAN terim sayısı (atılan durak sözcükler sayılmaz); çağıran bunu nota çevirir (N-8: kesme sessiz kalmaz).
 * Kullanıcı metni işleç olarak YORUMLANMAZ: her terim tırnaklı bir dizgidir; `OR`, `NEAR`, `*`, `^`, `-`, `:`, parantez normalleştirmede ayırıcıya döner.
 */
export function ftsSorgusu(sorgu: string): { ifade: string | null; kesilen: number } {
  if (typeof sorgu !== "string") return { ifade: null, kesilen: 0 };
  const metin = (sorgu.length > SORGU_AZAMI_KARAKTER ? sorgu.slice(0, SORGU_AZAMI_KARAKTER) : sorgu).normalize("NFC");
  const parcalar = (metin.includes("İ") ? metin.replace(/I/g, "ı") : metin).split('"');
  type Girdi = { tirnakli: boolean; metinler: string[]; kendi: number }; // sözcüğün ya da ifadenin okunuşları; ilk `kendi` tanesi sorgunun kendi okunuşudur
  const girdiler: Girdi[] = [];
  for (let i = 0; i < parcalar.length; i++) {
    const okunan = okunuslar(parcalar[i]!);
    const sozcukler = okunan[0]!.map((_, j) => ({ metinler: [...new Set(okunan.map((d) => d[j]!))], kendi: new Set(okunan.slice(0, 2).map((d) => d[j]!)).size }));
    if (sozcukler.length === 0) continue;
    if (i % 2 === 1 && i < parcalar.length - 1) {
      // son tırnak kapanmadıysa düz metin
      const cok = sozcukler.reduce((n, s) => n * s.metinler.length, 1) > IFADE_OKUNUSU_AZAMI;
      const birlestir = (liste: string[][]): string[] => liste.reduce((on, s) => on.flatMap((o) => s.map((m) => `${o} ${m}`)), [""]).map((m) => m.slice(1));
      const kendi = cok ? okunan.slice(0, 2).map((d) => d.join(" ")) : birlestir(sozcukler.map((s) => s.metinler.slice(0, s.kendi)));
      const hepsi = cok ? okunan.map((d) => d.join(" ")) : birlestir(sozcukler.map((s) => s.metinler));
      girdiler.push({ tirnakli: true, metinler: [...new Set([...kendi, ...hepsi])], kendi: new Set(kendi).size });
    } else for (const s of sozcukler) girdiler.push({ tirnakli: false, ...s });
  }
  const durak = (g: Girdi): boolean => !g.tirnakli && g.metinler.some((m) => SORGU_DURAK_KUMESI.has(m));
  const kalan = girdiler.some((g) => !durak(g)) ? girdiler.filter((g) => !durak(g)) : girdiler;
  const aranan = kalan.slice(0, SORGU_AZAMI_TERIM);
  const terimle = (g: Girdi, metinler: string[]): string[] => [...new Set(metinler.flatMap(yazimlar).map((y) => (g.tirnakli ? `normal:${tirnakla(y)}` : `kok:${tirnakla(kokMetin(y))}`)))];
  const oburle = (g: Girdi, metinler: string[]): string[] => (g.tirnakli || aranan.length > OBUR_TERIM_AZAMI_TERIM ? [] : [...new Set(metinler.flatMap(yazimlar).flatMap(oburTerimler))]);
  const kendi = aranan.flatMap((g) => terimle(g, g.metinler.slice(0, g.kendi)));
  const kendiOburu = aranan.flatMap((g) => oburle(g, g.metinler.slice(0, g.kendi)));
  // Büyük `I`nın öbür okunuşu yalnız yeni terim ekler; sorgunun kendi okunuşundan gelen terimin ağırlığını değiştirmez.
  const bilinen = new Set([...kendi, ...kendiOburu]);
  const okunus = aranan.flatMap((g) => terimle(g, g.metinler.slice(g.kendi))).filter((t) => !bilinen.has(t));
  const okunusOburu = aranan.flatMap((g) => oburle(g, g.metinler.slice(g.kendi))).filter((t) => !bilinen.has(t) && !okunus.includes(t));
  const obur = [...kendiOburu, ...okunusOburu];
  /** Sözcüğün tek başına aranan kökleri ve (öbür biçimlerinin kökü olduğu için aranmıyorsa) kendisi. */
  const kokleri = (g: Girdi): { kok: string; aranan: boolean }[] => {
    const hepsi = [...new Set([...terimle(g, g.metinler), ...oburle(g, g.metinler)])];
    const aranan = hepsi.flatMap((t) => (t.startsWith("kok:") ? [t.slice(5, -1)] : []));
    const bicimKokleri = new Set(hepsi.flatMap((t) => (t.startsWith("normal:") ? [kokMetin(t.slice(8, -1))] : [])));
    return [...aranan.map((kok) => ({ kok, aranan: true })), ...g.metinler.filter((m) => bicimKokleri.has(m) && !aranan.includes(m)).map((kok) => ({ kok, aranan: false }))];
  };
  const bitisik = !BITISIK_SORGU_RE.test(metin.trim().replace(/\s*[.?!…]+$/u, ""))
    ? []
    : aranan.slice(1).flatMap((g, i) => {
        const onceki = aranan[i]!;
        if (girdiler.indexOf(g) !== girdiler.indexOf(onceki) + 1 || durak(g) || durak(onceki)) return []; // arada durak sözcük var ya da sorgu yalnız durak sözcük
        const sonraki = kokleri(g);
        const ikililer = kokleri(onceki).flatMap((a, m) => sonraki.flatMap((b, n) => (a.aranan || b.aranan ? [{ terim: `kok:${tirnakla(`${a.kok} ${b.kok}`)}`, uzak: m + n }] : [])));
        return ikililer.sort((x, y) => x.uzak - y.uzak).slice(0, BITISIK_AZAMI_IKILI).map((x) => x.terim);
      });
  const kat = obur.length > 0 ? KENDI_TERIM_AGIRLIGI : okunus.length > 0 ? 1 / OBUR_OKUNUS_ORANI : 1;
  const yinele = (l: string[], n: number): string[] => Array.from({ length: n }, () => l).flat();
  const terimler = [...yinele(kendi, kat), ...yinele(okunus, kat * OBUR_OKUNUS_ORANI), ...obur, ...yinele(bitisik, Math.max(1, kat * BITISIK_ORANI))];
  return { ifade: terimler.length === 0 ? null : terimler.join(" OR "), kesilen: kalan.length - aranan.length };
}
