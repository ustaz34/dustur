// Eski (el sıkışmalı) MCP yolunun iki açığı, kitaplığın (`agents/mcp`) içine dokunmadan:
//   1. Çağrı sürerken Durable Object sıfırlanırsa (yeniden yayın, tahliye, bellek) POST akışı 200 ile boş kapanır ve istemci zaman aşımına dek bekler: yanıtlanmamış kimliğe JSON-RPC hatası eklenir (`kopanAkisiTamamla`).
//   2. Nesne olmayan `arguments` SDK'da iç hata (-32603) ve ham şema dökümü olur: yeni yoldaki gibi -32602 verilir (`iletiGirisiniDenetle`).

import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

export type Kimlik = string | number;
export type IstekOzeti = { id: Kimlik; arac?: string };

const nesneMi = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const kimlikMi = (v: unknown): v is Kimlik => typeof v === "string" || typeof v === "number";

/** İzlenen kimliğin JSON'u en çok bu kadar karakterdir: daha uzunu yanıtın `PENCERE`sine sığmayabilir, yanıtlandığı görülemeyince sahte hata eklenirdi. */
const KIMLIK_AZAMI = 256;

/** Gövdedeki yanıt bekleyen istekler (tek ileti ya da toplu); bildirim, yanıtlar ve `KIMLIK_AZAMI`yi aşan kimlikli istekler sayılmaz. */
export function istekOzetleri(govde: unknown): IstekOzeti[] {
  return (Array.isArray(govde) ? govde : [govde]).flatMap((i): IstekOzeti[] => {
    if (!nesneMi(i) || typeof i.method !== "string" || !kimlikMi(i.id) || JSON.stringify(i.id).length > KIMLIK_AZAMI) return [];
    const ad = i.method === "tools/call" && nesneMi(i.params) ? i.params.name : undefined;
    return [{ id: i.id, ...(typeof ad === "string" ? { arac: ad } : {}) }];
  });
}

export const KOPUS_ILETISI = "Sunucu bağlantısı yanıt gelmeden koptu (yeniden yayın olabilir); çağrıyı yineleyin.";
export const KOPUS_ILETISI_YAZAN = "Sunucu bağlantısı yanıt gelmeden koptu (yeniden yayın olabilir). İşlem yapılmış olabilir: yinelemeden önce durumuna bakın.";

/** Satırın başından ve sonundan saklanan karakter: kimlik ikisinden birindedir, yanıtın gövdesi biriktirilmez. */
const PENCERE = 512;
const KIMLIK = String.raw`("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)`;
/** Hata yanıtı (ve kimliği önde yazan sonuç): `{"jsonrpc":"2.0","id":…,"error":…`. */
const BASTA = new RegExp(String.raw`^data: \{"jsonrpc":"2\.0","id":${KIMLIK},"(?:result|error)":`);
/** SDK sonucu `{"result":…,"jsonrpc":"2.0","id":…}` sırasıyla yazar. Tırnaklar dizgi içinde kaçışlı olduğundan bu kalıp yalnız en üst düzeyde eşleşir. */
const SONDA = new RegExp(String.raw`,"jsonrpc":"2\.0","id":${KIMLIK}\}$`);

/**
 * SSE yanıtını olduğu gibi geçirir (tamponlamaz); akış `istekler`den birine yanıt vermeden kapanırsa (ya da hata verirse) o kimlik için hata olayı ekler.
 * İstemci akışı kendisi bırakırsa hiçbir şey eklenmez.
 */
export function kopanAkisiTamamla(yanit: Response, istekler: readonly IstekOzeti[], hatalar: (kalan: IstekOzeti[]) => Promise<{ id: Kimlik; mesaj: string }[]>): Response {
  if (yanit.body === null || istekler.length === 0) return yanit;
  const okuyucu = (yanit.body as ReadableStream<Uint8Array>).getReader();
  const cozucu = new TextDecoder();
  const bekleyen = new Map(istekler.map((i) => [JSON.stringify(i.id), i]));
  let bas = "";
  let son = "";
  let olaySiniri = true; // son yazılan bayt boş satır mı?
  let oncekiSatirSonu = true;
  let birakildi = false;

  const satirBitti = (): void => {
    let kimlik = BASTA.exec(bas)?.[1];
    if (kimlik === undefined && (bas.startsWith('data: {"result":') || bas.startsWith('data: {"error":'))) kimlik = SONDA.exec(son)?.[1];
    if (kimlik !== undefined) {
      try {
        bekleyen.delete(JSON.stringify(JSON.parse(kimlik)));
      } catch {
        // çözülemeyen kimlik: yanıtlanmamış sayılır
      }
    }
    bas = "";
    son = "";
  };
  const izle = (metin: string): void => {
    if (metin === "") return;
    olaySiniri = metin.endsWith("\n\n") || (metin === "\n" && oncekiSatirSonu);
    oncekiSatirSonu = metin.endsWith("\n");
    metin.split("\n").forEach((parca, n) => {
      if (n > 0) satirBitti();
      if (bas.length < PENCERE) bas += parca.slice(0, PENCERE - bas.length);
      son = (son + parca.slice(-PENCERE)).slice(-PENCERE);
    });
  };

  const govde = new ReadableStream<Uint8Array>({
    async pull(d) {
      try {
        const { done, value } = await okuyucu.read();
        if (birakildi) return;
        if (!done) {
          izle(cozucu.decode(value, { stream: true }));
          d.enqueue(value);
          return;
        }
      } catch {
        if (birakildi) return;
      }
      const kalan = [...bekleyen.values()];
      const eklenecek = kalan.length === 0 ? [] : await hatalar(kalan);
      if (birakildi) return;
      const olaylar = eklenecek.map(({ id, mesaj }) => `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32603, message: mesaj } })}\n\n`).join("");
      // Yarıda kalan olay varsa önce kapatılır.
      if (olaylar !== "") d.enqueue(new TextEncoder().encode((olaySiniri ? "" : "\n\n") + olaylar));
      d.close();
    },
    cancel(neden) {
      birakildi = true;
      return okuyucu.cancel(neden).catch(() => undefined);
    },
  });
  return new Response(govde, { status: yanit.status, headers: yanit.headers });
}

export const ARGUMAN_ILETISI = "Invalid params: name, arguments. `arguments` bir JSON nesnesi olmalı (null, dizi ya da dizgi olamaz).";

/**
 * Bağlanan taşımanın ileti girişini sarar: nesne olmayan `arguments` sunucuya verilmeden -32602 ile yanıtlanır; iptal bildirimleri `iptal`e yazılır (kopan akışta iptal edilen isteğe hata eklenmez).
 * `sunucu.connect`ten sonra, ilk iletiden önce sarılmış olur.
 */
export function iletiGirisiniDenetle(sunucu: { connect(tasima: Transport): Promise<void> }, iptal: (id: Kimlik) => void): void {
  const bagla = sunucu.connect.bind(sunucu);
  sunucu.connect = async (tasima) => {
    await bagla(tasima);
    const ilet = tasima.onmessage;
    tasima.onmessage = (ileti, ek) => {
      const i = ileti as { id?: unknown; method?: unknown; params?: unknown };
      const params = nesneMi(i.params) ? i.params : {};
      if (i.method === "notifications/cancelled" && kimlikMi(params.requestId)) iptal(params.requestId);
      if (i.method === "tools/call" && kimlikMi(i.id) && params.arguments !== undefined && !nesneMi(params.arguments)) {
        tasima.send({ jsonrpc: "2.0", id: i.id, error: { code: -32602, message: ARGUMAN_ILETISI } }).catch((hata) => tasima.onerror?.(hata as Error));
        return;
      }
      ilet?.(ileti, ek);
    };
  };
}
