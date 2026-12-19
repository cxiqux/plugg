'use client';

/**
 * Mapa da rede com OpenStreetMap (sem chave), em Leaflet direto. Carregado só no navegador
 * (next/dynamic, ssr: false).
 *
 * O mapa nasce num efeito e morre no cleanup do mesmo efeito. Com o Cache Components do Next, a tela
 * anterior volta da Activity sem remontar: os efeitos rodam de novo e um mapa novo é criado no mesmo
 * div. (O MapContainer do react-leaflet reaproveitava o mapa já removido e quebrava com `_targets`.)
 *
 * Dois modos:
 * - lista: círculos coloridos pela saúde da estação, com nome no tooltip; o clique chama `onSelect`;
 * - formulário (`onPick`): um pino arrastável; clicar no mapa ou arrastar o pino escolhe a coordenada.
 */
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';

export interface MapPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  tone: 'ok' | 'warn' | 'danger' | 'off';
  detail?: string;
}

/** Pedido para centralizar o mapa num ponto; `key` muda a cada pedido. */
export interface MapFocus {
  lat: number;
  lng: number;
  zoom?: number;
  key: number;
}

const COLOR: Record<MapPoint['tone'], string> = { ok: '#C6F432', warn: '#F2B544', danger: '#FF7A6B', off: '#8F8F86' };
const DEFAULT_CENTER: L.LatLngTuple = [-23.5614, -46.6559];
const round6 = (n: number) => Number(n.toFixed(6));

const PIN = L.divIcon({
  className: '',
  html: '<span style="display:block;width:22px;height:22px;border-radius:9999px;background:var(--brand);border:3px solid #121212;box-shadow:0 2px 8px rgba(0,0,0,.45)"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default function StationMap({
  points,
  onSelect,
  onPick,
  focus,
  height = 420,
}: {
  points: MapPoint[];
  onSelect?: (id: string) => void;
  /** Clique no mapa ou arrasto do pino escolhe a coordenada (formulário de estação). */
  onPick?: (lat: number, lng: number) => void;
  focus?: MapFocus | null;
  height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  /** Últimos callbacks, sem recriar o mapa a cada render. */
  const handlers = useRef({ onSelect, onPick });
  /** O que já está desenhado e enquadrado, para não refazer a cada recarga da lista. */
  const drawn = useRef({ points: '', framed: '' });
  const picker = !!onPick;

  useEffect(() => {
    handlers.current = { onSelect, onPick };
  });

  // Ciclo de vida do mapa.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const map = L.map(el, { center: DEFAULT_CENTER, zoom: 12, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => handlers.current.onPick?.(round6(e.latlng.lat), round6(e.latlng.lng)));
    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    drawn.current = { points: '', framed: '' };
    return () => {
      // Para animação em curso: remover no meio de um zoom deixa o Leaflet sem o painel (`_leaflet_pos`).
      map.stop();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Marcadores e enquadramento.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    const signature = JSON.stringify(points);
    if (signature === drawn.current.points) return;
    drawn.current.points = signature;
    layer.clearLayers();
    for (const p of points) {
      if (picker) {
        const pin = L.marker([p.lat, p.lng], { icon: PIN, draggable: true, keyboard: false, title: 'Arraste para ajustar' });
        pin.on('dragend', () => {
          const at = pin.getLatLng();
          handlers.current.onPick?.(round6(at.lat), round6(at.lng));
        });
        pin.addTo(layer);
      } else {
        const marker = L.circleMarker([p.lat, p.lng], { radius: 9, color: '#121212', weight: 2, fillColor: COLOR[p.tone], fillOpacity: 1 });
        marker.bindTooltip(`<strong>${escape(p.name)}</strong>${p.detail ? `<div>${escape(p.detail)}</div>` : ''}`, { direction: 'top', offset: [0, -8] });
        marker.on('click', () => handlers.current.onSelect?.(p.id));
        marker.addTo(layer);
      }
    }
    // Enquadra só quando o conjunto de pontos muda (a lista recarrega a cada 20 s; o pino é arrastado).
    const ids = points.map((p) => p.id).join(',');
    if (points.length && ids !== drawn.current.framed) {
      drawn.current.framed = ids;
      // Sem animação: a tela pode sair (clique num marcador) antes de um zoom animado terminar.
      if (points.length === 1) map.setView([points[0]!.lat, points[0]!.lng], picker ? 16 : 15, { animate: false });
      else map.fitBounds(points.map((p) => [p.lat, p.lng] as L.LatLngTuple), { padding: [32, 32], animate: false });
    }
  }, [points, picker]);

  // Centraliza quando o endereço é localizado.
  useEffect(() => {
    if (!focus || !mapRef.current) return;
    mapRef.current.setView([focus.lat, focus.lng], focus.zoom ?? 17, { animate: false });
  }, [focus]);

  return <div ref={box} className="overflow-hidden rounded-lg border border-line" style={{ height }} />;
}
