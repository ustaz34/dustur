// Tetik dili ve uyum motoru testleri, Workers çalışma zamanında (workerd). Aynı tablolar node'da `tetik.test.ts` ve `motor.test.ts` içinde koşar;
// gövdeler `tetik-ortak.ts` ve `motor-ortak.ts`'tedir. Motor saftır (ağ, ortam, günlük yok); bu dosya yalnız iki çalışma zamanında aynı sonucu verdiğini sınar.
import { motorTestleriniKaydet } from "./motor-ortak";
import { tetikTestleriniKaydet } from "./tetik-ortak";

tetikTestleriniKaydet();
motorTestleriniKaydet();
