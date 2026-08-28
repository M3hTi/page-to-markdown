import React from 'react';
import ReactDOM from 'react-dom/client';
import { Toaster } from 'sonner';
import { OptionsApp } from '@/options/OptionsApp';
import '@/options/options.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <OptionsApp />
    <Toaster position="bottom-center" richColors closeButton={false} />
  </React.StrictMode>,
);
