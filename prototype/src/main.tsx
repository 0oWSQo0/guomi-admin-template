import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App'
import { LayoutProvider } from './lib/layout'
import { ToastProvider } from './components/toast'
import { TooltipProvider } from './components/ui/tooltip'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <ToastProvider>
        <LayoutProvider>
          <App />
        </LayoutProvider>
      </ToastProvider>
    </TooltipProvider>
  </StrictMode>,
)
