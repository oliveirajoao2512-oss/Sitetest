import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useMe, useStatus } from './api/hooks';
import { RealtimeProvider } from './api/realtime';
import { AppProvider } from './components/AppContext';
import { Layout } from './components/Layout';
import { ErrorBox, Spinner } from './lib/ui';
import { AccountsPage } from './pages/Accounts';
import { CardsPage } from './pages/Cards';
import { LoginPage, SetupPage } from './pages/Auth';
import { DashboardPage } from './pages/Dashboard';
import { SettingsPage } from './pages/Settings';
import { TransactionsPage } from './pages/Transactions';

function LoggedIn() {
  const me = useMe();
  if (me.isLoading) return <Spinner />;
  if (!me.data) return <div className="p-6"><ErrorBox>Não foi possível carregar seus dados. Recarregue a página.</ErrorBox></div>;
  return (
    <AppProvider me={me.data.user} users={me.data.users}>
      <RealtimeProvider meId={me.data.user.id}>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<DashboardPage />} />
              <Route path="lancamentos" element={<TransactionsPage />} />
              <Route path="cartoes" element={<CardsPage />} />
              <Route path="contas" element={<AccountsPage />} />
              <Route path="ajustes" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </RealtimeProvider>
    </AppProvider>
  );
}

export function App() {
  const qc = useQueryClient();
  const status = useStatus();

  // Sessão expirou em qualquer chamada: volta para a tela de entrar.
  useEffect(() => {
    const onUnauthorized = () => qc.invalidateQueries({ queryKey: ['status'] });
    window.addEventListener('nd:unauthorized', onUnauthorized);
    return () => window.removeEventListener('nd:unauthorized', onUnauthorized);
  }, [qc]);

  if (status.isLoading) return <Spinner />;
  if (status.isError || !status.data) {
    return <div className="p-6"><ErrorBox>Não foi possível falar com o servidor. Confira a internet e recarregue.</ErrorBox></div>;
  }
  if (status.data.setupRequired) return <SetupPage status={status.data} />;
  if (!status.data.user) return <LoginPage />;
  return <LoggedIn />;
}
