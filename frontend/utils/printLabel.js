// Printable label helper: opens a clean print window with the QR label.
// Used for Kit labels and Master Box labels.

/**
 * @param {string} title
 * @param {string} bodyHtml
 * @returns {string}
 */
function labelDoc(title, bodyHtml) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; padding: 24px; }
  .label { max-width: 640px; margin: 0 auto; border: 2px solid #000; border-radius: 8px; padding: 20px; }
  .label h1 { font-size: 26px; letter-spacing: 1px; margin-bottom: 2px; }
  .label .sub { font-size: 13px; color: #333; margin-bottom: 12px; }
  .qr-wrap { text-align: center; margin: 12px 0; }
  .qr-wrap img { width: 200px; height: 200px; }
  .qr-code { font-family: monospace; font-weight: bold; font-size: 16px; text-align: center; margin-bottom: 12px; }
  .meta { display: flex; flex-wrap: wrap; gap: 8px 24px; font-size: 13px; margin-bottom: 12px; }
  .meta b { display: inline-block; min-width: 90px; color: #333; font-size: 11px; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
  th, td { border: 1px solid #000; padding: 6px 8px; text-align: left; }
  th { background: #eee; font-size: 11px; text-transform: uppercase; }
  .foot { margin-top: 12px; font-size: 11px; color: #333; text-align: center; }
  /* QR-only print: just the code, nothing else */
  .label.qr-only { border: none; padding: 0; max-width: none; }
  .label.qr-only img { width: 320px; height: 320px; display: block; margin: 0 auto; }
  @media print { body { padding: 0; } .label { border-width: 1px; } }
</style></head><body>${bodyHtml}
<script>window.onload = function () { window.print(); };</script>
</body></html>`;
}

/**
 * @param {{ kit_number: string, kit_qr_image?: string }} kit
 */
export function printKitLabel(kit) {
  const body = `<div class="label qr-only">
    ${kit.kit_qr_image ? `<img src="data:image/png;base64,${kit.kit_qr_image}" alt="Kit QR" />` : ''}
  </div>`;
  const w = window.open('', '_blank', 'width=700,height=800');
  if (!w) return;
  w.document.write(labelDoc(`Kit ${kit.kit_number}`, body));
  w.document.close();
}

/**
 * @param {{ master_box_number?: string, box_number?: string, master_qr_image?: string }} box
 * @param {unknown} [_kits]
 */
export function printBoxLabel(box, _kits) {
  const body = `<div class="label qr-only">
    ${box.master_qr_image ? `<img src="data:image/png;base64,${box.master_qr_image}" alt="Master QR" />` : ''}
  </div>`;
  const w = window.open('', '_blank', 'width=700,height=800');
  if (!w) return;
  w.document.write(labelDoc(`Box ${box.master_box_number || box.box_number}`, body));
  w.document.close();
}
