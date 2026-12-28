// `proje_takip` aboneliğini hatırlatan not: `uyum_kontrol`, `sema_tara`, `kurum_karari_ara` ve `toplu_sorgu` aynı koşulla aynı metni yazar. Yanıtta bir kez geçer: toplu işin satırlarında değil, zarfındadır.

/** Canlı denemede ajan yükümlülüğü okudu ama programı abone etmedi (27 Aralık 2026). */
export const ABONELIK_NOTU =
  'İş bitince bu program mevzuat takibine kayıtlı mı, bakın: proje_takip(islem:"durum"). Değilse abone olun: yetenek_getir(ad:"proje-aboneligi"). Kullanıcı istemediğini söylediyse olmayın.';

/** Yalnız bildirim Worker'ı bağlıysa yazılır; değilse boştur: takip o kurulumda yoktur. */
export const abonelikNotu = (env: object): string[] => ((env as { BILDIRIM?: unknown }).BILDIRIM === undefined ? [] : [ABONELIK_NOTU]);
