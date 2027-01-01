import { createRoot } from 'react-dom/client'
import { listen } from './sound'
import { App } from './ui/App'
import './ui/style.css'

listen()
createRoot(document.getElementById('root')!).render(<App />)
