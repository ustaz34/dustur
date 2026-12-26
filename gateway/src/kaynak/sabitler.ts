// Kaynak katmanının (istemci, adaptörler) kapı açılırken de gereken sabitleri: içe aktaran, katmanın kendisini yüklemez.

/** Kaynağın `Retry-After` ile isteyebileceği en uzun devre (bozuk/saldırgan değerlere karşı üst sınır). İstemci ve bekçi aynı tavanı kullanır. */
export const RETRY_AFTER_AZAMI_SN = 86_400;
