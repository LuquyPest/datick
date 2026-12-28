// WCAG contrast helpers for colours chosen by a server (member space accent)
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// White or near-black text, whichever reads better on `bg`; plain black for the few middle tones where
// neither reaches 4.5:1 (v22.5): whatever the colour chosen by a space, the text over it is readable
export function readableText(bg) {
  if (!/^#[0-9a-f]{6}$/i.test(bg || '')) return '#ffffff';
  const [white, dark] = ['#ffffff', '#111827'].map(c => contrastRatio(bg, c));
  return Math.max(white, dark) < 4.5 ? '#000000' : white >= dark ? '#ffffff' : '#111827';
}
