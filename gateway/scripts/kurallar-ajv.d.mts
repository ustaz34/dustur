import type Ajv2020 from "ajv/dist/2020.js";
import type { ValidateFunction } from "ajv/dist/2020.js";

export const DEPO_KOKU: string;
export const SEMA_DIZINI: string;
export const AJV_SECENEKLERI: Readonly<{ strict: true; allErrors: true; allowUnionTypes: true; unicodeRegExp: true; verbose: true }>;
export const TETIK_DALLARI: readonly string[];
export const SOZLUK_DIZINLERI: readonly string[];
export const SAKLAMA_BIRIMLERI: readonly string[];
export function ajvKur(): Ajv2020;
export function semaOku(ad: string, semaDizini?: string): any;
export function kuralDogrulayicilari(semaDizini?: string): {
  ajv: Ajv2020;
  profilSemasi: any;
  kuralSemasi: any;
  profil: ValidateFunction;
  kural: ValidateFunction;
  tetik: ValidateFunction;
  dayanak: ValidateFunction;
  parametre: ValidateFunction;
  dalAdlari: Map<object, string>;
  tetikSemasi: object;
};
export function siniflandirmaDogrulayicisi(semaDizini?: string): ValidateFunction;
export function kartSozluguDogrulayicisi(ajv: Ajv2020, semaDizini?: string): ValidateFunction;
export function saklamaDogrulayicisi(ajv: Ajv2020, semaDizini?: string): ValidateFunction;
