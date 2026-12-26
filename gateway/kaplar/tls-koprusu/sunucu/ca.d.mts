// `ca.mjs` tip bildirimi.

export const SABIT_SERTIFIKALAR: Readonly<Record<string, string>>;
export function pemBloklari(metin: string): string[];
export function sabitSertifikalariDenetle(pemMetni: string, sabit?: Readonly<Record<string, string>>): string[];
export function guvenDeposuKur(secenek: { sistemPaketi: string; araDizini: string; sabit?: Readonly<Record<string, string>> }): string[];
