export interface HubRect { x: number; y: number; width: number; height: number }
const cells = (value: number): number => Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
export function computeHubLayout(width: number, height: number, search = false) {
  width = cells(width); height = cells(height);
  const mode = width >= 120 && height >= 24 ? 'split' : 'compact';
  const framed = width >= 8 && height >= 12;
  const inset = framed ? 3 : 0;
  const innerWidth = Math.max(0, width - inset * 2);
  const headerRows = framed ? 3 + Number(search) : height >= 3 ? 1 : 0;
  const footerRows = framed ? 5 : height >= 6 ? 2 : height >= 2 ? 1 : 0;
  const bodyHeight = Math.max(0, height - headerRows - footerRows);
  const helpHeight = framed ? Math.min(4, Math.max(0, bodyHeight - 2)) : 0;
  const sectionRows = framed && mode === 'compact' ? 1 : 0;
  const sidebarWidth = mode === 'split' ? 22 : 0;
  const sidebar: HubRect = { x: inset, y: headerRows, width: sidebarWidth, height: bodyHeight - helpHeight };
  const listX = inset + (sidebarWidth ? sidebarWidth + 3 : 0);
  const list: HubRect = { x: listX, y: headerRows + sectionRows, width: Math.max(0, width - inset - listX), height: Math.max(0, bodyHeight - helpHeight - sectionRows) };
  const sections: HubRect = { x: inset, y: headerRows, width: innerWidth, height: sectionRows };
  const help: HubRect = { x: inset, y: height - footerRows - helpHeight, width: innerWidth, height: helpHeight };
  return { mode, width, height, framed, inset, headerRows, footerRows, bodyHeight, sidebar, sections, list, help, footerY: height - footerRows };
}
