import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { applyTheme, getTheme } from './styles/themeMode'
import "./i18n";

applyTheme(getTheme())

if (import.meta.env.DEV) {
    import('./styles/debug.css');
    import('./debug.js');
}

createRoot(document.getElementById('root')).render(
    <StrictMode>
        <BrowserRouter>
            <App />
        </BrowserRouter>
    </StrictMode>,
)