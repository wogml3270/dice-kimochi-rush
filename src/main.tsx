import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Duel from './duel/Duel';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('#root not found');

createRoot(root).render(
  <StrictMode>
    {new URLSearchParams(location.search).has('classic') ? <App /> : <Duel />}
  </StrictMode>,
);
