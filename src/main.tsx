import ReactDOM from 'react-dom/client';
import 'paper-ink/style.css';
import './global.less';
import App from './App';
import { hostAvailable, request } from './lib/bridge';
// Clipboard access is routed through VS Code, including remote / restricted Webviews.
if (hostAvailable) Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => request('clipboard', { text }) } });
ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
