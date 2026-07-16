import { createRoot } from 'react-dom/client';

import App from '@/App';
import { VersionBadge } from '@/components/VersionBadge';
import { AuthProvider } from '@/hooks/AuthContext';
import { bootstrapAuth } from '@/services/bootstrap';

import './main.css';

const authService = bootstrapAuth();

createRoot(document.getElementById('root')!).render(
  <AuthProvider authService={authService}>
    <App />
    <VersionBadge />
  </AuthProvider>
);
