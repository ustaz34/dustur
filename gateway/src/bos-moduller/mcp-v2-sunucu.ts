// `@modelcontextprotocol/server` (MCP SDK v2) yerine geçer (wrangler.jsonc `alias`).
//
// Kapının sunucusu SDK v1'dir (`@modelcontextprotocol/sdk`). `McpAgent` v2 sınıflarına yalnız «yanlış sürüm verilmiş mi» diye `instanceof` ile bakar; boş sınıfta yanıt yine «hayır»dır. Öbür adlar `agents`in v2 işleyicisi
// (`createMcpHandler`) içindir; kapı onu çağırmaz ve paketleyici atar.

function kullanilmaz(): never {
  throw new Error("Kapı MCP SDK v1 kullanır: @modelcontextprotocol/server pakete girmez (src/bos-moduller)");
}

export class McpServer {
  constructor() {
    kullanilmaz();
  }
}
export class Server extends McpServer {}
export class WebStandardStreamableHTTPServerTransport extends McpServer {}

export {
  kullanilmaz as createMcpHandler,
  kullanilmaz as hostHeaderValidationResponse,
  kullanilmaz as isJSONRPCRequest,
  kullanilmaz as isLegacyRequest,
  kullanilmaz as localhostAllowedHostnames,
  kullanilmaz as localhostAllowedOrigins,
  kullanilmaz as originValidationResponse,
};
