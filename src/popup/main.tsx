import React from 'react';
import ReactDOM from 'react-dom/client';
import { Toaster } from 'sonner';
import { Popup } from '@/popup/Popup';
import '@/index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Popup />
    <Toaster position="bottom-center" richColors closeButton={false} />
  </React.StrictMode>,
);
