"""Sınırlı CPU yürütücüsü (P3 düzeltme turu 1, I1/I2).

`asyncio.to_thread` varsayılan yürütücüyü (`min(32, cpu + 4)` iş parçacığı) kullanır: uzun süren CPU işleri o havuzu doyurur, başlamış
iş iptal edilemez ve çağıran zaman aşımına uğrasa bile iş sürer. Bu modül CPU'ya bağlı ayrıştırma işleri için küçük, ADLI ve SINIRLI bir
havuz verir:

- aynı anda en çok `is_parcacigi` iş çalışır; ötekiler kuyrukta bekler. Kuyrukta bekleyen işin çağıranı iptal edilirse (ör. `servis`in
  45 sn sınırı) iş HİÇ BAŞLAMAZ (`concurrent.futures.Future.cancel`); yani zaman aşımından sonra da toplam eşzamanlı CPU işi sınırdadır
  ve kuyruk dolu çağıranların bıraktığı işlerle şişmez;
- çalışmakta olan iş, çağıranı iptal edilince `iptal()` işlevini `True` görür (`calistir_iptalli`); işlev bu işaretçiyi düzenli aralıklarla
  yoklar ve `False` olmadığında erken biter (iş parçacığı sonsuza dek meşgul kalmaz, hizmet kapanışı takılmaz);
- `kapat()` (ör. hizmet kapanışı): çalışan bütün işlerin iptal işaretçisini kurar, kuyruktakileri atar, havuzu bırakır (beklemez). Havuz
  bir sonraki kullanımda yeniden kurulur.

Havuz tembel kurulur: modülü içe aktarmak iş parçacığı başlatmaz.
"""

import asyncio
import concurrent.futures
import functools
import threading
import weakref
from collections.abc import Callable
from typing import Any


class SinirliYurutucu:
    """`is_parcacigi` iş parçacıklı, adlı CPU havuzu (modül notuna bakın)."""

    def __init__(self, ad: str, is_parcacigi: int) -> None:
        self.ad = ad
        self.is_parcacigi = is_parcacigi
        self._havuz: concurrent.futures.ThreadPoolExecutor | None = None
        self._kilit = threading.Lock()
        self._iptaller: set[threading.Event] = set()
        _TUMU.add(self)

    def _havuz_al(self) -> concurrent.futures.ThreadPoolExecutor:
        if self._havuz is None:
            self._havuz = concurrent.futures.ThreadPoolExecutor(max_workers=self.is_parcacigi, thread_name_prefix=self.ad)
        return self._havuz

    async def calistir(self, islev: Callable[..., Any], *arg: Any) -> Any:
        """`islev(*arg)`'ı havuzda çalıştırır ve sonucunu bekler (iptal işaretçisi verilmez)."""
        return await self._calistir(functools.partial(islev, *arg), None)

    async def calistir_iptalli(self, islev: Callable[..., Any], *arg: Any) -> Any:
        """`islev(*arg, iptal=<işaretçi>)`: `iptal()` çağıran iptal edildiğinde (ya da `kapat()` çağrıldığında) `True` döner."""
        olay = threading.Event()
        return await self._calistir(functools.partial(islev, *arg, iptal=olay.is_set), olay)

    async def _calistir(self, is_: Callable[[], Any], olay: threading.Event | None) -> Any:
        dongu = asyncio.get_running_loop()
        with self._kilit:
            havuz = self._havuz_al()
            if olay is not None:
                self._iptaller.add(olay)
        try:
            return await dongu.run_in_executor(havuz, is_)
        except BaseException:  # CancelledError dahil: sürmekte olan iş kendiliğinden dursun
            if olay is not None:
                olay.set()
            raise
        finally:
            if olay is not None:
                with self._kilit:
                    self._iptaller.discard(olay)

    def kapat(self) -> None:
        """Çalışan işleri iptal ister, kuyruktakileri atar, havuzu bırakır (beklemez); sonraki kullanımda havuz yeniden kurulur."""
        with self._kilit:
            havuz, self._havuz = self._havuz, None
            for olay in self._iptaller:
                olay.set()
        if havuz is not None:
            havuz.shutdown(wait=False, cancel_futures=True)


_TUMU: weakref.WeakSet[SinirliYurutucu] = weakref.WeakSet()
"""Kayıtlı yürütücüler (zayıf: kapsam dışına çıkan yürütücü kayıtta tutulmaz)."""


def hepsini_kapat() -> None:
    """Bu süreçteki bütün `SinirliYurutucu`'ları `kapat()` eder (hizmet kapanışı)."""
    for yurutucu in list(_TUMU):
        yurutucu.kapat()
