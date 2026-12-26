"""Python adaptörlerinin ürettiği künyeler (Task 13 incelemesi I-3): `contract/fixtures/tr-uri/kunyeler.json`.

TS tarafı (`gateway/test/tr-uri.test.ts`) aynı dosyayı okur ve HER satır için `kunyedenUri(sonuc) === sonuc.tr_uri` olduğunu sınar;
`tr_uri`nin Python'da `null` çıktığı satırlar dahil (null → null yönü). Böylece `truri.py` ile `tr-uri.ts` künye düzeyinde de ayrışamaz.

Satırlar sentetik girdilerin GERÇEK adaptör künye kurucularından (`_kunye`, `_mevzuat_kunyesi`, `_kalemleri_ayikla`) geçirilmesiyle
üretilir; elle yazılmış künye yoktur. Dosya Python çıktısıyla eşleşmeli (kaymasın diye aşağıdaki test denetler). Yenilemek için:

    cd adapters-tr && uv run python tests/test_kunyeler_ortak.py
"""

import json
from datetime import date
from pathlib import Path
from typing import Any

from hukuk_tr.adaptorler import aym, bedesten, bedesten_mevzuat, mevzuat_gov, resmi_gazete, yargitay

KOK = Path(__file__).resolve().parents[2]
DOSYA = KOK / "contract" / "fixtures" / "tr-uri" / "kunyeler.json"

ACIKLAMA = (
    "Python adaptörlerinin (bedesten, yargitay, aym, bedesten_mevzuat, mevzuat_gov, resmi_gazete) sentetik girdilerden kurduğu künyeler. "
    "TS kunyedenUri(sonuc) her satırda sonuc.tr_uri değerini üretmelidir (tr_uri null ise null). Üreten: adapters-tr/tests/test_kunyeler_ortak.py "
    "(yenilemek için: cd adapters-tr && uv run python tests/test_kunyeler_ortak.py). Elle düzenlenmez."
)


def _satir(aciklama: str, adaptor: str, kunye: Any) -> dict[str, Any]:
    assert kunye is not None, f"künye kurulamadı: {aciklama}"
    return {"aciklama": aciklama, "adaptor": adaptor, "sonuc": kunye.model_dump(mode="json")}


def _bedesten_satirlari() -> list[dict[str, Any]]:
    def k(aciklama: str, **alanlar: Any) -> dict[str, Any]:
        oge = {"documentId": "1234567890", "kararTarihi": "2025-06-03", **alanlar}
        return _satir(aciklama, "bedesten", bedesten._kunye(oge, []))

    return [
        k("yargıtay daire", itemType="YARGITAYKARARI", birimAdi="9. Hukuk Dairesi", esasNo="2026/6327", kararNo="2026/10989"),
        k("yargıtay kapatılan daire", itemType="YARGITAYKARARI", birimAdi="(Kapatılan) 15. Ceza Dairesi", esasNo="2019/1022", kararNo="2020/3345"),
        k("yargıtay kapatılan daire (bitişik önek)", itemType="YARGITAYKARARI", birimAdi="(Kapatılan)11. Hukuk Dairesi", esasNo="2020/1", kararNo="2021/2"),
        k("kyb hukuk genel kurulu", itemType="KYB", birimAdi="Hukuk Genel Kurulu", esasNo="2019/3", kararNo="2020/4"),
        k("danıştay", itemType="DANISTAYKARAR", birimAdi="10. Daire", esasNo="2024/1500", kararNo="2025/300"),
        k("yerel mahkeme", itemType="YERELHUKUK", birimAdi="İstanbul 23. Asliye Ticaret Mahkemesi", esasNo="2024/512", kararNo="2025/880"),
        k("yerel mahkeme (büyük harf)", itemType="YERELHUKUK", birimAdi="ŞANLIURFA 2. Asliye Hukuk Mahkemesi", esasNo="2024/7", kararNo="2025/8"),
        k("yerel mahkeme (ayrışık NFD ad)", itemType="YERELHUKUK", birimAdi="S\u0327anlıurfa 3. Asliye Hukuk Mahkemesi", esasNo="2024/7", kararNo="2025/8"),
        k("istinaf", itemType="ISTINAFHUKUK", birimAdi="İstanbul Bölge Adliye Mahkemesi 3. Hukuk Dairesi", esasNo="2025/100", kararNo="2025/200"),
        k("numaralar yıl ve sıra alanlarından", itemType="YARGITAYKARARI", birimAdi="4. Hukuk Dairesi", esasNoYil=2024, esasNoSira=512, kararNoYil=2025, kararNoSira=880),
        k("numara kısa çizgiyle yazılmış", itemType="YARGITAYKARARI", birimAdi="4. Hukuk Dairesi", esasNo="2024-512", kararNo="2025 - 880"),
        k("baştaki sıfırlar korunur", itemType="YERELHUKUK", birimAdi="Ankara 1. Asliye Hukuk Mahkemesi", esasNo="2024/0012", kararNo="2025/007"),
        # --- tr_uri null olması gerekenler
        k("karar no yok", itemType="YARGITAYKARARI", birimAdi="9. Hukuk Dairesi", esasNo="2026/6327"),
        k("birim adı yok (yargıtay)", itemType="YARGITAYKARARI", esasNo="2026/6327", kararNo="2026/10989"),
        k("birim adı yok (yerel: mahkeme türün kendisi)", itemType="YERELHUKUK", esasNo="2024/512", kararNo="2025/880"),
        k("birim adı yok (istinaf: mahkeme türün kendisi)", itemType="ISTINAFHUKUK", esasNo="2025/100", kararNo="2025/200"),
        k("bilinmeyen tür", itemType="YENITUR", birimAdi="9. Hukuk Dairesi", esasNo="2026/6327", kararNo="2026/10989"),
        k("esas yılı iki haneli", itemType="YARGITAYKARARI", birimAdi="9. Hukuk Dairesi", esasNo="26/6327", kararNo="2026/10989"),
        k("karar numarası biçimsiz", itemType="YARGITAYKARARI", birimAdi="9. Hukuk Dairesi", esasNo="2026/6327", kararNo="12345"),
        k("birim yalnız önek (boş slug)", itemType="YARGITAYKARARI", birimAdi="(Kapatılan)", esasNo="2026/6327", kararNo="2026/10989"),
        k("birim yalnız noktalama (boş slug)", itemType="YERELHUKUK", birimAdi="???", esasNo="2024/512", kararNo="2025/880"),
        # --- sınıf adlarıyla çakışan türler
        k("tür Object.prototype adı", itemType="constructor", birimAdi="9. Hukuk Dairesi", esasNo="2026/6327", kararNo="2026/10989"),
        # --- GERÇEK yanıt yapısı (2026-12-20 ölçümü): `itemType` {name, description} NESNESİ, `kararTarihi` `+00:00` ofsetli. Önceki satırlar dize `itemType` ve düz tarih kullanır (sentetik).
        k(
            "gerçek yapı: itemType nesnesi (yargıtay) ve +00:00 ofsetli tarih",
            itemType={"name": "YARGITAYKARARI", "description": "Yargıtay Kararı"},
            kararTarihi="2021-03-14T21:00:00.000+00:00",
            birimAdi="9. Hukuk Dairesi",
            esasNo="2020/1",
            kararNo="2021/2",
        ),
        k(
            "gerçek yapı: itemType nesnesi (yerel mahkeme; açıklama sentetik)",
            itemType={"name": "YERELHUKUK", "description": "Sentetik açıklama"},
            kararTarihi="2024-03-14T21:00:00.000+00:00",
            birimAdi="Ankara 1. Asliye Hukuk Mahkemesi",
            esasNo="2023/77",
            kararNo="2024/101",
        ),
    ]


def _yargitay_satirlari() -> list[dict[str, Any]]:
    def k(aciklama: str, **alanlar: Any) -> dict[str, Any]:
        oge = {"id": "5f0c7a3e-2b4d-4c1e-9a6f-0d8e1b2c3a4f", "kararTarihi": "2026-11-12", **alanlar}
        return _satir(aciklama, "yargitay", yargitay._kunye(oge, [], None))

    taban = {"dosyaYil": 2026, "dosyaSira": 6327, "kararYil": 2026, "kararSira": 10989}
    return [
        k("daire", daireAdi="9. Hukuk Dairesi", **taban),
        k("kapatılan daire (adaptör öneki atar)", daireAdi="(Kapatılan) 11. Hukuk Dairesi", **taban),
        k("hukuk genel kurulu", daireAdi="Hukuk Genel Kurulu", **taban),
        k("alt mahkeme künyesi", daireAdi="9. Hukuk Dairesi", mahkemeAdi="İzmir 5. Asliye Hukuk Mahkemesi", mahkemeTuru="YERELHUKUK", **taban),
        k("ayrışık (NFD) daire adı (adaptör NFC'ye çevirir)", daireAdi="Ha\u0302kimler ve Savcılar Kurulu", **taban),
        # --- tr_uri null olması gerekenler
        k("daire adı yok", **taban),
        k("karar sırası yok", daireAdi="9. Hukuk Dairesi", dosyaYil=2026, dosyaSira=6327, kararYil=2026),
        k("karar yılı yok", daireAdi="9. Hukuk Dairesi", dosyaYil=2026, dosyaSira=6327, kararSira=10989),
        k("esas yılı iki haneli", daireAdi="9. Hukuk Dairesi", dosyaYil=26, dosyaSira=6327, kararYil=2026, kararSira=1),
        k("karar yılı beş haneli", daireAdi="9. Hukuk Dairesi", dosyaYil=2026, dosyaSira=6327, kararYil=20265, kararSira=1),
        k("daire adı yalnız önek", daireAdi="(Kapatılan)", **taban),
    ]


def _aym_satirlari() -> list[dict[str, Any]]:
    def k(aciklama: str, tip: str, **alanlar: Any) -> dict[str, Any]:
        oge = {"id": "3f2b9c1e-7d4a-4e8b-9c0d-5a6b7c8d9e0f", "kararTarihi": "2025-02-01", "kararVerenBirim": "Genel Kurul", **alanlar}
        return _satir(aciklama, "aym", aym._kunye(oge, tip, []))

    return [
        k("norm denetimi", aym.NORM, esasNo="2020/45", kararNo="2021/9"),
        k("norm denetimi (kısa çizgi)", aym.NORM, esasNo="2020-45", kararNo="2021-9"),
        k("bireysel başvuru", aym.BIREYSEL, basvuruNo="2019/12345"),
        k("bireysel başvuru (kısa çizgi ve boşluk)", aym.BIREYSEL, basvuruNo="2019 - 12345"),
        # --- tr_uri null olması gerekenler
        k("norm: esas numarası biçimsiz", aym.NORM, esasNo="45", kararNo="2021/9"),
        k("bireysel: başvuru numarası biçimsiz", aym.BIREYSEL, basvuruNo="ABC-123"),
        k("bireysel: iki haneli yıl", aym.BIREYSEL, basvuruNo="19/12345"),
    ]


def _bedesten_mevzuat_satirlari() -> list[dict[str, Any]]:
    def k(aciklama: str, **alanlar: Any) -> dict[str, Any]:
        oge = {"mevzuatId": "104383", "mevzuatAdi": "Kişisel Verilerin Korunması Kanunu", "mevzuatTertip": "5", **alanlar}
        return _satir(aciklama, "bedesten_mevzuat", bedesten_mevzuat._mevzuat_kunyesi(oge, []))

    return [
        k("kanun", mevzuatNo="6698", mevzuatTur="KANUN"),
        k("kanun (Kanun yazımı)", mevzuatNo="6698", mevzuatTur="Kanun"),
        k("kanun (tür kodu metin)", mevzuatNo="6698", mevzuatTur="1"),
        k("kanun (tür kodu tamsayı)", mevzuatNo="6698", mevzuatTur=1),
        k("kanun numarası baştaki sıfırla (künye normalleşir)", mevzuatNo="06698", mevzuatTur="KANUN"),
        k("kanun numarası tamsayı", mevzuatNo=5237, mevzuatTur="KANUN"),
        # F5: mülga mevzuat `tr://mulga/<no>` taşır; tertip adrese girmez (818'in tertibi 3)
        k("mülga kanun (tertip 3)", mevzuatNo=818, mevzuatTur="MULGA", mevzuatTertip=3),
        k("mülga kanun (tertip yok)", mevzuatNo="4077", mevzuatTur="MULGA", mevzuatTertip=None),
        k("mülga kanun numarası baştaki sıfırla (künye normalleşir)", mevzuatNo="0818", mevzuatTur="MULGA"),
        k("mülga kanun (tür kodu tamsayı)", mevzuatNo=818, mevzuatTur=5, mevzuatTertip=3),
        k("mülga kanun hükmünde kararname", mevzuatNo=551, mevzuatTur="MULGA_KHK"),
        k("mülga Cumhurbaşkanlığı kararnamesi", mevzuatNo=138, mevzuatTur="MULGA_CBK"),
        # --- tr_uri null olması gerekenler
        k("yönetmelik", mevzuatNo="12345", mevzuatTur="YONETMELIK"),
        k("kanun hükmünde kararname", mevzuatNo="375", mevzuatTur="KHK"),
        k("tür yok", mevzuatNo="6698"),
        k("mülga ama numara rakam dizisi değil", mevzuatNo="818/A", mevzuatTur="MULGA"),
        k("kanun ama numara rakam dizisi değil", mevzuatNo="6698/A", mevzuatTur="KANUN"),
        k("kanun ama numara yalnız sıfır", mevzuatNo="0", mevzuatTur="KANUN"),
        k("kanun ama numara yalnız sıfırlar", mevzuatNo="000", mevzuatTur="KANUN"),
    ]


def _mevzuat_gov_satirlari() -> list[dict[str, Any]]:
    def k(aciklama: str, tur: int, **alanlar: Any) -> dict[str, Any]:
        oge = {"mevAdi": "Kişisel Verilerin Korunması Kanunu", "mevzuatTertip": "5", **alanlar}
        return _satir(aciklama, "mevzuat_gov", mevzuat_gov._kunye(oge, tur, []))

    return [
        k("kanun (tür alanı yok: istek kodu yazılır)", 1, mevzuatNo="6698"),
        k("kanun (tür alanı sayısal)", 1, mevzuatNo="6698", mevzuatTur=1),
        k("kanun (tür alanı metin)", 1, mevzuatNo="6698", mevzuatTur="Kanun"),
        k("kanun numarası baştaki sıfırla", 1, mevzuatNo="05237"),
        k("mülga mevzuat (tür kodu 5, tertip 3)", 5, mevzuatNo="818", mevzuatTertip="3"),
        # --- tr_uri null olması gerekenler
        k("kanun hükmünde kararname (tür kodu 2)", 2, mevzuatNo="375"),
        k("cumhurbaşkanlığı kararnamesi (tür kodu 4)", 4, mevzuatNo="1"),
    ]


def _resmi_gazete_satirlari() -> list[dict[str, Any]]:
    def k(aciklama: str, gun: date, dosya: str, hedef_mukerrer: int | None = None) -> list[dict[str, Any]]:
        href = f"https://www.resmigazete.gov.tr/eskiler/{gun:%Y}/{gun:%m}/{dosya}"
        kalemler, _ = resmi_gazete._kalemleri_ayikla([(href, "Başlık")], gun, hedef_mukerrer)
        assert len(kalemler) == 1, aciklama
        return [_satir(aciklama, "resmi_gazete", kalemler[0])]

    return [
        *k("normal sayı kalemi", date(2026, 12, 18), "20261218-3.htm"),
        *k("pdf kalemi (sıra 0)", date(2026, 12, 18), "20261218.pdf"),
        *k("mükerrer sayı kalemi", date(2023, 5, 8), "20230508M1-1.htm", 1),
        *k("ikinci mükerrer sayı kalemi", date(2023, 5, 8), "20230508M2-17.htm", 2),
        *k("ay ve gün tek haneli", date(2026, 1, 2), "20260102-1.htm"),
    ]


def uret() -> dict[str, Any]:
    """Dosyanın tam içeriği (sıralı, belirli)."""
    satirlar = [
        *_bedesten_satirlari(),
        *_yargitay_satirlari(),
        *_aym_satirlari(),
        *_bedesten_mevzuat_satirlari(),
        *_mevzuat_gov_satirlari(),
        *_resmi_gazete_satirlari(),
    ]
    return {"aciklama": ACIKLAMA, "satirlar": satirlar}


def _dosya_metni(icerik: dict[str, Any]) -> str:
    return json.dumps(icerik, ensure_ascii=False, indent=2) + "\n"


# --- testler -------------------------------------------------------------------------------------


def test_kunyeler_dosyasi_python_ciktisiyla_eslesir():
    """Dosya, güncel adaptör kodunun çıktısıdır (kaymaz). Eşleşmiyorsa: `uv run python tests/test_kunyeler_ortak.py`."""
    assert DOSYA.is_file(), "contract/fixtures/tr-uri/kunyeler.json yok: uv run python tests/test_kunyeler_ortak.py"
    assert json.loads(DOSYA.read_text(encoding="utf-8")) == uret()


def test_kunyeler_hem_dolu_hem_null_tr_uri_satirlari_icerir():
    satirlar = uret()["satirlar"]
    assert len(satirlar) >= 60
    dolu = [s for s in satirlar if s["sonuc"]["tr_uri"] is not None]
    bos = [s for s in satirlar if s["sonuc"]["tr_uri"] is None]
    assert len(dolu) >= 30 and len(bos) >= 20
    assert {s["adaptor"] for s in satirlar} == {"bedesten", "yargitay", "aym", "bedesten_mevzuat", "mevzuat_gov", "resmi_gazete"}
    assert {s["sonuc"]["tip"] for s in satirlar} == {"karar", "mevzuat", "rg"}


if __name__ == "__main__":
    DOSYA.write_text(_dosya_metni(uret()), encoding="utf-8", newline="\n")
    print(f"yazıldı: {DOSYA}")
