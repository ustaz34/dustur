"""Yalnız kapının ürettiği uyarılar: `kanarya_yok` ve `kanarya_eski` (`kaynak_saglik`, Task 17 düzeltme turu), `sorgu_dar_olabilir` (`karar_ara`, şerit A),
`sorgu_genisletildi` (`kurum_karari_ara`, Rekabet Kurulu: tam ifade bulunamadı, tırnaksız arandı).

Kaynak sağlığı kanıtsız (aktif kaynağın son kanaryası yok ya da 36 saatten eski); bütün sözcükler zorunlu tutulduğu için canlı arama 0 dönmüş olabilir. TR işçisi onları üretmez, ama
uyarı kayıt yerleri (Python `BILINEN_UYARILAR`, JSON Schema `Uyarilar.examples`, kapıdaki `BILINEN_UYARILAR`) tek sözleşmedir ve üçü de aynı kümeyi taşır.
Birebir eşitlik testleri (`test_zarf_sozlesme.py`, `zarf-sozlesme.test.ts`) var olan kayıtlar için zaten koşar; bu test kodların KAYITLI olduğunu sabitler.
"""

import json
import re
from pathlib import Path

import pytest

from hukuk_tr.zarf import BILINEN_UYARILAR

KOK = Path(__file__).resolve().parents[2]
SEMA = KOK / "contract" / "schemas" / "zarf.schema.json"
GATEWAY_TIPLER = KOK / "gateway" / "src" / "tipler.ts"
KODLAR = ("kanarya_yok", "kanarya_eski", "sorgu_dar_olabilir", "sorgu_genisletildi")


@pytest.mark.parametrize("kod", KODLAR)
def test_python_kaydinda(kod):
    assert kod in BILINEN_UYARILAR


@pytest.mark.parametrize("kod", KODLAR)
def test_json_schema_ornegi_icinde(kod):
    sema = json.loads(SEMA.read_text(encoding="utf-8"))
    assert kod in sema["$defs"]["Uyarilar"]["examples"][0]


@pytest.mark.parametrize("kod", KODLAR)
def test_kapi_kaydinda(kod):
    kaynak = GATEWAY_TIPLER.read_text(encoding="utf-8")
    blok = re.search(r"export const BILINEN_UYARILAR = \[(.*?)\] as const;", kaynak, re.S)
    assert blok is not None and f'"{kod}"' in blok.group(1)
