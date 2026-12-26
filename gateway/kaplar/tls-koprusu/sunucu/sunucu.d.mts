// `sunucu.mjs` tip bildirimi.

import type { Server } from "node:http";
import type { request } from "node:https";
import type { Tasima } from "./tasima.mjs";

export const SIRA_AZAMI: number;
export const VARSAYILAN_SISTEM_PAKETI: string;
export const VARSAYILAN_ARA_DIZINI: string;

export function istekIsle(
  istek: { yontem: string; yol: string; govde: string },
  bagimlilik: { tasima: Tasima; izinliHostlar?: readonly string[]; gunluk?: (satir: Record<string, unknown>) => void; simdi?: () => number },
): Promise<{ durum: number; tur: "json" | "metin"; govde: unknown }>;

export function baslat(
  ortam?: Record<string, string | undefined>,
  secenek?: { tasima?: Tasima; istekFn?: typeof request; gunluk?: (satir: Record<string, unknown>) => void },
): Server;
