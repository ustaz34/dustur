"""`toplu_sorgu`nun K1 sayacı: aynı taslağın atıf denetimi bugünkü araçlarla ve toplu araçla kaç çağrı sürüyor?

    python tools/toplu-olcum/say.py --mcp-url https://<kapı>/mcp --yol bugun|toplu [--taslak 1-20] [--onbellek soguk|sicak] --cikti <json yolu>
    python tools/toplu-olcum/say.py --kuru --yol bugun|toplu [--taslak 1-20]   # çağrı atmaz, tahminî koşu süresini yazar
    # anahtar YALNIZ ortam değişkeninden okunur: HUKUK_MCP_TOKEN (tools/kabul/kabul.py ile aynı kural; bağlantıyı da onun MCPIstemci'si kurar)

Kapıya gerçek sorgu atar, kaynak sitelere istek gider: yalnız elle ve onayla koşulur. Set: contract/fixtures/toplu-taslaklar.json (nasıl seçildiği yanındaki KAYNAK.md'de).

Ajan yerine sabit adımlar koşar; seçilen aday hep ilk adaydır:

    bugun   kunye_dogrula(metin); hükmü eksik atıf kaldıkça yalnız onlar yeniden; `aday` beklenen ve kapının «yok» dediği her atıf için konusunda 1 arama; her adayın metni için 1 okuma; adaylar için 1 son doğrulama.
    toplu   toplu_sorgu(atiflar); `kalanlar` doldukça aynen yeniden; adaylar `atiflar`, metinleri `belgeler` olarak 1 çağrı; `kalanlar` doldukça aynen yeniden.

İş bitti: her atıfın hükmü var (kaynak ya da süre yüzünden yanıtsız kalan yok), `aday` beklenenlerin metni okundu ve yeni atıf doğrulandı. Hükmün beklenenden farklı çıkması tek başına işi bitmemiş yapmaz;
`uyusmazlik`a yazılır. Yalnız `aday` beklenene kapı «yok» demezse aday aranmaz ve taslak iki yolda da `aday_hukmu_farkli` ile bitmez.

Bitmeyen taslak atılmaz, nedeniyle yazılır. İki türü vardır:

    sınırı aşan   sınıra (bugun 15, toplu 6 çağrı) hiç beklemeden vardı: yavaşlık kaynağın değil aracındır. Bu bir ölçümdür; ortancaya, en aza ve en çoğa «> sınır» diye, bitenlerin hepsinden büyük girer.
    arızalı       hata aldı, sınıra kaynağı bekleyerek vardı ya da toplu iş hiç koşmadı (aylık okuma payı doldu, başka toplu iş sürüyor). Aracın sayısı değildir: hiçbir sayıya girmez.

K1 hükmü yalnız `toplu` yolunda verilir (`bugun` tabandır, eşiği yoktur). Sayılar son doğrulama dâhildir:

    TUTMADI       en kötü taslak 4 çağrıyı aştı (önbellek ne olursa olsun, başka taslak arızalı olsa da) ya da sıcak koşuda ortanca 2'yi aştı.
    ÖLÇÜLEMEDİ    kesin bir TUTMADI yok, ama 20 taslağın 20'si sayılmadı: arızalı var ya da koşu kısmi (`--taslak`).
    hüküm sıcak koşudan verilir   20 taslak sayıldı, en kötü ölçütü tuttu, ama koşu `--onbellek sicak` değil: ortanca ölçütü yalnız sıcağa uygulanır.
    TUTTU (sıcak koşu)   sıcak koşuda 20 taslak bitti, ikisi de tuttu. K1'in tamamı için soğuk koşunun da en kötü ≤ 4 vermesi gerekir; betik öbür koşuyu bilmez.

«Kaç yerine kaç» cümlesi iki yolun da 1–20'yi tek ve sıcak koşuda saydığı ölçümden kurulur.

`cagri` kapıya giden araç çağrısı, `tur` ajanın bir seferde yollayabileceği (birbirini beklemeyen) çağrı öbeğidir; yeniden sormak yeni turdur. Süreler ayrı yazılır, hiçbiri çağrı sayılmaz:

    sure_sn      yalnız çağrıların süresi. Betik çağrıları art arda yollar: öbek içi koşutluğu göstermez.
    bekleme_sn   kapı yanıt veremediği (kaynak ya da süre) için yeniden sormadan önce beklenen; ajan da bekler.
    aralik_sn    betiğin kaynağa saygı için koyduğu aralık (`ARALIK_SN`, taslaklar arasında `TASLAK_ARASI_SN`); ajan beklemez.

`kunye_dogrula` ve `toplu_sorgu` tek çağrıda birkaç kaynak isteği atar; onlar buradan aralanamaz, taslaklar arasındaki uzun aralık kovayı onlar için doldurur. Ayrı koşular birbirini bilmez: aralarına iki dakika koyun.

Çıktıda yalnız numara, sayı ve sabit adlar vardır: metin, atıf, konu, anahtar ve kapının adresi yazılmaz. Her taslaktan sonra yazılır; yarıda kesilen koşu ölçtüğünü kaybetmez. Var olan dosya ezilmez.

Çıkış kodu: 0 = sıcak koşuda tuttu (`bugun`da: 20 taslak sayıldı); 1 = K1 tutmadı; 2 = hüküm yok (ölçülemedi ya da koşu sıcak değil); 64 = kullanım hatası. «K1: …» satırı yazılmadan gelen 1, betiğin çökmesidir.
"""

import argparse
import json
import math
import os
import re
import statistics
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "kabul"))
import kabul  # noqa: E402

SET_YOLU = kabul.DEPO_KOKU / "contract" / "fixtures" / "toplu-taslaklar.json"
SINIR = {"bugun": 15, "toplu": 6}
SET_SAYISI = 20
ORTANCA_ESIGI, EN_KOTU_ESIGI = 2, 4  # K1 (tasarım §12): ortanca yalnız sıcak koşuda, en kötü ikisinde de
BEKLEME_SN = 120  # `kunye_dogrula`nın notu süre bitince en az bir, kaynağın engelinde en az iki dakika der; toplu dökümün «hız sınırı» süresi 45 sn'dir
ARALIK_SN = {"karar": 24, "mevzuat": 6}  # Bedesten'in karar kovası 22 sn'de bir jeton dolar
TASLAK_ARASI_SN = 110  # boş karar kovasının (5 jeton) dolma süresi: bir taslağın boşalttığı kova sonrakine ek çağrı yazdırmasın
CAGRI_AZAMI_SN = 50  # kapının araç başına süre sınırı (`ARAC_BUTCESI_MS`); yalnız `--kuru`nun üst ucu için
KAYNAKLAR = {"karar_ara": ("karar",), "karar_getir": ("karar",), "mevzuat_ara": ("mevzuat",), "mevzuat_getir": ("mevzuat",), "kunye_dogrula": ("karar", "mevzuat"), "toplu_sorgu": ("karar", "mevzuat")}
# Kapının geçici saydıkları (`gateway/src/kanarya.ts` `gecicimi`); öbürleri bu beklemeyle düzelmez (`baglanti_kesildi` devreyi en az 30 dakika açar).
# Zarf, bekçinin reddini kaynağın 429'undan ayırmaz: ikisi de `hiz_siniri`dir ve devre süresi (120 sn) kadar beklenir.
GECICI_SEBEP = re.compile(r"hiz_siniri|zaman_asimi|tr_isci_cevrimdisi|http_5[0-9]{2}")
BEKLETEN_SOZLER = ("hız sınırı", "yanıt vermiyor", "kapının hatası")  # `toplu_sorgu` dökümünün sabit sözleri (tasarım §8)
KOSMADI = "Toplu iş koşmadı:"  # neden işlerde değil çağrıda: hiçbiri koşmadı, aracın sayısı çıkmaz (`dokum.ts` `OZEL_SOZ`)
KOSMAMA_NEDENLERI = {"aylık arşiv okuma payı": "aylik_okuma_payi_doldu", "başka bir toplu iş": "baska_toplu_is_suruyor"}
YANITSIZ_KODLARI = ("butce_asildi", "kaynak_erisilemedi")
BEKLENEN_HUKUM = {"tutar": "tutar", "aday": "yok", "yakin_kayit": "uyusmaz", "tarih": "uyusmaz", "bilinmiyor": "bilinmiyor"}


def seti_oku() -> list[dict]:
    return json.loads(SET_YOLU.read_text(encoding="utf-8"))


class Bitmedi(Exception):
    """Taslağın ölçümü sürdürülemiyor; ileti sabit bir neden adıdır."""


class SanalSaat:
    """`time`ın yerine geçer: `--kuru` aynı aralık kuralını beklemeden yürütür."""

    def __init__(self) -> None:
        self._an = 0.0

    def monotonic(self) -> float:
        return self._an

    def sleep(self, sn: float) -> None:
        self._an += sn


class Aralik:
    """Aynı kaynağa giden çağrılar arasındaki en az süre, öncekinin bitişinden sayılır. Bütün koşuda tek nesnedir: taslak değişince sıfırlanmaz."""

    def __init__(self, saat=None) -> None:
        self._saat = saat or time
        self._son: dict[str, float] = {}

    def bekle(self, arac: str, *, ilk: bool) -> float:
        """Sıradaki çağrıdan önce bekler; beklenen süreyi verir. `ilk`: taslağın ilk çağrısı."""
        simdi = self._saat.monotonic()
        sn = max((self._son[k] + (TASLAK_ARASI_SN if ilk else ARALIK_SN[k]) - simdi for k in KAYNAKLAR[arac] if k in self._son), default=0)
        if sn <= 0:
            return 0
        self._saat.sleep(sn)
        return sn

    def bitti(self, arac: str) -> None:
        self._son |= dict.fromkeys(KAYNAKLAR[arac], self._saat.monotonic())


class Sayac:
    """Kapıya giden her çağrıyı sayar; sınırdan sonra çağrı yollamaz."""

    def __init__(self, istemci, sinir: int, aralik: Aralik) -> None:
        self._istemci, self._sinir, self._aralik = istemci, sinir, aralik
        self.cagri = self.tur = 0
        self.sure_sn = self.bekleme_sn = self.aralik_sn = 0.0

    def cagir(self, arac: str, girdi: dict) -> dict:
        if self.cagri >= self._sinir:
            raise Bitmedi("cagri_siniri")
        self.aralik_sn += self._aralik.bekle(arac, ilk=self.cagri == 0)
        self.cagri += 1
        basla = time.monotonic()
        try:
            sonuc = self._istemci.arac_cagir(arac, girdi)
        except kabul.MCPHatasi as h:
            print(f"  {arac}: {h}", file=sys.stderr, flush=True)  # MCPHatasi iletisi anahtar ve sorgu taşımaz
            raise Bitmedi("iletisim_hatasi") from None
        finally:
            self.sure_sn += time.monotonic() - basla
            self._aralik.bitti(arac)
        if sonuc.hata or sonuc.zarf is None:
            raise Bitmedi("arac_hatasi")
        return sonuc.zarf

    def bekle(self) -> None:
        if self.cagri < self._sinir:  # sınır dolduysa ardından çağrı gelmez
            self.bekleme_sn += BEKLEME_SN
            time.sleep(BEKLEME_SN)

    def obek(self, istekler: list[tuple[str, dict]]) -> list[dict]:
        """Birbirini beklemeyen çağrılar bir turdur. Kaynağı geçici olarak yanıt vermeyenler beklenip yeni turda yeniden sorulur; kalıcı arızada ajan durur."""
        zarflar: list[dict] = [{}] * len(istekler)
        sorulan = list(range(len(istekler)))
        while sorulan:
            self.tur += 1
            for i in sorulan:
                zarflar[i] = self.cagir(*istekler[i])
            sorulan = [i for i in sorulan if zarflar[i].get("durum") == "kaynak_erisilemedi"]
            if any(not GECICI_SEBEP.fullmatch(zarflar[i].get("sebep") or "") for i in sorulan):
                raise Bitmedi("kaynak_erisilemedi")
            if sorulan:
                self.bekle()
        return zarflar


# --- hüküm ve aday -------------------------------------------------------------------------------------------------------


def hukum(d: dict) -> str:
    """`kunye_dogrula` sonucunun türü. Uyuşmazlığın yakın kayıt mı tarih mi olduğu yapıda yazmaz, yalnız nottadır."""
    if d.get("kunye_eslesir") is False:
        return "uyusmaz"
    if d.get("var") is False:
        return "yok"
    if d.get("var") is True:
        return "tutar"
    return "yanitsiz" if d.get("hata_kodu") in YANITSIZ_KODLARI else "bilinmiyor"


@dataclass(frozen=True)
class Aday:
    atif: dict  # `kunye_dogrula.atiflar` öğesi
    yazim: str  # `toplu_sorgu.atiflar[].atif`
    belge: dict  # metnini getiren girdi: `tr_uri` ya da `kimlik` + `sorgu`


ONEKLER = {"ek": "ek", "gecici": "geçici", "muvakkat": "muvakkat", "mukerrer": "mükerrer", "ek_gecici": "ek geçici"}
MADDE_NO = re.compile(r"(?:(ek_gecici|ek|gecici|muvakkat|mukerrer)_)?(\d+)(?:_(\w{1,3}))?")  # arşivin parça numarası: "49", "5_a", "gecici_5", "mukerrer_20_b"


def _madde_adayi(kayit: dict) -> Aday | None:
    no = kayit.get("mevzuat_no")
    for m in kayit.get("eslesen_maddeler") or []:
        uri, parca = m.get("tr_uri") or "", MADDE_NO.fullmatch(m.get("madde_no") or "")
        if not uri.startswith("tr://kanun/") or parca is None:
            continue
        onek = ONEKLER.get(parca[1], "")
        sayi = parca[2] + (f"/{parca[3].replace('i', 'İ').replace('ı', 'I').upper()}" if parca[3] else "")
        return Aday({"tur": "kanun", "no": no, "madde": f"{onek} {sayi}".strip()}, " ".join(f"{no} sayılı Kanun {onek} m. {sayi}".split()), {"tr_uri": uri})
    return None


def _karar_adayi(kayit: dict, konu: str) -> Aday | None:
    if kayit.get("mahkeme") not in ("Yargıtay", "Danıştay") or not all(kayit.get(a) for a in ("kimlik", "daire", "esas_no", "karar_no")):
        return None
    atif = {"tur": "karar", **{a: kayit[a] for a in ("mahkeme", "daire", "esas_no", "karar_no")}}
    yazim = f"{atif['mahkeme']} {atif['daire']} {atif['esas_no']} E. {atif['karar_no']} K."
    if tarih := kayit.get("karar_tarihi"):
        atif["tarih"] = tarih
        yazim += f" {'.'.join(reversed(tarih.split('-')))} T."
    return Aday(atif, yazim, {"kimlik": kayit["kimlik"], "sorgu": konu})


def ilk_aday(kayitlar: list[dict], konu: str) -> Aday | None:
    """Arama sonucunda atıf yapılabilecek ilk kayıt: adresi olan kanun maddesi ya da numarası okunan yüksek yargı kararı."""
    for k in kayitlar:
        aday = _madde_adayi(k) if k.get("tip") == "mevzuat" else _karar_adayi(k, konu) if k.get("tip") == "karar" else None
        if aday is not None:
            return aday
    return None


# --- iki yol -------------------------------------------------------------------------------------------------------------

Olcum = tuple[dict[str, str], list[str]]  # atıfın adı → hüküm; bitmeme nedenleri


# Setteki kısa adlar (ilk sözcük). Numarayla yazılan kanun kendi numarasıdır.
KANUN_NO = {"TBK": "6098", "TMK": "4721", "HMK": "6100", "CMK": "5271", "TCK": "5237", "KVKK": "6698", "İİK": "2004", "TTK": "6102", "SMK": "6769", "TKHK": "6502", "KMK": "634", "İYUK": "2577", "Anayasa": "2709", "İş": "4857", "Bankacılık": "5411", "Siber": "7545"}
MADDE_YAZIMI = re.compile(rf"(\S+).*?(?: ({'|'.join(sorted(ONEKLER.values(), key=len, reverse=True))}))? m\. (\S+)")


def _ayni_atif(atif: dict, yazim: str) -> bool:
    """Kapının hüküm verdiği atıf, sorulan atıf mı: kararda esas ve karar no, kanunda kanun numarası ve madde (önekiyle)."""
    if atif["tur"] == "karar":
        return f" {atif['esas_no']} E. {atif['karar_no']} K." in yazim
    m = MADDE_YAZIMI.fullmatch(yazim)
    return m is not None and (atif["no"], atif["madde"]) == (KANUN_NO.get(m[1], m[1]), f"{m[2] or ''} {m[3]}".strip())


def _dogrula(s: Sayac, girdi: dict, yazimlar: list[str]) -> list[str]:
    """`kunye_dogrula`; hükmü eksik atıf kaldıkça yalnız onları yeniden sorar. Hükümler `yazimlar` sırasındadır."""
    hukumler: list[dict] = [{}] * len(yazimlar)
    sorulan = list(range(len(yazimlar)))
    while True:
        s.tur += 1
        sonuclar = s.cagir("kunye_dogrula", girdi).get("sonuclar") or []
        # Sıra kayarsa hüküm yanlış atıfa yazılır: yanıttaki atıfın numarası sorulanınki olmalı.
        if len(sonuclar) != len(sorulan) or not all(_ayni_atif(d["atif"], yazimlar[i]) for i, d in zip(sorulan, sonuclar)):
            raise Bitmedi("yanit_eslesmedi")
        for i, d in zip(sorulan, sonuclar):
            hukumler[i] = d
        sorulan = [i for i in sorulan if hukum(hukumler[i]) == "yanitsiz"]
        if not sorulan:
            return [hukum(d) for d in hukumler]
        s.bekle()
        girdi = {"atiflar": [{k: v for k, v in hukumler[i]["atif"].items() if k != "metindeki"} for i in sorulan]}


def _aday_aramasi(a: dict) -> tuple[str, dict]:
    if " E. " not in a["atif"]:
        return "mevzuat_ara", {"ifade": a["konu"]}
    alan = "idare" if a["atif"].startswith("Danıştay") else "ceza" if " CD " in a["atif"] else "hukuk"
    return "karar_ara", {"metin": f'"{a["konu"]}"', "alan": [alan]}


def _aranacaklar(atiflar: list[dict], gelen: dict[str, str]) -> tuple[list[dict], list[str]]:
    """Aday, `aday` beklenen ve kapının «yok» dediği atıf için aranır. Toplu araç adayı yalnız «yok»ta getirir; bugünkü yol da aynı atıfları arar."""
    beklenen = [a for a in atiflar if a["beklenen"] == "aday"]
    aranan = [a for a in beklenen if gelen.get(a["ad"]) == "yok"]
    return aranan, [] if len(aranan) == len(beklenen) else ["aday_hukmu_farkli"]


def bugun_yolu(s: Sayac, taslak: dict) -> Olcum:
    atiflar = taslak["atiflar"]
    gelen = dict(zip([a["ad"] for a in atiflar], _dogrula(s, {"metin": taslak["metin"]}, [a["atif"] for a in atiflar])))
    aranan, nedenler = _aranacaklar(atiflar, gelen)
    adaylar = [ilk_aday(z.get("sonuclar") or [], a["konu"]) for a, z in zip(aranan, s.obek([_aday_aramasi(a) for a in aranan]))]
    if None in adaylar:
        nedenler.append("aday_bulunamadi")
    secilen = [a for a in adaylar if a is not None]
    if secilen:
        if not all(z.get("belgeler") for z in s.obek([("mevzuat_getir" if "tr_uri" in a.belge else "karar_getir", a.belge) for a in secilen])):
            nedenler.append("aday_okunamadi")
        if set(_dogrula(s, {"atiflar": [a.atif for a in secilen]}, [a.yazim for a in secilen])) != {"tutar"}:
            nedenler.append("aday_dogrulanamadi")
    return gelen, nedenler


def _topla(s: Sayac, girdi: dict) -> list[tuple[dict, dict]]:
    """`toplu_sorgu`; `kalanlar` doldukça onu aynen yollar. Dönüş: (yollanan iş, `toplu_is` sonucu)."""
    isler: list[tuple[dict, dict]] = []
    yazimlar = {a["ad"]: a["atif"] for a in girdi["atiflar"]}
    while True:
        yollanan = {x["ad"]: x for liste in ("atiflar", "aramalar", "belgeler") for x in girdi.get(liste) or []}
        s.tur += 1
        zarf = s.cagir("toplu_sorgu", girdi)
        satirlar = (zarf.get("dokum") or {}).get("satirlar") or []
        if kosmadi := next((x for x in satirlar if x.startswith(KOSMADI)), None):
            raise Bitmedi(next((ad for soz, ad in KOSMAMA_NEDENLERI.items() if soz in kosmadi), "toplu_is_kosmadi"))
        isler += [(yollanan[i["ad"]], i) for i in zarf.get("sonuclar") or [] if i.get("tip") == "toplu_is" and i.get("ad") in yollanan]
        if any(i.get("dogrulama") and not _ayni_atif(i["dogrulama"]["atif"], yazimlar.get(i["ad"], "")) for _, i in isler):
            raise Bitmedi("yanit_eslesmedi")
        if not zarf.get("kalanlar"):
            return isler
        girdi = zarf["kalanlar"]
        if any(soz in x for soz in BEKLETEN_SOZLER for x in satirlar):
            s.bekle()


def toplu_yolu(s: Sayac, taslak: dict) -> Olcum:
    atiflar = taslak["atiflar"]
    isler = _topla(s, {"atiflar": [{k: a[k] for k in ("ad", "atif", "konu")} for a in atiflar]})
    gelen = {i["ad"]: hukum(i["dogrulama"]) for _, i in isler if i.get("dogrulama")}
    nedenler = [] if all(gelen.get(a["ad"], "yanitsiz") != "yanitsiz" for a in atiflar) else ["hukum_eksik"]

    def kayitlar(a: dict) -> list[dict]:
        """Atıfın kendi satırındaki adaylar; sığmadıysa `kalanlar`ın arama olarak yazdığı işin kayıtları (atıfına konusundan bağlanır: set konuları taslakta tekildir)."""
        kendi = [k for _, i in isler if i["ad"] == a["ad"] for k in (i.get("adaylar") or {}).get("kayitlar") or []]
        return kendi or [k for is_, i in isler if any(isinstance(v, str) and v.strip('"') == a["konu"] for v in (is_.get("girdi") or {}).values()) for k in i.get("kayitlar") or []]

    aranan, farkli = _aranacaklar(atiflar, gelen)
    nedenler += farkli
    adaylar = [ilk_aday(kayitlar(a), a["konu"]) for a in aranan]
    if None in adaylar:
        nedenler.append("aday_bulunamadi")
    secilen = [a for a in adaylar if a is not None]
    if secilen:
        isler = _topla(s, {"atiflar": [{"ad": f"y{n}", "atif": a.yazim} for n, a in enumerate(secilen, 1)], "belgeler": [{"ad": f"b{n}", **a.belge} for n, a in enumerate(secilen, 1)]})
        if len({i["ad"] for _, i in isler if i.get("belge_sirasi") is not None}) != len(secilen):
            nedenler.append("aday_okunamadi")
        if len({i["ad"] for _, i in isler if i.get("dogrulama") and hukum(i["dogrulama"]) == "tutar"}) != len(secilen):
            nedenler.append("aday_dogrulanamadi")
    return gelen, nedenler


YOLLAR = {"bugun": bugun_yolu, "toplu": toplu_yolu}


# --- ölçüm ve çıktı --------------------------------------------------------------------------------------------------------


def taslagi_olc(istemci_kur: Callable[[], object], yol: str, taslak: dict, aralik: Aralik) -> dict:
    """Bir taslağı kendi oturumunda ölçer: süresi istemcide dolan toplu iş sunucuda sürebilir, sonraki taslağa «meşgul» denmesin."""
    istemci = istemci_kur()
    s = Sayac(istemci, SINIR[yol], aralik)
    gelen: dict[str, str] | None = None
    try:
        istemci.baslat()
        gelen, nedenler = YOLLAR[yol](s, taslak)
    except Bitmedi as b:
        nedenler = [str(b)]
    except kabul.MCPHatasi as h:
        print(f"  oturum açılamadı: {h}", file=sys.stderr, flush=True)
        nedenler = ["iletisim_hatasi"]
    finally:
        istemci.kapat()
    return {
        "no": taslak["no"],
        "atif": len(taslak["atiflar"]),
        "cagri": s.cagri,
        "tur": s.tur,
        "sure_sn": round(s.sure_sn, 1),
        "bekleme_sn": round(s.bekleme_sn),
        "aralik_sn": round(s.aralik_sn),
        "bitti": not nedenler,
        "neden": nedenler,
        # Yarıda kalan taslakta hükümler tam değildir: karşılaştırılmaz (`null`), «uyuşmazlık yok» denmez.
        "uyusmazlik": None if gelen is None else [{"ad": a["ad"], "beklenen": a["beklenen"], "gelen": g} for a in taslak["atiflar"] if (g := gelen.get(a["ad"], "yanitsiz")) != BEKLENEN_HUKUM[a["beklenen"]]],
    }


def _siniri_asti(t: dict) -> bool:
    """Sınıra beklemeden varan taslak ölçülmüştür. Beklediyse çağrıyı kaynak harcatmış olabilir: arızalı sayılır."""
    return t["neden"] == ["cagri_siniri"] and not t["bekleme_sn"]


def _yaz(degerler: list[float], sinir: int) -> int | float | str:
    """Değerlerin ortalaması. Biri sınırı aşansa (`inf`) gerçek sayı bilinmez: sınır yerine konur ve «> …» yazılır."""
    taban = sum(min(x, sinir) for x in degerler) / len(degerler)
    yazim = int(taban) if taban == int(taban) else taban
    return f"> {yazim}" if math.inf in degerler else yazim


def _k1(sayilan: list[float], yol: str, onbellek: str | None, yazilan: dict) -> tuple[str, str]:
    """Hüküm ve gerekçesi."""
    eksik = SET_SAYISI - len(sayilan)
    if yol == "toplu":
        dusen = [f"en çok {yazilan['cagri_en_cok']}, ölçüt ≤ {EN_KOTU_ESIGI}"] if max(sayilan, default=0) > EN_KOTU_ESIGI else []
        # Sayılmayan taslaklar 0 çağrıda bitseydi bile ortanca eşiği aşıyorsa hüküm kesindir; 20'si de sayıldıysa bu, ortancanın kendisidir.
        if onbellek == "sicak" and statistics.median([*sayilan, *[0] * eksik]) > ORTANCA_ESIGI:
            dusen.append(f"ortanca {yazilan['cagri_ortanca']}, ölçüt ≤ {ORTANCA_ESIGI}")
        if dusen:
            return "TUTMADI", "; ".join(dusen)
    if eksik:
        return "ÖLÇÜLEMEDİ", f"sayılan {len(sayilan)} / {SET_SAYISI}; 20 taslağın 20'si tek koşuda sayılmalı"
    if yol == "bugun":
        return "eşik yok", "bugünkü yol tabandır"
    if onbellek != "sicak":
        return "hüküm sıcak koşudan verilir", f"bu koşuda en kötü ölçütü (≤ {EN_KOTU_ESIGI}) tuttu"
    return "TUTTU (sıcak koşu)", f"ortanca ≤ {ORTANCA_ESIGI}, en çok ≤ {EN_KOTU_ESIGI}; soğuk koşunun da en kötü ≤ {EN_KOTU_ESIGI} vermesi gerekir"


CIKIS = {"TUTTU (sıcak koşu)": 0, "eşik yok": 0, "TUTMADI": 1, "ÖLÇÜLEMEDİ": 2, "hüküm sıcak koşudan verilir": 2}


def ozetle(olculen: list[dict], yol: str, onbellek: str | None) -> dict:
    asan = [t["no"] for t in olculen if _siniri_asti(t)]
    bitenler = [t["cagri"] for t in olculen if t["bitti"]]
    sayilan = sorted([*bitenler, *[math.inf] * len(asan)])
    orta = [statistics.median_low(sayilan), statistics.median_high(sayilan)] if sayilan else []
    yazilan = {ad: _yaz(d, SINIR[yol]) if sayilan else None for ad, d in (("cagri_ortanca", orta), ("cagri_en_az", sayilan[:1]), ("cagri_en_cok", sayilan[-1:]))}
    k1, neden = _k1(sayilan, yol, onbellek, yazilan)
    return {
        "taslak": len(olculen),
        "biten": len(bitenler),
        "sinir_asan": asan,
        "arizali": [t["no"] for t in olculen if not t["bitti"] and t["no"] not in asan],
        "k1": k1,
        "k1_neden": neden,
        **yazilan,
        "uyusmazlik": sum(len(t["uyusmazlik"] or []) for t in olculen),
        "karsilastirilamayan": sum(t["uyusmazlik"] is None for t in olculen),
    }


def sorunsuz_cagrilar(yol: str, taslak: dict) -> list[str]:
    """Hiçbir şey yinelenmezse sırayla giden araçlar (aday aramayla aynı türden çıkarsa)."""
    if yol == "toplu":
        return ["toplu_sorgu"] * 2
    aramalar = [_aday_aramasi(a)[0] for a in taslak["atiflar"] if a["beklenen"] == "aday"]
    return ["kunye_dogrula", *aramalar, *(a.replace("_ara", "_getir") for a in aramalar), "kunye_dogrula"]


def tahmin(yol: str, taslaklar: list[dict], cagri_sn: float) -> float:
    """Sorunsuz koşunun süresi (sn): gerçek aralık kuralı, her çağrı `cagri_sn` sürer sayılarak."""
    saat = SanalSaat()
    aralik = Aralik(saat)
    for t in taslaklar:
        for n, arac in enumerate(sorunsuz_cagrilar(yol, t)):
            aralik.bekle(arac, ilk=n == 0)
            saat.sleep(cagri_sn)
            aralik.bitti(arac)
    return saat.monotonic()


def taslak_araligi(yazim: str) -> list[int]:
    """`1-20`, `11-13` ya da `7`."""
    m = re.fullmatch(r"(\d{1,2})(?:-(\d{1,2}))?", yazim)
    ilk, son = (int(m[1]), int(m[2] or m[1])) if m else (0, 0)
    if not 1 <= ilk <= son <= 20:
        raise argparse.ArgumentTypeError("1 ile 20 arasında bir numara ya da aralık olmalı (örn. 1-10)")
    return list(range(ilk, son + 1))


def _argumanlar() -> argparse.ArgumentParser:
    a = kabul._Ayrac(prog="say.py", description="toplu_sorgu K1 ölçümü: taslak başına çağrı sayısı. Kapıya gerçek sorgu atar.", epilog=f"Anahtar yalnız {kabul.TOKEN_ORTAMI} ortam değişkeninden okunur.", allow_abbrev=False)
    a.add_argument("--mcp-url", help="kapının MCP adresi (https://…/mcp)")
    a.add_argument("--yol", required=True, choices=sorted(YOLLAR), help="bugun: tekli araçlar; toplu: toplu_sorgu")
    a.add_argument("--taslak", type=taslak_araligi, default=taslak_araligi("1-20"), help="taslak numarası ya da aralığı (varsayılan 1-20)")
    a.add_argument("--onbellek", choices=("soguk", "sicak"), help="kapının önbelleği bu taslaklar için soğuk mu sıcak mı; betik bunu bilemez. K1'in ortanca ölçütü yalnız sicak koşuda hükme bağlanır")
    a.add_argument("--cikti", type=Path, help="sonucun yazılacağı JSON dosyası (var olan dosya ezilmez)")
    a.add_argument("--kuru", action="store_true", help="çağrı atmaz: sorunsuz koşunun tahminî süresini yazar (--mcp-url, --cikti ve anahtar gerekmez)")
    return a


def main(argv: list[str] | None = None) -> int:
    kabul._konsolu_utf8()
    ayrac = _argumanlar()
    a = ayrac.parse_args(argv)
    taslaklar = [t for t in seti_oku() if t["no"] in a.taslak]
    if a.kuru:
        en_az, en_cok = (math.ceil(tahmin(a.yol, taslaklar, sn) / 60) for sn in (0, CAGRI_AZAMI_SN))
        print(f"{a.yol}, {len(taslaklar)} taslak, {sum(len(sorunsuz_cagrilar(a.yol, t)) for t in taslaklar)} çağrı: en az {en_az}, en çok {en_cok} dakika (sorunsuz koşu; alt uç yalnız aralıklar, üst uç her çağrı {CAGRI_AZAMI_SN} sn). Çağrı atılmadı.")
        return 0
    if not a.mcp_url or not a.cikti:
        ayrac.error("--mcp-url ve --cikti gerekli (yalnız --kuru ile verilmeyebilir)")
    anahtar = (os.environ.get(kabul.TOKEN_ORTAMI) or "").strip()
    if not anahtar:
        print(f"hata: anahtar yok. {kabul.TOKEN_ORTAMI} ortam değişkenini ayarlayın.", file=sys.stderr)
        return kabul.CIKIS_KULLANIM
    if a.cikti.exists():
        print("hata: çıktı dosyası zaten var; önceki ölçüm ezilmez, başka ad verin.", file=sys.stderr)
        return kabul.CIKIS_KULLANIM

    def istemci_kur():
        return kabul.MCPIstemci(a.mcp_url, anahtar)

    a.cikti.parent.mkdir(parents=True, exist_ok=True)
    zaman = kabul._simdi().isoformat(timespec="seconds")
    aralik = Aralik()
    olculen: list[dict] = []
    for taslak in taslaklar:
        try:
            olculen.append(taslagi_olc(istemci_kur, a.yol, taslak, aralik))
        except kabul.MCPHatasi as h:  # istemci kurulamadı: adres geçersiz
            print(f"hata: {h}", file=sys.stderr)
            return kabul.CIKIS_KULLANIM
        ozet = ozetle(olculen, a.yol, a.onbellek)
        a.cikti.write_text(json.dumps({"yol": a.yol, "zaman": zaman, "onbellek": a.onbellek, "sinir": SINIR[a.yol], "ozet": ozet, "taslaklar": olculen}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
        son = olculen[-1]
        print(f"taslak {son['no']}: {son['cagri']} çağrı, {son['tur']} tur, {son['sure_sn']} sn, {'bitti' if son['bitti'] else 'BİTMEDİ: ' + ', '.join(son['neden'])}", flush=True)
    sayilar = "çağrı sayısı yok" if ozet["cagri_ortanca"] is None else f"ortanca {ozet['cagri_ortanca']}, en az {ozet['cagri_en_az']}, en çok {ozet['cagri_en_cok']} çağrı (son doğrulama dâhil)"
    print(f"biten {ozet['biten']} / {SET_SAYISI}, sınırı aşan {len(ozet['sinir_asan'])}, arızalı {len(ozet['arizali'])}; {sayilar}; uyuşmazlık {ozet['uyusmazlik']}; önbellek: {a.onbellek or 'belirtilmedi'}")
    print(f"K1: {ozet['k1']} ({ozet['k1_neden']})")
    return CIKIS[ozet["k1"]]


if __name__ == "__main__":
    sys.exit(main())
