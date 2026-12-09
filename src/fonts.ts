import regular from './assets/dm-sans-400.ttf?inline';
import semibold from './assets/dm-sans-600.ttf?inline';
import bold from './assets/dm-sans-800.ttf?inline';
import license from './assets/dm-sans-OFL.txt?raw';

export function registerTerminalFonts(doc: Document) {
  if (doc.getElementById('popomo-terminal-fonts')) return;

  // Document-level faces are available inside the supplier's Shadow DOM too.
  const style = doc.createElement('style');
  style.id = 'popomo-terminal-fonts';
  const faces = [[400, regular], [600, semibold], [800, bold]];
  style.textContent = `/* ${license} */\n` + faces.map(([weight, url]) =>
    `@font-face{font-family:"POPOMO DM Sans";src:url("${url}") format("truetype");font-weight:${weight};font-display:swap}`
  ).join('\n');
  doc.head.append(style);
}
