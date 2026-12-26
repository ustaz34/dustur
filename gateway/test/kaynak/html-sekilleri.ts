// Düşmanca/uç HTML şekilleri (Python `adapters-tr/tests/html_sekilleri.py` portu): doğrusallık ve yapı sınırı testlerinin ortak girdi üreteçleri.
//
// Her üreteç `n` (yaklaşık karakter sayısı) alır ve bir `string` döndürür. Üreteçler Python'dakilerle birebir aynı çıktıyı verir (aynı sıra, aynı biçim;
// `tests/html_sekilleri.py` ile karşılaştırması `html.test.ts`'de altın küçük örneklerle yapılır). Bu dosya test yardımcısıdır, test değildir.

export type Sekil = (n: number) => string;

const tekrar =
  (parca: string): Sekil =>
  (n) =>
    parca.repeat(Math.max(1, Math.floor(n / parca.length)));

/** Python `sablon.format(i=...)` (yalnız `{i}` yer tutucusu var). */
const bicim = (sablon: string, i: number): string => sablon.replaceAll("{i}", String(i));

/** `sablon.format(i=0, 1, 2...)` tekrarı (≈ `n` karakter): öznitelik değeri HER tekrarda farklıdır. */
const sayacli =
  (sablon: string): Sekil =>
  (n) => {
    const ortalama = bicim(sablon, Math.floor(n / 10)).length;
    const adet = Math.max(1, Math.floor(n / ortalama));
    const parcalar: string[] = [];
    for (let i = 0; i < adet; i++) parcalar.push(bicim(sablon, i));
    return parcalar.join("");
  };

/** Tek etikette `sablon.format(i=...)` özniteliklerinden yaklaşık `n` karakterlik bir etiket. */
const oznitelikler =
  (sablon: string, ayirici = " ", on = "<a ", son = ">x</a>"): Sekil =>
  (n) => {
    const adet = Math.max(1, Math.floor(n / (bicim(sablon, 100_000).length + ayirici.length)));
    const parcalar: string[] = [];
    for (let i = 0; i < adet; i++) parcalar.push(bicim(sablon, i));
    return on + parcalar.join(ayirici) + son;
  };

const gizleyicili =
  (gizleyici: string, kotu: Sekil): Sekil =>
  (n) =>
    gizleyici + kotu(n) + '<p x="y">';

const icIce: Sekil = (n) => '<a x="' + "<b ".repeat(Math.floor(n / 3)) + '">metin</a>';

// --- C1: etkin biçimlendirme yeniden kurulumu ve iç içe ruby/optgroup ---------------------------------------

export const C1_BICIMLENDIRME: Record<string, Sekil> = {
  p_b_oznitelikli: sayacli("<p><b x={i}>t"),
  li_b_oznitelikli: sayacli("<li><b x={i}>t"),
  dd_b_oznitelikli: sayacli("<dd><b x={i}>t"),
  p_font_renk: sayacli("<p><font color={i}>t"),
  p_i_oznitelikli: sayacli("<p><i x={i}>t"),
  div_b_kapanisli: sayacli("<div><b x={i}>t</div>"),
  big_p: sayacli("<big x={i}><p>"),
  tablo_b: sayacli("<table><b x={i}>t"),
  td_b: sayacli("<td><b x={i}>t"),
  td_a_href: sayacli("<td><a href={i}>t"),
  p_a_href: sayacli("<p><a href={i}>t"),
};
export const C1_RUBY: Record<string, Sekil> = {
  rt: tekrar("<rt>"),
  rp: tekrar("<rp>"),
  rb: tekrar("<rb>"),
  rtc: tekrar("<rtc>"),
  optgroup: tekrar("<optgroup>"),
  option: tekrar("<option>"),
  ruby_karisik: tekrar("<rt><rp><rb><rtc>"),
  rt_metinli: tekrar("<rt>x"),
};

// --- kapanmayan etiket yığınları -------------------------------------------------------------------------------

export const YIGIN: Record<string, Sekil> = {
  div: tekrar("<div>"),
  dl: tekrar("<dl>"),
  ul: tekrar("<ul>"),
  pre: tekrar("<pre>"),
  div_metinli: tekrar("<div>x"),
  a: tekrar("<a>"),
  b_artik_kapanis: tekrar("<b></y>"),
  karisik: tekrar("<div><b><i></y></z>"),
  nav: tekrar("<nav>"),
  template: tekrar("<template>"),
  tablo_ic_ice: tekrar("<table><tr><td>"),
  form: tekrar("<form>"),
  svg: tekrar("<svg>"),
};

// --- ayrıştırıcı hatası üreten kalıplar --------------------------------------------------------------------------

export const HATA: Record<string, Sekil> = {
  ciplak_kucuktur: tekrar("<"),
  ciplak_kucuktur_bosluklu: tekrar("< "),
  kapanmayan_yorum: (n) => "<!--" + "x".repeat(n),
  ic_ice_yorum: tekrar("<!--"),
  ic_ice_yorum_bosluklu: tekrar("<!-- "),
  ani_kapanan_yorum: tekrar("<!-->"),
  ani_kapanan_yorum_tireli: tekrar("<!--->"),
  kapanmayan_cdata: (n) => "<![CDATA[" + "x".repeat(n),
  cdata_yigini: tekrar("<![CDATA["),
  ham_notit: tekrar("&notit;"),
  noktalivirgulsuz_varlik: tekrar("&nbsp"),
  bos_sayisal_varlik: tekrar("&#;"),
  bos_onaltili_varlik: tekrar("&#x"),
  yalniz_ve: tekrar("& "),
  eslesmeyen_b_kapanisi: tekrar("</b>"),
  eslesmeyen_p_kapanisi: tekrar("</p>"),
  bos_etiket_kapanisi: tekrar("</br>"),
  tablo_disi_hucre: tekrar("<td>"),
  yanlis_sirali_kapanis: tekrar("<a><b></a>"),
  islem_yonergesi: tekrar("<?x>"),
  bos_kapanis_etiketi: tekrar("</>"),
  kapanis_rakam: tekrar("</1>"),
  bang_diger: tekrar("<!x>"),
  bang_koseli: tekrar("<![x]>"),
  nul_baytlari: tekrar("a\x00"),
  nul_etiket_icinde: tekrar("<a\x00>"),
  yinelenen_doctype: tekrar("<!DOCTYPE html>"),
  sayisal_varlik_nul: tekrar("&#0;"),
  sayisal_varlik_aralik_disi: tekrar("&#x110000;"),
  sayisal_varlik_vekil: tekrar("&#xD800;"),
  sayisal_varlik_asiri_buyuk: tekrar("&#99999999999;"),
  body_tekrari: tekrar("<body>"),
  html_tekrari: tekrar("<html>"),
  head_tekrari: tekrar("<head>"),
  kapanmayan_etiket: (n) => "<a x=" + "y".repeat(n),
  kapanmayan_tirnak_yigini: tekrar('<a "'),
  kapanmayan_etiket_yigini: tekrar("<a "),
  kapanis_etiketi_yigini: tekrar("</a "),
  kapanmayan_script: (n) => "<script>" + "x".repeat(n),
  kapanmayan_title: (n) => "<title>" + "x".repeat(n),
  kapanmayan_textarea: (n) => "<textarea>" + "&amp;".repeat(Math.floor(n / 5)),
};

// --- tek etikette çok öznitelik ----------------------------------------------------------------------------------

export const OZNITELIK: Record<string, Sekil> = {
  degerli: oznitelikler("a{i}=1"),
  degersiz: oznitelikler("a{i}"),
  tirnakli_gt: oznitelikler('a{i}=">"'),
  tek_tirnakli_bosluklu: oznitelikler("a{i}='x y'"),
  kucuktur_ile_baslayan: oznitelikler("<x{i}"),
  egik_cizgi_ayirici: (n) => "<div " + "/a".repeat(Math.floor(n / 2)) + ">ic</div>",
  kapanmayan_etiket: oznitelikler("a{i}", " ", "<a ", ""),
  satir_sonu_ayirici: oznitelikler("a{i}", "\n", "<div\n"),
  bitisik_cift_tirnak: oznitelikler('a{i}="1"', "", "<div "),
  bitisik_tek_tirnak: oznitelikler("a{i}='1'", "", "<div "),
  bosluklu_esittir: oznitelikler('a{i} = "1"'),
  href_cok_oznitelikli_a: oznitelikler("a{i}=1", " ", '<a href="/x" ', ">metin</a>"),
  href_varliklari: oznitelikler("a{i}=&amp;&copy=1", " ", '<a href="/x&copy=1&amp;" ', ">metin</a>"),
};

// --- TEK devasa yapı (yapı sınırı ailesi) ------------------------------------------------------------------------

export const TEK_YAPI: Record<string, Sekil> = {
  etiket_bosluk: (n) => "<div" + " ".repeat(n) + "b>",
  etiket_egik_cizgi: (n) => "<div" + "/".repeat(n) + ">",
  etiket_a_b_egik: (n) => "<a " + "b/".repeat(Math.floor(n / 2)) + ">x</a>",
  etiket_degersiz_oznitelikler: (n) => "<a " + "b ".repeat(Math.floor(n / 2)) + ">x</a>",
  etiket_degerli_oznitelikler: (n) => "<a " + "b = c ".repeat(Math.floor(n / 6)) + ">x</a>",
  etiket_kapanmayan_tek_tirnak: (n) => "<a b='" + "x".repeat(n),
  etiket_kapanmayan_cift_tirnak: (n) => '<a b="' + "x".repeat(n),
  kapanis_etiketi_bosluk: (n) => "</a" + " ".repeat(n) + ">",
  yorum_kapanmayan: (n) => "<!--" + "-".repeat(n),
  bildirim_kapanmayan: (n) => "<!DOCTYPE" + " ".repeat(n),
  islem_yonergesi_kapanmayan: (n) => "<?x" + " ".repeat(n),
  cdata_kapanmayan: (n) => "<![CDATA[" + "x".repeat(n),
  data_uri_gorsel: (n) => '<p>a</p><img src="data:image/png;base64,' + "QUJD/w==".repeat(Math.floor(n / 8)) + '" alt=x><p>b</p>',
};

// --- bağlam içinde gizlenen çok öznitelikli etiketler ---------------------------------------------------------------

const GIZLEYICILER: Record<string, string> = {
  yorum: '<!-- <b q=" -->',
  sahte_yorum_bang: '<!x <b q=">',
  ham_script: '<script>if(a<b q=")</script>',
  ham_textarea: '<textarea>if(a<b q=")</textarea>',
  ham_title: '<title>if(a<b q=")</title>',
  ham_iframe: '<iframe>if(a<b q=")</iframe>',
  sahte_yorum_cdata: '<![CDATA[ <b q=">',
  ad_icinde: '<!-- <a q=" --> " x<b=" ',
};
const KOTU_ETIKETLER: Record<string, Sekil> = {
  degersiz: oznitelikler("h{i}", " ", "<a ", ">"),
  tirnakli_gt: oznitelikler('h{i}=">"', " ", "<a ", ">"),
  bitisik_tirnakli: oznitelikler('h{i}="v"', "", "<a ", ">"),
};
export const GIZLEYICI: Record<string, Sekil> = {};
for (const g of Object.keys(GIZLEYICILER)) {
  for (const k of Object.keys(KOTU_ETIKETLER)) GIZLEYICI[`${g}_${k}`] = gizleyicili(GIZLEYICILER[g] as string, KOTU_ETIKETLER[k] as Sekil);
}
export const IC_ICE: Record<string, Sekil> = {
  tirnak_icinde_cok_baslangic: icIce,
  ic_ice_acik_tirnaklar: tekrar('<a x="'),
  ad_icinde_kucuktur_zinciri: (n) => "<a" + "<b".repeat(Math.floor(n / 2)) + ">metin</a>",
};

// --- olağan belgeler (doğrusallığın alt sınırı) ---------------------------------------------------------------------

export const OLAGAN: Record<string, Sekil> = {
  duz_metin: tekrar("kelime "),
  paragraflar: tekrar("<p>Kanun maddesi &amp; fıkra (1)</p>\n"),
  tablo: tekrar("<table><tr><td>a</td><td>b</td></tr></table>"),
  liste: tekrar("<ul><li>bir<li>iki</ul>"),
  baglantilar: tekrar('<a href="/x?a=1&amp;b=2">bağlantı</a> '),
};

// --- ham metin öğeleri --------------------------------------------------------------------------------------------

export const HAM_METIN_OGELERI = ["script", "style", "textarea", "title", "xmp", "plaintext", "iframe", "noembed", "noframes"] as const;
export const HAM_METIN_VARYANTLARI: Record<string, (e: string) => Sekil> = {
  bitis_bosluk: (e) => (n) => `<${e}></${e}` + " ".repeat(n), // `>` yok: tamamlanmamış bitiş etiketi
  bitis_oznitelikli: (e) => (n) => `<${e}></${e} ` + "a/".repeat(Math.floor(n / 2)) + ">x", // `>` en sonda
  metin_sonra_bitis_oznitelikli: (e) => (n) => `<${e}>` + "x".repeat(Math.floor(n / 2)) + `</${e} ` + "a/".repeat(Math.floor(n / 4)) + ">x",
  kapanmayan: (e) => (n) => `<${e}>` + "x".repeat(n), // düz ham metin, hiç kapanmaz
  etiketli_icerik: (e) => (n) => `<${e}>` + "<b>x</b>".repeat(Math.floor(n / 8)), // ham metin `<` ile BAŞLAR: metin, yapı değil
};
export const HAM_METIN_RET_VARYANTLARI: ReadonlySet<string> = new Set(["bitis_bosluk", "bitis_oznitelikli", "metin_sonra_bitis_oznitelikli"]);
export const HAM_METIN_SEKILLERI: Record<string, Sekil> = {};
for (const e of HAM_METIN_OGELERI) {
  for (const [v, uret] of Object.entries(HAM_METIN_VARYANTLARI)) HAM_METIN_SEKILLERI[`ham_metin_${e}_${v}`] = uret(e);
}
const BEKLEYEN_METIN_UZUNLUGU = 4 * 1024 * 1024;
export const BEKLEYEN_METIN: Record<string, Sekil> = {
  bekleyen_metin_sonra_dev_etiket: (n) =>
    "&nbsp".repeat(Math.floor(BEKLEYEN_METIN_UZUNLUGU / 5) + 1).slice(0, BEKLEYEN_METIN_UZUNLUGU) +
    "<a " +
    "b/".repeat(Math.max(0, Math.floor((n - BEKLEYEN_METIN_UZUNLUGU) / 2))) + // Python `"b/" * negatif` boş dizgedir; JS `repeat` negatifte RangeError atar
    ">x</a>",
};

const onekli = (onek: string, kayit: Record<string, Sekil>): Record<string, Sekil> => Object.fromEntries(Object.entries(kayit).map(([ad, f]) => [`${onek}${ad}`, f]));

export const SEKILLER: Record<string, Sekil> = {
  ...onekli("c1_", C1_BICIMLENDIRME),
  ...onekli("c1_", C1_RUBY),
  ...onekli("yigin_", YIGIN),
  ...onekli("tek_", TEK_YAPI),
  ...onekli("hata_", HATA),
  ...onekli("oznitelik_", OZNITELIK),
  ...onekli("gizleyici_", GIZLEYICI),
  ...onekli("ic_ice_", IC_ICE),
  ...onekli("olagan_", OLAGAN),
  ...HAM_METIN_SEKILLERI,
  ...BEKLEYEN_METIN,
};

// --- hangi şekil hangi boyutta ölçülür --------------------------------------------------------------------------------

export const CEKIRDEK: readonly string[] = [
  "c1_p_b_oznitelikli",
  "c1_li_b_oznitelikli",
  "c1_dd_b_oznitelikli",
  "c1_p_font_renk",
  "c1_p_i_oznitelikli",
  "c1_div_b_kapanisli",
  "c1_big_p",
  "c1_tablo_b",
  "c1_rt",
  "c1_rp",
  "c1_rb",
  "c1_rtc",
  "c1_optgroup",
  "hata_ciplak_kucuktur",
  "hata_kapanmayan_yorum",
  "hata_ic_ice_yorum",
  "oznitelik_degerli",
  "oznitelik_tirnakli_gt",
  "oznitelik_egik_cizgi_ayirici",
  "gizleyici_yorum_tirnakli_gt",
  "gizleyici_ham_script_tirnakli_gt",
  "gizleyici_ad_icinde_tirnakli_gt",
  "yigin_div",
  "yigin_dl",
  "yigin_tablo_ic_ice",
];
export const GENIS: readonly string[] = Object.keys(SEKILLER).filter(
  (ad) => !CEKIRDEK.includes(ad) && !ad.startsWith("ham_metin_") && !ad.startsWith("bekleyen_metin_"),
);

/** Tavan boyutunda (8 MB) `HTML_YAPI_AZAMI_KARAKTER`'i aşan TEK yapıyla sonuçlanan şekiller (Python `YAPI_SINIRINI_ASAR`; 62 adet). */
export const YAPI_SINIRINI_ASAR: ReadonlySet<string> = new Set([
  "gizleyici_ad_icinde_bitisik_tirnakli",
  "gizleyici_ad_icinde_degersiz",
  "gizleyici_ad_icinde_tirnakli_gt",
  "gizleyici_ham_iframe_bitisik_tirnakli",
  "gizleyici_ham_iframe_degersiz",
  "gizleyici_ham_iframe_tirnakli_gt",
  "gizleyici_ham_script_bitisik_tirnakli",
  "gizleyici_ham_script_degersiz",
  "gizleyici_ham_script_tirnakli_gt",
  "gizleyici_ham_textarea_bitisik_tirnakli",
  "gizleyici_ham_textarea_degersiz",
  "gizleyici_ham_textarea_tirnakli_gt",
  "gizleyici_ham_title_bitisik_tirnakli",
  "gizleyici_ham_title_degersiz",
  "gizleyici_ham_title_tirnakli_gt",
  "gizleyici_sahte_yorum_bang_bitisik_tirnakli",
  "gizleyici_sahte_yorum_bang_degersiz",
  "gizleyici_sahte_yorum_bang_tirnakli_gt",
  "gizleyici_sahte_yorum_cdata_bitisik_tirnakli",
  "gizleyici_sahte_yorum_cdata_degersiz",
  "gizleyici_sahte_yorum_cdata_tirnakli_gt",
  "gizleyici_yorum_bitisik_tirnakli",
  "gizleyici_yorum_degersiz",
  "gizleyici_yorum_tirnakli_gt",
  "hata_cdata_yigini",
  "hata_ic_ice_yorum",
  "hata_ic_ice_yorum_bosluklu",
  "hata_kapanis_etiketi_yigini",
  "hata_kapanmayan_cdata",
  "hata_kapanmayan_etiket",
  "hata_kapanmayan_etiket_yigini",
  "hata_kapanmayan_tirnak_yigini",
  "hata_kapanmayan_yorum",
  "ic_ice_ad_icinde_kucuktur_zinciri",
  "ic_ice_ic_ice_acik_tirnaklar",
  "ic_ice_tirnak_icinde_cok_baslangic",
  "oznitelik_bitisik_cift_tirnak",
  "oznitelik_bitisik_tek_tirnak",
  "oznitelik_bosluklu_esittir",
  "oznitelik_degerli",
  "oznitelik_degersiz",
  "oznitelik_egik_cizgi_ayirici",
  "oznitelik_href_cok_oznitelikli_a",
  "oznitelik_href_varliklari",
  "oznitelik_kapanmayan_etiket",
  "oznitelik_kucuktur_ile_baslayan",
  "oznitelik_satir_sonu_ayirici",
  "oznitelik_tek_tirnakli_bosluklu",
  "oznitelik_tirnakli_gt",
  "tek_bildirim_kapanmayan",
  "tek_cdata_kapanmayan",
  "tek_data_uri_gorsel",
  "tek_etiket_a_b_egik",
  "tek_etiket_bosluk",
  "tek_etiket_degersiz_oznitelikler",
  "tek_etiket_degerli_oznitelikler",
  "tek_etiket_egik_cizgi",
  "tek_etiket_kapanmayan_cift_tirnak",
  "tek_etiket_kapanmayan_tek_tirnak",
  "tek_islem_yonergesi_kapanmayan",
  "tek_kapanis_etiketi_bosluk",
  "tek_yorum_kapanmayan",
]);

/** Düzeltmeden ÖNCE tavanda en çok bellek tutan beş şekil (tek devasa etiket); şimdi hepsi `html_yapi_cok_buyuk` ile reddedilir. */
export const TAVAN_EN_KOTU_SEKILLER: readonly string[] = [
  "tek_etiket_a_b_egik",
  "tek_etiket_bosluk",
  "tek_etiket_egik_cizgi",
  "oznitelik_egik_cizgi_ayirici",
  "tek_etiket_degersiz_oznitelikler",
];

/** İnceleme I3'ün "meşru HTML yanlış reddediliyor" örnekleri; Python `mesru_buyuk_belgeler()` ile aynı içerik altın kayıtlarda (`html_sekilleri:mesru:*`) vardır. */
export const MESRU_BEKLENEN_METIN: Record<string, string> = {
  data_uri_gorsel_20kb: "önce\nsonra",
  meta_keywords_300_sozcuk: "gövde",
  a_title_300_sozcuk: "bağlantı metin",
  svg_path_400_sayi: "a\nb",
  ciplak_kucuktur_sonra_300_sozcuk: "baş x\nkuyruk",
};
