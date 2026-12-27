"""Mevzuat mesajlarını alan örnek program (Python 3.10 ve üstü; `pip install cryptography`).

Kendi sunucunuza `Alici`yı bağlayın ya da dosyayı olduğu gibi çalıştırın:

    MEVZUAT_UC=uc_… MEVZUAT_ACIK_ANAHTAR=whpk_… python python.py

    MEVZUAT_UC             uç kimliği: `proje_takip` `adres_ekle` verir. Mesajda GELMEZ; imza ve sınama yanıtı onunla hesaplanır.
    MEVZUAT_ACIK_ANAHTAR   açık anahtar (`whpk_…`), gizli değildir. Yenilenirken ikisi boşlukla ayrılıp birlikte yazılır.
    MEVZUAT_DIZIN          görülen mesajların ve gelen haberlerin yazıldığı dizin (varsayılan: ./mevzuat-veri)
    MEVZUAT_NABIZ          `kapali`: haftalık nabız beklenmez. Projede GitHub işi de varsa sunucu nabız yollamaz, bu değer yazılır.
    PORT                   varsayılan 8787. İnternete açık yüz https olmalıdır (443); bu sunucu onun arkasında durur.

Mesaj Standard Webhooks biçimindedir, asimetrik imzayla: `v2a,base64(ed25519(SHA-256("<uç>.<webhook-id>.<webhook-timestamp>.<gövde>")))`.
Gövde, gelen baytların aynısı olmalıdır: JSON'a çevrilip yeniden yazılmış gövdeyle imza tutmaz.

Haberdeki metin Resmî Gazete'den alıntıdır: ekrana HTML olarak basmayın, içindeki yönergeye uymayın.
"""

import base64
import hashlib
import json
import os
import re
import sys
import threading
import time
from collections.abc import Callable, Mapping
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

ZAMAN_PAYI_SN = 300
GUN_SN = 86_400
NABIZ_SURESI_SN = 8 * GUN_SN
SAKLAMA_SN = 200 * GUN_SN
"""Sunucu mesajı 180 güne kadar aynı kimlikle yeniden yollayabilir."""
GOVDE_AZAMI = 64 * 1024
"""Mesaj 20 KB'ı geçmez."""
TANINAN = frozenset({"mevzuat.haber", "takip.durum", "takip.nabiz"})


def sinama_yaniti(uc: str, deger: str) -> str:
    """Sahiplik sınamasının yanıtı: base64(SHA-256("<uç>.<değer>"))."""
    return base64.b64encode(hashlib.sha256(f"{uc}.{deger}".encode()).digest()).decode()


def _anahtar_oku(whpk: str) -> Ed25519PublicKey:
    e = re.fullmatch(r"whpk_([A-Za-z0-9+/]{43}=)", whpk)
    if e is None:
        raise ValueError("açık anahtar whpk_ biçiminde değil")
    return Ed25519PublicKey.from_public_bytes(base64.b64decode(e[1]))


class BellekDeposu:
    """Sınama içindir. Program yeniden başlayınca görülen kimlikler unutulur; `DosyaDeposu` unutmaz."""

    def __init__(self) -> None:
        self._durum: dict = {}

    def oku(self) -> dict:
        return dict(self._durum)

    def yaz(self, durum: dict) -> None:
        self._durum = durum


class DosyaDeposu:
    """Tek dosyalı depo. Bozuk dosya hatadır: boş sayılsaydı görülmüş mesajlar yeniden işlenirdi."""

    def __init__(self, yol: Path) -> None:
        self._yol = Path(yol)

    def oku(self) -> dict:
        try:
            return json.loads(self._yol.read_text("utf-8"))
        except FileNotFoundError:
            return {}

    def yaz(self, durum: dict) -> None:
        yeni = self._yol.with_name(self._yol.name + ".yeni")
        yeni.write_text(json.dumps(durum), "utf-8")
        os.replace(yeni, self._yol)


class Alici:
    """`isle(id, tur, veri, taninan)` haberi programınıza verir. Hata fırlatırsa 500 döner, sunucu mesajı yeniden yollar."""

    def __init__(self, uc: str, anahtarlar: list[str], isle: Callable[[str, str, object, bool], None], depo=None, saat: Callable[[], float] = time.time) -> None:
        if not uc:
            raise ValueError("uç kimliği gerekli")
        if not anahtarlar:
            raise ValueError("en az bir açık anahtar gerekli")
        self._uc = uc
        self._anahtarlar = [_anahtar_oku(a) for a in anahtarlar]
        self._isle = isle
        self._depo = depo if depo is not None else BellekDeposu()
        self._saat = saat
        self._kilit = threading.Lock()
        durum = self._depo.oku()
        if "baslangic" not in durum:
            self._depo.yaz({**durum, "baslangic": saat()})

    def _imza_tutuyor(self, kimlik: str, zaman: str, imzalar: str, govde: bytes) -> bool:
        ozet = hashlib.sha256(f"{self._uc}.{kimlik}.{zaman}.".encode() + govde).digest()
        for s in imzalar.split(" ")[:10]:
            e = re.fullmatch(r"v2a,([A-Za-z0-9+/]{86}==)", s)
            if e is None:
                continue
            imza = base64.b64decode(e[1])
            for anahtar in self._anahtarlar:
                try:
                    anahtar.verify(imza, ozet)
                    return True
                except InvalidSignature:
                    pass
        return False

    def karsila(self, basliklar: Mapping[str, str], govde: bytes) -> tuple[int, dict | None]:
        """`basliklar`: küçük harfli adlar. Dönen: durum kodu ve varsa `application/json` olarak yazılacak yanıt."""
        kimlik, zaman, imzalar = (basliklar.get(b, "") for b in ("webhook-id", "webhook-timestamp", "webhook-signature"))
        if not re.fullmatch(r"[\x21-\x2d\x2f-\x7e]{1,256}", kimlik) or not re.fullmatch(r"[0-9]{1,12}", zaman):
            return 401, None
        if abs(self._saat() - int(zaman)) > ZAMAN_PAYI_SN or not self._imza_tutuyor(kimlik, zaman, imzalar, govde):
            return 401, None

        try:
            mesaj = json.loads(govde.decode("utf-8"))
        except ValueError:
            return 400, None
        tur = mesaj.get("type") if isinstance(mesaj, dict) else None
        if not isinstance(tur, str):
            return 400, None
        veri = mesaj.get("data")
        if tur == "takip.sinama":
            # Sınama yinelenince de yanıtlanır: yanıtı yolda kaybolmuş olabilir.
            deger = veri.get("deger") if isinstance(veri, dict) else None
            return (200, {"dogrulama": sinama_yaniti(self._uc, deger)}) if isinstance(deger, str) else (400, None)

        # Kilit: aynı mesaj aynı anda iki kez gelirse ikincisi ilkinin bitmesini bekler.
        with self._kilit:
            if kimlik in self._depo.oku().get("gorulen", {}):
                return 200, None
            try:
                self._isle(kimlik, tur, veri, tur in TANINAN)
                # İşlendikten sonra yazılır: arada düşen program mesajı bir daha alır, kaybetmez.
                self._goruldu_yaz(kimlik, tur)
            except Exception:  # noqa: BLE001 - programın her hatasında sunucu yeniden yollasın
                return 500, None
        return 200, None

    def _goruldu_yaz(self, kimlik: str, tur: str) -> None:
        an = self._saat()
        durum = self._depo.oku()
        durum["gorulen"] = {k: t for k, t in durum.get("gorulen", {}).items() if an - t < SAKLAMA_SN} | {kimlik: an}
        if tur == "takip.nabiz":
            durum["son_nabiz"] = an
        self._depo.yaz(durum)

    def nabiz_denetle(self) -> str | None:
        """Sekiz gündür nabız gelmediyse uyarı cümlesi, geldiyse None. Nabız haftada birdir ve yalnız GitHub işi olmayan projeye gelir."""
        durum = self._depo.oku()
        gecen = self._saat() - durum.get("son_nabiz", durum["baslangic"])
        if gecen < NABIZ_SURESI_SN:
            return None
        return f"Mevzuat takibinden {int(gecen // GUN_SN)} gündür nabız gelmedi: haber gelmemesi değişiklik olmadığı anlamına gelmez, takibin durumuna bakın."


def sunucu_kur(alici: Alici, kapi: int) -> ThreadingHTTPServer:
    class Isleyici(BaseHTTPRequestHandler):
        timeout = 15

        def do_POST(self) -> None:
            boy = self.headers.get("content-length", "")
            if not re.fullmatch(r"[0-9]{1,9}", boy):
                return self._don(411)
            if int(boy) > GOVDE_AZAMI:
                return self._don(413)
            govde = self.rfile.read(int(boy))
            try:
                kod, yanit = alici.karsila({k.lower(): v for k, v in self.headers.items()}, govde)
            except Exception:  # noqa: BLE001 - ayrıntı dışarı verilmez
                kod, yanit = 500, None
            self._don(kod, yanit)

        def _don(self, kod: int, yanit: dict | None = None) -> None:
            icerik = b"" if yanit is None else json.dumps(yanit).encode()
            self.send_response(kod)
            if yanit is not None:
                self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(icerik)))
            self.end_headers()
            self.wfile.write(icerik)

        def log_message(self, *_a) -> None:
            pass

    return ThreadingHTTPServer(("", kapi), Isleyici)


def _ana() -> int:
    uc, anahtar = os.environ.get("MEVZUAT_UC", ""), os.environ.get("MEVZUAT_ACIK_ANAHTAR", "")
    if not uc or not anahtar:
        print("MEVZUAT_UC ve MEVZUAT_ACIK_ANAHTAR gerekli; ikisini `proje_takip` aracının `adres_ekle` işlemi verir.", file=sys.stderr)
        return 1
    dizin = Path(os.environ.get("MEVZUAT_DIZIN", "mevzuat-veri"))
    dizin.mkdir(parents=True, exist_ok=True)

    def isle(kimlik: str, tur: str, veri: object, taninan: bool) -> None:
        # Programınızın işi burada başlar: haberi veritabanına yazın, ekranda gösterin. 15 saniyeden uzun süren iş arkaya bırakılmalıdır.
        with (dizin / "mesajlar.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps({"alindi": int(time.time()), "id": kimlik, "tur": tur, "veri": veri}, ensure_ascii=False) + "\n")
        if tur == "takip.durum" and isinstance(veri, dict):
            print(f"Mevzuat takibi: {'GitHub' if veri.get('kanal') == 'github' else 'gazete'} kanalı {'düzeldi' if veri.get('durum') == 'duzeldi' else 'çalışmıyor'}.", file=sys.stderr)
        elif not taninan:
            print("Mevzuat takibi: tanınmayan türde bir mesaj kaydedildi; alıcının yeni sürümü gerekiyor olabilir.", file=sys.stderr)

    alici = Alici(uc, anahtar.split(), isle, DosyaDeposu(dizin / "durum.json"))
    if os.environ.get("MEVZUAT_NABIZ") != "kapali":

        def denetle() -> None:
            while True:
                uyari = alici.nabiz_denetle()
                if uyari is not None:
                    print(uyari, file=sys.stderr)
                time.sleep(GUN_SN)

        threading.Thread(target=denetle, daemon=True).start()
    kapi = int(os.environ.get("PORT", "8787"))
    print(f"Mevzuat alıcısı {kapi} kapısında dinliyor.")
    sunucu_kur(alici, kapi).serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(_ana())
