"""Sentetik fixture'larda "kişi adı" işaretçisi ve sızıntı denetimi (AYM, Yargıtay, Bedesten testleri ortak kullanır).

Kural: Getir (belge) fixture'larının *okunmayan* bir alanı (`basvuruAdi`, `tarafAdi`) `SENTETIK_AD` işaretçisini taşır;
gerçek bir kişi adı hiçbir fixture'da bulunmaz. Adaptör o alanı okumaz; işaretçi `Belge`'nin hiçbir yerinde (metin, ham baytlar,
serileştirme), günlükte ve hata ayrıntısında görünürse bir alan yanlışlıkla taşınıyor demektir. Fixture'a işaretçi eklenmezse
bu denetim hiçbir şeyi kanıtlamaz; bu yüzden `test_sentetik_fixture.py` her Getir fixture'ında işaretçinin varlığını da sınar.
"""

import base64
import json
import logging
from pathlib import Path

from hukuk_tr.zarf import Belge

SENTETIK_AD = "SENTETIK KISI ADI"

FIXTURELER = Path(__file__).parent / "fixtures"

# (klasör, dosya): Getir (belge) yanıtını taklit eden fixture'lar. Yeni bir Getir fixture'ı buraya da eklenir.
GETIR_FIXTURELERI = (
    ("aym", "sentetik_detay.json"),
    ("yargitay", "sentetik_karar.json"),
    ("bedesten", "sentetik_belge_html.json"),
    ("bedesten", "sentetik_belge_pdf.json"),
)


def fixture_oku(klasor: str, ad: str) -> dict:
    return json.loads((FIXTURELER / klasor / ad).read_text(encoding="utf-8"))


def tasinan_icerik(klasor: str, nesne: dict) -> bytes:
    """Fixture'ın adaptörün `Belge`'ye taşıdığı içerik baytları (metnin ve ham baytların kaynağı)."""
    if klasor == "aym":
        return nesne["data"][0]["icerik"].encode("utf-8")
    if klasor == "yargitay":
        return nesne["kvtcontent"].encode("utf-8")
    return base64.b64decode(nesne["data"]["content"])


def belge_sizinti_yok(belge: Belge, caplog=None) -> None:
    """`SENTETIK_AD` `belge`nin hiçbir görünümünde (alanlar, JSON, repr, çözülmüş ham bayt) ve günlükte yoktur."""
    assert isinstance(belge, Belge)
    ad = SENTETIK_AD
    assert ad not in belge.model_dump_json()
    assert ad not in repr(belge) and ad not in str(belge)
    assert ad not in belge.metin
    if belge.ham_b64 is not None:
        assert ad.encode("utf-8") not in base64.b64decode(belge.ham_b64)
    if caplog is not None:
        assert ad not in caplog.text
        assert not [k for k in caplog.records if k.name.startswith("hukuk_tr.adaptorler")]


def hata_sizinti_yok(hata: BaseException) -> None:
    """`SENTETIK_AD` bir `AdaptorHatasi`'nin hiçbir metin görünümünde yoktur."""
    sebep = getattr(hata, "sebep", "")
    ayrinti = getattr(hata, "ayrinti", "")
    assert SENTETIK_AD not in f"{sebep} {ayrinti} {hata!s} {hata!r}"


def gunluk_seviyesi_ac(caplog) -> None:
    """Her günlük kaydını yakala (adaptörler hiçbir şey yazmamalıdır)."""
    caplog.set_level(logging.DEBUG)
