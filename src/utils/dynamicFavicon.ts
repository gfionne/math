export function updateDynamicFavicon(_postCount: number, _activeMode: string) {
  try {
    const size = 180;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scale = size / 64;
    ctx.scale(scale, scale);

    // Background circle (Deep Indigo / Academic Blue)
    ctx.fillStyle = '#1E3A8A';
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, 2 * Math.PI);
    ctx.fill();

    // Inner border ring
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(32, 32, 24.5, 0, 2 * Math.PI);
    ctx.stroke();

    // Crisp geometric Sigma symbol ('Σ')
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(42.5, 18.5);
    ctx.lineTo(21.5, 18.5);
    ctx.lineTo(32.2, 32);
    ctx.lineTo(21.5, 45.5);
    ctx.lineTo(42.5, 45.5);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(42.5, 18.5);
    ctx.lineTo(42.5, 22.5);
    ctx.moveTo(42.5, 45.5);
    ctx.lineTo(42.5, 41.5);
    ctx.stroke();

    const dataUrl = canvas.toDataURL('image/png');
    let link = document.querySelector("link[rel*='icon']") as HTMLLinkElement;
    if (!link) {
      link = document.createElement('link');
      link.type = 'image/png';
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = dataUrl;

    let appleLink = document.querySelector(
      "link[rel='apple-touch-icon']",
    ) as HTMLLinkElement;
    if (!appleLink) {
      appleLink = document.createElement('link');
      appleLink.rel = 'apple-touch-icon';
      document.head.appendChild(appleLink);
    }
    appleLink.href = dataUrl;
  } catch {
    // Fallback silently if canvas blocked
  }
}
