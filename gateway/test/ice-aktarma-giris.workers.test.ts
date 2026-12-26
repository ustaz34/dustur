// İçe aktarma Worker'ının girişi (src/ice-aktarma-giris.ts; wrangler.ice-aktarma.jsonc): üç Workflow sınıfı + 404 `fetch`. Yapılandırma denetimleri: dagitim-yapilandirma.test.ts.

import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { describe, expect, test } from "vitest";

import { KararSayimi, type KararSayimiYuku } from "../src/arsiv/ice-aktarma/karar-sayimi";
import { KorpusIceAktarma } from "../src/arsiv/ice-aktarma/korpus";
import { MevzuatTohum } from "../src/arsiv/ice-aktarma/mevzuat-tohum";
import * as giris from "../src/ice-aktarma-giris";

describe("ice-aktarma-giris", () => {
  test("yalniz_uc_workflow_sinifi_ve_varsayilan_fetch_disa_aktarilir", () => {
    expect(Object.keys(giris).sort()).toEqual(["KararSayimi", "KorpusIceAktarma", "MevzuatTohum", "default"]);
    expect(giris.KorpusIceAktarma).toBe(KorpusIceAktarma);
    expect(giris.MevzuatTohum).toBe(MevzuatTohum);
    expect(giris.KararSayimi).toBe(KararSayimi);
    for (const sinif of [KorpusIceAktarma, MevzuatTohum, KararSayimi]) expect(Object.getPrototypeOf(sinif).name).toBe("WorkflowEntrypoint");
  });

  test("karar_sayimi_sinifi_yuku_govdeye_verir", async () => {
    const olay = { payload: { is: "say", surum: "k" }, instanceId: "ornek" } as unknown as WorkflowEvent<KararSayimiYuku>;
    const hata = await KararSayimi.prototype.run.call({ env: {} } as unknown as KararSayimi, olay, {} as WorkflowStep).then(() => null, (e: unknown) => e);
    expect(hata).toBeInstanceOf(NonRetryableError);
    expect((hata as Error).message).toBe("karar_sayimi_yuk_gecersiz: surum");
  });

  test("her_http_istegi_404_alir_genel_yuzey_yok", async () => {
    // `fetch` istek ve ortamı okumaz: yöntem, yol ya da başlık ne olursa olsun yanıt aynıdır.
    const yanit = await giris.default.fetch();
    expect(yanit.status).toBe(404);
    expect(await yanit.text()).toBe("Not Found");
    // Yalnız `fetch` vardır: zamanlanmış/kuyruk/e-posta işleyicisi yok (tetikleyici tanımlı da değil).
    expect(Object.keys(giris.default)).toEqual(["fetch"]);
  });

  test("kapi_girisi_workflow_siniflarini_disa_aktarmaz", async () => {
    const kapi = await import("../src/index");
    expect(kapi).not.toHaveProperty("KorpusIceAktarma");
    expect(kapi).not.toHaveProperty("MevzuatTohum");
    expect(kapi).not.toHaveProperty("KararSayimi");
  });
});
