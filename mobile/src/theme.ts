import { StyleSheet, useColorScheme } from 'react-native';

const light = {
  bg: '#f6f5f2', surface: '#ffffff', text: '#1c1b19', muted: '#6b6862', border: '#e2dfd8',
  accent: '#5b3fd6', accentText: '#ffffff', accentSoft: '#efebff', danger: '#b4232c',
  dangerSoft: '#fdecec', success: '#1e7a46',
};
const dark: typeof light = {
  bg: '#141317', surface: '#1d1c21', text: '#edebf0', muted: '#a19ea8', border: '#312f37',
  accent: '#9b85ff', accentText: '#141317', accentSoft: '#29243f', danger: '#ff8a8f',
  dangerSoft: '#3a1f22', success: '#6fd49b',
};

function makeStyles(c: typeof light) {
  return StyleSheet.create({
    fill: { flex: 1, backgroundColor: c.bg },
    text: { color: c.text, fontSize: 16, lineHeight: 24 },
    muted: { color: c.muted },
    brand: { color: c.accent, fontWeight: '700', letterSpacing: 0.32 },
    title: { color: c.text, fontSize: 24, lineHeight: 30, fontWeight: '700', marginBottom: 4 },
    button: { minHeight: 40, paddingVertical: 7, paddingHorizontal: 14, borderWidth: 1, borderColor: c.border,
      borderRadius: 10, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.text, fontSize: 15, lineHeight: 22, fontWeight: '500', textAlign: 'center' },
    accentButton: { borderColor: c.accent, backgroundColor: c.accent },
    accentButtonText: { color: c.accentText },
    disabled: { opacity: 0.6 },
    pressed: { opacity: 0.8 },
    authPage: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24, paddingHorizontal: 16 },
    authCard: { width: '100%', maxWidth: 384, paddingVertical: 32, paddingHorizontal: 28, borderWidth: 1,
      borderColor: c.border, borderRadius: 15, backgroundColor: c.surface },
    authBrand: { marginBottom: 16 },
    form: { gap: 16, marginTop: 24 },
    authFooter: { marginTop: 20, textAlign: 'center', color: c.muted },
    link: { color: c.accent, textDecorationLine: 'underline' },
    field: { gap: 5 },
    label: { fontWeight: '500' },
    input: { minHeight: 44, paddingVertical: 9, paddingHorizontal: 11, borderWidth: 1, borderColor: c.border,
      borderRadius: 10, backgroundColor: c.bg, color: c.text, fontSize: 16 },
    inputError: { borderColor: c.danger },
    hint: { color: c.muted, fontSize: 13, lineHeight: 20 },
    error: { color: c.danger, fontSize: 13, lineHeight: 20 },
    success: { color: c.success, fontSize: 13, lineHeight: 20 },
    errorBox: { gap: 12, alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 14,
      borderRadius: 10, backgroundColor: c.dangerSoft },
    pageStatus: { padding: 32, textAlign: 'center', color: c.muted },
    topbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12,
      paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface },
    topbarUser: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
    library: { width: '100%', maxWidth: 768, alignSelf: 'center', paddingVertical: 32, paddingHorizontal: 16 },
    libraryHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 16, marginBottom: 20 },
    empty: { gap: 8, paddingVertical: 40, paddingHorizontal: 24, borderWidth: 1, borderStyle: 'dashed',
      borderColor: c.border, borderRadius: 10 },
    centered: { textAlign: 'center' },
    trackList: { borderWidth: 1, borderColor: c.border, borderRadius: 10, backgroundColor: c.surface, overflow: 'hidden' },
    track: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
    trackBorder: { borderTopWidth: 1, borderColor: c.border },
    trackPlaying: { backgroundColor: c.accentSoft },
    trackNumber: { width: 20, textAlign: 'right', color: c.muted, fontVariant: ['tabular-nums'] },
    trackInfo: { flex: 1, minWidth: 0 },
    trackTitle: { fontWeight: '600' },
    trackStatus: { color: c.accent, fontSize: 13, lineHeight: 20 },
    libraryHint: { marginBottom: 12 },
    wallet: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12,
      marginBottom: 32, paddingVertical: 16, paddingHorizontal: 20, borderWidth: 1, borderColor: c.border,
      borderRadius: 10, backgroundColor: c.surface },
    walletStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 24 },
    statLabel: { color: c.muted, fontSize: 13, lineHeight: 20 },
    statValue: { fontWeight: '600', fontVariant: ['tabular-nums'] },
    balance: { color: c.accent, fontWeight: '600', fontSize: 20, lineHeight: 28, fontVariant: ['tabular-nums'] },
    fullWidth: { width: '100%' },
    player: { gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderTopWidth: 1,
      borderColor: c.border, backgroundColor: c.surface },
    playerControls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    progress: { flex: 1, height: 8, borderRadius: 4, backgroundColor: c.border, overflow: 'hidden' },
    progressValue: { height: '100%', backgroundColor: c.accent },
    playerTime: { color: c.muted, fontVariant: ['tabular-nums'], fontSize: 13 },
  });
}
const lightStyles = makeStyles(light);
const darkStyles = makeStyles(dark);
export function useTheme() {
  const isDark = useColorScheme() === 'dark';
  return { colors: isDark ? dark : light, styles: isDark ? darkStyles : lightStyles, isDark };
}
