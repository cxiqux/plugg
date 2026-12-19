import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';

import { Banner, Button, Field, Kicker, Muted, Screen, Title } from '@/components/ui';
import { resolveConnector } from '@/lib/api/charging';
import { isApiError } from '@/lib/api/client';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { ResolvedConnector } from '@/lib/api/types';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

/**
 * Leitura do QR do carregador ou do código impresso.
 * POST /v1/connectors/resolve com { qr } ou { code } devolve o conector e a tarifa.
 * A câmera só fica ligada com esta aba em foco; nenhuma imagem é gravada.
 */
export default function Scan() {
  const brand = useBrand();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [code, setCode] = useState('');
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Evita disparar várias resoluções para o mesmo QR enquanto ele continua na frente da câmera.
  const lastScan = useRef<{ data: string; at: number } | null>(null);

  async function resolve(input: { qr: string } | { code: string }, channel: 'qr' | 'code') {
    setResolving(true);
    setError(null);
    try {
      const r: ResolvedConnector = await resolveConnector(input);
      queryClient.setQueryData(qk.resolve(r.code), r);
      router.push({ pathname: '/recarga/iniciar', params: { code: r.code, canal: channel } });
    } catch (err) {
      setError(
        isApiError(err, 'not_found')
          ? channel === 'qr'
            ? 'Este QR não é de um carregador deste operador.'
            : 'Não encontramos um conector com esse código.'
          : messageFor(err),
      );
    } finally {
      setResolving(false);
    }
  }

  function onScanned(result: BarcodeScanningResult) {
    const now = Date.now();
    if (resolving) return;
    if (lastScan.current && lastScan.current.data === result.data && now - lastScan.current.at < 4000) return;
    lastScan.current = { data: result.data, at: now };
    resolve({ qr: result.data }, 'qr');
  }

  const granted = permission?.granted;

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Kicker>Recarregar</Kicker>
        <Title>Aponte para o QR do carregador</Title>
      </View>
      {error && <Banner tone="danger" icon="alert-circle" title="Não deu certo" text={error} />}

      <View style={styles.viewfinder}>
        {granted && focused ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={resolving ? undefined : onScanned}
          />
        ) : (
          <>
            <Ionicons name="qr-code-outline" size={72} color="#3A3A36" />
            <Text style={styles.vfText}>
              {permission && !permission.canAskAgain ? 'A câmera está bloqueada nos ajustes do celular' : 'A câmera abre só nesta tela'}
            </Text>
            <Button
              label={permission && !permission.canAskAgain ? 'Abrir ajustes' : 'Permitir câmera'}
              icon="camera"
              onPress={permission && !permission.canAskAgain ? () => Linking.openSettings() : requestPermission}
              style={styles.permission}
            />
          </>
        )}
        {[styles.tl, styles.tr, styles.bl, styles.br].map((pos, i) => (
          <View key={i} style={[styles.corner, pos, { borderColor: brand.primaryColor }]} />
        ))}
        {resolving && (
          <View style={styles.resolving}>
            <ActivityIndicator color={palette.surface} />
            <Text style={styles.vfText}>Identificando o conector…</Text>
          </View>
        )}
      </View>

      <View style={styles.or}>
        <View style={styles.line} />
        <Muted>ou digite o código</Muted>
        <View style={styles.line} />
      </View>
      <Field
        label="Código do conector"
        placeholder="Ex.: P0011"
        autoCapitalize="characters"
        autoCorrect={false}
        value={code}
        onChangeText={(v) => setCode(v.toUpperCase())}
        hint="Fica impresso no carregador, abaixo do QR."
        maxLength={32}
        onSubmitEditing={() => code.trim().length >= 3 && resolve({ code: code.trim() }, 'code')}
      />
      <Button
        label={resolving ? 'Buscando…' : 'Continuar'}
        variant="dark"
        disabled={code.trim().length < 3 || resolving}
        onPress={() => resolve({ code: code.trim() }, 'code')}
      />
    </Screen>
  );
}

const C = 28;
const styles = StyleSheet.create({
  viewfinder: {
    height: 320,
    borderRadius: radius.xl,
    backgroundColor: palette.ink,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    overflow: 'hidden',
  },
  vfText: { fontFamily: fonts.body, fontSize: 13, color: '#8A8A84', textAlign: 'center', paddingHorizontal: space.lg },
  permission: { position: 'absolute', bottom: space.lg, left: space.lg, right: space.lg },
  resolving: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(18,18,18,0.7)', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  corner: { position: 'absolute', width: C, height: C, pointerEvents: 'none' },
  tl: { top: 40, left: 60, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 12 },
  tr: { top: 40, right: 60, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 12 },
  bl: { bottom: 90, left: 60, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 12 },
  br: { bottom: 90, right: 60, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 12 },
  or: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  line: { flex: 1, height: 1, backgroundColor: palette.line },
});
