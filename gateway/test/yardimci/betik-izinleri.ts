// Projede çalışan tarayıcı betiğin (`tools/uyum-proje/uyum-tara.mjs`) kullanabileceği modüller ve genel adlar. Yasak liste değil izin listesidir: burada olmayan her şey ihlaldir.
// Üretilen metin önce esbuild'den geçer: yerel adlar kısalır, serbest (genel) adlar olduğu gibi kalır ve hiçbir yerel ad onlarla çakışmaz. Kalan ağaçta tanımı olmayan ad genel addır.
//
// Sınır: `Function` izinlidir (gömülü zod onu yoklar), yani metinden kod üreten bir çağrı buradan geçer. Liste yanlışlıkla eklenen ağ kodunu yakalar, kasıtlı gizlemeyi değil.

import { transform } from "esbuild";
import { parseAst } from "vitest/node";

type Dugum = any;

/** Modül → içe aktarılabilecek adlar; `null`: hepsi. `node:fs`ten yalnız okuyan işlevler. */
const MODULLER: Readonly<Record<string, readonly string[] | null>> = {
  "node:fs": ["existsSync", "lstatSync", "readdirSync", "readFileSync", "realpathSync", "statSync"],
  "node:path": null,
  "node:url": null,
};
const GENEL_ADLAR: ReadonlySet<string> = new Set(
  (
    "undefined NaN Infinity arguments Array ArrayBuffer BigInt Boolean DataView Date Error Function Intl JSON Map Math Number Object Promise Proxy RangeError Reflect RegExp Set String Symbol SyntaxError " +
    "TypeError Uint8Array WeakMap WeakSet decodeURIComponent encodeURIComponent isFinite isNaN parseFloat parseInt structuredClone Buffer File TextDecoder TextEncoder URL atob btoa console"
  ).split(" "),
);
/** Yalnız bu üyeleriyle kullanılabilen genel adlar. `globalThis` ve `navigator` zod'un yoklamalarıdır. */
const UYELER: Readonly<Record<string, readonly string[]>> = {
  process: ["argv", "cwd", "exit", "exitCode", "stderr", "stdin", "stdout"],
  globalThis: ["__zod_globalConfig", "__zod_globalRegistry"],
  navigator: ["userAgent"],
};
/** Bir nesnenin üyesi olarak da geçemeyen adlar: genel nesneye başka bir adla ulaşan kodu yakalar. */
const AG_UYELERI: ReadonlySet<string> = new Set(["fetch", "WebSocket", "EventSource", "XMLHttpRequest", "sendBeacon", "getBuiltinModule"]);

const uyeAdi = (n: Dugum): string | null => (!n.computed ? (n.property.name ?? null) : typeof n.property.value === "string" ? n.property.value : null);

/** İzin listesinin dışında kalanlar, tekil ve sıralı; yoksa boş dizi. */
export async function betikIhlalleri(metin: string): Promise<string[]> {
  const { code } = await transform(metin, { minifyIdentifiers: true, format: "esm", target: "node20", charset: "utf8", loader: "js" });
  const ihlaller = new Set<string>();
  const tanimli = new Set<string>();
  const gecen: { ad: string; ust: Dugum; yer: string }[] = [];

  const tanimla = (n: Dugum): void => {
    if (n === null || n === undefined) return;
    if (n.type === "Identifier") tanimli.add(n.name);
    else if (n.type === "ObjectPattern") for (const p of n.properties) tanimla(p.type === "RestElement" ? p.argument : p.value);
    else if (n.type === "ArrayPattern") n.elements.forEach(tanimla);
    else if (n.type === "RestElement") tanimla(n.argument);
    else if (n.type === "AssignmentPattern") tanimla(n.left);
  };
  const modul = (n: Dugum): void => {
    const ad = String(n.source.value);
    const izinli = Object.hasOwn(MODULLER, ad) ? MODULLER[ad] : undefined;
    if (izinli === undefined) return void ihlaller.add(`modül: ${ad}`);
    if (izinli === null) return;
    const adlar: string[] = n.type === "ExportAllDeclaration" ? ["*"] : n.specifiers.map((s: Dugum) => (s.type === "ImportNamespaceSpecifier" ? "*" : s.type === "ImportDefaultSpecifier" ? "default" : ((s.imported ?? s.local).name ?? (s.imported ?? s.local).value)));
    for (const a of adlar) if (!izinli.includes(a)) ihlaller.add(`${ad}: ${a}`);
  };
  const adYeriMi = (ust: Dugum, yer: string): boolean =>
    (ust.type === "MemberExpression" && yer === "property" && !ust.computed) ||
    (["Property", "MethodDefinition", "PropertyDefinition"].includes(ust.type) && yer === "key" && !ust.computed && ust.shorthand !== true) ||
    (["LabeledStatement", "BreakStatement", "ContinueStatement"].includes(ust.type) && yer === "label") ||
    ["MetaProperty", "ExportSpecifier"].includes(ust.type);

  const gez = (n: Dugum, ust: Dugum, yer: string): void => {
    if (Array.isArray(n)) return n.forEach((x) => gez(x, ust, yer));
    if (n === null || typeof n !== "object" || typeof n.type !== "string") return;
    if (["ImportDeclaration", "ExportAllDeclaration", "ExportNamedDeclaration"].includes(n.type) && n.source) {
      modul(n);
      for (const s of n.specifiers ?? []) if (s.type.startsWith("Import")) tanimla(s.local);
      return;
    }
    if (n.type === "ImportExpression") ihlaller.add("import()");
    else if (n.type === "VariableDeclarator") tanimla(n.id);
    else if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(n.type)) [n.id, ...n.params].forEach(tanimla);
    else if (n.type === "ClassDeclaration" || n.type === "ClassExpression") tanimla(n.id);
    else if (n.type === "CatchClause") tanimla(n.param);
    else if (n.type === "MemberExpression" && AG_UYELERI.has(uyeAdi(n) ?? "")) ihlaller.add(`.${uyeAdi(n)}`);
    else if (n.type === "Identifier" && !adYeriMi(ust, yer)) gecen.push({ ad: n.name, ust, yer });
    for (const [a, d] of Object.entries(n)) gez(d, n, a);
  };
  gez(parseAst(code), { type: "" }, "");

  for (const { ad, ust, yer } of gecen) {
    if (tanimli.has(ad) || GENEL_ADLAR.has(ad)) continue;
    if (!Object.hasOwn(UYELER, ad)) ihlaller.add(`genel ad: ${ad}`);
    else if (ust.type === "MemberExpression" && yer === "object") {
      const uye = uyeAdi(ust);
      if (uye === null || !UYELER[ad]!.includes(uye)) ihlaller.add(`${ad}.${uye ?? "[…]"}`);
    } else if (ust.type === "UnaryExpression" && ust.operator === "typeof") continue;
    else if (!(ad === "globalThis" && ust.type === "AssignmentExpression" && yer === "right")) ihlaller.add(ad); // zod: (a = globalThis).__zod_globalConfig
  }
  return [...ihlaller].sort();
}
