// `@modelcontextprotocol/client` ve `/validators/cf-worker` yerine geçer (wrangler.jsonc `alias`).
//
// `agents` paketi MCP istemcisini, Agent'ın dış MCP sunucularına bağlanabilmesi için çeker. Kapı yalnız sunucudur: `addMcpServer` çağrılmaz, saklı bağlantı yoktur. Geriye bu sınıflardan türeyen
// sınıflar ve `instanceof` kalır; ikisi de boş sınıfla çalışır. Kurulan ya da çağrılan parça açık hata verir. `agents` yeni bir ad isterse paketleme «No matching export» ile durur.

const KULLANILMAZ = "Kapı dış MCP sunucusuna bağlanmaz: @modelcontextprotocol/client pakete girmez (src/bos-moduller)";

class Kullanilmaz {
  constructor() {
    throw new Error(KULLANILMAZ);
  }
}

export class Client extends Kullanilmaz {}
export class SSEClientTransport extends Kullanilmaz {}
export class StreamableHTTPClientTransport extends Kullanilmaz {}
export class UnauthorizedError extends Error {}
export class SdkHttpError extends Error {}
export class OAuthError extends Error {
  static isInstance = (hata: unknown): boolean => hata instanceof this;
}
export class RegistrationRejectedError extends Error {
  static isInstance = (hata: unknown): boolean => hata instanceof this;
}

export function validateClientMetadataUrl(): never {
  throw new Error(KULLANILMAZ);
}

/** `agents` bundan bir örneği modül yüklenirken kurar; kullanan yalnız `Client`tır. */
export class CfWorkerJsonSchemaValidator {
  getValidator(): never {
    throw new Error(KULLANILMAZ);
  }
}
