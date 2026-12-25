import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App'
import { startSync } from './store/sync'
import { watchUpdate } from './store/update'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
void startSync()
watchUpdate()
