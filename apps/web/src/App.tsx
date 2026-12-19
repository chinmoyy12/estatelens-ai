import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './lib/auth-context';
import { RealtimeSyncProvider } from './lib/sync-context';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppLayout } from './components/AppLayout';
import { OverviewPage } from './pages/OverviewPage';
import { PredictorPage } from './pages/PredictorPage';
import { ExplorePage } from './pages/ExplorePage';
import { ComparePage } from './pages/ComparePage';
import { MarketsPage } from './pages/MarketsPage';
import { SavedPage } from './pages/SavedPage';
import { HistoryPage } from './pages/HistoryPage';
import { ModelIntelligencePage } from './pages/ModelIntelligencePage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthPage } from './pages/AuthPage';
import { VisionPage } from './pages/VisionPage';
import { LocationRiskPage } from './pages/LocationRiskPage';
import { ForecastsPage } from './pages/ForecastsPage';
import { InvestmentLabPage } from './pages/InvestmentLabPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { CopilotPage } from './pages/CopilotPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { ResearchLabPage } from './pages/ResearchLabPage';
import { DownloadsPage } from './pages/DownloadsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={queryClient}>
          <RealtimeSyncProvider>
            <AuthProvider>
              <BrowserRouter basename={import.meta.env.BASE_URL}>
                <AppLayout>
                  <Routes>
                    <Route path="/" element={<OverviewPage />} />
                    <Route path="/predict" element={<PredictorPage />} />
                    <Route path="/explore" element={<ExplorePage />} />
                    <Route path="/compare" element={<ComparePage />} />
                    <Route path="/markets" element={<MarketsPage />} />
                    <Route path="/saved" element={<SavedPage />} />
                    <Route path="/history" element={<HistoryPage />} />
                    <Route path="/vision" element={<VisionPage />} />
                    <Route path="/location-risk" element={<LocationRiskPage />} />
                    <Route path="/forecasts" element={<ForecastsPage />} />
                    <Route path="/investment" element={<InvestmentLabPage />} />
                    <Route path="/portfolio" element={<PortfolioPage />} />
                    <Route path="/copilot" element={<CopilotPage />} />
                    <Route path="/documents" element={<DocumentsPage />} />
                    <Route path="/models" element={<ModelIntelligencePage />} />
                    <Route path="/data" element={<DataSourcesPage />} />
                    <Route path="/lab" element={<ResearchLabPage />} />
                    <Route path="/downloads" element={<DownloadsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/auth" element={<AuthPage />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </AppLayout>
              </BrowserRouter>
            </AuthProvider>
          </RealtimeSyncProvider>
        </QueryClientProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
