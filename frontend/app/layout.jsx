import './globals.css';
import Sidebar from '@/components/layout/Sidebar';
import TopBar from '@/components/layout/TopBar';
import { ToastProvider } from '@/components/ui/Toast';
import { ThemeProvider } from '@/components/ui/ThemeProvider';
import CommandPalette from '@/components/ui/CommandPalette';

export const metadata = {
  title: 'GPay QR Kit Management',
  description: 'GPay Bulk QR Kit Management, Validation, Production & Traceability',
};

/**
 * @param {{ children: import('react').ReactNode }} props
 */
export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <ToastProvider>
            <div className="app-shell">
              <Sidebar />
              <div className="app-main">
                <TopBar />
                <div className="app-content">
                  {children}
                </div>
              </div>
            </div>
            <CommandPalette />
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
