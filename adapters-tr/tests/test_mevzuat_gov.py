"""mevzuat.gov.tr adaptörü testleri (Task 9): `hukuk_tr/adaptorler/mevzuat_gov.py`.

Hiçbir test gerçek bir siteye gitmez (Cumhurbaşkanlığı WAF'ı geliştirici IP'sini bir kez engelledi; ölçüm raporu, 4. tur):

- HTTP katmanı `httpx.MockTransport` ile taklit edilir (istemci manifestten kurulur, kova ve saat sahtedir);
- `gercek_ag_yok` fixture'ı ad çözümlemeyi ve `socket.create_connection`'ı yasaklar;
- fixture'lar `tests/fixtures/mevzuat_gov/sentetik_*`: uydurma içeriktir. Iframe sayfası UTF-8 BAYTLARIYLA, `<meta charset=windows-1254>`
  ile saklanır (ölçülen ters beyan).

Yanıt alan adları (`data`, `recordsFiltered`, `mevzuatNo`, `mevAdi` ...) 23 Aralık 2026 gerçek yanıtıyla doğrulandı; testler adları adaptörün adlandırılmış sabitlerinden okur.
"""

import base64
import hashlib
import importlib
import inspect
import json
import logging
import subprocess
import sys
import threading
import time
from datetime import date

import httpx
import pytest
from bedesten_yardimci import KOK, MANIFESTLER, TESTLER, UA, Hat, govde_dogrulayici, isci_sema, json_yanit
from jsonschema import Draft202012Validator

from hukuk_tr import kayit
from hukuk_tr import zarf as zr
from hukuk_tr.adaptorler import mevzuat_gov as mg
from hukuk_tr.http import KovaKayitDefteri
from hukuk_tr.manifest import manifest_yukle
from hukuk_tr.zarf import BILINEN_UYARILAR, HAM_B64_AZAMI_BAYT, AdaptorHatasi, AramaSonucu, Belge, MevzuatKunye

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")

FIXTURELER = TESTLER / "fixtures" / "mevzuat_gov"
TEST_MANIFESTI = MANIFESTLER / "mevzuat_gov.yaml"
GERCEK_MANIFEST = KOK / "sources" / "mevzuat_gov.yaml"

TABAN = "https://www.mevzuat.gov.tr"
ARAMA_URL = f"{TABAN}/Anasayfa/MevzuatDatatable"
METIN_URL = f"{TABAN}/anasayfa/MevzuatFihristDetayIframe?MevzuatTur=1&MevzuatNo=9001&MevzuatTertip=5"
VURGU = "<span style='background-color:yellow'>{}</span>"

_YOK = object()  # `_oge(alan=_YOK)`: alan yanıtta hiç bulunmaz


def fixture(ad: str):
    return json.loads((FIXTURELER / ad).read_text(encoding="utf-8"))


def fixture_bayt(ad: str) -> bytes:
    return (FIXTURELER / ad).read_bytes()


@pytest.fixture
def kovalar(saat):
    return KovaKayitDefteri(saat=saat, uyku=saat.uyku)


@pytest.fixture
def hat_yap(kovalar, saat):
    def yap(*yanitlar: httpx.Response, manifest=TEST_MANIFESTI) -> Hat:
        return Hat(kovalar, saat, *yanitlar, manifest=manifest)

    return yap


def json_ham(govde) -> httpx.Response:
    """Herhangi bir JSON değerini (`null`, liste dahil) gövde olarak taşıyan 200 yanıtı."""
    return httpx.Response(200, content=json.dumps(govde).encode("utf-8"), headers={"content-type": "application/json"})


def html_yanit(bayt: bytes | str, kod: int = 200) -> httpx.Response:
    icerik = bayt.encode("utf-8") if isinstance(bayt, str) else bayt
    return httpx.Response(kod, content=icerik, headers={"content-type": "text/html"})


def _oge(**alanlar) -> dict:
    """Tek arama satırı (varsayılan: geçerli bir Kanun); `_YOK` değeri alanı siler. Anahtarlar adaptörün sabitlerinden gelir."""
    temel = {
        mg.OGE_NO_ALANI: 9001,
        mg.OGE_AD_ALANI: "Sentetik Kanun",
        mg.OGE_TERTIP_ALANI: 5,
        mg.OGE_TUR_ALANI: 1,
    }
    return {k: v for k, v in {**temel, **alanlar}.items() if v is not _YOK}


def _arama(*ogeler, toplam=None) -> httpx.Response:
    return json_yanit({"draw": 1, "recordsTotal": 852, mg.TOPLAM_ANAHTARI: len(ogeler) if toplam is None else toplam, mg.LISTE_ANAHTARI: list(ogeler)})


def istek_govdesi(istek: httpx.Request) -> dict:
    return json.loads(istek.content.decode("utf-8"))


# --- brief testleri: arama ---------------------------------------------------------------------------


async def test_ifade_base64_gonderilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    await mg.ara(hat.istemci, ifade="  Türk Borçlar Kanunu  ", tur=1)  # kırpılır, sonra Base64(UTF-8)
    istek = hat.istekler[0]
    assert (istek.method, str(istek.url)) == ("POST", ARAMA_URL)
    assert istek.headers["content-type"] == "application/json"  # ölçülen çağrı JSON'dı
    assert istek.headers["user-agent"] == UA
    govde = istek_govdesi(istek)
    assert govde == {
        "draw": 1,
        "start": 0,
        "length": 10,
        "parameters": {"MevzuatTur": 1, "AranacakIfade": "VMO8cmsgQm9yw6dsYXIgS2FudW51", "AranacakYer": "Baslik", "GenelArama": True},
    }  # ölçülen çağrıdaki Base64 (tools/olcum/hedefler.yaml `mevzuat_gov_ara`)
    assert base64.b64decode(govde["parameters"]["AranacakIfade"], validate=True).decode("utf-8") == "Türk Borçlar Kanunu"
    assert "Türk" not in istek.content.decode("utf-8") and "Borçlar" not in istek.content.decode("utf-8")  # düz metin gitmez
    assert type(govde["parameters"]["MevzuatTur"]) is int and govde["parameters"]["GenelArama"] is True


@pytest.mark.parametrize("ifade", ["???", "ab", "a", "çğış", "şşşşş", "x" * 250, "Kanun\u00a0Adı"])
async def test_ifade_standart_base64_dolgulu(hat_yap, ifade):
    hat = hat_yap(_arama())
    await mg.ara(hat.istemci, ifade=ifade if len(ifade) >= 2 else ifade + "b", tur=1)
    gonderilen = istek_govdesi(hat.istekler[0])["parameters"]["AranacakIfade"]
    beklenen = base64.b64encode((ifade if len(ifade) >= 2 else ifade + "b").strip().encode("utf-8")).decode("ascii")
    assert gonderilen == beklenen  # standart alfabe (`+`, `/`) ve `=` dolgusu; urlsafe değil
    assert len(gonderilen) % 4 == 0


async def test_ifade_urlsafe_olmayan_alfabe_kullanilir(hat_yap):
    hat = hat_yap(_arama())
    await mg.ara(hat.istemci, ifade="???", tur=1)
    assert istek_govdesi(hat.istekler[0])["parameters"]["AranacakIfade"] == "Pz8/"  # `_` değil `/`


async def test_vurgu_yoksa_filtre_yok_sayildi_uyarisi(hat_yap):
    hat = hat_yap(_arama(_oge(), _oge(**{mg.OGE_NO_ALANI: 9002, mg.OGE_AD_ALANI: "İkinci Kanun"})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert sonuc.toplam == 2 and len(sonuc.ogeler) == 2
    assert sonuc.uyarilar == ["filtre_yok_sayildi"]
    assert "filtre_yok_sayildi" in BILINEN_UYARILAR


async def test_vurgu_varsa_filtre_yok_sayildi_uyarisi_yok(hat_yap):
    hat = hat_yap(_arama(_oge(**{mg.OGE_AD_ALANI: VURGU.format("Kira") + " Kanunu"}), _oge(**{mg.OGE_NO_ALANI: 9002})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)  # tek bir başlıkta vurgu yeter
    assert sonuc.uyarilar == []


@pytest.mark.parametrize(
    ("yanit", "uyarilar"),
    [
        (_arama(), []),  # sonuç yok
        (_arama(toplam=40), []),  # sayfa sınırı aşıldı: boş sayfa "vurgu yok" kanıtı değildir
        (_arama(_oge(**{mg.OGE_AD_ALANI: None}), toplam=3), ["ayristirma_kaymasi_olasi"]),  # başlıksız öğe: kanıt yok, yalnız kayma
        (_arama(_oge(), toplam=3), ["filtre_yok_sayildi"]),  # tek başlık ve vurgu yok: toplam kaynağınkidir (3) ama sayfada kanıt var
    ],
    ids=["sonuc_yok", "bos_sayfa", "basliksiz_oge", "vurgusuz_baslik"],
)
async def test_filtre_yok_sayildi_yalniz_sonuc_ve_baslik_varken(hat_yap, yanit, uyarilar):
    hat = hat_yap(yanit)
    assert (await mg.ara(hat.istemci, ifade="kira", tur=1, sayfa=9)).uyarilar == uyarilar


async def test_vurgu_spanlari_temizlenir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await mg.ara(hat.istemci, ifade="sentetik", tur=1)
    assert [k.ad for k in sonuc.ogeler] == ["SENTETİK ÖRNEK KANUN", "SENTETİK İKİNCİ KANUN", "SENTETİK ÜÇÜNCÜ & DÖRDÜNCÜ KANUN"]
    seri = sonuc.model_dump_json().lower()
    assert "<span" not in seri and "</span" not in seri and "background" not in seri and "yellow" not in seri
    assert sonuc.uyarilar == []  # vurgu var: süzgeç uygulanmış


@pytest.mark.parametrize(
    "acilis",
    [
        "<span style='background-color:yellow'>",
        '<span style="background-color:yellow">',
        "<span style=background-color:yellow>",
        "<span style='background-color: yellow'>",
        "<span style = 'background-color : yellow' >",
        "<span  style='background-color:yellow;'>",
        "<span style='background-color:yellow ; '>",
        "<SPAN STYLE='BACKGROUND-COLOR:YELLOW'>",
        "<Span Style='Background-Color:Yellow'>",
        "<span\tstyle='background-color:yellow'\n>",
    ],
)
@pytest.mark.parametrize("kapanis", ["</span>", "</SPAN>", "</span >", "</Span\n>"])
async def test_vurgu_bicimleri_tolere_edilir(hat_yap, acilis, kapanis):
    ad = f"{acilis}Kira{kapanis} Kanunu {acilis}Şirket{kapanis}"
    hat = hat_yap(_arama(_oge(**{mg.OGE_AD_ALANI: ad})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert [k.ad for k in sonuc.ogeler] == ["Kira Kanunu Şirket"]
    assert sonuc.uyarilar == []  # her biçim vurgu sayılır


@pytest.mark.parametrize(
    ("ham", "beklenen"),
    [
        ("Düz Başlık", "Düz Başlık"),
        ("<b>Kalın</b> <i>eğik</i> başlık", "Kalın eğik başlık"),
        (VURGU.format("<b>İç</b>") + " etiket", "İç etiket"),  # iç içe etiket: sarmalayıcı kalmaz
        ("<span class='x'>Başka</span> span", "Başka span"),
        ("<span style='color:red'>Kırmızı</span> yazı", "Kırmızı yazı"),
        ("Kanun &amp; Yönetmelik &lt;A&gt;", "Kanun & Yönetmelik <A>"),
        ("A&nbsp;&nbsp;B\u00a0C", "A B C"),
        ("Gizli<script>kotu()</script> görünür", "Gizli görünür"),
        ("  Çok\t\n boşluk  ", "Çok boşluk"),
        ("Kanun <5 madde", "Kanun <5 madde"),  # etiket başlatmayan `<` düz metindir
        (VURGU.format("A") + VURGU.format("B"), "AB"),
        ("<span style='background-color:yellow'>kapanmayan", "kapanmayan"),
    ],
)
async def test_baslik_duz_metne_indirilir(hat_yap, ham, beklenen):
    hat = hat_yap(_arama(_oge(**{mg.OGE_AD_ALANI: ham})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert [k.ad for k in sonuc.ogeler] == [beklenen]


async def test_vurgu_her_metin_alanindan_temizlenir(hat_yap):
    oge = _oge(
        **{
            mg.OGE_AD_ALANI: VURGU.format("Ad"),
            mg.OGE_NO_ALANI: VURGU.format("9001"),
            mg.OGE_TERTIP_ALANI: VURGU.format("5"),
            mg.OGE_TUR_ALANI: VURGU.format("Kanun"),
            mg.OGE_RG_SAYISI_ALANI: VURGU.format("27836"),
            mg.OGE_RG_TARIHI_ALANI: VURGU.format("04.02.2011"),
        }
    )
    hat = hat_yap(_arama(oge))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    (kunye,) = sonuc.ogeler
    assert (kunye.ad, kunye.mevzuat_no, kunye.tertip, kunye.tur, kunye.rg_sayisi, kunye.rg_tarihi) == ("Ad", "9001", "5", "Kanun", "27836", date(2011, 2, 4))
    assert "<span" not in sonuc.model_dump_json().lower() and sonuc.uyarilar == []


async def test_cok_oznitelikli_etiketli_alan_okunur_arama_dusmez(hat_yap):
    """Çok öznitelikli (300) etiket artık hata değildir: ayrıştırıcı ağaç kurmaz, öznitelik sayısı sınırlanmaz; alanın metni okunur (P3 düzeltme turu 1)."""
    kotu = "<span " + " ".join(f"a{i}=1" for i in range(300)) + ">Ad"
    eksik_bosluk = "<span " + "".join(f'a{i}="1"' for i in range(300)) + ">Ad"
    hat = hat_yap(
        _arama(
            _oge(**{mg.OGE_NO_ALANI: 9001, mg.OGE_AD_ALANI: kotu}),
            _oge(**{mg.OGE_NO_ALANI: 9002, mg.OGE_AD_ALANI: eksik_bosluk}),
            _oge(**{mg.OGE_NO_ALANI: 9003, mg.OGE_AD_ALANI: "Sağlam <b>Ad</b>"}),
            toplam=3,
        )
    )
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert [(k.mevzuat_no, k.ad) for k in sonuc.ogeler] == [("9001", "Ad"), ("9002", "Ad"), ("9003", "Sağlam Ad")]
    assert sonuc.uyarilar == ["filtre_yok_sayildi"]  # yalnız vurgu yokluğu uyarısı: hiçbir öğe `ayristirma_kaymasi_olasi` ile atlanmadı


async def test_arama_sonucu_alanlari_olay_dongusunde_degil_ayristirma_yurutucusunde_cevrilir(hat_yap, monkeypatch):
    """I1: sonuç öğelerinin HTML/varlık indirgemesi (100 öğe x çok alan) olay döngüsünü tutmaz; sınırlı ayrıştırma yürütücüsünde çalışır."""
    kim: list[str] = []
    gercek = mg._duz_metin

    def gozcu(*a, **k):
        kim.append(threading.current_thread().name)
        return gercek(*a, **k)

    monkeypatch.setattr(mg, "_duz_metin", gozcu)
    hat = hat_yap(_arama(_oge(**{mg.OGE_AD_ALANI: "<b>Ad</b>"})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert sonuc.ogeler[0].ad == "Ad"
    assert kim and all(ad.startswith("html-ayristirma") for ad in kim)


async def test_vurgu_temizleme_dogrusal_ve_kotu_girdiye_dayanikli(hat_yap):
    acilis = VURGU.split("{}")[0]
    kotu = acilis * 50_000  # hiç kapanmayan 50 bin açılış etiketi (alan 4096 karakterle sınırlıdır)
    hat = hat_yap(
        _arama(
            _oge(**{mg.OGE_AD_ALANI: kotu}),  # temizlenince ad kalmaz: öğe atlanır
            _oge(**{mg.OGE_NO_ALANI: 9002, mg.OGE_AD_ALANI: "Ad " + kotu}),  # ad korunur
            _oge(**{mg.OGE_NO_ALANI: 9003, mg.OGE_AD_ALANI: "<" * 100_000 + " Ad"}),
            _oge(**{mg.OGE_NO_ALANI: 9004, mg.OGE_AD_ALANI: ("<span " * 20_000) + " Ad"}),
            toplam=4,
        )
    )
    bas = time.perf_counter()
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert time.perf_counter() - bas < 5.0
    kunyeler = {k.mevzuat_no: k.ad for k in sonuc.ogeler}
    assert kunyeler["9002"] == "Ad" and "9001" not in kunyeler
    assert "ayristirma_kaymasi_olasi" in sonuc.uyarilar
    assert all(len(ad) <= mg.AD_AZAMI_KARAKTER for ad in kunyeler.values())

    # Boşluk dizisi ailesi (ReDoS): açılış etiketinin her boşluk aralığında biten, `>` içermeyen girdi. Bitişik isteğe bağlı `\s*` kümeleri
    # küp (O(n³)) geri izleme üretirdi: n = 4096'da yaklaşık 35 sn. Süre sınırı bilerek cömert (< 1 sn).
    for n in (4096, 1_000_000):
        for girdi in _bosluk_ailesi(n):
            bas = time.perf_counter()
            duz = mg._duz_metin(girdi)
            gecen = time.perf_counter() - bas
            assert gecen < 1.0, (n, girdi[:80].replace("\n", "\\n"), gecen)
            assert len(duz) <= mg.ALAN_AZAMI_KARAKTER
    # `ara` içinde de (vurgu denetimi `baslik[:ALAN_AZAMI_KARAKTER]` üzerinde, künye kurma `_duz_metin` ile): her kötü girdi bir öğenin adı
    kotuler = _bosluk_ailesi(mg.ALAN_AZAMI_KARAKTER)[::5]
    hat = hat_yap(_arama(*[_oge(**{mg.OGE_NO_ALANI: 9100 + i, mg.OGE_AD_ALANI: ad + " x"}) for i, ad in enumerate(kotuler)], toplam=len(kotuler)))
    bas = time.perf_counter()
    await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert time.perf_counter() - bas < 1.0


def _bosluk_ailesi(n: int) -> list[str]:
    """Vurgu açılış etiketinin her boşluk aralığında `n` boşlukla biten (kapanmayan) girdiler; tırnak (yok, `'`, `\"`), `;` var/yok,
    boşluk türü (boşluk, sekme+satır sonu karışık) ve tekrarlı ön ek dahil."""
    girdiler = []
    for tirnak in ("", "'", '"'):
        for noktalivirgul in ("", ";"):
            govde = f"<span style={tirnak}background-color:yellow{noktalivirgul}"
            girdiler += [govde + " " * n, govde + " " * n + tirnak, govde + " ;" * (n // 2)]
        for sonek in (" ", "\t\n", "\r \f"):
            girdiler.append(f"<span style={tirnak}background-color:yellow" + (sonek * n)[:n])
        # her aralıkta bitenler (tırnak ve değerler arasında)
        for onek in (
            "<span",
            "<span style",
            "<span style=",
            f"<span style={tirnak}",
            f"<span style={tirnak}background-color",
            f"<span style={tirnak}background-color:",
            f"<span style={tirnak}background-color:yellow",
            f"<span style={tirnak}background-color:yellow;",
        ):
            girdiler.append(onek + " " * n)
    girdiler.append(("<span style=background-color:yellow" + " " * 30) * (n // 60))  # tekrarlı ön ek: toplam yine doğrusal
    girdiler.append("</span" + " " * n)  # kapanış etiketinin boşluk dizisi
    girdiler.append("<span style=background-color:yellow>" + "x" * n)  # kapanışsız uzun iç metin
    return girdiler


@pytest.mark.parametrize("n", [4096, 1_000_000])
def test_vurgu_desenleri_buyuk_girdide_dogrusal(n):
    """Desenin kendisi (alan kırpılmadan) 1 MB'lık boşluk dizisinde bile doğrusaldır: kırpma tek savunma hattı olmasın."""
    for girdi in _bosluk_ailesi(n):
        for ad, islem in (("search", mg.VURGU_ACILISI.search), ("sub", lambda s: mg._VURGU_SARMALAYICI.sub(r"\g<ic>", s))):
            bas = time.perf_counter()
            islem(girdi)
            gecen = time.perf_counter() - bas
            assert gecen < 1.0, (ad, n, girdi[:80].replace("\n", "\\n"), gecen)


# --- brief testleri: metin ------------------------------------------------------------------------------


async def test_iframe_utf8_bayt_1254_meta(hat_yap):
    bayt = fixture_bayt("sentetik_iframe_9001.htm")
    assert b"charset=windows-1254" in bayt  # meta windows-1254 der ...
    bayt.decode("utf-8")  # ... ama baytlar UTF-8'dir
    assert "ı".encode("utf-8") in bayt and "ı".encode("cp1254") not in bayt.replace("ı".encode("utf-8"), b"")
    hat = hat_yap(html_yanit(bayt))
    belge = await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")

    assert isinstance(belge, Belge) and belge.kunye is None and belge.mime == "text/html" and belge.uyarilar == []
    assert "SENTETİK ÖRNEK KANUN" in belge.metin  # UTF-8 doğru çözüldü (windows-1254 sanılsaydı bozulurdu)
    assert "Sentetik üç yüz kırk dördüncü madde, birinci fıkra." in belge.metin
    assert "ığdır şehri örneği" in belge.metin and "çağrı, şirket, öğrenci" in belge.metin
    assert not any(bozuk in belge.metin for bozuk in ("Ã", "Ä±", "Å", "\ufffd", "Ã¼"))
    assert "gizli" not in belge.metin and "menü" not in belge.metin and "font-weight" not in belge.metin  # betik ve stil atılır
    assert belge.ham_sha256 == hashlib.sha256(bayt).hexdigest()  # ham bayt özgün yanıttır
    assert base64.b64decode(belge.ham_b64) == bayt
    assert (hat.istekler[0].method, str(hat.istekler[0].url)) == ("GET", METIN_URL)
    assert len(hat.istekler) == 1 and hat.istekler[0].headers["user-agent"] == UA


async def test_iframe_ters_beyan_ve_dogru_beyan_ayni_sonuc(hat_yap):
    """Beyan yalnız ipucudur: aynı UTF-8 baytlar `windows-1254` ya da `utf-8` beyanıyla aynı metni verir."""
    govde = "<html><head>{meta}</head><body><p>MADDE 1- Çağrı ışığı İstanbul'da şöyle üç öğe: ĞÜŞİÖÇ ğüşıöç.</p></body></html>"
    metinler = []
    for meta in ("<meta charset=windows-1254>", '<meta http-equiv="Content-Type" content="text/html; charset=windows-1254">', "<meta charset=utf-8>", ""):
        for baslik in ({"content-type": "text/html"}, {"content-type": "text/html; charset=windows-1254"}, {"content-type": "text/html; charset=utf-8"}):
            hat = hat_yap(httpx.Response(200, content=govde.format(meta=meta).encode("utf-8"), headers=baslik))
            metinler.append((await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")).metin)
    assert set(metinler) == {"MADDE 1- Çağrı ışığı İstanbul'da şöyle üç öğe: ĞÜŞİÖÇ ğüşıöç."}


async def test_iframe_gercek_1254_bayt_da_cozulur(hat_yap):
    metin = "<html><head><meta charset=windows-1254></head><body><p>MADDE 1- Çağrı, ışık, İstanbul, öğrenci, şirket ve Ğ/ğ.</p></body></html>"
    hat = hat_yap(html_yanit(metin.encode("cp1254")))
    belge = await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    assert belge.metin == "MADDE 1- Çağrı, ışık, İstanbul, öğrenci, şirket ve Ğ/ğ."


async def test_metin_adres_sorgusu_dogru_kodlanir(hat_yap):
    hat = hat_yap(html_yanit("<p>MADDE 1- x</p>"))
    await mg.metin(hat.istemci, tur=7, no="06698", tertip="5")  # baştaki sıfırlar atılır
    istek = hat.istekler[0]
    assert (istek.method, str(istek.url)) == ("GET", f"{TABAN}/anasayfa/MevzuatFihristDetayIframe?MevzuatTur=7&MevzuatNo=6698&MevzuatTertip=5")
    assert dict(istek.url.params) == {"MevzuatTur": "7", "MevzuatNo": "6698", "MevzuatTertip": "5"}
    assert istek.content == b"" and "cookie" not in istek.headers


@pytest.mark.parametrize(("govde", "sebep"), [("<html><head><title>Request Rejected</title></head><body>The requested URL was rejected.</body></html>", "insan_dogrulamasi"), ("<html><head><title>Bilgi</title></head><body><p>İşleminiz güvenlik nedeniyle durduruldu.</p></body></html>", "ayristirma_kaymasi")])
async def test_metin_200_kodlu_engel_sayfasi_kanun_sayilmaz(hat_yap, govde, sebep):
    hat = hat_yap(html_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    assert e.value.sebep == sebep


@pytest.mark.parametrize(("tur", "govde", "ayrinti"), [(7, "İşleminiz güvenlik nedeniyle durduruldu.", "maddesiz_kisa_metin"), (9, "a" * 999, "maddesiz_kisa_metin"), (1, "a" * 5000, "maddesiz_kanun")])
async def test_metin_maddesiz_sayfa_reddedilir(hat_yap, tur, govde, ayrinti):
    """Kanun dışı türde yalnız 1000 karakterden kısa metin; kanunda her uzunluk (düzeltme 2, Y-1)."""
    with pytest.raises(AdaptorHatasi) as e:
        await mg.metin(hat_yap(html_yanit(f"<p>{govde}</p>")).istemci, tur=tur, no="9001", tertip="5")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", ayrinti)


async def test_metin_uzun_maddesiz_tur_ve_tek_maddeli_kanun_reddedilmez(hat_yap):
    assert (await mg.metin(hat_yap(html_yanit(f"<p>{'a' * 1000}</p>")).istemci, tur=9, no="9001", tertip="5")).metin
    assert (await mg.metin(hat_yap(html_yanit("<p>YÖNETMELİK</p><p>MADDE 1 – Hüküm.</p>")).istemci, tur=7, no="9001", tertip="5")).metin
    for bas in ("Tek madde –", "Geçici Madde 1 –", "Madde 1 –"):
        assert (await mg.metin(hat_yap(html_yanit(f"<p>ESKİ KANUN</p><p>{bas} Hüküm.</p>")).istemci, tur=1, no="9001", tertip="3")).metin


async def test_metin_bos_sayfa_bos_metin(hat_yap):
    hat = hat_yap(html_yanit("<html><head><script>x()</script><style>p{}</style></head><body> </body></html>"))
    with pytest.raises(AdaptorHatasi) as e:
        await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bos_metin")


async def test_metin_asiri_buyuk_html_ayristirma_hatasi(hat_yap, monkeypatch):
    from hukuk_tr import kodlama

    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    hat = hat_yap(html_yanit("<div>" * 200 + "x"))
    with pytest.raises(AdaptorHatasi) as e:
        await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


async def test_metin_buyuk_sayfa_ayni_sonucu_verir_ve_ham_b64_sinirli(hat_yap):
    ham = ("<p>MADDE 1- " + "a " * (HAM_B64_AZAMI_BAYT // 2 + 10) + "</p>").encode("utf-8")
    assert len(ham) > HAM_B64_AZAMI_BAYT
    hat = hat_yap(html_yanit(ham))
    belge = await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    assert belge.ham_b64 is None and belge.ham_sha256 == hashlib.sha256(ham).hexdigest() and belge.metin.startswith("MADDE 1- a a a")


async def test_doc_yolu_hic_kullanilmaz(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")), html_yanit(fixture_bayt("sentetik_iframe_9001.htm")))
    await mg.ara(hat.istemci, ifade="sentetik", tur=1)
    await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    assert [i.url.path for i in hat.istekler] == ["/Anasayfa/MevzuatDatatable", "/anasayfa/MevzuatFihristDetayIframe"]
    assert not any(".doc" in str(i.url) or "MevzuatMetin" in str(i.url) for i in hat.istekler)


# --- brief testleri: madde_ayikla --------------------------------------------------------------------------

KANUN_METNI = """BİRİNCİ BÖLÜM
MADDE 343- (1) Üç yüz kırk üçüncü madde.
MADDE 344- (1) Üç yüz kırk dördüncü madde, birinci fıkra.
(2) İkinci fıkra.
Ek Madde 344- (1) Ek madde metni.
GEÇİCİ MADDE 344- (1) Geçici madde metni.
MADDE 345- (1) Üç yüz kırk beşinci madde.
Madde 346 – (1) Üç yüz kırk altıncı madde.
EK MADDE 1- (1) Birinci ek madde.
Geçici Madde 1 — (1) Birinci geçici madde.
MADDE 5/A- (1) Harfli madde.
MADDE 5- (1) Beşinci madde.
MADDE 6- (1) Altıncı madde."""


def test_madde_ayikla_m344_ve_gecici_madde_karismaz():
    m344 = mg.madde_ayikla(KANUN_METNI, "344")
    assert m344 == "MADDE 344- (1) Üç yüz kırk dördüncü madde, birinci fıkra.\n(2) İkinci fıkra."  # Ek Madde 344'e kadar
    assert "Ek madde metni" not in m344 and "Geçici madde metni" not in m344 and "343" not in m344 and "345" not in m344
    # Ek Madde ve Geçici Madde kendi başlarına ayrı başlıklardır: düz MADDE 344 sanılmaz
    assert mg.madde_ayikla("Ek Madde 344- (1) yalnız ek.\nMADDE 345- x", "344") is None
    assert mg.madde_ayikla("GEÇİCİ MADDE 344- (1) yalnız geçici.\nMADDE 345- x", "344") is None
    assert mg.madde_ayikla("Geçici Madde 344- (1) yalnız geçici.\nMADDE 345- x", "344") is None
    assert mg.madde_ayikla("EK MADDE 344- (1) yalnız ek.\nMADDE 345- x", "344") is None
    # düz madde, sonraki Ek/Geçici başlıkta biter; Ek/Geçici metinler maddenin parçası değildir
    assert mg.madde_ayikla("MADDE 344- a\nb\nEk Madde 1- c", "344") == "MADDE 344- a\nb"
    assert mg.madde_ayikla("MADDE 344- a\nb\nGEÇİCİ MADDE 1- c", "344") == "MADDE 344- a\nb"
    assert mg.madde_ayikla(KANUN_METNI, "345") == "MADDE 345- (1) Üç yüz kırk beşinci madde."


@pytest.mark.parametrize(
    ("madde_no", "beklenen"),
    [
        ("343", "MADDE 343- (1) Üç yüz kırk üçüncü madde."),
        ("346", "Madde 346 – (1) Üç yüz kırk altıncı madde."),  # `Madde`, boşluk ve uzun tire
        ("5/A", "MADDE 5/A- (1) Harfli madde."),
        ("5-A", "MADDE 5/A- (1) Harfli madde."),  # `5-A` ≡ `5/A`
        ("5-a", "MADDE 5/A- (1) Harfli madde."),
        (" 5 / A ", "MADDE 5/A- (1) Harfli madde."),
        ("5", "MADDE 5- (1) Beşinci madde."),  # `5/A` ayrı maddedir
        ("0344", "MADDE 344- (1) Üç yüz kırk dördüncü madde, birinci fıkra.\n(2) İkinci fıkra."),
        ("6", "MADDE 6- (1) Altıncı madde."),  # son madde: metnin sonuna kadar
    ],
)
def test_madde_ayikla_numaralar_ve_bicimler(madde_no, beklenen):
    assert mg.madde_ayikla(KANUN_METNI, madde_no) == beklenen


@pytest.mark.parametrize(
    "madde_no",
    ["1", "34", "3440", "34", "7", "5/B", "5/AB", "1/A", "344/A", "99999", "100000"],
)
def test_madde_ayikla_bulunamazsa_none(madde_no):
    # "1": yalnız `EK MADDE 1` ve `Geçici Madde 1` var; "34", "3440": numara öneki eşleşmez; "344/A": `344` başlığı harfsizdir
    assert mg.madde_ayikla(KANUN_METNI, madde_no) is None


@pytest.mark.parametrize("madde_no", [None, 344, 5.0, True, "", " ", "x", "A", "5/", "/A", "5//A", "5-", "5/1", "-5", "5/é", "5/ABCD", "1234567", "0", "00", "5\n/A", "5/A/2", "３４４", "Madde 5"])
def test_madde_ayikla_gecersiz_madde_no_none_doner(madde_no):
    assert mg.madde_ayikla(KANUN_METNI, madde_no) is None


def _cok_maddeli(adet: int) -> str:
    return "".join(f"MADDE {i}- x{i}\n" for i in range(1, adet + 1))


def test_madde_ayikla_sinirlari_belgelenmis_degerlerde():
    assert (mg.MADDE_METIN_AZAMI_KARAKTER, mg.MADDE_AZAMI_BASLIK, mg.MADDE_NO_AZAMI_KARAKTER) == (8_000_000, 100_000, 32)


def test_madde_ayikla_asiri_uzun_metin_aranamadi_hatasi_sinirdaki_metin_islenir():
    """Sınır aşımı "madde yok" (`None`) DEĞİLDİR: `AdaptorHatasi` (aranamadı); kapı bunu `yok` diye göstermemeli (P3 düzeltme turu 1, M2)."""
    sinir = mg.MADDE_METIN_AZAMI_KARAKTER
    ustte = "MADDE 1- a\nMADDE 2- b\n"
    tam = ustte + "z" * (sinir - len(ustte))
    assert len(tam) == sinir
    assert mg.madde_ayikla(tam, "1") == "MADDE 1- a"  # tam sınırda işlenir
    assert mg.madde_ayikla(tam, "3") is None  # tam sınırda taranır: madde gerçekten yok
    for uzun in (tam + "z", "MADDE 1- a\n" + "z" * sinir):
        with pytest.raises(AdaptorHatasi) as e:
            mg.madde_ayikla(uzun, "1")
        assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "madde_metni_cok_buyuk")
    assert mg.madde_ayikla(tam + "z", "bozuk madde no") is None  # geçersiz girdi her zaman önce: hata değil None


def test_madde_ayikla_asiri_uzun_madde_no_none_doner():
    assert mg.madde_ayikla(KANUN_METNI, " " * 33 + "344") is None
    assert mg.madde_ayikla(KANUN_METNI, "344" + " " * 1_000_000) is None
    assert mg.madde_ayikla(KANUN_METNI, "344" + " " * 20) == mg.madde_ayikla(KANUN_METNI, "344")  # kısa boşluk kırpılır


def test_madde_ayikla_en_cok_azami_baslik_taranir():
    metin = _cok_maddeli(mg.MADDE_AZAMI_BASLIK + 10)
    assert mg.madde_ayikla(metin, "10") == "MADDE 10- x10"
    assert mg.madde_ayikla(metin, str(mg.MADDE_AZAMI_BASLIK)) == f"MADDE {mg.MADDE_AZAMI_BASLIK}- x{mg.MADDE_AZAMI_BASLIK}"  # son taranan: sonraki başlık bitirir
    for ote in (mg.MADDE_AZAMI_BASLIK + 1, mg.MADDE_AZAMI_BASLIK + 10):  # sınırın ötesi taranmaz: "yok" değil, "aranamadı"
        with pytest.raises(AdaptorHatasi) as e:
            mg.madde_ayikla(metin, str(ote))
        assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "madde_basligi_siniri")


def test_madde_ayikla_tam_azami_baslik_kadar_baslikta_eksik_madde_yok_sayilir():
    """Tarama TAMAMLANIRSA (başlık sayısı sınırı aşmıyorsa) olmayan madde `None`'dır: hata yalnız yarım tarama içindir."""
    metin = _cok_maddeli(mg.MADDE_AZAMI_BASLIK)
    assert mg.madde_ayikla(metin, str(mg.MADDE_AZAMI_BASLIK + 1)) is None


def test_madde_ayikla_tam_sinirdaki_son_madde_metnin_sonuna_kadar():
    metin = _cok_maddeli(mg.MADDE_AZAMI_BASLIK)
    assert mg.madde_ayikla(metin, str(mg.MADDE_AZAMI_BASLIK)) == f"MADDE {mg.MADDE_AZAMI_BASLIK}- x{mg.MADDE_AZAMI_BASLIK}"
    assert mg.madde_ayikla(metin, "1") == "MADDE 1- x1"


def test_madde_ayikla_baslik_dolu_en_buyuk_metinde_sinirli_surede_biter():
    """Sınırdaki metin `MADDE 1-` satırlarıyla doludur (≈ 900 bin başlık): tarama `MADDE_AZAMI_BASLIK` ile kesilir."""
    import time

    satir = "MADDE 1-\n"
    metin = satir * (mg.MADDE_METIN_AZAMI_KARAKTER // len(satir))
    assert len(metin) <= mg.MADDE_METIN_AZAMI_KARAKTER
    baslangic = time.perf_counter()
    with pytest.raises(AdaptorHatasi) as e:  # hedef ilk MADDE_AZAMI_BASLIK başlıkta yok, daha çok başlık var: "aranamadı"
        mg.madde_ayikla(metin, "2")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "madde_basligi_siniri")
    assert mg.madde_ayikla(metin, "1") == "MADDE 1-"
    assert time.perf_counter() - baslangic < 2 * AZAMI_SURE_SN  # iki istek; ölçülen toplam ≈ 4 sn


@pytest.mark.parametrize("metin", [None, 5, b"MADDE 1- x", ["MADDE 1- x"], "", "   ", "MADDE sayısı yok"])
def test_madde_ayikla_gecersiz_metin_none_doner(metin):
    assert mg.madde_ayikla(metin, "1") is None


@pytest.mark.parametrize(
    "metin",
    [
        "MADDE 344 -(1) boşluklu tire",
        "MADDE 344–(1) en dash",
        "MADDE 344—(1) em dash",
        "Madde   344\t-\t(1) çok boşluk",
        "   MADDE 344- (1) başta boşluk",
        "\tMadde 344- (1) başta sekme",
        "\u00a0MADDE 344- (1) başta NBSP",
        "önceki satır\nMADDE 344- (1) ikinci satırda\n",
        "önceki satır\r\nMADDE 344- (1) CRLF\r\nMADDE 345- x",
    ],
)
def test_madde_ayikla_baslik_bicimleri(metin):
    sonuc = mg.madde_ayikla(metin, "344")
    assert sonuc is not None and sonuc.strip().startswith(("MADDE 344", "Madde   344", "Madde 344")) and "345" not in sonuc


@pytest.mark.parametrize(
    "metin",
    [
        "MADDE 344 (1) tire yok",
        "MADDE344- bitişik",
        "MADDELER 344- x",
        "madde 344- küçük harf",
        "Maddesi 344- x",
        "Bu MADDE 344- satır ortasında",
        "bkz. Madde 344- satır ortasında",
        "MADDE ３４４- x",  # tam genişlikli rakam
        "MADDE 3 44- x",
        "Ek Madde 344- x",
        "EK  MADDE 344- x",  # çift boşluk: yine `Ek` önekli başlıktır, düz madde değil
        "GEÇİCİ MADDE 344- x",
        "MADDE\n344- satır bölünmüş",
        "MADDE 1344- x",
        "MADDE 3440- x",
    ],
)
def test_madde_ayikla_baslik_olmayan_ya_da_ek_gecici_eslesmez(metin):
    assert mg.madde_ayikla(metin, "344") is None


def test_madde_ayikla_gorunmez_yumusak_tire_basligi_gizlemez():
    """6098: 464 ile tire arasında U+00AD vardır; başlık tanınmayınca m.463, m.464'ün metnini de taşıyordu."""
    metin = "MADDE 463- a\n2. Malzeme ve iş araçları\nMADDE 464\u00ad- b\nMADDE 465- c"
    assert mg.madde_ayikla(metin, "463") == "MADDE 463- a\n2. Malzeme ve iş araçları"
    assert mg.madde_ayikla(metin, "464") == "MADDE 464\u00ad- b"
    assert mg.madde_ayikla(metin, "465") == "MADDE 465- c"


def test_madde_ayikla_ilk_eslesme_alinir_ve_son_madde_sonuna_kadar():
    metin = "MADDE 7- ilk\nMADDE 8- x\nMADDE 7- ikinci"
    assert mg.madde_ayikla(metin, "7") == "MADDE 7- ilk"
    assert mg.madde_ayikla("MADDE 9- a\nsatır\n\nson satır\n\n", "9") == "MADDE 9- a\nsatır\n\nson satır"


def test_madde_ayikla_bolum_basligi_sonraki_madde_basligina_kadar_maddeye_dahil():
    """Kural: bir sonraki MADDE başlığına kadar (bölüm/kısım başlıkları madde başlığı değildir; bu bilinen bir sınırdır)."""
    metin = "MADDE 10- a\nİKİNCİ BÖLÜM\nÖrnek Başlık\nMADDE 11- b"
    assert mg.madde_ayikla(metin, "10") == "MADDE 10- a\nİKİNCİ BÖLÜM\nÖrnek Başlık"


# --- B5: maddeyi bitiren başlık ile istenebilen başlık aynı şey değildir ---------------------------------------------------
# Tanınmayan her başlık önceki maddeye yapışıyordu: gerçek mevzuatta "m.60" isteği m.61'in, "m.53/C" isteği m.53/Ç'nin metnini de veriyordu.


@pytest.mark.parametrize(
    "sonraki",
    [
        "Mükerrer Madde 60 – b",
        "MÜKERRER MADDE 60- b",
        "Geçici Madde – b",
        "Ek Madde - b",
        "GEÇİCİ MADDE— b",
        "Geçici Madde -– b",
        "Muvakkat Madde 1 – b",
        "Ek Geçici Madde 5 – b",
        "Madde 60/Ç- b",
        "Madde 60/ğ – b",
        "Madde 60 /A(Ek: 16/7/2008-5787/11 md.)",
        "Madde 61[10] – b",
        "Madde 61 [2]– b",
        "Madde 61[14][15] – b",
        "MADDE 61. - (1) b",
        "MADDE 61.- (1) b",
        "MADDE 61 ‒ (1) b",
        "MADDE 61 − (1) b",
        "Madde 61 ilâ 70 – (Mülga: x)",
        "MADDE 61 ila 70- 4/4/2013 tarihli",
        "MADDE 61 ilâ70 – b",
        "Madde 61-70 - (Mülga: x)",
        "Madde (61 - 62) – (x)",
        "Madde 61, 62 ve 63 – (x)",
        "MADDE 61-62- 31/1/2018 tarihli ve 7068 sayılı",
        "Madde 61 (Mülga: 20/6/2012-6331/37 md.)",
        "Geçici Madde 2 (Mülga : 2/7/2018)",
        "Ek madde 1 – b",
        "Geçici madde 1 – b",
        "Gecici Madde 1- b",
        "Medde 61 – b",
        "Madda 61 – b",
        "Maddde 61 – b",
        "Madde: 61 – b",
        "MADDE 6l – b",
        "GEÇİCİ MADDE l8 – b",
    ],
)
def test_madde_ayikla_taninan_her_baslik_onceki_maddeyi_bitirir(sonraki):
    assert mg.madde_ayikla(f"MADDE 60- a\n{sonraki}\nc", "60") == "MADDE 60- a"


@pytest.mark.parametrize("sonraki", ["Madde 61", "Madde 61[1]", "Madde 61:", "MADDE 61 İşyerinin tamamı", "MADDE 61[1] (1) b"])
def test_madde_ayikla_tiresiz_baslik_yalniz_sirasi_gelen_numarada_baslik(sonraki):
    assert mg.madde_ayikla(f"MADDE 60- a\n{sonraki}\nc", "60") == "MADDE 60- a"
    assert mg.madde_ayikla(f"MADDE 60- a\n{sonraki}\nc", "61") == f"{sonraki}\nc"
    # sırası değil: değişiklik cetveli satırı ya da bölünmüş atıf
    assert mg.madde_ayikla(f"MADDE 58- a\n{sonraki}\nc", "58") == f"MADDE 58- a\n{sonraki}\nc"


@pytest.mark.parametrize(
    "satir",
    [
        "Madde 62 uyarınca yapılan işlem",
        "Madde 5 ve 6 ncı maddeler saklıdır",
        "Madde 61 inci fıkra",
        "Madde 75",
        "Madde 62",
        "Ek Madde 2",
        "Geçici Madde 3",
        "Madde 5, 7, 9",
        "Mükerrer Madde 69, 132",
        "Ek Madde 1, 8 Sayılı Tarife",
        "Ek Madde 2 (birinci fıkrası hükmü)",
        "Madde kenar başlıkları, konuyu gösterir",
        "madde 61 – küçük harf",
        "Maddeler 61 – b",
        "“MADDE 61 – alıntı”",
        "Madde 61nci",
        "MADDE61- bitişik",
        "Madde ve Fıkrası",
        "Madde – numarasız",
        "MADDE 0 – sıfır",
        "Madde 1234567 – uzun",
        "MADDE 61/ABCD- b",
        "Ek 5 – b",
    ],
)
def test_madde_ayikla_baslik_olmayan_satir_maddeyi_bitirmez(satir):
    assert mg.madde_ayikla(f"MADDE 60- a\n{satir}\nc", "60") == f"MADDE 60- a\n{satir}\nc"


@pytest.mark.parametrize(
    ("baslik", "icinde", "disinda"),
    [
        ("Madde 6 ilâ 11 – (Mülga: x)", ["6", "8", "11"], ["5", "12", "8/A"]),
        ("Madde 25-54 - (3194 sayılı Kanun ile ilgilidir.)", ["25", "30", "54"], ["24", "55"]),
        ("MADDE 39- 40- (x)", ["39", "40"], ["41"]),
        ("Madde 95 – 99 – (Mülga: x)", ["95", "97", "99"], ["100"]),
        ("Madde 57 -– 65 – (Mülga: x)", ["57", "60", "65"], ["66"]),
        ("Madde (7 - 8) – (x)", ["7", "8"], ["9"]),
        ("Madde 4, 5 ve 8 – (Mülga: x)", ["4", "5", "8"], ["6", "7"]),
        ("MADDE 6 – 7- 8- 9-(3/5/1985 tarihli)", ["6", "7", "9"], ["10"]),
        ("Madde 1 – 27 (Mülga : 25/10/1984)", ["1", "14", "27"], ["28"]),
        ("Madde 26-27- 2.7.1964 tarihli ve 492 sayılı", ["26", "27"], ["28"]),
        ("Madde 66 - 69 - Mülga: 7.9.1973", ["66", "68"], ["70"]),
        ("Madde 1-13/E- (Mülga: x)", ["1", "5", "13", "13/A", "13/D", "13/E"], ["5/A", "13/F", "13/AA", "14"]),  # 1475: üst uç harfli
    ],
)
def test_madde_ayikla_aralik_basligi_icindeki_her_maddeye_ayni_metni_verir(baslik, icinde, disinda):
    for no in icinde:
        assert mg.madde_ayikla(f"{baslik}\nsürer\nMADDE 900- x", no) == f"{baslik}\nsürer", no
    for no in disinda:
        assert mg.madde_ayikla(f"{baslik}\nsürer\nMADDE 900- x", no) is None, no


@pytest.mark.parametrize(
    ("satir", "no", "degil"),
    [
        ("Madde 1 – 18-19 Haziran 1986 tarihinde", "1", ["18", "19"]),
        ("Madde 3- 2003-2004 öğretim yılında", "3", ["2003", "2004"]),
        ("Madde 5 – 12-3-1986 tarihli", "5", ["12"]),
        ("Madde 7 – 1 – Kurul en yüksek organdır", "7", ["1"]),
        ("Madde 187 – 201 inci madde ile 277", "187", ["201"]),
        ("Madde 26 - 24 ve 25 inci maddelerde", "26", ["24", "25"]),
        ("Madde 18 – 1. (Değişik: x) İşlemleri yapanlar", "18", ["1"]),
        ("Madde 1 – 1992 - 1993 eğitim yılı", "1", ["1992"]),
        ("Madde 309- 4(Ek: 12/2/2004)", "309", ["4"]),
    ],
)
def test_madde_ayikla_tireden_sonraki_sayi_aralik_sayilmaz(satir, no, degil):
    assert mg.madde_ayikla(satir, no) == satir
    for d in degil:
        assert mg.madde_ayikla(satir, d) is None, d


@pytest.mark.parametrize(
    ("baslik", "numara"),
    [
        ("Geçici Madde – 4 (Ek : 20/6/2001 - 4684/8 md.)", ("4", "")),  # 3096: numara tireden sonra
        ("GEÇİCİ MADDE - 5/A (Mülga: x)", ("5", "A")),
        ("Geçici Madde – 2/2/1984 Tarihli ve 2977 Sayılı", None),
        ("Geçici Madde – 6320 sayılı Kanuna göre", None),
        ("Geçici Madde – 3 (üç) ay içinde", None),
    ],
)
def test_madde_basligi_tireden_sonraki_numara_yalniz_degisiklik_notuyla_okunur(baslik, numara):
    (b,) = mg._basliklari_tara(f"{baslik}\nb")
    assert b.onek == "Geçici" and b.araliklar == ([] if numara is None else [(numara, numara)])


def test_madde_ayikla_parantezle_biten_aralik_siradaki_basligin_numarasiyla_taninir():
    # 4447, 5838, 5015: aralığın ardından tire ya da değişiklik notu değil, düz parantez gelir. Satırın kalanı yalnız o parantezse ve sıradaki düz başlık aralığı geçiyorsa aralıktır.
    aciklama = "(17/7/1964 tarih ve 506 sayılı Kanunun çeşitli maddelerinde değişiklik yapmakta olup yerine işlenmiştir.)"
    satirlar = [f"Madde 1 – 17 {aciklama}", f"Madde 18-22{aciklama}", f"Madde 23 – 26 ( {aciklama}", "Ek Madde 1 – (Ek: 27/4/2006-5493/3 md.)", "Geçici Madde 1 – geçici", "Madde 27 – son"]
    metin = "\n".join(satirlar)
    for no, i in [("1", 0), ("2", 0), ("17", 0), ("18", 1), ("22", 1), ("23", 2), ("26", 2), ("27", 5)]:
        assert mg.madde_ayikla(metin, no) == satirlar[i], no
    for no in ["28", "2/A"]:
        assert mg.madde_ayikla(metin, no) is None, no


@pytest.mark.parametrize(
    ("satir", "sonraki"),
    [
        ("Madde 3-6 (193 sayılı Kanun ile ilgili olup yerine işlenmiştir.)", "Madde 8- b"),  # m.7 yok: sıradaki numara bitişin hemen ardındaki olmayabilir
        ("Madde 3-6 (193 sayılı Kanunun 5 inci maddesinin (A) ve (B) bentleri ile ilgili olup yerine işlenmiştir.)", "Madde 7- b"),
        ("Madde 3-6 (yerine işlenmiştir.).[4] (2) ", "Madde 7- b"),  # dipnot imi
        ("Madde 3-6 (yerine işlenmiştir.)", "Geçici Madde 1- b"),  # sonra düz başlık yok
        ("Madde 3-6 (yerine işlenmiştir.)\nMadde 4 Amaç", "Madde 7- b"),  # tiresiz satır sıradaki başlık sayılmaz
    ],
)
def test_madde_ayikla_satirin_kalani_parantezse_ve_siradaki_baslik_geciyorsa_araliktir(satir, sonraki):
    metin = f"MADDE 2- a\n{satir}\n{sonraki}"
    for no in ["3", "4", "6"]:
        assert mg.madde_ayikla(metin, no) == satir.strip(), no
    assert mg.madde_ayikla(metin, "7") == (sonraki if sonraki == "Madde 7- b" else None)


@pytest.mark.parametrize(
    ("satir", "sonraki", "no", "degil"),
    [
        ("Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Madde 8 – b", "7", "15"),
        ("Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Madde 17 – b", "7", "15"),
        ("Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Geçici Madde 16 – b", "7", "15"),  # önekli başlık kanunun düz sırasını göstermez
        ("Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Madde 16 uyarınca işlem yapılır.", "7", "15"),  # metindeki atıf
        ("Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "Madde 16\nMadde 16 Kapsam\nMadde 8 – b", "7", "15"),  # tiresiz satır kanıt değildir
        ("Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "madde 16 – b", "7", "15"),  # küçük harfli söz başlık değildir
        ("Madde 7 – 15 (onbeş) gün içinde itiraz edilebilir.", "", "7", "15"),  # sonraki başlık yok
        ("Madde 102 – 213 sayılı Kanunun (x) bendi", "Madde 214 – b", "102", "213"),  # parantez numaranın hemen ardında değil
        ("Madde 61 – 17/6/1964 tarihli ve 506 sayılı", "Madde 62 – b", "61", "17"),
        ("Madde 6- 2 nci maddenin birinci fıkrasının (16), (18)", "Madde 7- b", "6", "2"),
        # sıradaki başlık başka kanunun olabilir: parantezden sonra metin sürüyor
        ("MADDE 2- 6 (altı) ay içinde yönetmelik çıkarılır.", "MADDE 7- yabancı", "2", "3"),
        ("MADDE 2- 6 (altı) ay içinde yönetmelik çıkarılır.(1)", "MADDE 7- yabancı", "2", "3"),  # satırın sonundaki parantez dipnot imi
        ("MADDE 2- 6 (altı", "MADDE 7- b", "2", "3"),  # kapanmıyor
        ("MADDE 2- 6 (altı)", "MADDE 3- b", "2", "4"),  # sıradaki başlık aralığın içinde
    ],
)
def test_madde_ayikla_parantezle_biten_sayi_siradaki_baslik_tutmuyorsa_aralik_degildir(satir, sonraki, no, degil):
    metin = f"{satir}\n{sonraki}"
    assert mg.madde_ayikla(metin, degil) is None
    assert mg.madde_ayikla(metin, no).startswith(satir)


@pytest.mark.parametrize(
    ("metin", "no", "beklenen"),
    [
        ("MADDE 5- 10 (on) yıl geçerlidir. Bu Kanuna aşağıdaki madde eklenmiştir.\nMADDE 11- alıntı\nMADDE 6- b", "6", "MADDE 6- b"),  # alıntının numarası bitiş + 1
        ("MADDE 9- 10 (on)\nEk Madde 1- x\nMADDE 10- b", "10", "MADDE 10- b"),  # sıradaki başlık bitişin kendisi
    ],
)
def test_madde_ayikla_tireden_sonraki_sayi_kanunun_kendi_maddesini_ortmez(metin, no, beklenen):
    assert mg.madde_ayikla(metin, no) == beklenen


def test_madde_ayikla_ortak_basligin_hemen_ardindaki_acik_baslik_maddenin_kendisidir():
    metin = "Madde 1 ilâ 13 - (5018 ile ilgilidir.)\nMadde 13- a) b\nMadde 14- c"
    assert mg.madde_ayikla(metin, "13") == "Madde 13- a) b"
    assert mg.madde_ayikla(metin, "12") == "Madde 1 ilâ 13 - (5018 ile ilgilidir.)"
    # Araya başka madde girdiyse aynı numara başka kanundan alıntıdır: ilk eşleşme (ortak başlık) kalır.
    assert mg.madde_ayikla("Madde 30-35-(5422 ile ilgilidir.)\nMadde 36- y\nMadde 35. - alıntı", "35") == "Madde 30-35-(5422 ile ilgilidir.)"


def test_madde_ayikla_basliklari_tiresiz_yazan_mevzuatta_atlanan_numara_sirayi_bozmaz():
    metin = "Madde 1\na\nMadde 2\nb\nMadde 3\nc\nMadde 4 - 6 - (Mülga: x)\nMadde 9\nd\nMadde 10\ne"
    assert mg.madde_ayikla(metin, "5") == "Madde 4 - 6 - (Mülga: x)"
    assert mg.madde_ayikla(metin, "9") == "Madde 9\nd"
    assert mg.madde_ayikla(metin, "10") == "Madde 10\ne"
    assert mg.madde_ayikla("Madde 1\na\nMadde 2\nb\nMadde 5\nc", "2") == "Madde 2\nb\nMadde 5\nc"  # iki örnek yetmez
    assert mg.madde_ayikla("Madde 1\na\nMadde 2\nb\nMadde 3\nc\nMadde 14\nd", "3") == "Madde 3\nc\nMadde 14\nd"  # en çok 10
    assert mg.madde_ayikla("Madde 1\na\nMadde 2\nb\nMadde 3\nc\nMadde 2\nd", "3") == "Madde 3\nc\nMadde 2\nd"  # geri gitmez


# --- B5 düzeltme turu: metinde geçen her başlık bu mevzuatın maddesi değildir ----------------------------------------------

# 3520 sayılı Kanun'un sonu: altı maddeden sonra yalnız başlık hücrelerinden oluşan bir değişiklik cetveli gelir (I1).
CETVELLI = "Madde 5 – e\n\nMadde 6 – f\n\nEk Madde 2\n\nMadde 3\n\nMadde 7\n\nEk Madde 7\n\nMadde 8\n\nEk Madde 8\n\nMadde 9\nEk Madde 9\n\nMadde 10[1]:\n \nMadde 11\n(fıkra üç)"


def test_madde_ayikla_cetvel_satiri_madde_sayilmaz():
    for no in ("7", "8", "9", "10", "11"):
        assert mg.madde_ayikla(CETVELLI, no) is None, no
    assert mg.madde_ayikla(CETVELLI, "6") == CETVELLI[CETVELLI.index("Madde 6") :]


def test_madde_ayikla_tiresiz_baslik_ardindan_metin_gelince_yine_baslik():
    # Cetvel hücresini ayıran, ardından gelen satırın da YALNIZ başlık olmasıdır; metinli ya da tireli sonraki başlık bunu yapmaz.
    metin = "Madde 1\na\nMadde 2\n\nMadde 3 – c\nMadde 4\nMadde 5 İşyerinin d\nMadde 6"
    for no, beklenen in [("1", "Madde 1\na"), ("2", "Madde 2"), ("3", "Madde 3 – c"), ("4", "Madde 4"), ("5", "Madde 5 İşyerinin d"), ("6", "Madde 6")]:
        assert mg.madde_ayikla(metin, no) == beklenen, no


@pytest.mark.parametrize(
    ("giris", "alinti", "no", "alinti_no"),
    [
        ("Madde 45- 2918 sayılı Kanunun 35 inci maddesi aşağıdaki şekilde değiştirilmiştir.", "Madde 35. - Araçların muayeneleri yapılır.", "45", "35"),  # 5228
        ("Madde 2- Deniz İş Kanununa aşağıdaki madde eklenmiştir.", "EK MADDE 1. - 51 inci maddenin son fıkrası", "2", None),  # 4854
        ("MADDE 21- 4708 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.", "GEÇİCİ MADDE 4- (1) b", "21", None),  # 7143
        ("MADDE 23- 5651 sayılı Kanuna aşağıdaki ek madde eklenmiştir.[2]", "EK MADDE 5- (1) b", "23", None),  # 7578: cümlenin ardında dipnot
        ("MADDE 23- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.(1) (2)", "MADDE 5- (1) b", "23", "5"),  # yönetmelikte dipnot yuvarlak ayraçlıdır
        ("Madde 7 – (1) a\n(2) 21 inci maddesi başlığı ile birlikte aşağıdaki şekilde yeniden düzenlenmiştir:", "Madde 21 – b", "7", "21"),  # 4629
        ("Madde 3 – 4 üncü maddesine aşağıdaki hüküm getirilmiştir. ", "Madde 4/A – b", "3", "4/A"),
        # 7524: alıntının kendi kenar başlığı araya girer
        ("MADDE 3- 193 sayılı Kanunun 69 uncu maddesi aşağıdaki şekilde yeniden düzenlenmiştir.\n“Ticari kazançlarda hasılat tespiti:", "MADDE 69- b", "3", "69"),
    ],
)
def test_madde_ayikla_alintilanan_baslik_maddeyi_bitirmez(giris, alinti, no, alinti_no):
    sonraki = f"MADDE {int(no) + 1}- kendi maddesi"
    metin = f"{giris}\n\n{alinti}\nalıntı sürer\n{sonraki}"
    assert mg.madde_ayikla(metin, no) == f"{giris}\n\n{alinti}\nalıntı sürer"
    if alinti_no is not None:
        assert mg.madde_ayikla(metin, alinti_no) is None
    assert mg.madde_ayikla(metin, str(int(no) + 1)) == sonraki


@pytest.mark.parametrize(
    ("metin", "beklenen"),
    [
        (
            "MADDE 7- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 9- c\nMADDE 10- d",
            {"7": "MADDE 7- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.", "8": None, "9": "MADDE 9- c", "10": "MADDE 10- d"},
        ),
        (  # çok maddeli alıntı: 20'den sonraki başlık (21) da alıntıdır, kanunun sıradaki maddesi 9'dur
            "MADDE 7- Aynı Kanuna aşağıdaki maddeler eklenmiştir.\nMADDE 20- x\nMADDE 21- y\nMADDE 9- c\nMADDE 10- d",
            {"7": "MADDE 7- Aynı Kanuna aşağıdaki maddeler eklenmiştir.\nMADDE 20- x", "20": None, "9": "MADDE 9- c", "10": "MADDE 10- d"},
        ),
        (  # kanunun sırası yürütme maddesiyle biter: ondan büyük numaralı 21 ve 22 sıraya girip m.20'yi kanunun maddesi yapamaz
            "MADDE 7- Aynı Kanuna aşağıdaki maddeler eklenmiştir.\nMADDE 20- x\nMADDE 21- y\nMADDE 22- z\nMADDE 8- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.",
            {"7": "MADDE 7- Aynı Kanuna aşağıdaki maddeler eklenmiştir.\nMADDE 20- x", "20": None, "21": "MADDE 21- y", "8": "MADDE 8- Bu Kanun hükümlerini Bakanlar Kurulu yürütür."},
        ),
        (  # kanun bittikten sonra gelenler (daha uzun bir dizi kursalar da) sıraya girmez, aralarındaki alıntı da kanunun maddesi olmaz
            "MADDE 5- 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 7- b\nMADDE 8- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.\nMADDE 1- x\nMADDE 2- y\nMADDE 3- 9 uncu maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 10- z\nMADDE 12- t",
            {"5": "MADDE 5- 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.", "7": "MADDE 7- b", "10": None, "12": "MADDE 12- t"},
        ),
        # İlk maddeden önce giriş cümlesi: kanunun önceki maddesi olmadığından m.3'ün onun olduğuna kanıt yoktur.
        ("1 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 3- x\nMADDE 5- y", {"3": None, "5": "MADDE 5- y"}),
        (  # yürütme maddesi yoksa metnin son başlığı kanunun son maddesi sayılmaz
            "MADDE 7- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 9- c\nMADDE 10- d\nMADDE 3- yabancı",
            {"7": "MADDE 7- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.", "9": "MADDE 9- c", "10": "MADDE 10- d"},
        ),
        (  # başlıklarını tiresiz yazan kanun: alıntı sırayı ilerletmez, m.4 ve m.6 tanınır
            "Madde 1\na\nMadde 2\nb\nMadde 3\n35 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 35 – x\nMadde 4\nd\nMadde 5\n40 ıncı maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 40 – y\nMadde 6\nf",
            {"3": "Madde 3\n35 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 35 – x", "4": "Madde 4\nd", "6": "Madde 6\nf", "35": None, "40": None},
        ),
        (  # ardından kanunun maddesi gelmiyorsa kanıt yoktur: alıntı sayılır
            "MADDE 7- 9 uncu maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 9- x",
            {"7": "MADDE 7- 9 uncu maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 9- x", "9": None},
        ),
        (  # önekli alıntının numarası düz sırada aranmaz
            "MADDE 3- Aynı Kanuna aşağıdaki ek madde eklenmiştir.\nEK MADDE 4- x\nMADDE 5- y",
            {"3": "MADDE 3- Aynı Kanuna aşağıdaki ek madde eklenmiştir.\nEK MADDE 4- x", "4": None, "5": "MADDE 5- y"},
        ),
        (  # alıntılanan yürütme maddesi kanunu bitirmez
            "MADDE 5- 12 nci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 12- Bu Kanunu Bakanlar Kurulu yürütür.\nMADDE 6- b\nMADDE 7- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.\nCETVEL",
            {"6": "MADDE 6- b", "7": "MADDE 7- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "12": None},
        ),
    ],
)
def test_madde_ayikla_giris_cumlesinden_sonra_araya_dusen_numara_kanunun_maddesidir(metin, beklenen):
    """Kanun numara atladıysa (m.8 yok) giriş cümlesinden sonra gelen başlık kendi maddesi de olabilir: numarası, kanunun önceki ve sonraki maddesinin arasındaysa öyledir."""
    for no, madde in beklenen.items():
        assert mg.madde_ayikla(metin, no) == madde, no


@pytest.mark.parametrize(
    ("madde28", "sonraki"),
    [
        ("Madde 28- son cümlesi aşağıdaki şekilde değiştirilmiştir.", "Madde 29- b"),  # 5615: sıradaki numara kanunun kendi maddesidir
        ("MADDE 28- 5 inci maddesine aşağıdaki fıkra eklenmiştir.", "MADDE 28/A- b"),
        ("Madde 28- ek gösterge rakamları, aşağıda gösterildiği şekilde değiştirilmiştir.", "Geçici Madde 4- b"),  # 657
        ("Madde 28- Aşağıdaki hükümler uygulanır. 5 inci maddesine “x” ibaresi eklenmiştir.", "Geçici Madde 4- b"),
        ("Madde 28- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\n“(3) Yeni fıkra.”", "Geçici Madde 4- b"),  # alıntı kapandı
    ],
)
def test_madde_ayikla_giris_cumlesi_olmadan_ya_da_sirasi_gelen_baslik_maddeyi_bitirir(madde28, sonraki):
    assert mg.madde_ayikla(f"{madde28}\n{sonraki}", "28") == madde28


@pytest.mark.parametrize(
    ("no", "madde", "kuyruk"),
    [
        ("14", "MADDE 14 - (1) Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "(1) SAYILI LİSTE[67]\nİHDAS EDİLEN KADROLAR"),  # 5651
        ("64", "Madde 64 – Bu kanunun hükümlerini icraya İcra Vekilleri Heyeti memurdur.", "7201 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN"),
        ("33", "Madde 33 – Bu kanunu Bakanlar Kurulu yürütür.", "(1) SAYILI TABLO[19][20]"),  # 488
        ("65", "Madde 65 – Bu Kanun Hükmünde Kararnameyi Bakanlar Kurulu yürütür.[5]", "8/6/1984 TARİH VE 233 SAYILI K.H.K.'YE İŞLENEMİYEN HÜKÜMLER"),
        ("41", "Madde 41 – (Değişik: 19/4/1983 - KHK - 66/11 md.)\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.", "6235 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN"),
        # 7143
        ("28", "MADDE 28- (1) Bu Kanunun;\na) 26 ncı maddesini Türkiye Büyük Millet Meclisi Başkanı,\nb) Diğer hükümlerini Bakanlar Kurulu,\nyürütür.", "CETVEL"),
        ("110", "Madde 110 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.4", "Ek - 1 Sayılı Liste:"),  # 2876: köşeli ayracı düşmüş dipnot imi
        ("239", "Madde 239 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.[123]", "(1) SAYILI CETVEL"),  # üç basamaklı dipnot imi
        # 2014/6459: yönetmelikte dipnot imi yuvarlak ayraçlıdır
        ("32", "MADDE 32- (1) Bu Yönetmelik hükümlerini Cumhurbaşkanı yürütür.(1)", "(1) Bu maddede geçen ibare değiştirilmiştir."),
        ("40", "Madde 40 – Bu kanun hükümlerini Adliye, Dahiliye, Maliye Bakanları yerine getirir.", "22/12/1934 TARİHLİ VE 2644 SAYILI ANA KANUNA İŞLENEMEYEN GEÇİCİ MADDE:"),
        ("17", "MADDE 17 – (1) Bu Cumhurbaşkanlığı Kararnamesi hükümlerini Cumhurbaşkanı yürütür.", "2 SAYILI CUMHURBAŞKANLIĞI KARARNAMESİNE İŞLENEMEYEN HÜKÜMLER[11]"),
    ],
)
def test_madde_ayikla_yurutme_maddesinden_sonraki_cetvel_maddeye_yapismaz(no, madde, kuyruk):
    assert mg.madde_ayikla(f"MADDE 2- b\n{madde}\n\n{kuyruk}\nx", no) == madde
    assert mg.madde_ayikla(f"MADDE 2- b\n{madde}\n\n{kuyruk}\nGeçici Madde 1 – c\nMADDE 3- yabancı", no) == madde


@pytest.mark.parametrize(
    "madde",
    [
        "Madde 5 – Bu Kanun kapsamındaki görevleri Bakanlık yürütür.\nCetvel",  # yürütülen, kanunun kendisi değil
        "Madde 5 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür. Ancak istisnalar saklıdır.\nCetvel",
        "MADDE 5- (1) Bu Karar hükümlerini Cumhurbaşkanı yürütür.\nEk",  # kararın ekindeki yönetmelik bu maddeden SONRA başlar
    ],
)
def test_madde_ayikla_yurutme_cumlesi_olmayan_maddenin_sonu_kesilmez(madde):
    assert mg.madde_ayikla(f"MADDE 4- a\n{madde}", "5") == madde


def test_madde_ayikla_kanun_suruyorsa_yurutme_maddesi_kesilmez():
    # 66 sayılı Kanun: yürütme maddesi sondan bir öncekidir; kalan satır sonraki maddenin kenar başlığıdır, cetvel değil.
    metin = "Madde 11 – İşbu kanunun icrayı ahkamına Büyük Millet Meclisi memurdur.\nYürürlük\nMadde 12 – b"
    assert mg.madde_ayikla(metin, "11") == "Madde 11 – İşbu kanunun icrayı ahkamına Büyük Millet Meclisi memurdur.\nYürürlük"
    # Başlıklarını tiresiz yazan kanunda sıradaki tiresiz madde de kanunu sürdürür.
    tiresiz = "Madde 1\na\nMadde 2\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.\nYürürlük\nMadde 3\nc"
    assert mg.madde_ayikla(tiresiz, "2") == "Madde 2\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.\nYürürlük"
    assert mg.madde_ayikla(tiresiz, "3") == "Madde 3\nc"


@pytest.mark.parametrize("no", ["10", "18", "893"])
def test_madde_ayikla_yurutme_maddesinden_sonraki_yabanci_madde_kanunu_surdurmez(no):
    """Kanunu yalnız HEMEN sonraki numara sürdürür: işlenemeyen hükmün numarası da yürütme maddesininkinden büyük olabilir."""
    yurutme = "MADDE 8- Bu Kanun hükümlerini Bakanlar Kurulu yürütür."
    yabanci = f"MADDE {no} – İşlenemeyen hüküm."
    metin = f"MADDE 7- a\n{yurutme}\n5/6/2003 TARİHLİ VE 4875 SAYILI KANUNUN HÜKMÜDÜR:\n{yabanci}"
    assert mg.madde_ayikla(metin, "8") == yurutme
    assert mg.madde_ayikla(metin, no) == yabanci


def test_madde_ayikla_kanun_bittikten_sonra_tiresiz_satir_madde_degildir():
    # 506, 1219, 3520: cetvelin `Madde 4` satırı sırası gelen numaradır ve ardından metin gelir.
    metin = "MADDE 2- b\nMADDE 3- Bu Kanun hükümlerini Bakanlar Kurulu yürütür.\nMadde 4\n1/1/1985\nMadde 5 İle eklenen"
    assert mg.madde_ayikla(metin, "3") == "MADDE 3- Bu Kanun hükümlerini Bakanlar Kurulu yürütür."
    assert mg.madde_ayikla(metin, "4") is None and mg.madde_ayikla(metin, "5") is None


@pytest.mark.parametrize(
    ("govde", "beklenen"),
    [
        ("MADDE 1- a\nMADDE 2- b\nMADDE 3- c\nMADDE 4- d", {"1": "MADDE 1- a", "2": "MADDE 2- b", "3": "MADDE 3- c", "4": "MADDE 4- d"}),
        ("Madde 1- a\nMadde 2 ilâ 4 – (Mülga: x)", {"1": "Madde 1- a", "2": "Madde 2 ilâ 4 – (Mülga: x)", "3": "Madde 2 ilâ 4 – (Mülga: x)", "4": "Madde 2 ilâ 4 – (Mülga: x)"}),
        # gövdeyi ortak başlık açıyor
        ("Madde 1 ilâ 3 – (Mülga: x)\nMadde 4- d", {"1": "Madde 1 ilâ 3 – (Mülga: x)", "3": "Madde 1 ilâ 3 – (Mülga: x)", "4": "Madde 4- d"}),
        ("MADDE 1- a\nMADDE 2\nb\nMADDE 3- c\nMADDE 4- d", {"1": "MADDE 1- a", "2": "MADDE 2\nb", "3": "MADDE 3- c"}),  # gövdede tek tiresiz başlık (6098 m.428)
        (  # numara atlayan kanun (m.3 yok): liste satırı kanunun sırasına girmez, m.4 alıntı sanılmaz
            "MADDE 1- a\nMADDE 2- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 4- d\nMADDE 5- e",
            {"2": "MADDE 2- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.", "4": "MADDE 4- d", "5": "MADDE 5- e"},
        ),
    ],
)
def test_madde_ayikla_icindekiler_listesi_madde_sayilmaz(govde, beklenen):
    """Gövdeyi açan tireli `Madde 1 –`den önceki tiresiz satırlar, çoğu hüküm taşımıyorsa ve kanun maddelerini tireli yazıyorsa içindekiler listesidir."""
    metin = f"İÇİNDEKİLER\nMadde 1 Amaç\nMadde 2 Kapsam ......\nMadde 3\nMadde 4 Süre vb. işler\nBİRİNCİ BÖLÜM\nAmaç:\n{govde}"
    for no, madde in beklenen.items():
        assert mg.madde_ayikla(metin, no) == madde, no


@pytest.mark.parametrize(
    ("metin", "beklenen"),
    [
        (
            "Madde 1 Amaç\nMadde 2 Kapsam\nMadde 3 Kalkınma Bankası A.Ş.\nMadde 4 Yürütme\nMADDE 1- a\nMADDE 2- b\nMADDE 3- c\nMADDE 4- d",
            {"1": "MADDE 1- a", "2": "MADDE 2- b", "3": "MADDE 3- c", "4": "MADDE 4- d"},
        ),
        (  # ön söz son satırın ardındadır; o satır tartıya girmez
            "Madde 1 Amaç\nMadde 2 Yürütme\nBu Yönetmelik, 5411 sayılı Kanunun 93 üncü maddesine dayanılarak hazırlanmıştır.\nMADDE 1- a\nMADDE 2- b",
            {"1": "MADDE 1- a", "2": "MADDE 2- b"},
        ),
        (  # gövdedeki iki tireli başlık beş madde taşıyor
            "Madde 1 Amaç\nMadde 2 Kapsam.\nMadde 3 Tanımlar\nMadde 4 Süre\nMadde 5 Yürütme\nMadde 1 ilâ 4 – (Mülga: x)\nMADDE 5- e",
            {"1": "Madde 1 ilâ 4 – (Mülga: x)", "3": "Madde 1 ilâ 4 – (Mülga: x)", "5": "MADDE 5- e"},
        ),
        (  # aralıklı noktalı dolgu cümle değildir
            "Madde 1 Amaç . . . .\nMadde 2 Kapsam . . . .\nMadde 3 Yürütme . . . .\nMADDE 1- a\nMADDE 2- b\nMADDE 3- c",
            {"1": "MADDE 1- a", "2": "MADDE 2- b", "3": "MADDE 3- c"},
        ),
    ],
)
def test_madde_ayikla_icindekiler_listesinde_noktali_satir_ve_on_soz_olabilir(metin, beklenen):
    for no, madde in beklenen.items():
        assert mg.madde_ayikla(metin, no) == madde, no


@pytest.mark.parametrize(
    ("metin", "beklenen"),
    [
        (
            "Madde 1\na.\nMadde 2\nb.\nMadde 3\nc.\nMadde 4\nŞu hüküm uygulanır:\nMadde 2 – yabancı\nMadde 5\ne.",
            {"1": "Madde 1\na.", "2": "Madde 2\nb.", "4": "Madde 4\nŞu hüküm uygulanır:", "5": "Madde 5\ne."},
        ),
        (  # tek cümle yeter; ardında dipnot imi
            "Madde 1\na\nMadde 2\nb.[1] (2)\nMadde 3\nc\nMadde 4\nŞu hüküm uygulanır:\nMadde 1 – yabancı\nMadde 5\ne",
            {"1": "Madde 1\na", "2": "Madde 2\nb.[1] (2)", "3": "Madde 3\nc", "5": "Madde 5\ne"},
        ),
        ("Madde 1\nŞu hüküm uygulanır:\nMadde 1 – yabancı\nMadde 2\nb.", {"1": "Madde 1\nŞu hüküm uygulanır:", "2": "Madde 2\nb."}),  # tek başlık liste değildir
        ("Madde 1\na.\nMadde 2\nb.\nMadde 1 ilâ 2 – (x)", {"1": "Madde 1\na.", "2": "Madde 2\nb."}),
        # giriş cümlesinin ardındaki `Madde 1 –` gövdeyi açmaz
        ("Madde 1\na\nMadde 2\n1 inci maddesi aşağıdaki şekilde değiştirilmiştir:\nMADDE 1- x\nMadde 3\nc", {"1": "Madde 1\na", "3": "Madde 3\nc"}),
        ("Madde 1\na\nMadde 2\nb\nMadde 1/A – (Ek: x)", {"1": "Madde 1\na", "2": "Madde 2\nb", "1/A": "Madde 1/A – (Ek: x)"}),  # gövdeyi m.1 açar, m.1/A değil
        ("Madde 1\na\nMadde 2\nb\nGeçici Madde 1 – x", {"1": "Madde 1\na", "2": "Madde 2\nb"}),
        ("Madde 1\na\nMadde 2\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.\nMADDE 1- yabancı", {"1": "Madde 1\na"}),  # kanun bittikten sonra
        (
            "Madde 1\na\nMadde 2\nb\nMadde 3\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.\nMadde 1 – x\nMadde 2 – y\nMadde 3 – z",
            {"1": "Madde 1\na", "2": "Madde 2\nb", "3": "Madde 3\nBu Kanun hükümlerini Bakanlar Kurulu yürütür."},
        ),
        # Yürütme maddesi olmayan metne bütün bir kanun eklenmiş: maddelerin hiçbiri ya da yalnız yarısı hüküm taşımıyor.
        ("Madde 1\na.\nMadde 2\nb.\nMadde 3\nc.\nMadde 1 – x\nMadde 2 – y\nMadde 3 – z", {"1": "Madde 1\na.", "2": "Madde 2\nb.", "3": "Madde 3\nc."}),
        ("Madde 1\na\nMadde 2\nb.\nMadde 3\nc\nMadde 1 – x\nMadde 2 – y\nMadde 3 – z", {"1": "Madde 1\na", "2": "Madde 2\nb.", "3": "Madde 3\nc"}),
        ("Madde 1\na. \nMadde 2\nb.\u00a0\nMadde 3\nc.\nMadde 1 – x\nMadde 2 – y\nMadde 3 – z", {"1": "Madde 1\na.", "2": "Madde 2\nb."}),  # cümlenin ardında boşluk
        # Hiçbir madde cümleyle bitmiyor ama kanun maddelerini tiresiz yazıyor: tireli başlık yalnız alıntıda; önekli başlık sayılmaz.
        ("Madde 1\na\nMadde 2\nŞu hüküm uygulanır:\nMadde 1 – yabancı", {"1": "Madde 1\na", "2": "Madde 2\nŞu hüküm uygulanır:"}),
        (
            "Madde 1\na\nMadde 2\nb\nMadde 3\nŞu hüküm uygulanır:\nMadde 1 – yabancı\nMadde 4\nd\nEk Madde 1 – e\nGeçici Madde 1 – f\nGeçici Madde 2 – g",
            {"1": "Madde 1\na", "2": "Madde 2\nb", "4": "Madde 4\nd"},
        ),
    ],
)
def test_madde_ayikla_basliklari_tiresiz_yazan_kanunun_maddeleri_icindekiler_sayilmaz(metin, beklenen):
    for no, madde in beklenen.items():
        assert mg.madde_ayikla(metin, no) == madde, no


def test_madde_ayikla_genis_aralik_ve_atlamali_tiresiz_metin_baslik_sayilmaz():
    genis = "Madde 1-600- (Mülga: x)"  # aralık en çok 500 numara: bu, 1 inci maddedir
    assert mg.madde_ayikla(genis, "1") == genis
    assert mg.madde_ayikla(genis, "300") is None and mg.madde_ayikla(genis, "600") is None
    # Mülga madde atlama izni yalnız tek başına duran satırındır; `Madde 6 İşyerinin …` cümle başı olabilir.
    tiresiz = "Madde 1\na\nMadde 2\nb\nMadde 3\nc\nMadde 6 İşyerinin d"
    assert mg.madde_ayikla(tiresiz, "3") == "Madde 3\nc\nMadde 6 İşyerinin d"
    assert mg.madde_ayikla(tiresiz, "6") is None
    # Ortak başlıktan sonra sıra SON numaradan sürer.
    assert mg.madde_ayikla("MADDE 1- a\nMadde 2-4 - (Mülga: x)\nMadde 5\nb", "5") == "Madde 5\nb"


def test_madde_ayikla_aday_sinirinda_yarim_tarama_yok_sayilmaz():
    """Başlık olmayan «Madde» satırlarıyla dolu metin: `MADDE_AZAMI_ADAY` aşılınca tarama yarımdır, hata fırlatılır (`None` değil)."""
    aday = "Madde kenar başlığı\n"
    tam = "MADDE 1- a\n" + aday * (mg.MADDE_AZAMI_ADAY - 1)
    assert mg.madde_ayikla(tam, "2") is None  # tam sınırda tarama tamamlanır
    for no in ("2", "1"):  # "1": maddenin nerede bittiği bilinmiyor
        with pytest.raises(AdaptorHatasi) as e:
            mg.madde_ayikla(tam + aday, no)
        assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "madde_basligi_siniri")


def test_madde_ayikla_turkce_harfli_madde_kendi_metnini_verir():
    metin = "MADDE 8/C- c\nMADDE 8/Ç- ç\nMADDE 8/G- g\nMADDE 8/Ğ- ğ\nMADDE 8/I- ı\nMADDE 8/İ- i\nMADDE 8/ÇÇ- çç\nMADDE 9- x"
    for no, beklenen in [
        ("8/C", "MADDE 8/C- c"), ("8/c", "MADDE 8/C- c"), ("8/Ç", "MADDE 8/Ç- ç"), ("8-ç", "MADDE 8/Ç- ç"), ("8/G", "MADDE 8/G- g"), ("8/ğ", "MADDE 8/Ğ- ğ"), ("8/çç", "MADDE 8/ÇÇ- çç"),
        ("8/I", "MADDE 8/I- ı"), ("8/ı", "MADDE 8/I- ı"), ("8/İ", "MADDE 8/İ- i"), ("8/i", "MADDE 8/İ- i"),  # Türkçe harf çiftleri: ı ↔ I, i ↔ İ
    ]:
        assert mg.madde_ayikla(metin, no) == beklenen, no
    # Çift yoksa ASCII yazım (tr:// adresi harfi katlar) tek adayı bulur; C/Ç gibi başka harfler hiçbir zaman birbirinin yerine geçmez.
    assert mg.madde_ayikla("MADDE 3/H- h\nMADDE 3/I- ı\nMADDE 4- x", "3-i") == "MADDE 3/I- ı"
    assert mg.madde_ayikla("MADDE 41/H- h\nMADDE 41/İ- i\nMADDE 42- x", "41/I") == "MADDE 41/İ- i"
    assert mg.madde_ayikla("MADDE 5/C- c\nMADDE 6- x", "5/Ç") is None
    assert mg.madde_ayikla("MADDE 5/Ç- ç\nMADDE 6- x", "5/C") is None


async def test_madde_ayikla_metin_ciktisiyla_birlikte_calisir(hat_yap):
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_iframe_9001.htm")))
    belge = await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    assert mg.madde_ayikla(belge.metin, "344") == "MADDE 344- (1) Sentetik üç yüz kırk dördüncü madde, birinci fıkra.\n(2) İkinci fıkra: ığdır şehri örneği."
    assert mg.madde_ayikla(belge.metin, "344/A") == "MADDE 344/A- (1) Harfli madde metni."
    assert mg.madde_ayikla(belge.metin, "345") == "MADDE 345- (1) Sentetik üç yüz kırk beşinci madde."
    assert mg.madde_ayikla(belge.metin, "346").startswith("MADDE 346 – (1) Sentetik üç yüz kırk altıncı madde")
    assert mg.madde_ayikla(belge.metin, "999") is None
    assert len(hat.istekler) == 1  # madde_ayikla istek atmaz


def test_madde_ayikla_saf_islevdir_islem_degildir():
    assert "madde_ayikla" not in mg.islemler
    assert not inspect.iscoroutinefunction(mg.madde_ayikla)
    metin = KANUN_METNI
    assert mg.madde_ayikla(metin, "344") == mg.madde_ayikla(metin, "344") and metin == KANUN_METNI


# --- madde_ayikla: büyük girdide doğrusal ----------------------------------------------------------------

BUYUK_BAYT = 1_000_000
AZAMI_SURE_SN = 10.0
"""Doğrusalı kareselden ayıran bol sınır: en ağır aile boşta ≈ 2 sn, yüklü makinede 5 sn'yi aşabiliyor; karesel hâli dakikalar sürer."""


def _sureli(islev, *args):
    bas = time.perf_counter()
    try:
        sonuc = islev(*args)
    except AdaptorHatasi as e:  # sınır aşıldı: "madde yok" değil "aranamadı" (M2); süre yine ölçülür
        assert e.sebep == "ayristirma" and e.ayrinti in {"madde_basligi_siniri", "madde_metni_cok_buyuk"}, (e.sebep, e.ayrinti)
        sonuc = e
    return time.perf_counter() - bas, sonuc


def test_madde_ayikla_1_mb_gercekci_metin_doğrusal():
    parcalar = [f"MADDE {n}- (1) Sentetik madde metni, satır dolgusu. " + "Lorem ipsum dolor sit amet. " * 8 for n in range(1, 3000)]
    metin = "\n".join(parcalar)
    assert len(metin) > BUYUK_BAYT * 0.8
    sure, sonuc = _sureli(mg.madde_ayikla, metin, "2999")
    assert sonuc.startswith("MADDE 2999- ") and "MADDE 3000" not in sonuc
    assert sure < AZAMI_SURE_SN
    sure, sonuc = _sureli(mg.madde_ayikla, metin, "9999")
    assert sonuc is None and sure < AZAMI_SURE_SN


@pytest.mark.parametrize(
    ("ad", "metin"),
    [
        ("satir_sonlari", "\n" * BUYUK_BAYT),
        ("yatay_bosluk", " " * BUYUK_BAYT + "MADDE 1-"),
        ("bosluk_satirlari", "  \n" * (BUYUK_BAYT // 3)),
        ("tek_satir_madde_yigini", "MADDE 1- " * (BUYUK_BAYT // 9)),
        ("baslik_yigini", "MADDE 1-\n" * (BUYUK_BAYT // 9)),
        ("bitmeyen_rakam", "MADDE " + "1" * BUYUK_BAYT),
        ("bitmeyen_harf", "MADDE 1/" + "A" * BUYUK_BAYT),
        ("bitmeyen_onek", "Ek " * (BUYUK_BAYT // 3)),
        ("madde_bosluk_yigini", "MADDE" + " " * BUYUK_BAYT + "x"),
        ("sekme_ve_satirlar", "MADDE \t" * (BUYUK_BAYT // 7)),
        ("karisik", ("MADDE 12   \nEk Madde\t5 \n  Geçici   Madde 7  \n" * (BUYUK_BAYT // 45))),
        ("bitmeyen_aralik", "Madde 1" + " - 2" * (BUYUK_BAYT // 4)),
        ("aralik_yigini", ("Madde 1" + " ve 2" * 30 + " \n") * (BUYUK_BAYT // 160)),
        ("dipnot_yigini", "Madde 1" + "[1]" * (BUYUK_BAYT // 3)),
        ("bagsiz_bosluk", "Madde 1" + " " * BUYUK_BAYT + "ve" + " " * BUYUK_BAYT + "x"),
        ("noktali_bosluk", "Madde 1" + " " * BUYUK_BAYT + "." + " " * BUYUK_BAYT + "x"),
        ("tireli_bosluk", "Madde 1 - 2" + " " * BUYUK_BAYT + "-" + " " * BUYUK_BAYT + "x"),
        ("cift_onek", "Ek" + " " * BUYUK_BAYT + "Geçici" + " " * BUYUK_BAYT + "Madde" + " " * BUYUK_BAYT + "x"),
        ("ciplak_satirlar", "Madde 1\nMadde 2\n" * (BUYUK_BAYT // 16)),
        ("parantezli_aralik", "Madde 1 - 9 (x)\n" * (BUYUK_BAYT // 32) + "Ek Madde 5 - x\nMadde 5 uyarınca\n" * (BUYUK_BAYT // 64)),
        # Aralığı sıradaki düz başlık onaylar; her satırda baştan aranırsa süre kareseldir (1 MB'ta saatler): iki aile bu yüzden 100 KB.
        ("parantezli_numara", "Madde (1 - 9) (x)\n" * (BUYUK_BAYT // 180)),
        ("parantezli_numara_sonda_baslik", "Madde (1 - 9) (x)\n" * (BUYUK_BAYT // 180) + "Madde 10 – "),
        ("parantezli_kalan", "Madde 1 - 9 (" + "a(b)c) " * (BUYUK_BAYT // 7) + "x"),
        ("icindekiler_bosluk", "Madde 1 Amaç\nMadde 2 Kapsam. (1) [2]" + " " * BUYUK_BAYT + "x\nMadde 3 Süre\nMadde 1 – a"),
        ("alinti_adaylari", "MADDE 1- a\n" + "aşağıdaki madde eklenmiştir.\nMADDE 9- b\n" * (BUYUK_BAYT // 40) + "MADDE 10- c"),
    ],
)
def test_madde_ayikla_kotu_girdide_dogrusal(ad, metin):
    """Her aile 1 MB: geri izlemeli bir kalıp dakikalarca sürerdi; burada saniyeler içinde (çok bol sınır) biter."""
    sure, _ = _sureli(mg.madde_ayikla, metin, "5/A")
    assert sure < AZAMI_SURE_SN, f"{ad}: {sure:.2f} sn"
    sure, _ = _sureli(mg.madde_ayikla, metin, "1")
    assert sure < AZAMI_SURE_SN, f"{ad}: {sure:.2f} sn"


@pytest.mark.parametrize(
    "madde_no",
    ["1" + " " * BUYUK_BAYT + "x", "111111" + "\t" * BUYUK_BAYT + "/", "1" + " " * BUYUK_BAYT + "/" + " " * BUYUK_BAYT + "ABCD", "1/" + "A" * BUYUK_BAYT, "9" * BUYUK_BAYT],
    ids=["rakam_bosluk", "sekme_yigini", "iki_bosluk_yigini", "uzun_harf", "uzun_rakam"],
)
def test_madde_no_girdisi_buyuk_girdide_dogrusal_ve_gecersiz(madde_no):
    """`madde_no` girdisi (`_MADDE_GIRDISI`) uzun boşluk/harf/rakam dizisinde de doğrusaldır; biçim bozuk olduğundan `None` döner."""
    sure, sonuc = _sureli(mg.madde_ayikla, "MADDE 1- metin", madde_no)
    assert sonuc is None and sure < 1.0


def test_madde_ayikla_cok_sayida_baslikta_sonuc_dogru():
    metin = "\n".join(f"MADDE {n}- x{n}" for n in range(1, 100_001))
    sure, sonuc = _sureli(mg.madde_ayikla, metin, "77777")
    assert sonuc == "MADDE 77777- x77777" and sure < AZAMI_SURE_SN


# --- arama: künye ---------------------------------------------------------------------------------------------


async def test_sentetik_arama_kunyeleri(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await mg.ara(hat.istemci, ifade="sentetik", tur=1)
    assert isinstance(sonuc, AramaSonucu) and sonuc.toplam == 3  # süzgeçli toplam (recordsFiltered), recordsTotal (852) değil
    assert all(isinstance(k, MevzuatKunye) for k in sonuc.ogeler) and len(sonuc.ogeler) == 3
    bir, iki, uc = sonuc.ogeler
    assert bir.model_dump(mode="json") == {
        "tip": "mevzuat",
        "kaynak": "mevzuat_gov",
        "kimlik": "mevzuat_gov:1.5.9001",
        "mevzuat_no": "9001",
        "ad": "SENTETİK ÖRNEK KANUN",
        "tur": "1",
        "tertip": "5",
        "rg_tarihi": "2011-02-04",
        "rg_sayisi": "27836",
        "gerekce_id": None,
        "resmi_link": "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=9001&MevzuatTur=1&MevzuatTertip=5",
        "tr_uri": "tr://kanun/9001",
        "validity_signal": None,
        "bayatlik": None,
        "consensus_signal": None,
    }
    assert (iki.kimlik, iki.mevzuat_no, iki.tertip, iki.rg_tarihi, iki.rg_sayisi, iki.tr_uri) == (
        "mevzuat_gov:1.5.9002", "9002", "5", date(2012, 7, 1), "28000", "tr://kanun/9002",
    )  # fmt: skip  # "09002" → "9002"; ISO tarih-saat → gün; sayı → metin
    assert (uc.ad, uc.rg_tarihi, uc.rg_sayisi) == ("SENTETİK ÜÇÜNCÜ & DÖRDÜNCÜ KANUN", None, None)  # alanı olmayan/boş RG bilgisi: None, uyarı yok
    assert sonuc.uyarilar == []
    assert len({k.kimlik for k in sonuc.ogeler}) == 3 and all(k.resmi_link.startswith("https://www.mevzuat.gov.tr/") for k in sonuc.ogeler)


async def test_kimlik_metin_girdisine_olduğu_gibi_verilir(hat_yap):
    """Künyedeki kimlik `mevzuat_gov:<tur>.<tertip>.<no>`; parçaları `metin`'e aynen verilebilir."""
    hat = hat_yap(_arama(_oge(**{mg.OGE_NO_ALANI: "0006698"})), html_yanit("<p>MADDE 1- x</p>"))
    (kunye,) = (await mg.ara(hat.istemci, ifade="kvkk", tur=1)).ogeler
    assert kunye.kimlik == "mevzuat_gov:1.5.6698" and kunye.mevzuat_no == "6698"
    tur, tertip, no = kunye.kimlik.removeprefix("mevzuat_gov:").split(".")
    await mg.metin(hat.istemci, tur=int(tur), no=no, tertip=tertip)
    assert dict(hat.istekler[1].url.params) == {"MevzuatTur": "1", "MevzuatNo": "6698", "MevzuatTertip": "5"}


@pytest.mark.parametrize(("tur", "tr_uri"), [(1, "tr://kanun/6698"), (2, None), (5, "tr://mulga/6698"), (7, None), (99, None)])
async def test_tr_uri_yalniz_kanun_ve_mulga_icin(hat_yap, tur, tr_uri):
    hat = hat_yap(_arama(_oge(**{mg.OGE_NO_ALANI: 6698, mg.OGE_TUR_ALANI: tur})))
    (kunye,) = (await mg.ara(hat.istemci, ifade="kvkk", tur=tur)).ogeler
    assert kunye.tr_uri == tr_uri
    assert kunye.kimlik == f"mevzuat_gov:{tur}.5.6698"
    assert kunye.resmi_link == f"https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur={tur}&MevzuatTertip=5"


@pytest.mark.parametrize(
    ("tertip", "tr_uri", "uyari_var"),
    [("3", None, False), ("4", "tr://kanun/6698", False), ("5", "tr://kanun/6698", False), ("2", None, False), ("1", None, False), ("6", None, True), ("35", None, True), ("0", None, True)],
)
async def test_kanun_serisi_korumasi_tr_uri_yalniz_tertip_4_ya_da_5(hat_yap, tertip, tr_uri, uyari_var):
    """Görev 12b ek 1: tertip 3 = 1960 öncesi seri (aynı numara başka kanun): künye kalır, `tr_uri` üretilmez, uyarı yazılmaz."""
    hat = hat_yap(_arama(_oge(**{mg.OGE_NO_ALANI: 6698, mg.OGE_TERTIP_ALANI: tertip})))
    sonuc = await mg.ara(hat.istemci, ifade="kvkk", tur=1)
    (kunye,) = sonuc.ogeler
    assert (kunye.kimlik, kunye.tertip, kunye.tr_uri) == (f"mevzuat_gov:1.{tertip}.6698", tertip, tr_uri)
    assert "tr_uri_uretilemedi" not in sonuc.uyarilar  # eski seri bir veri kalitesi sorunu değildir
    assert ("tertip_bilinmiyor" in sonuc.uyarilar) is uyari_var  # 12b inceleme I-1: Düstur 1–5 dışı tertip görünür; eski seri (1–3) sessiz


@pytest.mark.parametrize("tur", [4, 7, 9])
async def test_tertip_bilinmiyor_yalniz_kanun_turunde(hat_yap, tur):
    """12b inceleme I-1: KHK/CBK/yönetmelik/tebliğ künyesi zaten `tr_uri: None`dur; tertip beklentisi Kanun serisine özgüdür."""
    hat = hat_yap(_arama(_oge(**{mg.OGE_NO_ALANI: 375, mg.OGE_TERTIP_ALANI: "35", mg.OGE_TUR_ALANI: _YOK})))
    sonuc = await mg.ara(hat.istemci, ifade="khk", tur=tur)
    (kunye,) = sonuc.ogeler
    assert kunye.tr_uri is None
    assert "tertip_bilinmiyor" not in sonuc.uyarilar


async def test_mulga_kunye_adresi_tertibe_bakmaz(hat_yap):
    """F5: 818'in tertibi 3'tür (TS eşi aynı adla)."""
    hat = hat_yap(_arama(_oge(**{mg.OGE_NO_ALANI: 818, mg.OGE_TERTIP_ALANI: "3", mg.OGE_TUR_ALANI: _YOK})))
    (kunye,) = (await mg.ara(hat.istemci, ifade="borçlar", tur=5)).ogeler
    assert (kunye.kimlik, kunye.tur, kunye.tr_uri) == ("mevzuat_gov:5.3.818", "5", "tr://mulga/818")


async def test_resmi_link_istekteki_turu_tasir(hat_yap):
    hat = hat_yap(_arama(_oge(**{mg.OGE_TUR_ALANI: _YOK, mg.OGE_TERTIP_ALANI: "3", mg.OGE_NO_ALANI: "375"})))
    (kunye,) = (await mg.ara(hat.istemci, ifade="khk", tur=4)).ogeler
    assert (kunye.kimlik, kunye.tur, kunye.tertip, kunye.tr_uri) == ("mevzuat_gov:4.3.375", "4", "3", None)  # tür alanı yok: istekteki kod
    assert kunye.resmi_link == "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=375&MevzuatTur=4&MevzuatTertip=3"


@pytest.mark.parametrize(
    ("ham_tur", "beklenen"),
    [("Kanun", "Kanun"), ("  Cumhurbaşkanlığı Kararnamesi  ", "Cumhurbaşkanlığı Kararnamesi"), (1, "1"), ("1", "1"), (_YOK, "1"), (None, "1"), ("", "1"), ("  ", "1")],
)
async def test_tur_alani_yazilir_yoksa_istekteki_kod(hat_yap, ham_tur, beklenen):
    hat = hat_yap(_arama(_oge(**{mg.OGE_TUR_ALANI: ham_tur})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert [k.tur for k in sonuc.ogeler] == [beklenen]
    assert "ayristirma_kaymasi_olasi" not in sonuc.uyarilar


@pytest.mark.parametrize("ham_tur", [2, "2", "02", 99, "07"])
async def test_baska_turun_ogesi_yanlis_kunyeye_donusmez(hat_yap, ham_tur):
    """Kaynak türü süzmemişse (öğenin sayısal türü istenenle farklı) yanlış türün künyesi üretilmez: öğe atlanır."""
    hat = hat_yap(_arama(_oge(**{mg.OGE_TUR_ALANI: ham_tur}), _oge(**{mg.OGE_NO_ALANI: 9002})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert [k.mevzuat_no for k in sonuc.ogeler] == ["9002"]
    assert "ayristirma_kaymasi_olasi" in sonuc.uyarilar and sonuc.toplam == 2  # toplam kaynağınkidir


@pytest.mark.parametrize("ham_tur", [{"id": 1, "ad": "Kanun"}, ["Kanun"], 1.0, True, False])
async def test_okunamayan_tur_ogeyi_tutar_uyari_verir(hat_yap, ham_tur):
    hat = hat_yap(_arama(_oge(**{mg.OGE_TUR_ALANI: ham_tur})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert [(k.tur, k.tr_uri) for k in sonuc.ogeler] == [("1", "tr://kanun/9001")]
    assert "ayristirma_kaymasi_olasi" in sonuc.uyarilar


@pytest.mark.parametrize(
    "alanlar",
    [
        {mg.OGE_NO_ALANI: _YOK},
        {mg.OGE_NO_ALANI: None},
        {mg.OGE_NO_ALANI: ""},
        {mg.OGE_NO_ALANI: "   "},
        {mg.OGE_AD_ALANI: _YOK},
        {mg.OGE_AD_ALANI: None},
        {mg.OGE_AD_ALANI: ""},
        {mg.OGE_AD_ALANI: "   "},
        {mg.OGE_AD_ALANI: VURGU.format("")},  # temizlenince boş
        {mg.OGE_AD_ALANI: "<b></b>"},
        {mg.OGE_AD_ALANI: 123},
        {mg.OGE_AD_ALANI: ["Ad"]},
        {mg.OGE_TERTIP_ALANI: _YOK},
        {mg.OGE_TERTIP_ALANI: None},
        {mg.OGE_TERTIP_ALANI: ""},
        {mg.OGE_TERTIP_ALANI: "  "},
        # numara okunamıyor / kalıba uymuyor
        {mg.OGE_NO_ALANI: "6698/A"},
        {mg.OGE_NO_ALANI: "12a"},
        {mg.OGE_NO_ALANI: "-5"},
        {mg.OGE_NO_ALANI: 0},
        {mg.OGE_NO_ALANI: "000"},
        {mg.OGE_NO_ALANI: -5},
        {mg.OGE_NO_ALANI: 1234567},  # 7 hane: `metin` kabul etmez
        {mg.OGE_NO_ALANI: "٦٦٩٨"},  # Arap-Hint rakamları
        {mg.OGE_NO_ALANI: 6698.0},
        {mg.OGE_NO_ALANI: True},
        {mg.OGE_NO_ALANI: [6698]},
        {mg.OGE_NO_ALANI: {"no": 6698}},
        # tertip okunamıyor / kalıba uymuyor
        {mg.OGE_TERTIP_ALANI: "x"},
        {mg.OGE_TERTIP_ALANI: 123},
        {mg.OGE_TERTIP_ALANI: -1},
        {mg.OGE_TERTIP_ALANI: 5.0},
        {mg.OGE_TERTIP_ALANI: True},
        {mg.OGE_TERTIP_ALANI: "5.0"},
        {mg.OGE_TERTIP_ALANI: ["5"]},
    ],
    ids=repr,
)
async def test_eksik_ya_da_okunamayan_no_ad_tertip_ogeyi_atar(hat_yap, alanlar):
    hat = hat_yap(_arama(_oge(**alanlar), _oge(**{mg.OGE_NO_ALANI: 9002}), toplam=2))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert [k.mevzuat_no for k in sonuc.ogeler] == ["9002"]  # bozuk öğe atlanır, kalanlar sürer; çökmez
    assert sonuc.toplam == 2  # toplam kaynağınkidir
    assert "ayristirma_kaymasi_olasi" in sonuc.uyarilar


@pytest.mark.parametrize("oge", [None, 5, "metin", ["mevzuatNo"], True])
async def test_nesne_olmayan_oge_atlanir(hat_yap, oge):
    hat = hat_yap(_arama(oge, _oge(), toplam=2))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert len(sonuc.ogeler) == 1 and "ayristirma_kaymasi_olasi" in sonuc.uyarilar


@pytest.mark.parametrize(
    "genel",
    [
        {"no": 9001, "ad": "Ad", "tertip": 5, "tur": 1},
        {"no": 9001, "adi": "Ad", "tertip": 5},
        {"kanunNo": 9001, "mevzuatAd": "Ad", "tertip": 5},  # bedesten adları, burada aday değil
        {"MevzuatNo": 9001, "MevzuatAdi": "Ad", "MevzuatTertip": 5},
        {"mevzuat_no": 9001, "mevzuat_adi": "Ad", "mevzuat_tertip": 5},
        {"id": 9001, "name": "Ad", "title": "Ad", "baslik": "Ad", "tur": 1},
    ],
)
async def test_alan_adlari_varliga_ozeldir_genel_yedek_yok(hat_yap, genel):
    hat = hat_yap(_arama(genel))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert sonuc.ogeler == [] and "ayristirma_kaymasi_olasi" in sonuc.uyarilar


@pytest.mark.parametrize("ham", ["yarın", "31.02.2011", "2011-13-01", "04/02/2011", 1296777600000, {"gun": 4}, ["04.02.2011"], True, 1.5, "9999-12-31T23:59:59-12:00"])
async def test_okunamayan_rg_tarihi_oge_kalir_ve_kayma_uyarisi(hat_yap, ham):
    hat = hat_yap(_arama(_oge(**{mg.OGE_RG_TARIHI_ALANI: ham})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert [(k.mevzuat_no, k.rg_tarihi) for k in sonuc.ogeler] == [("9001", None)]
    assert "ayristirma_kaymasi_olasi" in sonuc.uyarilar


@pytest.mark.parametrize("ham", [{"sayi": 1}, ["27836"], 1.5, True, "x" * 65])
async def test_okunamayan_rg_sayisi_oge_kalir_ve_kayma_uyarisi(hat_yap, ham):
    hat = hat_yap(_arama(_oge(**{mg.OGE_RG_SAYISI_ALANI: ham})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert [(k.mevzuat_no, k.rg_sayisi) for k in sonuc.ogeler] == [("9001", None)]
    assert "ayristirma_kaymasi_olasi" in sonuc.uyarilar


@pytest.mark.parametrize(("ham", "beklenen"), [("04.02.2011", date(2011, 2, 4)), ("2011-02-04", date(2011, 2, 4)), ("2011-02-03T22:00:00.000Z", date(2011, 2, 4)), ("2011-02-03T21:00:00.000Z", date(2011, 2, 3)), ("2012-07-01T21:00:00Z", date(2012, 7, 2)), (None, None), ("", None), ("  ", None), (_YOK, None)])
async def test_rg_tarihi_bicimleri(hat_yap, ham, beklenen):
    hat = hat_yap(_arama(_oge(**{mg.OGE_RG_TARIHI_ALANI: ham})))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert sonuc.ogeler[0].rg_tarihi == beklenen and "ayristirma_kaymasi_olasi" not in sonuc.uyarilar


async def test_ad_ve_rg_sayisi_kisaltilir_ve_temizlenir(hat_yap):
    hat = hat_yap(_arama(_oge(**{mg.OGE_AD_ALANI: "Ü" * 5000, mg.OGE_RG_SAYISI_ALANI: "  28050\n(Mükerrer) "})))
    (kunye,) = (await mg.ara(hat.istemci, ifade="kira", tur=1)).ogeler
    assert kunye.ad == "Ü" * mg.AD_AZAMI_KARAKTER and kunye.rg_sayisi == "28050 (Mükerrer)"


async def test_bos_sonuc(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    sonuc = await mg.ara(hat.istemci, ifade="olmayan", tur=1)
    assert (sonuc.ogeler, sonuc.toplam, sonuc.uyarilar) == ([], 0, [])


# --- arama: istek gövdesi, sayfalama ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("sayfa", "boyut", "start", "length"),
    [(0, 10, 0, 10), (1, 10, 10, 10), (2, 25, 50, 25), (0, 1, 0, 1), (7, 1, 7, 1), (3, 100, 300, 100), (1_000_000, 100, 100_000_000, 100)],
)
async def test_sayfa_0_tabanli_start_sayfa_carpi_boyut(hat_yap, sayfa, boyut, start, length):
    hat = hat_yap(_arama())
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1, sayfa=sayfa, boyut=boyut)
    govde = istek_govdesi(hat.istekler[0])
    assert (govde["start"], govde["length"]) == (start, length) and sonuc.uyarilar == []


async def test_varsayilanlar_sayfa_0_boyut_10_yer_baslik(hat_yap):
    imza = inspect.signature(mg.ara).parameters
    assert (imza["yer"].default, imza["sayfa"].default, imza["boyut"].default) == ("Baslik", 0, 10)
    hat = hat_yap(_arama())
    await mg.ara(hat.istemci, ifade="kira", tur=1)
    govde = istek_govdesi(hat.istekler[0])
    assert (govde["start"], govde["length"], govde["parameters"]["AranacakYer"]) == (0, 10, "Baslik")


@pytest.mark.parametrize("boyut", [101, 250, 10_000])
async def test_boyut_100u_asarsa_kirpilir_ve_uyarilir(hat_yap, boyut):
    hat = hat_yap(_arama())
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1, sayfa=3, boyut=boyut)
    govde = istek_govdesi(hat.istekler[0])
    assert (govde["start"], govde["length"]) == (300, 100)  # start kırpılmış boyuta göre
    assert sonuc.uyarilar == ["boyut_kirpildi"] and "boyut_kirpildi" in BILINEN_UYARILAR


async def test_boyut_100_kirpilmaz(hat_yap):
    hat = hat_yap(_arama())
    assert (await mg.ara(hat.istemci, ifade="kira", tur=1, boyut=100)).uyarilar == []
    assert istek_govdesi(hat.istekler[0])["length"] == 100


@pytest.mark.parametrize("yer", ["Baslik", "Icerik", "Tumu"])
@pytest.mark.parametrize("tur", [1, 2, 99])
async def test_yer_ve_tur_govdeye_aynen_gider(hat_yap, yer, tur):
    hat = hat_yap(_arama())
    await mg.ara(hat.istemci, ifade="kira", tur=tur, yer=yer)
    parametreler = istek_govdesi(hat.istekler[0])["parameters"]
    assert (parametreler["AranacakYer"], parametreler["MevzuatTur"]) == (yer, tur)


@pytest.mark.parametrize("ifade", ["ab", "x" * 250, " ab ", "  " + "x" * 250 + "  ", "İ" * 250, "a b"])
async def test_gecerli_ifade_kabul_edilir(hat_yap, ifade):
    hat = hat_yap(_arama())
    await mg.ara(hat.istemci, ifade=ifade, tur=1)
    assert len(hat.istekler) == 1


async def test_istek_basliklari_antiforgery_uydurmaz(hat_yap):
    """Antiforgery/çerez ölçülmedi: adaptör belirteç kazımaz ya da uydurmaz; başlık eklemez."""
    hat = hat_yap(_arama())
    await mg.ara(hat.istemci, ifade="kira", tur=1)
    basliklar = {ad.lower() for ad in hat.istekler[0].headers}
    assert basliklar <= {"host", "accept", "accept-encoding", "connection", "user-agent", "content-length", "content-type"}, basliklar
    assert "RequestVerificationToken" not in hat.istekler[0].content.decode("utf-8") and len(hat.istekler) == 1


@pytest.mark.parametrize(
    ("yanit", "sebep"),
    [
        (httpx.Response(400, text="Bad Request"), "http_400"),
        (httpx.Response(403, text="forbidden"), "http_403"),
        (html_yanit("<html>The required antiforgery token was not supplied</html>"), "ayristirma"),
    ],
    ids=["400", "403", "200_html"],
)
async def test_antiforgery_reddi_yuzeye_cikar_belirtec_aranmaz(hat_yap, yanit, sebep):
    hat = hat_yap(yanit)
    with pytest.raises(AdaptorHatasi) as e:
        await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert e.value.sebep == sebep
    assert len(hat.istekler) == 1  # ikinci bir istek (belirteç için sayfa çekme) atılmaz


# --- arama: girdi doğrulama (istek atılmadan) ------------------------------------------------------------------


GECERSIZ_ARAMA = [
    ({"ifade": None}, "gecersiz_ifade"),
    ({"ifade": 123}, "gecersiz_ifade"),
    ({"ifade": ["kira"]}, "gecersiz_ifade"),
    ({"ifade": b"kira"}, "gecersiz_ifade"),
    ({"ifade": ""}, "gecersiz_ifade"),
    ({"ifade": "   "}, "gecersiz_ifade"),
    ({"ifade": "a"}, "gecersiz_ifade"),
    ({"ifade": "  a  "}, "gecersiz_ifade"),
    ({"ifade": "x" * 251}, "gecersiz_ifade"),
    ({"ifade": " " + "x" * 251}, "gecersiz_ifade"),
    ({"ifade": "\ud800ab"}, "gecersiz_ifade"),  # yalnız vekil karakter: UTF-8'e kodlanamaz
    ({"tur": None}, "gecersiz_tur"),
    ({"tur": "1"}, "gecersiz_tur"),
    ({"tur": "Kanun"}, "gecersiz_tur"),
    ({"tur": True}, "gecersiz_tur"),
    ({"tur": 1.0}, "gecersiz_tur"),
    ({"tur": 0}, "gecersiz_tur"),
    ({"tur": -1}, "gecersiz_tur"),
    ({"tur": 100}, "gecersiz_tur"),
    ({"tur": [1]}, "gecersiz_tur"),
    ({"yer": "baslik"}, "gecersiz_yer"),
    ({"yer": "BASLIK"}, "gecersiz_yer"),
    ({"yer": ""}, "gecersiz_yer"),
    ({"yer": None}, "gecersiz_yer"),
    ({"yer": "Hepsi"}, "gecersiz_yer"),
    ({"yer": "Baslik "}, "gecersiz_yer"),
    ({"yer": 1}, "gecersiz_yer"),
    ({"yer": ["Baslik"]}, "gecersiz_yer"),
    ({"sayfa": -1}, "gecersiz_sayfalama"),
    ({"sayfa": "0"}, "gecersiz_sayfalama"),
    ({"sayfa": True}, "gecersiz_sayfalama"),
    ({"sayfa": 1.5}, "gecersiz_sayfalama"),
    ({"sayfa": 0.0}, "gecersiz_sayfalama"),
    ({"sayfa": None}, "gecersiz_sayfalama"),
    ({"boyut": 0}, "gecersiz_sayfalama"),
    ({"boyut": -1}, "gecersiz_sayfalama"),
    ({"boyut": "10"}, "gecersiz_sayfalama"),
    ({"boyut": True}, "gecersiz_sayfalama"),
    ({"boyut": 10.0}, "gecersiz_sayfalama"),
    ({"boyut": None}, "gecersiz_sayfalama"),
]


@pytest.mark.parametrize(("alanlar", "ayrinti"), GECERSIZ_ARAMA, ids=lambda v: repr(v)[:60])
async def test_gecersiz_arama_girdisi_istek_atmadan_reddedilir(hat_yap, alanlar, ayrinti):
    hat = hat_yap(_arama())
    with pytest.raises(AdaptorHatasi) as e:
        await mg.ara(hat.istemci, **{"ifade": "kira", "tur": 1, **alanlar})
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", ayrinti)
    assert hat.istekler == []


async def test_zorunlu_alanlar_olmadan_cagri_olmaz(hat_yap):
    hat = hat_yap(_arama())
    with pytest.raises(TypeError):
        await mg.ara(hat.istemci, tur=1)  # type: ignore[call-arg]
    with pytest.raises(TypeError):
        await mg.ara(hat.istemci, ifade="kira")  # type: ignore[call-arg]
    assert hat.istekler == []


# --- arama: yanıt biçimi ---------------------------------------------------------------------------------------


@pytest.mark.parametrize("govde", [[], "metin", 5, None, True])
async def test_govde_nesne_degilse_ayristirma(hat_yap, govde):
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "govde_nesne_degil")


@pytest.mark.parametrize(
    "govde",
    [
        {},
        {mg.TOPLAM_ANAHTARI: 3},  # `data` yok
        {mg.LISTE_ANAHTARI: [], "recordsTotal": 0},  # süzgeçli toplam yok: `recordsTotal` bilerek okunmaz
        {mg.LISTE_ANAHTARI: [_oge()], "recordsTotal": 852},
        {"items": [_oge()], mg.TOPLAM_ANAHTARI: 1},  # genel yedek anahtar yok
        {"results": [_oge()], "total": 1},
        {"rows": [_oge()], "total": 1},
        {"content": [_oge()], "totalElements": 1},
        {"mevzuatList": [_oge()], "total": 1},
        {"aaData": [_oge()], "iTotalRecords": 1},
        {mg.LISTE_ANAHTARI: {"liste": []}, mg.TOPLAM_ANAHTARI: 0},
        {mg.LISTE_ANAHTARI: "yok", mg.TOPLAM_ANAHTARI: 0},
        {mg.LISTE_ANAHTARI: None, mg.TOPLAM_ANAHTARI: 0},
        {mg.LISTE_ANAHTARI: [], mg.TOPLAM_ANAHTARI: None},
        {mg.LISTE_ANAHTARI: [], mg.TOPLAM_ANAHTARI: "0"},
        {mg.LISTE_ANAHTARI: [], mg.TOPLAM_ANAHTARI: -1},
        {mg.LISTE_ANAHTARI: [], mg.TOPLAM_ANAHTARI: 1.5},
        {mg.LISTE_ANAHTARI: [], mg.TOPLAM_ANAHTARI: True},
        {mg.LISTE_ANAHTARI: [], mg.TOPLAM_ANAHTARI: [0]},
    ],
    ids=lambda g: json.dumps(g, ensure_ascii=False)[:70],
)
async def test_sarmalayici_ya_da_toplam_yoksa_ayristirma_kaymasi(hat_yap, govde):
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", f"{mg.LISTE_ANAHTARI}_ya_da_{mg.TOPLAM_ANAHTARI}")


@pytest.mark.parametrize("islem", ["ara", "metin"])
@pytest.mark.parametrize(("kod", "sebep"), [(429, "hiz_siniri"), (500, "http_500"), (403, "http_403"), (404, "http_404"), (418, "http_418")])
async def test_kaynak_hatasi_yutulmaz_ve_yeniden_denenmez(hat_yap, islem, kod, sebep):
    hat = hat_yap(httpx.Response(kod, text="hata"))
    with pytest.raises(AdaptorHatasi) as e:
        if islem == "ara":
            await mg.ara(hat.istemci, ifade="kira", tur=1)
        else:
            await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    assert e.value.sebep == sebep
    assert len(hat.istekler) == 1  # adaptör yeniden denemez


async def test_captcha_isareti_insan_dogrulamasi_ve_ortak_kova_devresi(hat_yap):
    """CAPTCHA/WAF aşılmaz. Devre kovaya bağlıdır: açıldıktan sonra istek ağa çıkmaz."""
    hat = hat_yap(httpx.Response(403, text='<div data-sitekey="x"></div>'), _arama())
    with pytest.raises(AdaptorHatasi) as e:
        await mg.ara(hat.istemci, ifade="kira", tur=1)
    assert e.value.sebep == "insan_dogrulamasi"
    with pytest.raises(AdaptorHatasi) as e2:
        await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    assert e2.value.sebep == "insan_dogrulamasi" and len(hat.istekler) == 1


async def test_adaptor_gunluk_yazmaz_ifade_ve_metin_gunluge_girmez(hat_yap, caplog):
    caplog.set_level(logging.DEBUG)
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")), html_yanit(fixture_bayt("sentetik_iframe_9001.htm")))
    await mg.ara(hat.istemci, ifade="gizlisorguifadesi", tur=1)
    await mg.metin(hat.istemci, tur=1, no="9001", tertip="5")
    kucuk = caplog.text.lower()
    assert "gizlisorguifadesi" not in kucuk and "9001" not in kucuk and "sentetik" not in kucuk and "mevzuatfihristdetay" not in kucuk
    assert not [k for k in caplog.records if k.name.startswith("hukuk_tr.adaptorler")]


# --- metin: girdi doğrulama ---------------------------------------------------------------------------------------

GECERSIZ_METIN = [
    ({"tur": None}, "gecersiz_tur"),
    ({"tur": "1"}, "gecersiz_tur"),
    ({"tur": True}, "gecersiz_tur"),
    ({"tur": 0}, "gecersiz_tur"),
    ({"tur": 100}, "gecersiz_tur"),
    ({"tur": 1.0}, "gecersiz_tur"),
    ({"no": None}, "gecersiz_no"),
    ({"no": 9001}, "gecersiz_no"),
    ({"no": ""}, "gecersiz_no"),
    ({"no": " "}, "gecersiz_no"),
    ({"no": "0"}, "gecersiz_no"),  # yalnız sıfır
    ({"no": "000000"}, "gecersiz_no"),
    ({"no": "000000000"}, "gecersiz_no"),  # 9 sıfır: yalnız sıfır
    ({"no": "1234567890"}, "gecersiz_no"),  # 10 hane: `metin` sınırı 9
    ({"no": "0000000001"}, "gecersiz_no"),  # 10 hane (sıfırlar dahil)
    ({"no": "12a"}, "gecersiz_no"),
    ({"no": "6698/A"}, "gecersiz_no"),
    ({"no": "-1"}, "gecersiz_no"),
    ({"no": "1.5"}, "gecersiz_no"),
    ({"no": " 6698"}, "gecersiz_no"),
    ({"no": "6698 "}, "gecersiz_no"),
    ({"no": "6698\n"}, "gecersiz_no"),  # `$` kalıbı satır sonuna hoşgörülüdür; adaptör tam eşleşme ister
    ({"no": "66\n98"}, "gecersiz_no"),
    ({"no": "٦٦٩٨"}, "gecersiz_no"),  # Arap-Hint rakamları
    ({"no": "６６９８"}, "gecersiz_no"),  # tam genişlikli rakamlar
    ({"no": ["6698"]}, "gecersiz_no"),
    ({"no": "6698&MevzuatTur=2"}, "gecersiz_no"),  # sorgu enjeksiyonu
    ({"tertip": None}, "gecersiz_tertip"),
    ({"tertip": 5}, "gecersiz_tertip"),
    ({"tertip": ""}, "gecersiz_tertip"),
    ({"tertip": " "}, "gecersiz_tertip"),
    ({"tertip": "123"}, "gecersiz_tertip"),
    ({"tertip": "x"}, "gecersiz_tertip"),
    ({"tertip": "5\n"}, "gecersiz_tertip"),
    ({"tertip": " 5"}, "gecersiz_tertip"),
    ({"tertip": "-1"}, "gecersiz_tertip"),
    ({"tertip": "٥"}, "gecersiz_tertip"),
    ({"tertip": "5&MevzuatNo=1"}, "gecersiz_tertip"),
]


@pytest.mark.parametrize(("alanlar", "ayrinti"), GECERSIZ_METIN, ids=lambda v: repr(v)[:60])
async def test_gecersiz_metin_girdisi_istek_atmadan_reddedilir(hat_yap, alanlar, ayrinti):
    hat = hat_yap(html_yanit("<p>MADDE 1- x</p>"))
    with pytest.raises(AdaptorHatasi) as e:
        await mg.metin(hat.istemci, **{"tur": 1, "no": "9001", "tertip": "5", **alanlar})
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", ayrinti)
    assert hat.istekler == []


@pytest.mark.parametrize(("no", "gonderilen"), [("9001", "9001"), ("1", "1"), ("999999", "999999"), ("06698", "6698"), ("000001", "1"), ("00123", "123"), ("1234567", "1234567"), ("20112226", "20112226"), ("200915478", "200915478"), ("000000001", "1")])
@pytest.mark.parametrize("tertip", ["0", "1", "5", "05", "12", "99"])
async def test_gecerli_metin_girdisi_kabul_edilir(hat_yap, no, gonderilen, tertip):
    hat = hat_yap(html_yanit("<p>MADDE 1- x</p>"))
    await mg.metin(hat.istemci, tur=1, no=no, tertip=tertip)
    assert dict(hat.istekler[0].url.params) == {"MevzuatTur": "1", "MevzuatNo": gonderilen, "MevzuatTertip": tertip}


def test_tertip_ve_ogeler_zorunlu_hicbiri_varsayilanli_degil():
    imza = inspect.signature(mg.metin).parameters
    assert [ad for ad in imza if ad != "istemci"] == ["tur", "no", "tertip"]
    assert all(imza[ad].default is inspect.Parameter.empty for ad in ("tur", "no", "tertip"))  # tertip ASLA varsayılmaz


async def test_tertip_olmadan_cagri_olmaz(hat_yap):
    hat = hat_yap(html_yanit("<p>MADDE 1- x</p>"))
    with pytest.raises(TypeError):
        await mg.metin(hat.istemci, tur=1, no="9001")  # type: ignore[call-arg]
    assert hat.istekler == []


# --- kanarya ve kayıt -----------------------------------------------------------------------------------------------


async def test_kanarya_ara_cagirir_ve_govdeyi_degistirmez(hat_yap):
    manifest = manifest_yukle(TEST_MANIFESTI)
    govde = dict(manifest.kanarya.govde)
    kopya = json.loads(json.dumps(govde))
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await mg.kanarya(hat.istemci, govde)
    assert isinstance(sonuc, AramaSonucu) and sonuc.toplam == 3 >= manifest.kanarya.beklenen_en_az
    assert govde == kopya == {"ifade": "Türk Borçlar Kanunu", "tur": 1, "boyut": 3}
    assert istek_govdesi(hat.istekler[0]) == {
        "draw": 1,
        "start": 0,
        "length": 3,
        "parameters": {"MevzuatTur": 1, "AranacakIfade": "VMO8cmsgQm9yw6dsYXIgS2FudW51", "AranacakYer": "Baslik", "GenelArama": True},
    }
    assert len(hat.istekler) == 1


def test_adaptor_kayit_defterine_kaydolur_ve_iki_islemi_tasir(monkeypatch):
    monkeypatch.setattr(kayit, "ADAPTORLER", {})
    importlib.reload(mg)  # kayıt import anında yapılır; yeniden yükleme aynı modül nesnesini kullanır
    assert kayit.ADAPTORLER == {"mevzuat_gov": mg}
    assert isinstance(mg, kayit.Adaptor)
    assert mg.kimlik == "mevzuat_gov"
    assert mg.islemler == {"ara": mg.ara, "metin": mg.metin}


def test_modul_ikinci_kez_yuklenince_cakisma_olmaz():
    importlib.reload(mg)
    importlib.reload(mg)
    assert kayit.ADAPTORLER["mevzuat_gov"] is mg


def test_modul_tek_basina_ice_aktarilir_dongu_yok():
    kod = "import importlib; importlib.import_module('hukuk_tr.adaptorler.mevzuat_gov'); from hukuk_tr import kayit; print(sorted(kayit.ADAPTORLER))"
    sonuc = subprocess.run([sys.executable, "-c", kod], capture_output=True, text=True, timeout=60, cwd=KOK / "adapters-tr", check=False)
    assert sonuc.returncode == 0, sonuc.stderr
    assert sonuc.stdout.strip() == "['mevzuat_gov']"


@pytest.mark.parametrize("manifest_yolu", [GERCEK_MANIFEST, TEST_MANIFESTI], ids=["sources", "test_kopyasi"])
def test_adaptor_manifestle_uyumludur(manifest_yolu):
    manifest = manifest_yukle(manifest_yolu)
    assert manifest.kimlik == mg.kimlik
    assert set(mg.islemler) == set(manifest.islemler)
    assert manifest.kanarya.islem in mg.islemler
    hostlar = {mg.ARAMA_URL.split("/")[2], mg.METIN_URL.split("/")[2], mg.resmi_link(1, "9001", "5").split("/")[2]}
    assert hostlar == {"www.mevzuat.gov.tr"} and hostlar <= set(manifest.izinli_hostlar)
    assert manifest.kova == "cumhurbaskanligi"  # Resmî Gazete ile ortak WAF kovası
    assert (manifest.hiz.istek, manifest.hiz.saniye, manifest.hiz.eszamanli) == (1, 3, 1)


# --- işçi gövde şeması (contract/schemas/isci.schema.json: islemler.mevzuat_gov.*) -------------------------------------


def dogrula(islem: str, govde):
    return list(govde_dogrulayici(islem, "mevzuat_gov").iter_errors(govde))


def test_islem_govde_semalari_gecerli_json_schemadir():
    assert set(isci_sema()["islemler"]["mevzuat_gov"]) == set(mg.islemler)  # her işlemin şeması var
    for islem in mg.islemler:
        Draft202012Validator.check_schema(isci_sema()["islemler"]["mevzuat_gov"][islem])


@pytest.mark.parametrize("islem", ["ara", "metin"])
def test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir(islem):
    imza = inspect.signature(getattr(mg, islem)).parameters
    parametreler_ = {ad for ad in imza if ad != "istemci"}
    sema = isci_sema()["islemler"]["mevzuat_gov"][islem]
    assert set(sema["properties"]) == parametreler_
    assert set(sema.get("required", [])) == {ad for ad in parametreler_ if imza[ad].default is inspect.Parameter.empty}
    assert sema["additionalProperties"] is False


def test_sema_kalip_sinir_ve_varsayilanlar_adaptorle_ayni():
    sema = isci_sema()["islemler"]["mevzuat_gov"]
    assert sema["metin"]["properties"]["no"]["pattern"] == "^" + mg.METIN_NO_KALIBI.pattern + "(?![\\s\\S])"  # `$` değil: satır sonuna hoşgörü yok
    assert sema["metin"]["properties"]["tertip"]["pattern"] == "^" + mg.TERTIP_KALIBI.pattern + "(?![\\s\\S])"
    assert sema["metin"]["properties"]["no"]["allOf"] == [{"pattern": "[1-9]"}]  # yalnız sıfır numara geçersiz
    for islem in ("ara", "metin"):
        tur = sema[islem]["properties"]["tur"]
        assert (tur["type"], tur["minimum"], tur["maximum"]) == ("integer", mg.TUR_EN_AZ, mg.TUR_EN_COK) == ("integer", 1, 99)
    ara = sema["ara"]["properties"]
    assert set(ara["yer"]["enum"]) == set(mg.YERLER) == {"Baslik", "Icerik", "Tumu"}
    imza = inspect.signature(mg.ara).parameters
    assert (imza["yer"].default, imza["sayfa"].default, imza["boyut"].default) == ("Baslik", mg.VARSAYILAN_SAYFA, mg.VARSAYILAN_BOYUT) == ("Baslik", 0, 10)
    assert ara["sayfa"]["minimum"] == 0 and ara["boyut"]["minimum"] == 1  # sayfa 0 tabanlı


@pytest.mark.parametrize(
    "govde",
    [
        {"ifade": "kira", "tur": 1},
        {"ifade": "Türk Borçlar Kanunu", "tur": 1, "boyut": 1},
        {"ifade": "ab", "tur": 99, "yer": "Tumu", "sayfa": 0, "boyut": 100},
        {"ifade": "kira", "tur": 2, "yer": "Icerik", "sayfa": 5, "boyut": 10},
        {"ifade": "k" * 300, "tur": 1},  # üst sınırı adaptör denetler (gecersiz_ifade)
        {"ifade": "kira", "tur": 1, "boyut": 250},  # 100'ü aşan boyut reddedilmez: adaptör kırpar ve uyarır
        {"ifade": " a b ", "tur": 1},
    ],
    ids=lambda g: json.dumps(g, ensure_ascii=False)[:60],
)
def test_ara_govde_semasi_gecerli_govdeleri_kabul_eder(govde):
    assert not dogrula("ara", govde)


@pytest.mark.parametrize(
    "govde",
    [
        {},
        {"ifade": "kira"},  # tur zorunlu
        {"tur": 1},  # ifade zorunlu
        {"ifade": None, "tur": 1},
        {"ifade": "", "tur": 1},
        {"ifade": "   ", "tur": 1},
        {"ifade": "a", "tur": 1},
        {"ifade": "  a  ", "tur": 1},
        {"ifade": 5, "tur": 1},
        {"ifade": "kira", "tur": None},
        {"ifade": "kira", "tur": "1"},
        {"ifade": "kira", "tur": "Kanun"},
        {"ifade": "kira", "tur": 1.5},
        {"ifade": "kira", "tur": True},
        {"ifade": "kira", "tur": 0},
        {"ifade": "kira", "tur": 100},
        {"ifade": "kira", "tur": -1},
        {"ifade": "kira", "tur": 1, "yer": "baslik"},
        {"ifade": "kira", "tur": 1, "yer": ""},
        {"ifade": "kira", "tur": 1, "yer": None},
        *[{"ifade": "kira", "tur": 1, alan: deger} for alan, deger in (("sayfa", -1), ("sayfa", "0"), ("sayfa", True), ("sayfa", 1.5), ("sayfa", None))],
        *[{"ifade": "kira", "tur": 1, alan: deger} for alan, deger in (("boyut", 0), ("boyut", -1), ("boyut", "10"), ("boyut", True), ("boyut", 1.5), ("boyut", None))],
        {"ifade": "kira", "tur": 1, "AranacakIfade": "a2lyYQ=="},  # kaynak alan adları değil
        {"ifade": "kira", "tur": 1, "MevzuatTur": 1},
        {"ifade": "kira", "tur": 1, "start": 0},
        {"ifade": "kira", "tur": 1, "length": 1},
        {"ifade": "kira", "tur": 1, "bilinmeyen": 1},
    ],
    ids=lambda g: json.dumps(g, ensure_ascii=False)[:70],
)
def test_ara_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert dogrula("ara", govde)


@pytest.mark.parametrize(
    "govde",
    [
        {"tur": 1, "no": "9001", "tertip": "5"},
        {"tur": 99, "no": "1", "tertip": "0"},
        {"tur": 2, "no": "999999", "tertip": "99"},
        {"tur": 1, "no": "06698", "tertip": "05"},  # baştaki sıfırları adaptör atar
        {"tur": 7, "no": "1234567", "tertip": "5"},  # 7 hane: kanun dışı türlerin numaraları 6 haneyi aşar
        {"tur": 3, "no": "20112226", "tertip": "5"},  # ölçülen Bakanlar Kurulu yönetmeliği (8 hane)
        {"tur": 3, "no": "200915478", "tertip": "5"},  # Bedesten'de görülen en uzun numara (9 hane)
        {"tur": 3, "no": "000000001", "tertip": "5"},  # 9 hane (baştaki sıfırlar atılır)
    ],
)
def test_metin_govde_semasi_gecerli_govdeleri_kabul_eder(govde):
    assert not dogrula("metin", govde)


@pytest.mark.parametrize(
    "govde",
    [
        {},
        {"tur": 1, "no": "9001"},  # tertip zorunlu: ASLA varsayılmaz
        {"tur": 1, "tertip": "5"},
        {"no": "9001", "tertip": "5"},
        {"tur": None, "no": "9001", "tertip": "5"},
        {"tur": "1", "no": "9001", "tertip": "5"},
        {"tur": 0, "no": "9001", "tertip": "5"},
        {"tur": 100, "no": "9001", "tertip": "5"},
        {"tur": True, "no": "9001", "tertip": "5"},
        {"tur": 1.5, "no": "9001", "tertip": "5"},
        {"tur": 1, "no": 9001, "tertip": "5"},
        {"tur": 1, "no": "", "tertip": "5"},
        {"tur": 1, "no": "0", "tertip": "5"},  # yalnız sıfır
        {"tur": 1, "no": "000", "tertip": "5"},
        {"tur": 1, "no": "1234567890", "tertip": "5"},  # 10 hane
        {"tur": 1, "no": "0000000001", "tertip": "5"},  # 10 hane (sıfırlar dahil)
        {"tur": 1, "no": "12a", "tertip": "5"},
        {"tur": 1, "no": "9001\n", "tertip": "5"},  # satır sonu
        {"tur": 1, "no": "\n9001", "tertip": "5"},
        {"tur": 1, "no": " 9001", "tertip": "5"},
        {"tur": 1, "no": "٦٦٩٨", "tertip": "5"},
        {"tur": 1, "no": "9001", "tertip": 5},
        {"tur": 1, "no": "9001", "tertip": ""},
        {"tur": 1, "no": "9001", "tertip": "123"},
        {"tur": 1, "no": "9001", "tertip": "5\n"},
        {"tur": 1, "no": "9001", "tertip": " 5"},
        {"tur": 1, "no": "9001", "tertip": None},
        {"tur": 1, "no": "9001", "tertip": "5", "ek": 1},
        {"tur": 1, "no": "9001", "tertip": "5", "MevzuatNo": "9001"},
    ],
    ids=lambda g: json.dumps(g, ensure_ascii=False)[:70],
)
def test_metin_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert dogrula("metin", govde)


@pytest.mark.parametrize("manifest_yolu", [GERCEK_MANIFEST, TEST_MANIFESTI], ids=["sources", "test_kopyasi"])
def test_manifestteki_kanarya_govdesi_ara_govde_semasina_uyar(manifest_yolu):
    manifest = manifest_yukle(manifest_yolu)
    assert manifest.kanarya.islem == "ara"
    hatalar = dogrula("ara", manifest.kanarya.govde)
    assert not hatalar, [h.message for h in hatalar]


# --- uyarı kaydı ----------------------------------------------------------------------------------------------------


async def test_adaptorun_urettigi_butun_uyarilar_kayitli(hat_yap):
    # filtre_yok_sayildi: hiçbir başlıkta vurgu yok; boyut_kirpildi; ayristirma_kaymasi_olasi: numarasız öğe
    hat = hat_yap(_arama(_oge(), _oge(**{mg.OGE_NO_ALANI: _YOK}), toplam=2))
    sonuc = await mg.ara(hat.istemci, ifade="kira", tur=1, boyut=250)
    assert set(sonuc.uyarilar) == {"boyut_kirpildi", "filtre_yok_sayildi", "ayristirma_kaymasi_olasi"}
    assert len(sonuc.uyarilar) == len(set(sonuc.uyarilar))  # her uyarı bir kez
    for uyari in sonuc.uyarilar:
        assert uyari in BILINEN_UYARILAR or uyari.startswith(zr.BILINEN_UYARI_ONEKLERI), uyari


def test_adaptorun_kullandigi_uyarilar_uc_tarafta_kayitli():
    """Yeni uyarı eklenmedi: kullanılan her uyarı Python, TS ve şema örneklerinde zaten kayıtlıdır."""
    sema = json.loads((KOK / "contract" / "schemas" / "zarf.schema.json").read_text(encoding="utf-8"))
    tipler = (KOK / "gateway" / "src" / "tipler.ts").read_text(encoding="utf-8")
    for uyari in ("boyut_kirpildi", "filtre_yok_sayildi", "ayristirma_kaymasi_olasi"):
        assert uyari in BILINEN_UYARILAR
        assert uyari in sema["$defs"]["Uyarilar"]["examples"][0]
        assert f'"{uyari}"' in tipler


@pytest.mark.parametrize("cagir", [lambda i: mg.ara(i, ifade="Türk Borçlar Kanunu", tur=1), lambda i: mg.metin(i, tur=1, no="6698", tertip="5")])
async def test_yonlendirme_izlenmez_tek_istek(hat_yap, cagir):
    hat = hat_yap(httpx.Response(302, headers={"location": "/baska-sayfa"}))  # aynı, izinli host
    with pytest.raises(AdaptorHatasi) as e:
        await cagir(hat.istemci)
    assert e.value.sebep == "ayristirma" and len(hat.istekler) == 1
