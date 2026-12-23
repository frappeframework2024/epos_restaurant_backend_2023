export function createSaleReceiptPreview(receipt, baseUrl = window.location.origin) {
  const receiptHtml = String(receipt?.html || '')
  if (!receiptHtml.trim()) throw new Error('The configured POS Receipt Template returned no receipt content.')

  const frameWidth = Math.max(Number(receipt.width) || 570, 1)
  const frameHeight = Math.max(Number(receipt.fixed_height) || 500, 1)
  const printerPageSize = receipt.printerPageSize || {}
  const printerWidthMm = Math.max(Number(printerPageSize.widthMm) || 79.756, 1)
  const printerHeightMm = Math.max(Number(printerPageSize.heightMm) || 296.926, 1)
  const pxPerMm = 96 / 25.4
  const margins = receipt.margins || {}
  const marginMm = {
    top: Math.max(Number(margins.top) || 3, 3),
    right: Math.max(Number(margins.right) || 3, 3),
    bottom: Math.max(Number(margins.bottom) || 3, 3),
    left: Math.max(Number(margins.left) || 3, 3)
  }
  const printScale = Math.min(
    1,
    Math.max(0.01, (printerWidthMm - marginMm.left - marginMm.right) * pxPerMm / frameWidth)
  )
  const pageCss = [
    `@page { size: ${printerWidthMm}mm ${printerHeightMm}mm; margin: 0 ${marginMm.right}mm 0 ${marginMm.left}mm; }`,
    'html, body { height: auto !important; min-height: 0 !important; margin: 0 !important; }',
    `body { box-sizing: border-box !important; padding: ${Number(margins.top) || 3}mm ${Number(margins.right) || 3}mm ${Number(margins.bottom) || 3}mm ${Number(margins.left) || 3}mm !important; }`,
    `@media print {
      body {
        box-sizing: content-box !important;
        width: ${frameWidth}px !important;
        max-width: none !important;
        padding: 0 !important;
        zoom: ${printScale};
      }
      body > :first-child {
        margin-top: 0 !important;
      }
    }`,
    'html, body, body * { overflow: visible !important; }'
  ].join('\n')
  const html = [
    '<!doctype html><html><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<base href="${baseUrl}/">`,
    `<style>${String(receipt.css || '')}\n${pageCss}</style>`,
    '</head><body>',
    receiptHtml,
    '</body></html>'
  ].join('')

  return {
    html,
    frameWidth,
    frameHeight,
    paperWidth: Number(receipt.width) || null,
    paperHeight: Number(receipt.fixed_height) || null
  }
}
