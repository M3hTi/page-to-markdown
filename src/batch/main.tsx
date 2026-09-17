import React from 'react';
import ReactDOM from 'react-dom/client';
import { Toaster } from 'sonner';
import { BatchApp } from '@/batch/BatchApp';
// Same shell as the options page; no styles of its own.
import '@/options/options.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BatchApp />
    <Toaster position="bottom-center" richColors closeButton={false} />
  </React.StrictMode>,
);
