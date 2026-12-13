import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from './src/auth/AuthProvider';
import { Body } from './src/components/UI';
import { AuthScreen } from './src/screens/AuthScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { useTheme } from './src/theme';
import { WalletProvider } from './src/web3/WalletProvider';

function Screens() {
  const { user, restoring } = useAuth();
  const { styles, isDark } = useTheme();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  useEffect(() => { if (user) setMode('login'); }, [user]);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!user && mode === 'register') { setMode('login'); return true; }
      return false;
    });
    return () => listener.remove();
  }, [user, mode]);
  return <SafeAreaView style={styles.fill}>
    <StatusBar style={isDark ? 'light' : 'dark'} />
    {restoring ? <Body style={styles.pageStatus}>Loading…</Body>
      : user ? <DashboardScreen />
        : <AuthScreen key={mode} mode={mode} onChangeMode={() => setMode(mode === 'login' ? 'register' : 'login')} />}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><AuthProvider><WalletProvider><Screens /></WalletProvider></AuthProvider></SafeAreaProvider>;
}
