import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installDebugHook } from './debug';
import './index.css';
import { useUiStore } from './stores/uiStore';

installDebugHook();
// an old `#/…` link takes its new address before anything reads it
useUiStore.getState().follow();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
