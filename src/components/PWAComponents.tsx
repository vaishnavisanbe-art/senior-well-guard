import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../lib/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const baseClass =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-semibold text-[#15803D] bg-[#E8F5EC] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg transition-colors cursor-pointer'
      : 'inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold text-[#15803D] bg-[#E8F5EC] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={baseClass}>
        <Download className="w-4 h-4 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowIOSGuide(true)} className={baseClass}>
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>Install App</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 bg-[#12261C]/50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="bg-white border border-[#DCE6DF] rounded-2xl w-full max-w-sm p-6 shadow-xl">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h3 id="ios-install-title" className="font-display text-lg font-bold text-[#12261C]">
                  Install Senior Well Guard
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close installation guide"
                  className="p-1.5 rounded-lg text-[#4A6054] hover:bg-[#EFF5F1] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="space-y-2 text-sm text-[#4A6054] list-decimal list-inside leading-relaxed">
                <li>
                  Tap the <strong className="text-[#12261C]">Share</strong> button in your browser
                  toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-[#12261C]">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-[#12261C]">Add</strong> to launch Senior Well Guard as
                  an app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center gap-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2.5 text-xs font-medium text-[#B45309] shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        You are offline. Cached screens remain available, but live Firebase sync and SOS alerts
        require an internet connection.
      </span>
    </div>
  );
};
