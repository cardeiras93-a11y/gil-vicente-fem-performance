'use client';

import React, { useState, useEffect } from 'react';
import { Smartphone, Download, Share, PlusSquare, CheckCircle2, X, MoreVertical } from 'lucide-react';
import { isIosDevice, isPwaStandalone } from '@/lib/pushSubscription';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const PwaInstallFooterControl: React.FC = () => {
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState<boolean>(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showGuideModal, setShowGuideModal] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const checkMode = () => {
      setIsStandalone(isPwaStandalone());
      setIsIOS(isIosDevice());
      const ua = navigator.userAgent || '';
      // Detect WhatsApp / Instagram / Facebook / Messenger in-app browsers
      setIsInAppBrowser(/FBAN|FBAV|Instagram|WhatsApp|Line\/|MicroMessenger/i.test(ua));
    };

    checkMode();

    const mql = window.matchMedia ? window.matchMedia('(display-mode: standalone)') : null;
    const handleMediaChange = () => checkMode();
    if (mql) {
      if (mql.addEventListener) mql.addEventListener('change', handleMediaChange);
      else if ((mql as any).addListener) (mql as any).addListener(handleMediaChange);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowGuideModal(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      if (mql) {
        if (mql.removeEventListener) mql.removeEventListener('change', handleMediaChange);
        else if ((mql as any).removeListener) (mql as any).removeListener(handleMediaChange);
      }
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setDeferredPrompt(null);
        }
        return;
      } catch {
        // Fallback to manual guide modal
      }
    }
    setShowGuideModal(true);
  };

  if (isStandalone) {
    return (
      <div className="flex items-center space-x-1.5 text-emerald-400 font-bold">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>App no Ecrã Principal</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="flex items-center space-x-1.5 text-slate-300 hover:text-brand-lime transition-colors font-bold cursor-pointer text-left"
      >
        {deferredPrompt ? (
          <Download className="h-3.5 w-3.5 text-brand-lime shrink-0" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 text-brand-lime shrink-0" />
        )}
        <span className="underline decoration-slate-600 underline-offset-2">
          {deferredPrompt ? 'Instalar App no Ecrã Principal' : 'Afixar no Ecrã Principal (iOS / Android)'}
        </span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 backdrop-blur-sm p-4 pt-safe pb-safe animate-fade-in"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md my-auto rounded-2xl border border-red-500/40 bg-slate-900 p-5 shadow-2xl text-slate-100 space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-red-400">
                <Smartphone className="h-5 w-5" />
                <h3 className="text-sm font-black uppercase">Afixar App no Ecrã Principal</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isInAppBrowser && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 leading-relaxed">
                <strong className="text-amber-300">Aviso:</strong> Abriste o link dentro do WhatsApp/Instagram. Para afixar corretamente, toca primeiro em <strong>&quot;Abrir no Safari&quot;</strong> (iPhone) ou <strong>&quot;Abrir no Chrome&quot;</strong> (Android).
              </div>
            )}

            {isIOS ? (
              <div className="space-y-2.5 text-xs">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">iPhone / iPad (Safari)</p>
                <div className="flex items-start space-x-3 bg-dark-bg/80 p-3 rounded-xl border border-slate-800">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-white font-black text-xs">1</span>
                  <p className="text-slate-300 leading-relaxed">
                    Abre o link no <strong className="text-white">Safari</strong> e toca em <strong className="text-amber-300">Partilhar</strong> <Share className="h-3.5 w-3.5 inline text-amber-300" /> (fundo do ecrã).
                  </p>
                </div>
                <div className="flex items-start space-x-3 bg-dark-bg/80 p-3 rounded-xl border border-slate-800">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-white font-black text-xs">2</span>
                  <p className="text-slate-300 leading-relaxed">
                    Escolhe <strong className="text-amber-300">&quot;Adicionar ao Ecrã Principal&quot;</strong> <PlusSquare className="h-3.5 w-3.5 inline text-amber-300" /> e toca em <strong className="text-white">Adicionar</strong>.
                  </p>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
                  💡 Se já tinhas um ícone antigo no ecrã, apaga o antigo e adiciona novamente para garantir a versão mais recente.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Android (Google Chrome)</p>
                <div className="flex items-start space-x-3 bg-dark-bg/80 p-3 rounded-xl border border-slate-800">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-white font-black text-xs">1</span>
                  <p className="text-slate-300 leading-relaxed">
                    Abre o link no <strong className="text-white">Chrome</strong> e toca no menu <MoreVertical className="h-3.5 w-3.5 inline text-amber-300" /> (canto superior direito).
                  </p>
                </div>
                <div className="flex items-start space-x-3 bg-dark-bg/80 p-3 rounded-xl border border-slate-800">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-white font-black text-xs">2</span>
                  <p className="text-slate-300 leading-relaxed">
                    Seleciona <strong className="text-amber-300">&quot;Instalar aplicação&quot;</strong> ou <strong className="text-amber-300">&quot;Adicionar ao ecrã principal&quot;</strong>.
                  </p>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
                  💡 A app funciona exatamente igual tanto pelo link como pelo ícone no ecrã principal.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-700 text-white font-black text-xs uppercase tracking-wider hover:from-red-500 hover:to-red-600 active:scale-98 transition-all cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};
