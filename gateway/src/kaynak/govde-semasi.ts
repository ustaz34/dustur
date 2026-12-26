// Gövde şemalarını (`sema.ts` ve üretilmiş doğrulayıcılar) kaynağa gidilirken yükler. Pakette bu modülün yerine `src/govde-semasi-ayri.mjs` geçer (wrangler.jsonc `alias`): doğrulayıcılar betiği ≈98 KiB büyütürdü.

/** Söz saklanmaz: yarıda kalan `import()` sıfırlanan bağlamla ölür (`pdf.ts` `pdfjsYukle`). */
export const semaYukle = async (): Promise<typeof import("./sema")> => await import("./sema");
