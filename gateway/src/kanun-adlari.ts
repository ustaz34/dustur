// Kanun adı ve kısaltması → kanun numarası (atıf ayıklayıcının tablosu, E6). Yalnız veri; kalıplar `atif-ayikla.ts`'tedir.
//
// Satır ekleme ölçütü (hepsi birden):
//   1. TEK anlamlı: ad ya da kısaltma bugün tek bir kanunu gösterir. `BK`, `MK`, `İK`, `KVK` çok anlamlıdır (818/6098, 743/4721, İş/İmar, Kurumlar Vergisi/…):
//      numara TAŞIMAZ. `no: null` satırı yalnız "bu ad ve bu kısaltma aynı kanundur" der; numara metindeki tanımdan ("818 sayılı BK") gelir, tanım yoksa atıf üretilmez.
//   2. Doğrulanmış: numara ve ad, mevzuat tohumundaki (`maddeler-2dc6169aeac1`, 22 Ara 2026) kanun kaydıyla tek tek karşılaştırıldı (tohumdaki adlar `atif-ayikla.test.ts`te).
//      İstisna: 1086 (HUMK) ve 1412 (CMUK) mülgadır, tohumda kendi kayıtları yoktur; numara ve adları tohumdaki resmî metinlerden doğrulandı
//      (6100 m. 447 "18/6/1927 tarihli ve 1086 sayılı Hukuk Usulü Muhakemeleri Kanunu"; 5320 m. 2, 12, 18 "1412 sayılı Ceza Muhakemeleri Usulü Kanunu").
//      `digerNolar` da aynı metinlerden doğrulandı (765: 5275 geçici m. 8; 6762: 5271 m. 133; 743: Anayasa m. 174; 818: 5510 m. 3;
//      4077: 6502 m. 86; 1475, 2634, 3713, 4925 ve 5607 kendi kayıtları; 2675: 5718 m. 64; 1630 ve 2908: 5253 m. 34).
// Eski kanunla aynı adı taşıyanlar (Türk Ticaret Kanunu 6762/6102, Türk Ceza Kanunu 765/5237, İş Kanunu 1475/4857, Tüketicinin Korunması Hakkında Kanun 4077/6502) yürürlükteki
// numarayı taşır; metin eskisini tanımlıyorsa ("6762 sayılı TTK") ayıklayıcı o tanımı kullanır, "mülga/eski" nitelemesinde tabloya bakmaz.

export type KanunAdi = {
  /** Kanun numarası; `null`: ad çok anlamlıdır, numara yalnız metindeki tanımdan gelir. */
  no: string | null;
  /** Kanunun adı ("… Kanunu", "… Hakkında Kanun", Anayasa). */
  ad: string;
  /** Aynı kanunun yaygın başka açık yazımları. */
  digerAdlar?: readonly string[];
  kisaltmalar: readonly string[];
  /**
   * Aynı adı ya da kısaltmayı taşıyan öbür kanunlar. Yalnız numara ada BİTİŞİK yazılmışsa okunur ("765 TCK 102": 765 bu listede olduğu için madde değil kanun numarasıdır);
   * tek başına ad bunlara çözülmez.
   */
  digerNolar?: readonly string[];
};

export const KANUN_ADLARI: readonly KanunAdi[] = [
  { no: "6098", ad: "Türk Borçlar Kanunu", kisaltmalar: ["TBK"] },
  { no: "4721", ad: "Türk Medeni Kanunu", kisaltmalar: ["TMK"], digerNolar: ["743", "3713"] },
  { no: "6102", ad: "Türk Ticaret Kanunu", kisaltmalar: ["TTK"], digerNolar: ["6762", "2634"] },
  { no: "6100", ad: "Hukuk Muhakemeleri Kanunu", kisaltmalar: ["HMK"] },
  { no: "5271", ad: "Ceza Muhakemesi Kanunu", kisaltmalar: ["CMK"] },
  { no: "5237", ad: "Türk Ceza Kanunu", kisaltmalar: ["TCK"], digerNolar: ["765"] },
  { no: "2004", ad: "İcra ve İflas Kanunu", digerAdlar: ["İcra İflas Kanunu"], kisaltmalar: ["İİK"] },
  // Bu iki satırın öbür adları resmî değil, yaygındır (kaynağın ad araması onlara boş döner); tohumda adında "kişisel veri" ya da "tüketici" geçen başka kanun yoktur.
  { no: "6698", ad: "Kişisel Verilerin Korunması Kanunu", digerAdlar: ["Kişisel Verileri Koruma Kanunu"], kisaltmalar: ["KVKK"] },
  {
    no: "6502",
    ad: "Tüketicinin Korunması Hakkında Kanun",
    digerAdlar: ["Tüketiciyi Koruma Kanunu", "Tüketicinin Korunması Kanunu", "Tüketici Kanunu"],
    kisaltmalar: ["TKHK"],
    digerNolar: ["4077"],
  },
  { no: "2577", ad: "İdari Yargılama Usulü Kanunu", kisaltmalar: ["İYUK"] },
  { no: "213", ad: "Vergi Usul Kanunu", kisaltmalar: ["VUK"] },
  { no: "193", ad: "Gelir Vergisi Kanunu", kisaltmalar: ["GVK"] },
  { no: "3065", ad: "Katma Değer Vergisi Kanunu", kisaltmalar: ["KDVK"] },
  { no: "6769", ad: "Sınai Mülkiyet Kanunu", kisaltmalar: ["SMK"] },
  { no: "5846", ad: "Fikir ve Sanat Eserleri Kanunu", kisaltmalar: ["FSEK"] },
  { no: "634", ad: "Kat Mülkiyeti Kanunu", kisaltmalar: ["KMK"], digerNolar: ["5607"] },
  { no: "657", ad: "Devlet Memurları Kanunu", kisaltmalar: ["DMK"] },
  { no: "6183", ad: "Amme Alacaklarının Tahsil Usulü Hakkında Kanun", kisaltmalar: ["AATUHK"] },
  { no: "1086", ad: "Hukuk Usulü Muhakemeleri Kanunu", kisaltmalar: ["HUMK"] },
  { no: "1412", ad: "Ceza Muhakemeleri Usulü Kanunu", kisaltmalar: ["CMUK"] },
  { no: "4857", ad: "İş Kanunu", kisaltmalar: ["İş K."], digerNolar: ["1475"] },
  { no: "2709", ad: "Türkiye Cumhuriyeti Anayasası", digerAdlar: ["Anayasa"], kisaltmalar: ["AY"] },
  { no: "5326", ad: "Kabahatler Kanunu", kisaltmalar: [] },
  { no: "1136", ad: "Avukatlık Kanunu", kisaltmalar: [] },
  { no: "7201", ad: "Tebligat Kanunu", kisaltmalar: [] },
  { no: "2942", ad: "Kamulaştırma Kanunu", kisaltmalar: [] },
  { no: "2918", ad: "Karayolları Trafik Kanunu", kisaltmalar: ["KTK"], digerNolar: ["4925"] },
  { no: "2559", ad: "Polis Vazife ve Salahiyet Kanunu", kisaltmalar: ["PVSK"] },
  { no: "5718", ad: "Milletlerarası Özel Hukuk ve Usul Hukuku Hakkında Kanun", kisaltmalar: ["MÖHUK"], digerNolar: ["2675"] },
  { no: "4760", ad: "Özel Tüketim Vergisi Kanunu", kisaltmalar: ["ÖTVK"] },
  // Uyum kataloğunun dayandığı öbür kanunlar: `uyum_kontrol` yanıtını okuyan ajan bunları adıyla yazar. Kısa adlar tek anlamlıdır (tohumda adında "internet" geçen tek kanun 5651,
  // "elektronik ticaret" geçen tek kanun 6563'tür). "Bankalar Kanunu" yoktur: 3182 ve 4389 sayılı eski kanunların adıdır.
  { no: "5253", ad: "Dernekler Kanunu", kisaltmalar: [], digerNolar: ["2908", "1630"] },
  { no: "5411", ad: "Bankacılık Kanunu", kisaltmalar: [] },
  // "Sosyal Sigortalar Kanunu" yoktur: 506 sayılı eski kanunun adıdır.
  { no: "5510", ad: "Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu", kisaltmalar: [] },
  { no: "5549", ad: "Suç Gelirlerinin Aklanmasının Önlenmesi Hakkında Kanun", kisaltmalar: [] },
  {
    no: "5651",
    ad: "İnternet Ortamında Yapılan Yayınların Düzenlenmesi ve Bu Yayınlar Yoluyla İşlenen Suçlarla Mücadele Edilmesi Hakkında Kanun",
    digerAdlar: ["İnternet Kanunu"],
    kisaltmalar: [],
  },
  { no: "6493", ad: "Ödeme ve Menkul Kıymet Mutabakat Sistemleri, Ödeme Hizmetleri ve Elektronik Para Kuruluşları Hakkında Kanun", kisaltmalar: [] },
  { no: "6563", ad: "Elektronik Ticaretin Düzenlenmesi Hakkında Kanun", digerAdlar: ["Elektronik Ticaret Kanunu", "E-Ticaret Kanunu"], kisaltmalar: [] },
  { no: "7545", ad: "Siber Güvenlik Kanunu", kisaltmalar: [] },
  // Çok anlamlı: numara yalnız metindeki tanımdan ("818 sayılı Borçlar Kanunu … BK m. 41" → 818).
  { no: null, ad: "Borçlar Kanunu", kisaltmalar: ["BK"], digerNolar: ["818", "6098"] },
  { no: null, ad: "Medeni Kanun", kisaltmalar: ["MK"], digerNolar: ["743", "4721"] },
];

/**
 * Yürürlükteki kanun → kaldırdığı, aynı konudaki kanun. `eski Borçlar Kanunu`, `mülga TCK m. 102` bunu anlatır. Numara, ad ve kaldırma hükmü tohumdaki metinlerden doğrulandı (hüküm sağda).
 */
export const ONCEKI_KANUNLAR: ReadonlyMap<string, { no: string; ad: string }> = new Map([
  ["5237", { no: "765", ad: "Türk Ceza Kanunu" }], // 5252 m. 2
  ["6098", { no: "818", ad: "Borçlar Kanunu" }], // 6098 m. 647
  ["4721", { no: "743", ad: "Türk Kanunu Medenisi" }], // 4721 m. 1028
  ["6102", { no: "6762", ad: "Türk Ticaret Kanunu" }], // 6102 m. 1533
  ["6100", { no: "1086", ad: "Hukuk Usulü Muhakemeleri Kanunu" }], // 6100 m. 450
  ["5271", { no: "1412", ad: "Ceza Muhakemeleri Usulü Kanunu" }], // 5320 m. 18
  ["4857", { no: "1475", ad: "İş Kanunu" }], // 4857 m. 120; 1475'in yalnız 14. maddesi yürürlükte
  ["6502", { no: "4077", ad: "Tüketicinin Korunması Hakkında Kanun" }], // 6502 m. 86
  ["5411", { no: "4389", ad: "Bankalar Kanunu" }], // 5411 m. 168
  ["193", { no: "5421", ad: "Gelir Vergisi Kanunu" }], // 193 m. 124
  ["5253", { no: "2908", ad: "Dernekler Kanunu" }], // 5253 m. 38
  ["1136", { no: "3499", ad: "Avukatlık Kanunu" }], // 1136 m. 192
]);

/**
 * Yürürlükteki iki kanunun ya da kanunla birlikte bir kurumun (`no: null`) kısaltması: hiçbirine çözülmez, `mevzuat_ara` hepsini söyler. Numara ve adlar tohumdaki kanun kayıtlarındandır. Tabloda satırı yoktur: tablo satırı ya
 * tek kanundur ya da adı da ortaktır (`BK`, `MK`). `KVK Kurulu` 6698'in kuruludur, `KVK m. 5` ise ikisi de olabilir.
 */
export const ORTAK_KISALTMALAR: ReadonlyMap<string, readonly { no: string | null; ad: string }[]> = new Map([
  ["SPK", [{ no: "6362", ad: "Sermaye Piyasası Kanunu" }, { no: "2820", ad: "Siyasi Partiler Kanunu" }, { no: null, ad: "Sermaye Piyasası Kurulu" }]],
  ["KVK", [{ no: "5520", ad: "Kurumlar Vergisi Kanunu" }, { no: "6698", ad: "Kişisel Verilerin Korunması Kanunu" }]],
  ["KİK", [{ no: "4734", ad: "Kamu İhale Kanunu" }, { no: null, ad: "Kamu İhale Kurumu" }]],
]);

/**
 * Tablodaki bir kanunla adı değil yalnız kısaltması ortak olan, yürürlükteki kanunlar (`digerNolar`ın eski olmayanları; kendi kayıtlarından doğrulandı): TMK, TTK, KMK, KTK. Kısaltma tablodaki kanuna çözülür; numarayla
 * getiren araç öbürünü de söyler (`adiylaKanun`).
 */
export const KISALTMASI_ORTAK_KANUNLAR: ReadonlyMap<string, string> = new Map([
  ["3713", "Terörle Mücadele Kanunu"],
  ["2634", "Turizmi Teşvik Kanunu"],
  ["5607", "Kaçakçılıkla Mücadele Kanunu"],
  ["4925", "Karayolu Taşıma Kanunu"],
]);

/**
 * 100 ile 1899 arasındaki gerçek kanun ve KHK numaraları. Bu aralıktaki sayı madde ya da başka bir şey de olabilir (`158 nitelikli dolandırıcılık`, `112 acil çağrı`): burada yoksa kanun numarası sanılmaz. Kaynak: mevzuat
 * tohumundaki kayıtlar, tohum metinlerinin `N sayılı … Kanun` diye andıkları ve canlı kaynağın mülga kayıtları (22 Aralık 2026). Hiçbirinde geçmeyen eski kanunlar eksiktir (274, 1803 …). Cumhurbaşkanlığı
 * kararnamelerinin numaraları bilerek yoktur: 100–200 arası, TCK'nın en çok anılan maddeleridir.
 */
export const KUCUK_KANUN_NOLARI: ReadonlySet<string> = new Set(
  [
    "105 107 121 124 128 132 141 144 146 151 153 155 156 157 160 167 168 169 171 174 178 180 181 182 184 185 189 190 193 195 196 197 198 199 202 203 205 209 210 211 212 213 216 217 219 221 222",
    "223 224 225 226 227 228 231 232 233 234 235 236 237 240 241 243 244 245 251 257 258 261 262 263 269 270 275 277 278 281 285 286 294 298 301 302 304 306 307 308 311 318 320 322 327 330 335",
    "340 343 351 353 356 357 359 366 367 369 375 378 381 383 387 388 393 394 395 396 397 399 400 403 406 412 417 418 420 422 423 424 429 430 431 433 439 440 441 442 445 449 457 458 459 461 465",
    "466 468 471 474 476 477 483 484 485 486 488 489 490 491 492 496 497 499 500 504 506 507 516 517 521 525 527 530 540 545 546 547 550 551 554 555 556 557 559 564 569 570 571 573 576 580 582",
    "583 584 587 588 593 595 613 618 624 625 631 633 634 635 637 638 639 640 641 642 644 645 647 648 649 652 655 656 657 658 659 660 663 664 666 667 668 669 670 671 672 673 674 675 677 678 680",
    "682 684 692 694 697 698 700 702 703 708 710 711 721 743 765 766 767 772 775 782 788 789 797 805 812 815 818 819 820 823 825 827 831 832 852 854 859 863 864 867 869 892 899 903 906 915 926",
    "927 930 933 959 960 964 968 969 984 991 992 1003 1005 1025 1035 1042 1050 1051 1053 1055 1057 1059 1062 1072 1076 1086 1087 1101 1108 1110 1111 1113 1117 1134 1135 1136 1151 1156 1160 1163",
    "1164 1172 1173 1176 1177 1184 1186 1189 1195 1211 1219 1234 1237 1255 1262 1264 1281 1288 1301 1306 1309 1310 1312 1318 1319 1322 1323 1324 1325 1327 1339 1351 1353 1369 1376 1379 1380 1389",
    "1402 1412 1416 1424 1425 1426 1429 1446 1447 1452 1453 1454 1455 1462 1463 1468 1473 1475 1479 1480 1481 1485 1489 1493 1511 1512 1514 1515 1517 1525 1543 1567 1580 1581 1587 1589 1593 1598",
    "1600 1602 1605 1606 1607 1608 1609 1612 1615 1617 1618 1623 1624 1630 1631 1632 1649 1683 1684 1686 1700 1701 1702 1705 1710 1711 1715 1721 1730 1734 1738 1739 1740 1744 1750 1757 1762 1765",
    "1774 1776 1778 1782 1785 1786 1787 1788 1833 1837 1838 1841 1844 1846 1861 1867 1868 1872 1873 1885 1897",
  ].flatMap((satir) => satir.split(" ")),
);
