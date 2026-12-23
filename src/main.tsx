import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from '@tanstack/react-router'
import { AppIntlProvider } from './i18n/provider'
import { router } from './router'
import { watchForAppUpdate } from './stores/app-update-store'
import { syncWithOtherTabs } from './stores/tab-sync'
import './styles/globals.css'

syncWithOtherTabs()
watchForAppUpdate()

// Nothing is drawn until the language in use arrives, so without this the
// screen's own chunk would only start downloading after it.
void router.load()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppIntlProvider>
      <RouterProvider router={router} />
    </AppIntlProvider>
  </StrictMode>,
)
