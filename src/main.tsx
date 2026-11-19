import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/fonts.css';
import './styles/base.css';
import { App } from './App';

const container = document.getElementById('root');
if (!container) throw new Error('Missing app root');

const tokens = getComputedStyle(document.documentElement);
function readColour(token: string) {
  const value = tokens.getPropertyValue(token).trim();
  // Keep swatch labels in six-digit hex if the CSS bundler shortened the value.
  return value.replace(/^#([\da-f])([\da-f])([\da-f])$/i, '#$1$1$2$2$3$3');
}

createRoot(container).render(
  <StrictMode>
    <App readColour={readColour} />
  </StrictMode>,
);
