import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { applyTheme, getStoredTheme } from './theme';

// Apply the saved theme before the first render so the page doesn't flash.
applyTheme(getStoredTheme());

const root = ReactDOM.createRoot(document.getElementById('app-root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
