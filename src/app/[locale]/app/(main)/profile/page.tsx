'use client';

import { useTranslations, useLocale } from 'next-intl';
import { useRouter, usePathname, Link } from '@/navigation';
import { 
  ChevronRight, 
  LogOut, 
  Fingerprint, 
  UserCircle2, 
  Send, 
  Bell, 
  Moon, 
  Languages, 
  Key, 
  ShieldCheck, 
  Cpu, 
  Settings2,
  Sparkles,
  Zap,
  Camera,
  Check,
  X,
  Edit2,
  Loader2,
  Images,
  HelpCircle,
  Lock,
  Smartphone,
  Crown,
  DollarSign,
  Trash2,
  AlertTriangle,
  ShieldAlert,
  Mail
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { CreditBadge } from '@/components/ui/CreditBadge';
import React, { useEffect, useState, useRef } from 'react';
import { useAppData } from '@/components/providers/AppDataProvider';
import { profileService } from '@/lib/services/profileService';
import { Profile } from '@/lib/services/profileService';
import { supabase } from '@/lib/supabase';
import { SupportChatWidget } from '@/components/ui/SupportChatWidget';

import { useTheme } from 'next-themes';

export default function ProfilePage() {
  const t = useTranslations('profile');
  const commonT = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const { updateProfile: updateGlobalProfile } = useAppData();
  
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  
  // Account Deletion States (GDPR Art. 17)
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  
  // StoryBrand and dynamic routing states
  const [projectCount, setProjectCount] = useState(0);
  const [loadingCount, setLoadingCount] = useState(true);
  const [uploadingStoryBrand, setUploadingStoryBrand] = useState(false);
  const [storyBrandText, setStoryBrandText] = useState('');
  const [showPasteArea, setShowPasteArea] = useState(false);
  const [storyBrandError, setStoryBrandError] = useState<string | null>(null);
  const [expandedPreview, setExpandedPreview] = useState(false);
  const [isResettingMatrix, setIsResettingMatrix] = useState(false);
  
  // Promo code states
  const [promoCode, setPromoCode] = useState('');
  const [redeemingPromo, setRedeemingPromo] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoSuccess, setPromoSuccess] = useState<string | null>(null);
  
  const [authUserEmail, setAuthUserEmail] = useState<string | null>(null);

  // Language settings states
  const [showLanguageSettings, setShowLanguageSettings] = useState(false);
  const [tempContentLang, setTempContentLang] = useState('ru');
  const [tempSubtitleLang, setTempSubtitleLang] = useState('ru');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const storyBrandInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const loadProfileAndAuth = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        setIsLoggedIn(!!user && !user.is_anonymous);
        if (user?.email) {
          setAuthUserEmail(user.email);
        }

        let p = await profileService.getOrCreateProfile();
        let activeProf = p;

        if (activeProf && user) {
          const metaAvatar = user.user_metadata?.avatar_url || user.user_metadata?.picture || user.user_metadata?.photo_url;
          const userEmail = user.email;

          let updates: any = {};
          if (metaAvatar && !activeProf.avatar_url) {
            activeProf = { ...activeProf, avatar_url: metaAvatar };
            updates.avatar_url = metaAvatar;
          }
          if (userEmail && (!activeProf.email || activeProf.email.includes('anon_') || activeProf.email !== userEmail)) {
            activeProf = { ...activeProf, email: userEmail };
            updates.email = userEmail;
          }

          if (Object.keys(updates).length > 0) {
            profileService.updateProfile(activeProf.id, updates).catch(() => {});
          }
        }

        // Auto-heal missing avatar: check uploaded user_photos if still missing
        if (activeProf && !activeProf.avatar_url) {
          const { data: photos } = await supabase
            .from('user_photos')
            .select('photo_url')
            .eq('user_id', activeProf.id)
            .order('created_at', { ascending: false })
            .limit(1);
          if (photos && photos.length > 0 && photos[0].photo_url) {
            activeProf = { ...activeProf, avatar_url: photos[0].photo_url };
            profileService.updateProfile(activeProf.id, { avatar_url: photos[0].photo_url }).catch(() => {});
          }
        }

        setProfile(activeProf);
        if (activeProf?.full_name) {
          setEditName(activeProf.full_name);
        }
        
        // Load user StoryBrand text if exists
        if (activeProf && (activeProf as any).storybrand_raw_content) {
          setStoryBrandText((activeProf as any).storybrand_raw_content);
        }
        
        if (activeProf?.id) {
          const { count, error } = await supabase
            .from('projects')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', activeProf.id);
          
          if (!error && count !== null) {
            setProjectCount(count);
          }
        }
      } catch (e) {
        console.warn('[ProfilePage] Error loading profile/auth:', e);
      } finally {
        setLoadingCount(false);
      }
    };

    loadProfileAndAuth();

    const { data: authListener } = supabase.auth.onAuthStateChange((_event: any, session: any) => {
      setIsLoggedIn(!!session?.user && !session.user.is_anonymous);
    });
    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      const globalObj = typeof globalThis !== 'undefined' ? (globalThis as any) : {} as any;
      if (globalObj.window) {
        globalObj.window.location.href = '/auth'; // Force hard reload to clear frontend state/stores
      }
    } catch (err) {
      console.error('Logout failed:', err);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = (e.currentTarget as any).files?.[0];
    if (!file) return;

    setUploading(true);
    setSuccessMsg(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/${Date.now()}.${fileExt}`;
      const filePath = `avatars/${fileName}`;

      // Upload image to public 'media' storage bucket (reusing existing schema)
      const { error: uploadError } = await supabase.storage
        .from('media')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('media')
        .getPublicUrl(filePath);

      // Save to profile
      const success = await profileService.updateProfile(user.id, {
        avatar_url: publicUrl
      });

      if (success) {
        setProfile(prev => prev ? { ...prev, avatar_url: publicUrl } : null);
        updateGlobalProfile({ avatar_url: publicUrl });
        setSuccessMsg(t('uploadSuccess'));
        setTimeout(() => setSuccessMsg(null), 3000);
      }
    } catch (err) {
      console.error('Error uploading avatar:', err);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!profile || !editName.trim()) return;
    setSaving(true);
    setSuccessMsg(null);
    try {
      const success = await profileService.updateProfile(profile.id, {
        full_name: editName
      });
      if (success) {
        setProfile(prev => prev ? { ...prev, full_name: editName } : null);
        updateGlobalProfile({ full_name: editName });
        setIsEditing(false);
        setSuccessMsg(t('updateSuccess'));
        setTimeout(() => setSuccessMsg(null), 3000);
      }
    } catch (err) {
      console.error('Error saving profile:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleStoryBrandUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = (e.currentTarget as any).files?.[0];
    if (!file) return;

    setUploadingStoryBrand(true);
    setStoryBrandError(null);
    try {
      const reader = new FileReader();
      
      const fileText = await new Promise<string>((resolve, reject) => {
        reader.onload = (event) => resolve(event.target?.result as string || '');
        reader.onerror = (err) => reject(err);
        reader.readAsText(file);
      });

      if (fileText.trim().length < 50) {
        throw new Error(locale === 'ru' 
          ? 'Текст файла слишком короткий. Минимальный размер СториБренда — 50 символов.' 
          : 'File text is too short. Minimum StoryBrand length is 50 characters.');
      }

      const res = await fetch('/api/profile/storybrand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: fileText,
          filename: file.name,
          size: file.size
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');

      const nowStr = new Date().toISOString();
      setProfile(prev => prev ? {
        ...prev,
        storybrand_raw_content: fileText,
        storybrand_filename: file.name,
        storybrand_file_size: file.size,
        storybrand_updated_at: nowStr
      } as any : null);
      updateGlobalProfile({
        storybrand_raw_content: fileText,
        storybrand_filename: file.name,
        storybrand_file_size: file.size,
        storybrand_updated_at: nowStr
      } as any);

      setStoryBrandText(fileText);
      setSuccessMsg(locale === 'ru' ? 'СториБренд успешно сохранен!' : 'StoryBrand saved successfully!');
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: any) {
      setStoryBrandError(err.message || 'Ошибка загрузки файла');
    } finally {
      setUploadingStoryBrand(false);
      (e.currentTarget as any).value = '';
    }
  };

  const handleSavePastedStoryBrand = async () => {
    if (!storyBrandText.trim() || storyBrandText.trim().length < 50) {
      setStoryBrandError(locale === 'ru' 
        ? 'Текст слишком короткий. Минимальный размер — 50 символов.' 
        : 'Text is too short. Minimum is 50 characters.');
      return;
    }

    setUploadingStoryBrand(true);
    setStoryBrandError(null);
    try {
      const sizeBytes = new Blob([storyBrandText]).size;
      const res = await fetch('/api/profile/storybrand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: storyBrandText,
          filename: 'storybrand_manual.txt',
          size: sizeBytes
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');

      const nowStr = new Date().toISOString();
      setProfile(prev => prev ? {
        ...prev,
        storybrand_raw_content: storyBrandText,
        storybrand_filename: 'storybrand_manual.txt',
        storybrand_file_size: sizeBytes,
        storybrand_updated_at: nowStr
      } as any : null);
      updateGlobalProfile({
        storybrand_raw_content: storyBrandText,
        storybrand_filename: 'storybrand_manual.txt',
        storybrand_file_size: sizeBytes,
        storybrand_updated_at: nowStr
      } as any);

      setSuccessMsg(locale === 'ru' ? 'СториБренд сохранен!' : 'StoryBrand saved!');
      setTimeout(() => setSuccessMsg(null), 3000);
      setShowPasteArea(false);
    } catch (err: any) {
      setStoryBrandError(err.message || 'Ошибка сохранения текста');
    } finally {
      setUploadingStoryBrand(false);
    }
  };

  const handleStartStoryBrandInterview = () => {
    const promptMessage = locale === 'ru' 
      ? 'Привет! Я хочу заполнить свой СториБренд (пройти интервью).' 
      : 'Hello! I want to fill in my StoryBrand (go through the interview).';
      
    const win = typeof globalThis !== 'undefined' ? (globalThis as any).window : null;
    if (win) {
      const event = new win.CustomEvent('open-strategist', { detail: { message: promptMessage } });
      win.dispatchEvent(event);
    }
  };

  const handleDeleteStoryBrand = async () => {
    const confirmDelete = (globalThis as any).confirm?.(locale === 'ru' 
      ? 'Вы уверены, что хотите удалить СториБренд и вернуться к базовой ДНК?' 
      : 'Are you sure you want to delete the StoryBrand and fallback to base DNA?');
    
    if (!confirmDelete) return;

    setUploadingStoryBrand(true);
    try {
      const res = await fetch('/api/profile/storybrand', { method: 'DELETE' });
      if (!res.ok) throw new Error('Deletion failed');

      setProfile(prev => prev ? {
        ...prev,
        storybrand_raw_content: null,
        storybrand_filename: null,
        storybrand_file_size: null,
        storybrand_updated_at: null
      } as any : null);
      updateGlobalProfile({
        storybrand_raw_content: null,
        storybrand_filename: null,
        storybrand_file_size: null,
        storybrand_updated_at: null
      } as any);

      setStoryBrandText('');
      setSuccessMsg(locale === 'ru' ? 'СториБренд удален!' : 'StoryBrand deleted!');
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: any) {
      setStoryBrandError(err.message || 'Ошибка удаления');
    } finally {
      setUploadingStoryBrand(false);
    }
  };

  const handleResetMatrix = async () => {
    const globalObj = typeof globalThis !== 'undefined' ? (globalThis as any) : {} as any;
    const confirmed = globalObj.confirm?.(
      locale === 'ru'
        ? 'Вы уверены, что хотите полностью стереть всю текущую матрицу идей и запустить генерацию с нуля по новому СториБренду?'
        : 'Are you sure you want to completely erase the entire current idea matrix and start fresh generation based on your new StoryBrand?'
    );
    if (!confirmed) return;

    try {
      setIsResettingMatrix(true);
      const res = await fetch('/api/ideas/reset', {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      
      globalObj.localStorage?.removeItem('hideWelcomeIdeas');
      
      // Redirect to /app/ideas to see the clean slate generate ideas
      router.push('/app/ideas');
    } catch (err: any) {
      console.error('Failed to reset ideas:', err);
      globalObj.alert?.(
        locale === 'ru'
          ? `Ошибка очистки матрицы: ${err.message || err}`
          : `Failed to reset content matrix: ${err.message || err}`
      );
    } finally {
      setIsResettingMatrix(false);
    }
  };

  const handleRedeemPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) return;

    setRedeemingPromo(true);
    setPromoError(null);
    setPromoSuccess(null);

    try {
      const res = await fetch('/api/billing/promo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: promoCode.trim() })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || (locale === 'ru' ? 'Ошибка активации' : 'Activation failed'));
      }

      setPromoSuccess(locale === 'ru' 
        ? `Успешно! Получено +${data.creditsAdded} CR, уровень доступа: ${data.tier.toUpperCase()}`
        : `Success! Received +${data.creditsAdded} CR, tier: ${data.tier.toUpperCase()}`
      );
      setPromoCode('');

      // Update local profile state
      setProfile(prev => prev ? {
        ...prev,
        credits_balance: data.newBalance,
        tier: data.tier,
        subscription_status: 'active'
      } : null);
      updateGlobalProfile({
        credits_balance: data.newBalance,
        tier: data.tier,
        subscription_status: 'active'
      });

    } catch (err: any) {
      setPromoError(err.message || 'Error');
    } finally {
      setRedeemingPromo(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteConfirmInput.trim().toUpperCase() !== 'DELETE') return;
    setIsDeletingAccount(true);
    setDeleteAccountError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const accessToken = session?.access_token;

      const res = await fetch('/api/user/delete-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
        },
        body: JSON.stringify({
          userId: profile?.id,
          accessToken
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete account');
      }

      await supabase.auth.signOut().catch(() => {});
      const globalObj = typeof globalThis !== 'undefined' ? (globalThis as any) : {};
      if (globalObj.window) {
        globalObj.window.location.href = '/auth';
      }
    } catch (err: any) {
      setDeleteAccountError(err.message || 'Error executing account deletion');
      setIsDeletingAccount(false);
    }
  };

  const handleSaveLanguageSettings = async (newInterfaceLang: string, newContentLang: string, newSubtitleLang: string) => {
    // Check if content language changed
    const contentChanged = profile?.content_language !== newContentLang;
    if (contentChanged) {
      const confirmReset = (globalThis as any).confirm?.(
        locale === 'ru' 
        ? `Внимание! Вы меняете язык контента на "${newContentLang}". Это приведет к сбросу текущей матрицы идей, чтобы сгенерировать новую на новом языке. Продолжить?` 
        : `Warning! You are changing content language to "${newContentLang}". This will reset your current content matrix and regenerate it in the new language. Continue?`
      );
      if (!confirmReset) return;
    }
    
    // save to DB
    if (profile?.id) {
       await profileService.updateProfile(profile.id, {
         preferred_language: newInterfaceLang,
         content_language: newContentLang,
         subtitle_language: newSubtitleLang
       });
       setProfile({ ...profile, content_language: newContentLang, subtitle_language: newSubtitleLang, preferred_language: newInterfaceLang } as any);
       updateGlobalProfile({ content_language: newContentLang, subtitle_language: newSubtitleLang, preferred_language: newInterfaceLang } as any);
    }

    if (contentChanged) {
       await handleResetMatrix();
    }
    
    // Handle interface language change if needed
    if (newInterfaceLang !== locale) {
      const globalObj = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
      if (globalObj && typeof globalObj.document !== 'undefined') {
        globalObj.document.cookie = `NEXT_LOCALE=${newInterfaceLang}; path=/; max-age=31536000; SameSite=Lax`;
      }
      if (globalObj && typeof globalObj.window !== 'undefined') {
        globalObj.window.localStorage.setItem('NEXT_LOCALE', newInterfaceLang);
      }
      router.replace(pathname, { locale: newInterfaceLang });
    }
    
    setShowLanguageSettings(false);
  };

  const [imgErr, setImgErr] = useState(false);

  const isHeyGenLocked = !profile || (profile.tier !== 'pro' && profile.tier !== 'scale' && profile.tier !== 'superadmin' && (profile as any).role !== 'superadmin');

  const isSuperAdminUser = Boolean(
    profile && (
      String((profile as any).telegram_id) === '260669598' ||
      profile.email?.toLowerCase() === '0451611@gmail.com' ||
      (profile as any).tier === 'superadmin'
    )
  );

  const SETTINGS_SECTIONS = [
    ...(isSuperAdminUser ? [
      {
        title: locale === 'ru' ? 'СУПЕРАДМИНИСТРИРОВАНИЕ' : 'SUPERADMINISTRATIVE CONTROL',
        items: [
          {
            icon: Crown,
            label: locale === 'ru' ? '👑 Панель Управления Суперадмина' : '👑 SuperAdmin Control Panel',
            sub: locale === 'ru' ? 'Мониторинг юзеров, транзакций, кредитов и API' : 'User monitoring, transactions, credits & API status',
            href: '/app/admin',
            accent: '#A855F7'
          }
        ]
      }
    ] : []),
    {
      title: locale === 'ru' ? 'МОНЕТИЗАЦИЯ И ПАРТНЁРКА' : 'MONETIZATION & AFFILIATE',
      items: [
        {
          icon: DollarSign,
          label: locale === 'ru' ? '💸 Партнёрская программа (30%)' : '💸 30% Affiliate Program',
          sub: locale === 'ru' ? 'Зарабатывайте 30% в USD с оплат приглашённых и выводите средства от $100' : 'Earn 30% USD commission on referral purchases',
          href: '/app/profile/partner',
          accent: '#10B981'
        }
      ]
    },
    {
      title: t('sectionProfile'),
      items: [
        { icon: Sparkles, label: locale === 'ru' ? '✨ Мои AI Скиллы монтажа' : '✨ My AI Montage Skills', sub: locale === 'ru' ? 'Загрузка YouTube/скринов, Grill Me и память стиля' : 'Upload YouTube/screenshots, Grill Me & style memory', href: '/app/skills', accent: '#A855F7' },
        { icon: Fingerprint, label: t('dnaLabel'), sub: t('dnaSub'), href: `/app/profile/dna`, accent: '#D4AF37' },
        { 
          icon: Key, 
          label: locale === 'ru' ? 'API Ключи (BYOK)' : 'API Keys (BYOK)', 
          sub: locale === 'ru' ? 'Свои ключи: Claude, HeyGen, ElevenLabs, Groq, Gemini, Late.dev' : 'Custom keys: Claude, HeyGen, ElevenLabs, Groq, Gemini, Late.dev', 
          href: `/app/profile/byok`, 
          accent: '#00FFCC' 
        },
        { icon: Images, label: 'Мои фотографии', sub: 'Управление библиотекой фото для AI-синтеза', href: `/app/profile/photos`, accent: '#A855F7' },
        { icon: Send, label: t('telegramLabel'), sub: t('telegramSub'), href: `/app/profile/telegram`, accent: '#4D9EFF' },
      ],
    },
    {
      title: t('sectionPro'),
      items: [
        { icon: ShieldCheck, label: t('securityLabel'), sub: t('securitySub'), href: `/app/profile/security`, accent: '#FF4D6D' },
      ],
    },
    {
      title: t('sectionSettings'),
      items: [
        { icon: Bell, label: t('notifLabel'), sub: t('notifSub'), href: `/app/profile/notifications`, accent: '#9B5FFF' },
        { 
          icon: Languages, 
          label: locale === 'ru' ? 'Языковые Настройки' : 'Language Settings', 
          sub: locale === 'ru' ? 'Интерфейс, контент, субтитры' : 'Interface, Content, Subtitles', 
          onClick: () => {
            setTempContentLang(profile?.content_language || 'ru');
            setTempSubtitleLang(profile?.subtitle_language || 'ru');
            setShowLanguageSettings(true);
          }, 
          accent: '#00FFCC' 
        },
        { icon: Moon, label: t('themeLabel'), sub: theme === 'dark' ? 'Dark Mode (Deep Space)' : 'Light Mode (Industrial Gray)', onClick: toggleTheme, accent: '#4D9EFF' },
        { 
          icon: Smartphone, 
          label: locale === 'ru' ? 'Установить PWA Приложение' : 'Install PWA App', 
          sub: locale === 'ru' ? 'Полноэкранный режим без рамок браузера' : 'Immersive fullscreen application', 
          href: `/install`, 
          accent: '#FACC15' 
        },
        { 
          icon: HelpCircle, 
          label: locale === 'ru' ? 'Служба Поддержки' : 'Support & Admin', 
          sub: locale === 'ru' ? 'Написать сообщение напрямую суперадминистратору' : 'Send message directly to SuperAdmin in Telegram', 
          onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('open-support-chat')); },
          accent: '#00FFCC' 
        },
      ],
    },
  ];

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1
      }
    }
  };

  const itemVariants = {
    hidden: { y: 20, opacity: 0 },
    visible: { y: 0, opacity: 1 }
  };

  const displayEmail = authUserEmail || (profile?.email && !profile.email.includes('anon_') ? profile.email : null) || profile?.email || '';

  // Determine fallback initial letter
  const defaultInitial = (profile?.full_name && !profile.full_name.includes('Creator #')) 
    ? profile.full_name.charAt(0).toUpperCase() 
    : (displayEmail ? displayEmail.charAt(0).toUpperCase() : 'M');

  // Determine stable number in case full_name is missing
  const stableNum = profile ? parseInt(profile.id.slice(0, 4), 16) % 10000 : 0;
  const defaultName = locale === 'ru' ? `Медиа Криейтор #${stableNum}` : `Media Creator #${stableNum}`;
  const isStoryBrandUnlocked = projectCount >= 3 || (profile && ((profile as any).tier === 'pro' || (profile as any).tier === 'scale'));

  return (
    <motion.div 
      variants={containerVariants as any}
      initial="hidden"
      animate="visible"
      className="space-y-6 pb-24 pt-[max(3rem,calc(env(safe-area-inset-top,0px)+1rem))]"
    >
      {/* Profile Header - Dynamic & Fully Interactive */}
      <motion.div
        variants={itemVariants as any}
        className="relative overflow-hidden pt-4 pb-8 pl-16 pr-4 border-b border-white/10 bg-black/50"
      >
        <div className="absolute top-0 right-0 p-4 opacity-10 blur-sm">
          <Settings2 size={100} strokeWidth={1} className="text-yellow-500" />
        </div>

        <div className="flex items-start justify-between relative z-10">
          <div className="flex items-center gap-5">
            
            {/* Dynamic Avatar with photo upload & micro-animations */}
            <div className="relative group">
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleAvatarUpload} 
                className="hidden" 
                accept="image/*" 
              />
              <div 
                onClick={() => !uploading && (fileInputRef.current as any)?.click()}
                className="w-20 h-20 rounded-[2rem] bg-gradient-to-br from-purple-500/20 to-cyan-500/20 border border-white/10 flex items-center justify-center overflow-hidden cursor-pointer shadow-xl relative transition-all group-hover:scale-105 group-hover:border-cyan-500/50"
              >
                {uploading ? (
                  <Loader2 className="animate-spin text-cyan-400" size={24} />
                ) : (profile?.avatar_url && !imgErr) ? (
                  <img 
                    src={profile.avatar_url} 
                    alt={profile.full_name || 'Avatar'} 
                    className="w-full h-full object-cover" 
                    onError={() => setImgErr(true)}
                  />
                ) : (
                  <span className="text-3xl font-black text-cyan-400 select-none">
                    {defaultInitial}
                  </span>
                )}
                
                {/* Upload Hover Overlay */}
                {!uploading && (
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1">
                    <Camera size={16} className="text-white" />
                    <span className="text-[8px] font-black uppercase text-white/80 tracking-wider">
                      {t('uploadNewPhoto')}
                    </span>
                  </div>
                )}
              </div>
              <div className="absolute -bottom-1 -right-1 bg-[#00FFCC] w-6 h-6 rounded-full border-4 border-[#0b1229] flex items-center justify-center shadow-lg">
                <Zap size={10} className="text-black fill-black" />
              </div>
            </div>

            {/* Dynamic Details with Inline Edit Mode */}
            <div className="space-y-1">
              <AnimatePresence mode="wait">
                {isEditing ? (
                  <motion.div 
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    className="flex items-center gap-2"
                  >
                    <input 
                      type="text" 
                      value={editName}
                      onChange={(e) => setEditName((e.currentTarget as any).value)}
                      placeholder={t('editNamePlaceholder')}
                      className="bg-white/5 border border-white/10 rounded-xl px-3 py-1.5 text-white font-black text-lg tracking-tight focus:outline-none focus:border-cyan-500/50 w-full max-w-[200px]"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveProfile();
                        if (e.key === 'Escape') setIsEditing(false);
                      }}
                      autoFocus
                    />
                    <button 
                      onClick={handleSaveProfile}
                      disabled={saving || !editName.trim()}
                      className="p-2 rounded-xl bg-green-500/20 border border-green-500/30 hover:bg-green-500/30 text-green-400 hover:scale-105 active:scale-95 transition-all"
                    >
                      {saving ? <Loader2 className="animate-spin" size={14} /> : <Check size={14} />}
                    </button>
                    <button 
                      onClick={() => setIsEditing(false)}
                      className="p-2 rounded-xl bg-red-500/20 border border-red-500/30 hover:bg-red-500/30 text-red-400 hover:scale-105 active:scale-95 transition-all"
                    >
                      <X size={14} />
                    </button>
                  </motion.div>
                ) : (
                  <motion.div 
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    className="flex items-center gap-2.5"
                  >
                    <h1 className="text-2xl font-black text-white/90 tracking-tight leading-none">
                      {profile?.full_name || defaultName}
                    </h1>
                    <button 
                      onClick={() => {
                        setEditName(profile?.full_name || defaultName);
                        setIsEditing(true);
                      }}
                      className="p-1.5 rounded-lg bg-white/5 border border-white/10 hover:bg-white/15 transition-all text-white/40 hover:text-white/80"
                      title={t('editProfile')}
                    >
                      <Edit2 size={11} />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <p className="text-xs text-[#00FFCC]/90 font-mono flex items-center gap-1.5 pt-0.5 font-bold">
                <Mail size={12} className="text-[#00FFCC]" />
                <span>{displayEmail || 'authenticated_user'}</span>
              </p>
              
              <div className="flex items-center gap-2 pt-1">
                {/* Dynamically Styled Tier Badge */}
                <div 
                  onClick={() => router.push('/app/profile/subscription')}
                  className="px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 flex items-center gap-1.5 cursor-pointer hover:scale-105 active:scale-95 transition-all duration-200"
                >
                  <div className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
                  <span className="text-[9px] font-black uppercase text-yellow-400 tracking-wider">
                    {profile?.tier ? `${profile.tier} STATUS` : 'FREE STATUS'}
                  </span>
                </div>
                {/* Dynamic Calculated Credits Packs */}
                <CreditBadge 
                  credits={profile?.credits_balance ?? 0} 
                  packs={Math.max(0, Math.floor((profile?.credits_balance ?? 0) / 100))} 
                  onClick={() => router.push('/app/profile/subscription')}
                />
              </div>
            </div>

          </div>
        </div>

        {/* Global Toast Success Message */}
        <AnimatePresence>
          {successMsg && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute top-4 right-4 bg-green-500/10 border border-green-500/30 text-green-400 text-[10px] font-black uppercase tracking-wider px-4 py-2 rounded-xl z-20 backdrop-blur-md"
            >
              {successMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {/* DNA Quick Preview - Gold Style */}
        {profile?.digital_shadow_prompt && (
          <div className="mt-8 p-5 bg-yellow-500/5 border-y border-yellow-500/10 backdrop-blur-sm -mx-16">
            <div className="flex items-center gap-2 mb-2 px-16">
              <Fingerprint size={12} className="text-[#FACC15]" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#FACC15]/80">DNA Signature</span>
            </div>
            <p className="text-[11px] text-white/50 px-16 line-clamp-2 leading-relaxed italic">
              "{profile.digital_shadow_prompt}"
            </p>
          </div>
        )}

      </motion.div>

      {/* --- SUPERADMIN CONTROL CENTER BUTTON (Admin only) --- */}
      {isSuperAdminUser && (
        <motion.div
          variants={itemVariants as any}
          className="mx-4 p-6 rounded-[2rem] bg-gradient-to-r from-purple-950/80 via-indigo-950/80 to-black border border-purple-500/30 backdrop-blur-xl relative overflow-hidden shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-300 shadow-lg shadow-purple-500/20">
                <Crown size={22} />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-[8px] font-black uppercase tracking-widest border border-purple-500/30">
                    SUPERADMIN
                  </span>
                </div>
                <h3 className="text-sm font-black text-white mt-0.5">Панель Управления</h3>
                <p className="text-[10px] text-white/40 font-medium">Мониторинг юзеров, транзакций и ресурсов</p>
              </div>
            </div>

            <Link
              href="/app/admin"
              className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-black uppercase tracking-wider shadow-lg shadow-purple-600/30 transition-all flex items-center gap-1"
            >
              Открыть →
            </Link>
          </div>
        </motion.div>
      )}

      {/* --- STORYBRAND WIDGET (Mobile-First / Count Lock) --- */}
      <motion.div
        variants={itemVariants as any}
        className="mx-4 p-6 rounded-[2rem] bg-[#0c0c14]/80 border border-white/5 backdrop-blur-xl relative overflow-hidden"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Cpu className="text-purple-400" size={16} />
            <h3 className="text-sm font-black uppercase tracking-wider text-white">
              {locale === 'ru' ? 'СториБренд (Расширенный ДНК)' : 'StoryBrand (Extended DNA)'}
            </h3>
          </div>
          {isStoryBrandUnlocked && (
            <span className="px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-[8px] font-black uppercase tracking-wider">
              {locale === 'ru' ? 'АКТИВЕН (4+ пакет)' : 'ACTIVE (4+ pack)'}
            </span>
          )}
        </div>

        {loadingCount ? (
          <div className="flex items-center gap-2 py-4">
            <Loader2 className="animate-spin text-purple-400" size={16} />
            <span className="text-[10px] font-black uppercase tracking-widest text-white/30">Проверка прогресса...</span>
          </div>
        ) : !isStoryBrandUnlocked ? (
          // LOCKED / PROGRESS STATE (First 3 packages)
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest">
                  {locale === 'ru' ? 'Прогресс пакетов' : 'Package progress'}
                </span>
                <span className="text-[10px] font-black text-purple-400">
                  {projectCount} / 3
                </span>
              </div>
              {/* Progress bar */}
              <div className="w-full h-1.5 rounded-full bg-white/5 overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 shadow-[0_0_10px_rgba(168,85,247,0.4)] transition-all duration-500" 
                  style={{ width: `${(projectCount / 3) * 100}%` }}
                />
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-2xl bg-yellow-500/5 border border-yellow-500/10">
              <Lock size={16} className="text-yellow-500/80 shrink-0 mt-0.5" />
              <p className="text-[11px] text-white/50 leading-relaxed font-medium">
                {locale === 'ru' ? (
                  <>
                    Опция загрузки файла <b>СториБренда</b> станет доступна на 4-м пакете контента. 
                    Сейчас ИИ использует вашу стартовую «Цифровую ДНК» из 10 вопросов для стабилизации Tone of Voice. 
                    Создайте еще {3 - projectCount} {3 - projectCount === 1 ? 'проект' : 'проекта'}, чтобы разблокировать расширенный режим.
                  </>
                ) : (
                  <>
                    The <b>StoryBrand</b> upload feature will unlock on your 4th content pack.
                    The AI currently uses your onboarding 10-question "Digital DNA" to stabilize your Tone of Voice.
                    Create {3 - projectCount} more {3 - projectCount === 1 ? 'project' : 'projects'} to unlock the extended mode.
                  </>
                )}
              </p>
            </div>

            <button
              onClick={handleStartStoryBrandInterview}
              className="w-full py-3.5 rounded-xl bg-purple-600/20 border border-purple-500/30 hover:bg-purple-500/30 active:scale-95 transition-all text-purple-300 text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1.5 shadow-lg shadow-purple-950/20"
            >
              🧠 {locale === 'ru' ? 'Пройти интервью в ИИ-Стратеге' : 'Start Interview in AI-Strategist'}
            </button>
          </div>
        ) : (
          // UNLOCKED STATE (4th+ Package)
          <div className="space-y-4">
            <input 
              type="file" 
              ref={storyBrandInputRef} 
              onChange={handleStoryBrandUpload} 
              className="hidden" 
              accept=".txt,.md,.json" 
            />

            {profile && (profile as any).storybrand_filename ? (
              // StoryBrand uploaded successfully
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-purple-500/5 border border-purple-500/10 flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-white truncate">
                      📄 {(profile as any).storybrand_filename}
                    </p>
                    <p className="text-[9px] text-white/30 uppercase font-black mt-0.5">
                      {((profile as any).storybrand_file_size / 1024).toFixed(1)} KB · {locale === 'ru' ? 'Обновлен' : 'Updated'}: {new Date((profile as any).storybrand_updated_at).toLocaleDateString()}
                    </p>
                  </div>
                  
                  <button
                    onClick={handleDeleteStoryBrand}
                    disabled={uploadingStoryBrand}
                    className="p-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 active:scale-95 transition-all disabled:opacity-30"
                    title={locale === 'ru' ? 'Сбросить' : 'Reset'}
                  >
                    <X size={14} />
                  </button>
                </div>

                {/* Subtitle / visual note */}
                <div className="p-3.5 rounded-xl bg-green-500/5 border border-green-500/10 flex gap-2">
                  <Check size={14} className="text-green-400 shrink-0 mt-0.5" />
                  <p className="text-[10px] text-white/60 leading-relaxed font-bold">
                    {locale === 'ru' 
                      ? 'ИИ автоматически переключился на использование данных из вашего СториБренда для генерации сценариев и постов.' 
                      : 'AI has automatically switched to using your StoryBrand document for generating scripts and posts.'}
                  </p>
                </div>

                {/* Extracted Text Preview block with fadeout */}
                {storyBrandText && (
                  <div className="border border-white/5 rounded-2xl bg-black/40 overflow-hidden relative">
                    <div className="p-3 border-b border-white/5 flex items-center justify-between">
                      <span className="text-[9px] font-black uppercase tracking-wider text-white/40">
                        {locale === 'ru' ? 'Содержимое документа' : 'Document content'}
                      </span>
                      <button
                        onClick={() => setExpandedPreview(!expandedPreview)}
                        className="text-[9px] font-black uppercase text-purple-400 hover:text-purple-300"
                      >
                        {expandedPreview ? (locale === 'ru' ? 'Свернуть' : 'Collapse') : (locale === 'ru' ? 'Развернуть' : 'Expand')}
                      </button>
                    </div>
                    <div className={`p-4 text-[10.5px] text-white/50 font-mono leading-relaxed overflow-y-auto ${expandedPreview ? 'max-h-60' : 'max-h-16'}`}>
                      {storyBrandText}
                    </div>
                    {!expandedPreview && (
                      <div className="absolute bottom-0 inset-x-0 h-8 bg-gradient-to-t from-[#0e0e14] to-transparent pointer-events-none" />
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={() => (storyBrandInputRef.current as any)?.click()}
                    disabled={uploadingStoryBrand}
                    className="flex-1 py-3.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-wider active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-30"
                  >
                    {uploadingStoryBrand ? <Loader2 className="animate-spin" size={12} /> : '📁'} 
                    {locale === 'ru' ? 'Заменить файл' : 'Replace file'}
                  </button>

                  <button
                    onClick={() => {
                      setStoryBrandText((profile as any).storybrand_raw_content || '');
                      setShowPasteArea(true);
                      setStoryBrandError(null);
                    }}
                    className="py-3.5 px-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-white/70 text-[10px] font-black uppercase tracking-wider active:scale-95 transition-all"
                  >
                    {locale === 'ru' ? 'Редактировать' : 'Edit Text'}
                  </button>
                </div>

                <button
                  onClick={handleResetMatrix}
                  disabled={isResettingMatrix}
                  className="w-full mt-2 py-3.5 px-4 rounded-xl bg-red-950/40 border border-red-500/30 hover:bg-red-900/40 hover:border-red-500/50 text-red-400 hover:text-red-300 text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-30 shadow-lg shadow-red-950/20"
                >
                  {isResettingMatrix ? <Loader2 className="animate-spin" size={12} /> : '⚡'}
                  {locale === 'ru' ? 'Регенерировать всю матрицу идей' : 'Regenerate Content Matrix'}
                </button>
              </div>
            ) : (
              // Empty state
              <div className="space-y-4">
                <div className="text-center py-5 border border-dashed border-white/10 rounded-2xl bg-white/[0.01]">
                  <p className="text-[10px] font-black uppercase tracking-widest text-white/30">
                    {locale === 'ru' ? 'СториБренд не загружен' : 'StoryBrand not loaded'}
                  </p>
                  <p className="text-[9px] text-white/20 mt-1 max-w-[200px] mx-auto leading-relaxed">
                    {locale === 'ru' 
                      ? 'Загрузите текстовый файл или вставьте описание эксперта вручную' 
                      : 'Upload a text file or paste your expert description manually'}
                  </p>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => (storyBrandInputRef.current as any)?.click()}
                    disabled={uploadingStoryBrand}
                    className="flex-1 py-4 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-black uppercase tracking-widest shadow-lg shadow-purple-500/20 active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-30"
                  >
                    {uploadingStoryBrand ? <Loader2 className="animate-spin text-white" size={12} /> : '📁'} 
                    {locale === 'ru' ? 'Загрузить файл' : 'Upload File'}
                  </button>

                  <button
                    onClick={() => {
                      setStoryBrandText('');
                      setShowPasteArea(true);
                      setStoryBrandError(null);
                    }}
                    className="flex-1 py-4 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all flex items-center justify-center gap-1.5"
                  >
                    📝 {locale === 'ru' ? 'Вставить текст' : 'Paste Text'}
                  </button>
                </div>

                <button
                  onClick={handleStartStoryBrandInterview}
                  className="w-full py-4 rounded-2xl bg-purple-500/10 border border-purple-500/20 hover:bg-purple-500/20 text-purple-300 text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all flex items-center justify-center gap-1.5"
                >
                  🧠 {locale === 'ru' ? 'Пройти интервью в ИИ-Стратеге' : 'Start Interview in AI-Strategist'}
                </button>
              </div>
            )}

            {/* Paste/Edit Dialog Block */}
            {showPasteArea && (
              <div className="mt-3 p-4 rounded-2xl bg-black/40 border border-white/5 space-y-3">
                <span className="text-[9px] font-black uppercase tracking-wider text-purple-400 block">
                  {locale === 'ru' ? 'Ручной ввод СториБренда' : 'Manual StoryBrand Input'}
                </span>
                <textarea
                  value={storyBrandText}
                  onChange={(e) => setStoryBrandText((e.currentTarget as any).value)}
                  rows={6}
                  className="w-full bg-white/[0.04] border border-white/10 rounded-xl p-3 text-[11px] text-white/70 focus:border-purple-500/50 transition-all resize-none outline-none leading-relaxed font-medium placeholder:text-white/20"
                  placeholder={locale === 'ru' 
                    ? "Вставьте подробную информацию об эксперте, продукте, методологии и аудитории..." 
                    : "Paste detailed information about the expert, product, methodology, and audience..."}
                />
                
                {storyBrandError && (
                  <p className="text-red-400 text-[9.5px] font-bold">{storyBrandError}</p>
                )}

                <div className="flex gap-2 justify-end">
                  <button
                    onClick={() => setShowPasteArea(false)}
                    className="px-3.5 py-2 rounded-lg border border-white/10 text-white/50 hover:bg-white/5 text-[9px] font-black uppercase tracking-wider transition-all"
                  >
                    {locale === 'ru' ? 'Отмена' : 'Cancel'}
                  </button>
                  <button
                    onClick={handleSavePastedStoryBrand}
                    disabled={uploadingStoryBrand}
                    className="px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[9px] font-black uppercase tracking-wider active:scale-95 transition-all flex items-center gap-1 disabled:opacity-30"
                  >
                    {uploadingStoryBrand && <Loader2 className="animate-spin" size={10} />}
                    {locale === 'ru' ? 'Сохранить' : 'Save'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </motion.div>

      {/* --- PROMO CODE REDEMPTION WIDGET --- */}
      <motion.div
        variants={itemVariants as any}
        className="mx-4 p-6 rounded-[2rem] bg-[#0c0c14]/80 border border-white/5 backdrop-blur-xl relative overflow-hidden"
      >
        <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
          <Sparkles size={100} className="text-purple-400" />
        </div>

        <div className="flex items-center gap-2 mb-4">
          <Sparkles className="text-yellow-400" size={16} />
          <h3 className="text-sm font-black uppercase tracking-wider text-white">
            {locale === 'ru' ? 'Активация промокода' : 'Promo Code Activation'}
          </h3>
        </div>

        <form onSubmit={handleRedeemPromo} className="space-y-3">
          <p className="text-[10px] text-white/40 leading-relaxed uppercase tracking-wider font-bold">
            {locale === 'ru' 
              ? 'Введите промокод для активации пакета на месяц и начисления дополнительных кредитов.'
              : 'Enter promo code to activate a monthly package and credit extra balance.'}
          </p>

          <div className="flex gap-2">
            <input
              type="text"
              value={promoCode}
              onChange={(e: any) => setPromoCode(e.target.value)}
              placeholder={locale === 'ru' ? 'НАПРИМЕР: CREATOR100, PRO500' : 'E.G. CREATOR100, PRO500'}
              disabled={redeemingPromo}
              className="flex-1 bg-white/[0.04] border border-white/10 rounded-xl px-4 py-3 text-[11px] text-white focus:border-purple-500/50 outline-none transition-all uppercase placeholder:text-white/20 font-mono tracking-widest"
            />
            <button
              type="submit"
              disabled={redeemingPromo || !promoCode.trim()}
              className="px-6 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-30"
            >
              {redeemingPromo ? <Loader2 className="animate-spin" size={12} /> : '⚡'}
              {locale === 'ru' ? 'АКТИВИРОВАТЬ' : 'REDEEM'}
            </button>
          </div>

          {promoError && (
            <p className="text-red-400 text-[10px] font-bold mt-1 uppercase tracking-wider">
              ⚠️ {promoError}
            </p>
          )}

          {promoSuccess && (
            <p className="text-green-400 text-[10px] font-bold mt-1 uppercase tracking-wider">
              ✅ {promoSuccess}
            </p>
          )}
        </form>
      </motion.div>

      {/* Main Settings List */}
      <div className="space-y-8 px-1">
        {SETTINGS_SECTIONS.map((section) => (
          <motion.div 
            key={section.title} 
            variants={itemVariants as any}
            className="space-y-3"
          >
            <div className="flex items-center gap-2 px-2">
              <div className="w-1 h-3 rounded-full bg-white/20" />
              <h2 className="text-[10px] font-black uppercase tracking-[0.3em] text-white/30">
                {section.title}
              </h2>
            </div>
            
            <div className="overflow-hidden border-y border-white/[0.06] bg-black">
              {section.items.map((item, i) => {
                const content = (
                  <div className="group flex items-center gap-4 p-5 transition-all hover:bg-white/[0.05] active:scale-[0.98] cursor-pointer">
                    <div 
                      className="w-11 h-11 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-110"
                      style={{ 
                        background: `${item.accent}12`,
                        border: `1px solid ${item.accent}20`,
                        color: item.accent
                      }}
                    >
                      <item.icon size={20} strokeWidth={2} />
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-white/90 mb-0.5 group-hover:text-white transition-colors flex items-center gap-2">
                        {item.label}
                        {(item as any).locked && (
                          <span className="px-2 py-0.5 rounded-full bg-yellow-500/10 border border-yellow-500/20 text-yellow-500 text-[8px] font-black uppercase tracking-wider flex items-center gap-1">
                            <Lock size={8} className="fill-yellow-500/20" />
                            PRO
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-white/30 font-medium group-hover:text-white/50 transition-colors">
                        {item.sub}
                      </div>
                    </div>
                    
                    <ChevronRight size={16} className="text-white/10 group-hover:translate-x-1 transition-all" />
                  </div>
                );

                return (
                  <React.Fragment key={item.label}>
                    {(item as any).external ? (
                      <a href={item.href} target="_blank" rel="noopener noreferrer">{content}</a>
                    ) : item.href ? (
                      <Link href={item.href}>{content}</Link>
                    ) : (
                      <div onClick={(item as any).onClick}>{content}</div>
                    )}
                    {i < section.items.length - 1 && (
                      <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent mx-5" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Logout & Danger Zone Footer */}
      <motion.div variants={itemVariants as any} className="px-1 space-y-6">
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-3 py-5 rounded-[2rem] text-sm font-black transition-all hover:bg-[#FF4D6D]/10 active:scale-95 group cursor-pointer"
          style={{
            background: 'rgba(255,77,109,0.05)',
            border: '1px solid rgba(255,77,109,0.15)',
            color: '#FF4D6D',
          }}
        >
          <LogOut size={18} className="group-hover:rotate-12 transition-transform" />
          {commonT('logout').toUpperCase()}
        </button>

        {/* Danger Zone: GDPR Right to Erasure */}
        <div className="p-6 rounded-[2rem] bg-red-950/20 border border-red-500/20 backdrop-blur-xl text-left space-y-3">
          <div className="flex items-center gap-2 text-red-400 font-bold text-xs uppercase tracking-wider">
            <ShieldAlert size={16} />
            <span>Danger Zone · Personal Data Protection</span>
          </div>
          <p className="text-xs text-white/50 leading-relaxed font-medium">
            Under GDPR Article 17 (&quot;Right to Erasure&quot;) and the Law of Ukraine No. 2297-VI, you may permanently purge your account, profile, scripts, video renders, and credit history.
          </p>
          <button
            onClick={() => {
              setDeleteConfirmInput('');
              setDeleteAccountError(null);
              setShowDeleteModal(true);
            }}
            className="w-full py-3 px-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 font-bold text-xs uppercase tracking-wider hover:bg-red-500/20 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trash2 size={14} /> Delete Account & Purge Data (GDPR Art. 17)
          </button>
        </div>

        {/* Confirmation Modal */}
        <AnimatePresence>
          {showDeleteModal && (
            <div className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="w-full max-w-md bg-neutral-900 border border-red-500/40 rounded-3xl p-6 shadow-2xl text-left space-y-5 relative overflow-hidden"
              >
                <div className="flex items-center gap-3 text-red-400 font-black text-lg">
                  <div className="w-10 h-10 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center shrink-0">
                    <AlertTriangle size={22} />
                  </div>
                  <div>
                    <h3>Permanent Account Erasure</h3>
                    <p className="text-[10px] text-white/40 font-mono uppercase tracking-widest">GDPR Art. 17 Compliance</p>
                  </div>
                </div>

                <p className="text-xs text-neutral-300 font-medium leading-relaxed">
                  This action is <strong>irreversible</strong>. All your projects, AI video renders, Digital DNA settings, credit balance, and personal metadata will be <strong>permanently purged</strong> from our servers and database.
                </p>

                <div className="space-y-2">
                  <label htmlFor="delete-confirm-input" className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    Type <span className="text-red-400 font-mono">DELETE</span> to confirm:
                  </label>
                  <input
                    id="delete-confirm-input"
                    type="text"
                    value={deleteConfirmInput}
                    onChange={(e) => setDeleteConfirmInput(e.target.value)}
                    placeholder="DELETE"
                    className="w-full bg-black/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white font-mono uppercase focus:outline-none focus:border-red-500/60"
                  />
                </div>

                {deleteAccountError && (
                  <p className="text-xs text-red-400 font-bold bg-red-500/10 p-3 rounded-xl border border-red-500/20">
                    {deleteAccountError}
                  </p>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <button
                    onClick={() => setShowDeleteModal(false)}
                    disabled={isDeletingAccount}
                    className="flex-1 py-3.5 rounded-xl bg-white/5 border border-white/10 text-white font-bold text-xs uppercase tracking-wider hover:bg-white/10 transition-all cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleConfirmDeleteAccount}
                    disabled={deleteConfirmInput.trim().toUpperCase() !== 'DELETE' || isDeletingAccount}
                    className="flex-1 py-3.5 rounded-xl bg-red-600 text-white font-bold text-xs uppercase tracking-wider hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-red-600/30"
                  >
                    {isDeletingAccount ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <>
                        <Trash2 size={14} /> Purge Everything
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Language Settings Modal */}
        <AnimatePresence>
          {showLanguageSettings && (
            <div className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="w-full max-w-md bg-neutral-900 border border-purple-500/40 rounded-3xl p-6 shadow-2xl text-left space-y-5 relative overflow-hidden"
              >
                <div className="flex items-center gap-3 text-purple-400 font-black text-lg">
                  <div className="w-10 h-10 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center shrink-0">
                    <Languages size={22} />
                  </div>
                  <div>
                    <h3>{locale === 'ru' ? 'Языковые Настройки' : 'Language Settings'}</h3>
                  </div>
                </div>
                
                <div className="space-y-4">
                  {/* Interface Lang */}
                  <div>
                    <label className="text-[10px] font-black uppercase text-white/50 block mb-2">
                      {locale === 'ru' ? 'Язык Интерфейса' : 'Interface Language'}
                    </label>
                    <select 
                      id="interface-lang-select"
                      defaultValue={locale}
                      className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-[12px] text-white focus:border-purple-500/50 outline-none"
                    >
                      <option value="ru">Русский (Russian)</option>
                      <option value="en">English (English)</option>
                    </select>
                  </div>
                  
                  {/* Content Lang */}
                  <div>
                    <label className="text-[10px] font-black uppercase text-white/50 block mb-2">
                      {locale === 'ru' ? 'Язык Контента (Скрипты, Идеи)' : 'Content Language (Scripts, Ideas)'}
                    </label>
                    <select 
                      value={tempContentLang}
                      onChange={(e) => setTempContentLang(e.target.value)}
                      className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-[12px] text-white focus:border-purple-500/50 outline-none"
                    >
                      <option value="ru">Русский (Russian)</option>
                      <option value="en">English (English)</option>
                      <option value="de">Deutsch (German)</option>
                      <option value="fr">Français (French)</option>
                      <option value="uk">Українська (Ukrainian)</option>
                    </select>
                  </div>

                  {/* Subtitle Lang */}
                  <div>
                    <label className="text-[10px] font-black uppercase text-white/50 block mb-2">
                      {locale === 'ru' ? 'Язык Субтитров' : 'Subtitle Language'}
                    </label>
                    <select 
                      value={tempSubtitleLang}
                      onChange={(e) => setTempSubtitleLang(e.target.value)}
                      className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-[12px] text-white focus:border-purple-500/50 outline-none"
                    >
                      <option value="ru">Русский (Russian)</option>
                      <option value="en">English (English)</option>
                      <option value="de">Deutsch (German)</option>
                      <option value="fr">Français (French)</option>
                      <option value="uk">Українська (Ukrainian)</option>
                    </select>
                  </div>
                </div>

                <div className="flex gap-3 mt-6">
                  <button 
                    onClick={() => setShowLanguageSettings(false)}
                    className="flex-1 py-3 rounded-xl border border-white/10 text-white/50 text-[10px] font-black uppercase tracking-wider hover:bg-white/5"
                  >
                    {locale === 'ru' ? 'Отмена' : 'Cancel'}
                  </button>
                  <button 
                    onClick={() => {
                      const interfaceSelect = document.getElementById('interface-lang-select') as HTMLSelectElement;
                      handleSaveLanguageSettings(interfaceSelect.value, tempContentLang, tempSubtitleLang);
                    }}
                    className="flex-1 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-black uppercase tracking-wider shadow-lg shadow-purple-600/30"
                  >
                    {locale === 'ru' ? 'Сохранить' : 'Save'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>


        {isLoggedIn && profile && <SupportChatWidget />}

        <div className="text-center space-y-2 pb-8">
          <div className="flex items-center justify-center gap-2 opacity-20">
            <Cpu size={12} />
            <p className="text-[10px] font-black uppercase tracking-[0.4em]">
              {t('version')}
            </p>
          </div>
          <p className="text-[9px] font-bold text-white/10 uppercase tracking-widest">
            © 2026 SHERLOCK DIGITAL CORE
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}

