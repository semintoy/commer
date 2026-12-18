import React, { useMemo, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { BotTriggerReason } from '../hooks/useBotGuard';

interface BotVerificationModalProps {
  reason: BotTriggerReason;
  actionLabel: string;
  onSuccess: () => void;
  onCancel: () => void;
}

type ChallengeMode = 'math' | 'slider' | 'code';

export const BotVerificationModal: React.FC<BotVerificationModalProps> = ({
  reason,
  actionLabel,
  onSuccess,
  onCancel,
}) => {
  const challenge = useMemo(() => {
    const modes: ChallengeMode[] = ['math', 'slider', 'code'];
    const mode = modes[Math.floor(Math.random() * modes.length)];
    const a = Math.floor(Math.random() * 14) + 6;
    const b = Math.floor(Math.random() * 9) + 3;
    const sliderTarget = Math.floor(Math.random() * 45) + 35; // 35..80
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return { mode, a, b, answer: a + b, sliderTarget, code };
  }, []);

  const [inputVal, setInputVal] = useState('');
  const [sliderVal, setSliderVal] = useState(10);
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState('');

  const reasonText =
    reason === 'rapid_activity'
      ? 'Kısa sürede art arda yoğun işlem algılandı. Devam etmek için insan doğrulamasını tamamlayın.'
      : reason === 'suspicious_form'
      ? 'Otomatik form aktivitesi tespit edildi. Güvenlik doğrulamasını onaylayın.'
      : 'Periyodik güvenlik kontrolü: Hesap ve stok güvenliği için kısa doğrulamayı tamamlayın.';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim().length > 0) {
      setError('Güvenlik doğrulaması reddedildi.');
      return;
    }

    if (challenge.mode === 'math') {
      if (Number(inputVal.trim()) !== challenge.answer) {
        setError('İşlem sonucu hatalı, lütfen tekrar deneyin.');
        return;
      }
    } else if (challenge.mode === 'code') {
      if (inputVal.trim().toUpperCase() !== challenge.code) {
        setError('Güvenlik kodu eşleşmedi, harf ve rakamları kontrol edin.');
        return;
      }
    } else if (challenge.mode === 'slider') {
      if (Math.abs(sliderVal - challenge.sliderTarget) > 4) {
        setError('Sürgüyü işaretli hedef alana hizalayın.');
        return;
      }
    }

    onSuccess();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#11161F]/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bot-check-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#D95D1E]" />
            <h2 id="bot-check-title" className="text-base font-semibold text-[#11161F] font-display">
              Güvenlik &amp; Bot Doğrulaması
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg transition-colors"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Hidden Honeypot Trap */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="website_hp">Web sitesi</label>
            <input
              id="website_hp"
              name="website_hp"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-sm text-slate-700 leading-relaxed">{reasonText}</p>
            <p className="text-xs text-slate-500">Bekleyen işlem: {actionLabel}</p>
          </div>

          {challenge.mode === 'math' && (
            <div className="p-4 bg-[#F6F7F9] border border-slate-200 rounded-lg space-y-3">
              <p className="text-xs font-medium text-slate-500">Doğrulama Sorusu</p>
              <div className="flex items-center gap-4">
                <span className="font-mono text-2xl font-semibold text-[#11161F] tabular-nums tracking-wider select-none">
                  {challenge.a} + {challenge.b} = ?
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={inputVal}
                  onChange={(e) => {
                    setError('');
                    setInputVal(e.target.value);
                  }}
                  placeholder="Sonuç"
                  className="w-28 px-3 py-2 text-base font-mono font-semibold text-[#11161F] bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                />
              </div>
            </div>
          )}

          {challenge.mode === 'code' && (
            <div className="p-4 bg-[#F6F7F9] border border-slate-200 rounded-lg space-y-3">
              <p className="text-xs font-medium text-slate-500">Aşağıdaki 5 haneli kodu yazın</p>
              <div className="flex items-center justify-between gap-4">
                <div className="px-4 py-2 bg-[#11161F] text-white font-mono text-xl font-semibold tracking-[0.3em] rounded-lg select-none">
                  {challenge.code}
                </div>
                <input
                  type="text"
                  autoFocus
                  maxLength={5}
                  value={inputVal}
                  onChange={(e) => {
                    setError('');
                    setInputVal(e.target.value.toUpperCase());
                  }}
                  placeholder="Kodu girin"
                  className="flex-1 px-3 py-2 text-base font-mono font-semibold uppercase text-[#11161F] bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                />
              </div>
            </div>
          )}

          {challenge.mode === 'slider' && (
            <div className="p-4 bg-[#F6F7F9] border border-slate-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Sürgüyü turuncu hedef çizgisine getirin</span>
                <span className="font-mono font-medium tabular-nums">
                  Konum: {sliderVal}% / Hedef: {challenge.sliderTarget}%
                </span>
              </div>
              <div className="relative pt-2 pb-1">
                <div className="h-3 bg-slate-200 rounded-full relative overflow-hidden">
                  <div
                    className="absolute top-0 bottom-0 bg-[#D95D1E]/35 border-x-2 border-[#D95D1E]"
                    style={{
                      left: `${Math.max(0, challenge.sliderTarget - 4)}%`,
                      width: '8%',
                    }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderVal}
                  onChange={(e) => {
                    setError('');
                    setSliderVal(Number(e.target.value));
                  }}
                  className="w-full mt-2 accent-[#D95D1E] cursor-pointer"
                />
              </div>
            </div>
          )}

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] rounded-lg transition-colors"
            >
              Doğrula ve Devam Et
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
