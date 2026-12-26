// Sunucunun ajana genel yönergesi: MCP `initialize` yanıtındaki `instructions`. Claude Code ve benzeri istemciler onu oturumun başında, araçlar daha yüklenmeden gösterir;
// ajan hangi iş için hangi aracı nasıl çağıracağını buradan öğrenir.
//
// - En çok 2.048 karakter: Claude Code'un v2.1.296'dan eski sürümleri sonrasını keser (sonrakilerde sınır 4.096; https://code.claude.com/docs/en/mcp). Sunucunun ne olduğu ve en sık iki iş ilk 500 karakterdedir.
// - `hesapla` satırı öbür işlerin ilkidir ve kullanıcının sorusuyla başlar: ajan denemelerinde satır «Süre hesabı: …» iken ajan bazen aracı çağırmayıp gün sayısını ezberden yazdı (24 Aralık 2026).
// - `toplu_sorgu` satırı maddeyle başlar ve örneği iki maddedir, `mevzuat_getir` satırı «Tek madde» der: satır yalnız atıf ve aramayı anarken on denemenin altısında ajan maddeleri tek tek istedi (24 Aralık 2026).
// - `karsi_tez_tara` satırına yer açmak için örneklerin içinde boşluk yoktur ve tek maddelik `mevzuat_getir` örnekleri `depth` taşımaz: yazılmazsa da maddenin metni gelir (`derinlikSec`). `karar_getir`de yazılır, yoksa özet gelir.
//   Kanunun diline örnek, `mevzuat_ara`nın `kanun_dili` alanının açıklamasındadır. `toplu_sorgu` karşı görüş taraması koşmaz (`TOPLU_ARAMA_ARACLARI`): bu satır ayrı bir çağrıyı gösterir.
// - Yalnız araçların gerçekten yaptığı yazılır, güvence verilmez: `kunye_dogrula` atıfın varlığına bakar, sözü desteklediğine bakmaz. Örnek çağrıların değerleri JSON'dur: `test/yonerge.test.ts` her örneği aracın şemasından geçirir, metindeki araç ve alan adlarını
//   kayıtlı araçlarla karşılaştırır. Bir aracın adı, girdisi ya da davranışı değişirse buradaki cümlesi de değişir.
// - Uyuşmazlık Mahkemesi yalnız kaynağı etkinken anılır (`duzeyMetni`).

import { duzeyMetni } from "./karar-sabitleri";
import { manifestler, type Manifestler } from "./manifestler";

const METIN: string = String.raw`Türk hukuku: mevzuat, mahkeme ve kurul kararları, süre hesabı. En sık iki iş:

1. Konunun maddesi: mevzuat_ara(ifade:"haksız fiil zamanaşımı"). Maddeler eslesen_maddeler'de; metni: mevzuat_getir(tr_uri:"tr://kanun/6098/m72").
2. Atıf yazmadan önce: kunye_dogrula(metin:"TBK m. 344"). Bütün taslak verilebilir. Kanun, Yargıtay ve Danıştay atfı, var ve kunye_eslesir true ise vardır; sözünüzü destekliyor mu, metnine bakın. false ise yazmayın.

Öbür işler:
- Son gün, en geç ne zaman, kaç gün, süre doldu mu: önce hesapla(sure:"cayma",baslangic:"2026-12-01"). Gün sayısını ezberden yazmayın.
- Birden çok madde, atıf ya da arama: tek toplu_sorgu(belgeler:[{ad:"a",tr_uri:"tr://kanun/4721/m166"},{ad:"b",tr_uri:"tr://kanun/4721/m174"}]). Önce dokum'u okuyun.
- Tek madde: mevzuat_getir(mevzuat_no:"6098",madde:"344").
- Mahkeme kararı: karar_ara(metin:"\"kira tespit davası\""). Konu tırnaklı 2–4 sözcük; daire, daire alanına. Yalnız Yargıtay ve Danıştay aranır; öbürleri için mahkeme_duzeyi: ["istinaf"], ["ilk_derece"], ["anayasa"] ya da ["uyusmazlik"]. Metni kimlikle: karar_getir(kimlik:"bedesten:…",depth:"full").
- Farklı sonuçlu kararlar, maddenin istisnası, makaleler: karsi_tez_tara(konu:"tahliye taahhüdü",maddeler:[{kanun_no:"6098",madde:"352"}]). Sayıyı paydasıyla yazın.
- Kurul kararı, genelge: kurum_karari_ara(kurum:"kvkk",sorgu:"kamera kaydı"). Kararda bitişik 1–3 sözcük; metni kimlikle: kurum_karari_getir(kurum:"kvkk",karar_id:"kvkk:…").
- Yazılımın katalogdaki yükümlülükleri: uyum_kontrol(profil:{sektor:"e_ticaret",kisisel_veri:true}). Şeması: sema_tara(sema:"CREATE TABLE uye (tckn text)",paketler:["openai"]).

Kurallar:
- Konu araması sözcüklere bakar: madde uymuyorsa kanunun diliyle arayın.
- uyari ve agent_action_hint'e uyun (proceed_with_caveat: çekinceyi yazın; require_human_review: insana danışın).
- Boş arama, erişilemeyen kaynak ve "bilinmiyor" ne varlık ne yokluk kanıtıdır.
- Kararın özetine değil metnine dayanın.
- Kullanıcıya künye, varsa resmi_link verin; tr_uri değil.
- Yanıtlar hukuki görüş değildir.`;

export const sunucuYonergesi = (m: Manifestler): string => duzeyMetni(m, METIN);
export const SUNUCU_YONERGESI: string = sunucuYonergesi(manifestler);
