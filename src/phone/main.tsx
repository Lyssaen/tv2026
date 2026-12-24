import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <h1 className="p-4 font-display text-2xl font-bold text-accent">Zapp</h1>
  </StrictMode>
)
