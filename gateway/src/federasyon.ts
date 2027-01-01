// Federasyon, birleştirme girdisi ve `karar_getir` zinciri (Task 14).
//
// Bu dosya kapının kalbidir: bir karar aramasını manifestlerin `kapsam` verisine göre kaynaklara dağıtır (`yonlendir`), parçaları
// kova bekçisi (`KovaBekcisi`, Task 12) üzerinden çalıştırır (`parcalariCalistir`), sonuçları dürüst tek zarfta birleştirir
// (`federasyonAra`; birleştirme kuralları `zarf.ts`'te: `zarflariBirlestir`) ve `karar_getir` yedek zincirini yürütür (`kararGetir`).
//
// --- Test için enjeksiyon (Task 14) -------------------------------------------------------------------------
// `FederasyonBaglami` = `AracBaglami` + isteğe bağlı üç dikiş. Üretim varsayılanları gerçektir; testler sahte koyar:
//   bekci    kova → { cagir, durum }; varsayılan `env.BEKCI.get(env.BEKCI.idFromName(kova))`.
//   saat     { simdi, bekle(ms, iptal?) } (`saat.ts`); varsayılan gerçek saat. 50 sn bütçe de bu saate göre ölçülür ve iptal edilebilir.
//   arkaPlan (söz) => void; üretimde `ctx.waitUntil`. Verilmezse söz BEKLENİR ve hatası yutulur (yanıt, yazma bitince döner).
//
// --- 50 sn bütçe -----------------------------------------------------------------------------------------------------
// Bir araç çağrısı en çok 50 sn sürer (`ARAC_BUTCESI_MS`). Çağrı başında tek bir zamanlayıcı kurulur (boş planda hiç kurulmaz) ve çağrı
// bitince İPTAL EDİLİR (`Butce.birak`); bitmeyen her parça `zaman_asimi` (ayrıntı `arac_butcesi`) olur. Bütçe dolduktan sonra bekçiye YENİ
// RPC (`cagir`/`durum`) gönderilmez: parça doğrudan `zaman_asimi` olur. Bekçiye giden çağrı İPTAL EDİLMEZ (bekçi kuyruğu ve hız sınırı onun
// işidir; iptal, kuyruktaki yeri kaybettirmez ama kaynağa giden isteği geri almaz): çağrı arka planda sürer, sonucu atılır. Bütçe `getir`
// zincirinde (birkaç ardışık çağrı) de ortaktır.
//
// --- Bekçi çağrılarının sertleştirilmesi (Task 14) -----------------------------------------------------------
// `stub.cagir` reddedilirse (Durable Object sıfırlandı/aşırı yük) parça `tr_isci_cevrimdisi/bekci_rpc` olur; `stub.durum` reddedilirse
// `son_engel_zamani` BİLİNMİYOR sayılır (yeni engel varsayılmaz, çökülmez). Tek uçuş anahtarı `cagriAnahtari` ile hesaplanır.
//
// --- İşlem başına `veri` doğrulaması (Task 14) ---------------------------------------------------------------
// Kaynak çağrısının `sonuc` gövdesi serbest nesne olarak geçer (`IsciCevabi`); bu yüzden `ara` sonucu `AramaSonucu`, `getir` sonucu `Belge` ile
// doğrulanır. Uyuşmazlık: parça `ayristirma/isci_sonuc_semasi` (kaynağın kanaryası `bozuk` ise birleştirmede `ayristirma_kaymasi`). Metni boş
// (yalnız boşluk) bir `Belge` de `ayristirma/bos_metin` sayılır: boş metin asla dönmez.
//
// --- Manifest durumu ---------------------------------------------------------------------------------------------------
// Yönlendirme YALNIZ `durum: aktif` manifestlerin `kapsam` verisinden okunur (R3 M-4): aktif olmayan kaynak (olculecek/izin_bekliyor/kapali) PLANA GİRMEZ; bu yüzden kalıcı
// `kaynak_erisilemedi(kaynak_aktif_degil)` satırı ve `proceed_with_caveat` gürültüsü üretmez. İstekle kesişen pasif kaynaklar TEK bir `sorgu_yorumu.notlar` satırıyla bildirilir
// (`kapsam_disi: <kaynak> (<durum>), …: kaynak aktif olmadığı için sorgulanmadı`). Kapsam boşluğu (`kamuya_acik_kaynak_yok`) aktif kaynaklara göre hesaplanır. Hiçbir aktif manifestin
// kapsamına uymayan istek BOŞ PLAN'dır: `kaynak_erisilemedi(kaynak_aktif_degil)` + `kamuya_acik_kaynak_yok`; asla `sonuc_yok`. (`tekCagri` aktif olmayan kaynağı doğrudan çağrıda yine
// `kaynak_aktif_degil` sayar: `karar_getir`/`mevzuat_getir` zincirleri.)
// Aynı kaynağın birden çok planlı parçası varsa (AYM: NormDenetimi + BireyselBasvuru; Yargıtay: kaynağın tamamı + mahkeme türü listeli) `kaynaklar_durumu`'nda o kaynak parça başına bir girdi
// taşır (şemada ayırt edici alan yoktur): tek `kaynaklar_durumu: <kaynak> N girdi taşır (plan sırasıyla: …)` notu bunu bildirir (R3 M-3).
//
// --- Kapsam notu ---------------------------------------------------------------------------------------------------
// `kamuya_acik_kaynak_yok`: boş plan; açıkça istenen (düzey × alan) çiftlerinden biri hiçbir manifestte yok; ya da `ilk_derece` ile `ceza`/`idare`
// birlikte istendi (kaynakta yalnız Yargıtay REST'in mahkeme türleri vardır, kapsam tam değildir: brief). `alan` yazılmadıysa ancak istenen düzeyin hiçbir alanı
// yoksa ya da `mahkeme_turu` öyle bir alanın mahkemesiyse düşer; düzeyin öbür eksik alanlarını `kapsam_bilgisi` notu söyler, o uyarı değildir. `secki`: sonuçlarda Bedesten
// `YERELHUKUK`/`ISTINAFHUKUK` var (zarf.ts). Öncelik zarf.ts `kapsamNotu`'ndadır.
//
// --- Sorgu dili, alan ve daire (şerit A; 22 Aralık 2026 canlı bulguları) ---------------------------------------------------
// Bedesten içtihat araması düz sözcükleri VEYA ile bağlar ve sonucu YALNIZ karar tarihine göre sıralar. Bu yüzden `metin` kaynağa her terimi zorunlu kılınarak gider (`arama-ifadesi.ts`); arşiv ajanın yazdığını alır
// (yalnız dışlanan terimler çıkarılır). AYM'nin sorgu dili aynıdır, iki farkla (ölçüldü): sonuçları tarihe göre sıralı değildir ve `-` dışlamayı yok sayar (`+tutukluluk` ile `+tutukluluk -tazminat` aynı 2.143
// karar): dışlanan terim ona gönderilmez ve sonucunda dışlanan sözcüğün geçebileceği söylenir.
// KONU (işleçsiz, tırnaksız 2–5 sözcük). Zorunlu sözcükler kararın herhangi bir yerinde aranır ve sıra tarihtir: `kira tespit davası` için gelen ilk dört kararın hiçbirinde konu geçmiyordu, `"kira tespit davası"` için
// ilk üçün üçünde (canlı, 23 Aralık 2026). Bu yüzden istenen sayfa önce tam ifadeyle sorulur; kaynağın bildirdiği toplam bir sayfayı doldurmuyorsa tek bir ikinci istek daha yapılır (`konuAra`). Yol o
// toplamdan okunur: sayfalar durum saklanmadan aynı aramanın devamı kalır, hiçbir sayfa ikiden çok istek yapmaz.
// Konunun yanına yazılan sonuç isteği (`emsal karar`, `Yargıtay kararları`) ve daire adı iki kolda da aranmaz, daire ve mahkeme süzgeç olur (`karar-metni.ts`). Zarfın `sorgu`su ajanın girdisidir.
// `daire` Bedesten'in tanıdığı TAM ada çevrilir (`daireCoz`). `alan` verilmezse alan süzgeci yoktur. Verilirse, Bedesten hukuk ile ceza kararlarını ayırmadığından, istenmeyen alan sonuç künyesinden süzülür (`alanSuz`). Bunların 0 ya da eksik sonuç
// doğurabileceği yerler `sonucuAcikla`da uyarı ve nota çevrilir; `durum` kuralları (zarf.ts) değişmez.
// Tarih sırası yüzünden yeni ilk derece ve istinaf kararları içtihadı gizlediğinden `mahkeme_duzeyi` verilmezse yalnız yüksek yargı aranır, iki kolda da (`aranacakDuzeyler`); yanıt bunu tek notla söyler.
//
// --- Arka plan yazmaları (Task 14) ------------------------------------------------------------------------
// `kunyeKaydet` (tekilleştirme ÖNCESİ bütün sonuçlar: `karar_getir` bir Bedesten kimliğini ancak o künyeden çözebilir) ve `hamYaz` (yalnız
// manifestte `kisisel_veri !== "yuksek"` ve `ham_saklama !== false` ise) `arkaPlan` ile çalışır; hataları yakalanır, yanıtı etkilemez ve
// günlüğe yalnız sabit bir satır (`{olay:"onbellek_hatasi"}` / `{olay:"ham_yazma_hatasi"}`) yazılır. `hamYaz` çağrıdan dönen belgeden
// bağımsızdır: çağırana dönen `Belge`de `ham_b64` her zaman `null`dır (2 MiB'a varan ham bayt arşive gider, araç çıktısına sızmaz).
// Görev 10: ham yazma BAŞARILIYSA (`hamYazVeKuyrukla`, arsiv/kuyruk.ts) aynı arka plan işinde `ARSIV_KUYRUK`a bir ileti de gider (belge arşive alınır: metin iletide gitmez, R2'den okunur). İleti yalnız künye
// biliniyorsa gönderilir; gönderim hatası yanıtı etkilemez ve sabit `{olay:"arsiv_kuyruk_hatasi"}` satırı yazar. `ARSIV_KUYRUK` bağlaması yoksa (sahte test ortamı) yalnız ham yazılır.
//
// --- Arşiv kolu (Görev 12a) -----------------------------------------------------------------------------------
// `FederasyonBaglami.arsiv` (`ArsivBaglami | null`): verilmezse `env`de `ARSIV_SICAK` bağlaması varsa gerçek arşiv (`arsivBaglami(env)`), yoksa KAPALI; testler `null` ile kapatır (eski testler aynen geçer).
//   karar_ara   Arşiv kolu (`arsiv/karar-kolu.ts` `arsivKararAra`) canlı parçalarla EŞZAMANLI çalışır (numarası tam yazılmış kararı arşiv tek başına bulduysa canlıya hiç sorulmaz: `arsivTekBasinaYeter`), asla fırlatmaz ve canlıyı bozmaz: hata `arsiv_kolu_hata/…` uyarısı + `kaynaklar_durumu` `arsiv`
//               olur. Birleştirme `zarf.ts` `arsivleBirlestir`dedir (aynı belgede canlı kazanır).
//   karar_getir SICAK → SOĞUK → CANLI. Arşivden dönen belge canlıya hiç gitmez (`kaynak: "arsiv"`). Arşiv hatası (bozuk paket, D1) `kaynaklar_durumu`nda `arsiv` `erisilemedi` olur ve zincir canlıya düşer;
//               `korpus:<kaynak>:<belge_kimligi>` kimliğinin canlı karşılığı YOKTUR (korpus belge kimliğinin kaynakta açıldığı ölçülemedi): arşivde yoksa `http_404`, arşiv kapalıysa `kaynak_aktif_degil`.
//
// --- Günlük (Task 14) -----------------------------------------------------------------------------------
// Her parça için `{zaman, kova, kaynak, islem, olay:"parca", sure_ms, sebep?}`. Sorgu metni, gövde, kimlik ve hata ayrıntısı yazılmaz.

import { z } from "zod";

import { AIHM_BOS_NOTU, AIHM_DUZEY_NOTU, AIHM_DUZEYI, AIHM_TAVAN_NOTU, AIHM_TEKRAR_NOTU, AIHM_YEDEK_NOTU, aihmAdsiz, aihmAtlananNotu, aihmKimligi, aihmNotu, aihmOkunamadiNotu, aihmOzetNotu, BASVURU_KALIBI, basvuruNumaralari, tersYazimIpucu } from "./aihm";
import { aramaIfadesi, dislananlarsiz, hukumetNotu, ifadeNotu, ifadeTerimleri, konuIfadeleri, okunusNotu, TIRNAK } from "./arama-ifadesi";
import { arsivBaglami, type ArsivBaglami } from "./arsiv/baglam";
import { arsivdenKararGetir, arsivKararAra, DAIRESIZ_NOTU, korpusKimligiCoz, METIN_SICAKTA_NOTU, onbellegeUygunKunye, TUR_DUZEYLERI } from "./arsiv/karar-kolu";
import { hamYazVeKuyrukla } from "./arsiv/kuyruk";
import { daireAnahtari } from "./atif-ayikla";
import type { BekciDurumu, CagriIstegi } from "./bekci";
import { bekciReddiNotu, ortakSinirMi, YOKLUK_DEGIL, type CagriDurumu } from "./bekci-reddi";
import { cagriAnahtari } from "./cagri-anahtari";
import { daireCoz, esasNormal, GENEL_KURUL_ESAS_KALIBI, genelKurulMu, yargitayAlani } from "./daire-normal";
import { tokenTahmini } from "./derinlik";
import type { Env } from "./env";
import { alanCumlesi, alanCumlesiEkle, dogruAlanAdi, sade, tanimi, turDonustur } from "./girdi-donustur";
import { GirdiHatasi } from "./girdi-hatasi";
import { belgeTamligi, GOVDE_RESIM_NOTU, GOVDE_RESIM_UYARISI, govdeEksikMi, resimdenMi, sunulanKunye } from "./govde-resim";
import { metniSadelestir } from "./karar-metni";
import { ALANLAR, ALANSIZ_DUZEYLER, duzeyMetni, MAHKEME_DUZEYLERI, SUZGECLI_DUZEYLER, uyusmazlikHali, VARSAYILAN_ALANLAR, VARSAYILAN_DUZEYLER, type MahkemeDuzeyi, type UyusmazlikHali } from "./karar-sabitleri";
import { alinmaYaz, canlidan, saklanabilirMi, saklananIstekMi, YANIT_OKUMA_MS, yanitOku, yanitOnbellegi, yanitYaz, type YanitOnbellegi } from "./kaynak-onbellek";
import { yonetmelikGuncelligi } from "./araclar/metin-tarihi";
import { emirNotlari } from "./kaynak/genel-emir";
import { DAMGA_CEKINCESI } from "./kaynak/gizlilik";
import { tcmbDamgaNotu } from "./kaynak/adaptorler/tcmb";
import { mulgaMi } from "./tcmb";
import { bddkDogrulanamadiNotu, bddkDurumNotu } from "./bddk";
import { KOPYA_NOTU, KOPYA_YASAGI } from "./kaynak/kopya-uyarisi";
import { ayriKararlarMi, KUNYE_TTL_SN, kunyeBul, kunyeKaydet, type KimlikliSonuc } from "./kunye-onbellek";
import { bolumDisiKarar, KVKK_HOST, KVKK_KURUL, kvkkKararKimligiCoz, kvkkKararNoMetni, kvkkKimligi, kvkkSlugKarari, kvkkYolCoz, type KvkkKarar, type KvkkKararKimligi } from "./kurul-kvkk";
import { istenenSatirlar, kurumMetni, listeAdresi, okunamadiNotu, yilSayfasiNotu, type Cagir } from "./kurum-getir";
import { ikiAdliMi, kurumKimligiCoz, LISTE_KURUMLARI, listeAyari, listeKurumuMu, merkeziKopyaNotu, type KurumKimligi, type ListeKurumu } from "./kurumlar";
import { listeBilgisiMi } from "./liste-bilgisi";
import { Nereden } from "./nereden";
import { AB_HUKUKU, kimligininVeriKaynagi, veriAyari, veriKaynaklari } from "./resmi-veri/kaynaklar";
import { GERCEK_SAAT, type Saat } from "./saat";
import { AramaSonucu, Belge, istanbulZamani, sebepGecerliMi, Tarih, type CagriSonucu, type KaynakSonucu, type Sebep, type Sonuc } from "./tipler";
import { ASAMA2_TURLERI, ayristir, DIGER_MEVZUAT_TURLERI, slug, uret, type TrUri } from "./tr-uri";
import { trKucuk } from "./turkce";
import { ajanIpucu, ARSIV_KAYNAGI, arsivToplamNotu, engelYakin, ISTEMCI_SUZME_NOTU, KAYNAKLAR_ARASI_TEKRAR_NOTU, kunyeleriTekillestir, parcaKarari, tekillestirmeAnahtari, zarflariBirlestir, Zarf, type ArsivKolu, type KapsamNotuDegeri, type Sayfalama } from "./zarf";

// --- sabitler ------------------------------------------------------------------------------------------------------------

/** Bir araç çağrısının toplam süresi (Global Constraints). Bitmeyen parça `zaman_asimi` olur. */
export const ARAC_BUTCESI_MS = 50_000;
/** `metin`in en uzun hali: Yargıtay ve AYM adaptörleri 250 karakterde reddeder (`sorgu_sinir_disi`/`gecersiz_sorgu`). */
export const METIN_AZAMI_KARAKTER = 250;
export const LISTE_AZAMI = 20;
export const SAYFA_AZAMI = 100;
export const BOYUT_AZAMI = 100;
/** Sayfa/boyut verilmezse bütün parçalara aynı değerler gider (adaptör varsayılanları farklıdır: Bedesten 10, Yargıtay 50). */
export const VARSAYILAN_SAYFA = 1;
export const VARSAYILAN_BOYUT = 10;

/** İlk derecede kamuya açık kaynağı tam olmayan alanlar (brief): zarfa `kamuya_acik_kaynak_yok` düşer. */
const ILK_DERECE_KAPALI_ALANLAR: readonly string[] = ["ceza", "idare"];
/** Düzey verilmeyince aranmayan, istenirse aranan düzeyler. */
const ARANMAYAN_DUZEYLER = SUZGECLI_DUZEYLER.filter((d) => !VARSAYILAN_DUZEYLER.includes(d));
const AYM_TIPLERI = ["NormDenetimi", "BireyselBasvuru"] as const;
const ZAMAN_ASIMI = Symbol("zaman_asimi");

// --- tipler --------------------------------------------------------------------------------------------------------------

/** Manifest `kapsam` kaydı (`kaynak-manifest.schema.json#/$defs/Kapsam`). */
export type KapsamKaydi = {
  readonly alan: string;
  readonly mahkeme_duzeyi: string | null;
  readonly bedesten_tur?: readonly string[] | null;
  readonly mahkeme_turu_adlari?: readonly string[] | null;
};

/** Federasyonun manifestlerden okuduğu alanlar. Üretilen `Manifestler` ve test manifestleri bunu sağlar. */
export type FederasyonManifesti = {
  readonly durum: string;
  readonly kova: string;
  readonly kapsam: readonly KapsamKaydi[];
  readonly kisisel_veri: string;
  readonly ham_saklama?: boolean;
  /** `yok`: yalnız künye verilir, `getir` geri çevrilir (`tekCagri`). */
  readonly metin?: string | null;
  /** Mevzuat türü adı → kaynağın tür kodu eşlemesi (Task 15 `mevzuat_ara`; tüm gerçek manifestlerde `null`). */
  readonly tur_esleme?: Readonly<Record<string, unknown>> | null;
};
export type FederasyonManifestleri = { readonly kaynaklar: Readonly<Record<string, FederasyonManifesti>>; readonly kapali?: readonly { readonly kimlik: string }[] };

/** Bekçi stub'ının kullanılan yüzü. */
export type BekciUcu = {
  cagir(istek: CagriIstegi): Promise<CagriSonucu>;
  durum(): Promise<BekciDurumu>;
};

/**
 * `AracBaglami` + test dikişleri. `AracBaglami` buna atanabilir (testte denetlenir): üretimde olduğu gibi verilebilir. `env` yalnız
 * kullanılan bağlamaları ister (`BEKCI` yalnız varsayılan bekçi için).
 */
export type FederasyonBaglami = {
  env: Pick<Env, "KUNYE_KV" | "HAM"> & { BEKCI?: Env["BEKCI"]; ARSIV_KUYRUK?: Env["ARSIV_KUYRUK"]; ARSIV_SICAK?: Env["ARSIV_SICAK"] };
  manifestler: FederasyonManifestleri;
  bekci?: (kova: string) => BekciUcu;
  saat?: Saat;
  arkaPlan?: (is: Promise<unknown>) => void;
  /**
   * Arşiv dikişi (Görev 12a). `undefined`: `env.ARSIV_SICAK` varsa üretim arşivi (`arsivBaglami(env)`), yoksa arşiv KAPALI. `null`: arşiv kapalı (arşive hiç dokunulmaz). Testler sahte bağlam verir.
   */
  arsiv?: ArsivBaglami | null;
  /** Yanıta düşülen bilgilerin (dayanak denetimi, karar sayımı) arşivi; yanıtın kendisi arşive bakmasın diye `arsiv` kapatılınca verilir (`araclar/nereden-zarfi.ts`). */
  ekArsiv?: ArsivBaglami | null;
  /** Kaynak yanıtı önbelleği (`kaynak-onbellek.ts`). Yoksa önbellek ne okunur ne yazılır; yalnız yanıtın alınma anını söyleyen araç açar. */
  yanitOnbellegi?: YanitOnbellegi;
  /** İşin en geç biteceği an (`saatAl(ctx)` saatiyle epoch ms). Birden çok işlevi art arda koşturan çağrı verir (`toplu/pay.ts`); yoksa her işlevin kendi 50 saniyesi vardır. */
  sonAn?: number;
  /** Belge görünümünün (künyesi ve metni) yanıttaki JSON'unun en çok boyu. Birden çok işi tek yanıta sığdıran çağrı verir (`toplu/yurut.ts`): metnin JSON'da ne kadar uzayacağı ancak metin gelince bilinir. */
  gorunumAzami?: number;
  /**
   * Bu çağrıda daha önce alınmış yanıt (bekçi isteğinin `anahtar`ı ile); kaynağa gitmez, paydan düşmez. Birden çok işi koşturan çağrı verir (`toplu/pay.ts`: okunan bültenler); bülten payını da o tutar,
   * araç kendi sınırını uygulamaz.
   */
  eldeki?: (anahtar: string) => CagriSonucu | undefined;
};

/** Konu aramasının ifadeleri (`konuIfadeleri`), kaynağın ifade alanı ve parçanın notlardaki adı. `parametreler`deki ifade bütün sözcükleri zorunlu tutandır. */
export type KonuAramasi = { tam: string; ikili: string; alan: "phrase" | "sorgu"; ad: string };
export type PlanOgesi = { kaynak: string; islem: string; parametreler: Record<string, unknown>; konu?: KonuAramasi };
export type Yonlendirme = {
  plan: PlanOgesi[];
  /** Zarf uyarılarına eklenecekler (`filtre_yok_sayildi`). */
  uyarilar: string[];
  /** `sorgu_yorumu.notlar`a eklenecekler. */
  notlar: string[];
  kapsamNotu: KapsamNotuDegeri | null;
  /** Sıra numarası (plan): ifadesini bizim değiştirdiğimiz parçalar (`AramaIfadesi.degisti`). Boş dönerlerse sorgu dar olabilir. */
  darIfadeler: number[];
  /** Sıra numarası (plan): `daire`nin bulunamayacağı parçalar (ad tanınmadı ya da adın türleri aranmıyor). Boş dönmeleri yokluk kanıtı değildir. */
  daireBelirsizler: number[];
  /** Sonuç künyesinden süzülecek alanlar (`alanSuz`); `null`: süzme yok (`alan` verilmedi ya da `bedesten_turler` onu yok sayıyor). */
  alanSuzgeci: readonly string[] | null;
  /** Düzeyi ne ajan ne de bir süzgeç belirledi, varsayılan geçerli: aranmayan düzeylerden istenen alanda açık kaynağı olanlar (`varsayilanKapsamNotu` onları önerir). `null`: varsayılan kullanılmadı. */
  varsayilanKapsam: readonly string[] | null;
  /** Arşiv koluna giden girdi: ajanın özgün metni, yalnız dışladığı (`-`) terimler çıkarılmış (arşiv araması dışlama bilmez); canlıda aranan düzeyler; tanınan dairenin tam adı ve gösterdiği alan. */
  arsivGirdisi: KararAraGirdisi;
};

// --- girdi doğrulama (Task 14) ---------------------------------------------------------------------------------

export { GirdiHatasi };

const NUMARA_KALIBI = /^[0-9]{4}\/[0-9]{1,9}$/;
const TUR_KALIBI = /^[A-Za-z0-9_]{1,40}$/;
const tekrarsiz = (liste: readonly string[]): boolean => new Set(liste).size === liste.length;
const bosDegil = (s: string): boolean => s.trim() !== "";

export function numaraSemasi(ad: string) {
  return z
    .string()
    .regex(NUMARA_KALIBI, { error: `${ad} "YYYY/N" biçiminde olmalı (örn. 2026/6327)`, abort: true }) // `abort`: biçim tutmayana ikinci cümle yazılmaz
    .refine((s) => Number(s.slice(5)) >= 1, `${ad}: sıra numarası 1 ya da daha büyük olmalı`);
}

const ESAS_BICIMI = 'esas_no "YYYY/N" biçiminde olmalı (örn. 2026/6327)';
const yalnizAihm = (g: { mahkeme_duzeyi?: readonly string[] | undefined; bedesten_turler?: unknown }): boolean => g.bedesten_turler === undefined && g.mahkeme_duzeyi?.every((d) => d === AIHM_DUZEYI) === true;

/** `esas_no` ayrıca genel kurulun ortasında daire yazan biçimini kabul eder («2017/(7)22-2122»; daire denetimi `KararAraGirdisi`nde, düzleştirme `federasyonAra`da). */
export function esasSemasi(aihm = true) {
  return z
    .string()
    .regex(new RegExp(`${NUMARA_KALIBI.source}|${GENEL_KURUL_ESAS_KALIBI.source}${aihm ? `|${BASVURU_KALIBI.source}` : ""}`), { error: ESAS_BICIMI, abort: true })
    .refine((s) => (aihm && BASVURU_KALIBI.test(s) && !NUMARA_KALIBI.test(s)) || Number(GENEL_KURUL_ESAS_KALIBI.exec(s)?.[2] ?? s.slice(5)) >= 1, "sıra numarası 1 ya da daha büyük olmalı");
}

function adSemasi(ad: string, azami: number) {
  return z.string().max(azami).refine(bosDegil, `${ad} boş olamaz`);
}

function listeSemasi<T extends z.ZodType<string>>(oge: T, ad: string) {
  return z.array(oge).min(1).max(LISTE_AZAMI).refine(tekrarsiz, `${ad}: aynı değer birden çok kez verilemez`);
}

/**
 * `karar_ara` girdisi (federasyon). `metin` ya da `esas_no` zorunludur; tarihler ya ikisi birden ya hiç (Bedesten'e tek taraflı tarih
 * gitmez: kaynak onu yok sayar); `sayfa` 1 tabanlıdır (Yargıtay'a 0 tabanlı çevrilir).
 */
export const KararAraGirdisi = z
  .strictObject({
    metin: adSemasi("metin", METIN_AZAMI_KARAKTER).optional(),
    bedesten_turler: listeSemasi(z.string().regex(TUR_KALIBI, "bedesten_turler: tür adı harf, rakam ve alt çizgiden oluşmalı (en çok 40 karakter)"), "bedesten_turler").optional(),
    mahkeme_duzeyi: listeSemasi(z.enum(MAHKEME_DUZEYLERI), "mahkeme_duzeyi").max(MAHKEME_DUZEYLERI.length).optional(),
    alan: listeSemasi(z.enum(ALANLAR), "alan").max(ALANLAR.length).optional(),
    mahkeme_turu: listeSemasi(adSemasi("mahkeme_turu", 100), "mahkeme_turu").optional(),
    daire: adSemasi("daire", 100).optional(),
    esas_no: esasSemasi().optional(),
    karar_no: numaraSemasi("karar_no").optional(),
    tarih_bas: Tarih.optional(),
    tarih_bit: Tarih.optional(),
    sayfa: z.number().int().min(1).max(SAYFA_AZAMI).optional(),
    boyut: z.number().int().min(1).max(BOYUT_AZAMI).optional(),
    nereden: Nereden,
  })
  .superRefine((g, ctx) => {
    if (g.metin === undefined && g.esas_no === undefined) {
      ctx.addIssue({ code: "custom", message: "metin ya da esas_no verilmeli", path: ["metin"] });
    }
    // AİHM'in başvuru numarası yalnız bu düzey tek başına istenince kabul edilir.
    if (g.esas_no !== undefined && !yalnizAihm(g) && !NUMARA_KALIBI.test(g.esas_no) && !GENEL_KURUL_ESAS_KALIBI.test(g.esas_no) && BASVURU_KALIBI.test(g.esas_no)) ctx.addIssue({ code: "custom", message: ESAS_BICIMI, path: ["esas_no"] });
    // Ortasında daire yazan esas yalnız Yargıtay genel kurullarınındır: başka yeri arayan girdide aynı numara ilgisiz bir kararı getirirdi.
    if (
      g.esas_no !== undefined &&
      GENEL_KURUL_ESAS_KALIBI.test(g.esas_no) &&
      ((g.daire !== undefined && !genelKurulMu(daireCoz(g.daire)?.ad ?? g.daire)) ||
        g.mahkeme_duzeyi?.some((d) => d !== "yuksek_yargi") === true ||
        g.alan?.includes("idare") === true ||
        g.mahkeme_turu !== undefined ||
        g.bedesten_turler?.some((t) => t !== "YARGITAYKARARI" && t !== "KYB") === true)
    ) {
      ctx.addIssue({ code: "custom", message: 'esas_no "YYYY/N" biçiminde olmalı; ortasında daire yazan biçim yalnız Yargıtay Hukuk ve Ceza Genel Kurulu aramasında kullanılır (başka daire, mahkeme düzeyi ya da alan istemeyin)', path: ["esas_no"] });
    }
    if ((g.tarih_bas === undefined) !== (g.tarih_bit === undefined)) {
      ctx.addIssue({ code: "custom", message: "tarih_bas ve tarih_bit birlikte verilmeli (tek taraflı tarih kaynakta yok sayılır)", path: [g.tarih_bas === undefined ? "tarih_bas" : "tarih_bit"] });
    } else if (g.tarih_bas !== undefined && g.tarih_bit !== undefined && g.tarih_bas > g.tarih_bit) {
      ctx.addIssue({ code: "custom", message: "tarih_bas, tarih_bit'ten sonra olamaz", path: ["tarih_bas"] });
    }
  });
export type KararAraGirdisi = z.infer<typeof KararAraGirdisi>;
// `mahkeme` yazan üst mahkeme adını `daire`ye koymasın: kaynakta o adda birim yoktur.
alanCumlesiEkle(KararAraGirdisi, { mahkeme: 'Yargıtay ya da Danıştay için mahkeme_duzeyi: ["yuksek_yargi"] ve alan (["hukuk","ceza"] ya da ["idare"]); daire yalnız daire ya da kurul adıdır' });

/**
 * `karar_getir` girdisi: `kimlik` ya da `tr_uri` (en az biri). İkisi de verilirse `kimlik` önceliklidir; `tr_uri` yine de geçerli olmalıdır. Arşivde kimliğin künyesi bilinmiyorsa kopya `tr_uri` ile bulunur
 * (`arsiv/karar-kolu.ts`, KİMLİK VE ADRES BİRLİKTE).
 */
export const KararKimligi = z
  .strictObject({
    kimlik: adSemasi("kimlik", 256).optional(),
    tr_uri: adSemasi("tr_uri", 512).optional(),
  })
  .superRefine((k, ctx) => {
    if (k.kimlik === undefined && k.tr_uri === undefined) {
      ctx.addIssue({ code: "custom", message: "kimlik ya da tr_uri verilmeli", path: ["kimlik"] });
    }
  });
export type KararKimligi = z.infer<typeof KararKimligi>;

/** Girdiyle gelen alan adları iletiye yansır: ilk 3'ü, her biri en çok 40 karakter (geri kalanı sayı olarak) — sınırsız yansıtma yok. */
const BILINMEYEN_ALAN_AZAMI = 3;
const BILINMEYEN_ALAN_UZUNLUGU = 40;
function bilinmeyenAlanlar(anahtarlar: readonly unknown[]): string {
  const goster = anahtarlar.slice(0, BILINMEYEN_ALAN_AZAMI).map((a) => {
    const ad = String(a);
    return ad.length > BILINMEYEN_ALAN_UZUNLUGU ? `${ad.slice(0, BILINMEYEN_ALAN_UZUNLUGU)}…` : ad;
  });
  const fazla = anahtarlar.length - goster.length;
  return `${goster.join(", ")}${fazla > 0 ? ` (+${fazla} daha)` : ""}`;
}

/** Geçersiz seçenekte yazılan geçerli değer sayısı; fazlası toplam olarak söylenir. */
const SECENEK_AZAMI = 25;
/** «Listede yok» değeri kesilse de yazılır: listede olmayanı arayan ajanın doğru yanıtı odur. */
const SON_CARE = "listede_yok";
function secenekler(degerler: readonly unknown[]): string {
  const adlar = degerler.map(String);
  const ilk = adlar.slice(0, SECENEK_AZAMI).join(", ");
  if (adlar.length <= SECENEK_AZAMI) return ilk;
  return adlar.indexOf(SON_CARE) >= SECENEK_AZAMI ? `${ilk}, … ${SON_CARE} (toplam ${adlar.length})` : `${ilk}, … toplam ${adlar.length}`;
}

/** Dizi bekleyen alana dizi olmayan değer: doğru biçim ve (öğe seçmeli ise) geçerli değerler. Değer yansıtılmaz. */
export function diziSorunu(sema: unknown, yol: readonly PropertyKey[]): string {
  // `dizi ya da "bilinmiyor"` alanında anlatılan dizi seçeneğidir.
  const dizili = (x: unknown): unknown => {
    const s = sade(x);
    return tanimi(s)?.type === "union" ? sade(tanimi(s)!.options?.find((o) => tanimi(sade(o))?.type === "array")) : s;
  };
  let s = dizili(sema);
  for (const p of yol) {
    const def = tanimi(s);
    s = dizili(def?.type === "array" ? def.element : def?.shape?.[String(p)]);
  }
  const oge = tanimi(sade(tanimi(s)?.element));
  const ad = yol.length > 0 ? yol.join(".") : "girdi";
  if (oge?.type === "enum") {
    const degerler = Object.values(oge.entries ?? {});
    return `${ad}: dizi olarak yazılmalı, örn. ["${String(degerler[0])}"]; yazılabilecekler: ${secenekler(degerler)}`;
  }
  return oge?.type === "string" ? `${ad}: dizi olarak yazılmalı, örn. ["…"]; her değer ayrı öğedir` : `${ad}: dizi olarak yazılmalı (köşeli ayraç içinde)`;
}

/** Bilinmeyen alanlardan bu araçta başka adla bulunanlar: `tarih_bas → tarih_baslangic`. */
function adOnerisi(sema: unknown, anahtarlar: readonly unknown[]): string {
  const ilk = anahtarlar.slice(0, BILINMEYEN_ALAN_AZAMI).map(String);
  const oneriler = ilk.flatMap((a) => {
    const dogru = dogruAlanAdi(sema, a);
    return dogru === null ? [] : [`${a} → ${dogru}`];
  });
  const cumleler = ilk.flatMap((a) => {
    const cumle = alanCumlesi(sema, a);
    return cumle === null ? [] : [`${a}: ${cumle}`];
  });
  return (oneriler.length === 0 ? "" : ` — bunun yerine: ${oneriler.join(", ")}`) + (cumleler.length === 0 ? "" : ` — ${cumleler.join("; ")}`);
}

function sorunMetni(sorun: z.core.$ZodIssue, sema: unknown): string {
  const yol = sorun.path.length > 0 ? sorun.path.join(".") : "girdi";
  const ek = sorun as unknown as { maximum?: unknown; minimum?: unknown; expected?: unknown; keys?: unknown; origin?: unknown; values?: unknown };
  switch (sorun.code) {
    case "unrecognized_keys":
      return `bilinmeyen alan: ${Array.isArray(ek.keys) ? `${bilinmeyenAlanlar(ek.keys)}${sorun.path.length === 0 ? adOnerisi(sema, ek.keys) : ""}` : "?"}`;
    case "invalid_type":
      return `${yol}: beklenen tür ${String(ek.expected)}`;
    case "too_big":
      return `${yol}: en çok ${String(ek.maximum)}${ek.origin === "string" ? " karakter" : ek.origin === "array" ? " öğe" : ""} olabilir`;
    case "too_small":
      return `${yol}: en az ${String(ek.minimum)}${ek.origin === "string" ? " karakter" : ek.origin === "array" ? " öğe" : ""} olmalı`;
    case "invalid_value":
      return `${yol}: geçersiz değer${Array.isArray(ek.values) ? `; yazılabilecekler: ${secenekler(ek.values)}` : ""}`;
    default:
      // `custom` ve `invalid_format` iletileri şemada Türkçe yazıldı. Alan adıyla başlayana ad yeniden eklenmez.
      return sorun.message.startsWith(`${yol}: `) ? sorun.message : `${yol}: ${sorun.message}`;
  }
}

/** `ham`ı şemaya göre doğrular; geçersizse `GirdiHatasi` fırlatır. `alanSozu`: üst düzey alanın sorunu için aracın kendi cümlesi; `null` dönerse ortak cümle yazılır. */
export function girdiDogrula<T extends z.ZodType>(sema: T, ham: unknown, alanSozu: (alan: string) => string | null = () => null): z.infer<T> {
  const sonuc = sema.safeParse(turDonustur(sema, ham));
  if (sonuc.success) return sonuc.data as z.infer<T>;
  // Dizi yerine metin yazılınca zod aynı alana uzunluk sorunu da ekler («en çok 6 karakter»): o alanda yalnız biçim söylenir.
  const diziDegil = (s: z.core.$ZodIssue): boolean => s.code === "invalid_type" && s.expected === "array";
  const bozukDiziler = new Set(sonuc.error.issues.filter(diziDegil).map((s) => s.path.join(".")));
  const sorunlar = sonuc.error.issues.filter((s) => diziDegil(s) || !bozukDiziler.has(s.path.join(".")));
  throw new GirdiHatasi(sorunlar.map((s) => (s.path.length === 1 ? alanSozu(String(s.path[0])) : null) ?? (diziDegil(s) ? diziSorunu(sema, s.path) : sorunMetni(s, sema))));
}

// --- yardımcılar -----------------------------------------------------------------------------------------------------------

/** Bu çağrının arşiv bağlamı; arşiv kapalıysa (`arsiv: null`, ya da bağlama yok) `null`. Bağlam kurulamazsa da kapalı sayılır (arşiv canlıyı asla bozmaz). */
export function arsivAl(ctx: Pick<FederasyonBaglami, "env" | "arsiv" | "arkaPlan">): ArsivBaglami | null {
  if (ctx.arsiv !== undefined) return ctx.arsiv;
  if (ctx.env.ARSIV_SICAK === undefined) return null;
  try {
    const ab = arsivBaglami(ctx.env as Env);
    // Bütçeyi aşan arşiv sorgusu yanıttan sonra da yaşasın (kota uzlaştırması; `ArsivBaglami.arkaPlan`).
    return ctx.arkaPlan === undefined ? ab : { ...ab, arkaPlan: ctx.arkaPlan };
  } catch {
    return null;
  }
}

export const saatAl = (ctx: FederasyonBaglami): Saat => ctx.saat ?? GERCEK_SAAT;

const benzersiz = <T>(liste: Iterable<T>): T[] => [...new Set(liste)];

function gunluk(satir: Record<string, unknown>): void {
  try {
    console.log(JSON.stringify(satir));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

/** Yanıtı düşürmeyen hatada (arka plan işi, yanıtın isteğe bağlı eki) yalnız sabit bir satır: ileti, yığın ve veri yazılmaz. */
export function sabitHataGunlugu(olay: "onbellek_hatasi" | "ham_yazma_hatasi" | "yakin_madde_hatasi" | "anlam_hatasi"): void {
  try {
    console.error(JSON.stringify({ olay }));
  } catch {
    // yoksay
  }
}

/** `is`i arka planda çalıştırır; hatası yakalanır ve yanıtı etkilemez. `arkaPlan` dikişi yoksa söz beklenir. */
export async function arkaPlanda(ctx: Pick<FederasyonBaglami, "arkaPlan">, is: () => Promise<unknown>, olay: "onbellek_hatasi" | "ham_yazma_hatasi" | "anlam_hatasi"): Promise<void> {
  let soz: Promise<void>;
  try {
    soz = is().then(
      () => undefined,
      () => sabitHataGunlugu(olay),
    );
  } catch {
    sabitHataGunlugu(olay);
    return;
  }
  if (ctx.arkaPlan !== undefined) {
    try {
      ctx.arkaPlan(soz);
    } catch {
      sabitHataGunlugu(olay);
    }
    return;
  }
  await soz;
}

type OkumaHatasi = "zaman_asimi" | "baglanti_kesildi";
/** Saklı künye, yoksa `null`. KV iki kez hata verdiyse ya da `sureMs` içinde yanıtlamadıysa sebebi döner: kaydın olup olmadığı bilinmiyor. */
async function kunyeOku(ctx: FederasyonBaglami, anahtar: string, sureMs: number): Promise<KimlikliSonuc | null | OkumaHatasi> {
  const iptal = new AbortController();
  const oku = () => kunyeBul(ctx.env, anahtar);
  try {
    const kunye = await Promise.race([oku().catch(oku).catch((): OkumaHatasi => "baglanti_kesildi"), saatAl(ctx).bekle(sureMs, iptal.signal).then((): OkumaHatasi => "zaman_asimi")]);
    if (typeof kunye === "string") sabitHataGunlugu("onbellek_hatasi");
    return kunye;
  } finally {
    iptal.abort(); // zamanlayıcı askıda kalmasın
  }
}
const okunanKunye = (k: KimlikliSonuc | null | OkumaHatasi): KimlikliSonuc | null => (typeof k === "string" ? null : k);
/** Saklı künye; yoksa, KV hata verdiyse ya da `YANIT_OKUMA_MS` içinde yanıtlamadıysa `null`: çağıranın başka yolu vardır, yokluğunu söylemez. */
export const kunyeBulGuvenli = async (ctx: FederasyonBaglami, anahtar: string): Promise<KimlikliSonuc | null> => okunanKunye(await kunyeOku(ctx, anahtar, YANIT_OKUMA_MS));
/** Belgeye yalnız saklı künyeden gidiliyorsa okuma daha uzun, araç bütçesini aşmadan beklenir. */
const KUNYE_TEK_YOL_MS = 10_000;
const tekYolKunyesi = (ctx: FederasyonBaglami, butce: Butce, anahtar: string) => kunyeOku(ctx, anahtar, Math.max(0, Math.min(KUNYE_TEK_YOL_MS, butce.bitis - saatAl(ctx).simdi())));
const KUNYE_OKUNAMADI = "saklı künye okunamadı; yeniden deneyin";

/** Siteye sorulmadan yanıtın kendisi olabilen künye. `nereden` seçildiyse (`oku: false`) depoya bakılmaz: 30 günlük kayıt ne arşivindir ne canlıdır. */
const tekBasinaKunye = async (ctx: FederasyonBaglami, anahtar: string): Promise<KimlikliSonuc | null> => (ctx.yanitOnbellegi?.oku === false ? null : kunyeBulGuvenli(ctx, anahtar));

/** `"2026/6327"`, `"2026-6327"` → `{yil, sira}`; biçim tutmazsa `null`. */
function numaraAyir(no: string | null | undefined): { yil: number; sira: number } | null {
  if (typeof no !== "string") return null;
  const m = /^\s*([0-9]{1,9})\s*[/-]\s*([0-9]{1,9})\s*$/.exec(no);
  return m === null ? null : { yil: Number(m[1]), sira: Number(m[2]) };
}

// --- yönlendirme ---------------------------------------------------------------------------------------------------------------

type Esleme = {
  parametreler: Record<string, unknown>;
  /** Bu parçanın uygulayamadığı (kaynakta karşılığı olmayan) süzgeçler: sessizce yok sayılmaz, uyarı olur. */
  yokSayilan: string[];
  /** Bu parçayı notlarda ayırt eden etiket (AYM'de dava tipi). */
  etiket?: string;
  /** Parça plana girerse `sorgu_yorumu.notlar`a eklenecek (tekrarsız) bilgilendirme satırları. */
  notlar?: string[];
  /** `Yonlendirme.darIfadeler`. */
  darIfade?: boolean;
  /** `PlanOgesi.konu`. */
  konu?: KonuAramasi | undefined;
};

type Esleyici = {
  /** Kaynağın `sayfa` tabanı: Bedesten ve AYM 1, Yargıtay 0 (kullanıcıya dönük `sayfa` hep 1 tabanlıdır). */
  ilkSayfa: 0 | 1;
  /** Eşleşen kapsam kayıtlarından çağrı gövdeleri üretir. */
  planla(g: KararAraGirdisi, kapsamlar: readonly KapsamKaydi[]): Esleme[];
  /** `bedesten_turler` verildiğinde: yalnız bu türlerle (yalnız Bedesten adaptörü). */
  turlerle?(g: KararAraGirdisi, turler: readonly string[]): Esleme[];
  /** Adaptörün `metin` sınırları (yoksa her metin uyar). `false` ise adaptör o sorguyu `sorgu_sinir_disi` diye reddederdi. */
  metinUygun?(metin: string): boolean;
  /** Bu sınırların kullanıcıya gösterilen özeti (`metin <kaynak> sınırlarını aşıyor (…)`). */
  metinSiniri?: string;
  /** Kaynak alanı ayıramaz ama kapı sonuç künyesinden süzer (`alanSuz`): "alan süzgeci uygulanamaz" uyarısı gerekmez. */
  alanSonuctanSuzulur?: true;
  /** Kaynağın yalnız ilk sayfası istenebilir: `sayfa` 1'den büyükse sorgulanmaz (ilk sayfa ikinci diye dönmesin). */
  tekSayfa?: true;
};

function sayfaBoyut(g: KararAraGirdisi, ilkSayfa: 0 | 1, varsayilanBoyut: number = VARSAYILAN_BOYUT): Record<string, number> {
  return { sayfa: (g.sayfa ?? VARSAYILAN_SAYFA) - 1 + ilkSayfa, boyut: g.boyut ?? varsayilanBoyut };
}

/** Parçanın kullanıcı tabanlı (1 tabanlı) sayfası ve gerçek boyutu; `zarflariBirlestir` sayfa-toplamın-ötesi ayrımı için. */
function sayfalamaOku(p: PlanOgesi): Sayfalama | null {
  const e = Object.hasOwn(ESLEYICILER, p.kaynak) ? ESLEYICILER[p.kaynak] : undefined;
  const { sayfa, boyut } = p.parametreler;
  return e !== undefined && typeof sayfa === "number" && typeof boyut === "number" ? { sayfa: sayfa + 1 - e.ilkSayfa, boyut } : null;
}

/** Boş (tanımsız) alanlar gövdeye hiç girmez: işçi şeması `null`u reddeder. */
function doldur(hedef: Record<string, unknown>, alanlar: Record<string, unknown>): Record<string, unknown> {
  for (const [ad, deger] of Object.entries(alanlar)) if (deger !== undefined) hedef[ad] = deger;
  return hedef;
}

const BEDESTEN: Esleyici = {
  ilkSayfa: 1,
  alanSonuctanSuzulur: true,
  planla(g, kapsamlar) {
    const turler = benzersiz(kapsamlar.flatMap((k) => k.bedesten_tur ?? []));
    return turler.length === 0 ? [] : [bedestenGovdesi(g, turler)];
  },
  turlerle: (g, turler) => [bedestenGovdesi(g, [...turler])],
};

/**
 * `g.metin`in kaynağın diline çevrilmiş hali (`arama-ifadesi.ts`: her terim zorunlu) ve parçaya düşen izleri; `metin` yoksa boş. `darIfade`: giden ifade kullanıcının yazdığından farklı (terimleri biz zorunlu kıldık ya
 * da yazımı değiştirdik); 0 sonuç onun yazdığı sorgu için kesin «yok» değildir. `konu`: esas ya da karar numarası verilmemiş konu; giden ifadesi ancak arama bitince bellidir (`konuNotlari`).
 */
function kaynakIfadesi(kaynak: "bedesten" | "aym", g: KararAraGirdisi, { metin = g.metin, azami }: { metin?: string; azami?: number } = {}): { ifade: string | undefined; notlar: string[]; darIfade: boolean; konu?: Pick<KonuAramasi, "tam" | "ikili"> } {
  if (g.metin === undefined || metin === undefined) return { ifade: undefined, notlar: [], darIfade: false };
  const r = aramaIfadesi(metin, { kip: "zorunlu", ...(azami === undefined ? {} : { azami }) });
  const konu = g.esas_no === undefined && g.karar_no === undefined ? konuIfadeleri(g.metin, azami) : null;
  const notlar = [konu === null ? ifadeNotu(r, kaynak, metin !== g.metin) : null, okunusNotu(metin, r.ifade), kaynak === "bedesten" ? hukumetNotu(r.ifade, "u") : null].filter((n) => n !== null); // iki yazımın ayrı arandığı yalnız Bedesten'de ölçüldü
  return { ifade: r.ifade, notlar, darIfade: r.degisti, ...(konu === null ? {} : { konu }) };
}

function bedestenGovdesi(g: KararAraGirdisi, turler: string[]): Esleme {
  const esas = numaraAyir(g.esas_no);
  const karar = numaraAyir(g.karar_no);
  const { ifade, notlar, darIfade, konu } = kaynakIfadesi("bedesten", g);
  // `birimAdi` yalnız TAM adı tanır (`Ceza` → 0 sonuç): tanınan yazım çevrilir, tanınmayan olduğu gibi gider (`Yonlendirme.daireBelirsizler`).
  const daire = g.daire === undefined ? undefined : (daireCoz(g.daire)?.ad ?? g.daire);
  return {
    yokSayilan: [],
    notlar: daire === undefined || daire === g.daire?.trim() ? notlar : [...notlar, `daire: kaynağın tam adına çevrildi: ${daire}`],
    darIfade,
    konu: konu && { ...konu, alan: "phrase", ad: "bedesten" },
    parametreler: doldur(
      { turler },
      {
        phrase: ifade,
        birim_adi: daire,
        tarih_bas: g.tarih_bas,
        tarih_bit: g.tarih_bit,
        esas_yil: esas?.yil,
        esas_sira: esas?.sira,
        karar_yil: karar?.yil,
        karar_sira: karar?.sira,
        ...sayfaBoyut(g, 1),
      },
    ),
  };
}

/** Yargıtay adaptörünün `metin` sınırları (`adaptorler/yargitay.py`: `METIN_EN_AZ_KARAKTER`, `METIN_EN_COK_KARAKTER`, `METIN_EN_COK_KELIME`, `*` yasağı). */
const YARGITAY_METIN_EN_AZ = 3;
const YARGITAY_METIN_EN_COK_KARAKTER = 250;
const YARGITAY_METIN_EN_COK_KELIME = 30;

/**
 * Python `str.split()`'in boşluk kümesi (`str.isspace`): `\t-\r`, `\x1c-\x1f`, boşluk, U+0085, U+00A0, U+1680, U+2000–200A, U+2028/2029, U+202F,
 * U+205F, U+3000. JS `\s`'ten farkı: U+0085 ve `\x1c-\x1f` dahil, U+FEFF DEĞİL. Adaptörün sözcük sayımı ve temizliği bununla yapılır.
 */
const PYTHON_BOSLUGU = /[\t-\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;

/**
 * Adaptörün `temiz_metin`i ve sınırları (Python ile aynı sayım): denetim karakterleri (`\x00-\x1f`, `\x7f`) boşluk olur, Python boşluğuyla bölünüp tek
 * boşlukla birleştirilir; uzunluk KOD NOKTASI sayısıdır (`len(str)`; UTF-16 birimi değil). Yalnız Python boşluğundan oluşan metin adaptörde "yok"
 * sayılır (`metin_ya_da_none`), sınır reddi değildir.
 */
function yargitayMetniUygun(metin: string): boolean {
  if (metin.split(PYTHON_BOSLUGU).every((k) => k === "")) return true;
  const kelimeler = metin.replace(/[\x00-\x1f\x7f]+/g, " ").split(PYTHON_BOSLUGU).filter((k) => k !== "");
  const temiz = kelimeler.join(" ");
  const uzunluk = [...temiz].length;
  return uzunluk >= YARGITAY_METIN_EN_AZ && uzunluk <= YARGITAY_METIN_EN_COK_KARAKTER && kelimeler.length <= YARGITAY_METIN_EN_COK_KELIME && !temiz.includes("*");
}

const YARGITAY: Esleyici = {
  ilkSayfa: 0,
  metinUygun: yargitayMetniUygun,
  metinSiniri: `${YARGITAY_METIN_EN_AZ}-${YARGITAY_METIN_EN_COK_KARAKTER} karakter, en çok ${YARGITAY_METIN_EN_COK_KELIME} sözcük, "*" olamaz`,
  planla(g, kapsamlar) {
    // Liste taşımayan kayıtlar kaynağın tamamını (mahkeme türü süzgeçsiz), liste taşıyanlar mahkeme türü adlarını kapsar: ayrı parçalar.
    const cikti: Esleme[] = [];
    if (kapsamlar.some((k) => (k.mahkeme_turu_adlari?.length ?? 0) === 0)) cikti.push(yargitayGovdesi(g, undefined));
    const adlar = benzersiz(kapsamlar.flatMap((k) => k.mahkeme_turu_adlari ?? []));
    if (adlar.length > 0) cikti.push(yargitayGovdesi(g, adlar));
    return cikti;
  },
};

const YARGITAY_NUMARALI_BOYUT_NOTU = `Yargıtay sayfa boyutu esas/karar numaralı aramada ${BOYUT_AZAMI}'dür (boyut verilmedi: adaptör tek sayfayı istemcide süzer)`;

function yargitayGovdesi(g: KararAraGirdisi, mahkemeTuruAdlari: string[] | undefined): Esleme {
  const esas = numaraAyir(g.esas_no);
  const karar = numaraAyir(g.karar_no);
  const numarali = g.esas_no !== undefined || g.karar_no !== undefined;
  return {
    yokSayilan: [],
    ...(numarali && g.boyut === undefined ? { notlar: [YARGITAY_NUMARALI_BOYUT_NOTU] } : {}),
    parametreler: doldur(
      {},
      {
        metin: g.metin,
        mahkeme_turu_adlari: mahkemeTuruAdlari,
        daire_adlari: g.daire === undefined ? undefined : [g.daire],
        tarih_min: g.tarih_bas,
        tarih_max: g.tarih_bit,
        esas_yil: esas?.yil,
        esas_sira: esas?.sira,
        karar_yil: karar?.yil,
        karar_sira: karar?.sira,
        // Esas/karar numarasıyla aramada adaptör tek sayfayı istemcide süzer: istemci boyut vermediyse en geniş sayfa (isabet şansı).
        ...sayfaBoyut(g, 0, numarali ? BOYUT_AZAMI : VARSAYILAN_BOYUT),
      },
    ),
  };
}

const AYM: Esleyici = {
  ilkSayfa: 1,
  planla(g) {
    // AYM'de iki dava tipi de sorgulanır. Adaptörde daire ve tarih süzgeci yoktur; `karar_no` yalnız NormDenetimi'nde, `esas_no`
    // BireyselBasvuru'da başvuru numarası olarak gider.
    const ortakYok = [...(g.daire === undefined ? [] : ["daire"]), ...(g.tarih_bas === undefined ? [] : ["tarih"])];
    const aranan = g.metin === undefined ? undefined : dislananlarsiz(g.metin); // AYM dışlamayı uygulamaz (dosya başı)
    const { ifade, notlar, darIfade, konu } = kaynakIfadesi("aym", g, { ...(aranan === undefined ? {} : { metin: aranan }), azami: METIN_AZAMI_KARAKTER });
    return AYM_TIPLERI.map((tip): Esleme => {
      const norm = tip === "NormDenetimi";
      return {
        etiket: tip,
        notlar,
        darIfade,
        konu: konu && { ...konu, alan: "sorgu", ad: `aym.${tip}` },
        yokSayilan: [...ortakYok, ...(!norm && g.karar_no !== undefined ? ["karar_no"] : [])],
        parametreler: doldur(
          { tip },
          {
            sorgu: ifade,
            esas_no: norm ? g.esas_no : undefined,
            karar_no: norm ? g.karar_no : undefined,
            basvuru_no: norm ? undefined : g.esas_no,
            ...sayfaBoyut(g, 1),
          },
        ),
      };
    });
  },
};

/** Sitenin arama kutusu bu kadar karakter alır (gövde şemasının sınırı). */
const UYUSMAZLIK_METIN_AZAMI = 255;
const UYUSMAZLIK_NOTU = "uyusmazlik: site en çok ilk 20 sonucu verir, sırası sitenindir; sayfa ve boyut uygulanmaz. Çok sonuçta sözcük ekleyin ya da esas_no yazın";

/** `kira/tahliye`, `TBK/344` iki sözdür; `2021/6946`, `4/1-a` bölünmez. Tire hiç bölmez: `Bağ-Kur` tek sözdür. */
const BITISIK_AYRAC = /(?<=\p{L}\p{L})[/|]+(?=\p{L}\p{L}|\p{N})|(?<=\p{N})[/|]+(?=\p{L}\p{L})/u;

/** `metin` sitenin diline: sitenin «Nasıl Kullanılır» metnine göre birden çok sözün TÜMÜ, aralarına virgül konarak aranır. Tırnaklı söz tek ögedir, bitişik yazılanlar (`BITISIK_AYRAC`) ayrılır; sığmayan ögeler sondan düşer ve sayılır (`dusen`). */
function virgulluIfade(metin: string): { ifade: string; degisti: boolean; dusen: number; cok: boolean } {
  const yazilan = metin.normalize("NFC");
  const parcalar = [...dislananlarsiz(yazilan).replace(TIRNAK, '"').matchAll(/"([^"]*)"|[^\s",;:()[\]{}]+/gu)].flatMap((m) => m[1]?.split(",") ?? m[0].split(BITISIK_AYRAC));
  const ogeler = benzersiz(parcalar.map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, "").replace(/\s+/gu, " ")).filter((p) => p !== ""));
  const hepsi = ogeler.length;
  while (ogeler.length > 1 && [...ogeler.join(", ")].length > UYUSMAZLIK_METIN_AZAMI) ogeler.pop();
  const ifade = ogeler.join(", ");
  return { ifade, degisti: ifade !== yazilan.trim(), dusen: hepsi - ogeler.length, cok: hepsi > 1 };
}

const UYUSMAZLIK: Esleyici = {
  ilkSayfa: 1,
  tekSayfa: true,
  planla(g) {
    // Site tek alanda arar: en belirleyici olan gider, öbürleri söylenir.
    const [esas, karar] = [numaraAyir(g.esas_no), numaraAyir(g.karar_no)].map((n) => (n === null ? undefined : `${n.yil}/${n.sira}`));
    const r = esas === undefined && karar === undefined && g.metin !== undefined ? virgulluIfade(g.metin) : null;
    const yokSayilan = [
      ...(esas !== undefined && karar !== undefined ? ["karar_no"] : []),
      ...(r === null && g.metin !== undefined ? ["metin"] : []),
      ...(g.daire === undefined ? [] : ["daire"]),
      ...(g.tarih_bas === undefined ? [] : ["tarih"]),
    ];
    const dil = r === null ? null : ifadeNotu(r, "uyusmazlik", true);
    return [
      {
        yokSayilan,
        notlar: [...(dil === null ? [] : [dil]), UYUSMAZLIK_NOTU],
        darIfade: r?.cok === true,
        parametreler: esas !== undefined ? { esas_no: esas } : karar !== undefined ? { karar_no: karar } : { metin: r!.ifade },
      },
    ];
  },
};

const HUDOC: Esleyici = {
  ilkSayfa: 1,
  planla(g) {
    const yalniz = yalnizAihm(g);
    const basvuru = yalniz && g.esas_no !== undefined ? basvuruNumaralari(g.esas_no) : null;
    const yazilan = g.metin === undefined ? undefined : dislananlarsiz(g.metin);
    const metin = yazilan === undefined ? undefined : aihmAdsiz(yazilan);
    const ters = yalniz && basvuru === null && g.esas_no !== undefined ? tersYazimIpucu(g.esas_no) : null;
    if (basvuru === null && metin === undefined) {
      if (yalniz) throw new GirdiHatasi([`esas_no: AİHM aramasında başvuru numarası yazın (örn. 61496/08) ya da metin verin${ters === null ? "" : `. ${ters}`}`]);
      return [];
    }
    const yokSayilan = [...(g.esas_no !== undefined && basvuru === null ? ["esas_no"] : []), ...(g.karar_no === undefined ? [] : ["karar_no"]), ...(g.daire === undefined ? [] : ["daire"])];
    const notlar = [...(metin === yazilan ? [] : ["aihm: AİHM'in adı yalnız HUDOC'a giden sözde aranmadı"]), ...(ters === null ? [] : [`aihm: ${ters}`])];
    return [{ yokSayilan, ...(notlar.length === 0 ? {} : { notlar }), darIfade: true, parametreler: doldur({}, { basvuru: basvuru ?? undefined, metin, tarih_bas: g.tarih_bas, tarih_bit: g.tarih_bit, ...sayfaBoyut(g, 1) }) }];
  },
};

/**
 * Parametre eşleyiciler: bir adaptörün gövde biçimi koda aittir (hangi alan neye çevrilir); HANGİ KAYNAĞIN HANGİ DÜZEY/ALAN İÇİN
 * sorgulanacağı ise manifestlerin `kapsam` verisinden okunur. Eşleyicisi olmayan kaynak (mevzuat, RG) karar aramasına katılmaz.
 */
const ESLEYICILER: Readonly<Record<string, Esleyici>> = { bedesten: BEDESTEN, yargitay: YARGITAY, aym: AYM, uyusmazlik: UYUSMAZLIK, hudoc: HUDOC };

const alansizMi = (duzey: string): boolean => (ALANSIZ_DUZEYLER as readonly string[]).includes(duzey);

/** Kullanıcının `mahkeme_turu` süzgecini kaydın mahkeme türü adlarıyla (slug eşitliği) daraltır; süzgeç uygulanamıyorsa `null`. */
function daralt(k: KapsamKaydi, istenen: readonly string[] | undefined): KapsamKaydi | null {
  if (istenen === undefined) return k;
  const kesisim = (k.mahkeme_turu_adlari ?? []).filter((ad) => istenen.some((i) => slug(i) === slug(ad)));
  return kesisim.length === 0 ? null : { ...k, mahkeme_turu_adlari: kesisim };
}

/**
 * Kaynağın bir kaydı hangi isteği gönderdiğini belirleyen ayırıcıyla tanınır: Bedesten `bedesten_tur`, Yargıtay `mahkeme_turu_adlari` (slug),
 * hiçbiri yoksa boş. İki kaydın ayırıcısı eşitse kaynak onları AYIRAMAZ: aynı çağrı ikisini de döndürür.
 */
function ayirici(k: KapsamKaydi): string {
  return JSON.stringify([[...(k.bedesten_tur ?? [])].sort(), (k.mahkeme_turu_adlari ?? []).map(slug).sort()]);
}

/**
 * Kullanıcı `alan` verdiyse: eşleşen bir kaydın aynı kaynakta, aynı düzeyde, istenmeyen bir alanda ve AYNI ayırıcıya sahip bir kardeşi varsa
 * kaynak `alan` süzgecini uygulayamaz (istenmeyen alanın kararları da döner). Yalnız manifest verisinden okunur; koddaki hiçbir tabloya bağlı
 * değildir. Dönüş: ayrılamayan `düzey: alan` çiftleri (boşsa süzgeç uygulanabilir).
 */
function alanAyrilamayanlar(kapsam: readonly KapsamKaydi[], eslesenler: readonly KapsamKaydi[], istenenAlanlar: readonly string[]): string[] {
  const cikti: string[] = [];
  for (const k of eslesenler) {
    if (k.mahkeme_duzeyi === null || alansizMi(k.mahkeme_duzeyi)) continue;
    for (const kardes of kapsam) {
      if (kardes.mahkeme_duzeyi === k.mahkeme_duzeyi && !istenenAlanlar.includes(kardes.alan) && ayirici(kardes) === ayirici(k)) cikti.push(`${k.mahkeme_duzeyi}: ${kardes.alan}`);
    }
  }
  return benzersiz(cikti);
}

/**
 * Aranacak mahkeme düzeyleri. Düzey verilmediyse yalnız yüksek yargı; ama varsayılanımız, karşılığı ilk derece ya da istinafta olabilecek süzgeci boşa çıkarıp yanlış `sonuc_yok` üretmesin: `mahkeme_turu` (adları yalnız ilk
 * derece kayıtlarında var) ya da Yargıtay/Danıştay dairesi olarak tanınmayan bir `daire` (istinaf dairesi, yerel mahkeme) verilince üç düzey de aranır.
 */
function aranacakDuzeyler(g: KararAraGirdisi, daireTanindi: boolean): readonly MahkemeDuzeyi[] {
  if (g.mahkeme_duzeyi !== undefined) return g.mahkeme_duzeyi;
  return g.mahkeme_turu !== undefined || (g.daire !== undefined && !daireTanindi) ? SUZGECLI_DUZEYLER : VARSAYILAN_DUZEYLER;
}

/**
 * Manifestlerin `kapsam` verisinden çağrı planını kurar; zarfa yansıyacak uyarı, not ve kapsam notunu da döner.
 * Kural özeti: `mahkeme_duzeyi` verilmezse `[yuksek_yargi]` (`aranacakDuzeyler`), `alan` verilmezse hepsi (tanınan `daire` yüksek yargıda kendi alanını belirler); `anayasa` ve `uyusmazlik` yalnız açıkça
 * istenirse ve alan süzgeci uygulanmadan sorgulanır; `bedesten_turler` verilirse yalnız Bedesten ve yalnız bu türlerle (diğer yönlendirme
 * süzgeçleri yok sayılır ve bu `filtre_yok_sayildi` ile bildirilir); `mahkeme_turu` yalnız mahkeme türü adı listesi taşıyan kayıtlara (ilk derece
 * Yargıtay REST) uygulanır, listesiz kayıtlar elenir ve eşleşmeyen adlar için geçerli adlar notla bildirilir. Plan sırası: manifestteki kaynak
 * sırası; Yargıtay'da kaynağın tamamı, mahkeme türü listeli kayıttan önce gelir.
 *
 * Uyarılar (`filtre_yok_sayildi`, hepsi sessiz değil): (1) `bedesten_turler` ile birlikte verilen diğer süzgeçler; (2) kaynağın açıkça istenen
 * `alan`ı uygulayamaması (`alanAyrilamayanlar`; alan hiç verilmediyse ya da kapı sonuçtan süzüyorsa sorulmaz); (3) `metin` bir adaptörün sorgu sınırlarını aşıyorsa (Yargıtay)
 * o kaynağın parçaları plandan düşer. Planlanan parçaların HEPSİ metin sınırında düşecekse bu bir kaynak sorunu değil girdi hatasıdır:
 * `GirdiHatasi`. Aranacak harf/rakam taşımayan ya da yalnız dışlama yazan `metin` de (plandan bağımsız) `GirdiHatasi`dır.
 */
export function yonlendirmeDetayi(g: KararAraGirdisi, m: FederasyonManifestleri): Yonlendirme {
  if (g.metin !== undefined) aramaIfadesi(g.metin, { kip: "zorunlu" }); // yalnız denetim: plan boşsa da hata girdinindir
  const daire = g.daire === undefined ? null : daireCoz(g.daire);
  /** `alan` verilmediyse daire adının gösterdiği alan: yüksek yargıda yalnız o aranır (`6. Daire` yalnız Danıştay'a sorulur), alt düzeylerde alanı daraltmaz. */
  const daireAlani = g.alan === undefined ? daire?.alan : undefined;
  const duzeyler = aranacakDuzeyler(g, daire !== null);
  const arsivGirdisi: KararAraGirdisi = {
    ...g,
    mahkeme_duzeyi: [...duzeyler],
    ...(g.metin === undefined ? {} : { metin: dislananlarsiz(g.metin) }),
    ...(daire === null ? {} : { daire: daire.ad }),
    ...(daireAlani === undefined ? {} : { alan: [daireAlani] }),
  };
  const uyarilar: string[] = [];
  const notlar: string[] = [];
  const plan: PlanOgesi[] = [];
  const darIfadeler: number[] = [];
  const metinAsanlar: string[] = [];
  const tekSayfalilar: string[] = [];
  let planlanan = 0;
  const tumKaynaklar = Object.entries(m.kaynaklar).filter(([kimlik]) => Object.hasOwn(ESLEYICILER, kimlik));
  const kaynaklar = tumKaynaklar.filter(([, man]) => man.durum === "aktif");
  const pasifler = tumKaynaklar.filter(([, man]) => man.durum !== "aktif");
  /** Parça başına etiket (kaynak kimliği → plan sırasıyla): AYM'de dava tipi, etiketsiz parçalarda `parca<n>`. */
  const parcaEtiketleri = new Map<string, string[]>();
  const uyariEkle = (u: string) => {
    if (!uyarilar.includes(u)) uyarilar.push(u);
  };
  const ekle = (kimlik: string, eslemeler: Esleme[]) => {
    const esleyici = ESLEYICILER[kimlik]!;
    for (const e of eslemeler) {
      planlanan++;
      if (g.metin !== undefined && esleyici.metinUygun?.(g.metin) === false) {
        if (!metinAsanlar.includes(kimlik)) metinAsanlar.push(kimlik);
        continue;
      }
      if (esleyici.tekSayfa === true && (g.sayfa ?? VARSAYILAN_SAYFA) > 1) {
        tekSayfalilar.push(kimlik);
        continue;
      }
      if (e.darIfade === true) darIfadeler.push(plan.length);
      plan.push({ kaynak: kimlik, islem: "ara", parametreler: e.parametreler, ...(e.konu === undefined ? {} : { konu: e.konu }) });
      const etiketler = parcaEtiketleri.get(kimlik) ?? [];
      etiketler.push(e.etiket ?? `parca${etiketler.length + 1}`);
      parcaEtiketleri.set(kimlik, etiketler);
      for (const not of e.notlar ?? []) if (!notlar.includes(not)) notlar.push(not);
      if (e.yokSayilan.length > 0) {
        uyariEkle("filtre_yok_sayildi");
        notlar.push(`yok_sayilan_filtre: ${kimlik}${e.etiket === undefined ? "" : `.${e.etiket}`}: ${e.yokSayilan.join(", ")}`);
      }
    }
  };
  /** Metin sınırını aşan kaynaklar için uyarı/not ya da (hepsi düştüyse) `GirdiHatasi`. */
  const metinSiniriniDenetle = () => {
    if (metinAsanlar.length === 0) return;
    const ozet = (kimlik: string) => `${kimlik} sınırlarını aşıyor (${ESLEYICILER[kimlik]!.metinSiniri ?? "kaynak sınırları"})`;
    if (plan.length === 0 && planlanan > 0) throw new GirdiHatasi([`metin: ${metinAsanlar.map(ozet).join("; ")}`]);
    uyariEkle("filtre_yok_sayildi");
    for (const kimlik of metinAsanlar) notlar.push(`yok_sayilan_filtre: metin ${ozet(kimlik)}: bu kaynak sorgulanmadı`);
  };

  /** Yalnız ilk sayfası istenebilen kaynaktan sonraki sayfa istendi: not ya da (başka arama kalmadıysa) `GirdiHatasi`. */
  const tekSayfalilariDenetle = () => {
    if (tekSayfalilar.length === 0) return;
    if (plan.length === 0) throw new GirdiHatasi([`sayfa: ${tekSayfalilar.join(", ")} yalnız ilk sayfayı verir; sayfa yazmayın, sonucu sözcük ekleyerek ya da esas_no ile daraltın`]);
    notlar.push(`${tekSayfalilar.join(", ")}: yalnız ilk sayfa istenebilir, bu sayfada sorgulanmadı`);
  };

  /** Plan kesinleşince: istekle kesişen pasif kaynaklar için TEK `kapsam_disi` notu (R3 M-4; Yargıtay'ınki ayrı olabilir) ve çok parçalı kaynaklar için `kaynaklar_durumu` notu (R3 M-3). */
  const planNotlari = (pasifKalanlar: readonly (readonly [string, FederasyonManifesti])[], sorulanKapsam: (k: KapsamKaydi) => boolean = () => true) => {
    // Yargıtay'ın kararları Bedesten'de de vardır: orada arandıysa «sorgulanmadı» sözü Yargıtay'ın hiç aranmadığı sanılmasın diye yazılmaz. Sitenin ilk derece kararları da istendiyse genel söz kalır.
    const bedestende = (kimlik: string, man: FederasyonManifesti): boolean =>
      kimlik === "yargitay" &&
      plan.some((p) => p.kaynak === "bedesten" && (p.parametreler["turler"] as readonly string[] | undefined)?.includes("YARGITAYKARARI") === true) &&
      man.kapsam.filter(sorulanKapsam).every((k) => k.mahkeme_duzeyi === "yuksek_yargi");
    const kesisenPasifler = pasifKalanlar.filter(([kimlik, man]) => !bedestende(kimlik, man));
    if (kesisenPasifler.length > 0) {
      notlar.push(`kapsam_disi: ${kesisenPasifler.map(([kimlik, man]) => `${kimlik} (${man.durum})`).join(", ")}: kaynak aktif olmadığı için sorgulanmadı`);
    }
    for (const [kimlik, man] of pasifKalanlar) if (bedestende(kimlik, man)) notlar.push(`kapsam_disi: ${kimlik} (${man.durum}): ${YARGITAY_SITESI_NOTU}; Yargıtay kararları Bedesten'de arandı`);
    for (const [kimlik, etiketler] of parcaEtiketleri) {
      if (etiketler.length > 1) notlar.push(`kaynaklar_durumu: ${kimlik} ${etiketler.length} girdi taşır (plan sırasıyla: ${etiketler.join(", ")})`);
    }
  };

  /** Parça tanınan dairenin türünü (manifestte o alanın yüksek yargı kaydı) aramıyorsa ya da ad tanınmadıysa daire o parçada bulunamaz; adın kaynaktaki yazımı ölçülmediyse de bulunamayabilir. */
  const daireBelirsizMi = (p: PlanOgesi): boolean => {
    if (p.parametreler["birim_adi"] === undefined) return false;
    if (daire?.olculmedi === true) return true;
    const aranan = p.parametreler["turler"] as readonly string[];
    return !m.kaynaklar[p.kaynak]!.kapsam.some((k) => k.mahkeme_duzeyi === "yuksek_yargi" && k.alan === daire?.alan && k.bedesten_tur?.some((t) => aranan.includes(t)));
  };
  const daireBelirsizleriBul = (): number[] => plan.flatMap((p, i) => (daireBelirsizMi(p) ? [i] : []));

  if (g.bedesten_turler !== undefined) {
    const yok = [g.mahkeme_duzeyi !== undefined ? "mahkeme_duzeyi" : null, g.alan !== undefined ? "alan" : null, g.mahkeme_turu !== undefined ? "mahkeme_turu" : null].filter((x) => x !== null);
    if (yok.length > 0) {
      uyariEkle("filtre_yok_sayildi");
      notlar.push(`yok_sayilan_filtre: ${yok.join(", ")} (bedesten_turler verildi: yalnız Bedesten, yalnız bu türlerle sorgulanır)`);
    }
    for (const [kimlik] of kaynaklar) ekle(kimlik, ESLEYICILER[kimlik]!.turlerle?.(g, g.bedesten_turler) ?? []);
    metinSiniriniDenetle();
    planNotlari(pasifler.filter(([kimlik]) => ESLEYICILER[kimlik]!.turlerle !== undefined)); // `bedesten_turler` yalnız Bedesten'i hedefler
    const kapsamNotu = plan.length === 0 ? "kamuya_acik_kaynak_yok" : null;
    return { plan, uyarilar, notlar, kapsamNotu, darIfadeler, daireBelirsizler: daireBelirsizleriBul(), alanSuzgeci: null, varsayilanKapsam: null, arsivGirdisi };
  }

  const alanlar = g.alan ?? VARSAYILAN_ALANLAR;
  const uyar = (k: KapsamKaydi): boolean =>
    k.mahkeme_duzeyi !== null &&
    (duzeyler as readonly string[]).includes(k.mahkeme_duzeyi) &&
    (alansizMi(k.mahkeme_duzeyi) || (k.mahkeme_duzeyi === "yuksek_yargi" && daireAlani !== undefined ? k.alan === daireAlani : alanlar.includes(k.alan)));

  /** `mahkeme_turu` daraltmasından ÖNCE eşleşen bütün kayıtlar (eşleşmeyen ad bildirimi için geçerli adların kaynağı). */
  const daraltmaOncesi: KapsamKaydi[] = [];
  /** `mahkeme_turu`na uyan kayıtlar: alan yazılmamış olsa da istenen alanı mahkeme türünün adı söyler. */
  const turKayitlari: KapsamKaydi[] = [];
  const alanSuzulemeyen = new Map<string, string[]>();
  for (const [kimlik, manifest] of kaynaklar) {
    const uyanlar = manifest.kapsam.filter(uyar);
    daraltmaOncesi.push(...uyanlar);
    const ciftler = uyanlar.flatMap((k) => {
      const d = daralt(k, g.mahkeme_turu);
      return d === null ? [] : [{ asil: k, dar: d }];
    });
    if (ciftler.length === 0) continue;
    if (g.mahkeme_turu !== undefined) turKayitlari.push(...ciftler.map((c) => c.asil));
    ekle(kimlik, ESLEYICILER[kimlik]!.planla(g, ciftler.map((c) => c.dar)));
    if (g.alan !== undefined && ESLEYICILER[kimlik]!.alanSonuctanSuzulur !== true) {
      const ayrilamayan = alanAyrilamayanlar(manifest.kapsam, ciftler.map((c) => c.asil), alanlar);
      if (ayrilamayan.length > 0) alanSuzulemeyen.set(kimlik, ayrilamayan);
    }
  }
  metinSiniriniDenetle();
  tekSayfalilariDenetle();
  for (const [kimlik, ayrilamayan] of alanSuzulemeyen) {
    if (!plan.some((p) => p.kaynak === kimlik)) continue; // metin sınırı yüzünden hiç sorgulanmayan kaynak için ayrıca uyarı gerekmez
    uyariEkle("filtre_yok_sayildi");
    notlar.push(`yok_sayilan_filtre: ${kimlik}: alan (kaynak alan süzgecini uygulayamaz; ${ayrilamayan.join(", ")} kararları da dönebilir)`);
  }
  if (g.mahkeme_turu !== undefined) {
    notlar.push("mahkeme_turu süzgeci yalnız mahkeme türü adı listesi olan kaynaklarda uygulanır; diğer kaynaklar sorgulanmadı");
    // Eşleşmeyen ad varsa tek not geçerli adları listeler: önce eşleşen kayıtların adları, onlarda hiç ad yoksa tüm kaynakların kayıtlarındaki adlar.
    // Kullanıcının girdisi nota geri yansıtılmaz (yalnız manifestteki adlar yazılır).
    const adlari = (kayitlar: readonly KapsamKaydi[]) => benzersiz(kayitlar.flatMap((k) => k.mahkeme_turu_adlari ?? []));
    const eslesenAdlar = adlari(daraltmaOncesi);
    if (g.mahkeme_turu.some((istenen) => !eslesenAdlar.some((ad) => slug(ad) === slug(istenen)))) {
      const gecerliAdlar = eslesenAdlar.length > 0 ? eslesenAdlar : adlari(kaynaklar.flatMap(([, man]) => man.kapsam));
      notlar.push(`mahkeme_turu eşleşmedi; geçerli adlar: ${gecerliAdlar.length > 0 ? gecerliAdlar.join(", ") : "(manifestte mahkeme türü adı yok)"}`);
    }
  }

  // Bir (düzey × alan) çifti hiçbir manifestin kapsamında yoksa, ya da ilk derece ceza/idare ise kapsam tam değildir. Bu, ajan o alanı yazdıysa ya da `mahkeme_turu` adıyla istediyse boşluktur; istemediyse ancak düzeyin hiçbir alanı yoksa.
  const tamKapsanir = (duzey: string, alan: string): boolean =>
    !(duzey === "ilk_derece" && ILK_DERECE_KAPALI_ALANLAR.includes(alan)) &&
    kaynaklar.some(([, man]) => man.kapsam.some((k) => k.mahkeme_duzeyi === duzey && (alansizMi(duzey) || k.alan === alan)));
  const eksikAlanlar = (duzey: string): string[] => alanlar.filter((a) => !tamKapsanir(duzey, a));
  const eksikler = benzersiz([
    ...duzeyler.flatMap((d) => {
      const eksik = eksikAlanlar(d); // `ALANSIZ_DUZEYLER`de ya boş ya da hepsi
      if (g.alan !== undefined && !alansizMi(d)) return eksik.map((a) => `${d} × ${a}`);
      return eksik.length === alanlar.length ? [d] : [];
    }),
    ...turKayitlari.filter((k) => !tamKapsanir(k.mahkeme_duzeyi!, k.alan)).map((k) => `${k.mahkeme_duzeyi} × ${k.alan}`),
  ]);
  planNotlari(pasifler.filter(([, man]) => man.kapsam.some(uyar)), uyar);
  // Bir şey arandıysa `kamuya_acik_kaynak_yok` "hiç kaynak yok" gibi okunmasın: neyin eksik olduğu yazılır.
  if (plan.length > 0 && eksikler.length > 0) notlar.push(`kapsam_boslugu: kamuya açık kaynak yok ya da eksik: ${eksikler.join(", ")}; istenen öbür düzey ve alanlar arandı`);
  // Alan yazılmadıysa düzeyin bir bölümünün eksikliği yalnız bilgidir. `mahkeme_turu` verildiyse ya da düzeyi `daire` belirlediyse düşmez: istenen alanı onlar söyler.
  if (plan.length > 0 && g.alan === undefined && g.mahkeme_turu === undefined && (g.mahkeme_duzeyi !== undefined || g.daire === undefined)) {
    const kismi = duzeyler.filter((d) => !eksikler.includes(d) && eksikAlanlar(d).length > 0);
    if (kismi.length > 0) notlar.push(`kapsam_bilgisi: kamuya açık kaynağı yok ya da eksik alanlar: ${kismi.map((d) => `${d} (${eksikAlanlar(d).join(", ")})`).join(", ")}; sonuçlar bu alanları tam kapsamaz`);
  }
  return {
    plan,
    uyarilar,
    notlar,
    kapsamNotu: plan.length === 0 || eksikler.length > 0 ? "kamuya_acik_kaynak_yok" : null,
    darIfadeler,
    daireBelirsizler: daireBelirsizleriBul(),
    alanSuzgeci: daireAlani === undefined ? (g.alan ?? null) : [daireAlani],
    varsayilanKapsam: g.mahkeme_duzeyi === undefined && g.mahkeme_turu === undefined && g.daire === undefined ? ARANMAYAN_DUZEYLER.filter((d) => alanlar.some((a) => tamKapsanir(d, a))) : null,
    arsivGirdisi,
  };
}

/** Yalnız çağrı planı (`yonlendirmeDetayi`nin `plan` alanı). `m` üretilen `Manifestler` olabilir. */
export function yonlendir(g: KararAraGirdisi, m: FederasyonManifestleri): PlanOgesi[] {
  return yonlendirmeDetayi(g, m).plan;
}

// --- çağrı çalıştırma ---------------------------------------------------------------------------------------------------------

export type Butce = {
  /** Bütçenin bittiği an (epoch ms, `saat.simdi()` ölçeğinde). */
  bitis: number;
  /** Zamanlayıcı ateşlendi mi? Gerçek zamanlayıcı `Date.now()` bitiş anına ulaşmadan ~1 ms önce çalabilir: saatle birlikte bakılır (`butceBitti`). */
  readonly bitti: boolean;
  /** Süre dolunca `ZAMAN_ASIMI` ile çözülür; `birak()`tan sonra HİÇ çözülmez. */
  doldu: Promise<typeof ZAMAN_ASIMI>;
  /** Çağrı bitti: bekleyen zamanlayıcıyı iptal eder. İdempotenttir. */
  birak(): void;
};

/**
 * Çağrı başında bir kez kurulur: tek zamanlayıcı bütün parçalara yeter (parça başına zamanlayıcı sızdırılmaz); çağrı bitince `birak()` ile iptal edilir.
 * Task 15: araçlar (zincirli `mevzuat_getir`, ardışık `resmi_gazete_ara`) bütçeyi kendileri kurar ve `parcalariCalistir`/`tekCagri`ya verir. `ctx.sonAn` varsa bütçe onu aşmaz.
 */
export function yeniButce(ctx: FederasyonBaglami): Butce {
  const saat = saatAl(ctx);
  const simdi = saat.simdi();
  const bitis = Math.min(simdi + ARAC_BUTCESI_MS, ctx.sonAn ?? Infinity);
  const iptal = new AbortController();
  let bitti = false;
  const doldu = saat.bekle(Math.max(0, bitis - simdi), iptal.signal).then((): Promise<typeof ZAMAN_ASIMI> => {
    if (iptal.signal.aborted) return new Promise<never>(() => undefined);
    bitti = true;
    return Promise.resolve(ZAMAN_ASIMI);
  });
  return {
    bitis,
    get bitti() {
      return bitti;
    },
    doldu,
    birak: () => iptal.abort(),
  };
}

/** Bütçe dolduktan sonra bekçiye yeni RPC gönderilmez (`cagir` ya da `durum`). */
const butceBitti = (ctx: FederasyonBaglami, butce: Butce): boolean => butce.bitti || saatAl(ctx).simdi() >= butce.bitis;

function varsayilanBekci(env: FederasyonBaglami["env"], kova: string): BekciUcu {
  const alan = env.BEKCI;
  if (alan === undefined) throw new Error("BEKCI bağlaması yok");
  const stub = alan.get(alan.idFromName(kova));
  return {
    cagir: (istek) => stub.cagir(istek) as unknown as Promise<CagriSonucu>,
    durum: () => stub.durum() as unknown as Promise<BekciDurumu>,
  };
}
/** Kovanın bekçisi: `ctx.bekci` dikişi varsa o, yoksa `env.BEKCI` (Task 17 `kaynak_saglik` da aynı yolu kullanır). */
export const bekciUcu = (ctx: FederasyonBaglami, kova: string): BekciUcu => (ctx.bekci ?? ((k) => varsayilanBekci(ctx.env, k)))(kova);

const BEKCI_RPC_HATASI: CagriSonucu = { tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "bekci_rpc" };

/** `stub.cagir` reddedilirse (DO sıfırlandı/aşırı yük) ya da biçimsiz yanıt verirse bile istisna fırlatmaz (Task 17 `kanaryaCalistir` de bunu kullanır). */
export async function bekciCagir(ctx: FederasyonBaglami, kova: string, istek: CagriIstegi): Promise<CagriSonucu> {
  try {
    const sonuc: unknown = await bekciUcu(ctx, kova).cagir(istek);
    if (typeof sonuc !== "object" || sonuc === null) return BEKCI_RPC_HATASI;
    const s = sonuc as { tamam?: unknown; sebep?: unknown; ayrinti?: unknown; retryAfterSn?: unknown; kanaryaSirasi?: unknown };
    if (s.tamam === true) return sonuc as CagriSonucu;
    if (s.tamam === false && sebepGecerliMi(s.sebep)) {
      // `retryAfterSn` (yalnız kanarya sonucunda gelir; N-3) geçerli bir süreyse korunur, aksi halde ayıklanır.
      const retry = typeof s.retryAfterSn === "number" && Number.isFinite(s.retryAfterSn) && s.retryAfterSn >= 0 ? { retryAfterSn: s.retryAfterSn } : {};
      const sira = s.kanaryaSirasi === null || Number.isInteger(s.kanaryaSirasi) ? { kanaryaSirasi: s.kanaryaSirasi as number | null } : {};
      return typeof s.ayrinti === "string" ? { tamam: false, sebep: s.sebep, ayrinti: s.ayrinti, ...retry, ...sira } : { tamam: false, sebep: s.sebep, ...retry, ...sira };
    }
    return { tamam: false, sebep: "ayristirma", ayrinti: "bekci_cevap_semasi" };
  } catch {
    return BEKCI_RPC_HATASI;
  }
}

/** `alinma`: yanıt önbellekten geldiyse kaynaktan alındığı an (ms); canlı yanıtta yoktur. */
export type TekSonuc =
  | { tamam: true; islem: "ara"; veri: AramaSonucu; alinma?: number }
  | { tamam: true; islem: "getir"; veri: Belge; alinma?: number }
  | { tamam: false; sebep: Sebep; ayrinti?: string };

/**
 * `Belge` döndüren işlemler (işçi sözleşmesindeki `Belge` biçimli dönüşler): karar metni (`getir`), mevzuat madde/metin/gerekçe, mevzuat.gov.tr `metin` ve
 * Resmî Gazete `kalem_getir` (Task 15). Diğer her işlem `AramaSonucu` döner (`ara`, `mevzuat_ara`, `madde_agaci`, `fihrist` …).
 */
const BELGE_ISLEMLERI: ReadonlySet<string> = new Set(["getir", "madde_getir", "mevzuat_metni", "gerekce_getir", "metin", "kalem_getir"]);

const hata = (sebep: Sebep, ayrinti?: string): { tamam: false; sebep: Sebep; ayrinti?: string } =>
  ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti };

/** İşçinin `sonuc` gövdesini işlemin dönüş tipine göre doğrular (Task 14). Resmî veride `getir` belge yerine ögenin künyesini verebilir (metni yok): tek ögeli liste olarak döner, `islem: "ara"`. */
function veriyiDogrula(islem: string, sonuc: CagriSonucu): TekSonuc {
  if (!sonuc.tamam) return hata(sonuc.sebep, sonuc.ayrinti);
  if (BELGE_ISLEMLERI.has(islem)) {
    const belge = Belge.safeParse(sonuc.veri);
    if (!belge.success) {
      const kunye = islem === "getir" ? AramaSonucu.safeParse(sonuc.veri).data : undefined;
      return kunye?.ogeler.length === 1 && kunye.ogeler[0]!.tip === "resmi_veri" ? { tamam: true, islem: "ara", veri: kunye } : hata("ayristirma", "isci_sonuc_semasi");
    }
    if (belge.data.metin.trim() === "") return hata("ayristirma", "bos_metin");
    return { tamam: true, islem: "getir", veri: belge.data };
  }
  const arama = AramaSonucu.safeParse(sonuc.veri);
  return arama.success ? { tamam: true, islem: "ara", veri: arama.data } : hata("ayristirma", "isci_sonuc_semasi");
}

/**
 * Önbellekteki yanıt, canlı yanıtla aynı doğrulamadan geçmiş olarak; yoksa ya da saklanabilir bir yanıt değilse `null`. KV en çok `YANIT_OKUMA_MS` beklenir; hata verdi ya da yanıtlamadıysa bu istekte bir daha sorulmaz
 * (yavaş KV, çok atıflı çağrının süresini bitirmesin).
 */
async function saklananYanit(ctx: FederasyonBaglami, butce: Butce, onbellek: YanitOnbellegi, kaynak: string, islem: string, ozet: string): Promise<Extract<TekSonuc, { tamam: true }> | null> {
  if (onbellek.istek.kvKapali || butceBitti(ctx, butce)) return null;
  const saat = saatAl(ctx);
  const iptal = new AbortController();
  try {
    const saklanan = await Promise.race([yanitOku(ctx.env, ozet, saat.simdi()), saat.bekle(YANIT_OKUMA_MS, iptal.signal).then((): typeof ZAMAN_ASIMI => ZAMAN_ASIMI), butce.doldu]);
    if (saklanan === ZAMAN_ASIMI) throw new Error("kv_zaman_asimi");
    if (saklanan === null) return null;
    const sonuc = veriyiDogrula(islem, { tamam: true, veri: saklanan.veri });
    return sonuc.tamam && saklanabilirMi(kaynak, islem, sonuc.veri, veriKaynagiMi(ctx, kaynak)) ? { ...sonuc, alinma: saklanan.alinma } : null;
  } catch {
    onbellek.istek.kvKapali = true;
    sabitHataGunlugu("onbellek_hatasi");
    return null;
  } finally {
    iptal.abort(); // zamanlayıcı askıda kalmasın
  }
}

/** `kaynak/karar-suzgeci.ts`, `kaynak/tihek-karari.ts` ya da sözlükleri değişince artırılır: TBB'nin ve TİHEK'in eski süzülmüş yanıtı okunmaz (Uyuşmazlık'ınki saklanmaz). */
const KARAR_SUZGECI_SURUMU = 1;

/**
 * Yanıt önbelleğinin anahtarı. Üç kurumda yanıtı manifestteki `genel_adaptor` ayarı da belirler (kalıplar, izinli başlıklar, metnin verilip verilmediği): ayar da özete girer, değişince eski yanıt okunmaz. Öbür
 * kaynaklarda bekçinin tek uçuş anahtarıyla aynıdır. Resmî veri kaynağında `veri` bloğu da girer.
 */
const onbellekAnahtari = (ctx: FederasyonBaglami, kaynak: string, islem: string, govde: Record<string, unknown>): Promise<string> => {
  const veri = veriAyari(kaynak, ctx.manifestler);
  return cagriAnahtari(kaynak, islem, veri !== null ? { ayar: listeAyari(kaynak, ctx.manifestler), veri, govde } : listeKurumuMu(kaynak) ? { ayar: listeAyari(kaynak, ctx.manifestler), ...(kaynak === "tbb" || kaynak === "tihek" ? { suzgec: KARAR_SUZGECI_SURUMU } : {}), govde } : govde);
};
const veriKaynagiMi = (ctx: FederasyonBaglami, kaynak: string): boolean => veriAyari(kaynak, ctx.manifestler) !== null;

/** İsteğin önbellekteki yanıtı, yoksa `null`. Kaynağa gidilmez, bekçiye sorulmaz (`kunye_dogrula` işleme sırası). */
export async function onbellektekiYanit(ctx: FederasyonBaglami, butce: Butce, onbellek: YanitOnbellegi, { kaynak, islem, parametreler }: PlanOgesi): Promise<TekSonuc | null> {
  return saklananYanit(ctx, butce, onbellek, kaynak, islem, await onbellekAnahtari(ctx, kaynak, islem, parametreler));
}

/** İsteğin bu çağrıda daha önce alınmış yanıtı, yoksa `null` (`FederasyonBaglami.eldeki`). */
export async function eldekiYanit(ctx: FederasyonBaglami, { kaynak, islem, parametreler }: PlanOgesi): Promise<TekSonuc | null> {
  const yanit = ctx.eldeki?.(await cagriAnahtari(kaynak, islem, parametreler));
  return yanit === undefined ? null : veriyiDogrula(islem, yanit);
}

const kanaryaBozukMu = (durum: BekciDurumu, kaynak: string): boolean => durum.son_kanarya?.[kaynak]?.durum === "bozuk";

/**
 * Tek kaynak çağrısı: manifest kapısı, 50 sn bütçesi, doğrulama ve günlük. Asla istisna fırlatmaz. `ctx.yanitOnbellegi` varsa aynı gün okunmuş mevzuat önbellekten gelir: kovaya hiç gidilmez (jeton ve aralık harcanmaz).
 * Canlı yanıt sağlıklıysa arka planda saklanır; kaynağın kanaryası bozuksa, kaynak az önce engellediyse (dolu yanıt da eksik olabilir) ya da durumu okunamıyorsa saklanmaz.
 * Metni manifestte kapalı kaynağın (`metin: yok`) `getir`i önbelleğe bakılmadan geri çevrilir: kapanmadan önce okunan metin de dönmez.
 * `baslamaSiniriMs`: istek bekçide bundan geç başlayacaksa hiç gönderilmez (`CagriIstegi.baslama_siniri_ms`); verilmezse bekçiye de yazılmaz.
 */
export async function tekCagri(ctx: FederasyonBaglami, butce: Butce, kaynak: string, islem: string, govde: Record<string, unknown>, baslamaSiniriMs?: number): Promise<TekSonuc> {
  const manifest = Object.hasOwn(ctx.manifestler.kaynaklar, kaynak) ? ctx.manifestler.kaynaklar[kaynak] : undefined;
  if (manifest === undefined) return hata("kaynak_aktif_degil", "manifest_yok");
  if (manifest.durum !== "aktif") return hata("kaynak_aktif_degil", `durum_${manifest.durum}`);
  if (islem === "getir" && manifest.metin === "yok") return hata("ayristirma", "metin_verilmiyor");
  const { kova } = manifest;
  const onbellek = ctx.yanitOnbellegi;
  if (onbellek === undefined) return canliCagri(ctx, butce, kova, kaynak, islem, govde, baslamaSiniriMs);

  const ozet = await onbellekAnahtari(ctx, kaynak, islem, govde);
  const onceki = onbellek.oku ? undefined : onbellek.istek.canli.get(ozet);
  if (onceki !== undefined) return onceki;
  const saklanir = saklananIstekMi(kaynak, islem, govde, veriKaynagiMi(ctx, kaynak));
  const saat = saatAl(ctx);
  const baslangic = saat.simdi();
  const saklanan = saklanir && onbellek.oku ? await saklananYanit(ctx, butce, onbellek, kaynak, islem, ozet) : null;
  if (saklanan !== null) {
    onbellek.enEski = Math.min(onbellek.enEski ?? Infinity, saklanan.alinma!);
    gunluk({ zaman: istanbulZamani(saat.simdi()), kova, kaynak, islem, olay: "parca", sure_ms: Math.max(0, saat.simdi() - baslangic), onbellek: true });
    return saklanan;
  }
  const sonuc = await canliCagri(ctx, butce, kova, kaynak, islem, govde, baslamaSiniriMs);
  const alinma = saat.simdi();
  onbellek.istek.canli.set(ozet, sonuc);
  if (saklanir && sonuc.tamam && saklanabilirMi(kaynak, islem, sonuc.veri, veriKaynagiMi(ctx, kaynak))) {
    const sakla = async (): Promise<void> => {
      const durum = await bekciUcu(ctx, kova).durum();
      if (!kanaryaBozukMu(durum, kaynak) && !engelYakin(durum.son_engel_zamani, alinma)) await yanitYaz(ctx.env, ozet, sonuc.veri, alinma);
    };
    await arkaPlanda(ctx, sakla, "onbellek_hatasi");
  }
  return sonuc;
}

/** Kararların ve kanunların arşivi bu kaynağın yedeğidir: az önce yanıt vermediyse isteği kısa beklenir (`bekci.ts` "Kısa bekleyiş"). */
export const ARSIV_YEDEKLI = "bedesten";
/** Canlı yanıt vermeyince arşive düşen işlemler. Karar metnine arşivde önce bakılır, gerekçe orada yoktur: ikisinin yedeği kalmamıştır, sonuna dek beklenir. */
const YEDEKLI_ISLEMLER: ReadonlySet<string> = new Set(["ara", "mevzuat_ara", "mevzuat_metni", "madde_agaci"]);
export const arsivYedekliMi = ({ kaynak, islem }: { kaynak: string; islem: string }): boolean => kaynak === ARSIV_YEDEKLI && YEDEKLI_ISLEMLER.has(islem);

/** Kaynağa (bekçiye) giden çağrı. */
async function canliCagri(ctx: FederasyonBaglami, butce: Butce, kova: string, kaynak: string, islem: string, govde: Record<string, unknown>, baslamaSiniriMs?: number): Promise<TekSonuc> {
  const saat = saatAl(ctx);
  const baslangic = saat.simdi();
  const calistir = async (): Promise<CagriSonucu | typeof ZAMAN_ASIMI> => {
    try {
      const anahtar = await cagriAnahtari(kaynak, islem, govde);
      if (butceBitti(ctx, butce)) return ZAMAN_ASIMI; // özet beklenirken bütçe bitti: gönderme
      return await bekciCagir(ctx, kova, { kaynak, islem, govde, anahtar, ...(baslamaSiniriMs === undefined ? {} : { baslama_siniri_ms: baslamaSiniriMs }), ...(arsivYedekliMi({ kaynak, islem }) && arsivAl(ctx) !== null ? { arsiv_yedekli: true } : {}) });
    } catch {
      return BEKCI_RPC_HATASI;
    }
  };
  const ham = butceBitti(ctx, butce) ? ZAMAN_ASIMI : await Promise.race([calistir(), butce.doldu]);
  const sonuc = ham === ZAMAN_ASIMI ? hata("zaman_asimi", "arac_butcesi") : veriyiDogrula(islem, ham);
  gunluk({
    zaman: istanbulZamani(saat.simdi()),
    kova,
    kaynak,
    islem,
    olay: "parca",
    sure_ms: Math.max(0, saat.simdi() - baslangic),
    ...(sonuc.tamam ? {} : { sebep: sonuc.sebep }),
  });
  return sonuc;
}

/** Kovanın bekçi durumu; bütçe dolduysa, RPC reddedildiyse ya da yanıt biçimsizse `null` (Task 17 `kaynak_saglik` de bunu kullanır). */
export async function durumAl(ctx: FederasyonBaglami, butce: Butce, kova: string): Promise<BekciDurumu | null> {
  if (butceBitti(ctx, butce)) return null; // bütçe doldu: engel bilinmiyor (yeni engel varsayılmaz), RPC gönderilmez
  try {
    const ham = await Promise.race([bekciUcu(ctx, kova).durum(), butce.doldu]);
    return ham === ZAMAN_ASIMI || typeof ham !== "object" || ham === null ? null : ham;
  } catch {
    return null; // durum okunamadı: engel bilinmiyor (yeni engel varsayılmaz)
  }
}

export type ParcaSonuclari = {
  parcalar: KaynakSonucu[];
  /** KAYNAK kimliği → o kaynağın kovasında devrenin en son açıldığı an (`BekciDurumu.son_engel_zamani`); bilinmiyorsa anahtar yoktur. */
  engeller: Record<string, string | undefined>;
  /** Kanaryası `bozuk` olan kaynaklar. */
  bozukKanaryalar: Set<string>;
  /** KAYNAK kimliği → önbellekten gelen parçasının kaynaktan alındığı an (ms); önbellekten parça gelmediyse yoktur. */
  onbellekten?: Record<string, number>;
  /** Plan sırasıyla konu parçalarının (`PlanOgesi.konu`) arama yolu. */
  konuYollari?: readonly KonuYolu[];
};

/**
 * Konunun nasıl arandığı. `tam`: tam ifadenin kararları bir sayfayı dolduruyor, bütün sayfalar onundur. `ekli`: az olduğundan hepsi 1. sayfanın başındadır, sayfalar `ifade`nindir. `ayri`: tam ifade karar bulmadı,
 * sözcükler ayrı arandı. İkinci istek yapılamadıysa (`dusen`) `yarim`: 1. sayfada yalnız tam ifadenin kararları var, `yok`: gösterilecek karar yok. `hata`: ilk istek yapılamadı.
 */
type KonuYolu = {
  yol: "tam" | "ekli" | "ayri" | "yarim" | "yok" | "hata";
  konu: KonuAramasi;
  /** Bütün sözcükleri zorunlu tutan ifade. */
  hepsi: string;
  /** Sayfayı getiren (yapılamadıysa son yapılan) istek. */
  ifade: string;
  /** Tam ifadenin kaynaktaki sayısı ve bu sayfada gelen kararlarının kimlikleri. */
  toplam: number;
  tamlar: readonly string[];
  /** 1 tabanlı. */
  sayfa: number;
  /** Kaynağa sorulan parça. */
  p: PlanOgesi;
  dusen?: DusenParca;
};
type DusenParca = Extract<KaynakSonucu, { tamam: false }>;

const kararKimlikleri = (parca: KaynakSonucu): string[] => (parca.tamam ? parca.ogeler.flatMap((o) => (o.tip === "karar" ? [o.kimlik] : [])) : []);

/**
 * Konu araması: önce tam ifade, toplamı `boyut`tan azsa ikinci ve son istek (dosya başı «KONU»). Tam ifade karar bulduysa ikinci isteğin ilk ikilisi tırnaklıdır (yerel 20 bin kararda ek sonuçların konuya yakınlığı %14 → %32);
 * hiç bulmadıysa sözcükler ayrı aranır (ikili de bulamayabilir, sayfa boş kalırdı). Tam ifadenin 1. sayfadaki kararları sonraki sayfada bilinmez: orada yinelenebilir, not söyler.
 */
async function konuAra(p: PlanOgesi, konu: KonuAramasi, cagir: (parametreler: Record<string, unknown>) => Promise<KaynakSonucu>): Promise<{ parca: KaynakSonucu; yol: KonuYolu }> {
  const { sayfa, boyut } = p.parametreler as { sayfa: number; boyut: number };
  const hepsi = String(p.parametreler[konu.alan]);
  const tam = await cagir({ ...p.parametreler, [konu.alan]: konu.tam });
  const toplam = tam.tamam ? tam.toplam : 0;
  const tamlar = kararKimlikleri(tam);
  const sonuc = (yol: KonuYolu["yol"], parca: KaynakSonucu, ifade: string, dusen?: DusenParca) => ({
    parca,
    yol: { yol, konu, hepsi, ifade, toplam, tamlar, p, sayfa: sayfa + 1 - ESLEYICILER[p.kaynak]!.ilkSayfa, ...(dusen === undefined ? {} : { dusen }) },
  });
  if (!tam.tamam) return sonuc("hata", tam, konu.tam);
  if (toplam >= boyut) return sonuc("tam", tam, konu.tam);

  const ifade = toplam > 0 ? konu.ikili : hepsi;
  const genis = await cagir({ ...p.parametreler, [konu.alan]: ifade });
  if (!genis.tamam) return tam.ogeler.length > 0 ? sonuc("yarim", tam, konu.tam, genis) : sonuc("yok", genis, ifade, genis);
  const ogeler = [...tam.ogeler, ...genis.ogeler.filter((o) => o.tip !== "karar" || !tamlar.includes(o.kimlik))];
  return sonuc(toplam > 0 ? "ekli" : "ayri", { ...genis, ogeler, toplam: Math.max(toplam, genis.toplam), uyarilar: benzersiz([...tam.uyarilar, ...genis.uyarilar]) }, ifade);
}

/**
 * Konu aramalarının `sorgu_dili` ve `arama_yolu` notları. Yolları aynı olan parçalar tek notu paylaşır, ayrılanların notu parçanın adını taşır. `gosterilen`: süzgeçten sonra yanıtta kalan kararlar, sayı onlardan
 * hesaplanır. `suzgec`: metinden kurulan süzgeç; önerilen metin onsuz yazılırsa süzgeç yiter, öneri onu da söyler. `alanSuzgeci`: `Yonlendirme.alanSuzgeci`; başka sayfada kaç kararın elendiği bilinmez, o sayfanın
 * sayısı yazılmaz. `oner`: ortak sınır dolu değil; doluyken yeni istek önerilmez, ne zaman yineleneceğini ret notu söyler.
 */
function konuNotlari(yollar: readonly KonuYolu[], gosterilen: ReadonlySet<string>, suzgec: string | null, alanSuzgeci: readonly string[] | null, oner: boolean): string[] {
  const satirlar = yollar.map(({ yol, konu, hepsi, ifade, toplam, tamlar, sayfa, p, dusen }): { dil: string; aciklama: string | null } => {
    const tam = `(${konu.tam.slice(1)})`;
    const sayi = tamlar.filter((k) => gosterilen.has(k)).length;
    const oneri = (ne: string): string => (oner ? `. ${ne} için ${suzgec === null ? "" : `${suzgec}, `}metin: ${hepsi}` : "");
    const ayri = ifade === hepsi ? "" : oneri("Sözcükleri ayrı ayrı aramak");
    const ilkSayfadakiler = `${alanEleyebilir(p, alanSuzgeci) ? "kararlar" : `${toplam} karar`} 1. sayfada`;
    const yapilamadi = `sözcükleri ayrı arayan ikinci istek yapılamadı (${dusen?.sebep})`;
    const ekli =
      sayfa > 1
        ? `${ilkSayfadakiler}, bu sayfa giden ifadenin devamı; 1. sayfadaki kararlar yinelenebilir`
        : sayi > 0
          ? `${sayi} karar başta, ardından giden ifadenin bulduğu öbür kararlar`
          : "kararlar gösterilemedi (süzgeçle elendi ya da künyesi okunamadı), dönenler giden ifadenin bulduğu öbür kararlar";
    const aciklama = {
      tam: `tam ifade arandı; sonuçlar ve toplam yalnız onu taşıyan kararlar${ayri}`,
      ekli: `tam ifadeyi ${tam} taşıyan ${ekli}${ayri}`,
      ayri: `tam ifadeyle ${tam} karar bulunamadı, sözcükler ayrı ayrı arandı`,
      yarim: `yalnız tam ifadeyi ${tam} taşıyan ${sayi} karar döndü; ${yapilamadi}${oneri("Öbür kararları tek istekle aramak")}`,
      yok: `${toplam === 0 ? `tam ifadeyle ${tam} karar bulunamadı` : `tam ifadeyi ${tam} taşıyan ${ilkSayfadakiler}`}; ${yapilamadi}${oneri("Tek istekle denemek")}`,
      hata: null,
    }[yol];
    return { dil: ifade, aciklama };
  });
  const ortak = new Set(satirlar.map((s) => JSON.stringify(s))).size === 1;
  return satirlar.flatMap(({ dil, aciklama }, i) => {
    const { ad } = yollar[i]!.konu;
    return [ifadeNotu({ ifade: dil, degisti: true, dusen: 0 }, ad, !ortak)!, ...(aciklama === null ? [] : [`arama_yolu: ${ortak ? "" : `${ad}: `}${aciklama}`])];
  });
}

/**
 * Planı çalıştırır: her parça kendi kovasının bekçisine gider (aynı kovadakiler bekçide sıraya girer; farklı kovalar eşzamanlı), toplam
 * 50 sn bütçesi uygulanır, ardından çağrılan her kovanın `durum()` değeri okunup `son_engel_zamani` ve bozuk kanaryalar toplanır.
 * Aktif olmayan kaynak çağrılmaz: parçası `kaynak_aktif_degil`. Parça sırası plan sırasıdır.
 */
export async function parcalariCalistir(ctx: FederasyonBaglami, plan: readonly PlanOgesi[], butce?: Butce): Promise<ParcaSonuclari> {
  if (plan.length === 0) return { parcalar: [], engeller: {}, bozukKanaryalar: new Set() }; // boş plan: zamanlayıcı kurulmaz
  const kendi = butce === undefined ? yeniButce(ctx) : undefined;
  try {
    return await planiCalistir(ctx, plan, butce ?? kendi!);
  } finally {
    kendi?.birak();
  }
}

async function planiCalistir(ctx: FederasyonBaglami, plan: readonly PlanOgesi[], butce: Butce): Promise<ParcaSonuclari> {
  const onbellekten: Record<string, number> = {};
  const cagir = async (p: PlanOgesi, parametreler: Record<string, unknown>): Promise<KaynakSonucu> => {
    const r = await tekCagri(ctx, butce, p.kaynak, p.islem, parametreler);
    if (!r.tamam) return { kaynak: p.kaynak, tamam: false, sebep: r.sebep, ...(r.ayrinti === undefined ? {} : { ayrinti: r.ayrinti }) };
    if (r.islem !== "ara") return { kaynak: p.kaynak, tamam: false, sebep: "ayristirma", ayrinti: "islem_ara_degil" };
    if (r.alinma !== undefined) onbellekten[p.kaynak] = r.alinma;
    const { ogeler, toplam, uyarilar, guncelleme_tarihi, okunamayan_satir, okunamayan_adlar } = r.veri;
    return { kaynak: p.kaynak, tamam: true, ogeler, toplam, uyarilar, ...(guncelleme_tarihi == null ? {} : { guncelleme_tarihi }), ...(okunamayan_satir === undefined ? {} : { okunamayan_satir }), ...(okunamayan_adlar === undefined ? {} : { okunamayan_adlar }) };
  };
  const aranan = await Promise.all(
    plan.map(async (p): Promise<{ parca: KaynakSonucu; yol?: KonuYolu }> => (p.konu === undefined ? { parca: await cagir(p, p.parametreler) } : konuAra(p, p.konu, (parametreler) => cagir(p, parametreler)))),
  );
  const parcalar = aranan.map((a) => a.parca);
  const konuYollari = aranan.flatMap((a) => a.yol ?? []);

  const kovaDe = (kaynak: string): string | null => {
    const m = Object.hasOwn(ctx.manifestler.kaynaklar, kaynak) ? ctx.manifestler.kaynaklar[kaynak] : undefined;
    return m !== undefined && m.durum === "aktif" ? m.kova : null;
  };
  const kovalar = benzersiz(plan.flatMap((p) => kovaDe(p.kaynak) ?? []));
  const durumlar = new Map<string, BekciDurumu | null>(await Promise.all(kovalar.map(async (kova): Promise<[string, BekciDurumu | null]> => [kova, await durumAl(ctx, butce, kova)])));

  const engeller: Record<string, string | undefined> = {};
  const bozukKanaryalar = new Set<string>();
  for (const p of plan) {
    const kova = kovaDe(p.kaynak);
    const durum = kova === null ? null : (durumlar.get(kova) ?? null);
    if (durum === null) continue;
    if (typeof durum.son_engel_zamani === "string") engeller[p.kaynak] = durum.son_engel_zamani;
    if (kanaryaBozukMu(durum, p.kaynak)) bozukKanaryalar.add(p.kaynak);
  }
  return { parcalar, engeller, bozukKanaryalar, ...(Object.keys(onbellekten).length === 0 ? {} : { onbellekten }), ...(konuYollari.length === 0 ? {} : { konuYollari }) };
}

// --- federasyon araması ------------------------------------------------------------------------------------------------------------

/** Boş aramada ayrı not değildir, `bos_arama` söyler (`karsi-tez/arsiv-sonu.ts`). */
export const YARGITAY_SITESI_NOTU = "Yargıtay'ın kendi sitesi sorulmadı";
const DAR_SORGU_NOTU =
  'sorgu_dar_olabilir: canlı kaynakta sonuç çıkmadı, ama giden ifade yazdığınızdan farklı (sorgu_dili notu: sözcükler zorunlu tutuldu ya da yazımı değişti); bu «karar yok» demek değildir. 2–4 ayırt edici sözcükle ya da kısa bir "tam ifade" ile yeniden arayın';
/** `filtre_yok_sayildi` ile birlikte: arşive ve `DISLAMASIZ_KAYNAKLAR`a dışlanan terimler çıkarılmış metin gider (`dislananlarsiz`), bulduklarında o sözcük yine geçebilir. İlkini `mevzuat_ara` da kullanır. */
export const ARSIV_DISLAMA_NOTU = "arşiv kolu dışlamayı (-) uygulayamaz: arşivden gelen sonuçlarda dışlanan sözcük geçebilir";
const dislamaNotu = (kaynak: string): string => `${kaynak} dışlamayı (-) uygulayamaz: ${kaynak} sonuçlarında dışlanan sözcük geçebilir`;
const UYUSMAZLIK_ARANMADI_NOTU =
  "yok_sayilan_filtre: uyusmazlik: metin (site aramayı uygulamamış olabilir; bunlar son 20 karar. Ya da sözünüz hemen her kararda geçiyor). Kararın metnine bakmadan dayanmayın; ayırt edici söz ekleyin ya da esas_no ile arayın";
const UYUSMAZLIK_SITESI = "https://kararlar.uyusmazlik.gov.tr/";
/** Numara araması boş dönünce. Kapı numarayı baştaki sıfırı atarak gönderir (`uyusmazlik.ts: numaraOku`); sitenin sıfırla yazılmış numarayı öyle bulup bulmadığı denenmedi. */
const UYUSMAZLIK_SIFIR_NOTU =
  `uyusmazlik: site numarayı başında sıfırla yazmışsa (2021/077) arama onu bulamamış olabilir: kapı numarayı sıfırsız arar, sitenin bunu eşleştirdiği denenmedi. Emin olmak için sitenin kendi aramasından bakın: ${UYUSMAZLIK_SITESI}`;
/** Numara araması `istemci_tarafi_suzme` taşıyorsa: numara bulunsa da bulunmasa da görülmeyen satır kalmıştır. */
const UYUSMAZLIK_SAYFA_NOTU =
  "uyusmazlik: numara araması sayfayı doldurdu (20 satır) ya da site aramayı uygulamadı; sonraki sayfaya bakılmadı: bu numarayı taşıyan başka karar olabilir. Emin olmak için sitenin kendi aramasından bakın: https://kararlar.uyusmazlik.gov.tr/";
const uyusmazlikNumarasi = (no: string | undefined): string | null => {
  const n = numaraAyir(no);
  return n === null ? null : `${n.yil}-${n.sira}`;
};
/** Arama iki istektir ve site yavaştır (ölçüldü: 12–26 sn, kimi gün daha uzun; aramanın süre sınırı `uyusmazlik.ts`tedir). Kendiliğinden yinelenmez, ne yapılacağı yazılır. */
const uyusmazlikYavasNotu = (g: KararAraGirdisi, hal: UyusmazlikHali): string => {
  // Numarayla aramada daraltacak söz yoktur; metin kapalıyken «aramadan açma» da yavaş form aramasıdır (`uyusmazlikKunyesi`).
  const daralt = g.esas_no === undefined && g.karar_no === undefined ? " (daha dar bir sözle)" : "";
  const ac = hal === "yalniz_kunye" ? "" : ` Esas numarası belliyse aramadan açın: karar_getir, kimlik: "uyusmazlik:${uyusmazlikNumarasi(g.esas_no) ?? "<esas yılı>-<esas no>"}".`;
  return `uyusmazlik: site yavaş, arama süresinde bitmedi; ${YOKLUK_DEGIL}${daralt}.${ac} Sitenin kendi araması: ${UYUSMAZLIK_SITESI}`;
};
/** Metin manifestte kapalıyken (`metin: yok`) `UYUSMAZLIK_AD_NOTU`nun yerine: karar taşıyan aramada ve kimlikle istenen her kararda. `toplu/kosu.ts` metinsizliğin nedenini bu nottan okur. */
export const UYUSMAZLIK_METIN_NOTU = "uyusmazlik: metin verilmiyor: bazı kararlarda kişi adı açık kalmış; resmî bağlantıdan açın";
/** Onunla birlikte, sözle aranınca: künyede aranan söz yazmaz. */
export const UYUSMAZLIK_ESLESME_NOTU =
  "uyusmazlik: arama kararın tam metninde yapılır; metin verilmediği için sözünüzün nerede geçtiği burada görünmez, resmî bağlantıdaki metne bakmadan karara dayanmayın";
/** Metin açıkken, `ucuncu_kisi_adi_kalabilir` ile birlikte, Uyuşmazlık kararı taşıyan her yanıtta (`karar_ara`, `karar_getir`). Bilgidir, ipucunu değiştirmez. Toplu yanıtta satırlarda değil, çağrının notlarında bir kez yazar (`toplu/yanit.ts`). */
export const UYUSMAZLIK_AD_NOTU =
  "uyusmazlik: verilen metin özet, olay, gerekçe ve sonuçtur, yalnız bilinen sözcükler gösterilir: […] gizlenen sözdür (ad, yer ya da sözlükte olmayan sözcük). Taraf, vekil, heyet, imza ve karşı oy verilmez; kişi adı burada aranamaz. Arama tam metinde yapılır, sözünüz […] olmuş olabilir; tam metin resmî bağlantıda";
/** Dışlamayı uygulayamayan canlı kaynaklar. */
const DISLAMASIZ_KAYNAKLAR = ["aym", "uyusmazlik", "hudoc"];
/** Süzgeci ajan değil kapı kurduysa (`metniSadelestir`) 0 sonuç hiçbir zaman uyarısız dönmez. */
const suzgecDarNotu = (suzgec: string): string =>
  `sorgu_dar_olabilir: canlı kaynakta sonuç çıkmadı, ama arama metninizden kurulan süzgeçle daraltıldı (${suzgec}; metin: notu); bu «karar yok» demek değildir. Daire ya da mahkeme adını metinden çıkarıp yeniden arayın`;
const DAIRE_ADI_NOTU =
  'daire: 0 sonuç karar olmadığını göstermez: kaynak dairenin tam adını ister (örn. "9. Hukuk Dairesi", "6. Daire", "İstanbul Bölge Adliye Mahkemesi 9. Hukuk Dairesi"); verilen ad tanınmadı, kaynaktaki yazımı doğrulanmadı ya da aranan düzey/alanda yok';
const duzeyAdlari = (duzeyler: readonly string[]): string => duzeyler.map((d) => d.replace("_", " ")).join(" ve ");
/**
 * Düzey verilmeden yapılan aramanın kapsamı, tek not. `alan`: ajanın yazdığı; yazmadıysa not daraltma yolunu da söyler. `acik`: aranmayan düzeylerden açık kaynağı olanlar, yalnız onlar önerilir. `bos`: yanıtta sonuç
 * yok ve kaynak gerçekten 0 döndü (daraltmak işe yaramaz). `az`: canlı arama az karar buldu (`AZ_SONUC`): not başa geçer, kısalır, daraltma önermez. `oner`: `konuNotlari`ndaki gibi.
 */
function varsayilanKapsamNotu(alan: readonly string[] | undefined, acik: readonly string[], bos: boolean, az: boolean, oner: boolean): string {
  const alanlar = alan ?? VARSAYILAN_ALANLAR;
  const mahkemeler = [...(alanlar.some((a) => a !== "idare") ? ["Yargıtay"] : []), ...(alanlar.includes("idare") ? ["Danıştay"] : [])].join(" ve ");
  const alani = alan === undefined ? "" : ` (alan: ${alan.join(", ")})`;
  const kapali = `${alan === undefined ? "" : "bu alanda "}${duzeyAdlari(ARANMAYAN_DUZEYLER)} için kamuya açık kaynak yok`;
  if (az && !bos) return `varsayilan_kapsam: yalnız ${mahkemeler} arandı${alani}${acik.length > 0 ? `, ${duzeyAdlari(acik)} aranmadı: mahkeme_duzeyi: ${JSON.stringify(acik)} ile sorun` : `; ${kapali}`}`;
  return (
    `varsayilan_kapsam: mahkeme_duzeyi verilmedi, arama yalnız ${mahkemeler} ile sınırlı${alani}` +
    `${bos ? ": öbür düzeyler aranmadı, 0 sonuç böyle bir karar olmadığını göstermez" : ""}; ` +
    (acik.length === 0 ? kapali : oner ? `${duzeyAdlari(acik)} için mahkeme_duzeyi: ${JSON.stringify(acik)}` : `${duzeyAdlari(acik)} aranmadı`) +
    (alan === undefined && !bos && oner ? ", tek konuya daraltmak için alan (hukuk, ceza ya da idare)" : "")
  );
}
/** Canlı konu araması (1. sayfa, numarasız) bundan az karar bulduysa nedeni ve ne yapılacağı notların başında yazar: ajan az kararı «bu konuda karar yok» diye okur. */
const AZ_SONUC = 10;
/**
 * Az kararın nedeni sözcük sayısı (kaynak her terimi zorunlu tutar) ya da tarih aralığı olabilir. `ifadeler`: kaynaklara giden ifadeler. `aralik`: yanıt veren bir kaynağın uyguladığı tarih aralığı. Birden çok terim
 * de aralık da yoksa `null`. Örnek, ifadenin ilk söz öbeğidir; `suzgec`: `konuNotlari`ndaki gibi.
 */
function azSonucNotu(toplam: number, ifadeler: readonly string[], suzgec: string | null, aralik: string | null): string | null {
  const terimler = ifadeler.map((i) => ifadeTerimleri(i).filter((t) => t.isaret !== "-")).reduce((a, b) => (b.length > a.length ? b : a), []);
  const cok = terimler.length > 1;
  if (!cok && aralik === null) return null;
  const obek = terimler.find((t) => t.sozcukler.length > 1)?.sozcukler.join(" ");
  const ornek = obek === undefined ? "" : ` (örn. ${suzgec === null ? "" : `${suzgec}, `}metin: "${obek}")`;
  const nedenler = [...(cok ? [`${terimler.length} terimin hepsi zorunlu tutuldu`] : []), ...(aralik === null ? [] : [`arama ${aralik} arasıyla sınırlı`])].join(", ");
  const yollar = [...(cok ? [`daha az sözcükle${ornek}`] : []), ...(aralik === null ? [] : ["daha geniş tarih aralığıyla"])].join(" ya da ");
  return `az_sonuc: canlı aramada ${toplam} karar çıktı, ${nedenler}; ${yollar} yinelenirse daha çok karar gelebilir`;
}
/** Bedesten türlerinin `eksik_arama` notundaki adları: ajan `bedesten` düştü sözünden Yargıtay'ın aranmadığını çıkaramaz. */
const TUR_MAHKEMELERI: Readonly<Record<string, string>> = { YARGITAYKARARI: "Yargıtay", KYB: "Yargıtay", DANISTAYKARAR: "Danıştay", ISTINAFHUKUK: "istinaf", YERELHUKUK: "ilk derece" };
/** Plan parçasının ajana söylenen adı: `bedesten (Yargıtay, Danıştay)`, `aym.NormDenetimi`. */
function parcaAdi({ kaynak, parametreler: { tip, turler } }: PlanOgesi): string {
  const mahkemeler = Array.isArray(turler) ? benzersiz(turler.flatMap((t) => TUR_MAHKEMELERI[String(t)] ?? [])) : [];
  return `${kaynak}${typeof tip === "string" ? `.${tip}` : ""}${mahkemeler.length === 0 ? "" : ` (${mahkemeler.join(", ")})`}`;
}
/** Az karar çıktı ama `eksikler` (`<ad> araması tamamlanamadı (<sebep>)`) yanıt vermedi: azlığın nedeni sözcükler değil onlar olabilir. `toplam`: `null` ise sayı yazılmaz. */
const eksikAramaNotu = (eksikler: readonly string[], toplam: number | null): string =>
  `eksik_arama: ${eksikler.join(", ")}; ${toplam === null ? "bu konuda başka" : toplam > 0 ? `canlı aramada çıkan ${toplam} karar yalnız yanıt veren kaynaklardandır, bu konuda başka` : "yanıt veren kaynaklarda karar çıkmadı, bu konuda"} karar olmadığını göstermez`;
const SIRALAMA_NOTU =
  'siralama: Bedesten sonuçları karar tarihine göre sıralı (yeni önce); bu sayfada yeni ilk derece/istinaf kararları öne geçti, yüksek yargı kararı yok. Yalnız Yargıtay/Danıştay için mahkeme_duzeyi: ["yuksek_yargi"]';

/** Hukuk ile cezayı birlikte taşıyan Bedesten türleri. */
const ALAN_SUZULEN_TURLER: readonly string[] = ["YARGITAYKARARI", "KYB"];
/**
 * Bedesten Yargıtay'ın hukuk ve ceza kararlarını aynı türlerde (`ALAN_SUZULEN_TURLER`) verir: istenmeyen alanın daireleri sonuç künyesinden süzülür (arşiv kolu da öyle süzer). Alanı daire adından okunamayan karar KALIR,
 * her iki alanda da görünür (bilinmeyeni sessizce atmak yerine gösterir). `toplam` kaynağın sayısıdır, süzülmez. Sayfa boş kaldıysa `istemci_tarafi_suzme` düşer: `zarf.ts` bunu `sonuc_yok` değil `indeks_yok` sayar.
 * `oner`: `konuNotlari`ndaki gibi.
 */
function alanSuz(parca: KaynakSonucu, alanlar: readonly string[], oner: boolean): { parca: KaynakSonucu; not: string | null } {
  if (!parca.tamam) return { parca, not: null };
  const elenen = new Map<string, number>();
  const ogeler = parca.ogeler.filter((o) => {
    const alan = o.tip === "karar" && ALAN_SUZULEN_TURLER.includes(o.tur) && o.daire !== null ? yargitayAlani(o.daire) : null;
    if (alan === null || alanlar.includes(alan)) return true;
    elenen.set(alan, (elenen.get(alan) ?? 0) + 1);
    return false;
  });
  if (elenen.size === 0) return { parca, not: null };
  const sayilar = [...elenen].map(([alan, n]) => `${n} ${alan}`).join(" ve ");
  return {
    parca: { ...parca, ogeler, uyarilar: ogeler.length > 0 ? parca.uyarilar : benzersiz([...parca.uyarilar, "istemci_tarafi_suzme"]) },
    not:
      `alan_suzgeci: bu sayfadan ${sayilar} kararı elendi (istenen alan: ${alanlar.join(", ")}; ${parca.kaynak} hukuk ile cezayı ayırmaz)${oner ? `, görmek için alan: ${JSON.stringify([...alanlar, ...elenen.keys()])}` : ""}. ` +
      `toplam (${parca.toplam}) süzülmemiştir${oner ? "; sayfa kısa ya da boşsa sonraki sayfayı, tek daire için daire kullanın" : ""}`,
  };
}

/** `alanSuz` bu parçadan karar eleyebilir mi: Yargıtay türleri soruluyor, daire süzgeci yok, hukuk ya da ceza istenmiyor. */
function alanEleyebilir(p: PlanOgesi, alanlar: readonly string[] | null): boolean {
  const turler = p.parametreler["turler"] as readonly string[] | undefined;
  return alanlar !== null && ALAN_SUZULEN_TURLER.some((t) => turler?.includes(t)) && p.parametreler["birim_adi"] === undefined && !(alanlar.includes("hukuk") && alanlar.includes("ceza"));
}

/** Kararın mahkeme düzeyleri. Tabloda olmayan tür yüksek yargı olabilir: "yüksek yargı yok" denmesin diye öyle sayılır. */
const duzeyleri = (o: Sonuc): readonly string[] => (o.tip !== "karar" ? [] : o.kaynak === "uyusmazlik" ? ["uyusmazlik"] : o.kaynak === "hudoc" ? [AIHM_DUZEYI] : (TUR_DUZEYLERI[o.tur] ?? ["yuksek_yargi"]));

/** Yalnız arşivden gelen karar: birleştirmede canlı kopyayla EŞLEŞMEYEN (zarfta `canli` damgası almayan) sonuç. */
export const yalnizArsivden = (o: Sonuc): boolean => o.tip === "karar" && o.kaynak_kolu !== undefined && o.kaynak_kolu !== null && o.kaynak_kolu !== "canli";

/** Ayrı kararların paylaştığı Uyuşmazlık kimlikleri: esas ve karar numarası aynı (ya da okunamadı), tarihi ya da belgesi başka. Kimlik o kararlardan birini seçmez. Birebir yinelenen satır tek karardır. */
function paylasilanKimlikler(ogeler: readonly Sonuc[]): ReadonlySet<string> {
  const ilk = new Map<string, string>();
  const paylasilan = new Set<string>();
  for (const o of ogeler) {
    if (o.tip !== "karar" || o.kaynak !== "uyusmazlik") continue;
    const deger = JSON.stringify(o);
    if ((ilk.get(o.kimlik) ?? deger) !== deger) paylasilan.add(o.kimlik);
    ilk.set(o.kimlik, deger);
  }
  return paylasilan;
}
const paylasilanKimlikNotu = (kimlikler: ReadonlySet<string>): string => `uyusmazlik: aynı kimliği birden çok karar taşıyor: ${[...kimlikler].join(", ")}; tarihlerinden ve resmî bağlantılarından ayırın`;

/** Karar numarası ya da tarihi eksik künyelerin notu; eksik yoksa `null`. Uyarısı `ayristirma_kaymasi_olasi`dır: boş hücreyle okunamayan hücre ajan için aynıdır. */
function eksikKunyeNotu(kunyeler: readonly KararKunyesi[]): string | null {
  const eksikler = kunyeler.flatMap((k) => {
    const eksik = [...(k.karar_no === null ? ["karar numarası"] : []), ...(k.karar_tarihi === null ? ["karar tarihi"] : [])];
    return eksik.length === 0 ? [] : [`${k.kimlik}: ${eksik.join(" ve ")}`];
  });
  return eksikler.length === 0 ? null : `${eksikler.join(", ")} sitenin listesinden okunamadı; resmî bağlantıdan bakın`;
}

/**
 * Sonuç görüldükten sonra düşen uyarı ve notlar: 0 sonuç ya da eksik uygulanan süzgeç ajana kesin bilgi gibi görünmesin. `girdi`, `suzgec`: planın kurulduğu girdi ve metinden kurulan süzgeç (`metniSadelestir`).
 * `konuYollari`: konunun kaynağa giden son ifadesi (`KonuYolu.ifade`). Az sonucun notları (`AZ_SONUC`) başa, öbürleri sona yazılır. `oner`: `konuNotlari`ndaki gibi.
 * `sakli`: Uyuşmazlık sitesi yanıt vermediğinde istenen kararın depodaki künyesi; sonuçlara eklenir, `durum` yalnız onunla değişir.
 */
function sonucuAcikla(zarf: Zarf, yon: Yonlendirme, { girdi, suzgec }: { girdi: KararAraGirdisi; suzgec: string | null }, parcalar: readonly KaynakSonucu[], konuYollari: readonly KonuYolu[], uyusmazlik: UyusmazlikHali, yavas: boolean, sakli: KararKunyesi | null, oner: boolean): Zarf {
  const uyarilar: string[] = [];
  const bastakiler: string[] = [];
  const notlar: string[] = [];
  /** Canlı parça gerçekten boş mu? Hata, istemci süzmesi, sayfa ötesi ve bozuk kanarya `erisilemedi`dir (`kaynaklar_durumu` plan sırasındadır). */
  const bosDondu = (i: number): boolean => zarf.kaynaklar_durumu[i]!.durum === "tamam" && zarf.kaynaklar_durumu[i]!.toplam === 0;
  const canliBos = parcalar.every((p) => !p.tamam || p.ogeler.length === 0);
  /** Yanıt veren kaynaklara giden ifade, onunla bulunan karar sayısı ve kaynağın tarih aralığını uygulayıp uygulamadığı (AYM'de tarih süzgeci yoktur). */
  const arananlar = yon.plan.flatMap((p, i) => {
    const ifade = konuYollari.find((y) => y.p === p)?.ifade ?? p.parametreler["phrase"] ?? p.parametreler["sorgu"];
    const { durum, toplam } = zarf.kaynaklar_durumu[i]!;
    return typeof ifade === "string" && durum === "tamam" ? [{ ifade, toplam: toplam ?? 0, tarihli: girdi.tarih_bas !== undefined && Object.values(p.parametreler).includes(girdi.tarih_bas) }] : [];
  });
  /** Kaynak karar verdi ama hepsi alan süzgecinde elendi (`alanSuz`; `parcalar` süzülmemiştir): zarfta `erisilemedi` görünür, arama tamamlanmıştır. Nedeni `alan_suzgeci` söyler. */
  const suzgecteBosaldi = (i: number): boolean => {
    const p = parcalar[i]!;
    return zarf.kaynaklar_durumu[i]!.durum === "erisilemedi" && p.tamam && p.ogeler.length > 0;
  };
  const elenenVar = parcalar.some((_, i) => suzgecteBosaldi(i));
  const eksikler = yon.plan.flatMap((p, i) => (zarf.kaynaklar_durumu[i]!.durum === "erisilemedi" && !suzgecteBosaldi(i) ? [`${parcaAdi(p)} araması tamamlanamadı (${zarf.kaynaklar_durumu[i]!.sebep})`] : []));
  const canliToplam = arananlar.reduce((t, a) => t + a.toplam, 0);
  const azKarar = arananlar.length > 0 && canliToplam < AZ_SONUC && (girdi.sayfa ?? VARSAYILAN_SAYFA) === 1 && girdi.esas_no === undefined && girdi.karar_no === undefined;
  /** Azlık aramanın kendisinden mi? Bir kaynak ya da konunun ikinci isteği düştüyse (onu `arama_yolu` söyler) ya da süzgeç sayfayı boşalttıysa neden odur. */
  const az = azKarar && eksikler.length === 0 && !elenenVar && !konuYollari.some((y) => y.yol === "yarim");
  const aralik = arananlar.some((a) => a.tarihli) ? `${girdi.tarih_bas} ile ${girdi.tarih_bit}` : null;
  const azNotu = az && canliToplam > 0 ? azSonucNotu(canliToplam, arananlar.map((a) => a.ifade), suzgec, aralik) : null;
  if (azNotu !== null) bastakiler.push(azNotu);
  if (azKarar && eksikler.length > 0) bastakiler.push(eksikAramaNotu(eksikler, elenenVar ? null : canliToplam));

  if (canliBos && (suzgec === null ? yon.darIfadeler.some(bosDondu) : parcalar.some((_, i) => bosDondu(i)))) {
    uyarilar.push("sorgu_dar_olabilir");
    if (oner) notlar.push(suzgec === null ? DAR_SORGU_NOTU : suzgecDarNotu(suzgec));
  }
  if (yon.daireBelirsizler.some(bosDondu)) {
    uyarilar.push("eslesme_belirsiz");
    notlar.push(DAIRE_ADI_NOTU);
  }
  const uyusmazliklar = parcalar.flatMap((p) => (p.kaynak === "uyusmazlik" && p.tamam ? [p] : []));
  const uyusmazlikKararlari = [...uyusmazliklar.flatMap((p) => p.ogeler).filter((o): o is KararKunyesi => o.tip === "karar"), ...(sakli === null ? [] : [sakli])];
  if (yavas) notlar.push(uyusmazlikYavasNotu(girdi, uyusmazlik));
  if (sakli !== null) {
    uyarilar.push("bayat_veri");
    notlar.push(`${sakli.kimlik} künyesi depodandır: siteden en çok ${KUNYE_TTL_SN / 86_400} gün önce alındı, bu çağrıda doğrulanmadı`);
  }
  if (uyusmazliklar.some((p) => p.uyarilar.includes("filtre_yok_sayildi"))) notlar.push(UYUSMAZLIK_ARANMADI_NOTU);
  if (uyusmazliklar.some((p) => p.uyarilar.includes("istemci_tarafi_suzme"))) notlar.push(UYUSMAZLIK_SAYFA_NOTU);
  if ((girdi.esas_no !== undefined || girdi.karar_no !== undefined) && uyusmazliklar.some((p) => p.ogeler.length === 0)) notlar.push(UYUSMAZLIK_SIFIR_NOTU);
  const paylasilan = paylasilanKimlikler(uyusmazlikKararlari);
  if (paylasilan.size > 0) {
    uyarilar.push("eslesme_belirsiz");
    notlar.push(paylasilanKimlikNotu(paylasilan));
  }
  const eksikNotu = eksikKunyeNotu(uyusmazlikKararlari);
  if (eksikNotu !== null) {
    uyarilar.push("ayristirma_kaymasi_olasi");
    notlar.push(eksikNotu);
  }
  if (uyusmazlikKararlari.length > 0) {
    if (uyusmazlik === "yalniz_kunye") notlar.push(UYUSMAZLIK_METIN_NOTU, ...(girdi.metin === undefined ? [] : [UYUSMAZLIK_ESLESME_NOTU]));
    else {
      uyarilar.push("ucuncu_kisi_adi_kalabilir");
      notlar.push(UYUSMAZLIK_AD_NOTU);
    }
  }
  const dislamaVar = yon.arsivGirdisi.metin !== girdi.metin;
  const dislamasizGelen = [...(zarf.sonuclar.some(yalnizArsivden) ? [ARSIV_DISLAMA_NOTU] : []), ...DISLAMASIZ_KAYNAKLAR.filter((k) => parcalar.some((p) => p.kaynak === k && p.tamam && p.ogeler.length > 0)).map(dislamaNotu)];
  if (dislamaVar && dislamasizGelen.length > 0) {
    uyarilar.push("filtre_yok_sayildi");
    notlar.push(...dislamasizGelen);
  }
  if (yon.varsayilanKapsam !== null) {
    const bos = zarf.sonuclar.length === 0 && parcalar.some((_, i) => bosDondu(i));
    if (bos) uyarilar.push("sorgu_dar_olabilir");
    (az ? bastakiler : notlar).push(varsayilanKapsamNotu(girdi.alan, yon.varsayilanKapsam, bos, az, oner));
  }
  if (girdi.bedesten_turler === undefined && girdi.daire === undefined && girdi.mahkeme_duzeyi?.includes("yuksek_yargi")) {
    // Düzeyler karışık istendi. Tarih sırası yüksek yargıyı ancak ilk derece/istinaf kararlarının ardında gösterilmeyen sonuç varken gizleyebilir.
    const devamVar = parcalar.some((p, i) => {
      const s = sayfalamaOku(yon.plan[i]!);
      return p.tamam && s !== null && p.toplam > s.sayfa * s.boyut && p.ogeler.some((o) => duzeyleri(o).some((d) => d === "ilk_derece" || d === "istinaf"));
    });
    if (devamVar && !zarf.sonuclar.some((o) => duzeyleri(o).includes("yuksek_yargi"))) notlar.push(SIRALAMA_NOTU);
  }

  if (bastakiler.length + notlar.length === 0) return zarf;
  const uyari = benzersiz([...zarf.uyari, ...uyarilar]);
  const son: Zarf = sakli === null ? zarf : { ...zarf, durum: "sonuc_var", sebep: null, sonuclar: [...zarf.sonuclar, sakli], toplam: (zarf.toplam ?? 0) + 1 };
  return Zarf.parse({
    ...son,
    uyari,
    sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: benzersiz([...bastakiler, ...zarf.sorgu_yorumu.notlar, ...notlar]) },
    agent_action_hint: ajanIpucu({ durum: son.durum, uyari, kaynaklar_durumu: zarf.kaynaklar_durumu, kapsam_notu: zarf.kapsam_notu }),
  });
}

/** AİHM istenen aramanın notları: atıf notu, dil yedeği; plana giremediyse (karışık düzeyde yalnız `esas_no`) nedeni. */
function aihmAramaNotlari(zarf: Zarf, parcalar: readonly Awaited<ReturnType<typeof parcalariCalistir>>["parcalar"][number][], yon: Yonlendirme, girdi: KararAraGirdisi, m: FederasyonManifestleri): string[] {
  const parca = yon.plan.find((p) => p.kaynak === "hudoc");
  if (parca === undefined) return m.kaynaklar["hudoc"]?.durum === "aktif" && girdi.metin === undefined && girdi.nereden !== "arsiv" ? [AIHM_DUZEY_NOTU] : [];
  const kunyeler = zarf.sonuclar.flatMap((o) => (o.tip === "karar" && o.kaynak === "hudoc" ? [o] : []));
  const basvuru = parca.parametreler["basvuru"] !== undefined;
  const yedek = !basvuru && kunyeler.length > 0 && kunyeler.every((k) => k.aihm?.dil !== "TUR");
  // Metinle aramanın ilk sayfası boşsa iki dil kümesi de sorulmuştur; öbür kaynakların sonucu bunu değiştirmez.
  const bos = !basvuru && (girdi.sayfa ?? 1) === 1 && parcalar.some((p) => p.kaynak === "hudoc" && p.tamam && p.toplam === 0);
  const tekrar = !basvuru && kunyeler.some((k) => (k.es_kimlikler?.length ?? 0) > 0);
  const tavan = basvuru && zarf.uyari.includes("sonuc_tavani_kesildi");
  const site = parcalar.find((p) => p.kaynak === "hudoc");
  const atlanan = site?.tamam === true && site.okunamayan_satir !== undefined ? [aihmAtlananNotu(site.okunamayan_satir, site.okunamayan_adlar)] : [];
  return [...atlanan, ...(yedek ? [AIHM_YEDEK_NOTU] : []), ...(bos ? [AIHM_BOS_NOTU] : []), ...(tekrar ? [AIHM_TEKRAR_NOTU] : []), ...(tavan ? [AIHM_TAVAN_NOTU] : []), aihmNotu(kunyeler)];
}

/** Avrupa Birliği Adalet Divanı'nın adları ve dava numarası (`C-311/18`), küçük harfle. */
const ABAD_RE = /(?<!\p{L})(?:abad|atad|cjeu|ecj)(?!\p{L})|avrupa [^.]{0,25}adalet divan|(?<![\p{L}\d])[ct]-\d{1,4}\/\d{2}(?!\d)/u;

/**
 * Numarası tam yazılmış kararda arşivin yanıtı en çok bu kadar beklenir; gelmezse canlı kol arşivle yan yana başlar. Arşivin numara araması canlıda 34 ms sürdü (28 Aralık 2026), uykudaki soğuk D1'in ilk yanıtı ise
 * 5 sn'yi aşabilir. Bekleyiş aracın 50 sn'sine dahildir.
 */
export const ARSIV_ONCE_BEKLEME_MS = 1_000;
const CANLI_SORULMADI_NOTU = 'arşivde bulundu, canlı sorulmadı; canlıda da aramak için nereden: "canli"';

/**
 * Arşiv tek başına kesin yanıt verebilir mi: esas ve karar numarası birlikte, metin yok (arşivde aranamaz), yalnız yüksek yargı (toplu yükleme yalnız onundur). Yalnız esas yetmez: aynı esasın sonraki kararı arşivde
 * olmayabilir.
 */
const tamNumarali = (g: KararAraGirdisi): boolean =>
  g.nereden !== "arsiv" && g.nereden !== "canli" && g.metin === undefined && g.esas_no !== undefined && g.karar_no !== undefined && (g.sayfa ?? 1) === 1 && (g.mahkeme_duzeyi ?? VARSAYILAN_DUZEYLER).every((d) => d === "yuksek_yargi");

/**
 * Arşiv, numaraları tutan tek kararı buldu ve canlıda ikincisi beklenmez mi (o zaman ortak hız payı harcanmaz)? Arşivin uyarısı ya da sonucu sınırlayan notu varsa kesin değildir. Daire yazılmadıysa başka dairenin aynı
 * numaralı kararı yalnız canlıda olabilir: karar yılı iki mahkemenin arşivinde de sonuna kadar kapsanmalıdır (son gün KV'den; bilinmiyorsa kesin sayılmaz). `ARSIV_ONCE_BEKLEME_MS`de yanıtlanmadıysa `false`.
 */
async function arsivTekBasinaYeter(ctx: FederasyonBaglami, ab: ArsivBaglami, kol: Promise<ArsivKolu>, g: KararAraGirdisi): Promise<boolean> {
  const saat = saatAl(ctx);
  const baslangic = saat.simdi();
  const bak = async (): Promise<boolean> => {
    const { ogeler, uyarilar, notlar } = await kol;
    if (ogeler.length !== 1 || uyarilar.length > 0 || notlar.some((n) => n !== DAIRESIZ_NOTU)) return false;
    if (g.daire !== undefined) return true;
    const { saklananSonTarih } = await import("./karsi-tez/aday");
    const yilSonu = `${numaraAyir(g.karar_no)!.yil}-12-31`;
    const sonlar = await Promise.all((["yargitay", "danistay"] as const).map((m) => saklananSonTarih(ab, m, baslangic)));
    return sonlar.every((s) => s !== null && s.sinir >= yilSonu);
  };
  const iptal = new AbortController();
  const yeter = await Promise.race([bak(), saat.bekle(ARSIV_ONCE_BEKLEME_MS, iptal.signal).then(() => false)]);
  iptal.abort();
  gunluk({ zaman: istanbulZamani(saat.simdi()), olay: "arsiv_once", yeter, sure_ms: Math.max(0, saat.simdi() - baslangic) });
  return yeter;
}

/**
 * Karar araması: girdiyi doğrular (`GirdiHatasi`), planı kurar, parçaları çalıştırır, zarfa birleştirir ve bütün sonuçları (tekilleştirme öncesi)
 * künye önbelleğine arka planda yazar.
 */
export async function federasyonAra(ctx: FederasyonBaglami, g: KararAraGirdisi): Promise<Zarf> {
  const ham = girdiDogrula(KararAraGirdisi, g);
  // Arşivin ve canlı kaynakların numarası düzdür: ortadaki daire aramadan önce atılır.
  const kurul = ham.esas_no === undefined ? null : GENEL_KURUL_ESAS_KALIBI.exec(ham.esas_no);
  // Daire, alan ve tür yazılmadıysa arama Yargıtay'la sınırlanır (varsayılan düzey yüksek yargıdır).
  const yargitayla = ham.daire === undefined && ham.alan === undefined && ham.bedesten_turler === undefined;
  const girdi: KararAraGirdisi = kurul === null ? ham : { ...ham, esas_no: `${kurul[1]}/${kurul[2]}`, ...(yargitayla ? { alan: ["hukuk", "ceza"] } : {}) };
  const kurulNotlari =
    kurul === null
      ? []
      : [`esas_no: genel kurul esasının ortasındaki daire atıldı, ${girdi.esas_no} arandı${ham.daire === undefined ? "; daire yazılmadığından yalnız Yargıtay arandı, başka dairelerin aynı numaralı kararları da gelebilir: kurulun kararını daire: \"Hukuk Genel Kurulu\" ya da \"Ceza Genel Kurulu\" ile sorun" : ""}`];
  const sade = metniSadelestir(girdi);
  const tam = yonlendirmeDetayi(sade.girdi, ctx.manifestler);
  // Arşivde Uyuşmazlık Mahkemesi ve AİHM kararı yoktur: yalnız onlar istendiyse kol çalışmaz.
  const arsivsiz = girdi.bedesten_turler === undefined && girdi.mahkeme_duzeyi?.every((d) => d === "uyusmazlik" || d === AIHM_DUZEYI) === true;
  const ab = arsivsiz ? null : arsivAl(ctx);
  // Arşiv kolu canlı parçalarla eşzamanlıdır ve asla reddedilmez (`arsivKararAra` hatayı değer olarak döner). Yalnız numarası tam yazılmış kararda önce kısaca beklenir (`arsivTekBasinaYeter`).
  const arsivKolu = ab === null ? null : arsivKararAra(ab, tam.arsivGirdisi);
  const butce = ab !== null && tamNumarali(tam.arsivGirdisi) ? yeniButce(ctx) : undefined;
  const canliSorulmadi = butce !== undefined && (await arsivTekBasinaYeter(ctx, ab!, arsivKolu!, tam.arsivGirdisi));
  // Yalnız arşive bakılırken canlı plan da onun notları da yoktur; neyin arandığını söyleyen notlar kalır.
  const yon = girdi.nereden === "arsiv" || canliSorulmadi ? { ...tam, plan: [], uyarilar: [], notlar: [], darIfadeler: [], daireBelirsizler: [] } : tam;
  const [{ parcalar, engeller, bozukKanaryalar, konuYollari = [] }, arsiv] = await Promise.all([parcalariCalistir(ctx, yon.plan, butce), arsivKolu]).finally(() => butce?.birak());
  // Konunun ikinci isteği ortak sınıra takıldıysa parça `tamam`dır, zarf reddini yazmaz: satırları burada yazılır, `karar_ara` ne zaman yineleneceğini onlardan söyler (`kararReddiNotu`).
  const redler = konuYollari.flatMap(({ yol, dusen }) => (yol === "yarim" && dusen !== undefined && ortakSinirMi(dusen) ? [dusen] : []));
  const redNotlari = redler.flatMap((r) => [`ayrinti.${r.kaynak}: ${r.ayrinti}`, bekciReddiNotu(r.kaynak, r)!]);
  const oner = redler.length === 0 && !parcalar.some(ortakSinirMi);
  // Süzme yalnız zarfa giden kopyadadır: elenen kararların künyesi de aşağıda önbelleğe yazılır.
  const suzulen = parcalar.map((p) => (yon.alanSuzgeci !== null && ESLEYICILER[p.kaynak]?.alanSonuctanSuzulur === true ? alanSuz(p, yon.alanSuzgeci, oner) : { parca: p, not: null }));
  const abadNotu = ABAD_RE.test(trKucuk(girdi.metin ?? "")) && veriKaynaklari(ctx.manifestler).includes(AB_HUKUKU) ? [`ABAD kararları burada yok: resmi_veri, kaynak: "${AB_HUKUKU}"`] : [];
  const birlesik = zarflariBirlestir(suzulen.map((s) => s.parca), engeller, bozukKanaryalar, {
    simdi: saatAl(ctx).simdi(),
    sorgu: { ...girdi },
    notlar: benzersiz([...redNotlari, ...abadNotu, ...kurulNotlari, ...sade.notlar, ...konuNotlari(konuYollari, new Set(suzulen.flatMap((s) => kararKimlikleri(s.parca))), sade.suzgec, yon.alanSuzgeci, oner), ...yon.notlar, ...suzulen.flatMap((s) => s.not ?? [])]),
    uyarilar: konuYollari.some((y) => y.yol === "yarim") ? benzersiz([...yon.uyarilar, "sorgu_dar_olabilir"]) : yon.uyarilar,
    kapsamNotu: yon.kapsamNotu,
    sayfalama: yon.plan.map(sayfalamaOku),
    arsiv,
  });
  const yavas = parcalar.some((p) => p.kaynak === "uyusmazlik" && !p.tamam && p.sebep === "zaman_asimi");
  // Arama yanıtı saklanmaz (docs/izinler/uyusmazlik-2026-12-25.md §7): depodan yalnız iki numarasıyla istenen kararın künyesi verilebilir.
  const [esas, karar] = [uyusmazlikNumarasi(girdi.esas_no), uyusmazlikNumarasi(girdi.karar_no)];
  const sakli = yavas && esas !== null && karar !== null ? await tekBasinaKunye(ctx, `uyusmazlik:${esas}:${karar}`) : null;
  const zarf = sonucuAcikla(birlesik, yon, sade, parcalar, konuYollari, uyusmazlikHali(ctx.manifestler), yavas, sakli?.tip === "karar" ? sakli : null, oner);
  if (zarf.durum === "sonuc_yok" || (girdi.nereden === "arsiv" && zarf.sonuclar.length === 0))
    zarf.sorgu_yorumu.notlar = await (await import("./karsi-tez/arsiv-sonu")).bosAramaNotlari(ab, arsiv, yon.arsivGirdisi, saatAl(ctx).simdi(), zarf.sorgu_yorumu.notlar);
  // Dolu listeye arşivin eklediği yoksa nerede aradığı da yazılmaz: her konu aramasında yinelenen not okunmaz olur.
  else if (zarf.sonuclar.length >= (girdi.boyut ?? VARSAYILAN_BOYUT) && !zarf.sonuclar.some(yalnizArsivden)) zarf.sorgu_yorumu.notlar = zarf.sorgu_yorumu.notlar.filter((n) => n !== METIN_SICAKTA_NOTU);
  if (girdi.mahkeme_duzeyi?.includes(AIHM_DUZEYI) && girdi.bedesten_turler === undefined) zarf.sorgu_yorumu.notlar = [...zarf.sorgu_yorumu.notlar, ...aihmAramaNotlari(zarf, parcalar, yon, girdi, ctx.manifestler)];
  if (canliSorulmadi) zarf.sorgu_yorumu.notlar = [CANLI_SORULMADI_NOTU, ...zarf.sorgu_yorumu.notlar.filter((n) => n !== KAYNAKLAR_ARASI_TEKRAR_NOTU && n !== arsivToplamNotu(1))];
  const ogeler = parcalar.flatMap((p) => (p.tamam ? p.ogeler : []));
  // Arşiv-only (canlıda dönmeyen) sonuçlardan, sıcak anahtarı künye kimliğinden FARKLI (türetilen `tr://` adresi) olanların künyesi de önbelleğe girer (sunum alanları atılmış): `karar_getir{kimlik}` bu künyeden sıcak anahtarına
  // ulaşır. Sıcak anahtarı künye kimliğinin kendisi olanlar doğrudan bulunur, canlıda dönenleri canlı yazar: ikisi de yazılmaz (KV yazma/okuma maliyeti yalnız gereken künyeler için). Canlı künye aynı kimlikte kazanır.
  // Sınır: önbellek 30 gün tutar; süresi dolunca belge numarası soğuk künyede de olmayan `kimlik` ile çağrı canlıya düşer ve canlı yoksa `KIMLIK_ARSIV_NOTU` düşer (`tr_uri` ile çağrı her zaman çalışır).
  const arsivOnly = new Set(zarf.sonuclar.flatMap((o) => (o.tip === "karar" && yalnizArsivden(o) ? [o.kimlik] : [])));
  const arsivKunyeleri = (arsiv?.ogeler ?? []).flatMap((o) => {
    const k = onbellegeUygunKunye(o);
    return k === null || !arsivOnly.has(k.kimlik) ? [] : [k];
  });
  // Kimliği ayrı kararlarca paylaşılan künye yazılmaz: biri yazılsaydı `karar_getir` onu tek karar gibi verirdi.
  const paylasilan = paylasilanKimlikler(ogeler);
  const kaydedilecek = [...arsivKunyeleri, ...ogeler.filter((o) => o.tip !== "karar" || !paylasilan.has(o.kimlik))];
  if (kaydedilecek.length > 0) await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, kaydedilecek), "onbellek_hatasi");
  return zarf;
}

// --- karar_getir zinciri ---------------------------------------------------------------------------------------------------------------

type KimlikAyrisimi =
  | { tur: "yargitay"; kimlik: string; uuid: string }
  /** `mahkeme`: kimlik `danistay:<no>` yazıldı; canlıda aynı numarayla Bedesten'den açılır (önbellek anahtarı da `bedesten:<no>`dur). */
  | { tur: "bedesten"; kimlik: string; id: string; mahkeme?: "Danıştay" }
  | { tur: "aym"; kimlik: string; tip: (typeof AYM_TIPLERI)[number]; uuid: string }
  /** KVKK Kurul kararı (`kvkk:<yıl>-<sıra>`, `kvkk:s<sayfa_no>`, `tr://kurul/kvkk/...`, karar sayfası): kimlik KANONİKTİR (önbellek anahtarı). */
  | { tur: "kvkk"; kimlik: string; hedef: KvkkKararKimligi }
  /** Reklam Kurulu, Rekabet Kurumu, SPK (`kurumlar.ts`): kimlik kanoniktir. */
  | { tur: "kurum"; kimlik: string; hedef: KurumKimligi }
  /** Uyuşmazlık Mahkemesi kararı (`uyusmazlik:<esas yılı>-<esas no>:<karar yılı>-<karar no>`): kimlik kanoniktir. `kararNo: null`: yalnız esası yazılmış, o esasta birden çok karar olabilir. */
  | { tur: "uyusmazlik"; kimlik: string; esasNo: string; kararNo: string | null }
  | { tur: "hudoc"; kimlik: string; itemid: string }
  /** Arşivin soğuk katmanındaki korpus kararı (`korpus:<kaynak>:<belge_kimligi>`): canlı karşılığı yoktur (yalnız arşivden okunur). */
  | { tur: "korpus"; kimlik: string; corpusId: string };

/** KVKK hedefi → kanonik künye kimliği: numara okunabiliyorsa `kvkk:<yıl>-<sıra>`, değilse `kvkk:s<sayfa_no>` (adaptörün künye kimliğiyle aynı kural). */
function kvkkAyrisimi(hedef: KvkkKararKimligi): Extract<KimlikAyrisimi, { tur: "kvkk" }> {
  if (hedef.tur === "karar") return { tur: "kvkk", kimlik: kvkkKimligi(hedef.karar), hedef };
  if (hedef.tur === "sayfa") return { tur: "kvkk", kimlik: `${KVKK_KURUL}:s${hedef.sayfaNo}`, hedef };
  const karar = kvkkSlugKarari(hedef.yol.slug);
  return { tur: "kvkk", kimlik: karar === null ? `${KVKK_KURUL}:s${hedef.yol.sayfaNo}` : kvkkKimligi(karar), hedef };
}

function kimlikAyristir(kimlik: string, manifestler: FederasyonManifestleri): KimlikAyrisimi {
  let m: RegExpExecArray | null;
  const itemid = aihmKimligi(kimlik);
  if (itemid !== null) return { tur: "hudoc", kimlik: `hudoc:${itemid}`, itemid };
  if (kimlik.startsWith(`${KVKK_KURUL}:`)) {
    const hedef = kvkkKararKimligiCoz(kimlik);
    if (hedef !== null && hedef.tur !== "yol") return kvkkAyrisimi(hedef);
  }
  const kurum = LISTE_KURUMLARI.find((k) => kimlik.startsWith(`${k}:`));
  if (kurum !== undefined) return kurumAyrisimi(kurum, "kimlik", kimlik);
  const korpus = kimlik.startsWith("korpus:") ? korpusKimligiCoz(kimlik) : null;
  if (korpus !== null) return { tur: "korpus", kimlik, corpusId: korpus.corpusId };
  if ((m = /^yargitay:([A-Za-z0-9-]{1,64})$/.exec(kimlik))) return { tur: "yargitay", kimlik, uuid: m[1]! };
  if ((m = /^bedesten:([A-Za-z0-9_-]{1,64})$/.exec(kimlik))) return { tur: "bedesten", kimlik, id: m[1]! };
  if ((m = /^danistay:([0-9]{1,20})$/.exec(kimlik))) return { tur: "bedesten", kimlik: `bedesten:${m[1]}`, id: m[1]!, mahkeme: "Danıştay" };
  if ((m = /^aym:(NormDenetimi|BireyselBasvuru):([A-Za-z0-9-]{1,64})$/.exec(kimlik))) {
    return { tur: "aym", kimlik, tip: m[1] as (typeof AYM_TIPLERI)[number], uuid: m[2]! };
  }
  if ((m = /^uyusmazlik:([0-9]{4})[-/]([0-9]{1,6})(?::([0-9]{4})[-/]([0-9]{1,6}))?$/.exec(kimlik)) && Number(m[2]) > 0) {
    const [esasNo, kararNo] = [`${m[1]}/${Number(m[2])}`, m[3] === undefined ? null : `${m[3]}/${Number(m[4])}`];
    return { tur: "uyusmazlik", kimlik: ["uyusmazlik", esasNo, ...(kararNo === null ? [] : [kararNo])].map((p) => p.replace("/", "-")).join(":"), esasNo, kararNo };
  }
  const veri = kimligininVeriKaynagi(kimlik, manifestler);
  if (veri !== null) throw new GirdiHatasi([`kimlik: karar değil, resmî veri kimliğidir; resmi_veri aracıyla isteyin, kaynak: "${veri}"`]);
  throw new GirdiHatasi([
    duzeyMetni(manifestler, "kimlik: biçim tanınmadı; yargitay:<uuid>, bedesten:<id>, danistay:<no>, aym:<NormDenetimi|BireyselBasvuru>:<uuid>, kvkk:<yıl>-<karar_no>, uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>], kurum_karari_ara'nın verdiği kimlik (cigm:5-2, tbb:2026-907 …) ya da korpus:<kaynak>:<belge_kimligi> olmalı"),
  ]);
}

/** Zincirin ilerleyişi: hangi kaynağa ne oldu, hangi uyarı ve not düştü. */
type Gidis = {
  durumlar: Map<string, { durum: "tamam" | "erisilemedi"; sebep: Sebep | null }>;
  uyarilar: string[];
  notlar: string[];
};
const yeniGidis = (): Gidis => ({ durumlar: new Map(), uyarilar: [], notlar: [] });
/** Adımın sonucunu işler. Çağrıyı bekçi geri çevirdiyse arama zarfındaki iki not burada da düşer (`zarflariBirlestir`): ayrıntı kodu ve ne yapılacağı. */
function kaydet(gidis: Gidis, kaynak: string, sonuc: CagriDurumu): void {
  gidis.durumlar.set(kaynak, sonuc.tamam ? { durum: "tamam", sebep: null } : { durum: "erisilemedi", sebep: sonuc.sebep ?? "ayristirma" });
  const ret = bekciReddiNotu(kaynak, sonuc);
  if (ret !== null) notEkle(gidis, ayrintiNotu(kaynak, sonuc.ayrinti!), ret);
}
const ayrintiNotu = (kaynak: string, ayrinti: string): string => `ayrinti.${kaynak}: ${ayrinti}`;
function notEkle(gidis: Gidis, ...notlar: string[]): void {
  for (const n of notlar) if (!gidis.notlar.includes(n)) gidis.notlar.push(n);
}
function uyariEkle(gidis: Gidis, uyari: string): void {
  if (!gidis.uyarilar.includes(uyari)) gidis.uyarilar.push(uyari);
}

type GetirSonucu =
  | { tamam: true; belge: Belge; kaynak: string }
  /** Belge bulundu, metni verilemedi (`kurumMetniGetir`, `uyusmazlikKunyesi`). Birden çok künye: istenen numarayı taşıyan ayrı kararlar. */
  | { tamam: true; belge: null; kunyeler: readonly [Sonuc, ...Sonuc[]]; kaynak: string }
  | { tamam: false; sebep: Sebep };

/** Metin kaynağının manifesti ham arşive izin veriyor mu? (kişisel veri yüksek değil ve `ham_saklama` kapalı değil) */
export function hamYazilabilir(ctx: FederasyonBaglami, kaynak: string): boolean {
  const m = Object.hasOwn(ctx.manifestler.kaynaklar, kaynak) ? ctx.manifestler.kaynaklar[kaynak] : undefined;
  return m !== undefined && m.kisisel_veri !== "yuksek" && m.ham_saklama !== false;
}

/**
 * Numarayla istenen KVKK kararı açılamadı. Sitenin araması yalnız karar özetleri bölümünü tarar ve numarayı metninde ANAN kararları da verir: orada çıkmayan karar Kurulun başka bölümünde olabilir. Sayfası bilinen
 * kararda (`bolumDisiKarar`) resmî adres yazılır. `ayrinti`: `bolumde_cikmadi/<n>[+]` (adaptör).
 */
function kvkkYolGoster(gidis: Gidis, karar: KvkkKarar, ayrinti: string | undefined): void {
  const no = kvkkKararNoMetni(karar);
  const ananlar = `onu anan kararlar için kurum_karari_ara, sorgu: "${no}"`;
  const bilinen = bolumDisiKarar(karar);
  if (bilinen !== undefined) return notEkle(gidis, `kvkk: ${no} için resmî adres: https://${KVKK_HOST}${bilinen.yol}; ${ananlar}`);
  const [, sayi, cok] = /^bolumde_cikmadi\/(\d+)(\+?)$/.exec(ayrinti ?? "") ?? [];
  if (sayi === undefined && ayrinti !== "karar_bulunamadi") return;
  notEkle(
    gidis,
    `kvkk: ${no} karar özetleri bölümünde çıkmadı, başka bölümde olabilir; resmî adresini biliyorsanız karar_id alanına yazın` +
      (Number(sayi ?? 0) > 0 ? `. Sitenin aramasında bu numarayla ${cok === "" ? "" : "en az "}${sayi} karar çıktı; ${ananlar}` : ""),
  );
}

/**
 * (f) KVKK Kurul kararı. Sayfa adresi (`/Icerik/<sayfa_no>/<ad>`) karar numarasından TÜRETİLEMEZ: önce künye önbelleği (bir `kurum_karari_ara` sonucundan: `resmi_link`),
 * yoksa karar numarası (adaptör sitenin aramasıyla sayfayı bulur: ikinci istek, 5 sn hız). Numarası okunamayan kimlik (`kvkk:s<sayfa_no>`) yalnız önbellekten çözülür;
 * önbellekte yoksa `http_404` + `eslesme_belirsiz` (adres UYDURULMAZ), önbellek okunamadıysa `zaman_asimi` ya da `baglanti_kesildi`. Ham belge arşive yazılmaz (`sources/kvkk.yaml` `ham_saklama: false`; `hamYazilabilir`).
 */
async function kvkkMetniGetir(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, ayr: Extract<KimlikAyrisimi, { tur: "kvkk" }>, bilinenKunye: Sonuc | null): Promise<GetirSonucu> {
  const h = ayr.hedef;
  let govde: Record<string, unknown>;
  if (h.tur === "yol") {
    govde = { yol: h.yol.yol };
  } else {
    const onbellek = bilinenKunye ?? (await (h.tur === "karar" ? kunyeBulGuvenli(ctx, ayr.kimlik) : tekYolKunyesi(ctx, butce, ayr.kimlik)));
    const yol = typeof onbellek !== "string" && onbellek?.tip === "karar" ? kvkkYolCoz(onbellek.resmi_link) : null;
    if (yol !== null) {
      govde = { yol: yol.yol };
    } else if (h.tur === "karar") {
      govde = { karar_no: kvkkKararNoMetni(h.karar) };
    } else if (typeof onbellek === "string") {
      gidis.durumlar.set(KVKK_KURUL, { durum: "erisilemedi", sebep: onbellek });
      gidis.notlar.push(`${ayr.kimlik}: ${KUNYE_OKUNAMADI}`);
      return { tamam: false, sebep: onbellek };
    } else {
      gidis.durumlar.set(KVKK_KURUL, { durum: "erisilemedi", sebep: "http_404" });
      uyariEkle(gidis, "eslesme_belirsiz");
      gidis.notlar.push(`${ayr.kimlik} künyesi önbellekte yok: numarası okunamayan kayıt yalnız bir kurum_karari_ara sonucundan çözülebilir`);
      return { tamam: false, sebep: "http_404" };
    }
  }
  const r = await tekCagri(ctx, butce, KVKK_KURUL, "getir", govde);
  kaydet(gidis, KVKK_KURUL, r);
  if (!r.tamam) {
    // Ayrıntı (`kopru_yok`, `karar_bulunamadi`, `karar_belirsiz`, `kimlik_uyusmazligi` …) ajan için yararlıdır: arama zarfındaki `ayrinti.<kaynak>: …` notuyla aynı biçim.
    if (r.ayrinti !== undefined) notEkle(gidis, ayrintiNotu(KVKK_KURUL, r.ayrinti));
    if (h.tur === "karar") kvkkYolGoster(gidis, h.karar, r.ayrinti);
    return { tamam: false, sebep: r.sebep };
  }
  if (r.islem !== "getir") return { tamam: false, sebep: "ayristirma" };

  const orijinal = r.veri;
  const acilan = bolumDisiKarar(null, kvkkYolCoz(orijinal.kunye?.tip === "karar" ? orijinal.kunye.resmi_link : null)?.sayfaNo);
  if (acilan?.duyuru === true) notEkle(gidis, `kvkk: açılan sayfa Kurumun ${kvkkKararNoMetni(acilan.karar)} sayılı karara ilişkin duyurusudur; kararın tam metni olmayabilir`);
  const kunye = orijinal.kunye ?? bilinenKunye ?? (await kunyeBulGuvenli(ctx, ayr.kimlik));
  if (orijinal.kunye !== null) await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, [orijinal.kunye!]), "onbellek_hatasi");
  if (hamYazilabilir(ctx, KVKK_KURUL)) await arkaPlanda(ctx, () => hamYazVeKuyrukla(ctx.env, KVKK_KURUL, ayr.kimlik, orijinal, { kunye, tamlik: belgeTamligi(orijinal) }), "ham_yazma_hatasi");
  return { tamam: true, kaynak: KVKK_KURUL, belge: { ...orijinal, kunye, ham_b64: null } };
}

/**
 * (i) Uyuşmazlık Mahkemesi kararı açılamadı: ne olduğu ve elle açılacak resmî adres. Adres esas numarasından kurulur; site dosyayı başka adla koymuş olabilir, bu yüzden 404 kararın yokluğunu göstermez.
 * `islem`: metin kapalıyken belge değil arama istenir, 404 belgeyi anlatmaz.
 */
function uyusmazlikNotlari(gidis: Gidis, esasNo: string, r: Extract<TekSonuc, { tamam: false }>, islem: "ara" | "getir"): void {
  const site = UYUSMAZLIK_SITESI;
  if (resimdenMi(r)) uyariEkle(gidis, GOVDE_RESIM_UYARISI);
  if (r.ayrinti !== undefined) notEkle(gidis, ayrintiNotu("uyusmazlik", r.ayrinti));
  if (r.sebep === "zaman_asimi") notEkle(gidis, `uyusmazlik: site yavaş, süresinde yanıt vermedi; ${YOKLUK_DEGIL}`);
  if (r.ayrinti === "erisim_kodu_ayrilamadi") notEkle(gidis, "uyusmazlik: metin alındı, UYAP erişim kodu ayıklanamadığı için verilmedi; kararı resmî bağlantıdan açın");
  if (r.ayrinti === "bolumler_okunamadi") notEkle(gidis, "uyusmazlik: metin alındı, gerekçesi ve sonucu ayrılamadığı için verilmedi; kararı resmî bağlantıdan açın");
  const adres = `${site}Uploads/${esasNo.replace("/", "-")}.pdf`;
  notEkle(gidis, islem === "getir" && r.sebep === "http_404" ? `uyusmazlik: bu adreste belge yok: ${adres}. Karar aramada çıktıysa aramadaki resmi_link'e bakın; kimlikteki numara esas numarasıdır, karar numarası değil. Resmî arama: ${site}` : `resmî adres: ${adres}`);
}

/** Künyeler, seçilebilsin diye kimlikleriyle: `uyusmazlik:2021-77:2022-12 (K. 2022/12, 2022-05-05)`. */
const kunyeleriSay = (kunyeler: readonly KararKunyesi[]): string => kunyeler.map((k) => `${k.kimlik} (K. ${k.karar_no ?? "okunamadı"}, ${k.karar_tarihi ?? "tarihi okunamadı"})`).join(", ");
/** Karar numarası ya da tarihi eksik künye siteden de depodan da gelse aynı uyarıyı taşır: yalnız ilk yanıt söyleseydi sonrakiler eksik künyeyi tam gösterirdi. */
function eksikKunyeyiSoyle(gidis: Gidis, kunyeler: readonly KararKunyesi[]): void {
  const not = eksikKunyeNotu(kunyeler);
  if (not === null) return;
  uyariEkle(gidis, "ayristirma_kaymasi_olasi");
  notEkle(gidis, not);
}

/**
 * (i) Metin manifestte kapalıyken (`metin: yok`) Uyuşmazlık Mahkemesi kararının künyesi: depodan, yoksa sitenin esas numarası aramasından (iki istek). Belge istenmez. Aramada çıkmayan numaraya künye kurulmaz: karar
 * varmış gibi görünürdü. Aynı esası iki karar taşıyabilir: yalnız esası yazan kimlik depodan yanıtlanmaz (depodaki tek kayıt, o esasta tek karar olduğunu göstermez) ve bulunanların hepsini sayar.
 * Metin açıkken de kopyalama uyarısı taşıyan karar böyle verilir (`neden`: `KOPYA_NOTU`).
 * Numara araması sayfayı doldurduysa sonraki sayfaya bakılmaz, yanıt bunu söyler. İki kararın iki numarası da aynıysa kimlik birini seçmez: ikisi de verilir, saklanmaz.
 */
async function uyusmazlikKunyesi(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, ayr: Extract<KimlikAyrisimi, { tur: "uyusmazlik" }>, neden: string = UYUSMAZLIK_METIN_NOTU): Promise<GetirSonucu> {
  const kaynak = "uyusmazlik";
  notEkle(gidis, neden);
  const sakli = ayr.kararNo === null ? null : await tekBasinaKunye(ctx, ayr.kimlik);
  if (sakli?.tip === "karar") {
    kaydet(gidis, kaynak, { tamam: true }); // siteye gidilmedi
    eksikKunyeyiSoyle(gidis, [sakli]);
    return { tamam: true, kaynak, belge: null, kunyeler: [sakli] };
  }
  const r = await tekCagri(ctx, butce, kaynak, "ara", { esas_no: ayr.esasNo });
  kaydet(gidis, kaynak, r);
  if (!r.tamam) {
    uyusmazlikNotlari(gidis, ayr.esasNo, r, "ara");
    return { tamam: false, sebep: r.sebep };
  }
  if (r.islem !== "ara") return { tamam: false, sebep: "ayristirma" };
  // Site aynı satırı iki kez verdiyse tek karardır.
  const esaslilar = [...new Map(r.veri.ogeler.filter((o): o is KararKunyesi => o.tip === "karar" && o.esas_no === ayr.esasNo).map((k) => [JSON.stringify(k), k])).values()];
  const kunyeler = ayr.kararNo === null ? esaslilar : esaslilar.filter((k) => k.karar_no === ayr.kararNo);
  const [kunye, ...oburleri] = kunyeler;
  // `eslesme_belirsiz` sayfada aynı esasın yinelendiğini söyler; istenen karar için aşağıda ayrıca bakılır.
  // İki numarasıyla istenen karar bulunduysa görülmeyen sayfa onu değiştirmez.
  const istenenBulundu = ayr.kararNo !== null && kunye !== undefined;
  const uyarilar = r.veri.uyarilar.filter((u) => u !== "eslesme_belirsiz" && !(istenenBulundu && u === "istemci_tarafi_suzme"));
  for (const u of uyarilar) uyariEkle(gidis, u);
  const ardiVar = uyarilar.includes("istemci_tarafi_suzme");
  if (ardiVar) notEkle(gidis, UYUSMAZLIK_SAYFA_NOTU);
  const sayim = (k: readonly KararKunyesi[]): string => `uyusmazlik: ${ardiVar ? "bakılan sayfada " : ""}${ayr.esasNo} esas numarasıyla ${k.length} karar var: ${kunyeleriSay(k)}`;
  if (kunye === undefined) {
    // Uyarısız boş arama «yok»tur; uyarı varsa ya da listelenen kararın numarası okunamadıysa aranan görülmemiş olabilir.
    const sebep = uyarilar.length === 0 && esaslilar.every((k) => k.karar_no !== null) ? "http_404" : "indeks_yok";
    kaydet(gidis, kaynak, { tamam: false, sebep });
    if (esaslilar.length > 0) notEkle(gidis, sayim(esaslilar));
    notEkle(gidis, UYUSMAZLIK_SIFIR_NOTU);
    notEkle(gidis, `uyusmazlik: ${ayr.esasNo}${ayr.kararNo === null ? "" : ` (K. ${ayr.kararNo})`} sitenin esas numarası aramasında ${sebep === "http_404" ? "çıkmadı" : "görülemedi; bu, kararın olmadığını göstermez"}. Kimlikteki numara esas numarasıdır, karar numarası değil. Resmî arama: ${UYUSMAZLIK_SITESI}`);
    return { tamam: false, sebep };
  }
  const paylasilan = paylasilanKimlikler(kunyeler);
  if (oburleri.length > 0) {
    uyariEkle(gidis, "eslesme_belirsiz");
    notEkle(gidis, paylasilan.size > 0 ? sayim(kunyeler) : `${sayim(kunyeler)}; istediğinizi kimliğiyle açın`);
    if (paylasilan.size > 0) notEkle(gidis, paylasilanKimlikNotu(paylasilan));
  }
  eksikKunyeyiSoyle(gidis, kunyeler);
  const saklanacak = kunyeler.filter((k) => k.karar_no !== null && !paylasilan.has(k.kimlik)); // yalnız esası taşıyan kimlik depodan okunmaz
  if (saklanacak.length > 0) await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, saklanacak), "onbellek_hatasi");
  return { tamam: true, kaynak, belge: null, kunyeler: [kunye, ...oburleri] };
}

/** (j) AİHM kararı (HUDOC): yalnız canlı; metin alınamazsa bağlantısı verilir, «karar yok» denmez. */
async function aihmMetniGetir(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, itemid: string): Promise<GetirSonucu> {
  const r = await tekCagri(ctx, butce, "hudoc", "getir", { itemid });
  kaydet(gidis, "hudoc", r);
  if (!r.tamam) {
    if (r.ayrinti !== undefined) notEkle(gidis, ayrintiNotu("hudoc", r.ayrinti));
    notEkle(gidis, aihmOkunamadiNotu(itemid, r.sebep === "http_404"), aihmNotu([]));
    return { tamam: false, sebep: r.sebep };
  }
  if (r.islem !== "getir") return { tamam: false, sebep: "ayristirma" };
  const kunye = r.veri.kunye;
  if (kunye?.tip === "karar" && kunye.aihm?.belge_turu === "hukuki özet") notEkle(gidis, aihmOzetNotu(kunye.aihm.basvuru_nolari[0]));
  notEkle(gidis, aihmNotu(kunye?.tip === "karar" ? [kunye] : []));
  return { tamam: true, kaynak: "hudoc", belge: { ...r.veri, ham_b64: null } };
}

/** Kimlikle metin getirir (a, b, d, f, h, i, j). Bedesten 404'ünde künyeden Yargıtay'a düşer. `bilinenKunye` varsa önbelleğe bakılmaz. */
async function metinGetir(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, ayr: KimlikAyrisimi, bilinenKunye: Sonuc | null): Promise<GetirSonucu> {
  if (ayr.tur === "kvkk") return kvkkMetniGetir(ctx, butce, gidis, ayr, bilinenKunye);
  if (ayr.tur === "kurum") return kurumMetniGetir(ctx, butce, gidis, ayr.hedef);
  if (ayr.tur === "uyusmazlik" && uyusmazlikHali(ctx.manifestler) === "yalniz_kunye") return uyusmazlikKunyesi(ctx, butce, gidis, ayr);
  if (ayr.tur === "korpus") return { tamam: false, sebep: "kaynak_aktif_degil" }; // canlı karşılığı yok; `kararGetir` arşivi önce dener (buraya yalnız doğrudan çağrıda gelinir)
  if (ayr.tur === "hudoc") return aihmMetniGetir(ctx, butce, gidis, ayr.itemid);
  const [kaynak, govde]: [string, Record<string, unknown>] =
    ayr.tur === "yargitay"
      ? ["yargitay", { uuid: ayr.uuid }]
      : ayr.tur === "bedesten"
        ? ["bedesten", { document_id: ayr.id }]
        : ayr.tur === "uyusmazlik"
          ? ["uyusmazlik", { esas_no: ayr.esasNo }]
          : ["aym", { tip: ayr.tip, uuid: ayr.uuid }];
  const r = await tekCagri(ctx, butce, kaynak, "getir", govde);
  kaydet(gidis, kaynak, r);
  if (!r.tamam) {
    if (ayr.tur === "bedesten" && r.sebep === "http_404") return bedestenYargitayaDus(ctx, butce, gidis, ayr, bilinenKunye);
    if (ayr.tur === "uyusmazlik" && r.ayrinti === KOPYA_YASAGI) return uyusmazlikKunyesi(ctx, butce, gidis, ayr, KOPYA_NOTU);
    if (ayr.tur === "uyusmazlik") uyusmazlikNotlari(gidis, ayr.esasNo, r, "getir");
    return { tamam: false, sebep: r.sebep };
  }
  if (r.islem !== "getir") return { tamam: false, sebep: "ayristirma" };

  const orijinal = r.veri;
  if (ayr.tur === "uyusmazlik" && ayr.kararNo !== null) {
    // Belgenin adresi yalnız esas numarasından kurulur: aynı esasın öbür kararı gelmiş olabilir.
    const gelen = orijinal.kunye?.tip === "karar" ? orijinal.kunye.karar_no : null;
    if (gelen !== null && gelen !== ayr.kararNo) {
      kaydet(gidis, kaynak, { tamam: false, sebep: "http_404" });
      notEkle(gidis, `uyusmazlik: bu adresteki belge K. ${gelen} kararıdır, istenen K. ${ayr.kararNo} değil; metni verilmedi. Resmî arama: ${UYUSMAZLIK_SITESI}`);
      return { tamam: false, sebep: "http_404" };
    }
    if (gelen === null) {
      uyariEkle(gidis, "eslesme_belirsiz");
      notEkle(gidis, `uyusmazlik: belgenin karar numarası okunamadı, istenen K. ${ayr.kararNo} kararı olduğu doğrulanamadı; resmi_link'ten bakın`);
    }
  }
  if (ayr.tur === "uyusmazlik") {
    uyariEkle(gidis, "ucuncu_kisi_adi_kalabilir");
    notEkle(gidis, UYUSMAZLIK_AD_NOTU);
  }
  if (ayr.tur === "uyusmazlik" && orijinal.uyarilar.includes("eslesme_belirsiz"))
    notEkle(gidis, `uyusmazlik: belgenin başındaki esas numarası okunamadı, ${ayr.esasNo} yalnız metinde geçiyor: başka bir kararın belgesi olabilir, resmi_link'ten doğrulayın`);
  const kunye = orijinal.kunye ?? bilinenKunye ?? (await kunyeBulGuvenli(ctx, ayr.kimlik));
  if (hamYazilabilir(ctx, kaynak)) await arkaPlanda(ctx, () => hamYazVeKuyrukla(ctx.env, kaynak, ayr.kimlik, orijinal, { kunye, tamlik: belgeTamligi(orijinal) }), "ham_yazma_hatasi");
  return { tamam: true, kaynak, belge: { ...orijinal, kunye, ham_b64: null } };
}

const YEDEK_KAPALI_NOTU =
  "bedesten metin servisi 404 verdi; yedek yol yalnız Yargıtay kararları içindir ve şu an kapalı: metin okunamadı; karar yok demek değildir; arıza geçici olabilir, birkaç dakika sonra yeniden deneyin, okumadığınız metni alıntılamayın";

/**
 * (b) Bedesten metin servisi 404 verdi (Yargıtay kararlarında ölçülen durum). Künye önbellekten alınır; Yargıtay künyesi ise Yargıtay REST `ara`
 * ile (`esas_*`, `karar_*`, `daire_adlari`) aranır ve TAM künye eşleşmesi (esas no, karar no, daire slug'ı) TEK ise onun metni alınır
 * (`bedesten_metin_servisi_yok`). Eşleşme 0 ya da >1 ise ya da künye yoksa `http_404` + `eslesme_belirsiz`: uydurma eşleşme ya da boş metin yok. Künye okunamadıysa `zaman_asimi` ya da `baglanti_kesildi`.
 * Yargıtay olmayan künye (yerel, istinaf, Danıştay) için metin servisi tek yoldur: `http_404`. Yargıtay REST aktif değilse sorulmaz; sebep yine sorulan kaynağınkidir.
 */
async function bedestenYargitayaDus(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, ayr: Extract<KimlikAyrisimi, { tur: "bedesten" }>, bilinenKunye: Sonuc | null): Promise<GetirSonucu> {
  const belirsiz = (not: string): GetirSonucu => {
    uyariEkle(gidis, "eslesme_belirsiz");
    gidis.notlar.push(not);
    return { tamam: false, sebep: "http_404" };
  };
  if (ctx.manifestler.kaynaklar["yargitay"]?.durum !== "aktif") {
    gidis.notlar.push(YEDEK_KAPALI_NOTU);
    return { tamam: false, sebep: "http_404" };
  }
  const kunye = bilinenKunye ?? (await tekYolKunyesi(ctx, butce, ayr.kimlik));
  if (typeof kunye === "string") {
    gidis.notlar.push(`bedesten metin servisi 404 verdi, Yargıtay'da aranamadı: ${KUNYE_OKUNAMADI}`);
    return { tamam: false, sebep: kunye };
  }
  if (kunye === null) return belirsiz("bedesten metin servisi 404 verdi ve karar künyesi önbellekte yok: Yargıtay'da eşleştirilemedi");
  if (kunye.tip !== "karar" || kunye.mahkeme !== "Yargıtay") {
    gidis.notlar.push("bedesten metin servisi bu karar için yanıt vermiyor (Yargıtay kararı değil: başka metin kaynağı yok)");
    return { tamam: false, sebep: "http_404" };
  }
  const esas = numaraAyir(esasNormal(kunye.esas_no, kunye.daire ?? ""));
  const karar = numaraAyir(kunye.karar_no);
  if (esas === null || karar === null || kunye.daire === null) return belirsiz("bedesten künyesinde esas no, karar no ya da daire eksik: Yargıtay'da tam künye eşleşmesi aranamadı");

  const arama = await tekCagri(ctx, butce, "yargitay", "ara", {
    esas_yil: esas.yil,
    esas_sira: esas.sira,
    karar_yil: karar.yil,
    karar_sira: karar.sira,
    daire_adlari: [kunye.daire],
    sayfa: 0,
    boyut: BOYUT_AZAMI,
  });
  kaydet(gidis, "yargitay", arama);
  if (!arama.tamam) return { tamam: false, sebep: arama.sebep };
  if (arama.islem !== "ara") return { tamam: false, sebep: "ayristirma" };
  await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, arama.veri.ogeler), "onbellek_hatasi");

  const hedefAnahtar = tekillestirmeAnahtari(kunye);
  const eslesenler = new Map<string, Extract<Sonuc, { tip: "karar" }>>();
  for (const aday of arama.veri.ogeler) {
    if (aday.tip === "karar" && aday.kaynak === "yargitay" && hedefAnahtar !== null && tekillestirmeAnahtari(aday) === hedefAnahtar) eslesenler.set(aday.kimlik, aday);
  }
  if (eslesenler.size !== 1) return belirsiz(`bedesten metin servisi 404 verdi; Yargıtay'da tam künye eşleşmesi ${eslesenler.size === 0 ? "bulunamadı" : "birden fazla"}`);

  const eslesen = [...eslesenler.values()][0]!;
  // Kaynaktan gelen kimlik biçimsizse bu bir girdi hatası değil kaynak verisi sorunudur: `ayristirma` (asla `GirdiHatasi`).
  let yeniAyr: KimlikAyrisimi;
  try {
    yeniAyr = kimlikAyristir(eslesen.kimlik, ctx.manifestler);
  } catch {
    kaydet(gidis, "yargitay", { tamam: false, sebep: "ayristirma" });
    return { tamam: false, sebep: "ayristirma" };
  }
  const yeniKunye: Sonuc = { ...eslesen, es_kimlikler: benzersiz([...eslesen.es_kimlikler, ayr.kimlik]) };
  uyariEkle(gidis, "bedesten_metin_servisi_yok");
  gidis.notlar.push("metin Yargıtay REST'ten alındı (bedesten metin servisi 404 verdi; künye tam eşleşti)");
  return metinGetir(ctx, butce, gidis, yeniAyr, yeniKunye);
}

/** Bedesten `itemType` değerleri, `tr://` türüne göre (kunyedenUri'nin tersi); manifestin Bedesten `bedesten_tur` kümesiyle kesiştirilir. */
const URI_TURU_BEDESTEN_TURLERI: Readonly<Record<string, readonly string[]>> = {
  yargitay: ["YARGITAYKARARI", "KYB"],
  danistay: ["DANISTAYKARAR"],
  yerel: ["YERELHUKUK"],
  istinaf: ["ISTINAFHUKUK"],
};

export function bedestenTurleri(ctx: FederasyonBaglami, uriTuru: string): string[] {
  const m = Object.hasOwn(ctx.manifestler.kaynaklar, "bedesten") ? ctx.manifestler.kaynaklar["bedesten"] : undefined;
  const manifestTurleri = new Set(m?.kapsam.flatMap((k) => k.bedesten_tur ?? []) ?? []);
  return (URI_TURU_BEDESTEN_TURLERI[uriTuru] ?? []).filter((t) => manifestTurleri.has(t));
}

type KararKunyesi = Extract<Sonuc, { tip: "karar" }>;

/** Künyenin dairesi (yoksa mahkemesi) adresteki birim mi? Yargıtay ve Danıştay'da yazım farkı eşitlenir (`daireAnahtari`); ilk derece ve istinafta adın slug'ı aranır. */
function birimeUyar(k: KararKunyesi, ayr: TrUri): boolean {
  const birim = ayr.parcalar["birim"] ?? "";
  const ad = k.daire ?? k.mahkeme;
  if (ayr.tur !== "yargitay" && ayr.tur !== "danistay") return slug(ad) === birim;
  const mahkeme = ayr.tur === "yargitay" ? "Yargıtay" : "Danıştay";
  return daireAnahtari(mahkeme, ad) === daireAnahtari(mahkeme, birim.replaceAll("-", " "));
}

/**
 * Künye adresin esas numarasını ve dairesini (AYM'de dava tipini) taşıyor mu? Karar numarasına bakılmaz. Önbelleğe yalnız bu kayıtlar yazılır (`kunyeAra`, `kunye_dogrula`): aynı esas numarası
 * başka dairelerde de vardır (canlıda 8–48 kayıt) ve onları yazmak KV kotasını boşuna yer.
 */
export function esasVeDaireyeUyar(k: Sonuc, ayr: TrUri): k is KararKunyesi {
  if (k.tip !== "karar") return false;
  const esas = numaraAyir(ayr.parcalar["esas"] ?? ayr.parcalar["no"]);
  const esasAday = numaraAyir(esasNormal(k.esas_no, k.daire ?? ""));
  if (esas === null || esasAday === null || esas.yil !== esasAday.yil || esas.sira !== esasAday.sira) return false;
  return ayr.tur === "aym" ? k.tur === (ayr.parcalar["tip"] === "norm" ? "AYM_NORM" : "AYM_BIREYSEL") : birimeUyar(k, ayr);
}

/** Künye `tr://` adresinin karar adresine uyar mı (esas, daire ve karar numarası; AYM'de esas ve dava tipi)? `kunye_dogrula` da bunu kullanır. */
export function uriyeUyar(k: Sonuc, ayr: TrUri): k is KararKunyesi {
  if (!esasVeDaireyeUyar(k, ayr)) return false;
  if (ayr.tur === "aym") return true;
  const karar = numaraAyir(ayr.parcalar["karar"]);
  const kararAday = numaraAyir(k.karar_no);
  return karar !== null && kararAday !== null && karar.yil === kararAday.yil && karar.sira === kararAday.sira;
}

/**
 * `tr_uri` için künye arama planı: Yargıtay REST (yalnız Yargıtay adresleri) ve Bedesten; AYM adresleri için AYM. Numaralar adresten okunur. Yalnız `durum: aktif` kaynak plana girer:
 * bilerek kapalı kaynak "yanıt vermedi" sayılıp sağlıklı kaynağın yanıtını kanıt olmaktan çıkarmaz. Numara biçimi bozuksa ya da aktif kaynak kalmadıysa plan BOŞTUR (çağıran bunu
 * `kaynak_aktif_degil` sayar). `karar_getir` (`kunyeAra`) ve `kunye_dogrula` (`esastanCoz`) aynı planı kullanır. `yalnizEsas`: karar numarası süzülmez (yanıt o esasın bütün kayıtlarını taşır).
 */
export function kunyeAramaPlani(ctx: FederasyonBaglami, ayr: TrUri, { yalnizEsas = false }: { yalnizEsas?: boolean } = {}): PlanOgesi[] {
  const p = ayr.parcalar;
  const plan: PlanOgesi[] = [];
  if (ayr.tur === "aym") {
    const no = numaraAyir(p["no"]);
    if (no !== null) {
      const numara = `${no.yil}/${no.sira}`;
      plan.push({ kaynak: "aym", islem: "ara", parametreler: p["tip"] === "norm" ? { tip: "NormDenetimi", esas_no: numara, sayfa: 1, boyut: 20 } : { tip: "BireyselBasvuru", basvuru_no: numara, sayfa: 1, boyut: 20 } });
    }
  } else {
    const esas = numaraAyir(p["esas"]);
    const karar = numaraAyir(p["karar"]);
    if (esas !== null && karar !== null) {
      const numaralar = { esas_yil: esas.yil, esas_sira: esas.sira, ...(yalnizEsas ? {} : { karar_yil: karar.yil, karar_sira: karar.sira }) };
      // Yargıtay REST künyeleri hep `mahkeme: Yargıtay` ve Yargıtay dairesini taşır: yalnız `tr://yargitay/...` adreslerine uyabilir.
      if (ayr.tur === "yargitay") plan.push({ kaynak: "yargitay", islem: "ara", parametreler: { ...numaralar, sayfa: 0, boyut: BOYUT_AZAMI } });
      const turler = bedestenTurleri(ctx, ayr.tur);
      if (turler.length > 0) plan.push({ kaynak: "bedesten", islem: "ara", parametreler: { turler, ...numaralar, sayfa: 1, boyut: BOYUT_AZAMI } });
    }
  }
  return plan.filter((p) => ctx.manifestler.kaynaklar[p.kaynak]?.durum === "aktif");
}

/**
 * Künye adaylarından `tr://` adresine uyanlar. Aynı karar iki KAYNAKTAN gelirse (Yargıtay REST + Bedesten) ya da aynı kaynakta aynı, dolu tarihle iki kez kayıtlıysa tek karardır ve birleşir
 * (`tekil`; öbür kimlik `es_kimlikler`dedir). AYNI kaynaktan tarihi farklı (ya da eksik) iki kayıt (`ayriKararlarMi`) ve birleşmeyen kayıtlar belirsizliktir (`belirsiz`): hiçbiri seçilmez.
 * `eslesen` tekilleştirmeden ÖNCEKİ uyan kayıtlardır.
 */
export function eslesenKunyeler(adaylar: readonly Sonuc[], ayr: TrUri): { eslesen: KararKunyesi[]; tekil: KararKunyesi[]; belirsiz: boolean } {
  const eslesen = adaylar.filter((k) => uriyeUyar(k, ayr));
  const tekil = kunyeleriTekillestir(eslesen).filter((k): k is KararKunyesi => k.tip === "karar");
  return { eslesen, tekil, belirsiz: ayriKararlarMi(eslesen) || tekil.length > 1 };
}

/**
 * Tek parçanın "kesin boş" (yani "kayıt yok" için kanıt) olup olmadığı: hata, istemci süzmesi, tavan, sayfa dışı kayıt, yakın engel ve bozuk kanarya kesin değildir.
 * BOŞ parça için karar `zarf.ts`'in `degerlendir` kurallarıdır (süzme > tavan > toplam > engel > bozuk kanarya; sebep etiketi de oradan). ÖĞE DÖNEN ama çağıranın
 * aradığı kaydı içermeyen parça `degerlendir`de "sonuc" sayılır; "yok" kanıtı olarak aynı kurallar aynı sırayla uygulanır (öğe dönmesi kaynağı sağlıklı kılmaz:
 * kanarya bozuksa biçim kayması, yakın engel varsa eksik yanıt olabilir). Yanıt önbelleğinden gelen parçada şimdiki engel sayılmaz: engelsiz alınmıştır (`tekCagri`), sonraki engel
 * onu eksiltmez. Bozuk kanarya sayılır: biçim, parça alındığında da kaymış olabilir. `karar_getir` (`kunyeAra`) ve `kunye_dogrula` aynı ölçütü kullanır.
 */
export function parcaKesinMi(p: KaynakSonucu, s: ParcaSonuclari, simdi: number): { kesin: true } | { kesin: false; sebep: Sebep } {
  if (!p.tamam) return { kesin: false, sebep: p.sebep };
  if (p.ogeler.length === 0) {
    const d = zarflariBirlestir([p], s.engeller, s.bozukKanaryalar, { simdi });
    return d.durum === "kaynak_erisilemedi" ? { kesin: false, sebep: d.sebep ?? "ayristirma" } : { kesin: true };
  }
  if (p.uyarilar.includes("istemci_tarafi_suzme")) return { kesin: false, sebep: "indeks_yok" };
  if (p.uyarilar.includes("sonuc_tavani_kesildi")) return { kesin: false, sebep: "http_400" };
  if (p.toplam > p.ogeler.length) return { kesin: false, sebep: "indeks_yok" };
  if (s.onbellekten?.[p.kaynak] === undefined && engelYakin(s.engeller[p.kaynak], simdi)) return { kesin: false, sebep: "hiz_siniri" };
  if (s.bozukKanaryalar.has(p.kaynak)) return { kesin: false, sebep: "ayristirma_kaymasi" };
  return { kesin: true };
}

/** Listenin eksik olduğunu söyleyen uyarılar: aranan tek karar bulunduysa yanıtı ilgilendirmezler. */
const LISTE_EKSIK_UYARILARI: readonly string[] = ["istemci_tarafi_suzme", "sonuc_tavani_kesildi", "boyut_kirpildi"];

/** (c) `tr_uri` önbellekte yoksa künye araması (plan: `kunyeAramaPlani`; eşleştirme: `eslesenKunyeler`). */
async function kunyeAra(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, ayr: TrUri): Promise<{ tamam: true; kunye: KararKunyesi } | { tamam: false; sebep: Sebep }> {
  const plan = kunyeAramaPlani(ctx, ayr);
  if (plan.length === 0) {
    gidis.durumlar.set(ayr.tur, { durum: "erisilemedi", sebep: "kaynak_aktif_degil" });
    return { tamam: false, sebep: "kaynak_aktif_degil" };
  }

  const s = await parcalariCalistir(ctx, plan, butce);
  const { parcalar, engeller, bozukKanaryalar } = s;
  const simdi = saatAl(ctx).simdi();
  const kararlar = parcalar.map((parca, i) => ({ parca, ...parcaKarari(parca, engeller, bozukKanaryalar, simdi, sayfalamaOku(plan[i]!) ?? undefined) }));
  for (const { parca } of kararlar) kaydet(gidis, parca.kaynak, parca);
  const adaylar = parcalar.flatMap((x) => (x.tamam ? x.ogeler : []));
  // Tek eşleşme (kurallar `eslesenKunyeler`de): belirsizlikte hiçbiri seçilmez ve önbelleğe yazılmaz (ikinci çağrı birini kesinmiş gibi bulurdu).
  const { eslesen, tekil, belirsiz } = eslesenKunyeler(adaylar, ayr);
  const yazilacak = belirsiz ? [] : adaylar.filter((k) => esasVeDaireyeUyar(k, ayr));
  if (yazilacak.length > 0) await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, yazilacak), "onbellek_hatasi");
  const bulundu = !belirsiz && tekil.length === 1;
  for (const u of kararlar.flatMap((k) => k.uyarilar)) if (!bulundu || !LISTE_EKSIK_UYARILARI.includes(u)) uyariEkle(gidis, u);
  if (bulundu) return { tamam: true, kunye: tekil[0]! };
  if (eslesen.length === 0) {
    // Yanıtsız ya da eksik yanıt veren kaynak varken "yok" denmez (`parcaKesinMi`); boş yanıtın sebebi `karar_ara`nınkiyle aynıdır (`parcaKarari`). Hiç yanıt vermeyen kaynak önce gelir.
    const hatalar = kararlar.flatMap((k) => {
      const h = parcaKesinMi(k.parca, s, simdi);
      return h.kesin ? [] : [{ parca: k.parca, notlar: k.notlar, sebep: k.tur === "hata" ? k.sebep : h.sebep }];
    });
    for (const { parca, sebep, notlar } of hatalar) {
      gidis.durumlar.set(parca.kaynak, { durum: "erisilemedi", sebep });
      if (!parca.tamam) continue;
      const { kaynak, ogeler, toplam } = parca;
      notEkle(gidis, ...notlar);
      if (sebep !== "indeks_yok") notEkle(gidis, `tr_uri ile künye araması: ${kaynak} yanıtı eksik olabilir, biraz sonra yeniden deneyin`);
      else {
        uyariEkle(gidis, "eslesme_belirsiz"); // kaynağın listesi eksik geldi: yeniden denemek değiştirmez
        notEkle(gidis, toplam > ogeler.length ? `tr_uri ile künye araması: ${kaynak} ${toplam} kayıttan ${ogeler.length} tanesini verdi, aranan karar öbürlerinde olabilir` : ISTEMCI_SUZME_NOTU(kaynak));
      }
    }
    const ilkHata = hatalar.find((k) => !k.parca.tamam) ?? hatalar[0];
    if (ilkHata !== undefined) return { tamam: false, sebep: ilkHata.sebep };
  }
  uyariEkle(gidis, "eslesme_belirsiz");
  gidis.notlar.push(`tr_uri ile künye araması ${eslesen.length === 0 ? "eşleşme bulamadı" : "birden fazla eşleşme buldu"}`);
  return { tamam: false, sebep: "http_404" };
}

/** `tr://` adresinden (önbellek ya da künye araması) kimliğe, oradan metne. */
async function uriIleGetir(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, uri: string, ayr: TrUri): Promise<GetirSonucu> {
  if (ayr.tur === "kurul" && ayr.parcalar["kurul"] === KVKK_KURUL) {
    const hedef = kvkkKararKimligiCoz(uri);
    if (hedef === null || hedef.tur !== "karar") throw new GirdiHatasi(["tr_uri: tr://kurul/kvkk/<yıl>-<karar_no> biçiminde olmalı (örn. tr://kurul/kvkk/2024-2196)"]);
    return metinGetir(ctx, butce, gidis, kvkkAyrisimi(hedef), null);
  }
  const kurul = ayr.tur === "kurul" ? ayr.parcalar["kurul"]! : "";
  if (listeKurumuMu(kurul)) return metinGetir(ctx, butce, gidis, kurumAyrisimi(kurul, "tr_uri", uri), null);
  if ((ASAMA2_TURLERI as readonly string[]).includes(ayr.tur)) {
    gidis.durumlar.set(ayr.tur, { durum: "erisilemedi", sebep: "kaynak_aktif_degil" });
    return { tamam: false, sebep: "kaynak_aktif_degil" };
  }
  if (ayr.tur === "kanun" || ayr.tur === "rg" || (DIGER_MEVZUAT_TURLERI as readonly string[]).includes(ayr.tur)) {
    throw new GirdiHatasi([`tr_uri: ${ayr.tur} adresi bir karar değildir; mevzuat ve Resmî Gazete araçlarını kullanın`]);
  }

  let kunye: Sonuc | null = await kunyeBulGuvenli(ctx, uri);
  if (kunye === null) {
    const arama = await kunyeAra(ctx, butce, gidis, ayr);
    if (!arama.tamam) return arama;
    kunye = arama.kunye;
  }
  if (kunye.tip !== "karar") return { tamam: false, sebep: "http_404" };
  let kimlik: KimlikAyrisimi;
  try {
    kimlik = kimlikAyristir(kunye.kimlik, ctx.manifestler);
  } catch {
    uyariEkle(gidis, "eslesme_belirsiz");
    return { tamam: false, sebep: "http_404" };
  }
  return metinGetir(ctx, butce, gidis, kimlik, kunye);
}

/** Arşivin karar kimliği/adresi için bakılacağı kapsam: KVKK ve öbür kurullar, Uyuşmazlık Mahkemesi, Aşama 2 türleri, kanun/RG ve diğer mevzuat adresleri arşiv kararlarına konu değildir (eski yoldan gider). */
function arsivKapsamindaMi(kimlik: KimlikAyrisimi | null, uriAyr: TrUri | null): boolean {
  if (kimlik !== null) return kimlik.tur !== "kvkk" && kimlik.tur !== "kurum" && kimlik.tur !== "uyusmazlik" && kimlik.tur !== "hudoc";
  if (uriAyr === null) return false;
  if (uriAyr.tur === "kurul" || uriAyr.tur === "kanun" || uriAyr.tur === "rg") return false;
  return !(ASAMA2_TURLERI as readonly string[]).includes(uriAyr.tur) && !(DIGER_MEVZUAT_TURLERI as readonly string[]).includes(uriAyr.tur);
}

/**
 * (0) Arşiv önce (sıcak → soğuk; `arsivdenKararGetir`). Bulunursa `sonuc` doludur (canlıya gidilmez, `kaynak: "arsiv"`). Bulunamazsa `sonuc: null` ve zincir sürer; arşiv HATASI (bozuk paket, D1) `kaynaklar_durumu`nda
 * `arsiv` `erisilemedi` olur (`ayristirma` sebebi canlı ayrıştırma kaymasından ayrı ele alınır: arşiv bozulması kaynak sağlığına katılmaz) ve zincir yine sürer. Dönen `kunye`, kimlik için önbellekteki künyedir
 * (canlı zincirde yeniden aranmaz).
 */
async function arsivdenGetir(
  ctx: FederasyonBaglami,
  ab: ArsivBaglami,
  gidis: Gidis,
  kimlik: KimlikAyrisimi | null,
  uri: string | null,
  imlecSha: string | null,
): Promise<{ sonuc: GetirSonucu | null; kunye: Sonuc | null; imlecUyusmadi: boolean; kunyeOkunamadi: boolean }> {
  const anahtar = kimlik !== null ? kimlik.kimlik : uri;
  const okunan = anahtar === null ? null : await kunyeOku(ctx, anahtar, YANIT_OKUMA_MS);
  const kunyeOkunamadi = typeof okunan === "string";
  const onbellek = okunanKunye(okunan);
  const kunye: Sonuc | null = onbellek !== null && onbellek.tip === "karar" ? onbellek : null;
  // Soğuktan okunan kararın sıcağa alınması arka planda sürer; `arkaPlan` dikişi yoksa söz burada BEKLENİR (arkaPlanda ile aynı kural).
  const bekleyen: Promise<void>[] = [];
  const a = await arsivdenKararGetir(
    ab,
    { kimlik: kimlik === null ? null : kimlik.kimlik, uri, kunye, ...(kimlik?.tur === "bedesten" && kimlik.mahkeme !== undefined ? { mahkeme: kimlik.mahkeme } : {}) },
    {
      imlecSha,
      arkaPlan: (is) => {
        if (ctx.arkaPlan === undefined) bekleyen.push(is);
        else ctx.arkaPlan(is);
      },
    },
  );
  await Promise.all(bekleyen);
  gidis.notlar.push(...a.notlar);
  if (a.durum === "bulundu") {
    kaydet(gidis, ARSIV_KAYNAGI, { tamam: true });
    for (const u of a.uyarilar) uyariEkle(gidis, u);
    return { sonuc: { tamam: true, belge: a.belge, kaynak: ARSIV_KAYNAGI }, kunye, imlecUyusmadi: false, kunyeOkunamadi };
  }
  if (a.durum === "hata") {
    kaydet(gidis, ARSIV_KAYNAGI, { tamam: false, sebep: a.sebep });
    gidis.notlar.push(`ayrinti.${ARSIV_KAYNAGI}: ${a.ayrinti}`);
  }
  if (a.durum === "yok") for (const u of a.uyarilar ?? []) uyariEkle(gidis, u); // arşiv araması atlandı (okuma kotası; N-2)
  return { sonuc: null, kunye, imlecUyusmadi: a.durum === "yok" && a.imlecUyusmadi === true, kunyeOkunamadi };
}

/** `korpus:` kimliğinin canlı karşılığı yoktur: arşivde bulunamadıysa `http_404` (arşiv hatası verdiyse onun sebebi), arşiv kapalıysa `kaynak_aktif_degil`. */
function korpusBulunamadi(gidis: Gidis, arsivAcik: boolean, imlecUyusmadi = false): GetirSonucu {
  const onceki = gidis.durumlar.get(ARSIV_KAYNAGI);
  if (onceki !== undefined && onceki.durum === "erisilemedi" && onceki.sebep !== null) return { tamam: false, sebep: onceki.sebep };
  const sebep: Sebep = arsivAcik ? "http_404" : "kaynak_aktif_degil";
  gidis.durumlar.set(ARSIV_KAYNAGI, { durum: "erisilemedi", sebep });
  // Karar arşivde VAR ama imleç başka kopyadan üretilmiş (`IMLEC_NOTU` zaten notlarda): "bulunamadı" denmez (Görev 12a yeniden inceleme, M-R4).
  if (!imlecUyusmadi) gidis.notlar.push(arsivAcik ? "korpus kimliği arşivde bulunamadı (bu kimliğin canlı kaynakta karşılığı yoktur)" : "korpus kimlikleri yalnız arşivden okunur ve arşiv bu ortamda kapalı");
  return { tamam: false, sebep };
}

function getirZarfi(sorgu: Record<string, unknown>, gidis: Gidis, simdi: number, sonuc: GetirSonucu): { zarf: Zarf; belge?: Belge } {
  const kaynaklarDurumu = [...gidis.durumlar].map(([kaynak, d]) => ({ kaynak, durum: d.durum, sebep: d.sebep, toplam: null }));
  const ortak = {
    kaynak: [...gidis.durumlar.keys()].join(","),
    kaynaklar_durumu: kaynaklarDurumu,
    sorgu,
    sorgu_yorumu: { terimler: null, maddeler: null, notlar: gidis.notlar },
    kapsam_notu: null,
    olcum_zamani: istanbulZamani(simdi),
  };
  if (!sonuc.tamam) {
    const uyari = benzersiz(gidis.uyarilar);
    const taslak = { ...ortak, durum: "kaynak_erisilemedi" as const, sebep: sonuc.sebep, uyari, toplam: null, sonuclar: [], belgeler: [] };
    return { zarf: Zarf.parse({ ...taslak, agent_action_hint: ajanIpucu({ durum: taslak.durum, uyari, kaynaklar_durumu: kaynaklarDurumu, kapsam_notu: taslak.kapsam_notu }) }) };
  }
  const belge = sonuc.belge;
  if (belge === null) {
    // İstenen metin yanıtta yoktur: kaynak sağlıklı olsa da ajan bunu görmeden ilerlemesin.
    const taslak = { ...ortak, durum: "sonuc_var" as const, sebep: null, uyari: benzersiz(gidis.uyarilar), toplam: sonuc.kunyeler.length, sonuclar: [...sonuc.kunyeler], belgeler: [] };
    return { zarf: Zarf.parse({ ...taslak, agent_action_hint: "proceed_with_caveat" }) };
  }
  const uyari = benzersiz([...belge.uyarilar, ...gidis.uyarilar]);
  const taslak = {
    ...ortak,
    ...(govdeEksikMi(belge) ? { sorgu_yorumu: { ...ortak.sorgu_yorumu, notlar: [...gidis.notlar, GOVDE_RESIM_NOTU] } } : {}),
    durum: "sonuc_var" as const,
    sebep: null,
    uyari,
    toplam: 1,
    sonuclar: [],
    belgeler: [{ kunye: sunulanKunye(belge), mime: belge.mime, metin: belge.metin, token_tahmini: tokenTahmini(belge.metin), devam_imleci: null, rol: "ana" as const }],
  };
  return { zarf: Zarf.parse({ ...taslak, agent_action_hint: ajanIpucu({ durum: taslak.durum, uyari, kaynaklar_durumu: kaynaklarDurumu, kapsam_notu: taslak.kapsam_notu }) }), belge };
}

/** `kimlik`le gelen isteğin künyesi önbellekte yok, arşivde de çözülemedi ve canlı vermedi: arşivdeki karar `tr_uri` ile bulunabilir (sıcakta yalnız adresiyle durabilir). */
export const KIMLIK_ARSIV_NOTU = "bu kimlik arşivde çözülemedi (künyesi önbellekte yok): karar arşivde olabilir, tr_uri ile ya da karar_ara'da esas_no ile yeniden deneyin";
/** `danistay:<no>` istendi, o numaradaki karar başka mahkemenin. */
const baskaMahkemeNotu = (id: string, mahkeme: string): string => `danistay:${id} istendi, bu belge numarasındaki kararın mahkemesi ${mahkeme}: istediğiniz karar olmayabilir`;

const KIMLIK_ARSIV_OKUNAMADI_NOTU = "künye önbelleği okunamadı: karar arşivde olabilir, yeniden deneyin ya da tr_uri verin";

/** `kararGetir` seçenekleri (arşiv-önce okuma için). */
export type KararGetirSecenegi = {
  /** İstekteki `devam_imleci`nin metin özeti (`derinlik.ts` `imlecShasi`): verilirse arşiv YALNIZ özeti eşleşen kopyayı sunar, eşleşmezse zincir canlıya düşer (imleç başka metne uygulanmaz; Görev 12a düzeltme 1, I1). */
  imlecSha?: string | null;
};

/**
 * Karar metnini getirir. Zincir (brief a–e):
 *   (a) `yargitay:<uuid>`          → Yargıtay REST `getir`.
 *   (b) `bedesten:<id>`            → Bedesten `getir`; 404'te künye önbellekten alınıp Yargıtay REST'te tam künye eşleşmesiyle çözülür.
 *   (c) `tr_uri`                   → önbellekteki künye (a/b/d'ye gider); yoksa künye araması, tek eşleşme alınır.
 *   (d) `aym:<tip>:<uuid>`         → AYM `getir`.
 *   (e) Aşama 2 `tr://` türleri    → `kaynak_erisilemedi(kaynak_aktif_degil)` (`tr://kurul/kvkk/<yıl>-<no>` ve (h) hariç).
 *   (f) `kvkk:<yıl>-<no>`, `tr://kurul/kvkk/<yıl>-<no>` → KVKK `getir` (`kvkkMetniGetir`).
 *   (g) `korpus:<kaynak>:<belge_kimligi>` → yalnız arşiv (canlı karşılığı yok).
 *   (h) `reklam:<no>`, `rekabet:<no>`, `spk:<yıl>-<no>` ve `tr://kurul/<kurum>/<no>` → `kurumMetniGetir`; metni verilemeyen belgede `belgeler` boştur, künyesi `sonuclar`dadır.
 *   (i) `uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>]` → Uyuşmazlık Mahkemesi `getir` (yalnız canlı; künye belgeden okunur). Metin manifestte kapalıysa yalnız künye (`uyusmazlikKunyesi`).
 *   (0) Arşiv ÖNCE: kimlik/adres sıcak, sonra soğuk katmanda aranır; bulunursa canlıya gidilmez (`arsivdenGetir`). Arşiv kapalıysa (`arsiv: null`) zincir değişmez.
 * Dönüşteki `zarf.belgeler[0]` TAM metni taşır (`devam_imleci: null`): Task 15 derinlik/`max_tokens` uygulayıp `belgeler`i kendi çıktısıyla
 * değiştirir. Başarılı her `getir` sonrasında künye önbellekten (ya da aramadan) doldurulur ve ham belge arşive yazılır (kişisel veri yüksek
 * değilse). Metin asla boş dönmez. Geçersiz girdi `GirdiHatasi` fırlatır; kaynak sorunları zarf olur.
 */
export async function kararGetir(ctx: FederasyonBaglami, k: KararKimligi, secenek: KararGetirSecenegi = {}): Promise<{ zarf: Zarf; belge?: Belge; imlecUyusmadi?: true }> {
  const girdi = girdiDogrula(KararKimligi, k);
  const kimlikAyr = girdi.kimlik === undefined ? null : kimlikAyristir(girdi.kimlik.trim(), ctx.manifestler);
  let uri: string | null = null;
  let uriAyr: TrUri | null = null;
  if (girdi.tr_uri !== undefined) {
    uriAyr = ayristir(girdi.tr_uri.trim());
    if (uriAyr === null) throw new GirdiHatasi(["tr_uri: geçerli bir tr:// adresi değil (küçük harf, sondaki / ve sorgu olmadan; örn. tr://yargitay/9-hukuk-dairesi/2024-1/2025-2)"]);
    uri = uret(uriAyr);
  }

  const butce = yeniButce(ctx);
  const gidis = yeniGidis();
  try {
    const ab = arsivKapsamindaMi(kimlikAyr, uriAyr) ? arsivAl(ctx) : null;
    let arsivdenGelen: GetirSonucu | null = null;
    let bilinenKunye: Sonuc | null = null;
    let imlecUyusmadi = false;
    let arsivNotu = KIMLIK_ARSIV_NOTU;
    if (ab !== null) {
      const a = await arsivdenGetir(ctx, ab, gidis, kimlikAyr, uri, secenek.imlecSha ?? null);
      arsivdenGelen = a.sonuc;
      bilinenKunye = a.kunye;
      imlecUyusmadi = a.imlecUyusmadi;
      if (a.kunyeOkunamadi) arsivNotu = KIMLIK_ARSIV_OKUNAMADI_NOTU;
    }
    const canli: FederasyonBaglami = { ...ctx, arsiv: null }; // arşive bakıldı: canlı isteğin yedeği yoktur
    let sonuc: GetirSonucu;
    if (arsivdenGelen !== null) sonuc = arsivdenGelen;
    else if (kimlikAyr !== null && kimlikAyr.tur === "korpus") sonuc = korpusBulunamadi(gidis, ab !== null, imlecUyusmadi);
    else if (kimlikAyr !== null) sonuc = await metinGetir(canli, butce, gidis, kimlikAyr, bilinenKunye);
    else sonuc = await uriIleGetir(canli, butce, gidis, uri!, uriAyr!);
    // Künyesi önbellekte olmayan `kimlik` arşivde çözülemedi ve canlı da vermediyse: kararın arşivde `tr_uri` ile bulunabileceği açıkça söylenir (Görev 12a yeniden inceleme, M-R1). İmleç uyuşmadıysa karar arşivde bulunmuştur.
    if (!sonuc.tamam && ab !== null && arsivdenGelen === null && kimlikAyr !== null && kimlikAyr.tur !== "korpus" && bilinenKunye === null && !imlecUyusmadi) gidis.notlar.push(arsivNotu);
    if (sonuc.tamam && kimlikAyr?.tur === "bedesten" && kimlikAyr.mahkeme !== undefined && sonuc.belge?.kunye?.tip === "karar" && sonuc.belge.kunye.mahkeme !== kimlikAyr.mahkeme) {
      uyariEkle(gidis, "eslesme_belirsiz");
      notEkle(gidis, baskaMahkemeNotu(kimlikAyr.id, sonuc.belge.kunye.mahkeme));
    }
    const dondu = getirZarfi({ ...girdi }, gidis, saatAl(ctx).simdi(), sonuc);
    return imlecUyusmadi && !sonuc.tamam ? { ...dondu, imlecUyusmadi: true } : dondu;
  } finally {
    butce.birak();
  }
}

/**
 * KVKK Kurul kararının metni (`kurum_karari_getir`): `karar_id` biçimleri `kvkkKararKimligiCoz` ile çözülmüştür (karar numarası, künye kimliği, sayfa adresi). Dönüş
 * `kararGetir` ile aynıdır (`zarf.belgeler[0]` TAM metin, `belge` ayrı); derinlik uygulaması çağıranındır.
 */
export async function kvkkKarariGetir(ctx: FederasyonBaglami, hedef: KvkkKararKimligi, sorgu: Record<string, unknown> = {}): Promise<{ zarf: Zarf; belge?: Belge }> {
  const butce = yeniButce(ctx);
  const gidis = yeniGidis();
  try {
    const sonuc = await metinGetir(ctx, butce, gidis, kvkkAyrisimi(hedef), null);
    return getirZarfi(sorgu, gidis, saatAl(ctx).simdi(), sonuc);
  } finally {
    butce.birak();
  }
}

// --- Reklam Kurulu, Rekabet Kurumu, SPK (Tur 13) ---------------------------------------------------------------------------------------

const KURUM_ORNEKLERI: Readonly<Record<ListeKurumu, string>> = {
  reklam: "374",
  tcmb: "b0123abcd-1111-4222-8333-444444444444",
  bddk: "d1351",
  rekabet: "26-32-939-397",
  spk: "2026-92",
  rtuk: "2026-45-5",
  tbb: "2026-907",
  hsk: "b300420261636ilke-karari",
  csgb: "2026-2027",
  btk: "2026-dk-yed-289",
  sayistay: "k39835",
  cigm: "5-2",
  higm: "2025-1",
  arabuluculuk: "2026",
  bilirkisilik: "2025-1",
  yuksekogretim: "b0123456789abc",
  tihek: "2026-95",
  kgk: "bduyuru-42-1a2b3c4d",
  bedk: "b20260101101112999",
  bursabelediye: "a002-y-001",
  kayseribelediye: "bzabita-0a1b2c3d",
  gaziantepbelediye: "bimar-0a1b2c3d",
  denizlibelediye: "bzabita-0a1b2c3d",
  sanliurfavalilik: "2026-5",
  mersinvalilik: "2026-2",
  giresunvalilik: "2026-4",
};
/** Aynı numarayı taşıyan öbür belgelerden nota yazılanların en çoğu; sayının bütünü nottadır. */
const OBUR_BELGE_AZAMI = 3;

function kurumAyrisimi(kurum: ListeKurumu, alan: "kimlik" | "tr_uri", girdi: string): Extract<KimlikAyrisimi, { tur: "kurum" }> {
  const hedef = kurumKimligiCoz(kurum, girdi);
  if (hedef === null) throw new GirdiHatasi([`${alan}: ${kurum} belgesinin numarası tanınmadı (örn. ${alan === "kimlik" ? `${kurum}:` : `tr://kurul/${kurum}/`}${KURUM_ORNEKLERI[kurum]})`]);
  return { tur: "kurum", kimlik: hedef.kimlik, hedef };
}

/**
 * (h) Sıra `kurumMetni`dedir; burada manifest kapısı, önbellek, künye deposu ve notlar vardır. Önbelleği araç açmamışsa zincir açar, çünkü alınma anını kendisi yazar: uzun bültenin her sayfası siteden yeniden
 * indirilmesin. Ham belge arşive hiç yazılmaz. Kaynak düştüğünde not, açılabilecek resmî adresi verir: belge 404 verdiyse listeninkini; yılın liste sayfası yoksa adres yazılmaz.
 */
async function kurumMetniGetir(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, hedef: KurumKimligi): Promise<GetirSonucu> {
  const { kurum, kimlik } = hedef;
  const manifest = Object.hasOwn(ctx.manifestler.kaynaklar, kurum) ? ctx.manifestler.kaynaklar[kurum] : undefined;
  const ayar = manifest?.durum === "aktif" ? listeAyari(kurum, ctx.manifestler) : null;
  if (ayar === null) {
    kaydet(gidis, kurum, { tamam: false, sebep: "kaynak_aktif_degil" });
    return { tamam: false, sebep: "kaynak_aktif_degil" };
  }
  if (ayar.sabit_not !== null) notEkle(gidis, ayar.sabit_not); // hata yanıtında da: metin alınamasa bile belgenin neyi göstermediği bilinsin

  const onbellek = ctx.yanitOnbellegi ?? yanitOnbellegi();
  /** Listesi yıllara bölünmüş kurumda (SPK) belgenin yılı. */
  const yil = ayar.adres.includes("{yil}") ? (hedef.sayi?.split("/")[0] ?? null) : null;
  /** İstenen belgenin adresi; belge istenmediyse `null`. */
  let belgeAdresi: string | null = null;
  /** Listede bu numarayı taşıyan belgelerin adresleri. */
  let adresler: string[] = [];
  /** Okunan bütün sayfaların uyarıları. `eslesme_belirsiz` başka numaranın iki belgesinden de gelir: istenen numara için `adresler` sayılır. */
  const listeUyarilari = new Set<string>();
  let listeOkundu = false;
  let onbellektenNotu: string | null = null;
  /** Depoya yalnız verilen belgenin künyesi yazılır: listenin istenen satırı (225 bültenin hepsi için KV'ye 900 istek giderdi), ardından belgeden okunan künye. */
  const kunyeler: Sonuc[] = [];
  const cagirici = (o: YanitOnbellegi): Cagir => async (islem, govde) => {
    if (islem === "getir") belgeAdresi = String(govde["adres"]);
    const r = await tekCagri({ ...ctx, yanitOnbellegi: o }, butce, kurum, islem, govde);
    kaydet(gidis, kurum, r);
    if (!r.tamam) {
      if (resimdenMi(r)) uyariEkle(gidis, GOVDE_RESIM_UYARISI);
      return r;
    }
    // `bddk`de taslak ve mülga listeleri belgeden sonra okunur: notu belgeninkinin yerini almaz.
    if (!(kurum === "bddk" && islem === "ara" && belgeAdresi !== null)) onbellektenNotu = r.alinma === undefined ? null : `${kimlik}: ${r.islem === "ara" ? "liste" : "metin"} önbellekten, ${alinmaYaz(r.alinma)}`;
    if (r.islem === "ara") {
      listeOkundu = true;
      for (const u of r.veri.uyarilar) if (u !== "sonuc_tavani_kesildi" && u !== "eslesme_belirsiz" && !listeBilgisiMi(u)) listeUyarilari.add(u);
      const satirlar = istenenSatirlar(r.veri.ogeler, hedef);
      adresler = benzersiz(satirlar.map((s) => s.resmi_link));
      kunyeler.push(...satirlar.slice(0, 1));
    } else if (r.veri.kunye !== null) kunyeler.push(r.veri.kunye);
    return r;
  };

  const s = await kurumMetni(hedef, ayar, { sor: cagirici(onbellek), canliSor: cagirici(canlidan(onbellek)), kunyeBul: (k) => tekBasinaKunye(ctx, k), kalanMs: () => butce.bitis - saatAl(ctx).simdi() });
  // Aynı numaralı belgelerden biri depoya yazılsaydı sonraki çağrı listeye bakmaz, öbürleri 30 gün görünmezdi (`kunyeAra` da belirsizlikte yazmaz).
  if (kunyeler.length > 0 && adresler.length < 2) await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, kunyeler), "onbellek_hatasi");
  const cokluNotu: string[] = [];
  if (adresler.length > 1) {
    const ilki = s.tur === "metin" ? "ilki verildi" : s.tur === "kunye" ? "ilkinin künyesi verildi" : "ilki istendi";
    cokluNotu.push(`${kimlik}: aynı numarayla ${adresler.length} belge var, ${ilki}; öbürleri: ${adresler.slice(1, 1 + OBUR_BELGE_AZAMI).join(", ")}`);
    uyariEkle(gidis, "eslesme_belirsiz");
  }
  const bulunamadi = (sebep: Sebep, not: string): GetirSonucu => {
    kaydet(gidis, kurum, { tamam: false, sebep });
    for (const u of listeUyarilari) uyariEkle(gidis, u);
    notEkle(gidis, not);
    return { tamam: false, sebep };
  };
  if (s.tur === "hata") {
    const { sebep, ayrinti } = s.sonuc;
    const bugun = istanbulZamani(saatAl(ctx).simdi());
    // Belge istendiyse (künyesi biliniyordur) ya da bu istekte listenin bir sayfası okunabildiyse yılın sayfası açılmıştı.
    if (s.islem === "ara" && belgeAdresi === null && !listeOkundu && yil !== null && bugun.startsWith(`${yil}-01-`) && (sebep === "http_404" || ayrinti === "liste_bos"))
      return bulunamadi("http_404", `${yil} sayfası henüz açılmamış ya da boş olabilir; bülten bulunamadı`);
    kaydet(gidis, kurum, s.sonuc); // belgenin 404'ünden sonra okunan liste kaynağı sağlıklı göstermesin
    if (ayrinti !== undefined) notEkle(gidis, ayrintiNotu(kurum, ayrinti));
    if (ayrinti === "bolumler_okunamadi") notEkle(gidis, `${kurum}: metin alındı, ${kurum === "tihek" ? "bölümleri" : "sonucu"} ayrılamadığı için verilmedi; kararı resmî bağlantıdan açın`);
    if (kurum === "bddk" && sebep === "pdf_donusturulemedi") notEkle(gidis, `${kimlik}: ${okunamadiNotu(ayrinti)}`); // kimlikle açılan belgenin künyesi olmayabilir
    const yilSayfasiYok = s.islem === "ara" && yil !== null && (sebep === "http_404" || ayrinti === "gecersiz_govde");
    notEkle(gidis, yilSayfasiYok ? yilSayfasiNotu(Number(yil), saatAl(ctx).simdi()) : `resmî adres: ${s.islem === "ara" || sebep === "http_404" ? listeAdresi(hedef, ayar) : belgeAdresi}`, ...cokluNotu);
    return { tamam: false, sebep };
  }
  if (s.tur === "yok") return bulunamadi("http_404", s.not);
  if (s.tur === "bakilmadi") {
    // Yalnız okunan sayfalar süzüldü: boş çıkması yokluk değildir. Sayıştay'da numarayla hiçbir şey okunmaz, süzülen de yoktur.
    if (kurum !== "sayistay") uyariEkle(gidis, "istemci_tarafi_suzme");
    return bulunamadi("indeks_yok", s.not);
  }
  if (!gidis.durumlar.has(kurum)) kaydet(gidis, kurum, { tamam: true }); // künye depodan geldi, belge istenmedi
  if (s.tur === "kunye") notEkle(gidis, s.not);
  else if (s.kunye === null) notEkle(gidis, `resmî adres: ${belgeAdresi}`); // adresi başka yerde yazmıyor
  if (s.tur === "metin" && ayar.sinif === "genel_emir") notEkle(gidis, ...emirNotlari(s.belge.metin, govdeEksikMi(s.belge)).map((not) => `${kimlik}: ${not}`));
  if (s.tur === "metin" && ayar.sinif === "yonetmelik") notEkle(gidis, `${kimlik}: ${yonetmelikGuncelligi(s.belge.metin, istanbulZamani(saatAl(ctx).simdi()).slice(0, 10))}`, DAMGA_CEKINCESI);
  for (const kopya of merkeziKopyaNotu(ayar, [s.kunye])) notEkle(gidis, kopya);
  if (kurum === "tcmb" && s.kunye?.tip === "kurum_belgesi" && mulgaMi(s.kunye.baslik)) notEkle(gidis, `${kimlik}: «(Mülga)», yürürlükten kalkmıştır`);
  const damga = kurum === "tcmb" && s.tur === "metin" ? tcmbDamgaNotu(s.belge.metin) : null;
  if (damga !== null) notEkle(gidis, `${kimlik}: ${damga}`);
  if (kurum === "tcmb" && s.tur === "metin") notEkle(gidis, DAMGA_CEKINCESI);
  const durumNotu = kurum === "bddk" && s.kunye?.tip === "kurum_belgesi" ? bddkDurumNotu(s.kunye.kimlik) : null;
  if (durumNotu !== null) notEkle(gidis, durumNotu);
  if (s.tur === "metin" && s.durumBelirsiz === true) notEkle(gidis, bddkDogrulanamadiNotu(kimlik));
  if (ikiAdliMi(s.kunye)) {
    uyariEkle(gidis, "eslesme_belirsiz");
    notEkle(gidis, `${kimlik}: listede bu bağlantıyı iki ayrı ad taşıyor; hangisinin olduğuna belgeden bakın`);
  }
  notEkle(gidis, ...cokluNotu);
  if (onbellektenNotu !== null) notEkle(gidis, onbellektenNotu);
  return s.tur === "kunye" ? { tamam: true, kaynak: kurum, belge: null, kunyeler: [s.kunye] } : { tamam: true, kaynak: kurum, belge: { ...s.belge, kunye: s.kunye, ham_b64: null } };
}

/**
 * Kurum belgesinin metni (`kurum_karari_getir`): `karar_id` `kurumKimligiCoz` ile çözülmüştür. Dönüş `kararGetir` ile aynıdır; metni verilemeyen belgede `belge` yoktur, zarf `sonuc_var`dır ve künyeyi taşır.
 * Önbellekten gelen metnin alınma anı zarfın notundadır.
 */
export async function kurumBelgesiGetir(ctx: FederasyonBaglami, hedef: KurumKimligi, sorgu: Record<string, unknown> = {}): Promise<{ zarf: Zarf; belge?: Belge }> {
  const butce = yeniButce(ctx);
  const gidis = yeniGidis();
  try {
    return getirZarfi(sorgu, gidis, saatAl(ctx).simdi(), await kurumMetniGetir(ctx, butce, gidis, hedef));
  } finally {
    butce.birak();
  }
}
