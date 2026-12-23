// electron-builder-Konfiguration: die Basis steht unveraendert im Feld "build" der package.json.
// Hier kommt nur die Signierung dazu (Developer ID + Notarisierung, Azure Artifact Signing),
// und zwar nur mit gesetzten Secrets; sonst bleibt alles wie bisher (macOS ad hoc, Windows
// unsigniert). Siehe scripts/signierung.cjs und lz-lizenz/docs/signierung.md.
'use strict';
const { anwenden } = require('./scripts/signierung.cjs');

module.exports = anwenden(require('./package.json').build, {
  entitlements: 'build/entitlements.mac.plist',
});
