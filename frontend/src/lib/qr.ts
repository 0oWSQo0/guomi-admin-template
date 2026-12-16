import qrcode from 'qrcode-generator'

/** 后端只下发 otpauth URL，二维码在前端按字节渲染为 SVG data URL。 */
export function qrSvgDataUrl(value: string) {
  const qr = qrcode(0, 'M')
  qr.addData(value)
  qr.make()
  const svg = qr.createSvgTag({ cellSize: 4, margin: 1 })
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`
}
