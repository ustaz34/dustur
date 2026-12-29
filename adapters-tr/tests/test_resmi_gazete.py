"""Resmî Gazete adaptörü testleri (Task 9): `hukuk_tr/adaptorler/resmi_gazete.py`.

Hiçbir test gerçek bir siteye gitmez (Cumhurbaşkanlığı WAF'ı geliştirici IP'sini bir kez engelledi; ölçüm raporu, 4. tur):

- HTTP katmanı `httpx.MockTransport` ile taklit edilir (istemci manifestten kurulur, kova ve saat sahtedir);
- `gercek_ag_yok` fixture'ı ad çözümlemeyi ve `socket.create_connection`'ı yasaklar;
- "bugün" `_ortak.simdi_utc` değiştirilerek sabitlenir (2026-12-19, İstanbul);
- fixture'lar `tests/fixtures/rg/sentetik_*.htm` windows-1254 BAYT dosyalarıdır (uydurma içerik); PDF'ler bellekte kurulur.
"""

import base64
import hashlib
import importlib
import inspect
import json
import logging
import subprocess
import sys
from datetime import UTC, date, datetime

import httpx
import pytest
from bedesten_yardimci import KOK, MANIFESTLER, TESTLER, UA, Hat, govde_dogrulayici, isci_sema
from jsonschema import Draft202012Validator
from pdf_yardimci import metinli_pdf, metinsiz_pdf

from hukuk_tr import kayit
from hukuk_tr import saat as saat_modulu  # `saat` adlı bir fixture (SahteSaat) var
from hukuk_tr.adaptorler import _ortak, resmi_gazete
from hukuk_tr.http import KovaKayitDefteri
from hukuk_tr.manifest import manifest_yukle
from hukuk_tr.zarf import BILINEN_UYARI_ONEKLERI, BILINEN_UYARILAR, HAM_B64_AZAMI_BAYT, AdaptorHatasi, AramaSonucu, Belge, RGKalemi

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")

FIXTURELER = TESTLER / "fixtures" / "rg"
TEST_MANIFESTI = MANIFESTLER / "resmi_gazete.yaml"
GERCEK_MANIFEST = KOK / "sources" / "resmi_gazete.yaml"

TABAN = "https://www.resmigazete.gov.tr"
BUGUN = date(2026, 12, 19)
GUN = date(2026, 12, 18)
FIHRIST_URL = f"{TABAN}/eskiler/2026/12/20261218.htm"
KALEM_URL = f"{TABAN}/eskiler/2026/12/20261218-1.htm"
PDF_URL = f"{TABAN}/eskiler/2026/12/20261218.pdf"


def fixture_bayt(ad: str) -> bytes:
    return (FIXTURELER / ad).read_bytes()


def html_yanit(bayt: bytes | str, kod: int = 200) -> httpx.Response:
    """Başlıkta charset olmayan `text/html` yanıtı (Resmî Gazete'nin ölçülen davranışı)."""
    icerik = bayt.encode("utf-8") if isinstance(bayt, str) else bayt
    return httpx.Response(kod, content=icerik, headers={"content-type": "text/html"})


def pdf_yanit(bayt: bytes) -> httpx.Response:
    return httpx.Response(200, content=bayt, headers={"content-type": "application/pdf"})


def sayfa(*baglantilar: str) -> str:
    """Verilen `<a>` etiketlerini taşıyan küçük bir fihrist sayfası."""
    return "<html><body>" + "".join(baglantilar) + "</body></html>"


def a(href: str, metin: str = "Başlık") -> str:
    return f'<a href="{href}">{metin}</a>'


@pytest.fixture(autouse=True)
def bugun_sabit(monkeypatch):
    """Bugün = 2026-12-19 (İstanbul 09:00)."""
    monkeypatch.setattr(saat_modulu, "simdi_utc", lambda: datetime(2026, 12, 19, 6, 0, tzinfo=UTC))


@pytest.fixture
def kovalar(saat):
    return KovaKayitDefteri(saat=saat, uyku=saat.uyku)


@pytest.fixture
def hat_yap(kovalar, saat):
    def yap(*yanitlar: httpx.Response, manifest=TEST_MANIFESTI) -> Hat:
        return Hat(kovalar, saat, *yanitlar, manifest=manifest)

    return yap


# --- brief testleri: fihrist ------------------------------------------------------------------------


async def test_fihrist_1254_cozulur_ve_kalemler_listelenir(hat_yap):
    bayt = fixture_bayt("sentetik_fihrist_20261218.htm")
    with pytest.raises(UnicodeDecodeError):
        bayt.decode("utf-8")  # fixture gerçekten windows-1254: UTF-8 ile çözülemez
    hat = hat_yap(html_yanit(bayt))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)

    assert isinstance(sonuc, AramaSonucu) and sonuc.uyarilar == []
    assert all(isinstance(k, RGKalemi) for k in sonuc.ogeler)
    assert sonuc.toplam == len(sonuc.ogeler) == 12
    pdf, *htm = sonuc.ogeler
    assert (pdf.bicim, pdf.sira, pdf.mukerrer, pdf.url) == ("pdf", 0, None, PDF_URL)  # sıralı: PDF (sira 0) önce
    assert [(k.bicim, k.sira) for k in htm] == [("htm", n) for n in range(1, 12)]
    assert all(k.kaynak == "resmi_gazete" and k.tarih == GUN and k.mukerrer is None for k in sonuc.ogeler)
    assert [k.kimlik for k in sonuc.ogeler] == [f"rg:20261218-{n}" for n in range(12)]
    assert [k.url for k in htm] == [f"{TABAN}/eskiler/2026/12/20261218-{n}.htm" for n in range(1, 12)]
    assert all(k.resmi_link == k.url for k in sonuc.ogeler)  # resmî link kalemin kendi adresi
    assert [k.tr_uri for k in sonuc.ogeler] == [f"tr://rg/2026-12-18/{n}" for n in range(12)]
    # windows-1254 doğru çözüldü: Türkçe harfler sağlam, bozuk karakter yok
    assert htm[0].baslik == "SENTETİK YASAMA BÖLÜMÜ - Cumhurbaşkanı Kararı (Karar Sayısı: 0001)"
    assert htm[2].baslik == "Sentetik Kurul Kararı: Şirket Birleşmesi ve Çağrı Merkezi"
    assert htm[9].baslik == "Sentetik Genelge (Ğ Ü Ş İ Ö Ç ğ ü ş ı ö ç)"
    assert all("\ufffd" not in k.baslik and "Ã" not in k.baslik for k in sonuc.ogeler)
    assert htm[1].baslik == "SENTETİK YÜRÜTME VE İDARE BÖLÜMÜ - Yönetmelik"  # yinelenen bağlantı ilkinin başlığını bozmaz
    assert pdf.baslik == "Resmî Gazete 2026-12-18 PDF"  # yalnız görsel içeren bağlantı: deterministik yer tutucu
    # tam olarak BİR istek: fihrist adresine GET
    assert len(hat.istekler) == 1
    assert (hat.istekler[0].method, str(hat.istekler[0].url)) == ("GET", FIHRIST_URL)
    assert hat.istekler[0].headers["user-agent"] == UA


async def test_fihrist_ayiklari_yalniz_istenen_gunun_eskiler_agacina_aittir(hat_yap):
    """Fixture'daki yan bağlantılar (başka gün, ana sayfa, dış host, `javascript:`, betik/yorum içi) kalemlere girmez."""
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_20261218.htm")))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    adresler = {k.url for k in sonuc.ogeler}
    for yok in ("20261217", "20261219", "20261118", "example.org", "kotu.example", "default.aspx", "javascript", "-12.htm", "-13.htm", "-97", "-98"):
        assert not any(yok in adres for adres in adresler), yok
    assert f"{TABAN}/eskiler/2026/12/20261218.htm" not in adresler  # günün fihristi kalem değildir


async def test_mukerrer_M1_yakalanir(hat_yap):
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_mukerrer_20230508.htm")))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=date(2023, 5, 8))
    assert [(k.mukerrer, k.sira, k.bicim) for k in sonuc.ogeler] == [
        (None, 0, "pdf"),
        (None, 1, "htm"),
        (None, 2, "htm"),
        (None, 3, "htm"),
        (1, 0, "pdf"),
        (1, 1, "htm"),
        (1, 2, "htm"),
    ]
    m1 = [k for k in sonuc.ogeler if k.mukerrer == 1]
    assert [k.kimlik for k in m1] == ["rg:20230508M1-0", "rg:20230508M1-1", "rg:20230508M1-2"]
    assert [k.url for k in m1] == [f"{TABAN}/eskiler/2023/05/20230508M1.pdf", f"{TABAN}/eskiler/2023/05/20230508M1-1.htm", f"{TABAN}/eskiler/2023/05/20230508M1-2.htm"]
    assert [k.tr_uri for k in m1] == ["tr://rg/2023-05-08/M1/0", "tr://rg/2023-05-08/M1/1", "tr://rg/2023-05-08/M1/2"]
    assert m1[1].baslik == "Sentetik Mükerrer Karar: Şartlı Çağrı"
    assert m1[0].baslik == "Mükerrer PDF"
    assert "20230508M1.htm" not in {k.url.rsplit("/", 1)[1] for k in sonuc.ogeler}  # mükerrerin kendi sayfası kalem değil
    assert len({k.kimlik for k in sonuc.ogeler}) == len(sonuc.ogeler)  # kimlikler tekil
    assert sonuc.uyarilar == ["mukerrer_sayi_var:1"]  # gün sayfası `M1.htm` fihristine bağlanıyor: istenmez, uyarı yazılır
    assert len(hat.istekler) == 1


# --- brief testleri: kalem_getir ---------------------------------------------------------------------

BICIMSEL_GECERSIZ_URLLER = [
    # host / şema / port / kullanıcı bilgisi
    "http://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    "https://resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",  # `www`suz host kalıba uymaz
    "https://www.resmigazete.gov.tr:443/eskiler/2026/12/20261218-1.htm",
    "https://www.resmigazete.gov.tr:8443/eskiler/2026/12/20261218-1.htm",
    "https://kullanici@www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    "https://www.resmigazete.gov.tr.kotu.example/eskiler/2026/12/20261218-1.htm",
    "https://kotu.example/https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    "https://www.example.org/eskiler/2026/12/20261218-1.htm",
    "https://www.mevzuat.gov.tr/eskiler/2026/12/20261218-1.htm",
    "//www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    "www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    "/eskiler/2026/12/20261218-1.htm",
    "20261218-1.htm",
    "javascript:alert(1)",
    "file:///eskiler/2026/12/20261218-1.htm",
    # /eskiler/ dışı yollar
    f"{TABAN}/",
    f"{TABAN}/default.aspx",
    f"{TABAN}/eskiler/",
    f"{TABAN}/eskiler/2026/12/",
    f"{TABAN}/eskiler/2026/12/20261218",
    f"{TABAN}/eskiler/2026/12/index.htm",
    f"{TABAN}/Eskiler/2026/12/20261218-1.htm",
    f"{TABAN}/mevzuat/2026/12/20261218-1.htm",
    f"{TABAN}/eskiler/2026/20261218-1.htm",
    f"{TABAN}/eskiler/2026/12/01/20261218-1.htm",
    f"{TABAN}/eskiler/2026/12/../12/20261218-1.htm",
    f"{TABAN}/eskiler/../eskiler/2026/12/20261218-1.htm",
    f"{TABAN}/eskiler/2026/12/%32%30261218-1.htm",
    f"{TABAN}/eskiler/%2e%2e/2026/12/20261218-1.htm",
    f"{TABAN}/eskiler/2026/12//20261218-1.htm",
    f"{TABAN}/eskiler/2026/12/x/20261218-1.htm",
    f"{TABAN}/eskiler/2026/12/20261218-1.htm/",
    # sorgu, parça, boşluk, satır sonu
    f"{KALEM_URL}?x=1",
    f"{KALEM_URL}#ust",
    f"{KALEM_URL}?",
    f" {KALEM_URL}",
    f"{KALEM_URL} ",
    f"{KALEM_URL}\n",
    f"{KALEM_URL}\r\n",
    f"{TABAN}/eskiler/2026/12/20261218-1.htm\n.pdf",
    # dosya adı biçimi
    f"{TABAN}/eskiler/2026/12/20261218-1.html",
    f"{TABAN}/eskiler/2026/12/20261218-1.doc",
    f"{TABAN}/eskiler/2026/12/20261218M-1.htm",
    f"{TABAN}/eskiler/2026/12/20261218-.htm",
    f"{TABAN}/eskiler/2026/12/20261218--1.htm",
    f"{TABAN}/eskiler/2026/12/20261218-1-2-3.htm",  # ek adresi tek numaralıdır (Tur 36)
    f"{TABAN}/eskiler/2026/12/20261218-1-1234.htm",
    f"{TABAN}/eskiler/2026/12/2026121-1.htm",
    f"{TABAN}/eskiler/2026/12/202612180-1.htm",
    f"{TABAN}/eskiler/2026/12/20261218-1234567.htm",
    f"{TABAN}/eskiler/2026/12/20261218M1234567-1.htm",
    f"{TABAN}/eskiler/2026/12/\u0662\u0660\u0662\u0666\u0661\u0662\u0661\u0668-1.htm",  # Arap-Hint rakamları: yalnız ASCII
    f"{TABAN}/eskiler/\uff12\uff10\uff12\uff16/12/20261218-1.htm",  # tam genişlikli rakamlar
    # tür
    None,
    "",
    123,
    b"https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    [KALEM_URL],
]
ANLAMSAL_GECERSIZ_URLLER = [
    # kalıba uyar (şema kabul eder) ama anlamca geçersiz: adaptör kaynağa gitmeden reddeder
    f"{TABAN}/eskiler/2026/11/20261218-1.htm",  # dizin ayı dosya ayından farklı
    f"{TABAN}/eskiler/2025/12/20261218-1.htm",
    f"{TABAN}/eskiler/2026/12/20261340-1.htm",  # takvimde olmayan gün
    f"{TABAN}/eskiler/2026/02/20260230-1.htm",
    f"{TABAN}/eskiler/2026/12/20261220-1.htm",  # gelecek (bugün 2026-12-19)
    f"{TABAN}/eskiler/2027/01/20270101-1.htm",
    f"{TABAN}/eskiler/1919/12/19191231-1.htm",  # 1920 öncesi
    f"{TABAN}/eskiler/0000/00/00000000-1.htm",
]
GECERSIZ_URLLER = BICIMSEL_GECERSIZ_URLLER + ANLAMSAL_GECERSIZ_URLLER


@pytest.mark.parametrize("url", GECERSIZ_URLLER, ids=lambda u: repr(u)[:90])
async def test_kalem_getir_eskiler_disi_url_reddedilir(hat_yap, url):
    hat = hat_yap(html_yanit("<p>Resmî Gazete</p><p>metin</p>"))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.kalem_getir(hat.istemci, url=url)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_url")
    assert hat.istekler == []  # doğrulama kaynağa gitmeden


GECERLI_URLLER = [
    KALEM_URL,
    PDF_URL,
    f"{TABAN}/eskiler/2026/12/20261219-3.htm",  # bugün
    f"{TABAN}/eskiler/2023/05/20230508M1-2.htm",
    f"{TABAN}/eskiler/2023/05/20230508M1.pdf",
    f"{TABAN}/eskiler/2023/05/20230508.htm",  # günün fihristi de `/eskiler/` altındadır
    f"{TABAN}/eskiler/2023/05/20230508M1.htm",  # mükerrer sayının fihristi de
    f"{TABAN}/eskiler/1920/01/19200101-1.htm",  # alt sınır
    f"{TABAN}/eskiler/2024/02/20240229-1.htm",  # artık gün
]


@pytest.mark.parametrize("url", GECERLI_URLLER)
async def test_kalem_getir_gecerli_urller_istek_atar(hat_yap, url):
    if url.endswith(".pdf"):
        hat = hat_yap(pdf_yanit(metinli_pdf("Sentetik kalem")))
    else:
        hat = hat_yap(html_yanit("<p>Resmî Gazete</p><p>Sentetik kalem</p>"))
    belge = await resmi_gazete.kalem_getir(hat.istemci, url=url)
    assert "Sentetik kalem" in belge.metin
    assert [(i.method, str(i.url)) for i in hat.istekler] == [("GET", url)]


async def test_pdf_kalem_metinsiz_pdf_donusturulemedi(hat_yap):
    hat = hat_yap(pdf_yanit(metinsiz_pdf()))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.kalem_getir(hat.istemci, url=PDF_URL)
    assert e.value.sebep == "pdf_donusturulemedi"
    assert len(hat.istekler) == 1


async def test_pdf_kalem_yalniz_bosluk_metni_de_donusturulemedi(hat_yap):
    hat = hat_yap(pdf_yanit(metinli_pdf("   ")))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.kalem_getir(hat.istemci, url=PDF_URL)
    assert e.value.sebep == "pdf_donusturulemedi"


async def test_pdf_kalem_pdf_olmayan_yanit_donusturulemedi(hat_yap):
    hat = hat_yap(html_yanit("<html>hata sayfası</html>"))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.kalem_getir(hat.istemci, url=PDF_URL)
    assert e.value.sebep == "pdf_donusturulemedi"


async def test_pdf_kalem_metni_ve_ham_bayt(hat_yap):
    ham = metinli_pdf("Sentetik Resmi Gazete PDF metni")
    hat = hat_yap(pdf_yanit(ham))
    belge = await resmi_gazete.kalem_getir(hat.istemci, url=PDF_URL)
    assert isinstance(belge, Belge) and belge.kunye is None
    assert belge.mime == "application/pdf"
    assert "Sentetik Resmi Gazete PDF metni" in belge.metin
    assert belge.ham_sha256 == hashlib.sha256(ham).hexdigest()
    assert base64.b64decode(belge.ham_b64) == ham
    assert belge.uyarilar == []


async def test_pdf_kalem_ham_bayt_istenir_metin_olarak_cozulmez(hat_yap, monkeypatch):
    """PDF baytları metin gibi çözülmez (`beklenen="bayt"`): istemcinin kodlama çözücüsü hiç çağrılmaz."""
    from hukuk_tr import http

    def yasak(*_a, **_k):
        raise AssertionError("PDF baytları metin olarak çözülmemeli")

    monkeypatch.setattr(http, "baytlari_coz", yasak)
    hat = hat_yap(pdf_yanit(metinli_pdf("Ikili icerik")))
    assert "Ikili icerik" in (await resmi_gazete.kalem_getir(hat.istemci, url=PDF_URL)).metin


async def test_ham_b64_2_mibi_asarsa_none(hat_yap):
    ham = ("<p>" + "a " * (HAM_B64_AZAMI_BAYT // 2 + 10) + "</p>").encode("utf-8")
    assert len(ham) > HAM_B64_AZAMI_BAYT
    hat = hat_yap(html_yanit(ham))
    belge = await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)
    assert belge.ham_b64 is None and belge.ham_sha256 == hashlib.sha256(ham).hexdigest()


async def test_htm_kalem_1254_cozulur_ve_html_metne_uygulanir(hat_yap):
    metin = "<html><head><meta http-equiv='Content-Type' content='text/html; charset=windows-1254'><style>p{color:red}</style></head>" \
        "<body><script>gizli()</script><p>Resmî Gazete</p><p>Sentetik Karar</p><p>Çağrı, ışık, İstanbul, öğrenci, şirket ve Ğ/ğ.</p></body></html>"
    ham = metin.encode("cp1254")
    hat = hat_yap(html_yanit(ham))
    belge = await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)
    assert belge.mime == "text/html" and belge.kunye is None
    assert belge.metin == "Resmî Gazete\nSentetik Karar\nÇağrı, ışık, İstanbul, öğrenci, şirket ve Ğ/ğ."
    assert "gizli" not in belge.metin and "color" not in belge.metin
    assert belge.ham_sha256 == hashlib.sha256(ham).hexdigest()  # ham bayt özgün windows-1254 baytlarıdır
    assert base64.b64decode(belge.ham_b64) == ham
    assert (hat.istekler[0].method, str(hat.istekler[0].url)) == ("GET", KALEM_URL) and len(hat.istekler) == 1


@pytest.mark.parametrize(("govde", "sebep"), [("<html><head><title>Request Rejected</title></head><body>The requested URL was rejected.</body></html>", "insan_dogrulamasi"), ("<html><head><title>Bilgi</title></head><body><p>İşleminiz güvenlik nedeniyle durduruldu.</p></body></html>", "ayristirma_kaymasi")])
async def test_htm_kalem_200_kodlu_engel_sayfasi_kalem_sayilmaz(hat_yap, govde, sebep):
    hat = hat_yap(html_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)
    assert e.value.sebep == sebep


async def test_htm_kalem_uzun_eski_metin_gazete_satiri_olmadan_da_okunur(hat_yap):
    hat = hat_yap(html_yanit("<p>" + "Eski sayının uzun metni. " * 60 + "</p>"))
    assert (await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)).metin


async def test_htm_kalem_metinsiz_sayfa_bos_metin(hat_yap):
    hat = hat_yap(html_yanit("<html><head><script>x()</script></head><body> </body></html>"))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bos_metin")


async def test_htm_kalem_asiri_buyuk_html_ayristirma_hatasi(hat_yap, monkeypatch):
    from hukuk_tr import kodlama

    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    hat = hat_yap(html_yanit("Resmî Gazete" + "<div>" * 300 + "x"))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


async def test_htm_kalem_cok_derin_html_hata_degildir_metin_okunur(hat_yap):
    hat = hat_yap(html_yanit("Resmî Gazete" + "<div>" * 50_000 + "x"))
    belge = await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)
    assert belge.metin == "Resmî Gazete\nx"


# --- fihrist: girdi doğrulama (istek atılmadan) -----------------------------------------------------


@pytest.mark.parametrize(
    "gun",
    [
        date(2026, 12, 20),  # yarın
        date(2027, 1, 1),
        date(9999, 12, 31),
        date(1919, 12, 31),  # 1920 öncesi
        date(1, 1, 1),
        None,
        "",
        "yarın",
        "2026-13-01",
        "2026-02-30",
        "2026-12-18\n",
        " 2026-12-18",
        "18.12.2026",
        "2026-12-20",
        "1919-12-31",
        20261218,
        datetime(2026, 12, 18, 12, 0),  # `datetime` kabul edilmez
        ["2026-12-18"],
    ],
    ids=repr,
)
async def test_fihrist_gecersiz_gun_istek_atmadan_reddedilir(hat_yap, gun):
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_20261218.htm")))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=gun)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_tarih")
    assert hat.istekler == []


@pytest.mark.parametrize(
    ("gun", "url"),
    [
        (date(2026, 12, 19), f"{TABAN}/eskiler/2026/12/20261219.htm"),  # bugün kabul
        ("2026-12-18", FIHRIST_URL),  # işçi gövdesinde tarih metindir
        (date(1920, 1, 1), f"{TABAN}/eskiler/1920/01/19200101.htm"),  # alt sınır kabul
        (date(2024, 2, 29), f"{TABAN}/eskiler/2024/02/20240229.htm"),
        (date(2026, 1, 5), f"{TABAN}/eskiler/2026/01/20260105.htm"),  # ay ve gün iki hane
    ],
)
async def test_fihrist_gecerli_gun_tek_istek_ve_adres(hat_yap, gun, url):
    hat = hat_yap(html_yanit(sayfa(a(f"{url.rsplit('/', 1)[1][:-4]}-1.htm"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=gun)
    assert sonuc.toplam == 1
    assert [(i.method, str(i.url)) for i in hat.istekler] == [("GET", url)]


@pytest.mark.parametrize(
    ("simdi", "gun", "kabul"),
    [
        (datetime(2026, 12, 19, 20, 59, tzinfo=UTC), date(2026, 12, 19), True),  # İstanbul 23:59, hâlâ 19'u
        (datetime(2026, 12, 19, 20, 59, tzinfo=UTC), date(2026, 12, 20), False),
        (datetime(2026, 12, 19, 21, 0, tzinfo=UTC), date(2026, 12, 20), True),  # İstanbul 00:00: gün 20'si (UTC hâlâ 19'u)
        (datetime(2026, 12, 19, 21, 0, tzinfo=UTC), date(2026, 12, 21), False),
    ],
)
async def test_bugun_istanbul_takvimine_gore_enjekte_saatten(hat_yap, monkeypatch, simdi, gun, kabul):
    monkeypatch.setattr(saat_modulu, "simdi_utc", lambda: simdi)
    hat = hat_yap(html_yanit(sayfa(a(f"{gun:%Y%m%d}-1.htm"))))
    if kabul:
        assert (await resmi_gazete.fihrist(hat.istemci, gun=gun)).toplam == 1
    else:
        with pytest.raises(AdaptorHatasi) as e:
            await resmi_gazete.fihrist(hat.istemci, gun=gun)
        assert e.value.ayrinti == "gecersiz_tarih" and hat.istekler == []


# --- fihrist: eşleme kuralları -------------------------------------------------------------------------

YOK_SAYILANLAR = [
    "20261218.htm",  # günün fihristinin kendisi (`-N` yok)
    "20261218-0.htm",  # `sira = 0` PDF'e ayrılmıştır
    "20261218-0.pdf",  # `-0`: `sira = 0` günün PDF'inindir
    "20261218M1.htm",  # mükerrerin `-N`'siz sayfası
    "20261218M1-0.htm",
    "20261218M0-1.htm",  # mükerrer 0 yok
    "20261218M0.pdf",
    "20261217-1.htm",
    "20261217.pdf",
    "20261219-1.htm",
    "20251218-1.htm",
    "2026121-1.htm",
    "202612181-1.htm",
    "20261218-1.html",
    "20261218-1.doc",
    "20261218-1.htm.bak",
    "20261218-1234567.htm",
    "20261218M1234567-1.htm",
    "x20261218-1.htm",
    "20261218-%31.htm",
    "%32%30261218-1.htm",
    "20261218-1.htm/",
    "/eskiler/2026/12/x/20261218-1.htm",
    "/eskiler/2026/11/20261218-1.htm",
    "/eskiler/2025/12/20261218-1.htm",
    "../11/20261218-1.htm",
    "../../../default.aspx",
    "/default.aspx",
    "#",
    "#ust",
    "javascript:void(0)",
    "mailto:ornek@ornek.test",
    "tel:+900000000000",
    "data:text/html,x",
    "//kotu.example/eskiler/2026/12/20261218-1.htm",
    "https://kotu.example/eskiler/2026/12/20261218-1.htm",
    "https://www.resmigazete.gov.tr.kotu.example/eskiler/2026/12/20261218-1.htm",
    "https://ornek.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",  # başka alt alan adı
    "http://www.resmigazete.gov.tr:443/eskiler/2026/12/20261218-1.htm",  # varsayılan port değil
    "https://www.resmigazete.gov.tr:8443/eskiler/2026/12/20261218-1.htm",
    "https://kullanici@www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    "ftp://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    "2026121\n8-1.htm",  # gömülü denetim karakteri
    "20261218 -1.htm",
    "https://[bozuk/eskiler/2026/12/20261218-1.htm",  # çözülemeyen adres: `ValueError` yutulur
    "\u0662\u0660\u0662\u0666\u0661\u0662\u0661\u0668-1.htm",  # Arap-Hint rakamları
    "\uff12\uff10\uff12\uff16\uff11\uff12\uff11\uff18-1.htm",  # tam genişlikli rakamlar
    "20261218-5.htm;p",  # `;params` yola eklenir: dosya adı `;` taşır, eşleşmez
]
# Günün dizininde, günün sekiz hanesiyle başlayan ama okunamayan bağlantılar: listeye girmez, eksik olabileceği söylenir. Öbürleri ilgisizdir (TS sınamasındaki kümeyle aynı).
OKUNAMAYANLAR = {
    "20261218-0.htm", "20261218-0.pdf", "20261218M1-0.htm", "20261218M0-1.htm", "20261218M0.pdf", "202612181-1.htm", "20261218-1.html", "20261218-1.doc", "20261218-1.htm.bak",
    "20261218-1234567.htm", "20261218M1234567-1.htm", "20261218-%31.htm", "20261218-1.htm/", "2026121\n8-1.htm", "20261218 -1.htm",  # "20261218-5.htm;p" değil: 5. kalem listede
}  # fmt: skip


@pytest.mark.parametrize("href", YOK_SAYILANLAR, ids=lambda h: repr(h)[:70])
async def test_fihrist_yok_sayilan_baglantilar(hat_yap, href):
    hat = hat_yap(html_yanit(sayfa(a(href, "Kötü"), a("20261218-5.htm", "Geçerli"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [(k.sira, k.baslik) for k in sonuc.ogeler] == [(5, "Geçerli")]  # yalnız geçerli bağlantı
    okunamayan = href in OKUNAMAYANLAR
    assert ("ayristirma_kaymasi_olasi" in sonuc.uyarilar) is okunamayan
    assert sonuc.okunamayan_satir == (1 if okunamayan else None)
    assert len(sonuc.okunamayan_adlar or []) == (1 if okunamayan else 0)


def test_okunamayan_baglanti_kumesindeki_her_ornek_yukarida_sinanir():
    assert OKUNAMAYANLAR <= set(YOK_SAYILANLAR)


async def test_okunamayan_baglantilar_tekil_sayilir_ve_mukerrer_fihristinde_de_soylenir(hat_yap):
    hat = hat_yap(
        html_yanit(sayfa(a("20261218-1.htm"), a("20261218-2.html"), a("./20261218-2.html#x"), a("20261218-3.docx"), a("20261218M1.html"))),
        html_yanit(sayfa(a("20261218M1-1.htm"), a("20261218M1-2.html"), a("20261218.htm"), a("20261218-4.htm"), a("20261218M2-1.htm"))),
    )
    gunluk = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (gunluk.toplam, gunluk.uyarilar, gunluk.okunamayan_satir) == (1, ["ayristirma_kaymasi_olasi"], 3)
    mukerrer = await resmi_gazete.fihrist(hat.istemci, gun=GUN, mukerrer=1)
    assert (mukerrer.toplam, mukerrer.uyarilar, mukerrer.okunamayan_satir) == (1, ["ayristirma_kaymasi_olasi"], 1)  # gün fihristi ve öbür sayıların kalemleri tanınır


async def test_kalem_yokken_okunamayan_baglanti_varsa_mukerrer_sayilari_da_okunamayan_da_soylenir(hat_yap):
    hat = hat_yap(
        html_yanit(sayfa(a("20261218M2.htm"), a("20261218M1.htm"), a("20261218-1.html"), a("20261218M2-1-1.pdf"))),
        html_yanit(sayfa(a("20261218-1.html"), a("20261218 -2.htm"))),
    )
    s = await resmi_gazete.fihrist(hat.istemci, gun=GUN)  # ne «yalnız mükerrer» denir ne sayılar kaybolur
    assert (s.toplam, s.ogeler, s.uyarilar) == (0, [], ["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "ayristirma_kaymasi_olasi"])
    assert (s.okunamayan_satir, s.okunamayan_adlar) == (2, ["20261218-1.html", "20261218M2-1-1.pdf"])
    with pytest.raises(AdaptorHatasi) as e:  # mükerrer fihristi de yoksa sayfa okunamamıştır; adlar ayrıntıdadır
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "fihrist_kalemi_yok:20261218-1.html,20261218%20-2.htm")


async def test_ust_kalemi_listede_olan_ek_eksik_kalem_sayilmaz(hat_yap):
    ekler = [a(x) for x in ("20261218-1-1.pdf", "20261218-1-2.htm", "20261218-1_1.pdf", "20261218-1.doc", "20261218-1.zip", "20261218-1_dosyalar/image001.jpg", "20261218M1-4-1.pdf")]
    gorsel = [a(x) for x in ("20261218_dosyalar/image001.jpg", "20261218M1_files/image002.PNG")]
    hat = hat_yap(
        html_yanit(sayfa(*ekler, a("20261218-1.htm"), a("20261218M1-4.htm"), *gorsel)),
        html_yanit(sayfa(*ekler, a("20261218-9.htm"), a("20261218M1-5.htm"), *gorsel)),
        html_yanit(sayfa(a("20261218-1a.htm"), a("20261218-1.htm"), a("20261218-0.htm"), a("20261218.pdf"), a("20261218-12-1.pdf"), a("20261218_dosyalar/20261218-3.htm"))),
    )
    listede = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (listede.toplam, listede.uyarilar) == (2, [])
    assert not {"okunamayan_satir", "okunamayan_adlar"} & set(listede.model_dump(mode="json"))
    degil = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (degil.toplam, degil.uyarilar, degil.okunamayan_satir) == (2, ["ayristirma_kaymasi_olasi"], 7)
    assert degil.okunamayan_adlar == ["20261218-1-1.pdf", "20261218-1-2.htm", "20261218-1_1.pdf", "20261218-1.doc", "20261218-1.zip"]  # en çok beş ad, sayfadaki sırayla
    ucuncu = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert ucuncu.okunamayan_adlar == ["20261218-1a.htm", "20261218-0.htm", "20261218-12-1.pdf", "20261218_dosyalar/20261218-3.htm"]


async def test_mukerrer_fihristinde_baska_sayinin_eki_sayilmaz(hat_yap):
    hat = hat_yap(html_yanit(sayfa(a("20261218M1-1.htm"), a("20261218M1-1-1.pdf"), a("20261218M1-2-1.pdf"), a("20261218-4-1.pdf"), a("20261218M2-1-1.pdf"))))
    s = await resmi_gazete.fihrist(hat.istemci, gun=GUN, mukerrer=1)
    assert (s.toplam, s.okunamayan_satir, s.okunamayan_adlar) == (1, 1, ["20261218M1-2-1.pdf"])


async def test_okunamayan_ad_notta_baglanti_kuramaz(hat_yap):
    """Ad sayfadan gelir ve ajanın okuduğu nota girer: Markdown/HTML işareti, `//` ve `www.` kalmaz; gerçek adlar değişmez."""
    kotu = [
        "20261218-1](http://kotu.example)<b>.htm",
        "http://www.resmigazete.gov.tr/eskiler/2026/12/20261218-2//kotu.example/x.htm",
        "20261218-(WWW.kotu.example/x.htm",
        "20261218-`a|b`[c]!.htm",
        "20261218_dosyalar/20261218-3.htm",
    ]
    temiz = [
        "20261218-1__http_/kotu.example__b_.htm",
        "20261218-2_kotu.example/x.htm",
        "20261218-_WWW_kotu.example/x.htm",
        "20261218-_a_b__c__.htm",
        "20261218_dosyalar/20261218-3.htm",
    ]
    hat = hat_yap(
        html_yanit(sayfa(a("20261218-7.htm"), *map(a, kotu))),
        html_yanit(sayfa(*map(a, kotu[:2]))),
        html_yanit(sayfa(a("20261218-7.htm"), a("20261218-1-1.pdf"), a("20261218\t-3.htm"))),
    )
    assert (await resmi_gazete.fihrist(hat.istemci, gun=GUN)).okunamayan_adlar == temiz
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert e.value.ayrinti == "fihrist_kalemi_yok:" + ",".join(temiz[:2])  # ayrıntı da nota girer
    assert (await resmi_gazete.fihrist(hat.istemci, gun=GUN)).okunamayan_adlar == ["20261218-1-1.pdf", "20261218%09-3.htm"]


async def test_okunamayan_adlar_kisadir_ve_yalniz_dosya_adi_karakteri_tasir(hat_yap):
    hat = hat_yap(
        html_yanit(sayfa(a("20261218-7.htm"), a("20261218-ğ😀&quot;x.htm"), a(f"20261218-{'9' * 200}.htm"), a("20261218\t-3.htm"))),
        html_yanit(sayfa(*[a(f"20261218-{i}{'8' * 90}.htm") for i in range(1, 7)])),
    )
    s = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert s.okunamayan_adlar == ["20261218-___x.htm", f"20261218-{'9' * 71}", "20261218%09-3.htm"]
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert e.value.sebep == "ayristirma_kaymasi" and e.value.ayrinti.startswith("fihrist_kalemi_yok:20261218-1888")
    assert len(e.value.ayrinti) == _ortak.AYRINTI_AZAMI_KARAKTER


async def test_m_harfi_ve_uzanti_harf_boyu_ayirmaz_kimlikte_M_adres_sitenin_yazdigi(hat_yap):
    hat = hat_yap(html_yanit(sayfa(a("20261218-1.HTM"), a("20261218-2.Pdf"), a("20261218m1-3.htm"), a("20261218m1.PDF"), a("20261218m2.HTM"), a("20261218.HTM"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [(k.kimlik, k.bicim, k.url.rsplit("/", 1)[1], k.tr_uri) for k in sonuc.ogeler] == [
        ("rg:20261218-1", "htm", "20261218-1.HTM", "tr://rg/2026-12-18/1"),
        ("rg:20261218-2", "pdf", "20261218-2.Pdf", "tr://rg/2026-12-18/2"),
        ("rg:20261218M1-0", "pdf", "20261218m1.PDF", "tr://rg/2026-12-18/M1/0"),
        ("rg:20261218M1-3", "htm", "20261218m1-3.htm", "tr://rg/2026-12-18/M1/3"),
    ]
    assert sonuc.uyarilar == ["mukerrer_sayi_var:2"]
    for k in sonuc.ogeler:  # `kalem_getir` de kabul eder
        assert resmi_gazete._url_denetle(k.url) == k.bicim
        assert not dogrula("kalem_getir", {"url": k.url})


@pytest.mark.parametrize("yeni_ad", ["20261218-2.html", "20261218-2.docx", "20261218-2-1.htm", "20261218_2.htm"])
async def test_gercek_fihristte_adi_taninmayan_kalem_soylenir(hat_yap, yeni_ad):
    """Kayıtlı gerçek sayfa (TS: `gercek-yanit.test.ts`): olduğu gibi uyarısızdır; bir bağlantının adı değişince eksik olduğu söylenir."""
    govde = (KOK / "gateway" / "test" / "kaynak" / "olculen" / "rg-fihrist-20261218.htm").read_bytes()
    hat = hat_yap(html_yanit(govde), html_yanit(govde.replace(b'"20261218-2.htm"', f'"{yeni_ad}"'.encode())))
    oldugu_gibi = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (oldugu_gibi.toplam, oldugu_gibi.uyarilar, oldugu_gibi.okunamayan_satir) == (6, [], None)
    degisik = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (degisik.toplam, degisik.uyarilar, degisik.okunamayan_satir, degisik.okunamayan_adlar) == (5, ["ayristirma_kaymasi_olasi"], 1, [yeni_ad])


@pytest.mark.parametrize(
    ("href", "beklenen_url"),
    [
        ("20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("./20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("../12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("/eskiler/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("HTTPS://WWW.RESMIGAZETE.GOV.TR/eskiler/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("http://www.resmigazete.gov.tr/eskiler/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),  # https'e yazılır
        ("//www.resmigazete.gov.tr/eskiler/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        # aynı sitenin öbür yazılışları: `www`suz, varsayılan portlu, dizinin harf boyu farklı
        ("https://resmigazete.gov.tr/eskiler/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("http://ResmiGazete.gov.tr:80/eskiler/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("https://www.resmigazete.gov.tr:443/eskiler/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("http://www.resmigazete.gov.tr:80/Eskiler/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("/ESKILER/2026/12/20261218-5.htm", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("20261218-5.htm#ust", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),  # parça atılır
        ("  20261218-5.htm  ", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("20261218-5.htm?x=1", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),  # sorgu atılır: adres kalem_getir kalıbına uyar
        ("20261218-5.htm?", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),
        ("20261218-5.htm\t", f"{TABAN}/eskiler/2026/12/20261218-5.htm"),  # kenardaki boşluk (tarayıcılar gibi) kırpılır
    ],
)
async def test_fihrist_baglanti_bicimleri_cozulur(hat_yap, href, beklenen_url):
    hat = hat_yap(html_yanit(sayfa(a(href, "Beşinci"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [(k.url, k.resmi_link, k.sira) for k in sonuc.ogeler] == [(beklenen_url, beklenen_url, 5)]
    assert resmi_gazete.URL_KALIBI.fullmatch(sonuc.ogeler[0].url)  # fihristin ürettiği adres `kalem_getir`in kalıbına uyar


async def test_fihrist_sonucu_kalem_getirin_kabul_ettigi_adreslerdir(hat_yap):
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_20261218.htm")), html_yanit(fixture_bayt("sentetik_fihrist_mukerrer_20230508.htm")))
    ogeler = (await resmi_gazete.fihrist(hat.istemci, gun=GUN)).ogeler + (await resmi_gazete.fihrist(hat.istemci, gun=date(2023, 5, 8))).ogeler
    for kalem in ogeler:
        assert resmi_gazete._url_denetle(kalem.url) == kalem.bicim


async def test_fihrist_siralama_girdi_sirasindan_bagimsiz(hat_yap):
    hat = hat_yap(
        html_yanit(
            sayfa(
                a("20261218M2-1.htm"), a("20261218-10.htm"), a("20261218M1.pdf"), a("20261218-2.htm"), a("20261218.pdf"),
                a("20261218M1-3.htm"), a("20261218-1.htm"), a("20261218M2.pdf"),
            )  # fmt: skip
        )
    )
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [(k.mukerrer, k.sira, k.bicim) for k in sonuc.ogeler] == [
        (None, 0, "pdf"), (None, 1, "htm"), (None, 2, "htm"), (None, 10, "htm"),
        (1, 0, "pdf"), (1, 3, "htm"), (2, 0, "pdf"), (2, 1, "htm"),
    ]  # fmt: skip


async def test_fihrist_tekrar_eden_baglanti_tekillesir_ilk_dolu_baslik_kalir(hat_yap):
    hat = hat_yap(
        html_yanit(
            sayfa(a("20261218-1.htm", ""), a("20261218-1.htm", "  Dolu \n  başlık "), a("20261218-1.htm", "Üçüncü"), a("20261218-2.htm", "İlk"), a("./20261218-2.htm", "İkinci"))
        )
    )
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [(k.sira, k.baslik) for k in sonuc.ogeler] == [(1, "Dolu başlık"), (2, "İlk")]
    assert sonuc.toplam == 2


async def test_fihrist_htm_ve_pdf_ayri_kalemlerdir_ayni_sira_cakismaz(hat_yap):
    hat = hat_yap(html_yanit(sayfa(a("20261218.pdf", "PDF"), a("20261218-1.htm", "Bir"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [(k.bicim, k.sira, k.kimlik) for k in sonuc.ogeler] == [("pdf", 0, "rg:20261218-0"), ("htm", 1, "rg:20261218-1")]


async def test_fihrist_baslik_temizlenir_ve_500_ile_kesilir(hat_yap):
    uzun = "Ü" * 600
    hat = hat_yap(
        html_yanit(
            sayfa(
                a("20261218-1.htm", "  Çok\t\n  boşluk\u00a0\u00a0var  <b>kalın</b> "),
                a("20261218-2.htm", uzun),
                '<a href="20261218-3.htm"><img src="x.gif"> <span> </span></a>',
                a("20261218-4.htm", "A &amp; B &lt;C&gt;"),
            )
        )
    )
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    basliklar = {k.sira: k.baslik for k in sonuc.ogeler}
    assert basliklar[1] == "Çok boşluk var kalın"
    assert basliklar[2] == "Ü" * 500
    assert basliklar[3] == "Resmî Gazete 2026-12-18 sayfa 3"  # boş bağlantı metni: deterministik yer tutucu
    assert basliklar[4] == "A & B <C>"


async def test_fihrist_yer_tutucu_basliklar_deterministik(hat_yap):
    hat = hat_yap(html_yanit(sayfa(a("20261218.pdf", " "), a("20261218M2-7.htm", ""), a("20261218M2.pdf", ""))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [k.baslik for k in sonuc.ogeler] == [
        "Resmî Gazete 2026-12-18 PDF",
        "Resmî Gazete 2026-12-18 mükerrer 2 PDF",
        "Resmî Gazete 2026-12-18 mükerrer 2 sayfa 7",
    ]


async def test_fihrist_utf8_bayt_1254_meta_de_dogru_cozulur(hat_yap):
    """Çözme bayttan yapılır: sayfa windows-1254 beyan etse de baytlar UTF-8 ise UTF-8 okunur."""
    html = f'<html><head><meta charset="windows-1254"></head><body>{a("20261218-1.htm", "Şirket İşlemleri Çağrısı")}</body></html>'
    hat = hat_yap(html_yanit(html.encode("utf-8")))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert sonuc.ogeler[0].baslik == "Şirket İşlemleri Çağrısı"


async def test_fihrist_buyuk_sayfa_ayni_sonucu_verir(hat_yap):
    """200 000 karakter eşiğini aşan sayfa thread'de ayrıştırılır; sonuç aynıdır."""
    dolgu = "<p>" + "Sentetik dolgu metni. " * 12_000 + "</p>"
    assert len(dolgu) > 200_000
    hat = hat_yap(html_yanit(sayfa(dolgu, a("20261218-1.htm", "Bir"), dolgu)))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [(k.sira, k.baslik) for k in sonuc.ogeler] == [(1, "Bir")]


@pytest.mark.parametrize(
    "govde",
    [
        "",
        "<html></html>",
        "Yalnız metin, bağlantı yok.",
        sayfa(a("../../../default.aspx", "Ana Sayfa"), a("20261217-1.htm"), a("javascript:void(0)")),  # yalnız yan bağlantılar
        sayfa(a("20261218.htm", "Fihrist")),
        sayfa('<a name="x">bağlantı değil</a><a href="">boş</a><a href>değersiz</a>'),
    ],
    ids=["bos", "bos_html", "duz_metin", "yalniz_yan_baglanti", "yalniz_fihrist", "href_yok"],
)
async def test_fihrist_kalem_yoksa_ayristirma_kaymasi(hat_yap, govde):
    hat = hat_yap(html_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "fihrist_kalemi_yok")
    assert len(hat.istekler) == 1


async def test_fihrist_asiri_buyuk_html_ayristirma_hatasi(hat_yap, monkeypatch):
    from hukuk_tr import kodlama

    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    hat = hat_yap(html_yanit("<div>" * 300 + a("20261218-1.htm")))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


@pytest.mark.parametrize("islem", ["fihrist", "kalem_getir"])
@pytest.mark.parametrize(
    ("kod", "sebep"),
    [(404, "http_404"), (429, "hiz_siniri"), (500, "http_500"), (403, "http_403"), (418, "http_418")],
)
async def test_kaynak_hatasi_yutulmaz_ve_yeniden_denenmez(hat_yap, islem, kod, sebep):
    hat = hat_yap(httpx.Response(kod, text="hata"))
    with pytest.raises(AdaptorHatasi) as e:
        if islem == "fihrist":
            await resmi_gazete.fihrist(hat.istemci, gun=GUN)
        else:
            await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)
    assert e.value.sebep == sebep  # `http_404` olduğu gibi geçer
    assert len(hat.istekler) == 1  # adaptör yeniden denemez


async def test_captcha_isareti_insan_dogrulamasi_ve_devre_acilir(hat_yap, kovalar):
    """CAPTCHA/WAF aşılmaz: işaret görülünce istek durur; kova devresi açılır ve sonraki istek ağa çıkmaz."""
    hat = hat_yap(httpx.Response(403, text='<div data-sitekey="x"></div>'), html_yanit("<p>Resmî Gazete</p><p>x</p>"))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert e.value.sebep == "insan_dogrulamasi"
    with pytest.raises(AdaptorHatasi) as e2:
        await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)
    assert e2.value.sebep == "insan_dogrulamasi" and len(hat.istekler) == 1


async def test_adaptor_gunluk_yazmaz(hat_yap, caplog):
    caplog.set_level(logging.DEBUG)
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_20261218.htm")), html_yanit("<p>Resmî Gazete</p><p>Gizli kalem metni</p>"))
    await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    await resmi_gazete.kalem_getir(hat.istemci, url=KALEM_URL)
    assert not [k for k in caplog.records if k.name.startswith("hukuk_tr.adaptorler")]
    assert "Gizli kalem metni" not in caplog.text and "SENTETİK" not in caplog.text and "20261218" not in caplog.text  # URL günlüğe girmez


# --- kanarya ve kayıt -----------------------------------------------------------------------------------


async def test_kanarya_fihrist_cagirir_ve_govdeyi_degistirmez(hat_yap):
    manifest = manifest_yukle(TEST_MANIFESTI)
    govde = dict(manifest.kanarya.govde)
    kopya = json.loads(json.dumps(govde))
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_20261218.htm")))
    sonuc = await resmi_gazete.kanarya(hat.istemci, govde)
    assert isinstance(sonuc, AramaSonucu) and sonuc.toplam == 12 >= manifest.kanarya.beklenen_en_az
    assert govde == kopya == {"gun": "2026-12-18"}  # YYYY-AA-GG metni date'e çevrilir, gövde değişmez
    assert [(i.method, str(i.url)) for i in hat.istekler] == [("GET", FIHRIST_URL)]


async def test_kanarya_gunsuz_govde_gecersiz_tarih(hat_yap):
    hat = hat_yap(html_yanit("<p>Resmî Gazete</p><p>x</p>"))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.kanarya(hat.istemci, {})
    assert e.value.ayrinti == "gecersiz_tarih" and hat.istekler == []


def test_adaptor_kayit_defterine_kaydolur_ve_iki_islemi_tasir(monkeypatch):
    monkeypatch.setattr(kayit, "ADAPTORLER", {})
    importlib.reload(resmi_gazete)  # kayıt import anında yapılır; yeniden yükleme aynı modül nesnesini kullanır
    assert kayit.ADAPTORLER == {"resmi_gazete": resmi_gazete}
    assert isinstance(resmi_gazete, kayit.Adaptor)
    assert resmi_gazete.kimlik == "resmi_gazete"
    assert resmi_gazete.islemler == {"fihrist": resmi_gazete.fihrist, "kalem_getir": resmi_gazete.kalem_getir}


def test_modul_ikinci_kez_yuklenince_cakisma_olmaz():
    importlib.reload(resmi_gazete)
    importlib.reload(resmi_gazete)
    assert kayit.ADAPTORLER["resmi_gazete"] is resmi_gazete


def test_modul_tek_basina_ice_aktarilir_dongu_yok():
    kod = "import importlib; importlib.import_module('hukuk_tr.adaptorler.resmi_gazete'); from hukuk_tr import kayit; print(sorted(kayit.ADAPTORLER))"
    sonuc = subprocess.run([sys.executable, "-c", kod], capture_output=True, text=True, timeout=60, cwd=KOK / "adapters-tr", check=False)
    assert sonuc.returncode == 0, sonuc.stderr
    assert sonuc.stdout.strip() == "['resmi_gazete']"


@pytest.mark.parametrize("manifest_yolu", [GERCEK_MANIFEST, TEST_MANIFESTI], ids=["sources", "test_kopyasi"])
def test_adaptor_manifestle_uyumludur(manifest_yolu):
    manifest = manifest_yukle(manifest_yolu)
    assert manifest.kimlik == resmi_gazete.kimlik
    assert set(resmi_gazete.islemler) == set(manifest.islemler)
    assert manifest.kanarya.islem in resmi_gazete.islemler
    assert {resmi_gazete.HOST} <= set(manifest.izinli_hostlar)
    assert {resmi_gazete.TABAN_URL.split("/")[2], resmi_gazete.fihrist_url(GUN).split("/")[2], KALEM_URL.split("/")[2]} <= set(manifest.izinli_hostlar)
    assert manifest.kova == "cumhurbaskanligi"  # mevzuat.gov.tr ile ortak WAF kovası
    assert (manifest.hiz.istek, manifest.hiz.saniye, manifest.hiz.eszamanli) == (1, 3, 1)


# --- işçi gövde şeması (contract/schemas/isci.schema.json: islemler.resmi_gazete.*) -----------------------


def dogrula(islem: str, govde):
    return list(govde_dogrulayici(islem, "resmi_gazete").iter_errors(govde))


def test_islem_govde_semalari_gecerli_json_schemadir():
    assert set(isci_sema()["islemler"]["resmi_gazete"]) == set(resmi_gazete.islemler)  # her işlemin şeması var
    for islem in resmi_gazete.islemler:
        Draft202012Validator.check_schema(isci_sema()["islemler"]["resmi_gazete"][islem])


@pytest.mark.parametrize("islem", ["fihrist", "kalem_getir"])
def test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir(islem):
    imza = inspect.signature(getattr(resmi_gazete, islem)).parameters
    parametreler_ = {ad for ad in imza if ad != "istemci"}
    sema = isci_sema()["islemler"]["resmi_gazete"][islem]
    assert set(sema["properties"]) == parametreler_
    assert set(sema.get("required", [])) == {ad for ad in parametreler_ if imza[ad].default is inspect.Parameter.empty}
    assert sema["additionalProperties"] is False


def test_sema_kalibi_adaptorle_ayni_ve_satir_sonuna_hosgoru_yok():
    url = isci_sema()["islemler"]["resmi_gazete"]["kalem_getir"]["properties"]["url"]
    assert url["pattern"] == "^" + resmi_gazete.URL_KALIBI.pattern + "(?![\\s\\S])"  # `$` satır sonundan önce de eşleşir; bu kalıp eşleşmez


@pytest.mark.parametrize("govde", [{"gun": "2026-12-18"}, {"gun": "1920-01-01"}, {"gun": "2099-12-31"}])  # aralığı adaptör denetler
def test_fihrist_govde_semasi_gecerli_govdeleri_kabul_eder(govde):
    assert not dogrula("fihrist", govde)


@pytest.mark.parametrize(
    "govde",
    [
        {},
        {"gun": None},
        {"gun": ""},
        {"gun": "2026-12-18\n"},  # satır sonu
        {"gun": " 2026-12-18"},
        {"gun": "2026-13-01"},
        {"gun": "2026-02-30"},
        {"gun": "18.12.2026"},
        {"gun": "20261218"},
        {"gun": 20261218},
        {"gun": "2026-12-18T00:00:00"},
        {"tarih": "2026-12-18"},
        {"gun": "2026-12-18", "ek": 1},
    ],
    ids=repr,
)
def test_fihrist_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert dogrula("fihrist", govde)


@pytest.mark.parametrize("url", [KALEM_URL, PDF_URL, f"{TABAN}/eskiler/2023/05/20230508M1-2.htm", f"{TABAN}/eskiler/2023/05/20230508M1.pdf", f"{TABAN}/eskiler/2026/12/20261218-1-2.htm", f"{TABAN}/eskiler/2026/12/20261218-1-1.pdf"])
def test_kalem_getir_govde_semasi_gecerli_govdeleri_kabul_eder(url):
    assert not dogrula("kalem_getir", {"url": url})


@pytest.mark.parametrize("url", BICIMSEL_GECERSIZ_URLLER, ids=lambda u: repr(u)[:80])
def test_kalem_getir_govde_semasi_adres_kalibina_uymayanlari_reddeder(url):
    assert dogrula("kalem_getir", {"url": url})


@pytest.mark.parametrize("url", ANLAMSAL_GECERSIZ_URLLER, ids=lambda u: repr(u)[:80])
def test_kalem_getir_govde_semasi_takvim_ve_aralik_denetimini_adaptore_birakir(url):
    assert not dogrula("kalem_getir", {"url": url})  # şema yalnız kalıbı denetler; gün aralığı "bugün"e bağlıdır


@pytest.mark.parametrize("govde", [{}, {"adres": KALEM_URL}, {"url": KALEM_URL, "ek": 1}, {"url": KALEM_URL, "gun": "2026-12-18"}], ids=repr)
def test_kalem_getir_govde_semasi_eksik_ya_da_fazla_alani_reddeder(govde):
    assert dogrula("kalem_getir", govde)


@pytest.mark.parametrize("manifest_yolu", [GERCEK_MANIFEST, TEST_MANIFESTI], ids=["sources", "test_kopyasi"])
def test_manifestteki_kanarya_govdesi_fihrist_govde_semasina_uyar(manifest_yolu):
    manifest = manifest_yukle(manifest_yolu)
    assert manifest.kanarya.islem == "fihrist"
    govde = dict(manifest.kanarya.govde)
    if govde == {"gun": "dun"}:  # göreli günü kapı çözer (`gateway/src/kaynak/kanarya-govdesi.ts`)
        govde["gun"] = "2026-12-18"
    hatalar = dogrula("fihrist", govde)
    assert not hatalar, [h.message for h in hatalar]


# --- uyarı kaydı ----------------------------------------------------------------------------------------


async def test_fihrist_uyari_uretmez_ve_kullanilan_uyarilar_kayitli(hat_yap):
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_20261218.htm")))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert sonuc.uyarilar == []
    for uyari in sonuc.uyarilar:
        assert uyari in BILINEN_UYARILAR or uyari.startswith(BILINEN_UYARI_ONEKLERI), uyari


# --- mükerrer sayı fihristi (fix round 1) ---------------------------------------------------------------------------

MUKERRER_GUN = date(2023, 5, 8)
M1_URL = f"{TABAN}/eskiler/2023/05/20230508M1.htm"
M2_URL = f"{TABAN}/eskiler/2023/05/20230508M2.htm"


async def test_mukerrer_fihristi_adresi_tek_istek_ve_kalemler(hat_yap):
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_mukerrer1_20230508M1.htm")))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=MUKERRER_GUN, mukerrer=1)
    assert [(i.method, str(i.url)) for i in hat.istekler] == [("GET", M1_URL)]  # tam olarak bir istek, mükerrer fihristine
    assert [(k.mukerrer, k.sira, k.bicim) for k in sonuc.ogeler] == [(1, 0, "pdf"), (1, 1, "htm"), (1, 2, "htm")]
    assert [k.kimlik for k in sonuc.ogeler] == ["rg:20230508M1-0", "rg:20230508M1-1", "rg:20230508M1-2"]
    assert [k.url for k in sonuc.ogeler] == [f"{TABAN}/eskiler/2023/05/20230508M1.pdf", f"{TABAN}/eskiler/2023/05/20230508M1-1.htm", f"{TABAN}/eskiler/2023/05/20230508M1-2.htm"]
    assert [k.tr_uri for k in sonuc.ogeler] == ["tr://rg/2023-05-08/M1/0", "tr://rg/2023-05-08/M1/1", "tr://rg/2023-05-08/M1/2"]
    assert sonuc.ogeler[1].baslik == "Sentetik Mükerrer Karar: Şartlı Çağrı"  # windows-1254 doğru çözüldü
    assert all(k.tarih == MUKERRER_GUN for k in sonuc.ogeler) and sonuc.toplam == 3 and sonuc.uyarilar == []
    assert hat.istekler[0].headers["user-agent"] == UA


async def test_mukerrer_fihristi_yalniz_istenen_sayiyi_tutar(hat_yap):
    govde = sayfa(
        a("20230508-1.htm", "Normal"), a("20230508.pdf", "Normal PDF"), a("20230508M1-1.htm", "Bir-1"), a("20230508M1.pdf", "Bir PDF"),
        a("20230508M2-1.htm", "İki-1"), a("20230508M2-2.htm", "İki-2"), a("20230508M2.pdf", "İki PDF"), a("20230508M12-1.htm", "On iki-1"),
        a("20230508M2.htm", "Kendisi"), a("20230508M1.htm", "Öteki fihrist"),
    )  # fmt: skip
    for n, beklenen in ((1, ["Bir PDF", "Bir-1"]), (2, ["İki PDF", "İki-1", "İki-2"]), (12, ["On iki-1"])):
        hat = hat_yap(html_yanit(govde))
        sonuc = await resmi_gazete.fihrist(hat.istemci, gun=MUKERRER_GUN, mukerrer=n)
        assert [k.baslik for k in sonuc.ogeler] == beklenen, n  # "M1" ile "M12" ve normal gün kalemleri karışmaz
        assert {k.mukerrer for k in sonuc.ogeler} == {n} and all(f"M{n}" in k.url for k in sonuc.ogeler)
        assert str(hat.istekler[0].url) == f"{TABAN}/eskiler/2023/05/20230508M{n}.htm" and len(hat.istekler) == 1
        assert sonuc.uyarilar == []  # mükerrer çağrısı uyarı üretmez (öteki sayılara bağlansa da)


async def test_mukerrer_fihristinde_baska_sayilarin_kalemi_yoksa_ayristirma_kaymasi(hat_yap):
    hat = hat_yap(html_yanit(sayfa(a("20230508-1.htm"), a("20230508M2-1.htm"), a("20230508M1.htm"), a("20230508M1-0.htm"), a("20230508M0-1.htm"))))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=MUKERRER_GUN, mukerrer=1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "fihrist_kalemi_yok:20230508M1-0.htm")
    assert len(hat.istekler) == 1


async def test_mukerrer_fihristi_404_gecer_yeniden_denenmez(hat_yap):
    hat = hat_yap(httpx.Response(404, text="yok"))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=MUKERRER_GUN, mukerrer=3)
    assert e.value.sebep == "http_404" and len(hat.istekler) == 1


async def test_gun_sayfasi_mukerrer_fihristine_baglaniyorsa_uyari_yazilir_sayfa_istenmez(hat_yap):
    govde = sayfa(
        a("20261218-1.htm", "Bir"), a("20261218M2.htm", "İkinci mükerrer"), a("20261218M1.htm", "Birinci mükerrer"),
        a("https://www.resmigazete.gov.tr/eskiler/2026/12/20261218M1.htm#ust", "Yinelenen mutlak"), a("./20261218M2.htm?x=1", "Yinelenen göreli"),
        a("20261218M10.htm", "Onuncu"),
    )  # fmt: skip
    hat = hat_yap(html_yanit(govde))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert sonuc.uyarilar == ["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "mukerrer_sayi_var:10"]  # her n bir kez, artan sırada
    assert [(k.mukerrer, k.sira) for k in sonuc.ogeler] == [(None, 1)]  # mükerrer fihristleri kalem değildir
    assert [(i.method, str(i.url)) for i in hat.istekler] == [("GET", FIHRIST_URL)]  # M1/M2 sayfaları İSTENMEZ
    for uyari in sonuc.uyarilar:
        assert uyari.startswith(BILINEN_UYARI_ONEKLERI) and uyari.startswith(resmi_gazete.MUKERRER_UYARI_ONEKI)


async def test_gun_sayfasindaki_mukerrer_kalemleri_yine_listelenir_uyari_yalniz_fihrist_baglantisinda(hat_yap):
    hat = hat_yap(html_yanit(sayfa(a("20261218-1.htm"), a("20261218M1-1.htm"), a("20261218M1-2.htm"), a("20261218M1.pdf"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [(k.mukerrer, k.sira, k.bicim) for k in sonuc.ogeler] == [(None, 1, "htm"), (1, 0, "pdf"), (1, 1, "htm"), (1, 2, "htm")]
    assert sonuc.uyarilar == []  # `M1.htm` fihrist bağlantısı yok: uyarı yok


@pytest.mark.parametrize(
    "href",
    [
        "20261217M1.htm",  # başka gün
        "20261219M1.htm",
        "20261218M0.htm",  # mükerrer 0 yok
        "20261218M1234567.htm",  # 6 haneden uzun
        "20261218M1.html",
        "20261218M.htm",
        "20261218M1-.htm",
        "../11/20261118M1.htm",  # başka dizin
        "https://kotu.example/eskiler/2026/12/20261218M1.htm",  # dış host
        "//kotu.example/eskiler/2026/12/20261218M1.htm",
        "https://www.resmigazete.gov.tr:8443/eskiler/2026/12/20261218M1.htm",
        "20261218M1%2ehtm",
        "javascript:void(0)",
    ],
    ids=lambda h: repr(h)[:60],
)
async def test_mukerrer_uyarisi_yalniz_ayni_gunun_mukerrer_fihrist_baglantisindan(hat_yap, href):
    hat = hat_yap(html_yanit(sayfa(a(href, "Kötü"), a("20261218-1.htm", "Bir"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert sonuc.uyarilar == (["ayristirma_kaymasi_olasi"] if href.startswith("20261218M") else [])  # günün dizininde okunamayan bağlantı: sayı uydurulmaz, eksik söylenir
    assert [k.sira for k in sonuc.ogeler] == [1]


async def test_yalniz_mukerrer_fihristi_baglantisi_olan_gun_sayfasi_yalniz_mukerrer_fihristi_hatasi(hat_yap):
    """Kalem yok ama mükerrer fihristi bağlantısı var: boş sonuç da `ayristirma_kaymasi` da değil; mükerrer sayıları söyleyen hata."""
    hat = hat_yap(html_yanit(sayfa(a("20261218M2.htm", "İkinci"), a("20261218M1.htm", "Birinci"), a("20261218M2.htm#x", "Yinelenen"))))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "yalniz_mukerrer_fihristi:1,2")  # artan sırada, her sayı bir kez
    assert [(i.method, str(i.url)) for i in hat.istekler] == [("GET", FIHRIST_URL)]  # mükerrer sayfaları istenmez


async def test_yalniz_mukerrer_fihristi_hatasi_sayilari_20ye_kirpilir_ve_ayrinti_sinirli(hat_yap):
    sayilar = list(range(999_999, 999_999 - 30, -1))  # 30 farklı altı haneli sayı, azalan sırada
    hat = hat_yap(html_yanit(sayfa(*[a(f"20261218M{n}.htm") for n in sayilar])))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    beklenen = ",".join(str(n) for n in sorted(sayilar)[:20])  # en küçük 20, artan sırada
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", f"yalniz_mukerrer_fihristi:{beklenen}")
    assert len(e.value.ayrinti) <= _ortak.AYRINTI_AZAMI_KARAKTER and e.value.ayrinti.isascii() and "\n" not in e.value.ayrinti
    assert len(hat.istekler) == 1


@pytest.mark.parametrize("n", [1, 5, 20])
async def test_yalniz_mukerrer_fihristi_hatasi_20_sayiya_kadar_eksiksiz(hat_yap, n):
    hat = hat_yap(html_yanit(sayfa(*[a(f"20261218M{i}.htm") for i in range(n, 0, -1)])))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert e.value.ayrinti == "yalniz_mukerrer_fihristi:" + ",".join(str(i) for i in range(1, n + 1))


@pytest.mark.parametrize(
    ("ayrinti", "govde"),
    [
        ("fihrist_kalemi_yok", sayfa()),
        ("fihrist_kalemi_yok:20261218M0.htm", sayfa(a("20261218.htm", "Fihristin kendisi"), a("20261217M1.htm"), a("https://kotu.example/eskiler/2026/12/20261218M1.htm"), a("20261218M0.htm"))),
    ],
    ids=["bos", "yalniz_ilgisiz_baglantilar"],
)
async def test_kalem_de_mukerrer_fihristi_de_yoksa_ayristirma_kaymasi(hat_yap, ayrinti, govde):
    hat = hat_yap(html_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", ayrinti)


async def test_mukerrer_fihristinde_yalniz_baska_fihrist_baglantilari_ayristirma_kaymasi_kalir(hat_yap):
    """`mukerrer=n` çağrısında öteki mükerrer fihristlerine bağlantı yalnız-fihrist hatası vermez: o kipte `M<n>` listesi istenmiştir."""
    hat = hat_yap(html_yanit(sayfa(a("20261218M1.htm"), a("20261218M2.htm"))))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN, mukerrer=1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "fihrist_kalemi_yok")


# --- iş sınırları: kalem bağlantı tavanı ve mükerrer uyarı tavanı (fix round 2) ------------------------------------------


def _kalem_sayfasi(n: int, onek: str = "20261218-") -> str:
    return sayfa(*[a(f"{onek}{i}.htm", f"Kalem {i}") for i in range(1, n + 1)])


def test_tavan_sabitleri():
    assert (resmi_gazete.FIHRIST_BAGLANTI_TAVANI, resmi_gazete.MUKERRER_UYARI_TAVANI) == (2000, 20)


@pytest.mark.parametrize(("adet", "kesildi"), [(1999, False), (2000, False), (2001, True), (2600, True)])
async def test_kalem_baglanti_tavani_2000_asilinca_sonuc_tavani_kesildi(hat_yap, adet, kesildi):
    hat = hat_yap(html_yanit(_kalem_sayfasi(adet)))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert len(sonuc.ogeler) == min(adet, 2000) and sonuc.toplam == len(sonuc.ogeler)
    assert [k.sira for k in sonuc.ogeler] == list(range(1, min(adet, 2000) + 1))  # ilk 2000, belge sırasıyla
    assert sonuc.uyarilar == (["sonuc_tavani_kesildi"] if kesildi else [])
    assert len(hat.istekler) == 1


async def test_kalem_baglanti_tavani_mukerrer_fihristinde_de_gecerlidir(hat_yap):
    hat = hat_yap(html_yanit(_kalem_sayfasi(2100, "20261218M1-")))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN, mukerrer=1)
    assert len(sonuc.ogeler) == 2000 and {k.mukerrer for k in sonuc.ogeler} == {1} and sonuc.uyarilar == ["sonuc_tavani_kesildi"]


async def test_tavan_eslesen_baglantilari_sayar_eslesmeyenleri_degil(hat_yap):
    eslesmeyen = [a(f"https://kotu.example/{i}.htm") for i in range(5000)] + [a(f"20261217-{i}.htm") for i in range(1, 3001)] + [a(f"{i}.html") for i in range(3000)]
    hat = hat_yap(html_yanit(sayfa(*eslesmeyen, a("20261218-1.htm"), a("20261218-2.htm"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [k.sira for k in sonuc.ogeler] == [1, 2] and sonuc.uyarilar == []  # 11 bin ilgisiz bağlantı tavana sayılmaz


async def test_tavan_yinelenen_eslesen_baglantilar_da_sayilir(hat_yap):
    """Tavan kalem sayısına değil, işlenen eşleşen bağlantıya bağlanır: aynı bağlantıyı yığan sayfa da kesilir."""
    hat = hat_yap(html_yanit(sayfa(*[a("20261218-1.htm", "Aynı")] * 3000)))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert [k.sira for k in sonuc.ogeler] == [1] and sonuc.uyarilar == ["sonuc_tavani_kesildi"]


async def test_baglanti_cikarimi_tavanla_sinirli_cagrilir(hat_yap, monkeypatch):
    """`fihrist` bütün bağlantıları listeleyip sonra kesmez: çıkarıma süzgeç ve üst sınır verilir."""
    cagrilar = []
    gercek = resmi_gazete.html_baglantilari_sinirli_asenkron

    async def gozcu(html, kabul=None, azami=None):
        cagrilar.append((callable(kabul), azami))
        return await gercek(html, kabul, azami)

    monkeypatch.setattr(resmi_gazete, "html_baglantilari_sinirli_asenkron", gozcu)
    hat = hat_yap(html_yanit(_kalem_sayfasi(30)))
    await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert cagrilar == [(True, resmi_gazete.FIHRIST_BAGLANTI_TAVANI)]


async def test_cok_sayida_baglantili_sayfa_dogrusal_ve_sinirli(hat_yap):
    import time

    govde = _kalem_sayfasi(40_000) + "".join(f'<a href="x{i}.htm">y</a>' for i in range(40_000))
    hat = hat_yap(html_yanit(govde))
    bas = time.perf_counter()
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert time.perf_counter() - bas < 10.0
    assert len(sonuc.ogeler) == 2000 and sonuc.uyarilar == ["sonuc_tavani_kesildi"]


@pytest.mark.parametrize(("adet", "kesildi"), [(19, False), (20, False), (21, True), (30, True)])
async def test_mukerrer_uyari_tavani_20_ve_kesinti_bayragi(hat_yap, adet, kesildi):
    sayilar = list(range(adet, 0, -1))  # azalan sırada: tavan "ilk görülen" değil "en küçük 20" seçer
    hat = hat_yap(html_yanit(sayfa(*[a(f"20261218M{n}.htm") for n in sayilar], a("20261218-1.htm"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    beklenen = [f"mukerrer_sayi_var:{n}" for n in range(1, min(adet, 20) + 1)]
    assert sonuc.uyarilar == beklenen + (["sonuc_tavani_kesildi"] if kesildi else [])  # her n bir kez, artan; kesinti bayrağı sonda
    assert [k.sira for k in sonuc.ogeler] == [1] and len(hat.istekler) == 1
    assert sonuc.uyarilar.count("sonuc_tavani_kesildi") <= 1


async def test_mukerrer_uyarilari_ve_kalem_tavani_birlikte_sirali_ve_tekil(hat_yap):
    govde = sayfa(*[a(f"20261218M{n}.htm") for n in (3, 1, 2)], *[a(f"20261218-{i}.htm") for i in range(1, 2002)])
    hat = hat_yap(html_yanit(govde))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN)
    assert sonuc.uyarilar[:3] == ["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "mukerrer_sayi_var:3"]
    assert sonuc.uyarilar.count("sonuc_tavani_kesildi") == 1 and len(sonuc.uyarilar) == 4
    assert all(u in BILINEN_UYARILAR or u.startswith(BILINEN_UYARI_ONEKLERI) for u in sonuc.uyarilar)


@pytest.mark.parametrize("mukerrer", [0, -1, -100, True, False, "1", "", "M1", 1.0, 1.5, 1_000_000, [1], {"n": 1}, b"1"], ids=repr)
async def test_gecersiz_mukerrer_istek_atmadan_reddedilir(hat_yap, mukerrer):
    hat = hat_yap(html_yanit(sayfa(a("20261218M1-1.htm"))))
    with pytest.raises(AdaptorHatasi) as e:
        await resmi_gazete.fihrist(hat.istemci, gun=GUN, mukerrer=mukerrer)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_mukerrer")
    assert hat.istekler == []


@pytest.mark.parametrize("mukerrer", [1, 2, 999_999])
async def test_gecerli_mukerrer_sinirlari_kabul_edilir(hat_yap, mukerrer):
    hat = hat_yap(html_yanit(sayfa(a(f"20261218M{mukerrer}-1.htm"))))
    sonuc = await resmi_gazete.fihrist(hat.istemci, gun=GUN, mukerrer=mukerrer)
    assert [k.mukerrer for k in sonuc.ogeler] == [mukerrer]
    assert str(hat.istekler[0].url) == f"{TABAN}/eskiler/2026/12/20261218M{mukerrer}.htm"


async def test_gun_dogrulamasi_mukerrerden_once_ve_istek_atmadan(hat_yap):
    hat = hat_yap(html_yanit(sayfa(a("20261220M1-1.htm"))))
    for gun, mukerrer, ayrinti in ((date(2026, 12, 20), 1, "gecersiz_tarih"), (date(2026, 12, 20), 0, "gecersiz_tarih"), (GUN, 0, "gecersiz_mukerrer")):
        with pytest.raises(AdaptorHatasi) as e:
            await resmi_gazete.fihrist(hat.istemci, gun=gun, mukerrer=mukerrer)
        assert e.value.ayrinti == ayrinti
    assert hat.istekler == []


async def test_mukerrer_fihristinin_kalemleri_kalem_getirin_kabul_ettigi_adreslerdir(hat_yap):
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_mukerrer1_20230508M1.htm")))
    for kalem in (await resmi_gazete.fihrist(hat.istemci, gun=MUKERRER_GUN, mukerrer=1)).ogeler:
        assert resmi_gazete._url_denetle(kalem.url) == kalem.bicim


async def test_kanarya_mukerrer_eklenmesinden_etkilenmez(hat_yap):
    """Kanarya gövdesi yalnız `gun` taşır: günün normal fihristi istenir, `mukerrer` varsayılanı `None`'dır."""
    manifest = manifest_yukle(TEST_MANIFESTI)
    assert manifest.kanarya.govde == {"gun": "2026-12-18"} and "mukerrer" not in manifest.kanarya.govde
    assert inspect.signature(resmi_gazete.fihrist).parameters["mukerrer"].default is None
    hat = hat_yap(html_yanit(fixture_bayt("sentetik_fihrist_20261218.htm")))
    sonuc = await resmi_gazete.kanarya(hat.istemci, dict(manifest.kanarya.govde))
    assert sonuc.toplam == 12 and sonuc.uyarilar == []
    assert [(i.method, str(i.url)) for i in hat.istekler] == [("GET", FIHRIST_URL)]  # `M<n>` eki yok


@pytest.mark.parametrize("govde", [{"gun": "2026-12-18", "mukerrer": 1}, {"gun": "2023-05-08", "mukerrer": 999999}])
def test_fihrist_govde_semasi_mukerrerli_govdeleri_kabul_eder(govde):
    assert not dogrula("fihrist", govde)


@pytest.mark.parametrize("mukerrer", [0, -1, True, False, "1", 1.5, None, 1_000_000, [1]], ids=repr)
def test_fihrist_govde_semasi_gecersiz_mukerreri_reddeder(mukerrer):
    assert dogrula("fihrist", {"gun": "2026-12-18", "mukerrer": mukerrer})


def test_mukerrer_semasi_adaptorle_ayni_sinirlar():
    ozellik = isci_sema()["islemler"]["resmi_gazete"]["fihrist"]["properties"]["mukerrer"]
    assert (ozellik["type"], ozellik["minimum"], ozellik["maximum"]) == ("integer", 1, resmi_gazete.MUKERRER_EN_COK)
    assert "mukerrer" not in isci_sema()["islemler"]["resmi_gazete"]["fihrist"]["required"]


def test_mukerrer_sayi_var_oneki_uc_tarafta_kayitli():
    sema = json.loads((KOK / "contract" / "schemas" / "zarf.schema.json").read_text(encoding="utf-8"))
    tipler = (KOK / "gateway" / "src" / "tipler.ts").read_text(encoding="utf-8")
    onek = resmi_gazete.MUKERRER_UYARI_ONEKI
    assert onek == "mukerrer_sayi_var:"
    assert onek in BILINEN_UYARI_ONEKLERI  # Python
    assert onek in sema["$defs"]["Uyarilar"]["x-bilinen-onekler"]  # şema
    assert f'"{onek}"' in tipler  # TS


@pytest.mark.parametrize("cagir", [lambda i: resmi_gazete.fihrist(i, gun=date(2026, 12, 18)), lambda i: resmi_gazete.kalem_getir(i, url=KALEM_URL)])
async def test_yonlendirme_izlenmez_tek_istek(hat_yap, cagir):
    hat = hat_yap(httpx.Response(302, headers={"location": "/baska-sayfa"}))  # aynı, izinli host
    with pytest.raises(AdaptorHatasi) as e:
        await cagir(hat.istemci)
    assert e.value.sebep == "ayristirma" and len(hat.istekler) == 1
