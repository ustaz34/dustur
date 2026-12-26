// Arşiv Görev 0 ölçüm yürütücüsü. Kullanım: node kosu.mjs <adım> [bağımsız değişkenler]. Ayrıntı: README.md
const [adim, ...argumanlar] = process.argv.slice(2);
const adimlar = {
  "satir-gruplari": async () => (await import("./adim-satir-gruplari.mjs")).satirGruplari(),
  "kaynak-kur": async () => (await import("./adim-kaynak.mjs")).kaynakKur(),
  dagit: async (...a) => (await import("./adim-kaynak.mjs")).dagit(...a),
  temizle: async () => (await import("./adim-kaynak.mjs")).temizle(),
  "d1-yaz": async () => (await import("./adim-indeks.mjs")).d1Yaz(),
  "gomme-kalibrasyon": async (...a) => (await import("./adim-indeks.mjs")).gommeKalibrasyon(...a),
  "vektor-yaz": async (...a) => (await import("./adim-indeks.mjs")).vektorYaz(...a),
  "vektor-bekle": async (...a) => (await import("./adim-indeks.mjs")).vektorBekle(...a),
  "yazma-olc": async (...a) => (await import("./adim-yazma.mjs")).yazmaOlc(...a),
  "yazma-dogrula": async () => (await import("./adim-yazma.mjs")).yazmaDogrula(),
  "ara": async () => (await import("./adim-degerlendir.mjs")).araCalistir(),
  "rerank-calistir": async (...a) => (await import("./adim-degerlendir.mjs")).rerankCalistir(a),
  "eslilik": async () => (await import("./adim-degerlendir.mjs")).eslilikYaz(),
  hesapla: async () => (await import("./adim-degerlendir.mjs")).hesapla(),
  "sonuc-derle": async () => (await import("./sonuc-derle.mjs")).sonucDerle(),
  maliyet: async () => console.log(JSON.stringify((await import("./maliyet.mjs")).maliyetHesapla(), null, 1)),
  "bellek-dene": async () => (await import("./adim-bellek.mjs")).bellekDene(),
  "veri-hazirla": async () => (await import("./adim-veri.mjs")).veriHazirla(),
  "yargitay-varlik": async () => (await import("./adim-yargitay.mjs")).yargitayVarlik(),
  "aym-varlik": async () => (await import("./adim-aym.mjs")).aymVarlik(),
  "mevzuat-varlik": async () => (await import("./adim-mevzuat.mjs")).mevzuatVarlik(),
};
if (!adim || !adimlar[adim]) {
  console.error(`adımlar: ${Object.keys(adimlar).join(", ")}`);
  process.exit(2);
}
await adimlar[adim](...argumanlar);
