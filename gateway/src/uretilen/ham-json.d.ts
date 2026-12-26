/** `?raw` ile içe aktarılan JSON: çoğu paketleyicide dosyanın metni, düz esbuild'de nesnesi. Okuyan: `src/gomulu-json.ts`. */
declare module "*.json?raw" {
  const icerik: string | object;
  export default icerik;
}
