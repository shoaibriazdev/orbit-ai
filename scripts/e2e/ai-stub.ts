/**
 * A pretend AI provider for browser tests, on this computer only. It returns fixed text in the shapes the app asks for,
 * so the whole path (router, limits, checks, storage, screens) runs without a real key. It proves nothing about a real provider.
 */
import { createServer } from 'node:http';
import sharp from 'sharp';

const TIPS = [
  ['Check coverage before every visit', 'Eligibility changes between visits. A quick check the day before stops a denial that takes weeks to fix.'],
  ['Match the code to the note', 'The diagnosis code must support the procedure. If the note does not say it, the payer will not pay for it.'],
  ['File before the deadline', 'Every payer sets its own filing limit. Keep one list of limits where the whole team can see it.'],
  ['Get prior authorization in writing', 'Save the authorization number on the claim and in the chart.'],
  ['Read the denial code first', 'The reason code tells you what to fix. Group denials by code and start with the biggest group.'],
  ['Keep provider details current', 'An old address or an expired enrollment can hold every claim from that provider.'],
  ['Review rejected claims every day', 'A rejected claim never reached the payer, so the filing clock is still running.'],
];
const URDU = /Urdu script|اردو|Language: Urdu/i;

function answer(prompt: string): unknown {
  const count = Number(prompt.match(/^(?:Plan|Write) (\d+)/)?.[1] ?? 1);
  const at = (i: number) => TIPS[i % TIPS.length];
  if (/^Plan /.test(prompt)) return { name: 'Fewer denied claims', strategy: 'Teach one small fix each day. Start with the most common denial reasons, then show the weekly routine that prevents them.', pillars: ['Prevent denials', 'Work denials faster', 'Keep records current'], items: Array.from({ length: count }, (_, i) => ({ topic: at(i)[0], angle: at(i)[1], type: i % 4 === 1 ? 'carousel' : 'post' })) };
  if (/^Write \d+ finished/.test(prompt)) {
    const offset = TIPS.findIndex(([t]) => prompt.includes(t));
    return { posts: Array.from({ length: count }, (_, i) => { const [t, b] = at(Math.max(0, offset) + i); return { n: i + 1, title: t, hook: `${t}.`, caption: `${b}\n\nPayer rules vary, so confirm the details with the payer.`, cta: 'Talk to our team about your billing.', hashtags: ['MedicalBilling', 'DenialManagement', 'PracticeManagement'], imagePrompt: 'A tidy clinic front desk with a laptop and a calendar, morning light' }; }) };
  }
  if (/extra material/.test(prompt)) return { videoScript: 'Scene 1: a stack of denied claims. Voice: most denials start before the visit.', voiceScript: 'Most denials start before the visit. Check coverage the day before.', blogIdeas: ['The five denial reasons to fix first', 'A weekly denial review in 20 minutes'] };
  if (/carousel about/.test(prompt)) {
    const n = Number(prompt.match(/(\d+)[- ]slide/)?.[1] ?? 7);
    if (URDU.test(prompt)) return { title: 'پانی بچانے کے آسان طریقے', slides: [{ title: 'پانی بچانے کے آسان طریقے', body: 'گھر سے شروع کریں', icon: 'droplet' }, ...Array.from({ length: n - 2 }, (_, i) => ({ title: ['نل بند رکھیں', 'رساؤ ٹھیک کریں', 'پودوں کو شام میں پانی دیں', 'بالٹی استعمال کریں', 'بچوں کو سکھائیں'][i % 5], body: 'چھوٹی عادت روزانہ بہت سا پانی بچاتی ہے۔', icon: 'check' })), { title: 'اپنی رائے بتائیں', body: 'آپ پانی کیسے بچاتے ہیں؟' }], caption: 'پانی بچائیں', hashtags: ['پانی'] };
    const icons = ['shield-check', 'clipboard-list', 'calendar-check', 'file-text', 'search', 'users', 'refresh-cw'];
    return { title: '5 reasons medical claims get denied', kicker: 'Medical billing', slides: [{ title: '5 reasons medical claims get denied', body: 'And how to fix each one this week.', icon: 'file-x-2' }, ...Array.from({ length: n - 3 }, (_, i) => ({ title: at(i)[0], body: at(i)[1], icon: icons[i % icons.length] })), { title: 'Before you submit', items: ['Check coverage', 'Match code and note', 'Add the authorization number'], icon: 'list-checks' }, { title: 'Review your last ten denials', body: 'Find the code that repeats and fix that first.' }], caption: 'Most denied claims share the same few causes. Swipe to see how to prevent each one.\n\nPayer rules vary, so confirm the details with the payer.', hashtags: ['MedicalBilling', 'DenialManagement'] };
  }
  if (/hashtag/i.test(prompt) && /JSON/i.test(prompt)) return { value: 'MedicalBilling, ClaimDenials, ClinicManagement' };
  if (/JSON/.test(prompt)) return { value: 'Most denials start before the visit. Check coverage the day before and save the fix.' };
  return 'A claim is usually denied because of missing coverage, a code that does not match the note, or a late submission. Start by grouping last month\'s denials by reason code.';
}

async function picture(w: number, h: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#dbe7f5"/><stop offset="1" stop-color="#9db8d8"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><rect y="68%" width="100%" height="32%" fill="#7a5c45"/><rect x="28%" y="44%" width="44%" height="26%" rx="12" fill="#26334d"/><rect x="30%" y="46%" width="40%" height="21%" fill="#f4f8ff"/><circle cx="82%" cy="58%" r="6%" fill="#4d8a62"/></svg>`;
  return (await sharp(Buffer.from(svg)).png().toBuffer()).toString('base64');
}

export function startAiStub(port: number): Promise<void> {
  const s = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'test-model' }, { id: 'test-model-small' }, { id: 'test-image' }] }));
      const b = JSON.parse(raw || '{}');
      if (req.url === '/v1/images/generations') { const [w, h] = String(b.size ?? '1024x1024').split('x').map(Number); return res.end(JSON.stringify({ data: [{ b64_json: await picture(w || 1024, h || 1024) }] })); }
      const a = answer(b.messages?.at(-1)?.content ?? '');
      setTimeout(() => res.end(JSON.stringify({ model: b.model, choices: [{ message: { content: typeof a === 'string' ? a : JSON.stringify(a) }, finish_reason: 'stop' }], usage: { prompt_tokens: 820, completion_tokens: 410 } })), 350);
    });
  });
  return new Promise((r) => s.listen(port, '127.0.0.1', () => r()));
}
