import React, { useState } from 'react';
import { Lock, Mail, Phone, ShieldCheck, UserCheck, X } from 'lucide-react';
import { User } from 'firebase/auth';
import { UserProfile } from '../types/ecommerce';

interface AuthModalProps {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  isAdmin: boolean;
  onClose: () => void;
  onGoogleSignIn: () => Promise<User>;
  onEmailSignIn: (email: string, password: string) => Promise<User>;
  onEmailRegister: (email: string, password: string) => Promise<User>;
  onSaveProfile: (data: {
    fullName: string;
    phone: string;
    companyName?: string;
    taxNumber?: string;
    address?: string;
    city?: string;
  }) => Promise<void>;
  onBotHoneypotTriggered: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  firebaseUser,
  userProfile,
  isAdmin,
  onClose,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailRegister,
  onSaveProfile,
  onBotHoneypotTriggered,
}) => {
  const [authTab, setAuthTab] = useState<'google' | 'email'>('google');
  const [emailMode, setEmailMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState(userProfile?.fullName || firebaseUser?.displayName || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [companyName, setCompanyName] = useState(userProfile?.companyName || '');
  const [taxNumber, setTaxNumber] = useState(userProfile?.taxNumber || '');
  const [city, setCity] = useState(userProfile?.city || 'İstanbul');
  const [address, setAddress] = useState(userProfile?.address || '');
  const [honeypot, setHoneypot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const stepIsProfile = Boolean(firebaseUser && firebaseUser.emailVerified);

  const handleGoogleClick = async () => {
    setError('');
    setBusy(true);
    try {
      const user = await onGoogleSignIn();
      if (!fullName && user.displayName) {
        setFullName(user.displayName);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google ile giriş tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim().length > 0) {
      onBotHoneypotTriggered();
      return;
    }
    setError('');
    setInfoMsg('');
    setBusy(true);
    try {
      if (emailMode === 'register') {
        if (password.length < 6) {
          setError('Şifre en az 6 karakter olmalıdır.');
          setBusy(false);
          return;
        }
        await onEmailRegister(email, password);
        setInfoMsg(
          'E-posta doğrulama bağlantısı gönderildi. E-postanızı onayladıktan sonra telefon bilginizle fiyatları açabilirsiniz.'
        );
      } else {
        await onEmailSignIn(email, password);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setError(
          'E-posta/Şifre sağlayıcısı henüz Firebase Console üzerinden aktif edilmemiş. Hemen fiyat görmek için "Google + Telefon ile Hızlı Üyelik" sekmesini kullanabilirsiniz.'
        );
      } else if (msg.includes('invalid-credential') || msg.includes('wrong-password')) {
        setError('E-posta veya şifre hatalı.');
      } else if (msg.includes('email-already-in-use')) {
        setError('Bu e-posta adresi zaten kayıtlı. Giriş sekmesine geçebilirsiniz.');
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim().length > 0) {
      onBotHoneypotTriggered();
      return;
    }
    const cleanPhone = phone.replace(/\s+/g, ' ').trim();
    if (!/^[0-9+\-\s()]{10,24}$/.test(cleanPhone)) {
      setError('Lütfen geçerli bir telefon numarası girin (örn: 0532 555 44 33).');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Ad Soyad en az 2 karakter olmalıdır.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      await onSaveProfile({
        fullName,
        phone: cleanPhone,
        companyName,
        taxNumber,
        city,
        address,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Üyelik profili kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#11161F]/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-[#11161F] text-white">
          <div className="flex items-center gap-2.5">
            {stepIsProfile ? (
              <UserCheck className="w-5 h-5 text-[#EA6A20]" />
            ) : (
              <Lock className="w-5 h-5 text-[#EA6A20]" />
            )}
            <h2 id="auth-modal-title" className="text-base font-semibold font-display tracking-wide">
              {stepIsProfile
                ? 'Üyelik & Telefon Doğrulaması'
                : 'Nevcanoğlu Elektrik — Üye Girişi ve Kayıt'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg transition-colors"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {/* Hidden Honeypot */}
          <div className="hidden" aria-hidden="true">
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          {!stepIsProfile ? (
            <div className="space-y-5">
              <div className="p-4 bg-[#F6F7F9] border border-slate-200 rounded-lg space-y-1">
                <p className="text-sm font-semibold text-[#11161F]">
                  Toptan ve Perakende Fiyatları Görmek İçin Üye Olun
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  E-posta ve telefon numaranızla üyeliğinizi tamamladığınız anda tüm ürünlerin perakende ve toptan kademe fiyatları anında açılır.
                </p>
              </div>

              {/* Segmented Auth Selector */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('google');
                    setError('');
                  }}
                  className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    authTab === 'google'
                      ? 'bg-white text-[#11161F] shadow-sm'
                      : 'text-slate-600 hover:text-[#11161F]'
                  }`}
                >
                  Google + Telefon (Önerilen)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('email');
                    setError('');
                  }}
                  className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    authTab === 'email'
                      ? 'bg-white text-[#11161F] shadow-sm'
                      : 'text-slate-600 hover:text-[#11161F]'
                  }`}
                >
                  E-posta &amp; Şifre
                </button>
              </div>

              {authTab === 'google' ? (
                <div className="space-y-4">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleClick}
                    className="w-full flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:opacity-60 rounded-lg transition-colors"
                  >
                    <Mail className="w-4 h-4" />
                    {busy ? 'Bağlanıyor...' : 'Google Hesabı ile Devam Et'}
                  </button>
                  <p className="text-xs text-slate-500 text-center">
                    Sonraki adımda telefon numaranızı girerek fiyat listesini anında açabilirsiniz.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  <div className="flex items-center gap-4 text-xs font-medium border-b border-slate-200 pb-2">
                    <button
                      type="button"
                      onClick={() => setEmailMode('register')}
                      className={`pb-1 transition-colors ${
                        emailMode === 'register'
                          ? 'text-[#D95D1E] border-b-2 border-[#D95D1E]'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      Yeni Üyelik
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmailMode('login')}
                      className={`pb-1 transition-colors ${
                        emailMode === 'login'
                          ? 'text-[#D95D1E] border-b-2 border-[#D95D1E]'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      Mevcut Üye Girişi
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">E-posta Adresi</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="usta@firma.com"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Şifre</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="En az 6 karakter"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#11161F] hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {busy ? 'İşleniyor...' : emailMode === 'register' ? 'E-posta ile Kayıt Ol' : 'Giriş Yap'}
                  </button>
                </form>
              )}

              {firebaseUser && !firebaseUser.emailVerified && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                  E-posta adresiniz henüz doğrulanmadı. Gelen kutunuzdaki onay bağlantısına tıklayıp sayfayı yenileyin veya Google ile doğrudan giriş yapın.
                </div>
              )}

              {infoMsg && <p className="text-xs text-emerald-700 font-medium">{infoMsg}</p>}
              {error && <p className="text-xs text-rose-700 font-medium leading-relaxed">{error}</p>}
            </div>
          ) : (
            <form onSubmit={handleProfileSubmit} className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 bg-[#F6F7F9] border border-slate-200 rounded-lg">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 space-y-0.5">
                  <p className="font-semibold text-[#11161F]">
                    Doğrulanmış E-posta: {firebaseUser?.email}
                    {isAdmin ? ' · Yönetici Yetkisi Aktif' : ''}
                  </p>
                  <p className="text-slate-600">
                    Telefon numaranızı ve teslimat bilgilerinizi kaydederek üye fiyat listesini aktif edin.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ad Soyad *</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Örn: Ahmet Yılmaz"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Telefon Numarası *</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="tel"
                      required
                      maxLength={24}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0532 555 44 33"
                      className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Firma / Servis Adı (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Örn: Yıldız Teknik Servis"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vergi No / TCKN (Opsiyonel)</label>
                  <input
                    type="text"
                    maxLength={20}
                    value={taxNumber}
                    onChange={(e) => setTaxNumber(e.target.value)}
                    placeholder="Fatura bilgisi"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Şehir</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="İstanbul"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Varsayılan Teslimat Adresi</label>
                  <input
                    type="text"
                    maxLength={300}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Mahalle, sokak, no, ilçe"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                  />
                </div>
              </div>

              {error && <p className="text-xs text-rose-700 font-medium">{error}</p>}

              <div className="flex items-center justify-end gap-3 pt-2">
                {userProfile && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                  >
                    Kapat
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:opacity-60 rounded-lg transition-colors"
                >
                  {busy ? 'Kaydediliyor...' : 'Üyeliği Onayla ve Fiyatları Aç'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
