"""Bedesten içtihat (`bedesten.py`) ve mevzuat (`bedesten_mevzuat.py`) işlemlerinin ortak yardımcıları (Task 5–6).

Özel modüldür (adı `_` ile başlar): adaptör olarak yalnız `hukuk_tr.adaptorler.bedesten` kaydolur; iki işlem grubu da
aynı `kimlik="bedesten"` adaptörünün `islemler` sözlüğünde durur. Ortak parçalar buradadır ki içtihat ile mevzuat
modülleri birbirini içe aktarmasın (döngü olmaz) ve aynı kural iki yerde yazılmasın:

- Bedesten yanıt zarfı: `{"data": ..., "metadata": {FMTY, FMTE}}`. Hata zarf içinde 200 koduyla gelir (`veriyi_ayikla`).
- Belge çözme: `data.content` base64, `mimeType` HTML ya da PDF (`belge_coz`, `belge_istegi`).
- Bedesten kimlik belirteci ve tür listesi doğrulaması.

Kaynaktan bağımsız yardımcılar (`temiz_metin`, `gun_oku`, sayfalama, ham baytı `Belge`'ye kurma ...) `_ortak.py`'dedir;
Yargıtay adaptörü de onları kullanır.

Hiçbir işlev günlük yazmaz, uyumaz, yeniden denemez ya da `AdaptorHatasi`'yı yutmaz.
"""

import base64
import binascii
import re
from typing import Any

from hukuk_tr.adaptorler import _ortak
from hukuk_tr.adaptorler._ortak import ayrinti_metni, belge_kur, metin_listesi_denetle
from hukuk_tr.http import KaynakIstemcisi
from hukuk_tr.kodlama import baytlari_coz, html_metne_asenkron
from hukuk_tr.pdf import pdf_metne
from hukuk_tr.zarf import AdaptorHatasi, Belge

KAYNAK = "bedesten"
"""Adaptörün kaynak kimliği (`sources/bedesten.yaml`); içtihat ve mevzuat künyelerinde `kaynak` budur."""

UYGULAMA_ADI = "UyapMevzuat"

FMTY_BASARI = "SUCCESS"
"""`metadata.FMTY` başarı değeri. ÖLÇÜLDÜ: canlı yanıtlarda (mevzuat Task 6, içtihat 2026-12-20 kaydı) başarıda `SUCCESS` gelir."""

FMTE_BASARI_METNI = "İşlem başarıyla gerçekleştirildi!"
"""ÖLÇÜLDÜ: başarılı canlı yanıtlarda `metadata.FMTE` (hata iletisi alanı) BOŞ DEĞİLDİR; `FMTY: "SUCCESS"` ile birlikte bu başarı iletisini taşır (`FMU` de aynı metin).
`FMTE` başarıda boş olacak varsayımı canlı yanıtı topluca reddederdi. Yalnız bu TAM metin, `FMTY = SUCCESS` iken hata sayılmaz; başka her dolu `FMTE` hâlâ hatadır.
(TS karşılığı: `gateway/src/kaynak/bedesten-ortak.ts` `FMTE_BASARI_METNI`; Python bu istisnayı 2026-12-21'e kadar taşımıyordu.)"""

BELGE_KIMLIGI_KALIBI = re.compile(r"[A-Za-z0-9_-]{1,64}")
"""Kaynağın verdiği kimlikler (`documentId`, `mevzuatId`, `maddeId`, `gerekceId`) için güvenli belirteç kalıbı."""

BELGE_SERVISI_ISARETLERI = {404: {"cm-service": "belge_servisi"}}
"""`getDocumentContent`/`getGerekceContent` yanıtı için `{durum kodu: {gövde işareti: ayrıntı etiketi}}`
(`KaynakIstemcisi.istek`): yalnız 404 ve `cm-service` gövdesi `AdaptorHatasi("http_404", "belge_servisi")` olur;
`cm-service` geçen 500/502 düz `http_5xx` kalır."""


# --- girdi doğrulama (istek atılmadan) --------------------------------------------------------------


def kimlik_denetle(deger: Any) -> str:
    """Kaynaktan gelen bir kimliğin (`document_id`, `mevzuat_id`, `madde_id`, `gerekce_id`) güvenli belirteç olduğunu denetler.

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_kimlik`.
    """
    return _ortak.kimlik_denetle(deger, BELGE_KIMLIGI_KALIBI)


def turleri_denetle(turler: Any) -> list[str]:
    """Boş olmayan, her öğesi boşluktan ibaret olmayan metin listesi; aksi halde `ayristirma`/`gecersiz_tur`."""
    return metin_listesi_denetle(turler, "gecersiz_tur")


# --- yanıt zarfı -------------------------------------------------------------------------------------


def veriyi_ayikla(govde: Any, *, liste_olabilir: bool = False) -> Any:
    """`{"data": ..., "metadata": {FMTY, FMTE}}` zarfını denetler ve `data` nesnesini (`liste_olabilir` ise listeyi de) döner.

    `FMTE` doluysa (`FMTY = SUCCESS` ile gelen `FMTE_BASARI_METNI` hariç) ya da `FMTY` var (ve null değil) ama `FMTY_BASARI` değilse,
    ayrıca `data` null/beklenen tipte değilse `AdaptorHatasi("ayristirma", ...)`. `FMTY` yoksa ve `FMTE` boşsa yanıt başarılıdır.
    """
    if not isinstance(govde, dict):
        raise AdaptorHatasi("ayristirma", "govde_nesne_degil")
    meta = govde.get("metadata")
    meta = meta if isinstance(meta, dict) else {}
    fmte = meta.get("FMTE")
    fmty = meta.get("FMTY")
    basari_iletisi = fmty == FMTY_BASARI and isinstance(fmte, str) and fmte.strip() == FMTE_BASARI_METNI
    if not basari_iletisi and fmte is not None and str(fmte).strip():
        raise AdaptorHatasi("ayristirma", ayrinti_metni(fmte))
    if fmty is not None and fmty != FMTY_BASARI:
        raise AdaptorHatasi("ayristirma", ayrinti_metni(f"FMTY={fmty}"))
    veri = govde.get("data")
    if not isinstance(veri, (dict, list) if liste_olabilir else dict):
        raise AdaptorHatasi("ayristirma", "data_yok")
    return veri


# --- belge -------------------------------------------------------------------------------------------


def _mime_oku(veri: dict[str, Any]) -> str | None:
    """`mimeType` (bazen `mimetype`) alanı: parametresiz, küçük harfli; yoksa `None`."""
    ham = veri.get("mimeType") or veri.get("mimetype")
    if not isinstance(ham, str) or not ham.strip():
        return None
    return ham.split(";", 1)[0].strip().lower()


def _mime_sezgisi(ham: bytes) -> str | None:
    """Mime beyan edilmediyse baytlardan: `%PDF-` ile başlıyorsa PDF, `<` ile başlıyorsa HTML."""
    bas = ham[:1024].lstrip(b"\xef\xbb\xbf \t\r\n")
    if bas.startswith(b"%PDF-"):
        return "application/pdf"
    if bas.startswith(b"<"):
        return "text/html"
    return None


async def belge_coz(veri: dict[str, Any]) -> Belge:
    """`data` nesnesindeki `content` (base64) ve `mimeType` alanlarından künyesiz `Belge` kurar.

    HTML ise `html_metne_asenkron` (her boyutta sınırlı ayrıştırma yürütücüsünde; ayrıntılar `kodlama` modül notunda), PDF ise `pdf_metne`
    uygulanır. Ham bayt `ham_sha256` ve (≤ 2 MiB ise) `ham_b64` olarak taşınır.

    Raises:
        AdaptorHatasi: `ayristirma` (`icerik_yok`, `base64_bozuk`, `desteklenmeyen_mime`, `bos_metin`, `html_cok_buyuk`)
            ya da `pdf_donusturulemedi`.
    """
    icerik = veri.get("content")
    if not isinstance(icerik, str) or not icerik.strip():
        raise AdaptorHatasi("ayristirma", "icerik_yok")
    try:
        ham = base64.b64decode("".join(icerik.split()), validate=True)
    except (binascii.Error, ValueError):
        raise AdaptorHatasi("ayristirma", "base64_bozuk") from None
    if not ham:
        raise AdaptorHatasi("ayristirma", "icerik_yok")

    mime = _mime_oku(veri) or _mime_sezgisi(ham)
    if mime in ("text/html", "application/xhtml+xml"):
        metin = await html_metne_asenkron(baytlari_coz(ham, None)[0])
    elif mime == "application/pdf":
        metin = await pdf_metne(ham)
    else:
        raise AdaptorHatasi("ayristirma", "desteklenmeyen_mime")
    if not metin.strip():
        raise AdaptorHatasi("ayristirma", "bos_metin")

    return belge_kur(ham, mime, metin)


async def belge_istegi(istemci: KaynakIstemcisi, url: str, govde: dict[str, Any], islem: str) -> Belge:
    """Bir belge ucuna (`getDocumentContent`, `getGerekceContent`) POST atar ve yanıtı `Belge`'ye çözer.

    404 + `cm-service` gövdesi `AdaptorHatasi("http_404", "belge_servisi")` olur (`BELGE_SERVISI_ISARETLERI`).
    """
    yanit = await istemci.istek("POST", url, json=govde, beklenen="json", islem=islem, hata_isaretleri=BELGE_SERVISI_ISARETLERI)
    return await belge_coz(veriyi_ayikla(yanit.json))
