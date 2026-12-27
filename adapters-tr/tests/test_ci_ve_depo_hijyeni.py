"""CI ve depo hijyeni: K4 (TLS doğrulaması hiçbir yerde kapatılmaz) desenleri ve kapsamı, gitleaks, CODEOWNERS, `.gitignore`.

Son inceleme 4/5: K4 taraması dardı (yalnız bir kapatma biçimini yakalıyordu; Dockerfile, yaml, toml, `.github`, `docs` taranmıyordu), CI'da sır taraması,
`timeout-minutes`, CODEOWNERS ve dependabot yoktu, `.gitignore` `.env` ve `.dev.vars.*` gibi sır dosyalarını kapsamıyordu.

BU DOSYA K4 DESENLERİNİ DÜZ YAZMAZ: örnek ihlaller parçalardan birleştirilir (aksi halde K4 taraması bu dosyada kendini yakalardı). Desenlerin tek yeri
`.github/k4-desenler.txt`'dir; buradaki testler o dosyayı okur. Hiçbir test ağa çıkmaz ve hiçbir süreç başlatmaz.
"""

import re
import subprocess
from pathlib import Path

import pytest

from hukuk_tr.manifest import yaml_oku

KOK = Path(__file__).resolve().parents[2]
DESEN_DOSYASI = KOK / ".github" / "k4-desenler.txt"
CI = KOK / ".github" / "workflows" / "ci.yml"


def _b(*parcalar: str) -> str:
    """Parçaları birleştirir: kaynak metinde desene uyan bir dizgi bulunmasın."""
    return "".join(parcalar)


def _desenler() -> list[re.Pattern[str]]:
    metin = DESEN_DOSYASI.read_text(encoding="utf-8")
    return [re.compile(satir) for satir in metin.splitlines() if satir.strip()]


def _yakalanir(satir: str) -> bool:
    return any(d.search(satir) for d in _desenler())


# --- K4 desenleri -----------------------------------------------------------------------------------


def test_desen_dosyasinda_aciklama_satiri_yok():
    """`grep -f` her satırı desen sayar: `#` ile başlayan bir 'açıklama' satırı o metni desen yapar ve boş satır HER ŞEYİ yakalar (CI'yı kalıcı kırar)."""
    satirlar = DESEN_DOSYASI.read_text(encoding="utf-8").splitlines()
    assert satirlar, "desen dosyası boş"
    assert all(s.strip() and not s.lstrip().startswith("#") for s in satirlar)
    assert not any("\t" in s for s in satirlar)
    assert len(set(satirlar)) == len(satirlar), "yinelenen desen"


IHLALLER = [
    # Python istemcileri
    _b("ver", "ify = Fal", "se"),
    _b("requests.get(url, ver", "ify=Fal", "se)"),
    _b("client = httpx.Client(ver", "ify=0)"),
    _b("ver", "ify_ssl = Fal", "se"),
    _b("ver", "ify=None"),
    _b("session.ver", "ify_peer = Fal", "se"),
    _b('{"ver', 'ify": fal', 'se}'),
    _b("ver", "ify: false"),
    _b("aiohttp.get(url, s", "sl=Fal", "se)"),
    _b("urllib3.disable", "_warnings()"),
    _b("warnings.simplefilter('ignore', urllib3.exceptions.Insecure", "RequestWarning)"),
    _b("ssl._create_default_", "https_context = ssl._create_unver", "ified_context"),
    _b("ctx.check_host", "name = Fal", "se"),
    _b("ctx.verify_mode = ssl.CERT", "_NONE"),
    _b("ctx.options |= ssl.OP_LEGACY_SERVER", "_CONNECT"),
    # Node istemcileri
    _b("new https.Agent({ reject", "Unauthorized: fal", "se })"),
    _b("tls.connect({ check", "ServerIdentity: () => undefined })"),
    _b('process.env.NODE_TLS_REJECT', '_UNAUTHORIZED = "0"'),
    # iş akışı/Docker/kabuk
    _b("        NODE_TLS_REJECT", "_UNAUTHORIZED: 0"),
    _b("RUN cu", "rl -k https://ornek.test/x"),
    _b("RUN cu", "rl -fsS", "k https://ornek.test/x"),
    _b("  run: cu", "rl --insec", "ure https://ornek.test/x"),
    _b("RUN wg", "et --no-check-", "certificate https://ornek.test/x"),
    _b("npm config set strict-ssl=fal", "se"),
    _b("npm config set strict-ssl fal", "se"),  # boşluklu biçim (yeniden inceleme 3, Y-M8)
    _b("yarn config set strict-ssl  fal", "se"),
    _b("export GIT_SSL", "_NO_VERIFY=1"),
    _b("git config http.ssl", "Verify false"),
    _b("export PYTHONHTTPS", "VERIFY=0"),
    _b("tls.Config{Insecure", "SkipVerify: true}"),
]

ZARARSIZLAR = [
    "verify=True",
    "client = httpx.Client(verify=ctx)",
    "verify = certifi.where()",
    "ctx = ssl.create_default_context(cafile=certifi.where())",
    '"ssl_verify_result": 0',  # curl'ün 'doğrulama tamam' kodu: kapatma değil
    "verify_result = 0",
    "RUN curl -fsSL https://ornek.test/x -o /tmp/x",
    "curl --max-time 5 --keepalive-time 3 https://ornek.test/x",
    "curl -K ayar.cfg https://ornek.test/x",
    "wget --quiet https://ornek.test/x",
    "key = load_key()",  # `k` harfi içeren sıradan sözcükler
    "ssl_context = build()",
]


@pytest.mark.parametrize("satir", IHLALLER)
def test_ihlal_ornekleri_yakalanir(satir):
    assert _yakalanir(satir), f"K4 deseni yakalamıyor: {satir!r}"


@pytest.mark.parametrize("satir", ZARARSIZLAR)
def test_zararsiz_satirlar_yakalanmaz(satir):
    assert not _yakalanir(satir), f"K4 deseni yanlış pozitif verdi: {satir!r}"


def test_ihlal_ornekleri_bu_dosyada_duz_yazilmamis():
    """Örnekler parçalı yazılmış olmalı: bu test dosyası da K4 kapsamındadır."""
    kaynak = Path(__file__).read_text(encoding="utf-8")
    for d in _desenler():
        for i, satir in enumerate(kaynak.splitlines(), 1):
            assert not d.search(satir), f"{Path(__file__).name}:{i} K4 desenine uyuyor: {satir.strip()[:60]}"


# --- K4 CI kapsamı ----------------------------------------------------------------------------------


def _k4_adimi() -> str:
    metin = CI.read_text(encoding="utf-8")
    bas = metin.index("K4 taraması")
    return metin[bas:]


@pytest.mark.parametrize("ek", ["py", "ts", "mts", "cts", "js", "mjs", "cjs", "json", "jsonc", "yaml", "yml", "toml", "sh", "md", "txt"])
def test_k4_taramasi_dosya_turunu_kapsar(ek):
    assert f"--include='*.{ek}'" in _k4_adimi()


def test_k4_taramasi_dockerfile_ve_is_akislarini_kapsar():
    adim = _k4_adimi()
    assert "--include='Dockerfile'" in adim
    # `.github` ve `docs` artık dışarıda bırakılmıyor (iş akışı `env`'ine bir kapatma bayrağı yazılabilirdi)
    assert "--exclude-dir=.github" not in adim
    assert "--exclude-dir=docs" not in adim
    # tek açık dışlama: kuralı anlatan spec/plan belgeleri ve desen dosyasının kendisi
    dislanan = set(re.findall(r"--exclude-dir=(\S+)", adim))
    assert dislanan == {".git", "node_modules", ".venv", ".wrangler", "superpowers"}
    assert re.findall(r"--exclude=(\S+)", adim) == ["k4-desenler.txt"]


def test_k4_taramasi_cikis_kodunu_ayirir():
    adim = _k4_adimi()
    assert "grep -rnEf .github/k4-desenler.txt" in adim
    for kod in ("0)", "1)", "*)"):
        assert kod in adim


# --- CI yapısı --------------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def ci() -> dict:
    return yaml_oku(CI)


def test_her_isin_zaman_asimi_var(ci):
    for ad, is_ in ci["jobs"].items():
        assert isinstance(is_.get("timeout-minutes"), int) and 1 <= is_["timeout-minutes"] <= 45, ad


def test_main_dalinda_onceki_kosu_iptal_edilmez(ci):
    """`cancel-in-progress: true` main'e arka arkaya iki push'ta ilk koşuyu iptal eder: yalnız PR dalları iptal edilir."""
    iptal = ci["concurrency"]["cancel-in-progress"]
    assert iptal is not True
    assert "refs/heads/main" in str(iptal) and "!=" in str(iptal)


def test_izinler_salt_okunur(ci):
    assert ci["permissions"] == {"contents": "read"}
    for ad, is_ in ci["jobs"].items():
        for anahtar, deger in (is_.get("permissions") or {}).items():
            assert deger == "read", (ad, anahtar)


def test_gitleaks_isi_var_ve_tam_gecmisi_tarar(ci):
    is_ = ci["jobs"]["gitleaks"]
    adimlar = is_["steps"]
    checkout = next(a for a in adimlar if str(a.get("uses", "")).startswith("actions/checkout"))
    assert checkout["with"]["fetch-depth"] == 0  # tarih taranır; sığ klonda eski sızıntı kaçar
    aksiyon = next(a for a in adimlar if str(a.get("uses", "")).startswith("gitleaks/gitleaks-action"))
    assert aksiyon["env"]["GITLEAKS_CONFIG"] == ".github/gitleaks.toml"


def test_gitleaks_yapilandirmasi_yalniz_yapay_test_anahtarini_izinli_sayar():
    metin = (KOK / ".github" / "gitleaks.toml").read_text(encoding="utf-8")
    assert "useDefault = true" in metin  # varsayılan kural kümesi korunur
    yollar = re.findall(r"'''([^']+)'''", metin)
    assert yollar == [r"gateway/test/fixtures/tls-koprusu/yaprak\.key\.pem"]
    # izinli dosya gerçekten var ve README'si yapay olduğunu söylüyor
    assert (KOK / "gateway/test/fixtures/tls-koprusu/yaprak.key.pem").is_file()
    assert "Gerçek bir anahtar değildir" in (KOK / "gateway/test/fixtures/tls-koprusu/README.md").read_text(encoding="utf-8")


def test_eylemler_ve_araclar_sabit_surumlu(ci):
    """Yüzer sürüm yok: `setup-uv` ve `setup-node` açık sürüm alır. (Eylemlerin SHA ile sabitlenmesi ağ gerektirir: raporda Park.)"""
    kullanilanlar = [a for is_ in ci["jobs"].values() for a in is_["steps"] if "uses" in a]
    uv = next(a for a in kullanilanlar if a["uses"].startswith("astral-sh/setup-uv"))
    assert re.fullmatch(r"\d+\.\d+\.\d+", str(uv["with"]["version"]))
    node = next(a for a in kullanilanlar if a["uses"].startswith("actions/setup-node"))
    assert re.fullmatch(r"\d+\.\d+\.\d+", str(node["with"]["node-version"]))


def test_sure_ve_kabul_denetimleri_ciya_bagli(ci):
    """`--kontrol` bayat doğrulamayı ve eksik bayram yılını görmez, `--hepsi` görür; o adım sondadır, gün dolunca test sonuçlarını örtmez. Kabul betiklerinin testleri de CI'da koşar."""
    kapi = [str(a.get("run", "")).strip() for a in ci["jobs"]["gateway"]["steps"]]
    assert "npm run sureler -- --kontrol" in kapi
    assert kapi[-1] == "npm run sureler -- --hepsi"
    python = [str(a.get("run", "")) for a in ci["jobs"]["adapters-tr"]["steps"]]
    assert any(k.endswith("pytest ../tools/kabul") for k in python)


def test_ci_yorumlari_arac_sayisini_sabitlemez():
    """`contract/araclar.json` büyür; yorumdaki '13 aracın' gibi sayılar bayatlar."""
    assert not re.search(r"\b\d+ aracın\b", CI.read_text(encoding="utf-8"))


# --- CODEOWNERS ve dependabot -----------------------------------------------------------------------


def test_codeowners_politika_ve_manifest_dosyalarini_sahipli_yapar():
    satirlar = [s.split() for s in (KOK / ".github" / "CODEOWNERS").read_text(encoding="utf-8").splitlines() if s.strip() and not s.startswith("#")]
    yollar = {s[0]: s[1:] for s in satirlar}
    for yol in (
        "/docs/izinler/",
        "/docs/olcum/",
        "/sources/",
        "/.github/",
        "/contract/schemas/",
        "/tools/olcum/",
        "/adapters-tr/hukuk_tr/manifest.py",
        "/gateway/test/manifest-uretimi.test.ts",
        # taslak terfi kilidi ve pin listesi (yeniden inceleme 2 N-M7)
        "/kurallar/",
        "/gateway/scripts/kurallar.mjs",
        "/gateway/scripts/kurallar-kart.mjs",
        "/gateway/scripts/kurallar-baglanti.mjs",
        "/gateway/scripts/kurallar-ajv.mjs",
        "/gateway/scripts/kural-dogrula.mjs",
        "/gateway/scripts/kural-dogrula/",
        "/gateway/test/uyum/kural-gecisleri.test.ts",
        # giriş, izinli adres denetimi, TLS köprüsü ve bağımlılık kilidi
        "/gateway/src/erisim.ts",
        "/gateway/src/authorize.ts",
        "/gateway/src/index.ts",
        "/gateway/src/kaynak/istemci.ts",
        "/gateway/src/kaynak/kopru.ts",
        "/gateway/src/bekci.ts",
        "/gateway/kaplar/",
        "/gateway/wrangler*.jsonc",
        "/gateway/package-lock.json",
    ):
        assert yol in yollar and yollar[yol], yol
        assert all(sahip.startswith("@") for sahip in yollar[yol])
    for yol in yollar:  # yeniden adlandırılan dosyanın koruması sessizce kalkmasın
        assert any(KOK.glob(yol.strip("/"))), yol
    # izin belgelerinin sahibi, kapıyı geçmesi gereken ajanların sahibi olamaz: yalnız insan hesabı
    assert not any("[bot]" in sahip or "claude" in sahip.lower() for sahipler in yollar.values() for sahip in sahipler)


def test_dependabot_eylemleri_ve_paketleri_izler():
    veri = yaml_oku(KOK / ".github" / "dependabot.yml")
    assert veri["version"] == 2
    ekosistemler = {u["package-ecosystem"]: u for u in veri["updates"]}
    assert {"github-actions", "npm", "uv", "docker"} <= set(ekosistemler)
    assert ekosistemler["github-actions"]["directory"] == "/"
    assert ekosistemler["npm"]["directory"] == "/gateway"
    assert ekosistemler["uv"]["directory"] == "/adapters-tr"
    # Köprünün taban imajı özetle sabittir: onu izleyen bir güncelleme yolu yoksa güvenlik yaması almaz.
    assert ekosistemler["docker"]["directory"] == "/gateway/kaplar/tls-koprusu"
    # Yalnız ANA SÜRÜM önerisi yok sayılır (son inceleme 3 S3-M2). Kural silinirse Dependabot en yüksek etiketi (bugün Node 26) önerir ve Node 22'nin yamaları hiç önerilmez;
    # `update-types` düşerse kural Node 22'nin yamaları dâhil BÜTÜN önerileri susturur.
    assert ekosistemler["docker"]["ignore"] == [{"dependency-name": "node", "update-types": ["version-update:semver-major"]}]


# --- .gitignore -------------------------------------------------------------------------------------


def _ignore_mu(yol: str) -> bool:
    sonuc = subprocess.run(["git", "check-ignore", "-q", "--no-index", yol], cwd=KOK, capture_output=True, check=False)  # noqa: S603, S607
    return sonuc.returncode == 0


@pytest.mark.parametrize(
    "yol",
    [
        ".env",
        ".env.local",
        "gateway/.env",
        "gateway/.dev.vars",
        "gateway/.dev.vars.uretim",
        "gateway/wrangler.yerel.jsonc",
        "gateway/kaplar/tls-koprusu/wrangler.yerel.jsonc",
        "tools/arsiv-olcum/olcum-worker/wrangler.yerel.jsonc",
        ".claude/settings.local.json",
        ".claude/hooks/ornek.js",
        "err.txt",
        "gateway/.vitest/json/output.json",
        "gateway/tail.txt",
        "gateway/tail-2.txt",
        "kabul-raporu.md",
        "kabul-raporu-2026-12-22.md",
    ],
)
def test_gitignore_hassas_dosyalari_kapsar(yol):
    assert _ignore_mu(yol), yol


@pytest.mark.parametrize("yol", [".env.example", "gateway/wrangler.jsonc", "gateway/test/fixtures/tls-koprusu/yaprak.key.pem"])
def test_gitignore_izlenenleri_gizlemez(yol):
    """Bilinçli izlenen dosyalar (yapay test PEM'i dahil) yok sayılmamalı."""
    assert not _ignore_mu(yol), yol
