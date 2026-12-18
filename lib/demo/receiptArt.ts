/**
 * Generates a thermal-paper style receipt as an SVG data URL, so the demo's
 * receipts and reimbursements have real-looking images without shipping
 * anyone's actual receipts.
 */

interface ReceiptArt {
  vendor: string;
  location: string;
  date: string; // YYYY-MM-DD
  items: string[];
  total: number;
  seed: number;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = (n: number) => n.toFixed(2);

export function receiptImage({ vendor, location, date, items, total, seed }: ReceiptArt): string {
  const W = 360;
  const lines: { label: string; amount: number }[] = [];
  const subtotal = Math.round((total / 1.07) * 100) / 100;
  let remaining = subtotal;
  items.forEach((label, i) => {
    const amount = i === items.length - 1 ? remaining : Math.round(remaining * (0.35 + ((seed + i) % 5) * 0.08) * 100) / 100;
    remaining = Math.round((remaining - amount) * 100) / 100;
    lines.push({ label, amount });
  });
  const tax = Math.round((total - subtotal) * 100) / 100;
  const [y, m, d] = date.split('-');
  const time = `${String(9 + (seed % 10)).padStart(2, '0')}:${String((seed * 17) % 60).padStart(2, '0')}`;
  const txn = String(100000 + ((seed * 7919) % 899999));

  let yPos = 0;
  const rows: string[] = [];
  const text = (x: number, s: string, opts: { size?: number; weight?: number; anchor?: string } = {}) => {
    rows.push(`<text x="${x}" y="${yPos}" font-size="${opts.size ?? 15}" font-weight="${opts.weight ?? 400}" text-anchor="${opts.anchor ?? 'start'}">${esc(s)}</text>`);
  };
  yPos = 58; text(W / 2, vendor.toUpperCase(), { size: 22, weight: 700, anchor: 'middle' });
  yPos += 24; text(W / 2, location, { size: 13, anchor: 'middle' });
  yPos += 18; text(W / 2, `${m}/${d}/${y}  ${time}   #${txn}`, { size: 12, anchor: 'middle' });
  yPos += 22; rows.push(`<line x1="24" x2="${W - 24}" y1="${yPos}" y2="${yPos}" stroke="#555" stroke-dasharray="4 4"/>`);
  for (const l of lines) {
    yPos += 28;
    text(28, l.label);
    text(W - 28, money(l.amount), { anchor: 'end' });
  }
  yPos += 22; rows.push(`<line x1="24" x2="${W - 24}" y1="${yPos}" y2="${yPos}" stroke="#555" stroke-dasharray="4 4"/>`);
  yPos += 26; text(28, 'SUBTOTAL', { size: 13 }); text(W - 28, money(subtotal), { size: 13, anchor: 'end' });
  yPos += 20; text(28, 'TAX', { size: 13 }); text(W - 28, money(tax), { size: 13, anchor: 'end' });
  yPos += 30; text(28, 'TOTAL', { size: 18, weight: 700 }); text(W - 28, `$${money(total)}`, { size: 18, weight: 700, anchor: 'end' });
  yPos += 30; text(28, `VISA ****${String(1000 + ((seed * 31) % 8999))}`, { size: 12 });
  yPos += 40; text(W / 2, 'THANK YOU', { size: 13, weight: 700, anchor: 'middle' });
  const H = yPos + 40;

  // Barcode
  let bars = '';
  for (let i = 0, x = 70; x < W - 70; i++) {
    const w = 1 + ((seed + i * 13) % 3);
    if (i % 2 === 0) bars += `<rect x="${x}" y="${H - 34}" width="${w}" height="22" fill="#222"/>`;
    x += w + 1;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + 10}" viewBox="0 0 ${W} ${H + 10}">
<rect width="${W}" height="${H + 10}" fill="#e9e6df"/>
<rect x="8" y="6" width="${W - 16}" height="${H}" fill="#fbfaf6" stroke="#d8d4c8"/>
<g font-family="'Courier New', Courier, monospace" fill="#222">${rows.join('')}</g>
${bars}
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
