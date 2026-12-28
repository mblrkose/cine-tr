# CineTR Proxy (Cloudflare Worker)

Kaynak sitelere tarayıcıdan istek atmak için küçük, ücretsiz bir CORS proxy'si.
Mustafa'nın bilgisayarında çalışmaz; Cloudflare'in ücretsiz katmanında (100.000 istek/gün) çalışır.

## Kurulum (tek seferlik)

1. https://dash.cloudflare.com adresinde ücretsiz hesap aç (kredi kartı gerekmez).
2. Bu klasörde:

```powershell
cd worker
npm install
npx wrangler login
npx wrangler deploy
```

3. Deploy çıktısındaki `https://cinetr-proxy.<senin-alt-alan>.workers.dev` adresini kopyala.
4. Sitede **Ayarlar → Kendi proxy Worker adresi** alanına yapıştır ve kaydet.

Worker olmadan da site çalışır: Ayarlar'daki "Public proxy zincirini kullan" açıkken
allorigins / corsproxy.io / codetabs / cors.eu.org sırayla denenir. Public proxy'ler
yavaş veya zaman aşımına açık olabilir; Worker takıldığında ilk tercih olur.
