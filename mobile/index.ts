// WalletConnect polyfills must load before ethers and the wallet SDK.
import '@walletconnect/react-native-compat';
import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);
