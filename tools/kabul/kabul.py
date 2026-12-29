"""Aşama 1 kabul betiği (Task 18, Step 1): K1–K7. Cloudflare-only mimariye uyarlandı (TR işçisi emekli; son inceleme 4/5 M-11 ve 5/5 I-5).

Kurulu kapıya (Cloudflare Worker, MCP Streamable HTTP) bir MCP istemcisi olarak bağlanır ve kabul maddelerini sınar:

    python tools/kabul/kabul.py --mcp-url https://<kapı>/mcp [--tail-dosyasi <yol>] [--cikti <md yolu>]
    # token YALNIZ ortam değişkeninden okunur: HUKUK_MCP_TOKEN (komut satırı bayrağı yoktur: kabuk geçmişine girerdi)

    K1  tools/list, contract/araclar.json ile birebir aynı (ad + inputSchema).
    K2  AKTİF kaynaklarda (bedesten, aym, kvkk, resmi_gazete, mevzuat_gov, etkinse uyusmazlik ve `kurum_karari_ara`nın öbür on iki kurumu) gerçek sorgu künye + resmî link döndürür; kapının arşivinden gelen künye (`kaynak_kolu: arsiv_*`) kanıt sayılmaz.
        mevzuat_gov yalnız yedektir: Bedesten sonuç verdiyse sorulmaz ve DOGRULANMADI olur (GECTI sayılmaz); sorulup yanıt vermezse KALDI'dır.
        Vakası `aktif=False` olan kaynak (bugün yok) etkinleştirilene kadar DOGRULANMADI olur; bunu kapının kendisi söylemelidir
        (`kaynak_aktif_degil` satırı ya da `kapsam_disi` notu), söylemezse künyesizlik KALDI'dır.
        Bu on iki kurum ve uyusmazlik depodaki manifestte `aktif` değilse sorulmaz: satır atlanır, bunu söyler ve DOGRULANMADI olur.
        KAPALI kaynaklar (yargitay: kararlar Bedesten'den gelir) sorgulanmaz.
        Zarf `filtre_yok_sayildi` taşıyorsa (site sorguyu uygulamamış olabilir) künye kanıt sayılmaz: DOGRULANMADI.
        Ayrıca sözle arayan üç kaynağa (etkinse uyusmazlik, rtuk, tbb) hiçbir kararda geçmeyen bir söz sorulur: 0 sonuç ya da `filtre_yok_sayildi` GECTI, uyarısız sonuç
        KALDI'dır (site aramayı yok sayıp listesini veriyordur, kapı da bunu söylemiyordur). Yoklama kapıya en çok üç çağrı, kaynaklara en çok beş istektir.
        Son olarak rtuk ve tbb'ye birer çok sözcüklü konu sorulur: ilk kararın künyesi konuyu yan yana taşıyorsa GECTI, taşımıyorsa ELLE (site sözcüklerin hepsini aramıyor olabilir,
        Rekabet Kurulu'nda öyleydi; kararın kimliği yazılır, metnine bakılır), kaynak yanıt vermediyse KALDI. Bu da kapıya en çok iki çağrı, kaynaklara en çok üç istektir.
    K3  Kapalı kaynakların hata yolu CANLIDA: `kurum_karari_ara` (gib, kik, seddk) → kaynak_erisilemedi + doğru sebep + kapsam_notu kaynak_kapali; asla sonuc_yok.
        Kaynak ARIZASINI (tls, 429, captcha, dns) canlıda üretmek mümkün değildir (arıza simüle eden TR işçisi ve BOZMA emekli; gerçek kaynağı bozmak ya da
        engellenmek istenmez): bu vakalar DOGRULANMADI olarak raporlanır, kapıda vitest ile sınanır.
    K4  CI'daki K4 taraması (TLS doğrulamasını kapatan desenler) 0 eşleşme verir.
    K5  20 eşzamanlı Bedesten sorgusu; `wrangler tail` çıktısında kova bedesten gönderimleri (bekçi) arasında ≥ 3,5 sn ve manifestteki jeton sınırı (`hiz.jeton`) aşılmamış
        (kova dosyadaki ilk jetonlu gönderimden başlayarak benzetilir: K5'ten önceki gönderimler de harcar).
        Beklenen dağılım: en çok kapasite + 45 sn'de dolan jeton kadar başarı, gerisi hemen hiz_siniri/jeton_yok; başarı `kaynaklar_durumu`ndaki bedesten satırından
        sayılır (arşivin yanıtı sayılmaz). Pencerede kovanın devresi açıldıysa (`devre_acildi`) GECTI olmaz. --tail-dosyasi yoksa DOGRULANMADI.
        `wrangler tail` satır düşürebilir: beklenen satırların en az %80'i (en az 5) varsa ve eksikler gözlenen aralıklara iki kuralı da bozmadan sığıyorsa GECTI, değilse DOGRULANMADI.
    K6  (elle) kapıya bağlanan ajan uçtan uca: yalnız talimat yazdırılır (ELLE).
    K7  sonuç beklenmeyen bir sorgunun metni (nonce) `wrangler tail` çıktısına sızmaz. Sorgu `karar_ara`nın bütün aktif kaynaklarına (bedesten, aym, etkinse uyusmazlik ve hudoc) gider; biri bile
        kapıda kaldıysa DOGRULANMADI, --tail-dosyasi yoksa DOGRULANMADI. K5'ten ÖNCE koşar: K5'in 20 sorgusu kova devresini açtırabilir, açık devrede sorgu kaynağa hiç gitmez.
        Rapor sırası K1…K7'dir.

K2 sorgusu hiz_siniri alırsa, K7 sorgusu hız sınırı yüzünden aktif bir kaynağa gitmediyse bir kez 60 sn beklenip yinelenir; ikinci yanıt kesindir.

Her madde GECTI / KALDI / ELLE / DOGRULANMADI sonucu ve kanıtla (istek ve yanıt özeti: araç adı, durum, sebep, sayılar, link host'ları) raporlanır.
DOGRULANMADI: bu mimaride bugün kanıt yok ya da üretilemiyor; kapı için kanıt SAYILMAZ (çıkış kodu 2). Sorgu metni rapora ve günlüğe YAZILMAZ (K7'nin nonce'ı dahil:
yalnız eşleşme sayısı yazılır).

Çıkış kodu: 0 = hepsi GECTI; 1 = en az bir KALDI var; 2 = KALDI yok ama en az bir ELLE ya da DOGRULANMADI var (Aşama 1 elle/kanıtla tamamlanana kadar
kapanmaz); 64 = kullanım/yapılandırma hatası (token yok, geçersiz adres ya da bayrak). `--isci-gunlugu` ve `--k3` emekli bayraklardır: kabul edilir, yok sayılır.

Güvenlik kuralları:
- Token raporda, günlükte ve hata iletilerinde asla yer almaz. Token yalnız HUKUK_MCP_TOKEN ortam değişkeninden okunur;
  `--token` bayrağı yoktur (verilirse değeri yazdırılmadan reddedilir).
- Rapor kapının ana makine adını varsayılan olarak yazmaz ("<kapı>"); gerçek ad yalnız `--host-yaz` ile yazılır.
- TLS doğrulaması her zaman AÇIKTIR (varsayılan bağlam; doğrulamayı kapatan hiçbir ayar yoktur). Düz http yalnız loopback
  (127.0.0.1, ::1, localhost) için kabul edilir: token açık metin gitmesin. Yönlendirmeler izlenmez (Authorization başka
  adrese gitmesin).
- Betik yalnızca `--mcp-url` ile verilen kapıya bağlanır; kaynak sitelere (Bedesten, AYM, KVKK, mevzuat.gov.tr …) doğrudan
  hiçbir istek atmaz. Kaynaklara giden istekleri kapı atar (nazik istemci kuralları orada uygulanır).

Yalnız standart kütüphane (urllib, json, concurrent.futures, argparse, secrets, re); Windows ve Linux'ta çalışır.
"""


import argparse
import concurrent.futures
import datetime as dt
import http.client
import itertools
import json
import os
import re
import secrets
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

SURUM = "0.9.0"
GECTI, KALDI, ELLE, DOGRULANMADI = "GECTI", "KALDI", "ELLE", "DOGRULANMADI"
TOKEN_ORTAMI = "HUKUK_MCP_TOKEN"
PROTOKOL_SURUMU = "2025-03-26"
ZAMAN_ASIMI_VARSAYILAN = 90.0
GUNLUK_BEKLEME_VARSAYILAN = 10.0  # `wrangler tail` teslimatı gecikebilir: günlükleri okumadan önce beklenecek saniye (--gunluk-bekleme)
KAPI_YER_TUTUCUSU = "<kapı>"
CIKIS_GECTI, CIKIS_KALDI, CIKIS_ELLE, CIKIS_KULLANIM = 0, 1, 2, 64  # ELLE ve DOGRULANMADI aynı çıkış kodunu (2) paylaşır
YANIT_AZAMI_BAYT = 20 * 1024 * 1024
TZ03 = dt.timezone(dt.timedelta(hours=3))  # Türkiye kalıcı olarak UTC+3 (tzdata gerektirmez)

DEPO_KOKU = Path(__file__).resolve().parents[2]


def _simdi() -> dt.datetime:
    return dt.datetime.now(TZ03)


# --- sonuç tipleri ----------------------------------------------------------------------------------------------------------


@dataclass
class AltSonuc:
    ad: str
    sonuc: str
    kanit: list[str] = field(default_factory=list)


@dataclass
class KSonuc:
    kod: str
    baslik: str
    sonuc: str
    ozet: str
    kanit: list[str] = field(default_factory=list)
    alt: list[AltSonuc] = field(default_factory=list)


BASLIKLAR = {
    "K1": "Araç sözleşmesi (tools/list ≡ contract/araclar.json)",
    "K2": "Aktif kaynaklarda gerçek sorgu: künye + resmî link",
    "K3": "Kapalı kaynakların hata yolu: kaynak_erisilemedi + doğru sebep (asla sonuc_yok)",
    "K4": "TLS doğrulaması hiçbir yerde kapatılmaz (CI taraması)",
    "K5": "Hız: 20 eşzamanlı Bedesten sorgusu, kapı bekçisi gönderimleri arası ≥ 3,5 sn ve jeton sınırı içinde",
    "K6": "Bağlanan ajan uçtan uca (elle)",
    "K7": "Sorgu metni kapı günlüğüne sızmaz (nonce)",
}


def _toplu_sonuc(alt: list[AltSonuc]) -> str:
    """Öncelik: KALDI > ELLE > DOGRULANMADI > GECTI (kanıtsız bir alt sonuç 'hepsi geçti' demeyi engeller)."""
    for sonuc in (KALDI, ELLE, DOGRULANMADI):
        if any(a.sonuc == sonuc for a in alt):
            return sonuc
    return GECTI


# --- JSON karşılaştırma -----------------------------------------------------------------------------------------------------


def _sayi_mi(x: object) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def ilk_fark(a: object, b: object, yol: str = "") -> str | None:
    """İki JSON değeri arasındaki İLK farkın yolunu döner (eşitse `None`). Yol yalnız anahtar adlarıdır, değer içermez.

    Nesne anahtar sırası önemsizdir; dizi sırası önemlidir; bool ile sayı farklı sayılır (True != 1).
    """
    if isinstance(a, dict) and isinstance(b, dict):
        for anahtar in sorted(set(a) | set(b)):
            alt = f"{yol}.{anahtar}" if yol else str(anahtar)
            if anahtar not in a or anahtar not in b:
                return alt
            fark = ilk_fark(a[anahtar], b[anahtar], alt)
            if fark is not None:
                return fark
        return None
    if isinstance(a, list) and isinstance(b, list):
        for i in range(min(len(a), len(b))):
            fark = ilk_fark(a[i], b[i], f"{yol}[{i}]")
            if fark is not None:
                return fark
        return None if len(a) == len(b) else f"{yol}[{min(len(a), len(b))}]"
    if _sayi_mi(a) and _sayi_mi(b):
        return None if a == b else yol
    if type(a) is type(b) and a == b:
        return None
    return yol


def derin_esit(a: object, b: object) -> bool:
    return ilk_fark(a, b) is None


# --- MCP istemcisi (Streamable HTTP, JSON-RPC) ------------------------------------------------------------------------------


class MCPHatasi(Exception):
    """Kapıyla iletişim hatası. İleti güvenlidir: token, gövde ve sorgu metni içermez."""


@dataclass
class AracSonucu:
    hata: bool  # MCP `isError`
    zarf: dict | None


class _YonlendirmeYok(urllib.request.HTTPRedirectHandler):
    """Yönlendirme izlenmez: `Authorization` başlığı başka bir adrese gitmesin."""

    def redirect_request(self, *_a, **_k):  # noqa: D401
        return None


def _yerel_mi(host: str | None) -> bool:
    return host in ("localhost", "127.0.0.1", "::1") or bool(host and host.endswith(".localhost"))


class MCPIstemci:
    def __init__(self, url: str, token: str, *, zaman_asimi: float = ZAMAN_ASIMI_VARSAYILAN) -> None:
        try:
            parca = urlsplit(url)
            port = parca.port
        except ValueError:
            raise MCPHatasi("--mcp-url geçerli bir http(s) adresi olmalı") from None
        if parca.scheme not in ("http", "https") or not parca.hostname:
            raise MCPHatasi("--mcp-url geçerli bir http(s) adresi olmalı")
        if parca.scheme == "http" and not _yerel_mi(parca.hostname):
            raise MCPHatasi("düz http yalnız loopback için kabul edilir; token açık metin gitmesin, https kullanın")
        self._url = url
        self._token = token
        self._zaman_asimi = zaman_asimi
        self._oturum: str | None = None
        self._surum: str | None = None
        self._sayac = 0
        self._kilit = threading.Lock()
        isleyiciler: list = [_YonlendirmeYok(), urllib.request.HTTPSHandler(context=ssl.create_default_context())]
        if _yerel_mi(parca.hostname):
            isleyiciler.append(urllib.request.ProxyHandler({}))  # yerel adres ortam vekilinden geçmesin
        self._acici = urllib.request.build_opener(*isleyiciler)
        self.kapi = f"{parca.scheme}://{parca.hostname}" + (f":{port}" if port else "")  # kimlik bilgisi/yol/sorgu yazılmaz

    # --- düşük düzey

    def _yeni_kimlik(self) -> int:
        with self._kilit:
            self._sayac += 1
            return self._sayac

    def _gizle(self, metin: str) -> str:
        return metin.replace(self._token, "***") if self._token else metin

    @staticmethod
    def _ag_hatasi(neden: object) -> str:
        if isinstance(neden, ssl.SSLCertVerificationError):
            return "TLS sertifika doğrulaması başarısız (doğrulama asla kapatılmaz)"
        if isinstance(neden, ssl.SSLError):
            return "TLS hatası"
        if isinstance(neden, TimeoutError):
            return "zaman aşımı"
        return f"bağlantı hatası ({type(neden).__name__})"

    def _basliklar(self, *, json_govde: bool) -> dict[str, str]:
        b = {"Accept": "application/json, text/event-stream", "Authorization": f"Bearer {self._token}", "User-Agent": f"kabul.py/{SURUM}"}
        if json_govde:
            b["Content-Type"] = "application/json"
        if self._oturum:
            b["Mcp-Session-Id"] = self._oturum
        if self._surum:
            b["MCP-Protocol-Version"] = self._surum
        return b

    def _ac(self, istek: urllib.request.Request):
        try:
            return self._acici.open(istek, timeout=self._zaman_asimi)
        except urllib.error.HTTPError as h:
            kod = h.code
            h.close()
            if kod == 401:
                raise MCPHatasi("HTTP 401: yetkisiz (token geçersiz ya da süresi dolmuş; MCP Inspector ile yeni token alın)") from None
            if kod == 403:
                raise MCPHatasi("HTTP 403: erişim reddedildi") from None
            if 300 <= kod < 400:
                raise MCPHatasi(f"HTTP {kod}: yönlendirme izlenmedi (Authorization başka adrese gönderilmez)") from None
            if kod == 404:
                raise MCPHatasi("HTTP 404: adres ya da oturum bulunamadı") from None
            raise MCPHatasi(f"HTTP {kod}") from None
        except urllib.error.URLError as h:
            raise MCPHatasi(self._gizle(self._ag_hatasi(h.reason))) from None
        except (OSError, ValueError) as h:
            raise MCPHatasi(self._gizle(self._ag_hatasi(h))) from None

    @staticmethod
    def _sse_oku(yanit, kimlik: int) -> dict:
        """SSE akışını satır satır okur; kimliği eşleşen JSON-RPC yanıtı gelince durur (akış açık kalsa da takılmaz)."""
        veri: list[str] = []
        toplam = 0

        def olay_coz() -> dict | None:
            if not veri:
                return None
            metin = "\n".join(veri)
            veri.clear()
            try:
                nesne = json.loads(metin)
            except ValueError:
                return None
            adaylar = nesne if isinstance(nesne, list) else [nesne]
            for aday in adaylar:
                if isinstance(aday, dict) and aday.get("id") == kimlik and ("result" in aday or "error" in aday):
                    return aday
            return None

        for ham in yanit:
            toplam += len(ham)
            if toplam > YANIT_AZAMI_BAYT:
                raise MCPHatasi("yanıt çok büyük")
            satir = ham.decode("utf-8", errors="replace").rstrip("\r\n")
            if satir == "":
                bulunan = olay_coz()
                if bulunan is not None:
                    return bulunan
            elif satir.startswith("data:"):
                veri.append(satir[5:].removeprefix(" "))
        bulunan = olay_coz()
        if bulunan is not None:
            return bulunan
        raise MCPHatasi("yanıt akışında beklenen JSON-RPC yanıtı yok")

    def _gonder(self, govde: dict, bekle_kimlik: int | None) -> tuple[dict | None, str | None]:
        veri = json.dumps(govde, ensure_ascii=False).encode("utf-8")
        istek = urllib.request.Request(self._url, data=veri, headers=self._basliklar(json_govde=True), method="POST")
        try:
            with self._ac(istek) as yanit:
                oturum = yanit.headers.get("Mcp-Session-Id")
                if bekle_kimlik is None:
                    yanit.read(1024)
                    return None, oturum
                if yanit.headers.get_content_type() == "text/event-stream":
                    return self._sse_oku(yanit, bekle_kimlik), oturum
                ham = yanit.read(YANIT_AZAMI_BAYT + 1)
        except MCPHatasi:
            raise
        except (OSError, http.client.HTTPException) as h:  # gövde okunurken zaman aşımı/kesinti: tek istek başarısız olur, koşu çökmez
            raise MCPHatasi(self._gizle(self._ag_hatasi(h))) from None
        if len(ham) > YANIT_AZAMI_BAYT:
            raise MCPHatasi("yanıt çok büyük")
        try:
            nesne = json.loads(ham.decode("utf-8"))
        except ValueError:
            raise MCPHatasi("yanıt JSON değil") from None
        adaylar = nesne if isinstance(nesne, list) else [nesne]
        for aday in adaylar:
            if isinstance(aday, dict) and aday.get("id") == bekle_kimlik:
                return aday, oturum
        raise MCPHatasi("yanıtta beklenen JSON-RPC kimliği yok")

    def _rpc(self, yontem: str, parametreler: dict | None = None) -> dict:
        kimlik = self._yeni_kimlik()
        govde: dict = {"jsonrpc": "2.0", "id": kimlik, "method": yontem}
        if parametreler is not None:
            govde["params"] = parametreler
        yanit, oturum = self._gonder(govde, kimlik)
        if yontem == "initialize" and oturum:
            self._oturum = oturum
        if yanit is None:
            raise MCPHatasi("boş yanıt")
        if "error" in yanit:
            hata = yanit["error"] if isinstance(yanit["error"], dict) else {}
            raise MCPHatasi(f"JSON-RPC hatası (kod {hata.get('code')})")
        sonuc = yanit.get("result")
        if not isinstance(sonuc, dict):
            raise MCPHatasi("JSON-RPC sonucu nesne değil")
        return sonuc

    # --- MCP işlemleri

    def baslat(self) -> None:
        sonuc = self._rpc("initialize", {"protocolVersion": PROTOKOL_SURUMU, "capabilities": {}, "clientInfo": {"name": "kabul.py", "version": SURUM}})
        surum = sonuc.get("protocolVersion")
        self._surum = surum if isinstance(surum, str) and surum else PROTOKOL_SURUMU
        self._gonder({"jsonrpc": "2.0", "method": "notifications/initialized"}, None)

    def araclari_listele(self) -> list[dict]:
        araclar: list[dict] = []
        imlec: str | None = None
        for _ in range(50):
            sonuc = self._rpc("tools/list", {"cursor": imlec} if imlec else {})
            sayfa = sonuc.get("tools")
            if not isinstance(sayfa, list):
                raise MCPHatasi("tools/list sonucunda tools dizisi yok")
            araclar.extend(t for t in sayfa if isinstance(t, dict))
            imlec = sonuc.get("nextCursor")
            if not imlec:
                return araclar
        raise MCPHatasi("tools/list sayfalaması bitmiyor")

    def arac_cagir(self, ad: str, girdi: dict) -> AracSonucu:
        sonuc = self._rpc("tools/call", {"name": ad, "arguments": girdi})
        if sonuc.get("isError"):
            return AracSonucu(True, None)
        zarf = sonuc.get("structuredContent")
        if not isinstance(zarf, dict):
            zarf = None
            for blok in sonuc.get("content") or []:
                if isinstance(blok, dict) and blok.get("type") == "text":
                    try:
                        aday = json.loads(blok.get("text", ""))
                    except ValueError:
                        continue
                    if isinstance(aday, dict):
                        zarf = aday
                        break
        return AracSonucu(False, zarf)

    def kapat(self) -> None:
        """Oturumu kapatmayı dener (en iyi çaba; hata yutulur)."""
        if not self._oturum:
            return
        try:
            istek = urllib.request.Request(self._url, headers=self._basliklar(json_govde=False), method="DELETE")
            with self._acici.open(istek, timeout=min(self._zaman_asimi, 10)):
                pass
        except Exception:  # noqa: BLE001  oturum zaten kapanmış olabilir
            pass
        self._oturum = None


# --- zarf özetleri (kanıt: araç adı, durum, sebep, sayılar, link host'ları; sorgu metni YOK) -------------------------------------

KUNYE_TIPLERI = ("karar", "mevzuat", "rg", "kurum_belgesi", "resmi_veri")
IP_ENGELI_SEBEPLERI = ("baglanti_kesildi", "insan_dogrulamasi", "hiz_siniri")


def _kunyeler(zarf: dict) -> list[dict]:
    return [s for s in zarf.get("sonuclar") or [] if isinstance(s, dict) and s.get("tip") in KUNYE_TIPLERI]


def _kaynaklar_durumu_metni(zarf: dict) -> str:
    parcalar = []
    for d in zarf.get("kaynaklar_durumu") or []:
        if not isinstance(d, dict):
            continue
        if d.get("durum") == "tamam":
            parcalar.append(f"{d.get('kaynak')}=tamam({d.get('toplam')})")
        else:
            parcalar.append(f"{d.get('kaynak')}={d.get('durum')}({d.get('sebep')})")
    return ", ".join(parcalar) if parcalar else "-"


def _kaynak_sebebi(zarf: dict, kaynak: str) -> str | None:
    for d in zarf.get("kaynaklar_durumu") or []:
        if isinstance(d, dict) and d.get("kaynak") == kaynak and d.get("durum") == "erisilemedi":
            return d.get("sebep")
    return zarf.get("sebep") if zarf.get("durum") == "kaynak_erisilemedi" else None


def _notlar(zarf: dict) -> list[str]:
    """`sorgu_yorumu.notlar` (yalnız dizgiler; alan yoksa ya da bozuksa boş)."""
    yorum = zarf.get("sorgu_yorumu")
    notlar = yorum.get("notlar") if isinstance(yorum, dict) else None
    return [n for n in notlar if isinstance(n, str)] if isinstance(notlar, list) else []


def _ayrintilar(zarf: dict, kaynak: str) -> set[str]:
    """Kapının `kaynak` için yazdığı hata ayrıntıları (`ayrinti.<kaynak>: <ayrıntı>` notları; gateway/src/zarf.ts)."""
    onek = f"ayrinti.{kaynak}: "
    return {n[len(onek) :] for n in _notlar(zarf) if n.startswith(onek)}


# Kova bekçisi sorguyu kendi hız sınırında geri çevirdi: istek kaynağa gitmedi, devre açılmadı (gateway/src/bekci.ts; testte kaynaktan doğrulanır).
KAPI_RETLERI = frozenset({"jeton_yok", "kuyruk_dolu"})


def _kapi_reddi(zarf: dict, kaynak: str) -> str | None:
    """Sorguyu kaynak değil kapının bekçisi geri çevirdiyse ayrıntısı (`KAPI_RETLERI`), yoksa `None`."""
    ayrintilar = _ayrintilar(zarf, kaynak)
    return min(ayrintilar) if ayrintilar and ayrintilar <= KAPI_RETLERI else None


HIZ_BEKLEME_SN = 60  # bekçinin reddettiği sorgunun önündeki işler en çok 45 sn sürer; bu sürede Bedesten kovasına en az iki jeton dolar


def _sorgula(istemci: MCPIstemci, arac: str, girdi: dict, hiza_takildi_mi: Callable[[dict], bool]) -> tuple[AracSonucu, dt.datetime, list[str]]:
    """Sorguyu atar; zarfı `hiza_takildi_mi` ise BİR kez `HIZ_BEKLEME_SN` bekleyip yineler. → (kesin yanıt, onun sorulduğu an, yinelemeyi anlatan kanıt)."""
    t0 = _simdi()
    sonuc = istemci.arac_cagir(arac, girdi)
    if sonuc.hata or sonuc.zarf is None or not hiza_takildi_mi(sonuc.zarf):
        return sonuc, t0, []
    time.sleep(HIZ_BEKLEME_SN)
    t0 = _simdi()
    return istemci.arac_cagir(arac, girdi), t0, [f"{arac}: ilk yanıt hiz_siniri; {HIZ_BEKLEME_SN} s beklendi, sorgu bir kez yinelendi (sonraki satırlar ikinci yanıttır)"]


# Kapının plana almadığı (manifestte aktif olmayan) kaynaklar: `kapsam_disi: <kaynak> (<durum>)[, <kaynak> (<durum>) …]: <açıklama>`
KAPSAM_DISI_ONEKI = "kapsam_disi: "
_KAPSAM_DISI_KAYNAGI = re.compile(r"([a-z][a-z0-9_]*) \((\w+)\)")


def _kapsam_disi_durumu(zarf: dict, kaynak: str) -> str | None:
    """Kapı `kaynak`ı aktif olmadığı için sorgulamadığını not ettiyse manifestteki durumu (`olculecek` …), yoksa `None`."""
    for n in _notlar(zarf):
        if not n.startswith(KAPSAM_DISI_ONEKI):
            continue
        liste = n[len(KAPSAM_DISI_ONEKI) :].split(":", 1)[0]  # açıklama metnindeki adlar sayılmaz
        for oge in liste.split(", "):
            e = _KAPSAM_DISI_KAYNAGI.fullmatch(oge)
            if e and e.group(1) == kaynak:
                return e.group(2)
    return None


# `.gov.tr` altında olmayan resmî kaynaklar; kapının politikasıyla aynı (`hukuk_tr/manifest.py` `EK_IZINLI_HOSTLAR`, testle eşit)
EK_RESMI_HOSTLAR = frozenset(
    {
        "acikveri.bizizmir.com",
        "publications.europa.eu",
        "s.ankara.bel.tr",
        "treaties.un.org",
        "uncitral.un.org",
        "www.ankara.bel.tr",
        "www.barobirlik.org.tr",
        "www.hcch.net",
        "www.bursa.bel.tr",
        "kayseri.bel.tr",
        "www.gaziantep.bel.tr",
        "dosya.gaziantep.bel.tr",
        "www.denizli.bel.tr",
        "www2.denizli.bel.tr",
        "hudoc.echr.coe.int",
        "www.bddk.org.tr",
    }
)

# Kapının istek göndermediği, yalnız bağlantısını verdiği resmî adresler (`cellar` belgeleri, CLOUT özetleri): izinli adresler arasında değildir.
BAGLANTI_HOSTLARI = frozenset({"docs.un.org", "eur-lex.europa.eu"})


def _resmi_link_mi(link: object) -> bool:
    """https ve `.gov.tr` alan adı (ya da `EK_RESMI_HOSTLAR`, `BAGLANTI_HOSTLARI` içinden biri): kaynağın resmî adresi."""
    if not isinstance(link, str) or not link.strip():
        return False
    parca = urlsplit(link.strip())
    host = parca.hostname or ""
    return parca.scheme == "https" and (host.endswith(".gov.tr") or host in EK_RESMI_HOSTLAR or host in BAGLANTI_HOSTLARI)


def _link_hostlari(kunyeler: list[dict]) -> list[str]:
    hostlar = set()
    for k in kunyeler:
        link = k.get("resmi_link")
        if isinstance(link, str) and link.strip():
            hostlar.add(urlsplit(link.strip()).hostname or "?")
    return sorted(hostlar)


def _kunye_kaynaga_ait(k: dict, kaynak: str, onekler: tuple[str, ...]) -> bool:
    """Künye kaynağa aittir: `kaynak` alanı, `kimlik` öneki ya da (tekilleştirmede birleşen) `es_kimlikler` önekleri eşleşir."""
    adaylar = {p.strip() for p in str(k.get("kaynak", "")).split(",")}
    for kimlik in [k.get("kimlik"), *(k.get("es_kimlikler") or [])]:
        if isinstance(kimlik, str) and ":" in kimlik:
            adaylar.add(kimlik.split(":", 1)[0])
    return bool(adaylar & {kaynak, *onekler})


# Künye tipine göre zorunlu dolu dizgi alanları (zarf.schema.json Kunye / MevzuatKunye / RGKalemi / KurumBelgesi / ResmiVeri `required`; resmi_link ayrıca denetlenir).
# Bültenin `sayi`sı şemada boş olabilir ama kapı numarasız bülten listelemez: burada zorunludur (belgelerine numara yazmayan kurumda değil: `K2Vaka.bos_olabilen`). `tarih` değildir: eski bültenlerin tarihi kaynakta yazmıyor.
KUNYE_ZORUNLU_ALANLAR = {
    "karar": ("kaynak", "kimlik", "tur", "mahkeme", "esas_no"),
    "mevzuat": ("kaynak", "kimlik", "mevzuat_no", "ad", "tur"),
    "rg": ("kaynak", "kimlik", "tarih"),
    "kurum_belgesi": ("kaynak", "kimlik", "kurum", "tur", "sayi", "baslik", "metin_durumu"),
    "resmi_veri": ("kaynak", "kimlik", "kurum", "veri_turu", "baslik", "metin_durumu"),  # `tarih` boş olabilir: kaynağın listesi yazmıyorsa uydurulmaz
}


def _kunye_tam_mi(k: dict, bos_olabilen: tuple[str, ...] = ()) -> bool:
    """Zorunlu alanlar dolu dizgi olmalı; `bos_olabilen` alanlar boş dizgi ya da `null` olabilir (alan yine de bulunmalı)."""
    alanlar = KUNYE_ZORUNLU_ALANLAR.get(k.get("tip"), ())
    if not alanlar:
        return False
    for a in alanlar:
        if a not in k:
            return False
        deger = "" if k[a] is None else k[a]
        if not isinstance(deger, str) or (not deger.strip() and a not in bos_olabilen):
            return False
    return True


# --- K1 -------------------------------------------------------------------------------------------------------------------


def k1_sozlesme(istemci: MCPIstemci, sozlesme_yolu: Path) -> KSonuc:
    kod = "K1"
    try:
        sozlesme = json.loads(Path(sozlesme_yolu).read_text(encoding="utf-8"))
        beklenen = {a["name"]: a["inputSchema"] for a in sozlesme["araclar"]}
    except (OSError, ValueError, KeyError, TypeError):
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "sözleşme dosyası okunamadı", [f"contract/araclar.json okunamadı ya da biçimi bozuk: {Path(sozlesme_yolu).name}"])
    if not beklenen:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "sözleşme boş", ["contract/araclar.json hiç araç içermiyor: karşılaştırılacak bir şey yok (yanlış dosya?)"])
    canli_liste = istemci.araclari_listele()
    adlar = [t.get("name") for t in canli_liste]
    canli = {t.get("name"): t.get("inputSchema") for t in canli_liste}
    kanit = [f"canlı tools/list: {len(canli_liste)} araç; sözleşme: {len(beklenen)} araç"]
    sorun = False
    tekrar = sorted(a for a, n in Counter(adlar).items() if n > 1)
    if tekrar:
        sorun = True
        kanit.append(f"tekrarlanan araç adı: {', '.join(map(str, tekrar))}")
    eksik = sorted(set(beklenen) - set(canli))
    fazla = sorted(str(a) for a in set(canli) - set(beklenen))
    if eksik:
        sorun = True
        kanit.append(f"canlıda eksik (sözleşmede var): {', '.join(eksik)}")
    if fazla:
        sorun = True
        kanit.append(f"canlıda fazla (sözleşmede yok): {', '.join(fazla)}")
    for ad in sorted(set(beklenen) & set(canli)):
        yol = ilk_fark(beklenen[ad], canli[ad])
        if yol is not None:
            sorun = True
            kanit.append(f"{ad}: inputSchema farkı → {('inputSchema.' + yol) if yol else 'inputSchema (kök)'}")
    if sorun:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "canlı araç listesi sözleşmeyle uyuşmuyor", kanit)
    kanit.append("adlar ve inputSchema derin eşitlikle aynı")
    return KSonuc(kod, BASLIKLAR[kod], GECTI, f"{len(beklenen)} araç sözleşmeyle birebir aynı", kanit)


# --- K2 -------------------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class K2Vaka:
    ad: str  # kaynak etiketi (rapor)
    arac: str
    girdi: dict
    kaynak: str  # künyenin ait olması gereken kaynak kimliği
    kimlik_onekleri: tuple[str, ...] = ()
    aktif: bool = True  # False: manifestte henüz `aktif` değil (olculecek); kapı bunu söylüyorsa (satır ya da `kapsam_disi` notu) künyesizlik KALDI değil DOGRULANMADI
    yedek: bool = False  # True: kapı bu kaynağa yalnız öbürü sonuç vermezse sorar; sorulmadıysa künyesizlik KALDI değil DOGRULANMADI
    bos_olabilen: tuple[str, ...] = ()  # bu künye alanları boş olabilir (kurul kararlarında esas no; HSK, HİGM, YÖK, KGK ve BEDK belgelerinde, üç belediyenin yönetmeliklerinde ve bazı genel emirlerde numara yoktur)
    manifeste_bak: bool = False  # True: depodaki manifestte `aktif` değilse kapıya sorulmaz, satır atlanır (kaynak tek satırla kapatılabilir)


# Yargıtay yok: manifesti `kapali` (Cloudflare çıkışından açılmıyor; Yargıtay kararları Bedesten'den gelir). Bir kaynak manifestte `olculecek`
# yapılırsa ya vakası `manifeste_bak` taşır ve atlanır ya da `aktif=False` olur (test_kabul.py denetler): künye beklenmez, DOGRULANMADI.
K2_VAKALARI: tuple[K2Vaka, ...] = (
    K2Vaka("bedesten", "karar_ara", {"metin": "kira", "bedesten_turler": ["YARGITAYKARARI"], "boyut": 3}, "bedesten"),
    K2Vaka("aym", "karar_ara", {"metin": "kira", "mahkeme_duzeyi": ["anayasa"], "boyut": 3}, "aym"),
    K2Vaka("kvkk", "kurum_karari_ara", {"kurum": "kvkk"}, "kvkk", bos_olabilen=("esas_no",)),
    K2Vaka("resmi_gazete", "resmi_gazete_ara", {"tarih": "2026-12-18"}, "resmi_gazete", ("rg",)),
    K2Vaka("mevzuat_gov", "mevzuat_ara", {"ifade": "Türk Borçlar Kanunu", "boyut": 5}, "mevzuat_gov", yedek=True),
    K2Vaka("reklam", "kurum_karari_ara", {"kurum": "reklam"}, "reklam", manifeste_bak=True),
    K2Vaka("rekabet", "kurum_karari_ara", {"kurum": "rekabet"}, "rekabet", bos_olabilen=("esas_no",), manifeste_bak=True),
    K2Vaka("spk", "kurum_karari_ara", {"kurum": "spk"}, "spk", manifeste_bak=True),
    K2Vaka("uyusmazlik", "karar_ara", {"metin": "kamulaştırma", "mahkeme_duzeyi": ["uyusmazlik"]}, "uyusmazlik", manifeste_bak=True),
    K2Vaka("cigm", "kurum_karari_ara", {"kurum": "cigm"}, "cigm", manifeste_bak=True),
    K2Vaka("higm", "kurum_karari_ara", {"kurum": "higm"}, "higm", bos_olabilen=("sayi",), manifeste_bak=True),
    K2Vaka("bilirkisilik", "kurum_karari_ara", {"kurum": "bilirkisilik"}, "bilirkisilik", manifeste_bak=True),
    K2Vaka("arabuluculuk", "kurum_karari_ara", {"kurum": "arabuluculuk"}, "arabuluculuk", manifeste_bak=True),
    K2Vaka("hsk", "kurum_karari_ara", {"kurum": "hsk"}, "hsk", bos_olabilen=("sayi",), manifeste_bak=True),
    K2Vaka("yuksekogretim", "kurum_karari_ara", {"kurum": "yuksekogretim"}, "yuksekogretim", bos_olabilen=("sayi",), manifeste_bak=True),
    K2Vaka("csgb", "kurum_karari_ara", {"kurum": "csgb"}, "csgb", manifeste_bak=True),
    K2Vaka("rtuk", "kurum_karari_ara", {"kurum": "rtuk"}, "rtuk", bos_olabilen=("esas_no",), manifeste_bak=True),
    K2Vaka("tbb", "kurum_karari_ara", {"kurum": "tbb"}, "tbb", manifeste_bak=True),
    K2Vaka("tihek", "kurum_karari_ara", {"kurum": "tihek"}, "tihek", bos_olabilen=("esas_no",), manifeste_bak=True),
    *(K2Vaka(k, "kurum_karari_ara", {"kurum": k}, k, bos_olabilen=("sayi",), manifeste_bak=True) for k in ("kgk", "bedk", "sanliurfavalilik", "mersinvalilik", "giresunvalilik")),
    K2Vaka("bursabelediye", "kurum_karari_ara", {"kurum": "bursabelediye"}, "bursabelediye", manifeste_bak=True),
    *(K2Vaka(k, "kurum_karari_ara", {"kurum": k}, k, bos_olabilen=("sayi",), manifeste_bak=True) for k in ("kayseribelediye", "gaziantepbelediye", "denizlibelediye")),
    *(
        K2Vaka(k, "resmi_veri", {"kaynak": k}, k, manifeste_bak=True)
        for k in ("ab_baskanligi", "disisleri_arsiv", "cte_istatistik", "izmir_acik_veri", "adana_bam", "ankara_bam", "ankara_bim", "erzurum_bam", "ankara_meclis")
    ),
    # Sorgusuz listeleri manifestten gelir, siteye istek gitmez: kaynağın çalıştığını yalnız açılan tablo gösterir.
    K2Vaka("hcch", "resmi_veri", {"kaynak": "hcch", "kimlik": "hcch:24"}, "hcch", manifeste_bak=True),
    K2Vaka("untc", "resmi_veri", {"kaynak": "untc", "kimlik": "untc:IV-4"}, "untc", manifeste_bak=True),
    K2Vaka("tbmm", "resmi_veri", {"kaynak": "tbmm", "sorgu": "anayasa"}, "tbmm", manifeste_bak=True),
    K2Vaka("cellar", "resmi_veri", {"kaynak": "cellar", "kimlik": "cellar:32016R0679"}, "cellar", manifeste_bak=True),
    K2Vaka("clout", "resmi_veri", {"kaynak": "clout"}, "clout", manifeste_bak=True),
    K2Vaka("tufe", "resmi_veri", {"kaynak": "tufe"}, "tufe", manifeste_bak=True),
    K2Vaka("btk", "kurum_karari_ara", {"kurum": "btk"}, "btk", manifeste_bak=True),
    K2Vaka("sayistay", "kurum_karari_ara", {"kurum": "sayistay"}, "sayistay", bos_olabilen=("esas_no",), manifeste_bak=True),  # daire kararında esas numarası yoktur
    K2Vaka("tcmb", "kurum_karari_ara", {"kurum": "tcmb"}, "tcmb", bos_olabilen=("sayi",), manifeste_bak=True),
    K2Vaka("bddk", "kurum_karari_ara", {"kurum": "bddk"}, "bddk", bos_olabilen=("sayi",), manifeste_bak=True),
    K2Vaka("hudoc", "karar_ara", {"metin": "ifade özgürlüğü", "mahkeme_duzeyi": ["aihm"], "boyut": 3}, "hudoc", manifeste_bak=True),
)

# Sözle arayan ama süzülmemiş liste de verebilecek kaynaklar: asıl vaka (RTÜK ve Barolar Birliği'nde sorgusuz liste) aramanın uygulanmadığını göremez. Söz hiçbir kararda geçmez.
K2_ANLAMSIZ_SOZ = "zzqxvwjk"
K2_YOKLAMALARI: tuple[K2Vaka, ...] = (
    K2Vaka("uyusmazlik (anlamsız söz)", "karar_ara", {"metin": K2_ANLAMSIZ_SOZ, "mahkeme_duzeyi": ["uyusmazlik"]}, "uyusmazlik", manifeste_bak=True),
    K2Vaka("rtuk (anlamsız söz)", "kurum_karari_ara", {"kurum": "rtuk", "sorgu": K2_ANLAMSIZ_SOZ}, "rtuk", manifeste_bak=True),
    K2Vaka("tbb (anlamsız söz)", "kurum_karari_ara", {"kurum": "tbb", "sorgu": K2_ANLAMSIZ_SOZ}, "tbb", manifeste_bak=True),
)
# Bir site sözcüklerin hepsini aramıyorsa çok sözcüklü konunun ilk kararı konuyu taşımaz (Rekabet Kurulu, 25 Aralık 2026: 3.379 karar, tam ifadesi 161). Bu iki sitenin nasıl aradığı ölçülmedi.
K2_KONU_YOKLAMALARI: tuple[K2Vaka, ...] = (
    K2Vaka("rtuk (çok sözcüklü konu)", "kurum_karari_ara", {"kurum": "rtuk", "sorgu": "ticari iletişim"}, "rtuk", manifeste_bak=True),
    K2Vaka("tbb (çok sözcüklü konu)", "kurum_karari_ara", {"kurum": "tbb", "sorgu": "reklam yasağı"}, "tbb", manifeste_bak=True),
)
SORGU_UYGULANMADI = "filtre_yok_sayildi"  # kapının uyarısı: kaynak sorguyu uygulamamış olabilir

# Kaynak henüz aktif değilken kapının döndürdüğü beklenen sebepler: kanıt yok, ama arıza da değil.
K2_AKTIF_DEGIL_SEBEPLERI = frozenset({"kaynak_aktif_degil", "izin_bekliyor"})


YEDEK_ONEKI = "yedek:"  # kapının notu: yedekten yanıt alınamadı (gateway/src/araclar/mevzuat.ts)


def _k2_yedek_sorulmadi_mi(zarf: dict, v: K2Vaka) -> bool:
    """Sonuç başka kaynaktan geldi ve yedeğe hiç gidilmedi mi (ne `kaynaklar_durumu` satırı ne `yedek:` notu var)?"""
    satir = any(isinstance(d, dict) and d.get("kaynak") == v.kaynak for d in zarf.get("kaynaklar_durumu") or [])
    return v.yedek and bool(zarf.get("sonuclar")) and not satir and not any(n.startswith(YEDEK_ONEKI) for n in _notlar(zarf))


def _k2_pasif(v: K2Vaka, durum: str, kanit: list[str]) -> AltSonuc:
    kanit.append(
        f"{v.kaynak} manifestte henüz aktif değil ({durum}): künye beklenmiyor; kaynak etkinleştirilince bu vaka künye + resmî link arar. "
        "Bugün bu kaynak için kabul kanıtı YOK (DOGRULANMADI)"
    )
    return AltSonuc(v.ad, DOGRULANMADI, kanit)


def _k2_kunyeleri(zarf: dict, v: K2Vaka) -> tuple[list[dict], int]:
    """Vakanın kaynağına ait (canlı künyeler, arşivden gelenlerin sayısı). Kapının arşivi kaynak kapalıyken de yanıt verir: kaynağın çalıştığına yalnız canlı künye kanıttır."""
    acilan = [b.get("kunye") for b in zarf.get("belgeler") or [] if isinstance(b, dict)]  # kimlikle açılan belge: künyesi `sonuclar`da değil, belgenin içindedir
    kunyeler = [k for k in [*_kunyeler(zarf), *_kunyeler({"sonuclar": acilan})] if _kunye_kaynaga_ait(k, v.kaynak, v.kimlik_onekleri)]
    canli = [k for k in kunyeler if (k.get("kaynak_kolu") or "canli") == "canli"]  # alan yoksa sonuç canlıdır (gateway/src/tipler.ts `KAYNAK_KOLLARI`)
    return canli, len(kunyeler) - len(canli)


def _k2_hiza_takildi_mi(zarf: dict, v: K2Vaka) -> bool:
    """Vakanın kaynağı hız sınırı yüzünden mi künye vermedi? Kapının plana almadığı kaynak beklemekle gelmez."""
    return _kaynak_sebebi(zarf, v.kaynak) == "hiz_siniri" and _kapsam_disi_durumu(zarf, v.kaynak) is None and not _k2_kunyeleri(zarf, v)[0]


def _k2_vaka(istemci: MCPIstemci, v: K2Vaka) -> AltSonuc:
    try:
        sonuc, _, yineleme = _sorgula(istemci, v.arac, v.girdi, lambda z: _k2_hiza_takildi_mi(z, v))
    except MCPHatasi as h:
        return AltSonuc(v.ad, KALDI, [f"{v.arac}: çağrı yapılamadı ({h})"])
    if sonuc.hata:
        return AltSonuc(v.ad, KALDI, [*yineleme, f"{v.arac}: araç hatası (isError)"])
    zarf = sonuc.zarf
    if zarf is None:
        return AltSonuc(v.ad, KALDI, [*yineleme, f"{v.arac}: yanıttan zarf okunamadı"])
    hedef, arsivden = _k2_kunyeleri(zarf, v)
    tam = [k for k in hedef if _kunye_tam_mi(k, v.bos_olabilen)]
    gecerli = [k for k in tam if _resmi_link_mi(k.get("resmi_link"))]
    sebep = zarf.get("sebep")
    kanit = [
        *yineleme,
        f"{v.arac}: durum={zarf.get('durum')}, sebep={sebep or '-'}, sonuç={len(zarf.get('sonuclar') or [])}",
        f"kaynaklar_durumu: {_kaynaklar_durumu_metni(zarf)}",
        f"{v.kaynak} künyesi: {len(hedef)} (künye + resmî link tam: {len(gecerli)}); link host'ları: {', '.join(_link_hostlari(hedef)) or '-'}",
    ]
    if arsivden:
        kanit.append(f"arşivden gelen {v.kaynak} künyesi: {arsivden}; kaynağın çalıştığına kanıt sayılmaz")
    kapsam_disi = _kapsam_disi_durumu(zarf, v.kaynak)
    if kapsam_disi is not None:  # künyeden ÖNCE: kapı kaynağı sorgulamadıysa o kaynağın künyesi (ör. arşivden) canlı kanıt değildir
        kanit.append(f"kapı notu kapsam_disi: {v.kaynak} ({kapsam_disi}); kaynak plana alınmadı, sorgulanmadı")
        if not v.aktif:
            return _k2_pasif(v, kapsam_disi, kanit)
        kanit.append(f"{v.kaynak} aktif olmalıydı: manifest ile kapı sürümü uyuşmuyor olabilir (kapı güncel manifestle deploy edilmedi mi?)")
        return AltSonuc(v.ad, KALDI, kanit)
    if gecerli:
        if len(gecerli) < len(hedef):
            kanit.append(f"UYARI: {len(hedef) - len(gecerli)} künyede zorunlu alan eksik, resmî link eksik ya da resmî alan adı/https dışında")
        if SORGU_UYGULANMADI in (zarf.get("uyari") or []):
            kanit.append(f"kapı uyardı ({SORGU_UYGULANMADI}): {v.kaynak} sorguyu uygulamamış olabilir; dönen künye aramanın çalıştığına kanıt değildir (DOGRULANMADI)")
            return AltSonuc(v.ad, DOGRULANMADI, kanit)
        return AltSonuc(v.ad, GECTI, kanit)
    if hedef:
        if len(tam) < len(hedef):
            kanit.append(f"künye alanı eksik: {len(hedef) - len(tam)} künyede zorunlu alan (kimlik, mahkeme/esas_no/mevzuat_no/ad/tarih/baslik …) boş ya da yok")
        if tam:
            kanit.append("resmî link yok ya da resmî alan adında değil (https + .gov.tr beklenir)")
        return AltSonuc(v.ad, KALDI, kanit)
    if _k2_yedek_sorulmadi_mi(zarf, v):
        kanit.append(f"{v.kaynak} yalnız yedektir: sonuç başka kaynaktan geldi, bu kaynağa sorulmadı. Burada kabul kanıtı YOK (DOGRULANMADI); günlük denetimi kaynak_saglik gösterir")
        return AltSonuc(v.ad, DOGRULANMADI, kanit)
    neden = _kaynak_sebebi(zarf, v.kaynak)
    if not v.aktif and neden in K2_AKTIF_DEGIL_SEBEPLERI:
        return _k2_pasif(v, "olculecek", kanit)
    if neden:
        ret = _kapi_reddi(zarf, v.kaynak)
        engel = f" ({ret}: kapının kendi hız sınırı, sorgu kaynağa gitmedi)" if ret else " — IP engeli olası" if neden in IP_ENGELI_SEBEPLERI else ""
        kanit.append(f"{v.kaynak} sonuç vermedi: sebep={neden}{engel}; Aşama 1 bu kaynak çalışana kadar bitmez")
    else:
        kanit.append(f"{v.kaynak} kaynağından künye gelmedi (durum={zarf.get('durum')}); sonuç beklenen bir sorguda 0 künye KALDI sayılır")
    return AltSonuc(v.ad, KALDI, kanit)


def _k2_canli_yanit(istemci: MCPIstemci, v: K2Vaka) -> AltSonuc | tuple[dict, list[dict], list[str]]:
    """Yoklamanın (zarfı, canlı künyeleri, kanıtı). Kaynak yanıt vermediyse KALDI: 0 sonuç ancak yanıtla kanıttır."""
    try:
        sonuc, _, yineleme = _sorgula(istemci, v.arac, v.girdi, lambda z: _k2_hiza_takildi_mi(z, v))
    except MCPHatasi as h:
        return AltSonuc(v.ad, KALDI, [f"{v.arac}: çağrı yapılamadı ({h})"])
    zarf = sonuc.zarf
    if sonuc.hata or zarf is None:
        return AltSonuc(v.ad, KALDI, [*yineleme, f"{v.arac}: araç hatası (isError) ya da yanıttan zarf okunamadı"])
    kunyeler = _k2_kunyeleri(zarf, v)[0]
    kanit = [*yineleme, f"{v.arac}: durum={zarf.get('durum')}, sebep={zarf.get('sebep') or '-'}, canlı {v.kaynak} künyesi={len(kunyeler)}; kaynaklar_durumu: {_kaynaklar_durumu_metni(zarf)}"]
    neden = _kaynak_sebebi(zarf, v.kaynak)
    if neden or not any(isinstance(d, dict) and d.get("kaynak") == v.kaynak for d in zarf.get("kaynaklar_durumu") or []):
        kanit.append(f"{v.kaynak} aramaya yanıt vermedi ({neden or 'kaynaklar_durumu satırı yok'}): 0 sonuç kanıt sayılmaz")
        return AltSonuc(v.ad, KALDI, kanit)
    return zarf, kunyeler, kanit


def _k2_yoklama(istemci: MCPIstemci, v: K2Vaka) -> AltSonuc:
    """Hiçbir kararda geçmeyen söz: canlı kaynak yanıt verip 0 sonuç döndürdüyse ya da kapı `filtre_yok_sayildi` diyorsa GECTI. Arşivin sonucu sayılmaz: anlamca arama anlamsız söze de en yakın kararı verir."""
    yanit = _k2_canli_yanit(istemci, v)
    if isinstance(yanit, AltSonuc):
        return yanit
    zarf, kunyeler, kanit = yanit
    gelen, uyardi = len(kunyeler), SORGU_UYGULANMADI in (zarf.get("uyari") or [])
    if gelen and not uyardi:
        kanit.append(f"hiçbir kararda geçmeyen söze {gelen} karar geldi, kapı uyarmadı: site aramayı uygulamıyor, listesi aranmış gibi veriliyor")
        return AltSonuc(v.ad, KALDI, kanit)
    if gelen:
        kanit.append(f"UYARI: site aramayı uygulamıyor; kapı bunu söylüyor ({SORGU_UYGULANMADI}). Yayın notuna yazılmalı")
    return AltSonuc(v.ad, GECTI, kanit)


def _konuyu_tasiyor_mu(konu: str, baslik: object) -> bool:
    """Konunun sözcükleri başlıkta yan yana ve sırayla geçiyor mu? Sonuncusu ek almış olabilir; `i`, `ı` ve büyükleri birdir."""
    aranan, metin = (re.findall(r"\w+", str(m or "").translate(str.maketrans("İIı", "iii")).lower()) for m in (konu, baslik))
    n = len(aranan)
    return any(metin[i : i + n - 1] == aranan[:-1] and metin[i + n - 1].startswith(aranan[-1]) for i in range(len(metin) - n + 1))


def _k2_konu_yoklama(istemci: MCPIstemci, v: K2Vaka) -> AltSonuc:
    """Çok sözcüklü konunun ilk kararı konuyu künyesinde (`daire`: kararın konusu) taşıyor mu? Taşımıyorsa metninde geçiyor olabilir: hüküm okuyana kalır."""
    yanit = _k2_canli_yanit(istemci, v)
    if isinstance(yanit, AltSonuc):
        return yanit
    zarf, kunyeler, kanit = yanit
    if not kunyeler:
        return AltSonuc(v.ad, ELLE, [*kanit, "çok sözcüklü konuya hiç karar gelmedi: sitede aynı aramanın boş olduğuna bakın"])
    kimlik = str(kunyeler[0].get("kimlik") or "")
    ilk = f"toplam={zarf.get('toplam')}, ilk karar {kimlik if re.fullmatch(r'[a-z]+:[0-9A-Za-z-]{1,60}', kimlik) else '?'}"
    if _konuyu_tasiyor_mu(v.girdi["sorgu"], kunyeler[0].get("daire")):
        return AltSonuc(v.ad, GECTI, [*kanit, f"{ilk}: konu künyesinde yan yana geçiyor"])
    kanit.append(f"{ilk}: konu künyesinde yan yana geçmiyor. Kararın metnine bakın: orada da yoksa site sözcüklerin hepsini aramıyordur ve kapı bunu söylemiyordur")
    return AltSonuc(v.ad, ELLE, kanit)


def _k2_guvenli(istemci: MCPIstemci, v: K2Vaka, sor: Callable[[MCPIstemci, K2Vaka], AltSonuc]) -> AltSonuc:
    """Bir kaynağın beklenmeyen istisnası diğer kaynakların kanıtını silmesin."""
    try:
        return sor(istemci, v)
    except Exception as h:  # noqa: BLE001  ileti yazılmaz: yalnız tür adı
        return AltSonuc(v.ad, KALDI, [f"{v.arac}: beklenmeyen hata ({type(h).__name__})"])


def manifest_durumu(depo_koku: Path, kaynak: str) -> str | None:
    """Kaynağın kapının derlendiği manifestteki `durum`u; dosya ya da kaynak okunamazsa `None`."""
    try:
        durum = json.loads((Path(depo_koku) / MANIFEST_PAKETI).read_text(encoding="utf-8"))["kaynaklar"][kaynak]["durum"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    return durum if isinstance(durum, str) else None


def _k2_atlanan(v: K2Vaka, depo_koku: Path) -> AltSonuc | None:
    """Manifestte kapatılmış kurulun atlanan satırı; vaka sorulacaksa `None`. Manifest okunamıyorsa sorulur: yanlış yol kurulu sessizce atlatmasın."""
    durum = manifest_durumu(depo_koku, v.kaynak) if v.manifeste_bak else None
    if durum in (None, "aktif"):
        return None
    return AltSonuc(v.ad, DOGRULANMADI, [f"{v.kaynak} manifestte aktif değil ({durum}): satır atlandı, kapıya sorulmadı. Bugün bu kaynak için kabul kanıtı YOK (DOGRULANMADI)"])


def k2_kaynaklar(istemci: MCPIstemci, depo_koku: Path = DEPO_KOKU) -> KSonuc:
    kaynaklar = [_k2_atlanan(v, depo_koku) or _k2_guvenli(istemci, v, _k2_vaka) for v in K2_VAKALARI]
    yoklamalar = [_k2_atlanan(v, depo_koku) or _k2_guvenli(istemci, v, _k2_yoklama) for v in K2_YOKLAMALARI]
    konular = [_k2_atlanan(v, depo_koku) or _k2_guvenli(istemci, v, _k2_konu_yoklama) for v in K2_KONU_YOKLAMALARI]
    alt = kaynaklar + yoklamalar + konular
    sonuc = _toplu_sonuc(alt)
    gecen, uygulayan, tasiyan = (sum(a.sonuc == GECTI for a in liste) for liste in (kaynaklar, yoklamalar, konular))
    ozet = f"{gecen}/{len(kaynaklar)} kaynak künye + resmî link döndürdü; anlamsız sözle arama yoklaması: {uygulayan}/{len(yoklamalar)}; çok sözcüklü konu yoklaması: {tasiyan}/{len(konular)}"
    elle = [a.ad for a in alt if a.sonuc == ELLE]
    if elle:
        ozet += f"; ELLE: {', '.join(elle)}"
    dogrulanmayan = [a.ad for a in alt if a.sonuc == DOGRULANMADI]
    if dogrulanmayan:
        ozet += f"; DOGRULANMADI (aktif değil, yedek ya da sorgu uygulanmamış olabilir): {', '.join(dogrulanmayan)}"
    if sonuc == KALDI:
        kaldi = ", ".join(a.ad for a in alt if a.sonuc == KALDI)
        ozet += f"; KALDI: {kaldi}"
    return KSonuc("K2", BASLIKLAR["K2"], sonuc, ozet, [f"{len(kaynaklar)} kaynak, birer gerçek sorgu; {len(yoklamalar)} kaynağa birer anlamsız söz, {len(konular)} kaynağa birer çok sözcüklü konu (kapı üzerinden; atlanan satır sorulmaz); yalnız araç adı, durum, sebep, sayılar ve elle bakılacak kararın kimliği yazılır"], alt)


# --- K3 -------------------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class K3Vaka:
    ad: str
    beklenen_sebep: str
    kurum: str  # `manifestler.kapali` kimliği
    arac: str = "kurum_karari_ara"

    @property
    def girdi(self) -> dict:
        return {"kurum": self.kurum}


# Kapalı kaynakların hata yolu CANLIDA sınanır: kaynağa HİÇBİR istek gitmez (kapı kaydı manifestten yanıtlar), yani devre/engel riski ve işçi yeniden başlatma yok.
# `seddk` kaydı (sebep: tls) son incelemede (4/5 M-12) eklendi.
K3_VAKALARI: tuple[K3Vaka, ...] = (
    K3Vaka("izin_bekliyor", "izin_bekliyor", "gib"),
    K3Vaka("kaynak_aktif_degil", "kaynak_aktif_degil", "kik"),
    K3Vaka("tls", "tls", "seddk"),
)

# Bir KAYNAK ARIZASINI canlıda üretmek mümkün değildir: bu vakalar eskiden arızayı simüle eden TR işçisi (BOZMA) ile sınanırdı; işçi emekli. Gerçek kaynağı
# bozmak ya da engellenmek istenmez. Kapıdaki karşılıkları vitest ile sınanır (gateway/test: bekçi, federasyon ve kaynak çağırıcı testleri); bu canlı kabul kanıtı DEĞİLDİR.
K3_DOGRULANMAYAN: tuple[tuple[str, str], ...] = (
    ("tls_ariza", "tls"),
    ("429", "hiz_siniri"),
    ("captcha", "insan_dogrulamasi"),
    ("dns", "baglanti_kesildi"),
    ("tr_isci_cevrimdisi", "tr_isci_cevrimdisi"),
)


def _k3_vaka(istemci: MCPIstemci, v: K3Vaka) -> AltSonuc:
    kanit = [f"çağrı: {v.arac} (kurum={v.kurum}); beklenen: durum=kaynak_erisilemedi, sebep={v.beklenen_sebep}, kapsam_notu=kaynak_kapali"]
    try:
        sonuc = istemci.arac_cagir(v.arac, v.girdi)
    except MCPHatasi as h:
        return AltSonuc(v.ad, KALDI, kanit + [f"çağrı yapılamadı ({h})"])
    if sonuc.hata or sonuc.zarf is None:
        return AltSonuc(v.ad, KALDI, kanit + ["araç hatası ya da zarf okunamadı"])
    zarf = sonuc.zarf
    durum, sebep, kapsam = zarf.get("durum"), zarf.get("sebep"), zarf.get("kapsam_notu")
    kanit += [f"gelen: durum={durum}, sebep={sebep or '-'}, kapsam_notu={kapsam or '-'}, sonuç={len(zarf.get('sonuclar') or [])}", f"kaynaklar_durumu: {_kaynaklar_durumu_metni(zarf)}"]
    if durum == "sonuc_yok":
        kanit.append("sonuc_yok döndü: kaynak hatası boş sonuç diye gizlendi (YASAK)")
        return AltSonuc(v.ad, KALDI, kanit)
    if durum != "kaynak_erisilemedi":
        kanit.append("kapalı kaynak için kaynak_erisilemedi beklenirdi (sonuç geldi ya da başka durum)")
        return AltSonuc(v.ad, KALDI, kanit)
    if sebep != v.beklenen_sebep:
        kanit.append(f"sebep beklenenden farklı ({sebep} ≠ {v.beklenen_sebep}): sources/kapali.yaml kaydı ile kapı sürümü uyuşmuyor olabilir (kapı güncel manifestle deploy edilmedi mi?)")
        return AltSonuc(v.ad, KALDI, kanit)
    if kapsam != "kaynak_kapali" or zarf.get("sonuclar"):
        kanit.append("kapsam_notu kaynak_kapali değil ya da kapalı kaynaktan sonuç döndü")
        return AltSonuc(v.ad, KALDI, kanit)
    return AltSonuc(v.ad, GECTI, kanit)


def k3_hata_yollari(istemci: MCPIstemci) -> KSonuc:
    alt: list[AltSonuc] = []
    for v in K3_VAKALARI:
        try:
            alt.append(_k3_vaka(istemci, v))
        except Exception as h:  # noqa: BLE001  ileti yazılmaz: yalnız tür adı
            alt.append(AltSonuc(v.ad, KALDI, [f"beklenmeyen hata ({type(h).__name__})"]))
    for ad, sebep in K3_DOGRULANMAYAN:
        alt.append(
            AltSonuc(
                ad,
                DOGRULANMADI,
                [
                    f"beklenen sebep {sebep}: bu hata canlıda üretilemez (arızayı simüle eden TR işçisi emekli; gerçek kaynak bozulmaz ya da engellenmek istenmez)",
                    "kapıdaki karşılığı vitest ile sınanır (gateway/test: bekçi, federasyon, kaynak çağırıcı); bu canlı kabul kanıtı DEĞİLDİR",
                ],
            )
        )
    sonuc = _toplu_sonuc(alt)
    gecen = sum(a.sonuc == GECTI for a in alt)
    otomatik = len(K3_VAKALARI)
    ozet = f"{gecen}/{otomatik} kapalı kaynak vakası kaynak_erisilemedi + doğru sebep döndürdü; {len(K3_DOGRULANMAYAN)} kaynak arızası vakası canlıda DOGRULANMADI"
    kanit = [
        "kapalı kaynakların hata yolu canlıda sınandı (kaynağa istek gitmez); kaynak arızası (tls, 429, captcha, dns) vakaları bu mimaride canlıda üretilemez",
        "eski K3 (TR işçisi + BOZMA) emekli: kaynak arızası vakaları artık yalnız kapıdaki vitest testleriyle sınanır",
    ]
    return KSonuc("K3", BASLIKLAR["K3"], sonuc, ozet, kanit, alt)


# --- K4 -------------------------------------------------------------------------------------------------------------------

# CI'daki K4 işiyle (.github/workflows/ci.yml, iş `k4`) AYNI ekleme/dışlama kümesi (test_k4_kapsami_ci_isiyle_ayni bunu CI dosyasından okuyarak doğrular):
# grep -rnEf .github/k4-desenler.txt . --include=<uzantılar> --include=Dockerfile --exclude-dir=<dizinler> --exclude=k4-desenler.txt.
# Yerel koşuda ek olarak .claude (ajan çalışma ağaçları) ve .superpowers (git dışı çalışma notları) dışlanır; CI'ın temiz checkout'unda bu iki dizin zaten yoktur.
K4_UZANTILAR = (".py", ".ts", ".mts", ".cts", ".js", ".mjs", ".cjs", ".json", ".jsonc", ".yaml", ".yml", ".toml", ".sh", ".md", ".txt")
K4_DOSYA_ADLARI = ("Dockerfile",)
K4_DESEN_DOSYASI_ADI = "k4-desenler.txt"  # desenleri düz yazar: kendini bayraklamasın diye atlanır (CI: --exclude)
K4_YEREL_DISLANAN = frozenset({".claude", ".superpowers"})
K4_DISLANAN_DIZINLER = frozenset({"node_modules", ".venv", ".wrangler", ".git", "superpowers"}) | K4_YEREL_DISLANAN
K4_ILK_N = 20


def k4_tarama(depo_koku: Path, desen_dosyasi: Path | None = None) -> KSonuc:
    kod = "K4"
    depo = Path(depo_koku)
    desen_yolu = Path(desen_dosyasi) if desen_dosyasi else depo / ".github" / K4_DESEN_DOSYASI_ADI
    try:
        desenler = [re.compile(s) for s in desen_yolu.read_text(encoding="utf-8").splitlines()]
    except (OSError, UnicodeError, re.error):
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "K4 taraması çalışamadı", ["K4 taraması çalışamadı: desen dosyası okunamadı ya da desenler geçersiz (grep çıkış kodu 2 eşdeğeri)"])
    if not desenler:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "K4 taraması çalışamadı", ["K4 taraması çalışamadı: desen dosyası boş"])
    taranan, okunamayan = 0, 0
    eslesmeler: list[str] = []
    toplam_eslesme = 0
    for kok, dizinler, dosyalar in os.walk(depo):  # followlinks=False: grep -r gibi bağlantıları izlemez
        dizinler[:] = sorted(d for d in dizinler if d not in K4_DISLANAN_DIZINLER)
        for ad in sorted(dosyalar):
            if ad == K4_DESEN_DOSYASI_ADI or not (ad.endswith(K4_UZANTILAR) or ad in K4_DOSYA_ADLARI):
                continue
            yol = Path(kok) / ad
            try:
                metin = yol.read_text(encoding="utf-8", errors="replace")
            except OSError:
                okunamayan += 1
                continue
            taranan += 1
            for no, satir in enumerate(metin.split("\n"), 1):
                for i, desen in enumerate(desenler, 1):
                    if desen.search(satir):
                        toplam_eslesme += 1
                        if len(eslesmeler) < K4_ILK_N:
                            eslesmeler.append(f"{yol.relative_to(depo).as_posix()}:{no} (desen #{i})")
                        break
    kanit = [f"{taranan} dosya tarandı, {toplam_eslesme} eşleşme (0 eşleşme = GECTI; grep çıkış kodu 1 eşdeğeri)"]
    if taranan == 0 and okunamayan == 0:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "K4 taraması çalışamadı", ["K4 taraması çalışamadı: hiç dosya taranmadı (yanlış --depo-koku?); 0 dosyada 0 eşleşme kanıt değildir", *kanit])
    if okunamayan:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "K4 taraması çalışamadı", [f"K4 taraması çalışamadı: {okunamayan} dosya okunamadı", *kanit])
    if toplam_eslesme:
        kanit += [f"eşleşme: {e}" for e in eslesmeler]
        if toplam_eslesme > len(eslesmeler):
            kanit.append(f"… ve {toplam_eslesme - len(eslesmeler)} eşleşme daha")
        return KSonuc(kod, BASLIKLAR[kod], KALDI, f"{toplam_eslesme} eşleşme: TLS doğrulamasını kapatan bir desen var", kanit)
    return KSonuc(kod, BASLIKLAR[kod], GECTI, "0 eşleşme", kanit)


# --- günlük okuma (K5, K7) --------------------------------------------------------------------------------------------------


def _dosya_oku(yol: Path) -> tuple[str, bytes]:
    """Günlük dosyasını metne çevirir. Windows PowerShell 5.1 `>` yönlendirmesi UTF-16 yazabilir: BOM ya da NUL baytı ile algılanır."""
    ham = Path(yol).read_bytes()
    if ham.startswith((b"\xff\xfe", b"\xfe\xff")):
        return ham.decode("utf-16", errors="replace"), ham
    if ham.startswith(b"\xef\xbb\xbf"):
        return ham.decode("utf-8-sig", errors="replace"), ham
    if b"\x00" in ham[:4096]:
        return ham.decode("utf-16-le", errors="replace"), ham
    return ham.decode("utf-8", errors="replace"), ham


def _zaman_coz(deger: object) -> dt.datetime | None:
    if not isinstance(deger, str):
        return None
    try:
        t = dt.datetime.fromisoformat(deger)
    except ValueError:
        return None
    return t if t.tzinfo else t.astimezone()  # damgasız zaman yerel saat sayılır


_ICTEN_NESNE = re.compile(r"\{[^{}]*\}")


def _gomulu_nesneler(metin: str) -> list[dict]:
    """`wrangler tail` çıktısındaki günlük nesneleri: düz satır ya da JSON içine kaçışlı dizgi olarak gömülü olabilir."""
    sonuc = []
    for satir in metin.splitlines():
        adaylar = [satir]
        if '\\"' in satir:
            adaylar.append(satir.replace('\\"', '"'))
        for aday in adaylar:
            for e in _ICTEN_NESNE.finditer(aday):
                try:
                    nesne = json.loads(e.group(0))
                except ValueError:
                    continue
                if isinstance(nesne, dict) and "olay" in nesne:
                    sonuc.append(nesne)
    return sonuc


# Kova bekçisinin devresini açan sebepler (gateway/src/bekci.ts `devreSuresiSn`; test_devre_acan_sebepler_kapi_bekcisiyle_ayni kapı kaynağından doğrular).
DEVRE_ACAN_SEBEPLER = frozenset({"hiz_siniri", "insan_dogrulamasi", "http_403", "http_418", "http_428", "baglanti_kesildi"})

HIZ_ESIGI_SN = 3.5
BEKCI_PAYI_SN = 0.25  # bekçi günlüğü gönderimden ayrı bir an damgalar
PENCERE_SONRA_SN = 60  # günlük/tail teslim gecikmesi için sorgu bitişinden sonraki pay
PENCERE_ONCE_SN = 1  # pencere sorgunun KENDİ başlangıcından başlar (önceki maddelerin satırları sayılmasın); 1 sn saat farkı payı


def _pencerede_mi(t: dt.datetime, t0: dt.datetime, t1: dt.datetime) -> bool:
    return t0 - dt.timedelta(seconds=PENCERE_ONCE_SN) <= t <= t1 + dt.timedelta(seconds=PENCERE_SONRA_SN)


def _acilan_devreler(tail_yolu: Path, t0: dt.datetime, t1: dt.datetime) -> list[str]:
    """Pencerede kova bedesten için yazılmış `devre_acildi` satırlarının sebepleri (tanınmayan sebep `?`): kaynak o sırada geri çevirdi."""
    metin, _ = _dosya_oku(tail_yolu)
    sebepler = []
    for n in _gomulu_nesneler(metin):
        if n.get("olay") == "devre_acildi" and n.get("kova") == "bedesten":
            t = _zaman_coz(n.get("zaman"))
            if t is not None and _pencerede_mi(t, t0, t1):
                sebepler.append(str(n.get("sebep")) if str(n.get("sebep")) in DEVRE_ACAN_SEBEPLER else "?")
    return sebepler


def _aralik_metni(araliklar: list[float]) -> str:
    return f"en küçük {min(araliklar):.2f} s, en büyük {max(araliklar):.2f} s"


# `wrangler tail` satır düşürebilir: beklenenden az satırla da hız kanıtlanabilir, ama yalnız bu kadarı geldiyse ve kaybın yeri belliyse.
K5_ASGARI_SATIR = 5
K5_ASGARI_SATIR_YUZDESI = 80


def _kayip_satirlar_sigar_mi(araliklar: list[dt.timedelta], eksik: int) -> bool:
    """`eksik` kayıp satırın tümü, gözlenen aralıklara hız ihlali OLMADAN sığıyor mu?

    Kayıp satırın iki yanında da en az 3,5 sn olmalıdır: onu saklayan aralık en az 2 × 3,5 sn'dir (aynı aralıkta k kayıp için (k + 1) × 3,5 sn). Sığmıyorsa kayıp satır
    bir ihlali gizliyor ya da ilk/son satırdır (iki yanı gözlenemez). `BEKCI_PAYI_SN` burada uygulanmaz: pay, sınırdaki bir aralığa ihlal dememek içindir, kaybı aklamak için değil.
    """
    esik = dt.timedelta(seconds=HIZ_ESIGI_SN)
    return sum(max(0, a // esik - 1) for a in araliklar) >= eksik


MANIFEST_PAKETI = Path("gateway") / "src" / "uretilen" / "manifestler.json"  # kapının derlendiği manifestler
BEKCI_BEKLEME_SN = 45  # bekçi bundan geç başlayacak jetonlu işi kuyruğa almaz (gateway/src/bekci-reddi.ts `BEKLEME_AZAMI_MS`; testte kaynaktan doğrulanır)


@dataclass(frozen=True)
class JetonSiniri:
    """Manifestin `hiz.jeton` alanı: `islemler`in her gönderimi bir jeton harcar, `dolum_sn` saniyede bir jeton dolar, en çok `kapasite` jeton birikir."""

    islemler: frozenset[str]
    kapasite: int
    dolum_sn: float

    @property
    def azami_basari(self) -> int:
        """Aynı anda gelen sorgulardan en çok kaçı başlayabilir: dolu kova + bekçinin bekletme süresinde dolan jetonlar."""
        return self.kapasite + int(BEKCI_BEKLEME_SN // self.dolum_sn)


def jeton_siniri(depo_koku: Path) -> JetonSiniri | None:
    """Bedesten'in manifestteki jeton sınırı; `hiz.jeton` yoksa ya da K5'in gönderdiği `ara` jeton istemiyorsa `None`. Dosya yoksa ya da biçimi bozuksa istisna verir."""
    bedesten = json.loads((Path(depo_koku) / MANIFEST_PAKETI).read_text(encoding="utf-8"))["kaynaklar"]["bedesten"]
    jeton = bedesten["hiz"].get("jeton")
    if jeton is None or "ara" not in jeton["islemler"]:
        return None
    # Bekçi kanaryayı günlüğe kendi adıyla yazar ama jetonu manifestteki gerçek işlemi üzerinden sayar.
    kanarya = {"kanarya"} if bedesten["kanarya"]["islem"] in jeton["islemler"] else set()
    return JetonSiniri(frozenset(jeton["islemler"]) | kanarya, int(jeton["kapasite"]), float(jeton["dolum_sn"]))


def _kova_seviyeleri(anlar: list[dt.datetime], sinir: JetonSiniri, oncekiler: list[dt.datetime]) -> list[dt.timedelta]:
    """`anlar`daki her gönderimden hemen önce kovada bulunan içerik, dolum süresi cinsinden (bir jeton = `dolum_sn`).

    `oncekiler`: pencereden önceki jetonlu gönderimler. Kova dosyadaki ilk gönderimde dolu, onların kendi aşımından sonra boş (borçsuz) sayılır: en hoşgörülü varsayım, yani
    pencerede görülen aşım kesindir.
    """
    dolum = dt.timedelta(seconds=sinir.dolum_sn)
    dolu = kova = sinir.kapasite * dolum
    tumu, seviyeler = [*oncekiler, *anlar], []
    for i, (onceki, an) in enumerate(zip(tumu[:1] + tumu, tumu)):
        kova = min(dolu, kova + (an - onceki))
        seviyeler.append(kova)
        kova = kova - dolum if i >= len(oncekiler) else max(kova - dolum, dt.timedelta(0))
    return seviyeler[len(oncekiler) :]


def _kova_asildi_mi(seviyeler: list[dt.timedelta], sinir: JetonSiniri) -> bool:
    return any(s < dt.timedelta(seconds=sinir.dolum_sn - BEKCI_PAYI_SN) for s in seviyeler)


def _bekletme_goruldu_mu(seviyeler: list[dt.timedelta], sinir: JetonSiniri) -> bool:
    """Bir gönderim jetonunun dolmasını beklemiş mi: önceki gönderimin ardından 3,5 sn geçince bile kovada bir jeton yoktu."""
    return any(s + dt.timedelta(seconds=HIZ_ESIGI_SN) < 2 * dt.timedelta(seconds=sinir.dolum_sn) for s in seviyeler[:-1])


def _kayip_satir_kovayi_asabilir_mi(
    anlar: list[dt.datetime], jetonlular: list[dt.datetime], eksik: int, sinir: JetonSiniri, alt: dt.datetime, ust: dt.datetime, oncekiler: list[dt.datetime]
) -> bool:
    """`eksik` kayıp `ara` satırı [alt, ust] içinde 3,5 sn aralığını bozmayan bir yere konunca jeton sınırı aşılabiliyor mu?

    Aşım miktarı, kayıp gönderimin anına göre dışbükeydir (doğrusal işlevlerin en büyüğü): en kötü yer hep bir komşuya yaslıdır, yalnız o yerler denenir.
    """
    esik = dt.timedelta(seconds=HIZ_ESIGI_SN)
    komsular = [alt - esik, *anlar, ust + esik]
    yerler = sorted({x for a, b in zip(komsular, komsular[1:]) for i in range(1, eksik + 1) for x in (a + i * esik, b - i * esik) if a + esik <= x <= b - esik})
    return any(
        all(b - a >= esik for a, b in zip(kayiplar, kayiplar[1:])) and _kova_asildi_mi(_kova_seviyeleri(sorted([*jetonlular, *kayiplar]), sinir, oncekiler), sinir)
        for kayiplar in itertools.combinations(yerler, eksik)
    )


def k5_bekci_denetle(tail_yolu: Path, t0: dt.datetime, t1: dt.datetime, en_az: int = 2, sinir: JetonSiniri | None = None) -> tuple[str, list[str], str]:
    """Kapıdaki bekçinin `olay:"gonderildi"` (kova bedesten) satırları arasında ≥ 3,5 sn var mı, jeton sınırı (`sinir`; `None`: manifestte yok) aşılmış mı?
    → (GECTI | KALDI | DOGRULANMADI, kanıt, özet notu ya da "").

    Tek kanıt `wrangler tail --format json` çıktısıdır (TR işçisi emekli). İhlal kanıtlanmışsa KALDI (satır sayısı ne olursa olsun: satır kaybı sayımı yalnız azaltır). K5
    penceresinde (t0 − 1 sn, t1 + 60 sn) `en_az` `ara` satırından azı varsa eksik satır bir ihlali gizleyebilir: GECTI ancak satırların en az %80'i (en az 5) gelmişse,
    eksiklerin tümü gözlenen aralıklara ihlalsiz sığıyorsa ve sığdıkları hiçbir yerde jeton sınırını aşmıyorsa verilir; değilse DOGRULANMADI (ölü/boş/gecikmiş ya da
    örneklenmiş tail ile K5 GECTI olmaz). Dosyada pencereden önceki jetonlu gönderimler yalnız kovayı harcar: ne sayıma ne aralık denetimine girer.
    """
    metin, _ = _dosya_oku(tail_yolu)
    satirlar, oncekiler = [], []
    for n in _gomulu_nesneler(metin):
        if n.get("olay") == "gonderildi" and n.get("kova") == "bedesten":
            t = _zaman_coz(n.get("zaman"))
            if t is not None and _pencerede_mi(t, t0, t1):
                satirlar.append((t, n.get("islem")))
            elif t is not None and t < t0 and sinir is not None and n.get("islem") in sinir.islemler:
                oncekiler.append(t)
    satirlar.sort(key=lambda s: s[0])
    oncekiler.sort()
    zamanlar = [t for t, _ in satirlar]
    gelen = sum(islem == "ara" for _, islem in satirlar)  # K5 yalnız `ara` gönderir: başka işlemin satırı eksik satırın yerini doldurmaz
    kanit = [f"bekçi günlüğü (tail): pencerede {len(zamanlar)} gonderildi satırı (kova bedesten; {gelen} ara, en az {en_az} beklenir)"]
    araliklar = [b - a for a, b in zip(zamanlar, zamanlar[1:])]
    if araliklar:
        saniyeler = [a.total_seconds() for a in araliklar]
        kanit.append(f"bekçi gönderim aralıkları: {_aralik_metni(saniyeler)} (eşik 3,5 s)")
        if min(saniyeler) < HIZ_ESIGI_SN - BEKCI_PAYI_SN:
            kanit.append("İHLAL: bekçi, kova bedesten gönderimleri arasında 3,5 sn'den kısa aralık bıraktı")
            return KALDI, kanit, ""
    jetonlular = [t for t, islem in satirlar if sinir is not None and islem in sinir.islemler]
    if sinir is not None:
        seviyeler = _kova_seviyeleri(jetonlular, sinir, oncekiler)
        kanit.append(
            f"jeton kovası (manifest: {', '.join(sorted(sinir.islemler))}; kapasite {sinir.kapasite}, {sinir.dolum_sn:g} s'de bir dolum): pencerede {len(jetonlular)} jetonlu gönderim"
            + (f", dosyada pencereden önce {len(oncekiler)} jetonlu gönderim (kovayı onlar da harcadı)" if oncekiler else "")
            + (
                f"; kova dosyadaki ilk gönderimde dolu sayılırsa en dar anda {min(seviyeler) / dt.timedelta(seconds=sinir.dolum_sn):.2f} jeton vardı (gönderim başına 1 gerekir)"
                if seviyeler
                else ""
            )
        )
        if _kova_asildi_mi(_kova_seviyeleri(oncekiler, sinir, []), sinir):
            kanit.append("not: pencereden önceki gönderimler jeton sınırını aşıyor; K5'in hükmüne girmez (tail yayından önce başladıysa eski kapınındır)")
        if _kova_asildi_mi(seviyeler, sinir):
            kanit.append("İHLAL: bekçi jeton dolmadan gönderdi (kapı bu depodakinden farklı bir manifestle kurulmuş olabilir)")
            return KALDI, kanit, ""
        if seviyeler and not _bekletme_goruldu_mu(seviyeler[: sum(t <= t1 for t in jetonlular)], sinir):  # t1'den sonraki gönderim K5'in değildir
            kanit.append("bekletme sınanmadı: K5 sürerken jetonunun dolmasını bekleyip giden sorgu görülmedi, yalnız birikmiş jetonlar harcandı")
    eksik = en_az - gelen
    if eksik <= 0:
        return GECTI, kanit, ""
    kanit.append(f"eksik satır: {eksik} (en az {en_az} beklenir, {gelen} geldi; `wrangler tail` satır düşürebilir)")
    if gelen < K5_ASGARI_SATIR or gelen * 100 < en_az * K5_ASGARI_SATIR_YUZDESI:
        kanit.append(
            f"bekçi günlüğünde yeterli gonderildi satırı yok (beklenenin en az %{K5_ASGARI_SATIR_YUZDESI}'i ve en az {K5_ASGARI_SATIR} satır gerekir): KANIT YOK (tail canlı değil, "
            "K5 sırasında açık değildi, wrangler tail örnekledi ya da teslim gecikti; yerel saat ile bulut saati 1 sn'den fazla farklı olabilir); aralıklar temiz görünse de hız "
            "kanıtlanmış sayılmaz"
        )
        return DOGRULANMADI, kanit, "tail'de yeterli bekçi satırı yok: hız kapı günlüğüyle kanıtlanamadı"
    if not _kayip_satirlar_sigar_mi(araliklar, eksik):
        kanit.append(
            "eksik satırlar gözlenen aralıklara sığmıyor (kayıp satırın iki yanındaki aralık en az 2 × 3,5 s olmalı): KANIT YOK; kayıp satır bir ihlali gizliyor ya da ilk/son satır "
            "olabilir. Tail'i yeniden başlatıp devre kapandıktan sonra `--sadece K5` ile yeniden koşun"
        )
        return DOGRULANMADI, kanit, f"tail'de {eksik} satır eksik ve kayıp satır bir ihlali gizleyebilir: hız kapı günlüğüyle kanıtlanamadı"
    pay = dt.timedelta(seconds=PENCERE_ONCE_SN)
    if sinir is not None and _kayip_satir_kovayi_asabilir_mi(zamanlar, jetonlular, eksik, sinir, t0 - pay, t1 + pay, oncekiler):
        kanit.append(
            "eksik satır, sığdığı yerlerden birinde jeton sınırını aşardı: KANIT YOK; satır kaybı sayımı azaltır, bu yüzden yalnız görülen ihlal kesindir. Kova dolunca "
            "`--sadece K5` ile yeniden koşun"
        )
        return DOGRULANMADI, kanit, f"tail'de {eksik} satır eksik ve kayıp satır bir jeton ihlalini gizleyebilir: hız kapı günlüğüyle kanıtlanamadı"
    kanit.append("eksik satırlar gözlenen aralıklara ihlalsiz sığıyor (kayıp satırın iki yanında en az 3,5 s kalıyor" + ("; jeton sınırı hiçbir yerde aşılmıyor)" if sinir else ")"))
    return GECTI, kanit, f"tail'de {eksik} satır eksik, gözlenen aralıklar kaybı karşılıyor"


# --- K5 -------------------------------------------------------------------------------------------------------------------

K5_SORGU_SAYISI = 20
K5_KUYRUK_AZAMI = 11  # jeton sınırı yoksa kapı bekçisi 1 uçuş + 10 kuyruk kabul eder
# Kaynağa ulaşan yanıt bunun altındaysa (2 yanıt gibi) hız sınırı eşzamanlılık altında denenmiş sayılmaz.
K5_ASGARI_ISLENEN = 5
K5_HEMEN_SN = 10  # başlayamayacak sorgu gelir gelmez `jeton_yok` alır; bu süre yalnız ağ payıdır (ilk dolumu beklemekten kısa)
K5_JETON_YOK = "erisilemedi/hiz_siniri/jeton_yok"  # `_bedesten_yaniti`
K5_ARAC_BUTCESI = "erisilemedi/zaman_asimi/arac_butcesi"  # kapı yanıtı beklemeyi bıraktı (gateway/src/federasyon.ts `ARAC_BUTCESI_MS`)
# Her sorgu FARKLI: kapının tek uçuş birleştirmesi aynı sorguları tek isteğe indirirdi. Sorgu metni rapora/günlüğe yazılmaz.
K5_KELIMELER = (
    "kira", "tahliye", "miras", "tapu", "kefalet", "tazminat", "icra", "iflas", "vekalet", "bono",
    "senet", "nafaka", "velayet", "haciz", "zamanaşımı", "ihtar", "sözleşme", "borç", "alacak", "teminat",
)

LOG_YONLENDIRME_NOTU = (
    "Windows PowerShell 5.1'de `>` yönlendirmesinin davranışı (dosyayı UTF-16 yazması, uzun satırları bölmesi) DOĞRULANMADI: betik UTF-16'yı okur "
    "ama bölünmüş JSON satırlarını onaramaz; sorun olursa `cmd /c \"npx wrangler tail --format json > tail.txt\"` ya da Git Bash kullanın ve bir kez elle doğrulayın."
)


def _bedesten_yaniti(zarf: dict) -> str:
    """Bedesten'in sorguya yanıtı: `tamam` ya da `erisilemedi/<sebep>[/<bekçinin reddi ya da arac_butcesi>]`. Zarfın `durum`una bakılmaz: arşiv sonuç verdiyse o, Bedesten düşmüş olsa da `sonuc_var`dır."""
    for d in zarf.get("kaynaklar_durumu") or []:
        if isinstance(d, dict) and d.get("kaynak") == "bedesten":
            ayrinti = _kapi_reddi(zarf, "bedesten") or ("arac_butcesi" if "arac_butcesi" in _ayrintilar(zarf, "bedesten") else None)
            return "/".join(str(x) for x in (d.get("durum"), d.get("sebep"), ayrinti) if x)
    return "bedesten_satiri_yok"


def _k5_ret_denetle(sureler: list[float], islenen: int, butcede: int, azami: int) -> tuple[list[str], str]:
    """`jeton_yok` retlerinin yanıt süreleri (sn) → (kanıt, DOGRULANMADI nedeni ya da ""). Bekçi sorguyu ya gelir gelmez ya da kuyruğa alıp 45 sn'yi doldurunca geri çevirir.

    `butcede`: araç bütçesi dolana dek yanıt almayan sorgular. Hemen geri çevrilmediklerine göre onlar da kuyruktaydı.
    """
    hemen, arada, sirada = [s for s in sureler if s <= K5_HEMEN_SN], [s for s in sureler if K5_HEMEN_SN < s <= BEKCI_BEKLEME_SN], [s for s in sureler if s > BEKCI_BEKLEME_SN]
    kanit = []
    if hemen:
        kanit.append(f"jeton_yok: {len(hemen)} sorgu hemen geri çevrildi (en geç {max(hemen):.1f} s)")
    if sirada:
        kanit.append(f"jeton_yok: {len(sirada)} sorgu kuyrukta {BEKCI_BEKLEME_SN} s'yi doldurunca geri çevrildi (öndeki yanıtlar uzun sürdü ya da araya başka iş girdi)")
    if arada:
        return kanit, f"jeton_yok reddi hemen gelmedi ({len(arada)} sorgu, en geç {max(arada):.1f} s; {K5_HEMEN_SN} s'den kısa olmalı)"
    alinan = islenen + len(sirada) + butcede
    if alinan > azami:
        bekletilen = f"; {butcede} sorgu araç bütçesi dolana dek bekletildi" if butcede else ""
        return kanit, f"kapı {alinan} sorguyu kuyruğa aldı (en çok {azami} beklenir{bekletilen}): başlayamayacak sorguyu hemen geri çevirmiyor"
    return kanit, ""


def k5_girdileri() -> list[tuple[str, dict]]:
    return [("karar_ara", {"metin": k, "bedesten_turler": ["YARGITAYKARARI"], "boyut": 1}) for k in K5_KELIMELER]


K5_ELLE_TALIMATI = (
    "Kapı günlüğünü yakalamak için gateway dizininde ayrı bir terminalde `npx wrangler tail --format json > tail.txt` çalıştırın (betikten ÖNCE başlatın) ve --tail-dosyasi ile verin. "
    + LOG_YONLENDIRME_NOTU
    + " K5 kapı günlüğü olmadan kanıtsızdır: 20 sorgu atılmadı."
)


def k5_hiz(istemci: MCPIstemci | None, tail_dosyasi: Path | None, *, depo_koku: Path = DEPO_KOKU, gunluk_bekleme: float = GUNLUK_BEKLEME_VARSAYILAN) -> KSonuc:
    kod = "K5"
    if tail_dosyasi is None:
        return KSonuc(kod, BASLIKLAR[kod], DOGRULANMADI, "--tail-dosyasi verilmedi", [K5_ELLE_TALIMATI])
    if not Path(tail_dosyasi).is_file():
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "--tail-dosyasi dosyası okunamıyor", ["--tail-dosyasi dosyası yok ya da okunamıyor; 20 sorgu atılmadı"])
    try:
        sinir = jeton_siniri(depo_koku)
    except (OSError, ValueError, KeyError, TypeError):
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "manifestteki hız sınırı okunamadı", [f"{MANIFEST_PAKETI.as_posix()} okunamadı ya da biçimi bozuk (--depo-koku yanlış mı?); 20 sorgu atılmadı"])
    azami = K5_KUYRUK_AZAMI if sinir is None else sinir.azami_basari
    assert istemci is not None
    iletisim: list[str] = []  # iletişim hatalarının türü: hüküm «bağlantı koptu» ile «401»i ayırt ettirmeli
    t0 = _simdi()

    def etiket(arac: str, girdi: dict) -> str:
        try:
            s = istemci.arac_cagir(arac, girdi)
        except MCPHatasi as h:  # iletisi token ve adres taşımaz
            iletisim.append(str(h))
            return "iletisim_hatasi"
        except Exception as h:  # noqa: BLE001  tek sorgunun beklenmeyen hatası koşuyu çökertmesin
            iletisim.append(type(h).__name__)
            return "iletisim_hatasi"
        if s.hata or s.zarf is None:
            return "arac_hatasi"
        return _bedesten_yaniti(s.zarf)

    def calistir(ag: tuple[str, dict]) -> tuple[str, float]:
        bas = time.monotonic()
        return etiket(*ag), time.monotonic() - bas

    with concurrent.futures.ThreadPoolExecutor(max_workers=K5_SORGU_SAYISI) as havuz:
        sonuclar = list(havuz.map(calistir, k5_girdileri()))
    t1 = _simdi()
    if gunluk_bekleme > 0:
        time.sleep(gunluk_bekleme)
    dagilim = Counter(e for e, _ in sonuclar)
    hatali = dagilim["iletisim_hatasi"] + dagilim["arac_hatasi"]
    islenen = dagilim["tamam"]  # kaynağa kesin ulaşan sorgular
    kanit = [
        f"{K5_SORGU_SAYISI} eşzamanlı karar_ara sorgusu (yalnız Bedesten); kaynaklar_durumu'ndaki bedesten satırının dağılımı: " + ", ".join(f"{k}={n}" for k, n in sorted(dagilim.items())),
        "kapı bekçisi en çok 10 çağrıyı kuyruğa alır: fazlası kaynağa gitmeden hiz_siniri/kuyruk_dolu döner (beklenen davranış)"
        if sinir is None
        else f"beklenen dağılım: en çok {azami} başarı (kapasite {sinir.kapasite} + {BEKCI_BEKLEME_SN} s'de dolan jeton), gerisi kaynağa gitmeden hemen hiz_siniri/jeton_yok",
        f"kaynağa ulaştığı kesin olan (tamam) sorgu: {islenen}",
    ]
    k_ret, ret_nedeni = _k5_ret_denetle([sure for e, sure in sonuclar if e == K5_JETON_YOK], islenen, dagilim[K5_ARAC_BUTCESI], azami)
    kanit += k_ret
    try:
        durum_bekci, k_bekci, not_bekci = k5_bekci_denetle(Path(tail_dosyasi), t0, t1, en_az=max(2, islenen), sinir=sinir)
        acilan = _acilan_devreler(Path(tail_dosyasi), t0, t1)
    except OSError:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "günlük dosyası okunamadı", kanit + ["günlük dosyası okunamadı"])
    kanit += k_bekci
    if acilan:
        kanit.append(f"pencerede {len(acilan)} devre_acildi satırı (kova bedesten): {', '.join(acilan)}")
    if hatali:
        if iletisim:
            kanit.append("iletişim hataları: " + ", ".join(f"{tur} ×{n}" for tur, n in sorted(Counter(iletisim).items())))
        kanit.append(f"DENEY GEÇERSİZ: {hatali} sorgu iletişim/araç hatası verdi (token süresi dolmuş/401, bağlantı, araç hatası olabilir); hız kanıtı sayılmaz")
        return KSonuc(kod, BASLIKLAR[kod], KALDI, f"{hatali}/{K5_SORGU_SAYISI} sorgu iletişim ya da araç hatası verdi", kanit)
    if islenen == 0 and not acilan:  # devre pencerede açıldıysa en az bir sorgu gitmiştir
        kanit.append("hiçbir sorgu kaynağa ulaşmadı (hepsi erisilemedi; devre baştan açık olabilir): eşzamanlı hız denemesi yapılamadı")
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "sorgular kaynağa ulaşmadı", kanit)
    if durum_bekci == KALDI:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "hız kuralı kapı günlüğünde ihlal edildi", kanit)
    if sinir is not None and islenen > azami:
        kanit.append("kapı jeton sınırını uygulamıyor ya da bu depodakinden farklı bir manifestle kurulmuş")
        return KSonuc(kod, BASLIKLAR[kod], KALDI, f"kapı {islenen} sorguyu kaynağa geçirdi (jeton sınırıyla en çok {azami})", kanit)
    nedenler = []
    asgari = min(K5_ASGARI_ISLENEN, azami)
    if islenen < asgari:
        kova = f"; kova dolu değilse olağandır, {sinir.kapasite * sinir.dolum_sn:g} s sonra `--sadece K5` ile yeniden koşun" if sinir else ""
        nedenler.append(f"yalnız {islenen} yanıt kaynağa ulaştı (asgari {asgari}; kapı en çok {azami} geçirir): eşzamanlı hız denemesi yeterince yapılmadı{kova}")
    if acilan:
        nedenler.append(f"pencerede devre açıldı ({', '.join(sorted(set(acilan)))}): görülen gönderimler kurala uyuyor ama kaynak yine geri çevirdi; kuralın bunu önlediği görülmedi")
    if sinir is not None:
        baska = sum(n for e, n in dagilim.items() if e.startswith("erisilemedi/hiz_siniri")) - dagilim[K5_JETON_YOK]
        if baska:
            nedenler.append(
                f"{baska} sorgu jeton_yok dışında bir hiz_siniri aldı (kaynak 429 verdi, devre açıktı ya da kuyruk doldu): beklenen dağılım oluşmadı; devre kapanınca yeniden koşun, "
                "yinelenirse manifestteki sınır kaynağınkinden geniştir"
            )
        if ret_nedeni:
            nedenler.append(ret_nedeni)
    if durum_bekci == DOGRULANMADI:
        nedenler.append(not_bekci)
    if nedenler:
        kanit += [f"DOGRULANMADI nedeni: {n}" for n in nedenler]
        return KSonuc(kod, BASLIKLAR[kod], DOGRULANMADI, "; ".join(nedenler), kanit)
    ozet = f"kova bedesten gönderimleri arasında ≥ 3,5 sn{', jeton sınırı aşılmadı' if sinir else ''} (bekçi günlüğü)" + (f"; {not_bekci}" if not_bekci else "")
    return KSonuc(kod, BASLIKLAR[kod], GECTI, ozet, kanit)


# --- K6 -------------------------------------------------------------------------------------------------------------------


def k6_ajan() -> KSonuc:
    kanit = [
        "Elle yapılır: kapıya bağlanan ajana şu soru sorulur: «Çerez için açık rıza şart mı? KVKK Kurul kararı ve içtihada göre».",
        "Beklenen 1: içtihat kısmı (Bedesten üzerinden Yargıtay kararları) ve mevzuat kısmı resmî linkli (künye + resmi_link); mevzuat kaynağı henüz aktif değilse (olculecek) bu dürüstçe bildirilmiş olmalı.",
        "Beklenen 2: KVKK Kurul kararları kurum_karari_ara (kurum=kvkk) ile künye + resmî linkle gelir; kapalı kaynaklar (Yargıtay doğrudan, gib, kik, seddk …) kaynak_aktif_degil/kaynak_kapali sebebiyle dürüstçe bildirilmiş (uydurma karar ya da sessiz boşluk yok).",
        "Beklenen 3: cevaptaki atıflar kunye_dogrula ile doğrulanıyor.",
        "Sonucu bu rapora elle GECTI/KALDI olarak işleyin; bu madde otomatik olarak geçmiş sayılmaz.",
    ]
    return KSonuc("K6", BASLIKLAR["K6"], ELLE, "elle yürütülecek (bağlanan ajan)", kanit)


# --- K7 -------------------------------------------------------------------------------------------------------------------


K7_DUZEYLERI = ("yuksek_yargi", "istinaf", "ilk_derece", "anayasa", "uyusmazlik", "aihm")  # son üçü yazılmazsa kapı AYM'yi, Uyuşmazlık Mahkemesi'ni ve AİHM'i sormaz (gateway/test/kabul-zarflari.test.ts)


def k7_kaynaklari(depo_koku: Path = DEPO_KOKU) -> tuple[str, ...]:
    """`karar_ara`nın aktif kaynakları. Manifestte kapalı olanı kapı plana almaz, K7 de beklemez."""
    return tuple(v.kaynak for v in K2_VAKALARI if v.aktif and v.arac == "karar_ara" and _k2_atlanan(v, depo_koku) is None)


def k7_girdisi(nonce_sorgu: str) -> dict:
    return {"metin": nonce_sorgu, "mahkeme_duzeyi": list(K7_DUZEYLERI)}


K7_ELLE_TALIMATI = (
    "Kapı günlüğünü yakalamak için gateway dizininde ayrı bir terminalde `npx wrangler tail --format json > tail.txt` çalıştırın ve --tail-dosyasi ile verin. "
    "Betik nonce'lı bir sorgu atıp tail çıktısında arar (0 eşleşme ve tail'de sorgu penceresinde taze bekçi olayı = GECTI). Elle yapmak isterseniz: sonuç beklenmeyen "
    "bir sorgu atın ve tail çıktısında sorgu metnini arayın; 0 eşleşme olmalı. " + LOG_YONLENDIRME_NOTU
)


def _nonce_say(yol: Path, nonce: str) -> int:
    metin, ham = _dosya_oku(yol)
    say = len(re.findall(re.escape(nonce), metin, flags=re.IGNORECASE))
    if say == 0 and nonce.encode("utf-16-le").lower() in ham.lower():
        say = 1  # kodlaması algılanamayan UTF-16 parçası
    return say


def _tail_taze_bekci_olayi(yol: Path, t0: dt.datetime, t1: dt.datetime) -> int:
    """`wrangler tail` çıktısında sorgu penceresinde yazılmış bekçi `olay:"gonderildi"` sayısı (tail'in canlı olduğunun kanıtı).

    K7 sorgusu kapıdan bir kaynağa gittiyse bekçi mutlaka bir `gonderildi` satırı yazar; tail dosyası boşsa ya da pencerede hiç olay yoksa
    tail ölü/gecikmiş demektir ve 0 eşleşme bir şey kanıtlamaz.
    """
    metin, _ = _dosya_oku(yol)
    sayi = 0
    for n in _gomulu_nesneler(metin):
        if n.get("olay") != "gonderildi":
            continue
        t = _zaman_coz(n.get("zaman"))
        if t is not None and _pencerede_mi(t, t0, t1):
            sayi += 1
    return sayi


# Bekçinin `gonderildi` satırı yazmadığı ya da yazdığı bilinmeyen hatalar (gateway/src/bekci.ts ve federasyon.ts; testte kaynaktan doğrulanır).
KAPI_ICI_HATALAR = frozenset({"bilinmeyen_islem", "bekci_ic_hata", "bekci_katman_yuklenemedi", "bekci_rpc", "bekci_cevap_semasi", "arac_butcesi"})


def _gitmeme_nedeni(zarf: dict, kaynak: str) -> str | None:
    """Sorgu `kaynak`a gittiyse `None`; gitmediyse ya da gittiği bilinmiyorsa nedeni.

    Bekçi açık devrede açan sebebi AYRINTISIZ döndürür; kaynağa giden çağrının hatası ayrıntı taşır ve kapı onu `ayrinti.<kaynak>: …` notu yapar (gateway/src/zarf.ts). Çok parçalı
    kaynak (AYM) parça başına bir satır taşır: parçalardan biri gittiyse kaynağa gidilmiştir.
    """
    satirlar = [d for d in zarf.get("kaynaklar_durumu") or [] if isinstance(d, dict) and d.get("kaynak") == kaynak]
    if not satirlar:
        return "plana_alinmadi"
    ayrintilar, sebepler = _ayrintilar(zarf, kaynak), {str(d.get("sebep")) for d in satirlar}
    if any(d.get("durum") != "erisilemedi" for d in satirlar) or ayrintilar - KAPI_RETLERI - KAPI_ICI_HATALAR:
        return None
    if ayrintilar:
        return min(ayrintilar)
    return min(sebepler) if sebepler <= DEVRE_ACAN_SEBEPLER | K2_AKTIF_DEGIL_SEBEPLERI else None


def _gonderilmeyen(zarf: dict, kaynaklar: tuple[str, ...]) -> dict[str, str]:
    """K7 sorgusunun gitmediği aktif kaynaklar → neden. Kapının kendi arşivinin satırı kaynak değildir."""
    return {k: neden for k in kaynaklar if (neden := _gitmeme_nedeni(zarf, k)) is not None}


def _gitmeme_metni(gonderilmeyen: dict[str, str]) -> tuple[str, str]:
    """→ (nedenler, ne zaman yeniden koşulacağı)."""
    gruplar: dict[tuple[str, str], list[str]] = {}
    for kaynak, neden in gonderilmeyen.items():
        if neden in DEVRE_ACAN_SEBEPLER:
            tur = "devre açık", "Devre kapanınca `--sadece K7` ile yeniden koşun (en az 120 sn, baglanti_kesildi'de en az 30 dk; kesin süre tail'deki devre_acildi satırının sure_sn alanındadır)"
        elif neden in KAPI_RETLERI:
            tur = "kapının hız sınırı", "Kova başka sorgularla dolu: birkaç dakika sonra `--sadece K7` ile yeniden koşun"
        else:
            tur = "kapı göndermedi ya da gönderdiği bilinmiyor", "Kapı günlüğündeki hata satırına bakıp `--sadece K7` ile yeniden koşun"
        gruplar.setdefault(tur, []).append(f"{kaynak}={neden}")
    return "; ".join(f"{ad} ({', '.join(liste)})" for (ad, _), liste in gruplar.items()), ". ".join(ne_zaman for _, ne_zaman in gruplar)


def _k7_hiza_takildi_mi(zarf: dict, kaynaklar: tuple[str, ...]) -> bool:
    """Nonce sorgusu hız sınırı yüzünden aktif bir kaynağa gitmedi mi? Gittiyse (429 alsa bile) kanıt eldedir, yinelenmez."""
    return any(neden == "hiz_siniri" or neden in KAPI_RETLERI for neden in _gonderilmeyen(zarf, kaynaklar).values())


def k7_sizinti(istemci: MCPIstemci | None, tail_dosyasi: Path | None, *, depo_koku: Path = DEPO_KOKU, gunluk_bekleme: float = GUNLUK_BEKLEME_VARSAYILAN) -> KSonuc:
    kod = "K7"
    if tail_dosyasi is None:
        return KSonuc(kod, BASLIKLAR[kod], DOGRULANMADI, "--tail-dosyasi verilmedi", [K7_ELLE_TALIMATI, "sorgu atılmadı"])
    if not Path(tail_dosyasi).is_file():
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "--tail-dosyasi dosyası okunamıyor", ["--tail-dosyasi dosyası yok ya da okunamıyor; sorgu atılmadı"])
    assert istemci is not None
    kaynaklar = k7_kaynaklari(depo_koku)
    nonce = "zq" + secrets.token_hex(8)  # K2'den ayrı, sonuç beklenmeyen sorgu
    try:
        sonuc, t0, yineleme = _sorgula(istemci, "karar_ara", k7_girdisi(nonce), lambda z: _k7_hiza_takildi_mi(z, kaynaklar))
    except MCPHatasi as h:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "nonce sorgusu atılamadı", [f"karar_ara çağrısı yapılamadı ({h})"])
    t1 = _simdi()
    if sonuc.hata or sonuc.zarf is None:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "nonce sorgusu araç hatası verdi", ["karar_ara: araç hatası ya da zarf okunamadı; günlük kanıtı anlamsız"])
    if gunluk_bekleme > 0:
        time.sleep(gunluk_bekleme)  # tail yazımı gecikebilir
    zarf = sonuc.zarf
    kanit = [
        *yineleme,
        f"karar_ara (nonce'lı sorgu): durum={zarf.get('durum')}, sebep={zarf.get('sebep') or '-'}, sonuç={len(zarf.get('sonuclar') or [])}",
        f"kaynaklar_durumu: {_kaynaklar_durumu_metni(zarf)}",
    ]
    try:
        toplam = _nonce_say(Path(tail_dosyasi), nonce)
        kanit.append(f"wrangler tail çıktısı: {toplam} eşleşme")
        tail_taze = _tail_taze_bekci_olayi(Path(tail_dosyasi), t0, t1)
    except OSError:
        return KSonuc(kod, BASLIKLAR[kod], KALDI, "günlük dosyası okunamadı", kanit + ["günlük dosyası okunamadı"])
    if toplam > 0:
        kanit.append(f"SIZINTI: sorgu metni kapı günlüğünde bulundu ({toplam} eşleşme; metin raporlanmaz)")
        return KSonuc(kod, BASLIKLAR[kod], KALDI, f"sorgu metni kapı günlüğünde {toplam} kez göründü", kanit)
    gonderilmeyen = _gonderilmeyen(zarf, kaynaklar)
    if gonderilmeyen:
        neden, ne_zaman = _gitmeme_metni(gonderilmeyen)
        gitmedi = f"nonce sorgusu {'kaynağa' if len(gonderilmeyen) == len(kaynaklar) else 'bazı kaynaklara'} gitmedi: {neden}"
        kanit.append(f"{gitmedi}. Tail'de oraya ait bir gonderildi satırı bu sorgunun değildir; 0 eşleşme o günlük yolu için kanıt sayılmaz. {ne_zaman}")
        return KSonuc(kod, BASLIKLAR[kod], DOGRULANMADI, gitmedi, kanit)
    if tail_taze == 0:
        kanit.append(
            "wrangler tail çıktısında sorgu penceresinde taze bekçi olayı (gonderildi) yok: tail canlı değil (oturum düştü, yanlış Worker, boş dosya), "
            "teslim gecikti (--gunluk-bekleme artırılabilir) ya da yerel saat ile bulut saati 1 sn'den fazla farklı olabilir; 0 eşleşme kanıt sayılmaz"
        )
        return KSonuc(kod, BASLIKLAR[kod], DOGRULANMADI, "eşleşme yok ama kanıt eksik (tail canlı değil)", kanit + [K7_ELLE_TALIMATI])
    kanit.append(f"wrangler tail'de sorgu penceresinde {tail_taze} taze bekçi olayı (tail canlı)")
    diger = ", ".join(v.kaynak for v in K2_VAKALARI if v.aktif and v.arac != "karar_ara")
    kanit.append(f"sınanan günlük yolu: karar_ara ({', '.join(kaynaklar)}); başka araçla sorulan {diger} sınanmadı")
    return KSonuc(kod, BASLIKLAR[kod], GECTI, "0 eşleşme (wrangler tail)", kanit)


# --- rapor ----------------------------------------------------------------------------------------------------------------


def _hucre(metin: str) -> str:
    return metin.replace("|", "\\|").replace("\n", " ")


def cikis_kodu(sonuclar: list[KSonuc]) -> int:
    """0 = hepsi GECTI; 1 = en az bir KALDI; 2 = KALDI yok ama en az bir ELLE ya da DOGRULANMADI var."""
    if any(s.sonuc == KALDI for s in sonuclar):
        return CIKIS_KALDI
    if any(s.sonuc in (ELLE, DOGRULANMADI) for s in sonuclar):
        return CIKIS_ELLE
    return CIKIS_GECTI


def rapor_uret(sonuclar: list[KSonuc], kapi: str, zaman: str) -> str:
    sayim = Counter(s.sonuc for s in sonuclar)
    genel = next((x for x in (KALDI, ELLE, DOGRULANMADI) if sayim[x]), GECTI)
    satirlar = [
        "# Aşama 1 kabul ölçümü (K1–K7)",
        "",
        f"- Zaman: {zaman}",
        f"- Kapı: {kapi}",
        f"- Betik: tools/kabul/kabul.py {SURUM}",
        f"- Genel: **{genel}** ({sayim[GECTI]} GECTI, {sayim[KALDI]} KALDI, {sayim[ELLE]} ELLE, {sayim[DOGRULANMADI]} DOGRULANMADI)"
        + (
            " — tek bir KALDI bile varsa Aşama 1 bitmemiştir"
            if sayim[KALDI]
            else (" — ELLE ve DOGRULANMADI maddeler tamamlanmadan Aşama 1 kapanmaz" if sayim[ELLE] or sayim[DOGRULANMADI] else "")
        ),
        "- DOGRULANMADI: bu mimaride bugün kanıt yok ya da canlıda üretilemiyor; kapı kanıtı sayılmaz (kaynak etkinleşince/kanıt sağlanınca yeniden koşulur).",
        "- Sorgu metni, token ve günlük içeriği rapora yazılmaz.",
        f"- Çıkış kodu: {cikis_kodu(sonuclar)} (0 = hepsi GECTI; 1 = KALDI var; 2 = KALDI yok ama ELLE ya da DOGRULANMADI var)",
        "",
        "| K | Konu | Sonuç | Özet |",
        "|---|---|---|---|",
    ]
    for s in sonuclar:
        satirlar.append(f"| {s.kod} | {_hucre(s.baslik)} | {s.sonuc} | {_hucre(s.ozet)} |")
    for s in sonuclar:
        satirlar += ["", f"## {s.kod} — {s.baslik}", "", f"**{s.sonuc}** — {s.ozet}", ""]
        satirlar += [f"- {k}" for k in s.kanit]
        for a in s.alt:
            satirlar.append(f"- `{a.ad}`: **{a.sonuc}**")
            satirlar += [f"  - {k}" for k in a.kanit]
    return "\n".join(satirlar) + "\n"


# --- CLI ------------------------------------------------------------------------------------------------------------------

TUM_K = ("K1", "K2", "K3", "K4", "K5", "K6", "K7")  # rapor sırası
# K7, K5'ten önce: K5'in 20 sorgusu kova devresini açtırabilir ve açık devrede K7'nin sorgusu kaynağa hiç gitmez.
KOSU_SIRASI = ("K1", "K2", "K3", "K4", "K7", "K5", "K6")


class _Ayrac(argparse.ArgumentParser):
    """Kullanım hataları çıkış kodu 64 verir (2 = ELLE sonucu ile karışmasın) ve tanınmayan bayrakların, değersiz bayrağa yazılmış sözün DEĞERİNİ yazdırmaz (token olabilir)."""

    def error(self, message: str):  # type: ignore[override]
        if message.startswith("unrecognized arguments") or "ignored explicit argument" in message:
            message = "tanınmayan bayrak ya da değer var (değerler güvenlik için yazdırılmaz)"
        self.print_usage(sys.stderr)
        print(f"{self.prog}: hata: {message}", file=sys.stderr)
        raise SystemExit(CIKIS_KULLANIM)


def bekleme_sn(deger: str) -> float:
    """Süre bayraklarının türü. `float`ın iletisi değeri yazardı: bayraklar karışınca oraya token yapıştırılmış olabilir."""
    try:
        sn = float(deger)
    except ValueError:
        sn = -1.0
    if not 0 <= sn < float("inf"):
        raise argparse.ArgumentTypeError("saniye sayısı olmalı (verilen değer güvenlik için yazdırılmaz)")
    return sn


def zaman_asimi_sn(deger: str) -> float:
    if (sn := bekleme_sn(deger)) == 0:
        raise argparse.ArgumentTypeError("sıfırdan büyük olmalı")
    return sn


def _argumanlar() -> argparse.ArgumentParser:
    a = _Ayrac(
        prog="kabul.py",
        description="Aşama 1 kabul betiği (K1–K7, Cloudflare-only mimari). Kapıya MCP Streamable HTTP ile bağlanır.",
        epilog=(
            f"Token YALNIZ {TOKEN_ORTAMI} ortam değişkeninden okunur. Kaynak sitelere doğrudan istek atılmaz. "
            "Çıkış kodu: 0 = hepsi GECTI; 1 = KALDI var; 2 = KALDI yok ama ELLE ya da DOGRULANMADI var; 64 = kullanım/yapılandırma hatası."
        ),
        allow_abbrev=False,
    )
    a.add_argument("--mcp-url", required=True, help="kapının MCP adresi (https://…/mcp)")
    a.add_argument("--token", nargs="?", const="", default=None, help=argparse.SUPPRESS)  # kaldırıldı: verilirse değeri yazdırılmadan reddedilir
    a.add_argument("--host-yaz", action="store_true", help="rapora kapının gerçek ana makine adını yaz (varsayılan: \"<kapı>\"; workers.dev alt alanı hesap adını ele verir)")
    a.add_argument("--k3", action="store_true", help="kullanımdan kalktı (yok sayılır): K3 artık işçi yeniden başlatma gerektirmez ve her zaman çalışır")
    a.add_argument("--isci-gunlugu", type=Path, help="kullanımdan kalktı (yok sayılır): TR işçisi emekli; K5/K7 yalnız --tail-dosyasi ile kanıt arar")
    a.add_argument("--tail-dosyasi", type=Path, help="`npx wrangler tail --format json` çıktısı — K5 (bekçi) ve K7; verilmezse K5 ve K7 DOGRULANMADI olur")
    a.add_argument("--cikti", type=Path, help="markdown raporun yazılacağı dosya (varsayılan: stdout)")
    a.add_argument("--sadece", help="yalnız bu maddeleri çalıştır, virgülle (örn. K1,K2)")
    a.add_argument("--depo-koku", type=Path, default=DEPO_KOKU, help="K4 taraması, varsayılan sözleşme, K2'nin kurulları ve K5'in jeton sınırı (gateway/src/uretilen/manifestler.json) için depo kökü")
    a.add_argument("--sozlesme", type=Path, help="contract/araclar.json yolu (varsayılan: <depo-koku>/contract/araclar.json)")
    a.add_argument("--gunluk-bekleme", type=bekleme_sn, default=GUNLUK_BEKLEME_VARSAYILAN, help=f"K5/K7: wrangler tail çıktısını okumadan önce beklenecek saniye (varsayılan {GUNLUK_BEKLEME_VARSAYILAN:g})")
    a.add_argument("--zaman-asimi", type=zaman_asimi_sn, default=ZAMAN_ASIMI_VARSAYILAN, help="tek MCP isteği zaman aşımı (sn)")
    return a


def _stderr(metin: str) -> None:
    print(metin, file=sys.stderr, flush=True)


def _konsolu_utf8() -> None:
    """Windows konsolu (cp1254/cp1252) Türkçe karakterleri ve '≡' gibi imleri yazamayabilir: çıktı UTF-8'e alınır (yazılamayanlar '?' olur)."""
    for akis in (sys.stdout, sys.stderr):
        try:
            akis.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass


def main(argv: list[str] | None = None) -> int:
    _konsolu_utf8()
    a = _argumanlar().parse_args(argv)
    if a.k3:
        _stderr("uyarı: --k3 kullanımdan kalktı: K3 artık işçi yeniden başlatma gerektirmez ve her zaman çalışır (bayrak yok sayıldı).")
    if a.isci_gunlugu is not None:
        _stderr("uyarı: --isci-gunlugu kullanımdan kalktı: TR işçisi emekli; K5/K7 yalnız --tail-dosyasi (wrangler tail) ile kanıt arar (bayrak yok sayıldı).")
    if a.token is not None:
        _stderr(
            f"hata: --token bayrağı kaldırıldı: komut satırındaki değer kabuk geçmişine ve süreç listesine girer. Token'ı {TOKEN_ORTAMI} ortam değişkeniyle verin. "
            "Komut satırına yazdığınız token sızmış sayılmalı: yenileyin."
        )
        return CIKIS_KULLANIM
    token = (os.environ.get(TOKEN_ORTAMI) or "").strip()
    if not token:
        _stderr(f"hata: token yok. {TOKEN_ORTAMI} ortam değişkenini ayarlayın.")
        return CIKIS_KULLANIM
    if not (token.isascii() and token.isprintable() and " " not in token):
        _stderr("hata: token geçersiz karakter içeriyor (boşluk, satır sonu ya da ASCII dışı).")
        return CIKIS_KULLANIM
    secilen = list(TUM_K)
    if a.sadece:
        secilen = [k.strip().upper() for k in a.sadece.split(",") if k.strip()]
        bilinmeyen = [k for k in secilen if k not in TUM_K]
        if bilinmeyen or not secilen:
            _stderr(f"hata: bilinmeyen madde: {', '.join(bilinmeyen) or '(boş)'}; geçerli: {', '.join(TUM_K)}")
            return CIKIS_KULLANIM
    try:
        istemci = MCPIstemci(a.mcp_url, token, zaman_asimi=a.zaman_asimi)
    except MCPHatasi as h:
        _stderr(f"hata: {h}")
        return CIKIS_KULLANIM
    sozlesme = a.sozlesme or (a.depo_koku / "contract" / "araclar.json")

    def agi_kullanir(kod: str) -> bool:
        """Madde kapıya sorgu atacak mı? (ELLE ön koşulları ağa çıkmadan sonuçlanır.)"""
        return kod in ("K1", "K2", "K3") or (kod in ("K5", "K7") and a.tail_dosyasi is not None)

    ag_gerekli = any(agi_kullanir(k) for k in secilen)
    baslatma_hatasi: str | None = None
    if ag_gerekli:
        try:
            istemci.baslat()
        except MCPHatasi as h:
            baslatma_hatasi = f"MCP oturumu açılamadı: {h}"

    def sar(kod: str, islev) -> KSonuc:
        if baslatma_hatasi is not None and agi_kullanir(kod):
            return KSonuc(kod, BASLIKLAR[kod], KALDI, "MCP oturumu açılamadı", [baslatma_hatasi])
        try:
            return islev()
        except MCPHatasi as h:
            return KSonuc(kod, BASLIKLAR[kod], KALDI, "MCP iletişim hatası", [str(h)])
        except Exception as h:  # noqa: BLE001  ileti yazılmaz: sorgu/token sızmasın
            return KSonuc(kod, BASLIKLAR[kod], KALDI, f"beklenmeyen hata ({type(h).__name__})", [])

    islemler = {
        "K1": lambda: k1_sozlesme(istemci, sozlesme),
        "K2": lambda: k2_kaynaklar(istemci, a.depo_koku),
        "K3": lambda: k3_hata_yollari(istemci),
        "K4": lambda: k4_tarama(a.depo_koku),
        "K5": lambda: k5_hiz(istemci, a.tail_dosyasi, depo_koku=a.depo_koku, gunluk_bekleme=a.gunluk_bekleme),
        "K6": k6_ajan,
        "K7": lambda: k7_sizinti(istemci, a.tail_dosyasi, depo_koku=a.depo_koku, gunluk_bekleme=a.gunluk_bekleme),
    }
    sonuclar = {}
    try:
        for kod in KOSU_SIRASI:
            if kod not in secilen:
                continue
            if kod == "K5" and sonuclar and agi_kullanir(kod):
                # Önceki maddenin `gonderildi` satırı K5 penceresine (başlangıçtan 1 sn öncesi; saat farkı da 1 sn olabilir) düşüp tail'in kaçırdığı bir satırın yerini doldurmasın.
                time.sleep(2 * PENCERE_ONCE_SN)
            sonuclar[kod] = sar(kod, islemler[kod])
    finally:
        istemci.kapat()
    sirali = [sonuclar[k] for k in TUM_K if k in sonuclar]
    zaman = _simdi().isoformat(timespec="seconds")
    rapor = rapor_uret(sirali, istemci.kapi if a.host_yaz else KAPI_YER_TUTUCUSU, zaman)
    if a.cikti is not None:
        a.cikti.parent.mkdir(parents=True, exist_ok=True)
        a.cikti.write_text(rapor, encoding="utf-8", newline="\n")
        for s in sirali:
            print(f"{s.kod} {s.sonuc} — {s.ozet}")
        print(f"rapor: {a.cikti}")
    else:
        print(rapor, end="")
    return cikis_kodu(sirali)


if __name__ == "__main__":
    sys.exit(main())
