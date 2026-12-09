import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ThemeProvider } from './context/ThemeContext';
import './top-menu/top-menu.css';
import './components/VerifyMark.css';
import './standalone-ui.css';
import './agent-run/agent-run.css';
import './components/JsonPane.css';
import './App.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </React.StrictMode>,
);
