import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import AuthGate from './AuthGate'
import LandingPage from './LandingPage'
import './index.css'
import './landing.css'
import './auth.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {window.location.pathname.replace(/\/+$/, '') === '/panel' ? <AuthGate /> : <LandingPage />}
  </StrictMode>,
)
