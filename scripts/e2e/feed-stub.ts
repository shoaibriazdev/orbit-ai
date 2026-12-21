/** Test-only stand-in for public feeds: one news RSS feed and one Google Trends style feed, on 127.0.0.1. */
import { createServer, type Server } from 'node:http';

export const NEWS_RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Billing Weekly</title>
<item><title>CMS updates telehealth billing guidance</title><link>https://example.org/news/telehealth</link><guid>n1</guid><pubDate>Mon, 21 Dec 2026 09:00:00 GMT</pubDate><description><![CDATA[<p>The agency <b>published</b> new guidance &amp; FAQs.</p><script>alert(1)</script>]]></description><source url="https://example.org">Billing Weekly</source></item>
<item><title>Clinics report fewer denials after eligibility checks</title><link>javascript:alert(1)</link><guid>n2</guid><pubDate>Sun, 20 Dec 2026 09:00:00 GMT</pubDate><description>A short survey.</description></item>
</channel></rss>`;

export const TRENDS_RSS = `<?xml version="1.0" encoding="UTF-8"?><rss xmlns:ht="https://trends.google.com/trending/rss" version="2.0"><channel><title>Daily Search Trends</title>
<item><title>health card</title><ht:approx_traffic>20000+</ht:approx_traffic><pubDate>Mon, 21 Dec 2026 08:00:00 +0500</pubDate>
<ht:news_item><ht:news_item_title>Province extends health card cover</ht:news_item_title><ht:news_item_url>https://example.org/health-card</ht:news_item_url><ht:news_item_source>Example News</ht:news_item_source></ht:news_item></item>
</channel></rss>`;

export function startFeedStub(port = 0): Promise<{ server: Server; origin: string }> {
  const server = createServer((req, res) => {
    if (req.url === '/news.xml') { res.writeHead(200, { 'content-type': 'application/rss+xml' }); res.end(NEWS_RSS); return; }
    if (req.url === '/trends.xml') { res.writeHead(200, { 'content-type': 'application/rss+xml' }); res.end(TRENDS_RSS); return; }
    if (req.url === '/moved') { res.writeHead(302, { location: '/news.xml' }); res.end(); return; }
    if (req.url === '/page') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><body>Not a feed</body></html>'); return; }
    res.writeHead(404); res.end();
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ server, origin: `http://127.0.0.1:${(server.address() as { port: number }).port}` })));
}
