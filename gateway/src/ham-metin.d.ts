/** `?raw` ile içe aktarılan Markdown: dosyanın metni (`src/yetenekler.ts`). */
declare module "*.md?raw" {
  const icerik: string;
  export default icerik;
}
