import { ActionSheetIOS, Alert, Linking, Platform } from 'react-native';

interface Destination {
  lat: number;
  lng: number;
  label: string;
}

interface RouteApp {
  name: string;
  /** Esquema do app; abre direto quando ele está instalado. */
  appUrl: (d: Destination) => string;
  /** Link universal usado quando o app não está instalado (abre no navegador ou na loja). */
  webUrl?: (d: Destination) => string;
}

const appleMaps: RouteApp = {
  name: 'Mapas',
  appUrl: ({ lat, lng, label }) => `maps://?daddr=${lat},${lng}&q=${encodeURIComponent(label)}`,
};

const googleMaps: RouteApp = {
  name: 'Google Maps',
  appUrl: ({ lat, lng }) => `comgooglemaps://?daddr=${lat},${lng}&directionsmode=driving`,
  webUrl: ({ lat, lng }) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`,
};

const waze: RouteApp = {
  name: 'Waze',
  appUrl: ({ lat, lng }) => `waze://?ll=${lat},${lng}&navigate=yes`,
  webUrl: ({ lat, lng }) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`,
};

async function launch(app: RouteApp, d: Destination) {
  try {
    await Linking.openURL(app.appUrl(d));
  } catch {
    // App não instalado: o openURL do esquema falha e caímos no link universal.
    if (app.webUrl) await Linking.openURL(app.webUrl(d)).catch(() => undefined);
  }
}

/**
 * "Traçar rota": o motorista escolhe o app de navegação.
 * Mostra sempre todas as opções: filtrar os instalados exigiria canOpenURL com
 * LSApplicationQueriesSchemes no Info.plist, que não vale no Expo Go.
 */
export function openRoute(d: Destination) {
  if (Platform.OS === 'ios') {
    const apps = [appleMaps, googleMaps, waze];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Abrir rota com', options: [...apps.map((a) => a.name), 'Cancelar'], cancelButtonIndex: apps.length },
      (i) => {
        if (i < apps.length) void launch(apps[i], d);
      },
    );
    return;
  }
  // Android: o Alert aceita no máximo 3 botões.
  Alert.alert('Abrir rota com', undefined, [
    { text: 'Cancelar', style: 'cancel' },
    { text: googleMaps.name, onPress: () => void launch(googleMaps, d) },
    { text: waze.name, onPress: () => void launch(waze, d) },
  ]);
}
