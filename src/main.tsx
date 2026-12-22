import { aplicarTema, temaGuardado } from './tema'
import { iniciarPixel } from './pixel'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

aplicarTema(temaGuardado(), false);
iniciarPixel();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
