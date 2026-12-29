// Tur 31: `kurum` alanı kısa adın yanında tam adı ve harf farklarını da tanır (kapalı tablo).
import { describe, expect, test } from "vitest";

import { kurumAdiniCoz } from "../src/kurum-takma-adlari";
import { LISTE_KURUMLARI, listeAyari } from "../src/kurumlar";
import { manifestler } from "../src/manifestler";

const coz = (ad: string): string => kurumAdiniCoz(ad, manifestler);

describe("kurumAdiniCoz", () => {
  test.each([
    ["KVKK", "kvkk"],
    ["Kişisel Verileri Koruma Kurulu", "kvkk"],
    ["KİŞİSEL VERİLERİ KORUMA KURUMU", "kvkk"],
    ["kisisel verileri koruma kurulu", "kvkk"],
    ["RTÜK", "rtuk"],
    ["Radyo ve Televizyon Üst Kurulu", "rtuk"],
    ["Reklam Kurulu", "reklam"],
    ["Rekabet Kurumu", "rekabet"],
    ["Sermaye Piyasası Kurulu", "spk"],
    ["YÖK", "yuksekogretim"],
    ["Yükseköğretim Kurulu", "yuksekogretim"],
    ["HSK", "hsk"],
    ["Hakimler ve Savcılar Kurulu", "hsk"],
    ["TİHEK", "tihek"],
    ["KGK", "kgk"],
    ["TBB", "tbb"],
    ["Türkiye Barolar Birliği", "tbb"],
    ["Bilgi Edinme Değerlendirme Kurulu", "bedk"],
    ["Bursa Büyükşehir Belediyesi", "bursabelediye"],
    ["Gaziantep Belediyesi", "gaziantepbelediye"],
    ["Şanlıurfa Valiliği", "sanliurfavalilik"],
    ["GİB", "gib"],
    ["Kamu İhale Kurumu", "kik"],
    [" kvkk ", "kvkk"],
  ])("%s → %s", (ad, kimlik) => {
    expect(coz(ad)).toBe(kimlik);
  });

  // EPDK manifestte yoktur; `bedk` Bilgi Edinme Değerlendirme Kurulu'dur, BDDK değil.
  test.each(["EPDK", "Enerji Piyasası Düzenleme Kurulu", "kvk", "Bursa", "Kurul", "Rekabet Kurulu Başkanlığı", "x".repeat(64)])("tanınmayan ad olduğu gibi kalır: %s", (ad) => {
    expect(coz(ad)).toBe(ad);
  });

  test("her liste kurumunun manifestteki adı kendi kimliğine çözülür", () => {
    for (const kurum of LISTE_KURUMLARI) expect(coz(listeAyari(kurum, manifestler)!.kurum), kurum).toBe(kurum);
  });
});
