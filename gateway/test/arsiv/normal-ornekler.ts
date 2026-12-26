// Ortak örnekler (Arşiv temeli, Görev 1): `normal.test.ts` (Node) ve `normal.workers.test.ts` (workerd) AYNI tabloyu koşturur; böylece aynı girdi iki çalışma
// zamanında aynı çıktıyı verir. Değerler elle gözden geçirilmiştir; sentetik metinlerdir (gerçek kişi/karar verisi yok).
//
// `SNOWBALL_KOKLERI`: Snowball Türkçe için BAĞIMSIZ bir başvuru gerçeklemesinin (rust-stemmers 'turkish', Python bağlayıcısı) çıktısıdır; `snowballKok` bu
// sözcüklerde onunla birebir aynı olmalıdır. Port, aynı başvuruyla ~3,5 milyon sözcükte (gerçek metin belirteçleri + sentetik ek zincirleri) karşılaştırıldı: 0 fark.
// Bazı sonuçlar Snowball'un bilinen tutarsızlıklarıdır (`mahkeme` → `mahke` ama `mahkemenin` → `mahkeme`); bu bir hata değil, kökleyicinin davranışıdır.

export const NORMAL_ORNEKLERI: ReadonlyArray<readonly [girdi: string, normal: string]> = [
  ["İSTANBUL", "istanbul"],
  ["ISLAK", "ıslak"],
  ["Hâkim Kâtip", "hakim katip"],
  ["m.5", "madde_5"],
  ["Madde-5", "madde_5"],
  ["madde 5/A", "madde_5_a"],
  ["md.12/b kanun", "madde_12_b kanun"],
  ["6098 sayılı Türk Borçlar Kanunu m.49 uyarınca", "kanun_6098 türk borçlar kanunu madde_49 uyarınca"],
  ["06098 S.K.", "kanun_6098"],
  ["Ankara'dan TBK’nın 49'uncu maddesi", "ankara tbk madde_49"],
  ["100 m2 ev", "100 m2 ev"],
  ["TBK 49. maddesi ve 49'uncu madde", "tbk madde_49 ve madde_49"],
  ["5 inci madde, 6 ncı madde", "madde_5 madde_6"],
  ["12.05.2020. MADDE 3 uyarınca", "12 05 2020 madde_3 uyarınca"],
  ["[AD] kira [AD] [TCKN]", "kira"],
  ["[TCKN] kira [IBAN]", "kira"],
  ["  ( ) ;  ", ""],
  ["Esas 2016/57111, Karar 2023/6863.", "esas 2016 57111 karar 2023 6863"],
];

export const SNOWBALL_KOKLERI: ReadonlyArray<readonly [kelime: string, kok: string]> = [
  ["kira", "kira"],
  ["kiranın", "kira"],
  ["kiralar", "kira"],
  ["kiraya", "kira"],
  ["kirası", "kiras"],
  ["kiracının", "kiraç"],
  ["tazminat", "tazminat"],
  ["tazminatı", "tazminat"],
  ["tazminatın", "tazminat"],
  ["haciz", "haciz"],
  ["haczin", "hacz"],
  ["mahkeme", "mahke"],
  ["mahkemesi", "mahkemes"],
  ["mahkemenin", "mahkeme"],
  ["kanun", "kan"],
  ["kanunun", "kanu"],
  ["sözleşme", "sözleşme"],
  ["sözleşmenin", "sözleşme"],
  ["sözleşmeler", "sözleşme"],
  ["kitabı", "kitap"],
  ["kitaplar", "kitap"],
  ["alacaklının", "alacaklı"],
  ["borçlunun", "borçlu"],
  ["haklar", "hak"],
  ["hakkında", "hakk"],
  ["davacı", "davaç"],
  ["davalının", "daval"],
  ["davanın", "dava"],
  ["fiil", "fiil"],
  ["fiiller", "fiil"],
  ["haksız", "haksız"],
  ["yargıtayın", "yargıtay"],
  ["kararlar", "karar"],
  ["bedelin", "bedel"],
  ["ödemenin", "ödeme"],
  ["evlerinden", "ev"],
  ["ad", "ad"],
  ["soyad", "soyad"],
  ["ağacın", "ağaç"],
  ["okuldan", "okul"],
  ["gözler", "göz"],
  ["geldim", "gel"],
  ["aldım", "al"],
  ["asarsam", "asar"],
  ["okudum", "okudu"],
  ["evdeki", "ev"],
  ["kalemi", "kale"],
  ["abstraktler", "abstraktler"],
];

/** Beklenen ifade: sorgunun kendi terimleri dört kez (sıralamadaki ağırlıkları), ardından öbür kökleri ve kökü ortak olabilen biçimleri. */
export const agirlikli = (kendi: string, ...obur: string[]): string => [kendi, kendi, kendi, kendi, ...obur].join(" OR ");
export const KIRA_OBUR = 'normal:"kirası"';
export const TAHLIYE_OBUR = 'kok:"tahliye" OR normal:"tahliyesi"';
export const TAZMINAT_OBUR = 'kok:"tazminadı" OR normal:"tazminata" OR normal:"tazminada" OR normal:"tazminate"';
export const KIRA = agirlikli('kok:"kira"', KIRA_OBUR);
export const FTS_ORNEKLERI: ReadonlyArray<readonly [sorgu: string, ifade: string | null]> = [
  ['"haksız fiil" tazminat', agirlikli('normal:"haksız fiil" OR kok:"tazminat"', TAZMINAT_OBUR)],
  ["kira bedel", agirlikli('kok:"kira" OR kok:"bedel"', KIRA_OBUR, 'kok:"kira bedel"', 'kok:"kira bedel"')], // komşu sözcüklerin ifadesi yarı ağırlıkta
  ['kira "madde 5" tazminat "6098 sayılı"', agirlikli('kok:"kira" OR normal:"madde_5" OR kok:"tazminat" OR normal:"kanun_6098"', KIRA_OBUR, TAZMINAT_OBUR)],
  ["madde 5", 'kok:"madde_5"'],
  ['"kira', KIRA],
  ["NEAR(a b)", 'kok:"a" OR kok:"b"'], // `near` işleç sözcüğü atılır
  ["kira ve tahliye", agirlikli('kok:"kira" OR kok:"tahli"', KIRA_OBUR, TAHLIYE_OBUR)],
  ["kira _", KIRA],
  ['"kira ve tahliye" ve', 'normal:"kira ve tahliye"'], // tırnak içi korunur, tırnak dışı durak sözcük atılır
  ["AND NOT", 'kok:"and" OR kok:"not"'], // yalnız durak sözcük kalırsa korunur
  ["kira* -bedel ^x baslik:y", agirlikli('kok:"kira" OR kok:"bedel" OR kok:"x" OR kok:"baslik" OR kok:"y"', KIRA_OBUR)],
  ["OR", 'kok:"or"'],
  ['"', null],
  ["( ) ;", null],
  ["[TCKN]", null],
  ["   ", null],
  ["", null],
];

export const MASKE_ORNEKLERI: ReadonlyArray<readonly [girdi: string, metin: string, sayi: number]> = [
  ["TC 12345678950 IBAN TR330006100519786457841326 tel 0532 123 45 67 a@b.co", "TC [TCKN] IBAN [IBAN] tel [TELEFON] [EPOSTA]", 4],
  ["Esas 2016/57111 Karar 2023/6863", "Esas 2016/57111 Karar 2023/6863", 0],
  ["12345678951 11111111111 10000000146", "12345678951 11111111111 [TCKN]", 1],
  ["kart 4111 1111 1111 1111 ve 4111111111111111 ve 4111 1111 1111 1112", "kart [KART] ve [KART] ve 4111 1111 1111 1112", 2],
  ["iban DE89 3704 0044 0532 0130 00 ve DE89 3704 0044 0532 0130 02", "iban [IBAN] ve DE89 3704 0044 0532 0130 02", 1],
  ["tr33 0006 1005 1978 6457 8413 26", "[IBAN]", 1],
  ["+90 (532) 123 45 67, 0 (212) 123 45 67, (0212) 123 45 67, 05321234567", "[TELEFON], [TELEFON], [TELEFON], [TELEFON]", 4],
  ["vergi no 1234567890 ve 532 123 45 67", "vergi no 1234567890 ve 532 123 45 67", 0],
  ["ad.soyad+etiket@alan-adi.ornek.test.", "[EPOSTA].", 1],
  // IBAN/kartın ardındaki sözcük ya da rakam maskeye katılmaz
  ["IBAN: DE89370400440532013000 ALICI", "IBAN: [IBAN] ALICI", 1],
  ["IBAN DE89 3704 0044 0532 0130 00 DEUTSCHE BANK", "IBAN [IBAN] DEUTSCHE BANK", 1],
  ["kart 4111 1111 1111 1111 12/25", "kart [KART] 12/25", 1],
  ["kart 4111 1111 1111 1111 5 adet", "kart [KART] 5 adet", 1],
  ["TR33 0006 1005 1978 6457 8413 26 ALICI", "[IBAN] ALICI", 1],
  // küçük harf, tire ve nokta ayırıcıları
  ["de89370400440532013000 ve de89 3704 0044 0532 0130 00", "[IBAN] ve [IBAN]", 2],
  ["tr33-0006-1005-1978-6457-8413-26", "[IBAN]", 1],
  ["4111.1111.1111.1111 ve 4111-1111-1111-1111", "[KART] ve [KART]", 2],
];
