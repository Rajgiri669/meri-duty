// A real map inside the app: the canteens' zones as rings and each staff member as a dot.
//
// It is a small web page (Leaflet, carried inside the app, with OpenStreetMap's free map pictures)
// shown in a WebView, because that needs no Google Maps key and so no billing account. The page is
// loaded once; after that only the dots are sent to it, so the admin's zoom stays where they left it.

import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';

import { LEAFLET_CSS, LEAFLET_JS } from '../../vendor/leaflet';
import { C } from './theme';

export type MapZone = { name: string; lat: number; lng: number; radius: number };
export type MapDot = {
  id: string;
  name: string;
  /** The letter inside the dot. */
  letter: string;
  lat: number;
  lng: number;
  state: 'in' | 'out' | 'lost';
  /** Two short lines for the bubble that opens on a tap, already in the reader's language. */
  note: string;
  when: string;
};
export type MapData = {
  zones: MapZone[];
  dots: MapDot[];
  /** The view is fitted to everything again only when this changes (a different canteen was picked). */
  fitKey: string;
};
/** Something the screen asks the map to do; `n` only makes two equal asks different. */
export type MapAsk = { kind: 'focus'; id: string; n: number } | { kind: 'fit'; n: number } | null;

// The library types its props as "WebViewProps & undefined", which nothing can satisfy; this is the
// same component with the props it really takes.
type WebRef = { injectJavaScript: (js: string) => void };
const Web = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebRef> }>;

const PAGE = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>${LEAFLET_CSS}
html, body, #map { height: 100%; margin: 0; background: ${C.mutedBg}; }
body { -webkit-tap-highlight-color: transparent; font-family: sans-serif; }
.dot { position: relative; width: 34px; height: 34px; box-sizing: border-box; border-radius: 50%;
  border: 3px solid ${C.white}; box-shadow: 0 3px 8px rgba(20, 28, 51, 0.45);
  display: flex; align-items: center; justify-content: center; color: #fff; font: 700 15px/1 sans-serif; }
.dot.in { background: ${C.good}; }
.dot.out { background: ${C.bad}; }
.dot.lost { background: #7A849F; }
.dot.out::after { content: ''; position: absolute; left: -8px; top: -8px; right: -8px; bottom: -8px;
  border-radius: 50%; border: 2px solid ${C.bad}; animation: ring 1.6s ease-out infinite; }
@keyframes ring { from { transform: scale(0.7); opacity: 0.9; } to { transform: scale(1.25); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .dot.out::after { animation: none; opacity: 0.5; } }
.tag { position: absolute; left: 50%; top: 38px; transform: translateX(-50%); white-space: nowrap; display: none;
  background: #16203F; color: ${C.cream}; font: 600 12px/1 sans-serif; padding: 4px 7px; border-radius: 8px; }
.names .tag { display: block; }
.leaflet-tooltip.zone { background: ${C.white}; border: 1px solid ${C.line}; color: #16203F; font: 700 13px/1 sans-serif;
  border-radius: 9px; padding: 5px 8px; box-shadow: 0 2px 6px rgba(20, 28, 51, 0.25); }
.leaflet-tooltip.zone::before { display: none; }
.leaflet-popup-content { margin: 10px 14px; font: 14px/1.45 sans-serif; color: #16203F; }
.leaflet-popup-content b { font-size: 15px; }
.leaflet-popup-content span { color: ${C.muted}; }
</style>
</head>
<body>
<div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>
(function () {
  var map = L.map('map', { zoomControl: false }).setView([28.75, 77.1], 9);
  map.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
  // Canteen names sit under the staff dots, so that a name never hides a person.
  map.createPane('zoneNames').style.zIndex = 550;
  var layer = L.layerGroup().addTo(map);
  var marks = {};
  var points = [];
  var fitted = null;
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function names() {
    map.getContainer().classList.toggle('names', map.getZoom() >= 16);
  }
  map.on('zoomend', names);
  function fit() {
    if (points.length === 0) return;
    if (points.length === 1) map.setView(points[0], 17);
    else map.fitBounds(points, { padding: [44, 44], maxZoom: 18 });
  }
  function setData(d) {
    layer.clearLayers();
    marks = {};
    points = [];
    d.zones.forEach(function (z) {
      var ring = L.circle([z.lat, z.lng], { radius: z.radius, color: '#2C3450', weight: 2, fillColor: '#D9AC62', fillOpacity: 0.18 });
      ring.addTo(layer);
      var b = ring.getBounds();
      // The name stands on the top edge of the ring, clear of whoever is in the middle of it.
      L.tooltip({ permanent: true, direction: 'top', className: 'zone', offset: [0, -18], pane: 'zoneNames' })
        .setLatLng([b.getNorth(), z.lng])
        .setContent(esc(z.name))
        .addTo(layer);
      points.push(b.getNorthEast(), b.getSouthWest());
    });
    d.dots.forEach(function (p) {
      var icon = L.divIcon({
        className: '',
        html: '<div class="dot ' + p.state + '">' + esc(p.letter) + '</div><div class="tag">' + esc(p.name) + '</div>',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -16]
      });
      var m = L.marker([p.lat, p.lng], { icon: icon, zIndexOffset: p.state === 'out' ? 500 : 0 }).addTo(layer);
      m.bindPopup('<b>' + esc(p.name) + '</b><br>' + esc(p.note) + '<br><span>' + esc(p.when) + '</span>', { closeButton: false });
      marks[p.id] = m;
      points.push(m.getLatLng());
    });
    if (d.fitKey !== fitted) {
      fitted = d.fitKey;
      fit();
    }
    names();
  }
  window.__msg = function (m) {
    if (m.type === 'data') setData(m.data);
    else if (m.type === 'fit') fit();
    else if (m.type === 'focus' && marks[m.id]) {
      map.setView(marks[m.id].getLatLng(), Math.max(map.getZoom(), 17));
      marks[m.id].openPopup();
    }
  };
})();
</script>
</body>
</html>`;

export function LiveMap({ data, ask, style }: { data: MapData; ask: MapAsk; style?: StyleProp<ViewStyle> }) {
  const native = useRef<WebRef>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);

  function send(msg: object) {
    if (Platform.OS === 'web') {
      (frame.current?.contentWindow as unknown as { __msg?: (m: object) => void } | null)?.__msg?.(msg);
    } else {
      native.current?.injectJavaScript(`window.__msg(${JSON.stringify(msg)}); true;`);
    }
  }

  // Sent as text, so that a redraw with the very same dots does not touch the map at all.
  const json = JSON.stringify(data);
  useEffect(() => {
    if (ready) send({ type: 'data', data: JSON.parse(json) });
  }, [ready, json]);

  useEffect(() => {
    if (!ready || !ask) return;
    send(ask.kind === 'fit' ? { type: 'fit' } : { type: 'focus', id: ask.id });
  }, [ready, ask]);

  if (Platform.OS === 'web') {
    return (
      <View style={[{ flex: 1 }, style]}>
        {React.createElement('iframe', {
          ref: frame,
          srcDoc: PAGE,
          title: 'map',
          onLoad: () => setReady(true),
          style: { border: 0, width: '100%', height: '100%' },
        })}
      </View>
    );
  }
  return (
    <Web
      ref={native}
      source={{ html: PAGE }}
      originWhitelist={['*']}
      onLoadEnd={() => setReady(true)}
      javaScriptEnabled
      domStorageEnabled
      setSupportMultipleWindows={false}
      overScrollMode="never"
      androidLayerType="hardware"
      // 0.99: a WebView inside a view that fades in can crash older Android WebViews at full opacity.
      style={[{ flex: 1, backgroundColor: C.mutedBg, opacity: 0.99 }, style]}
      testID="live-map"
    />
  );
}
