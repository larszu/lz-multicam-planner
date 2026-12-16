// Gebrandeter Kamerabericht (#294): eine HTML-Seite mit den Kameradaten
// (Format, Optik, Bildwinkel, Rig, Fahrt) im Kopf der Lars Zumpe
// Medienproduktion. Reine Textfunktion, ohne DOM.
import type { Camera, Lens, VenueCamera } from '../types';
import { kameraBildwinkel } from './bildwinkel';
import { rigLimits } from './rigLimits';


const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface BerichtKopf {
  titel: string;
  datum: string;
  version: string;
}

export function kameraBerichtHtml(
  cams: VenueCamera[],
  katalog: { customCameras: Camera[]; customLenses: Lens[] },
  kopf: BerichtKopf,
): string {
  const zeilen = cams.map((cam, i) => {
    const bw = kameraBildwinkel(cam, katalog);
    const fahrt = rigLimits(cam).travelM;
    const zellen = bw
      ? [
          bw.camDef.manufacturer + ' ' + bw.camDef.model,
          bw.sensor.name,
          bw.lensDef.manufacturer + ' ' + bw.lensDef.model,
          cam.focalLength.toFixed(1) + ' mm',
          `H ${bw.hDeg.toFixed(1)}° · V ${bw.vDeg.toFixed(1)}°`,
          cam.mountType ?? 'tripod',
          fahrt > 0 ? `±${fahrt.toFixed(1)} m` : '–',
        ]
      : ['?', '?', '?', cam.focalLength.toFixed(1) + ' mm', '?', cam.mountType ?? 'tripod', '–'];
    return `<tr><td>${i + 1}</td><td>${esc(cam.label)}</td>${zellen.map((z) => `<td>${esc(z)}</td>`).join('')}</tr>`;
  });
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>${esc(kopf.titel)}</title>
<style>
body{font-family:'Public Sans',system-ui,sans-serif;color:#16181D;margin:32px}
header{border-bottom:3px solid #1D324F;padding-bottom:8px;margin-bottom:16px}
h1{margin:0;font-size:22px}.sub{color:#5F636B;font-size:13px}
table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #E3E3DF}
th{color:#5F636B}footer{margin-top:24px;color:#5F636B;font-size:12px}
</style></head><body>
<header><div class="sub">Lars Zumpe Medienproduktion</div><h1>${esc(kopf.titel)}</h1><div class="sub">Kamerabericht · ${esc(kopf.datum)}</div></header>
<table><thead><tr><th>#</th><th>Kamera</th><th>Body</th><th>Format</th><th>Optik</th><th>Brennweite</th><th>Bildwinkel</th><th>Rig</th><th>Fahrt</th></tr></thead>
<tbody>${zeilen.join('\n')}</tbody></table>
<footer>LZ Multicam Planner v${esc(kopf.version)}</footer>
</body></html>`;
}
