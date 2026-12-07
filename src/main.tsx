import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import AuthGate from './AuthGate'
import LandingPage from './LandingPage'
import ResetPasswordPage from './ResetPasswordPage'
import './index.css'
import './landing.css'
import './auth.css'
import './theme.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {window.location.pathname.replace(/\/+$/, '') === '/reset-password' ? <ResetPasswordPage /> : window.location.pathname.replace(/\/+$/, '') === '/panel' ? <AuthGate /> : <LandingPage />}
  </StrictMode>,
)
