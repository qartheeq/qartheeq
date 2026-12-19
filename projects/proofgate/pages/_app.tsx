import type { AppProps } from 'next/app';
import '../web/style.css';
export default function App({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
