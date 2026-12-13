"use client";

import "leaflet/dist/leaflet.css";

import L from "leaflet";
import { useEffect, useRef } from "react";

import { MAP_ATTRIBUTION, MAP_PREFIX, MAP_TILES, type MapMarker, type MapPoint, type MapProps } from "./map-types";

// a CSS pin instead of Leaflet's image icons: the bundler does not ship those, and one look everywhere
const pin = (active: boolean) =>
  L.divIcon({
    className: active ? "map-pin map-pin--active" : "map-pin",
    iconSize: [26, 26],
    iconAnchor: [13, 26],
  });

const latLng = (p: MapPoint): L.LatLngExpression => [p.lat, p.lon];

/** A pin's card: the ad's name, its salary or price, and a link to it. Built from DOM nodes, so the
 * words of an ad never run as HTML. */
function pinCard(m: MapMarker & { href: string; open: string }): HTMLElement {
  const card = document.createElement("div");
  card.className = "map-card";
  const add = (tag: string, className: string, text: string) => {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    card.append(node);
    return node;
  };
  if (m.label) add("strong", "map-card__title", m.label);
  if (m.detail) add("span", "map-card__detail", m.detail);
  (add("a", "map-card__open", m.open) as HTMLAnchorElement).href = m.href;
  return card;
}

/**
 * The one map of the site (posting form, "near me"). Loaded only when opened (LazyMap), so the
 * list pages and their search engines never pay for it, and the tiles are fetched only then.
 */
const NO_MARKERS: MapMarker[] = [];

export function LeafletMap({ center, zoom = 14, markers = NO_MARKERS, circle, onPick, pickHere, label, className }: MapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    if (!box.current) return;
    const created = L.map(box.current, { scrollWheelZoom: false }).setView(latLng(center), zoom);
    created.attributionControl.setPrefix(MAP_PREFIX);
    L.tileLayer(MAP_TILES, { attribution: MAP_ATTRIBUTION, maxZoom: 19 }).addTo(created);
    created.on("click", (e: L.LeafletMouseEvent) => pickRef.current?.({ lat: e.latlng.lat, lon: e.latlng.lng }));
    layer.current = L.layerGroup().addTo(created);
    map.current = created;
    return () => {
      created.remove();
      map.current = null;
    };
    // the map is made once; centre and contents follow below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const group = layer.current;
    const current = map.current;
    if (!group || !current) return;
    group.clearLayers();
    if (circle) {
      const ring = L.circle(latLng(circle.at), {
        radius: circle.radiusM,
        className: "map-circle",
      }).addTo(group);
      current.fitBounds(ring.getBounds(), { padding: [16, 16] });
    }
    for (const m of markers) {
      const marker = L.marker(latLng(m.at), {
        icon: pin(Boolean(m.active)),
        title: m.label,
        keyboard: Boolean(m.href),
      });
      if (m.href && m.open) marker.bindPopup(pinCard({ ...m, href: m.href, open: m.open }), { closeButton: true, maxWidth: 240 });
      else if (m.href) marker.on("click", () => window.location.assign(m.href as string));
      marker.addTo(group);
    }
  }, [markers, circle]);

  // a new centre (the town's point arrived) moves the map; the same one again leaves the visitor's view
  const { lat, lon } = center;
  useEffect(() => {
    if (!circle) map.current?.setView([lat, lon], zoom);
  }, [lat, lon, zoom, circle]);

  const pickCentre = () => {
    const c = map.current?.getCenter();
    if (c) onPick?.({ lat: c.lat, lon: c.lng });
  };

  const view = (
    <div ref={box} className={className ? `site-map ${className}` : "site-map"} role="application" aria-label={label} />
  );
  if (!onPick || !pickHere) return view;
  return (
    <div className="site-map-wrap">
      {view}
      <span className="site-map__aim" aria-hidden />
      <button type="button" className="btn btn--outline btn--sm site-map__pick" onClick={pickCentre}>
        {pickHere}
      </button>
    </div>
  );
}
