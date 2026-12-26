// Yerine geçtiği kanunla aynı adı ya da konuyu taşıyan kanunların yürürlük günü (tasarım 2026-12-23 §6.3, Karar 9'un tur 8 düzeltmesi).
//
// Kabul yılı (`kanun-kabul-yili.ts`) yetmez: kabul ile yürürlük arasındaki kararda numarasız «TTK», «TCK», «TMK» eskisidir, atıf ayıklayıcı ise adı bugünkü kanuna bağlar (`kanun-adlari.ts`). 5 Mart 2012 tarihli kararın
// «TTK'nın 5. maddesi» 6762'nindir; 6102'nin değişikliği ona yazılmamalı.
//
// Satır ölçütü: adı ya da kısaltması numarasız yazılınca ayıklayıcı bu kanuna bağlıyor VE aynı işi gören önceki bir kanun var VE gün doğrulandı. Gün, kanunun kendi yürürlük maddesinden okundu (mevzuat tohumu,
// `maddeler-2dc6169aeac1`); madde yayıma bağlıyorsa yayım günüyle (satırda). Bir iki maddesi ayrı günde yürürlüğe giren kanunda (5237 m.181, 182, 184; 6102 m.1524) genel gün yazılıdır.
//
// Girmeyenler: 2918 (6085'in yerine; yürürlüğü m.137'de kademelidir, tek gün yoktur). 5411 (eskisinin adı «Bankalar Kanunu»dur, ayıklayıcı onu 5411'e bağlamaz).
export const YURURLUK_GUNU: ReadonlyMap<string, string> = new Map([
  ["5237", "2005-06-01"], // m.344/1-c: 1 Haziran 2005 (metin 5328 sayılı Kanunla değişmiş hâlidir); önceki 765
  ["5271", "2005-06-01"], // m.334: 1 Haziran 2005; önceki 1412
  ["4721", "2002-01-01"], // m.1029: 1 Ocak 2002; önceki 743
  ["6098", "2012-07-01"], // m.648: 1 Temmuz 2012; önceki 818
  ["6102", "2012-07-01"], // m.1534/1: 1/7/2012; önceki 6762
  ["6100", "2011-10-01"], // m.451: 1/10/2011; önceki 1086
  ["4857", "2003-06-10"], // m.121: yayımı tarihinde; Resmî Gazete 10/6/2003, sayı 25134; önceki 1475
  ["6502", "2014-05-28"], // m.87: yayımından altı ay sonra; Resmî Gazete 28/11/2013, sayı 28835; önceki 4077
  ["5718", "2007-12-12"], // m.65: yayımı tarihinde; gün 5846'nın değişiklik çizelgesinde (m.91 ardında) 12/12/2007; önceki 2675
  ["2709", "1982-11-09"], // m.177: halkoylaması sonucunun yayımıyla; Resmî Gazete 9/11/1982, sayı 17863 (mükerrer); önceki 1961 Anayasası
  ["1136", "1969-07-07"], // m.200: yayımından üç ay sonra; Resmî Gazete 7/4/1969, sayı 13168; önceki 3499
  ["193", "1961-01-01"], // m.125: 1 Ocak 1961; önceki 5421
  ["213", "1961-01-01"], // m.416: 1 Ocak 1961; önceki 5432
]);
