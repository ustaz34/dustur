// uyum testleri için ortak yardımcılar (test dosyası değildir; vitest yalnız *.test.ts koşar).

import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ValidateFunction } from "ajv/dist/2020.js";

import { kuralDogrulayicilari } from "../../scripts/kurallar-ajv.mjs";

export const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const DEPO_KOKU = join(GATEWAY, "..");
export const SEMA_DIZINI = join(DEPO_KOKU, "contract", "schemas");
export const BETIK = join(GATEWAY, "scripts", "kurallar.mjs");
/** İçinde `kurallar/` olan fikstür kökü (`--kok` ile verilir). */
export const FIKSTUR_KOKU = join(GATEWAY, "test", "uyum", "fixtures");

// Alt süreç testleri: her çağrı `node scripts/kurallar.mjs`'i SENKRON başlatır. Boştaki makinede ~0,2 sn; ağır yükte (paralel vitest/derleme) onlarca kat
// yavaşlayabilir. Süre sınırları yük payıdır; takılan süreç `timeout` ile ayrıca kesilir. Test sınırı TOPLAMI kapsar: bir test 20'den çok süreci art arda başlatabilir (N-7c: yük altında 60 sn yetmedi).
export const ALT_SUREC_TEST_ZAMAN_ASIMI_MS = 300_000;
export const ALT_SUREC_ZAMAN_ASIMI_MS = 50_000;

export const calistir = (...argumanlar: string[]) =>
  spawnSync(process.execPath, [BETIK, ...argumanlar], { cwd: GATEWAY, encoding: "utf-8", timeout: ALT_SUREC_ZAMAN_ASIMI_MS });

/** Satır sonu normalleştirilmiş dosya içeriği (Windows'ta autocrlf CRLF bırakabilir). */
export const oku = (yol: string): string => readFileSync(yol, "utf-8").replace(/\r\n/g, "\n");

/**
 * Bağımsız inceleme bekleyen (`celiski_taramasi: yapilmadi`) kural ikiden çok mu? Çoksa `uyum_kontrol`ün «çelişki taraması kısmi» notu «yanıttaki kuralların hepsi» diyemez, on ad ve bir ek cümle yazar
 * (≈ 800 bayt; `KISMI_AYRIK_AZAMI`, src/araclar/uyum.ts). Dolu yanıtta bu yer bir özetten ya da ad listesinden çıkar: böyle hâllerin beklentisi buna bağlanır, inceleme bitince kendiliğinden eskisine döner.
 */
export const incelemeNotuUzun = (kurallar: readonly { durum: string; celiski_taramasi: string }[]): boolean => kurallar.filter((r) => r.durum !== "taslak" && r.celiski_taramasi === "yapilmadi").length > 2;

const gecici: string[] = [];
export const geciciTemizle = (): void => {
  for (const dizin of gecici.splice(0)) rmSync(dizin, { recursive: true, force: true });
};

/** Fikstür kökünün (kurallar/ + .inceleme.md) geçici kopyası; testler üzerinde oynar, fikstürler değişmez. */
export const fiksturKopyala = (): string => {
  const dizin = mkdtempSync(join(tmpdir(), "kurallar-derleyici-"));
  gecici.push(dizin);
  cpSync(FIKSTUR_KOKU, dizin, { recursive: true });
  return dizin;
};

export const geciciDizin = (): string => {
  const dizin = mkdtempSync(join(tmpdir(), "uyum-"));
  gecici.push(dizin);
  return dizin;
};

// --- JSON Şema doğrulayıcıları ---------------------------------------------------------------------------------------
// `scripts/kurallar.mjs` ile AYNI modül ve ayarlar (scripts/kurallar-ajv.mjs): ayrı bir Ajv yapılandırması yoktur.

const dogrulayicilar = kuralDogrulayicilari();
export const profilSemasi = dogrulayicilar.profilSemasi;
export const kuralSemasi = dogrulayicilar.kuralSemasi;
export const ajvProfil: ValidateFunction = dogrulayicilar.profil;
export const ajvKural: ValidateFunction = dogrulayicilar.kural;
export const ajvTetik: ValidateFunction = dogrulayicilar.tetik;
export const ajvDayanak: ValidateFunction = dogrulayicilar.dayanak;
export const ajvParametre: ValidateFunction = dogrulayicilar.parametre;
