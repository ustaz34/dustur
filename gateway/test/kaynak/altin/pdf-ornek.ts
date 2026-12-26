// ÜRETİLDİ: adapters-tr/tools/altin_pdf.py (elle düzenlenmez).
// Workers test havuzunda (workerd) ana makinenin dosya sistemi yoktur; `pdf.workers.test.ts` örnek PDF'leri buradan alır.
// Beklenen sonuçlar `pdf.json` ile aynıdır (Python `hukuk_tr.pdf.pdf_metne` çıktısı; hata `ayrinti`si TS beklentisidir).

export interface PdfOrnegi {
  ad: string;
  base64: string;
  sonuc: { tur: "metin"; metin: string } | { tur: "hata"; sebep: string; ayrinti: string };
}

export const PDF_ORNEKLERI: PdfOrnegi[] = [
  {
    ad: "metin_katmanli",
    base64: "JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgKHB5cGRmKQo+PgplbmRvYmoKMiAwIG9iago8PAovVHlwZSAvUGFnZXMKL0NvdW50IDEKL0tpZHMgWyA0IDAgUiBdCj4+CmVuZG9iagozIDAgb2JqCjw8Ci9UeXBlIC9DYXRhbG9nCi9QYWdlcyAyIDAgUgo+PgplbmRvYmoKNCAwIG9iago8PAovVHlwZSAvUGFnZQovUmVzb3VyY2VzIDw8Ci9Gb250IDw8Ci9GMSA1IDAgUgo+Pgo+PgovTWVkaWFCb3ggWyAwLjAgMC4wIDMwMCAyMDAgXQovUGFyZW50IDIgMCBSCi9Db250ZW50cyA2IDAgUgo+PgplbmRvYmoKNSAwIG9iago8PAovVHlwZSAvRm9udAovU3VidHlwZSAvVHlwZTEKL0Jhc2VGb250IC9IZWx2ZXRpY2EKPj4KZW5kb2JqCjYgMCBvYmoKPDwKL0xlbmd0aCA1MAo+PgpzdHJlYW0KQlQgL0YxIDEyIFRmIDIwIDEwMCBUZCAoTWFkZGUgMSBLYW51biBtZXRuaSkgVGogRVQKZW5kc3RyZWFtCmVuZG9iagp4cmVmCjAgNwowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDA1NCAwMDAwMCBuIAowMDAwMDAwMTEzIDAwMDAwIG4gCjAwMDAwMDAxNjIgMDAwMDAgbiAKMDAwMDAwMDI5NCAwMDAwMCBuIAowMDAwMDAwMzY0IDAwMDAwIG4gCnRyYWlsZXIKPDwKL1NpemUgNwovUm9vdCAzIDAgUgovSW5mbyAxIDAgUgo+PgpzdGFydHhyZWYKNDY0CiUlRU9GCg==",
    sonuc: {"tur": "metin", "metin": "Madde 1 Kanun metni"},
  },
  {
    ad: "bozuk_html",
    base64: "PGh0bWw+aGF0YSBzYXlmYXNpPC9odG1sPg==",
    sonuc: {"tur": "hata", "sebep": "pdf_donusturulemedi", "ayrinti": "bozuk"},
  },
  {
    ad: "sifreli_kullanici_parolali",
    base64: "JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgPDdiNDFmZGQwZGY+Cj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9UeXBlIC9QYWdlcwovQ291bnQgMQovS2lkcyBbIDQgMCBSIF0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDIgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9SZXNvdXJjZXMgPDwKPj4KL01lZGlhQm94IFsgMC4wIDAuMCAxMDAgMTAwIF0KL1BhcmVudCAyIDAgUgo+PgplbmRvYmoKNSAwIG9iago8PAovViAyCi9SIDMKL0xlbmd0aCAxMjgKL1AgNDI5NDk2NzI5MgovRmlsdGVyIC9TdGFuZGFyZAovTyA8NmU0Y2EyOGRlYmMzMzBjNTIzNTgzMGM0NTc0OTZjYzRhZDM1NTg5MmMxY2UxNzMyYWIxZDdkODRjNDZhMTA5NT4KL1UgPGMwYmQwMWRmODg5Y2IwZDY5MTgyMmRjZjU2YzcyMDgyMjhiZjRlNWU0ZTc1OGE0MTY0MDA0ZTU2ZmZmYTAxMDg+Cj4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDA1OSAwMDAwMCBuIAowMDAwMDAwMTE4IDAwMDAwIG4gCjAwMDAwMDAxNjcgMDAwMDAgbiAKMDAwMDAwMDI2MSAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9TaXplIDYKL1Jvb3QgMyAwIFIKL0luZm8gMSAwIFIKL0lEIFsgPDJhZmRiNThmZGUwNTRlNDA0M2IxOTQ1N2Y5OWFhODk3PiA8MmFmZGI1OGZkZTA1NGU0MDQzYjE5NDU3Zjk5YWE4OTc+IF0KL0VuY3J5cHQgNSAwIFIKPj4Kc3RhcnR4cmVmCjQ3NgolJUVPRgo=",
    sonuc: {"tur": "hata", "sebep": "pdf_donusturulemedi", "ayrinti": "sifreli"},
  },
];
