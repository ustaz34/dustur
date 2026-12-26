// `karar_getir` yanıtındaki `dayanak_durumu`: ilk sayfada vardır, uyarısı ipucunu değiştirir, denetim düşünce karar yine döner. Metinler sentetiktir; ağ yoktur.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { kararGetirZarfi } from "../../src/araclar/karar";
import { NOTLAR } from "../../src/dayanak/durum";
import type { FederasyonBaglami } from "../../src/federasyon";
import { kunyeKaydet } from "../../src/kunye-onbellek";
import { Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { baglamEnv, DB, hataliDb, kanun, karar, sahteBaglam, temizle, yazBelge } from "../arsiv/sicak-ortak";

const ab = sahteBaglam();
const KARAR = karar({ kimlik: "yargitay:DAYANAK1", daire: "9. Hukuk Dairesi", esas_no: "2021/512", karar_no: "2022/880", karar_tarihi: "2022-05-10", tr_uri: "tr://yargitay/9-hukuk-dairesi/2021-512/2022-880" });
const METIN = ["6698 sayılı Kanunun 6. maddesi uyarınca inceleme yapılmıştır.", ...Array.from({ length: 40 }, (_, i) => `${i + 1}. paragraf: dosyadaki belgeler incelenmiş, taraf beyanları değerlendirilmiştir.`), "Hüküm: Temyiz isteminin reddine karar verildi."].join("\n\n");

function baglam(ek: Partial<FederasyonBaglami> = {}): FederasyonBaglami {
  const bekci = { cagir: () => Promise.reject(new Error("canlıya gidilmemeli")), durum: async () => ({ devre: "kapali" as const, son_kanarya: {} }) };
  return { env, manifestler: aktifJson, bekci: () => bekci, saat: { simdi: () => Date.now(), bekle: () => new Promise<void>(() => undefined) }, arkaPlan: () => undefined, arsiv: ab, ...ek };
}
const getir = (girdi: Record<string, unknown> = {}, ek: Partial<FederasyonBaglami> = {}): Promise<Zarf> => kararGetirZarfi(baglam(ek), { kimlik: KARAR.kimlik, ...girdi });

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  await temizle();
  await yazBelge(ab, KARAR, METIN);
  await kunyeKaydet(env, [KARAR]);
});
const maddeYaz = (not: string) => yazBelge(ab, kanun("6698"), `Madde 6 – (1) Tanım.\n(3) (${not}) Veri işlenmesi yasaktır.\nMadde 7 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.`, { vektorle: false });

describe("karar_getir dayanak_durumu", () => {
  test("ilk_sayfada_alan_var_devaminda_yok", async () => {
    await maddeYaz("Değişik:2/3/2024-7499/33 md.");
    const z1 = await getir({ depth: "full", max_tokens: 200 });
    expect(z1.belgeler[0]!.dayanak_durumu).toMatchObject({ toplam_madde: 1, maddeler: [{ kanun_no: "6698", madde: "6", durum: "karardan_sonra_degisti" }] });
    const z2 = await getir({ depth: "full", max_tokens: 200, devam_imleci: z1.belgeler[0]!.devam_imleci });
    expect(z2.belgeler[0]!.metin).not.toBe("");
    expect(z2.belgeler[0]).not.toHaveProperty("dayanak_durumu");
    expect(z2.uyari).not.toContain("underlying_norm_amended");
  });

  test("uyari_varsa_ipucu_proceed_with_caveat", async () => {
    await maddeYaz("Değişik:2/3/2024-7499/33 md.");
    const z = await getir();
    expect(z.uyari).toContain("underlying_norm_amended");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    await temizle();
    await yazBelge(ab, KARAR, METIN);
    await maddeYaz("Değişik:2/3/2018-7100/33 md.");
    const eski = await getir();
    expect(eski.belgeler[0]!.dayanak_durumu!.maddeler[0]!.durum).toBe("not_bulunamadi");
    expect(eski.uyari).toEqual([]);
    expect(eski.agent_action_hint).toBe("auto_proceed");
  });

  test("goruntulenen_sayfaya_degil_kararin_tam_metnine_bakilir", async () => {
    await temizle();
    await maddeYaz("Değişik:2/3/2024-7499/33 md.");
    await yazBelge(ab, KARAR, METIN.replace("6698 sayılı Kanunun 6. maddesi uyarınca", "Dosya üzerinden").replace("reddine", "6698 sayılı Kanunun 6. maddesi uyarınca reddine"));
    const z = await getir({ depth: "full", max_tokens: 200 });
    expect(z.belgeler[0]!.metin).not.toContain("6698");
    expect(z.belgeler[0]!.dayanak_durumu!.maddeler).toMatchObject([{ kanun_no: "6698", madde: "6", durum: "karardan_sonra_degisti" }]);
  });

  test("denetim_dusunce_karar_yine_doner", async () => {
    await maddeYaz("Değişik:2/3/2024-7499/33 md.");
    // Karar metni de `parca`dan okunur: yalnız dayanak sorgusu düşürülür.
    const { db, vurulan } = hataliDb(DB, /FROM parca[^]*json_each/);
    const z = await getir({ depth: "full" }, { arsiv: sahteBaglam({ env: baglamEnv(db) }) });
    expect(vurulan.sayi).toBe(1);
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.metin).toContain("40. paragraf");
    expect(z.belgeler[0]!.dayanak_durumu).toBeNull();
    expect(z.sorgu_yorumu.notlar).toContain(NOTLAR.hata);
    expect(z.uyari).toEqual([]);
  });
});
