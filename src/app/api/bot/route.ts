import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { monitoringService } from '@/lib/services/monitoringService';
import { isTelegramIdBlocked } from '@/lib/blockedUsers';

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';

export async function POST(req: NextRequest) {

  try {
    const body = await req.json();

    // Check if user is blocked
    const senderId = body?.message?.from?.id || body?.callback_query?.from?.id || body?.chat_member?.new_chat_member?.user?.id;
    if (senderId && isTelegramIdBlocked(senderId)) {
      console.warn(`[Telegram Bot] Blocked user ${senderId} attempted interaction. Ignoring.`);
      return NextResponse.json({ ok: true });
    }

    // 0. Handle chat_member (channel membership updates for VIP channel tracking)
    if (body.chat_member) {
      const update = body.chat_member;
      const chat = update.chat;
      const user = update.new_chat_member.user;
      const newStatus = update.new_chat_member.status;
      const oldStatus = update.old_chat_member.status;

      console.log(`[Telegram Bot Webhook] Member update in Chat ${chat.id}: User ${user.id} status changed from ${oldStatus} to ${newStatus}`);

      // Check if this chat is one of our VIP channels
      const starterChanId = process.env.TELEGRAM_STARTER_CHANNEL_ID;
      const proChanId = process.env.TELEGRAM_PRO_CHANNEL_ID;
      const scaleChanId = process.env.TELEGRAM_SCALE_CHANNEL_ID;
      
      const chatIdStr = String(chat.id);
      
      // Determine if a single shared channel is used for all tiers
      const isSharedChannel = !!starterChanId && 
        (!proChanId || starterChanId === proChanId) && 
        (!scaleChanId || starterChanId === scaleChanId);
      
      let eventTier: 'starter' | 'pro' | 'scale' | null = null;
      
      if (starterChanId && chatIdStr === starterChanId) {
        eventTier = 'starter';
      } else if (proChanId && chatIdStr === proChanId) {
        eventTier = 'pro';
      } else if (scaleChanId && chatIdStr === scaleChanId) {
        eventTier = 'scale';
      }

      if (eventTier) {
        const isLeft = newStatus === 'left' || newStatus === 'kicked';
        
        if (isLeft) {
          const { supabaseAdmin } = await import('@/lib/supabase');
          
          // Find profile by telegram_id
          const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('*')
            .eq('telegram_id', user.id)
            .single();
            
          // For shared channel, suspend subscription regardless of active tier. Otherwise match eventTier.
          const tierMatches = isSharedChannel
            ? (profile && (profile.tier === 'starter' || profile.tier === 'pro' || profile.tier === 'scale'))
            : (profile && profile.tier === eventTier);
            
          if (profile && tierMatches && profile.subscription_status === 'active') {
            const userTier = profile.tier || 'starter';
            
            // Update subscription_status to expired
            await supabaseAdmin
              .from('profiles')
              .update({ subscription_status: 'expired' })
              .eq('id', profile.id);
              
            console.log(`[Telegram Bot Webhook] Subscription suspended for User ${profile.id} (left channel ${userTier})`);

            try {
              const { notifySubscriptionChanged } = await import('@/lib/telegram');
              notifySubscriptionChanged({
                userId: profile.id,
                userEmail: profile.email,
                fullName: profile.full_name,
                avatarUrl: profile.avatar_url,
                telegramId: user.id,
                telegramUsername: user.username ? `@${user.username}` : undefined,
                oldTier: profile.tier,
                newTier: profile.tier,
                oldStatus: 'active',
                newStatus: 'expired',
                reason: `Пользователь покинул VIP-канал (${userTier.toUpperCase()})`
              }).catch(() => {});
            } catch (e) {}
            
            // Send warning direct message from bot to user
            const locale = profile.preferred_language === 'ru' ? 'ru' : 'en';
            
            const subUrl = userTier === 'starter' 
              ? process.env.NEXT_PUBLIC_TRIBUTE_SUB_URL_STARTER 
              : userTier === 'pro'
                ? process.env.NEXT_PUBLIC_TRIBUTE_SUB_URL_PRO
                : process.env.NEXT_PUBLIC_TRIBUTE_SUB_URL_SCALE;
                
            const warningText = locale === 'ru'
              ? `⚠️ *Ваша подписка на канал была отменена или завершена!*\n\nДоступ к функциям тарифа *${userTier.toUpperCase()}* в Студии приостановлен.\n\nДля возобновления доступа продлите подписку в Tribute.`
              : `⚠️ *Your channel subscription has expired or was cancelled!*\n\nAccess to the *${userTier.toUpperCase()}* features in the Studio has been suspended.\n\nTo restore access, please renew your subscription in Tribute.`;
              
            try {
              await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  chat_id: user.id,
                  text: warningText,
                  parse_mode: 'Markdown',
                  reply_markup: subUrl ? {
                    inline_keyboard: [
                      [
                        {
                          text: locale === 'ru' ? '💳 Продлить подписку' : '💳 Renew Subscription',
                          url: subUrl
                        }
                      ]
                    ]
                  } : undefined
                }),
              });
            } catch (tgErr) {
              console.error('[Telegram Bot Webhook] Failed to send cancellation warning DM:', tgErr);
            }
          }
        } else if (newStatus === 'member' || newStatus === 'administrator' || newStatus === 'creator') {
          // Auto-activate subscription on channel join fallback
          const { supabaseAdmin } = await import('@/lib/supabase');
          
          const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('*')
            .eq('telegram_id', user.id)
            .single();
            
          if (profile) {
            // For shared channel, activate keeping their existing tier. Otherwise use eventTier.
            const targetTier = isSharedChannel ? (profile.tier || 'starter') : eventTier;
            
            if (profile.subscription_status !== 'active' || profile.tier !== targetTier) {
              await supabaseAdmin
                .from('profiles')
                .update({ 
                  tier: targetTier,
                  subscription_status: 'active' 
                })
                .eq('id', profile.id);
                
              console.log(`[Telegram Bot Webhook] Subscription auto-activated/updated for User ${profile.id} (joined channel ${targetTier})`);

              try {
                const { notifySubscriptionChanged } = await import('@/lib/telegram');
                notifySubscriptionChanged({
                  userId: profile.id,
                  userEmail: profile.email,
                  fullName: profile.full_name,
                  avatarUrl: profile.avatar_url,
                  telegramId: user.id,
                  telegramUsername: user.username ? `@${user.username}` : undefined,
                  oldTier: profile.tier,
                  newTier: targetTier,
                  oldStatus: profile.subscription_status,
                  newStatus: 'active',
                  reason: `Вступление в VIP-канал (${targetTier.toUpperCase()})`
                }).catch(() => {});
              } catch (e) {}
              
              const locale = profile.preferred_language === 'ru' ? 'ru' : 'en';
              const welcomeText = locale === 'ru'
                ? `🎉 *Доступ активирован!*\n\nВы вступили в канал подписки. Ваш тариф *${targetTier.toUpperCase()}* успешно активирован в Студии!`
                : `🎉 *Access Activated!*\n\nYou have joined the subscription channel. Your *${targetTier.toUpperCase()}* plan is now active in the Studio!`;
                
              try {
                await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    chat_id: user.id,
                    text: welcomeText,
                    parse_mode: 'Markdown',
                  }),
                });
              } catch (tgErr) {
                console.error('[Telegram Bot Webhook] Failed to send welcome channel join message:', tgErr);
              }
            }
          }
        }
      }
      return NextResponse.json({ ok: true });
    }

    // 1. Handle pre_checkout_query (Telegram Stars Pre-checkout Check)
    if (body.pre_checkout_query) {

      const queryId = body.pre_checkout_query.id;
      const tgRes = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/answerPreCheckoutQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pre_checkout_query_id: queryId,
          ok: true,
        }),
      });
      const data = await tgRes.json();
      console.log('[Telegram Stars Webhook] answerPreCheckoutQuery response:', data);
      return NextResponse.json({ ok: true });
    }

    // 1.1. Handle callback_query (Inline Buttons)
    if (body.callback_query) {
      const cb = body.callback_query;
      const fromId = String(cb.from.id);
      const data = cb.data;
      const callbackQueryId = cb.id;

      // Answer callback query right away
      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: callbackQueryId }),
      });

      // Handle language selection callbacks
      if (data === 'set_lang_ru' || data === 'set_lang_en') {
        const targetLang = data === 'set_lang_ru' ? 'ru' : 'en';
        const { supabaseAdmin } = await import('@/lib/supabase');
        
        await supabaseAdmin
          .from('profiles')
          .update({ preferred_language: targetLang })
          .eq('telegram_id', fromId);

        const langMsg = targetLang === 'ru'
          ? `🇷🇺 *Язык успешно изменен на Русский!*\n\nТеперь все уведомления, сценарии и дайджесты будут приходить на русском языке.`
          : `🇬🇧 *Language successfully set to English!*\n\nAll notifications, scripts, and digests will now be sent in English.`;

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: cb.message.chat.id,
            text: langMsg,
            parse_mode: 'Markdown'
          })
        });
        return NextResponse.json({ ok: true });
      }

      const ADMIN_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '260669598';
      if (fromId === String(ADMIN_ID) && (data.startsWith('admin_') || data.startsWith('promo_'))) {
        const { getAdminOverviewStats, getAdminUsersList, getAdminPaymentsLog, getAdminTrafficSourcesReport } = await import('@/lib/admin');
        const { monitoringService } = await import('@/lib/services/monitoringService');

        let text = '';
        const inlineKeyboard = [
          [
            { text: '📊 Статистика', callback_data: 'admin_stats' },
            { text: '🌐 Источники (ИИ)', callback_data: 'admin_sources' }
          ],
          [
            { text: '👥 Юзеры', callback_data: 'admin_users' },
            { text: '💳 Оплаты', callback_data: 'admin_payments' }
          ],
          [
            { text: '🎟 Создать промокод', callback_data: 'admin_promo_create' },
            { text: '🛠 API Балансы', callback_data: 'admin_balances' }
          ],
          [
            { text: '🌐 Веб-Панель', url: 'https://www.virale.uno/ru/app/admin' }
          ]
        ];

        if (data === 'admin_promo_create') {
          const promoTierKeyboard = {
            inline_keyboard: [
              [
                { text: '🎁 FREE', callback_data: 'promo_tier:free' },
                { text: '⚡ CREATOR', callback_data: 'promo_tier:creator' }
              ],
              [
                { text: '🔥 PRO', callback_data: 'promo_tier:pro' },
                { text: '🚀 SCALE (МАКС)', callback_data: 'promo_tier:scale' }
              ],
              [
                { text: '🔙 В Главное меню', callback_data: 'admin_menu' }
              ]
            ]
          };

          await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: cb.message.chat.id,
              text: `🎟 *Конструктор Разовых Промокодов (Шаг 1 из 3)*\n\nВыберите *Тарифный Пакет*, который откроется пользователю при активации:`,
              parse_mode: 'Markdown',
              reply_markup: promoTierKeyboard
            })
          });
          return NextResponse.json({ ok: true });
        }

        if (data.startsWith('promo_tier:')) {
          const selectedTier = data.split(':')[1];
          const promoCredKeyboard = {
            inline_keyboard: [
              [
                { text: '1,000 CR', callback_data: `promo_cred:${selectedTier}:1000` },
                { text: '5,000 CR', callback_data: `promo_cred:${selectedTier}:5000` }
              ],
              [
                { text: '10,000 CR (Стандарт)', callback_data: `promo_cred:${selectedTier}:10000` },
                { text: '50,000 CR (Макс)', callback_data: `promo_cred:${selectedTier}:50000` }
              ],
              [
                { text: '100,000 CR (VIP)', callback_data: `promo_cred:${selectedTier}:100000` },
                { text: 'Без бонуса (0 CR)', callback_data: `promo_cred:${selectedTier}:0` }
              ],
              [
                { text: '🔙 Назад к выбору пакета', callback_data: 'admin_promo_create' }
              ]
            ]
          };

          await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: cb.message.chat.id,
              text: `🎟 *Конструктор Разовых Промокодов (Шаг 2 из 3)*\n\nВыбран пакет: *${selectedTier.toUpperCase()}*\n\nТеперь выберите количество начисляемых *Кредитов (Токенов)*:`,
              parse_mode: 'Markdown',
              reply_markup: promoCredKeyboard
            })
          });
          return NextResponse.json({ ok: true });
        }

        if (data.startsWith('promo_cred:')) {
          const [, selectedTier, selectedCreds] = data.split(':');
          const promoDurKeyboard = {
            inline_keyboard: [
              [
                { text: '7 Дней', callback_data: `promo_dur:${selectedTier}:${selectedCreds}:7` },
                { text: '30 Дней', callback_data: `promo_dur:${selectedTier}:${selectedCreds}:30` }
              ],
              [
                { text: '90 Дней', callback_data: `promo_dur:${selectedTier}:${selectedCreds}:90` },
                { text: '1 Год (365 Дней)', callback_data: `promo_dur:${selectedTier}:${selectedCreds}:365` }
              ],
              [
                { text: '♾️ Навсегда (Бессрочно)', callback_data: `promo_dur:${selectedTier}:${selectedCreds}:forever` }
              ],
              [
                { text: '🔙 Назад к кредитам', callback_data: `promo_tier:${selectedTier}` }
              ]
            ]
          };

          await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: cb.message.chat.id,
              text: `🎟 *Конструктор Разовых Промокодов (Шаг 3 из 3)*\n\nПакет: *${selectedTier.toUpperCase()}*\nКредиты: *+${parseInt(selectedCreds, 10).toLocaleString()} CR*\n\nВыберите *Срок Действия* тарифного пакета:`,
              parse_mode: 'Markdown',
              reply_markup: promoDurKeyboard
            })
          });
          return NextResponse.json({ ok: true });
        }

        if (data.startsWith('promo_dur:')) {
          const [, selectedTier, selectedCreds, durStr] = data.split(':');
          const credsNum = parseInt(selectedCreds, 10) || 0;
          
          // Generate unique single-use promo code
          const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
          const generatedCode = `${selectedTier.toUpperCase()}-${credsNum >= 1000 ? Math.round(credsNum / 1000) + 'K' : credsNum}-${randHex}`;

          const { supabaseAdmin } = await import('@/lib/supabase');
          
          let durLabel = 'Бессрочно (Навсегда)';
          if (durStr !== 'forever') {
            const days = parseInt(durStr, 10) || 30;
            const expDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
            durLabel = `${days} Дней (до ${expDate.toLocaleDateString('ru-RU')})`;
          }

          const { error: insertErr } = await supabaseAdmin
            .from('promo_codes')
            .insert([{
              code: generatedCode,
              tier: selectedTier,
              credits_bonus: credsNum,
              is_used: false,
              used_by: null,
              created_at: new Date().toISOString()
            }]);

          if (insertErr) {
            console.error('[Bot Admin Promo] Failed to insert promo code:', insertErr);
            await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: cb.message.chat.id,
                text: `❌ *Ошибка при создании промокода в БД:* ${insertErr.message}`,
                parse_mode: 'Markdown'
              })
            });
            return NextResponse.json({ ok: true });
          }

          const successText = `🎉 *РАЗОВЫЙ ПРОМОКОД УСПЕШНО СОЗДАН!*\n\n` +
            `🔑 *Промокод:* \`${generatedCode}\`\n\n` +
            `📦 *Пакет:* \`${selectedTier.toUpperCase()}\`\n` +
            `⚡ *Токены/Кредиты:* \`+${credsNum.toLocaleString()} CR\`\n` +
            `⏰ *Срок действия:* \`${durLabel}\`\n` +
            `🔒 *Ограничение:* \`Одноразовый (1 активация)\`\n\n` +
            `💡 _Нажмите на код выше, чтобы скопировать его и отправьте пользователю. Он активируется на странице Профиль -> Активация промокода._`;

          await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: cb.message.chat.id,
              text: successText,
              parse_mode: 'Markdown',
              reply_markup: {
                inline_keyboard: [
                  [
                    { text: '🎟 Создать ещё промокод', callback_data: 'admin_promo_create' }
                  ],
                  [
                    { text: '🔙 В Главное меню', callback_data: 'admin_menu' }
                  ]
                ]
              }
            })
          });
          return NextResponse.json({ ok: true });
        }

        if (data === 'admin_menu') {
          text = `👑 *Панель Суперадминистратора*\n\nВыберите нужный раздел или перейдите в полную веб-версию:`;
        } else if (data === 'admin_sources') {
          const sourcesReport = await getAdminTrafficSourcesReport();
          const srcLines = Object.entries(sourcesReport.sourcesBreakdown)
            .map(([src, count]) => `• *${src}*: \`${count}\` чел.`)
            .join('\n');

          const discLines = Object.entries(sourcesReport.discoveryBreakdown)
            .map(([disc, count]) => `• *${disc}*: \`${count}\` чел.`)
            .join('\n');

          text = `🌐 *Отчет по источникам трафика и ИИ-переходам*\n\n` +
            `• Проанализировано пользователей: *${sourcesReport.totalAnalyzed}*\n` +
            `• Переходов из ИИ-сервисов (ChatGPT/Perplexity): *${sourcesReport.aiTrafficCount}*\n` +
            `• Dark Traffic (Прямой на глубокий URL): *${sourcesReport.darkTrafficCount}*\n\n` +
            `*Разбивка по техническим источникам:*\n${srcLines || 'Данных нет'}\n\n` +
            `*Опрос при онбординге (Zero-Party Data):*\n${discLines || 'Данных нет'}`;
        } else if (data === 'admin_stats') {
          const stats = await getAdminOverviewStats();
          text = `📊 *Статистика Платформы*\n\n` +
            `• Всего пользователей: *${stats.totalUsers}*\n` +
            `• Новых сегодня: *+${stats.newUsersToday}*\n` +
            `• Новых за неделю: *+${stats.newUsersThisWeek}*\n` +
            `• Активных подписок: *${stats.activeSubscriptions}*\n\n` +
            `*Разбивка по тарифам:*\n` +
            `└ Free: ${stats.tierCounts.free} | Creator: ${stats.tierCounts.creator} | Pro: ${stats.tierCounts.pro} | Scale: ${stats.tierCounts.scale}\n\n` +
            `• Кредитов в обороте: *${stats.totalCreditsInCirculation.toLocaleString()} CR*\n` +
            `• Рендеров выполнено: *${stats.totalRenders}* из *${stats.totalProjects}* проектов`;
        } else if (data === 'admin_users') {
          const res = await getAdminUsersList({ limit: 5 });
          const userLines = res.users.map((u, i) =>
            `${i + 1}. *${u.full_name || 'Творец'}* (\`${u.email}\`)\n` +
            `   └ Тариф: *${(u.tier || 'free').toUpperCase()}* | Баланс: *${u.credits_balance} CR* | Рег: ${new Date(u.created_at).toLocaleDateString()}`
          ).join('\n\n');
          text = `👥 *Последние зарегистрированные юзеры* (всего ${res.total}):\n\n${userLines}`;
        } else if (data === 'admin_payments') {
          const payments = await getAdminPaymentsLog(5);
          const payLines = payments.map((p: any, i: number) =>
            `${i + 1}. *${p.profiles?.full_name || p.profiles?.email || 'Пользователь'}*\n` +
            `   └ +*${p.amount} CR* (${p.transaction_type}) | ${new Date(p.created_at).toLocaleString()}`
          ).join('\n\n');
          text = `💳 *Последние пополнения и оплаты*:\n\n${payLines || 'Записей нет'}`;
        } else if (data === 'admin_balances') {
          const report = await monitoringService.getFullSystemReport();
          const statusEmoji = (s: string) => s === 'critical' ? '🔴' : s === 'warning' ? '🟡' : '🟢';
          const reportText = report.map(r =>
            `${statusEmoji(r.status)} *${r.provider}*\n` +
            `Remaining: ${typeof r.remaining === 'number' ? r.remaining.toLocaleString() : r.remaining} ${r.unit}`
          ).join('\n\n');
          text = `🛠 *Состояние API ресурсов:*\n\n${reportText}`;
        }

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: cb.message.chat.id,
            text,
            parse_mode: 'Markdown',
            reply_markup: { inline_keyboard: inlineKeyboard }
          })
        });
      }

      return NextResponse.json({ ok: true });
    }

    const { message } = body;

    // 2. Handle successful_payment (Telegram Stars payment successful)
    if (message && message.successful_payment) {
      const payment = message.successful_payment;
      const payload = payment.invoice_payload || '';
      const fromUser = message.from || {};
      const telegramId = String(fromUser.id);
      const tgUsername = fromUser.username ? `@${fromUser.username}` : 'без_юзернейма';
      const tgFullName = `${fromUser.first_name || ''} ${fromUser.last_name || ''}`.trim() || 'Пользователь Telegram';

      console.log('[Telegram Stars Webhook] Successful payment received:', {
        charge_id: payment.telegram_payment_charge_id,
        amount: payment.total_amount,
        from: fromUser,
        payload
      });

      try {
        const parts = payload.split(':');
        let rawUserId = parts[0] || '';
        let credits = parseInt(parts[1], 10) || 0;
        let itemId = parts[2] || 'pro';
        let type = parts[3] || 'plan';

        // Fallback defaults if payload was simple
        const { PLANS, normalizePlanId } = await import('@/lib/pricing');
        if (credits === 0) {
          credits = payment.total_amount >= 10000
            ? PLANS.agency.monthlyCredits
            : payment.total_amount >= 3000
              ? PLANS.pro.monthlyCredits
              : PLANS.creator.monthlyCredits;
        }

        const { supabaseAdmin } = await import('@/lib/supabase');
        const { addCredits } = await import('@/lib/credits');

        // 1. Find or create profile in DB
        let targetProfile: any = null;

        if (rawUserId && rawUserId.length > 20) {
          const { data: pById } = await supabaseAdmin
            .from('profiles')
            .select('*')
            .eq('id', rawUserId)
            .maybeSingle();
          targetProfile = pById;
        }

        if (!targetProfile && telegramId) {
          const { data: pByTg } = await supabaseAdmin
            .from('profiles')
            .select('*')
            .eq('telegram_id', telegramId)
            .maybeSingle();
          targetProfile = pByTg;
        }

        // Auto-create profile if missing so payment is NEVER lost
        if (!targetProfile) {
          const newUserId = crypto.randomUUID();
          const { data: newProf, error: createErr } = await supabaseAdmin
            .from('profiles')
            .insert([{
              id: newUserId,
              telegram_id: telegramId,
              full_name: tgFullName,
              tier: 'free',
              subscription_status: 'active',
              credits_balance: 0,
              preferred_language: fromUser.language_code === 'ru' ? 'ru' : 'en'
            }])
            .select('*')
            .single();

          if (createErr) {
            console.error('[Telegram Webhook] Error creating user profile for payment:', createErr);
          } else {
            targetProfile = newProf;
          }
        }

        const targetUserId = targetProfile?.id;
        let dbVerified = false;
        let verifiedProfile: any = null;
        let dbErrorMessage = '';

        if (targetUserId) {
          // 2. Add credits to balance
          await addCredits(supabaseAdmin, targetUserId, credits, 'top_up', {
            provider: 'Telegram Stars ⭐️',
            stars_amount: payment.total_amount,
            telegram_payment_charge_id: payment.telegram_payment_charge_id,
            provider_payment_charge_id: payment.provider_payment_charge_id
          });

          // 3. Update subscription tier
          const targetTier = (type === 'plan' || type === 'plans')
            ? normalizePlanId(itemId)
            : (targetProfile.tier && targetProfile.tier !== 'free' ? targetProfile.tier : 'creator');
          const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

          const { error: updateErr } = await supabaseAdmin
            .from('profiles')
            .update({
              tier: targetTier,
              subscription_status: 'active',
              subscription_expires_at: expiresAt,
              telegram_id: telegramId,
              updated_at: new Date().toISOString()
            })
            .eq('id', targetUserId);

          if (updateErr) {
            dbErrorMessage = updateErr.message;
          }

          // 4. DB Audit Verification
          const { data: checkProf } = await supabaseAdmin
            .from('profiles')
            .select('id, email, full_name, telegram_id, tier, subscription_status, credits_balance, subscription_expires_at')
            .eq('id', targetUserId)
            .single();

          verifiedProfile = checkProf;
          dbVerified = Boolean(checkProf && checkProf.subscription_status === 'active' && checkProf.credits_balance >= credits);
        } else {
          dbErrorMessage = 'Could not locate or create user profile for payment';
        }

        // 5. User Telegram Confirmation
        const locale = (fromUser.language_code === 'ru') ? 'ru' : 'en';
        const userMsg = locale === 'ru'
          ? `⭐️ *Оплата успешно получена!*\n\nНа ваш баланс в Студии зачислено *${credits}* кредитов. Ваш тариф обновлен до *${(verifiedProfile?.tier || itemId).toUpperCase()}*. Спасибо за поддержку! 🚀`
          : `⭐️ *Payment successfully received!*\n\nYour Studio balance has been credited with *${credits}* credits. Plan upgraded to *${(verifiedProfile?.tier || itemId).toUpperCase()}*. Thank you for your support! 🚀`;

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: message.chat.id,
            text: userMsg,
            parse_mode: 'Markdown',
          }),
        });

        // 6. Detailed Audit Report to Superadmin Bot
        const ADMIN_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '260669598';
        const productLabel = type === 'plan' || type === 'plans' ? `Подписка ${itemId.toUpperCase()}` : `Пакет ${credits} CR`;

        const adminReportText =
          `💰 <b>ПОСТУПИЛА ОПЛАТА TELEGRAM STARS!</b> ⭐️\n\n` +
          `<b>📦 Продукт:</b> <code>${productLabel}</code>\n` +
          `<b>⭐️ Сумма Stars:</b> <b>${payment.total_amount} XTR</b> (~$${(payment.total_amount * 0.013).toFixed(2)})\n` +
          `<b>⚡ Начислено:</b> <code>+${credits.toLocaleString()} CR</code>\n` +
          `<b>🆔 Telegram Charge ID:</b> <code>${payment.telegram_payment_charge_id}</code>\n\n` +
          `<b>👤 ПОКУПАТЕЛЬ:</b>\n` +
          `• <b>Имя:</b> ${tgFullName} (${tgUsername})\n` +
          `• <b>Telegram ID:</b> <code>${telegramId}</code>\n` +
          `• <b>Email в системе:</b> <code>${verifiedProfile?.email || 'Не привязан'}</code>\n` +
          `• <b>User ID в БД:</b> <code>${targetUserId || 'N/A'}</code>\n\n` +
          `<b>🔍 ПРОВЕРКА ЗАЧИСЛЕНИЯ В БД (Supabase Audit):</b>\n` +
          (dbVerified
            ? `🟢 <b>ДОСТУП УСПЕШНО ВЫДАН И ПОДТВЕРЖДЕН В БД!</b>\n` +
              `• <b>Активированный Тариф:</b> <code>${(verifiedProfile?.tier || 'PRO').toUpperCase()}</code>\n` +
              `• <b>Статус подписки:</b> <code>${(verifiedProfile?.subscription_status || 'ACTIVE').toUpperCase()}</code>\n` +
              `• <b>Новый баланс:</b> <code>${verifiedProfile?.credits_balance?.toLocaleString()} CR</code>\n` +
              `• <b>Активно до:</b> <code>${verifiedProfile?.subscription_expires_at ? new Date(verifiedProfile.subscription_expires_at).toLocaleDateString('ru-RU') : '30 дней'}</code>`
            : `🔴 <b>СБОЙ ЗАЧИСЛЕНИЯ В БД! НЕОБХОДИМО ВНИМАНИЕ!</b>\n` +
              `• <b>Причина:</b> <code>${dbErrorMessage || 'Ошибка проверки записи'}</code>`
          );

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: ADMIN_ID,
            text: adminReportText,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '💬 Ответить пользователю', url: `tg://user?id=${telegramId}` },
                  { text: '🌐 В Админ-панель', url: 'https://www.virale.uno/ru/app/admin' }
                ]
              ]
            }
          })
        });

        // Record event in user_events audit log
        supabaseAdmin.from('user_events').insert({
          user_id: targetProfile?.id || null,
          event_name: 'payment_success',
          properties: {
            product: productLabel,
            stars: payment.total_amount,
            credits,
            telegram_payment_charge_id: payment.telegram_payment_charge_id,
            telegramId,
            tgUsername
          }
        }).catch(() => {});

        console.log(`[Telegram Stars Webhook] Successfully processed payment for ${telegramId}. Verified: ${dbVerified}`);
      } catch (err: any) {
        console.error('[Telegram Stars Webhook] Failed to process successful payment:', err);
      }

      return NextResponse.json({ ok: true });
    }

    if (!message || !message.text || !message.from) {
      return NextResponse.json({ ok: true });
    }

    const chatId = message.chat.id;
    const user = message.from;
    const text = message.text;

    // Handle /start
    if (text.startsWith('/start')) {
      const payload = text.split(' ')[1];
      
      if (payload === 'auth') {
        // Frictionless Auth Flow
        // Generate a signed message for the web app to verify
        const authData: Record<string, any> = {
          id: user.id,
          first_name: user.first_name || 'Creator',
          auth_date: Math.floor(Date.now() / 1000)
        };
        if (user.username) {
          authData.username = user.username;
        }
        if (user.last_name) {
          authData.last_name = user.last_name;
        }

        // Create check hash
        const dataCheckArr = Object.entries(authData)
          .filter(([key, val]) => key !== 'hash' && val !== undefined && val !== null)
          .sort()
          .map(([key, value]) => `${key}=${value}`);
        
        const dataCheckString = dataCheckArr.join('\n');
        
        const secretKey = crypto.createHash('sha256')
          .update(TELEGRAM_BOT_TOKEN)
          .digest();
        
        const hash = crypto.createHmac('sha256', secretKey)
          .update(dataCheckString)
          .digest('hex');

        const params = new URLSearchParams({
          ...Object.fromEntries(Object.entries(authData).map(([k, v]) => [k, String(v)])),
          hash
        });

        const locale = user.language_code === 'ru' ? 'ru' : 'en';
        const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.virale.uno';
        const callbackPath = locale === 'ru' ? '/ru/auth/telegram/callback' : '/auth/telegram/callback';
        const authUrl = `${baseUrl}${callbackPath}?${params.toString()}`;

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: locale === 'ru' 
              ? `Добро пожаловать в Viral Studio! 🚀\n\nНажмите кнопку ниже, чтобы войти и начать создавать потрясающие видео.`
              : `Welcome to Viral Studio! 🚀\n\nClick the button below to sign in and start creating amazing videos.`,
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: locale === 'ru' ? '🚀 Войти в Студию' : '🚀 Sign In to Studio',
                    url: authUrl
                  }
                ]
              ]
            }
          })
        });
      } else if (payload && payload.startsWith('link_')) {
        const targetUserId = payload.replace('link_', '');
        const { supabaseAdmin } = await import('@/lib/supabase');
        const { addCredits } = await import('@/lib/credits');

        const { data: profile } = await supabaseAdmin
          .from('profiles')
          .select('id, telegram_id, credits_balance')
          .eq('id', targetUserId)
          .single();

        if (profile) {
          const { data: existingBonus } = await supabaseAdmin
            .from('credit_transactions')
            .select('id')
            .eq('user_id', targetUserId)
            .eq('transaction_type', 'telegram_connect_bonus')
            .maybeSingle();

          const alreadyRewarded = Boolean(profile.telegram_id) || Boolean(existingBonus);
          await supabaseAdmin
            .from('profiles')
            .update({
              telegram_id: String(user.id),
            })
            .eq('id', targetUserId);

          let bonusText = '';
          const locale = user.language_code === 'ru' ? 'ru' : 'en';
          if (!alreadyRewarded) {
            await addCredits(supabaseAdmin, targetUserId, 10, 'telegram_connect_bonus');
            bonusText = locale === 'ru' 
              ? `\n\n🎁 *Вам зачислено +10 CR бонуса!* Наслаждайтесь созданием вирального контента.`
              : `\n\n🎁 *+10 CR Bonus credited to your account!* Enjoy creating viral content.`;
          } else {
            bonusText = locale === 'ru'
              ? `\n\nℹ️ *Ваш аккаунт уже был подключен ранее (бонус +10 CR начисляется единоразово).*`
              : `\n\nℹ️ *Your account was previously linked (the +10 CR bonus is granted once).*`;
          }


          const linkSuccessMsg = locale === 'ru'
            ? `🎉 *Аккаунт успешно подключен к Telegram!*${bonusText}\n\nТеперь вы будете получать автоматические трендовые сценарии и уведомления прямо сюда.`
            : `🎉 *Account successfully linked to Telegram!*${bonusText}\n\nYou will now receive automated trend digests and notifications here.`;

          await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: linkSuccessMsg,
              parse_mode: 'Markdown',
              reply_markup: {
                inline_keyboard: [
                  [
                    {
                      text: locale === 'ru' ? '🚀 Открыть Студию' : '🚀 Open Studio',
                      url: 'https://www.virale.uno/app/ideas'
                    }
                  ]
                ]
              }
            })
          });
        }
      } else if (payload && payload.startsWith('payout_')) {
        const payoutId = payload.replace('payout_', '');
        const { supabaseAdmin } = await import('@/lib/supabase');

        const { data: payoutReq } = await supabaseAdmin
          .from('payout_requests')
          .select('*, user:profiles(id, full_name, email, tier, partner_balance_usd, telegram_id)')
          .eq('id', payoutId)
          .single();

        const targetUserId = payoutReq?.user_id || payoutReq?.user?.id;
        if (targetUserId) {
          await supabaseAdmin
            .from('profiles')
            .update({
              telegram_id: String(user.id),
            })
            .eq('id', targetUserId);
        }

        const locale = user.language_code === 'ru' ? 'ru' : 'en';
        const amountUsd = payoutReq ? Number(payoutReq.amount_usd).toFixed(2) : '100.00';

        const payoutAckText = locale === 'ru'
          ? `💳 *Ваша заявка на вывод средств ($${amountUsd} USD) принята!*\n\nГлавный администратор проверяет реквизиты. Вы можете писать любые уточнения прямым сообщением в этот бот — они моментально доставляются админу.`
          : `💳 *Your payout request ($${amountUsd} USD) has been received!*\n\nThe SuperAdmin is verifying your details. You can reply directly in this chat to reach the admin.`;

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: payoutAckText,
            parse_mode: 'Markdown',
          }),
        });

        // Send alert to Superadmin
        const ADMIN_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '260669598';
        const userNameStr = `${user.first_name || ''} ${user.last_name || ''}`.trim() || payoutReq?.user?.full_name || 'Творец';
        const userUsername = user.username ? `@${user.username}` : 'без_юзернейма';

        const adminAlertText = 
          `💸 <b>НОВАЯ ЗАЯВКА НА ВЫВОД ПАРТНЁРСКИХ СРЕДСТВ</b>\n\n` +
          `<b>👤 Пользователь:</b> ${userNameStr} (${userUsername})\n` +
          `<b>📧 Email:</b> <code>${payoutReq?.user?.email || 'N/A'}</code>\n` +
          `<b>🆔 User ID:</b> <code>${targetUserId || 'N/A'}</code>\n` +
          `<b>💰 Сумма к выводу:</b> <b>$${amountUsd} USD</b>\n` +
          `<b>👑 Тариф:</b> <b>${(payoutReq?.user?.tier || 'free').toUpperCase()}</b>\n` +
          `<b>💳 Метод:</b> <code>${payoutReq?.payout_method || 'USDT TRC-20 / Card'}</code>\n` +
          `<b>📌 Реквизиты:</b> <code>${payoutReq?.payout_details || 'Не указаны (запросить в чате)'}</code>\n\n` +
          `👇 <i>Ответьте на это сообщение или перейдите в диалог с пользователем:</i>`;

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: ADMIN_ID,
            text: adminAlertText,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: '💬 Ответить пользователю',
                    url: `tg://user?id=${user.id}`
                  }
                ]
              ]
            }
          })
        });
      } else {
        // Regular welcome with 1-click login and language buttons
        const locale = user.language_code === 'ru' ? 'ru' : 'en';
        const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.virale.uno';

        const authData: Record<string, any> = {
          id: user.id,
          first_name: user.first_name || 'Creator',
          auth_date: Math.floor(Date.now() / 1000)
        };
        if (user.username) {
          authData.username = user.username;
        }
        if (user.last_name) {
          authData.last_name = user.last_name;
        }

        const dataCheckArr = Object.entries(authData)
          .filter(([key, val]) => key !== 'hash' && val !== undefined && val !== null)
          .sort()
          .map(([key, value]) => `${key}=${value}`);
        
        const dataCheckString = dataCheckArr.join('\n');
        const secretKey = crypto.createHash('sha256').update(TELEGRAM_BOT_TOKEN).digest();
        const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

        const params = new URLSearchParams({
          ...Object.fromEntries(Object.entries(authData).map(([k, v]) => [k, String(v)])),
          hash
        });

        const callbackPath = locale === 'ru' ? '/ru/auth/telegram/callback' : '/auth/telegram/callback';
        const oneClickAuthUrl = `${baseUrl}${callbackPath}?${params.toString()}`;
        const studioUrl = oneClickAuthUrl;

        const welcomeMsg = locale === 'ru'
          ? `Привет! Я официальный бот *Viral Studio* 🤖\n\nЯ помогаю создавать трендовый видеоконтент, сценарии и управлять студией.\n\nНажмите кнопку ниже для моментального входа в 1 клик или выберите язык:`
          : `Hello! I'm the official *Viral Studio Bot* 🤖\n\nI help you generate viral scripts, track trends, and deliver content directly to Telegram!\n\nClick below to sign in instantly or choose your language:`;

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: welcomeMsg,
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: locale === 'ru' ? '🚀 Войти в Студию в 1 клик' : '🚀 1-Click Studio Sign In', url: oneClickAuthUrl }
                ],
                [
                  { text: '🇷🇺 Русский', callback_data: 'set_lang_ru' },
                  { text: '🇬🇧 English', callback_data: 'set_lang_en' }
                ],
                [
                  { text: locale === 'ru' ? '🌐 Открыть Студию' : '🌐 Open Studio', url: studioUrl }
                ]
              ]
            }
          })
        });
      }
    } else if (text.startsWith('/language') || text.startsWith('/lang')) {
      const locale = user.language_code === 'ru' ? 'ru' : 'en';
      const promptText = locale === 'ru'
        ? `🌐 *Выберите язык интерфейса и уведомлений:*`
        : `🌐 *Select interface and notification language:*`;

      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: promptText,
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🇷🇺 Русский', callback_data: 'set_lang_ru' },
                { text: '🇬🇧 English', callback_data: 'set_lang_en' }
              ]
            ]
          }
        })
      });
    } else if (text.startsWith('/balance')) {
      const ADMIN_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '260669598';
      if (String(user.id) !== String(ADMIN_ID)) {
        return NextResponse.json({ ok: true });
      }

      const report = await monitoringService.getFullSystemReport();
      const statusEmoji = (s: string) => s === 'critical' ? '🔴' : s === 'warning' ? '🟡' : '🟢';
      
      const reportText = report.map(r => 
        `${statusEmoji(r.status)} *${r.provider}*\n` +
        `Remaining: ${typeof r.remaining === 'number' ? r.remaining.toLocaleString() : r.remaining} ${r.unit}` +
        (r.limit ? ` / ${typeof r.limit === 'number' ? r.limit.toLocaleString() : r.limit}` : '')
      ).join('\n\n');

      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `📊 *System API Balance Report*\n\n${reportText}`,
          parse_mode: 'Markdown'
        })
      });
    } else if (text.startsWith('/sources')) {
      const ADMIN_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '260669598';
      if (String(user.id) !== String(ADMIN_ID)) {
        return NextResponse.json({ ok: true });
      }

      const { getAdminTrafficSourcesReport } = await import('@/lib/admin');
      const sourcesReport = await getAdminTrafficSourcesReport();

      const srcLines = Object.entries(sourcesReport.sourcesBreakdown)
        .map(([src, count]) => `• *${src}*: \`${count}\` чел.`)
        .join('\n');

      const discLines = Object.entries(sourcesReport.discoveryBreakdown)
        .map(([disc, count]) => `• *${disc}*: \`${count}\` чел.`)
        .join('\n');

      const textReport = `🌐 *Отчет по источникам трафика и ИИ-переходам*\n\n` +
        `• Проанализировано пользователей: *${sourcesReport.totalAnalyzed}*\n` +
        `• Переходов из ИИ-сервисов (ChatGPT/Perplexity): *${sourcesReport.aiTrafficCount}*\n` +
        `• Dark Traffic (Прямой на глубокий URL): *${sourcesReport.darkTrafficCount}*\n\n` +
        `*Разбивка по техническим источникам:*\n${srcLines || 'Данных нет'}\n\n` +
        `*Опрос при онбординге (Zero-Party Data):*\n${discLines || 'Данных нет'}`;

      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: textReport,
          parse_mode: 'Markdown'
        })
      });
    } else if (text.startsWith('/admin')) {
      const ADMIN_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '260669598';
      if (String(user.id) !== String(ADMIN_ID)) {
        return NextResponse.json({ ok: true });
      }

      const inlineKeyboard = [
        [
          { text: '📊 Статистика', callback_data: 'admin_stats' },
          { text: '🌐 Источники (ИИ)', callback_data: 'admin_sources' }
        ],
        [
          { text: '👥 Юзеры', callback_data: 'admin_users' },
          { text: '💳 Оплаты', callback_data: 'admin_payments' }
        ],
        [
          { text: '🎟 Создать промокод', callback_data: 'admin_promo_create' },
          { text: '🛠 API Балансы', callback_data: 'admin_balances' }
        ],
        [
          { text: '🌐 Открыть Веб-Панель', url: 'https://www.virale.uno/ru/app/admin' }
        ]
      ];

      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `👑 *Панель Суперадминистратора*\n\nДобро пожаловать, Главный Администратор! Выберите действие ниже или перейдите в веб-версию:`,
          parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: inlineKeyboard }
        })
      });
    } else if (text.startsWith('/promo')) {
      const ADMIN_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '260669598';
      if (String(user.id) !== String(ADMIN_ID)) {
        return NextResponse.json({ ok: true });
      }

      const parts = text.split(' ').filter(Boolean);
      if (parts.length < 3) {
        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: `⚠️ *Формат команды:* \`/promo <пакет> <кредиты> [дней]\`\n\n` +
                  `Примеры:\n` +
                  `• \`/promo scale 10000\` — пакет SCALE, 10,000 CR бессрочно\n` +
                  `• \`/promo pro 5000 30\` — пакет PRO, 5,000 CR на 30 дней\n` +
                  `• \`/promo creator 1000 7\` — пакет CREATOR, 1,000 CR на 7 дней`,
            parse_mode: 'Markdown'
          })
        });
        return NextResponse.json({ ok: true });
      }

      const tierInput = parts[1].toLowerCase();
      const creditsInput = parseInt(parts[2], 10) || 0;
      const daysInput = parts[3] ? parseInt(parts[3], 10) : null;

      const validTiers = ['free', 'creator', 'pro', 'scale'];
      const tier = validTiers.includes(tierInput) ? tierInput : 'scale';

      const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
      const generatedCode = `${tier.toUpperCase()}-${creditsInput >= 1000 ? Math.round(creditsInput / 1000) + 'K' : creditsInput}-${randHex}`;

      const { supabaseAdmin } = await import('@/lib/supabase');
      
      let durLabel = 'Бессрочно (Навсегда)';
      if (daysInput && !isNaN(daysInput) && daysInput > 0) {
        const expDate = new Date(Date.now() + daysInput * 24 * 60 * 60 * 1000);
        durLabel = `${daysInput} Дней (до ${expDate.toLocaleDateString('ru-RU')})`;
      }

      const { error: insertErr } = await supabaseAdmin
        .from('promo_codes')
        .insert([{
          code: generatedCode,
          tier: tier,
          credits_bonus: creditsInput,
          is_used: false,
          used_by: null,
          created_at: new Date().toISOString()
        }]);

      if (insertErr) {
        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: `❌ *Ошибка при создании промокода в БД:* ${insertErr.message}`,
            parse_mode: 'Markdown'
          })
        });
        return NextResponse.json({ ok: true });
      }

      const successText = `🎉 *РАЗОВЫЙ ПРОМОКОД УСПЕШНО СОЗДАН!*\n\n` +
        `🔑 *Промокод:* \`${generatedCode}\`\n\n` +
        `📦 *Пакет:* \`${tier.toUpperCase()}\`\n` +
        `⚡ *Токены/Кредиты:* \`+${creditsInput.toLocaleString()} CR\`\n` +
        `⏰ *Срок действия:* \`${durLabel}\`\n` +
        `🔒 *Ограничение:* \`Одноразовый (1 активация)\`\n\n` +
        `💡 _Скопируйте код кликом и отправьте пользователю. Он активируется в разделе Профиль -> Активация промокода._`;

      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: successText,
          parse_mode: 'Markdown'
        })
      });
      return NextResponse.json({ ok: true });
    } else if (text.startsWith('/support') || (text.startsWith('/start') && text.includes('support'))) {
      const locale = user.language_code === 'ru' ? 'ru' : 'en';
      const supportPrompt = locale === 'ru'
        ? `💬 *Служба Поддержки Viral Studio*\n\nНапишите ваш вопрос, сообщение или отзыв прямо в этот чат!\nОно будет немедленно доставлено суперадминистратору.`
        : `💬 *Viral Studio Support*\n\nSend your question or feedback directly in this chat!\nIt will be delivered immediately to the SuperAdmin.`;

      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: supportPrompt,
          parse_mode: 'Markdown'
        })
      });
    } else if (text.startsWith('/help')) {
      const locale = user.language_code === 'ru' ? 'ru' : 'en';
      const helpText = locale === 'ru'
        ? `🤖 *Помощник Viral Studio*\n\n` +
          `• /start — Войти в личный кабинет\n` +
          `• /support — Написать в поддержку суперадмину\n` +
          `• /admin — Панель администратора\n` +
          `• /balance — Проверить ресурсы (только для админов)\n` +
          `• Отправляйте любые вопросы и сообщения боту — они передаются админу.`
        : `🤖 *Viral Studio Assistant*\n\n` +
          `• /start — Sign in to your dashboard\n` +
          `• /support — Contact support / admin\n` +
          `• /admin — SuperAdmin Control Menu\n` +
          `• /balance — Check API limits (Admin only)\n` +
          `• Send any text message to reach support directly.`;

      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: helpText,
          parse_mode: 'Markdown'
        })
      });
    } else if (!text.startsWith('/')) {
      // Regular user text message -> Forward to SuperAdmin if sender is not the SuperAdmin
      const ADMIN_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '260669598';
      
      if (String(user.id) === String(ADMIN_ID)) {
        // Admin sent a text message -> check if replying to a forwarded support inquiry
        if (message.reply_to_message) {
          const originalText = message.reply_to_message.text || message.reply_to_message.caption || '';
          
          const tgIdMatch = originalText.match(/(?:Telegram ID|tg id|tg):\s*<code>?(\d+)<\/code>?/i);
          const userIdMatch = originalText.match(/(?:User ID|user_id):\s*<code>?([a-zA-Z0-9_-]+)<\/code>?/i);

          const targetTelegramId = tgIdMatch ? tgIdMatch[1] : null;
          const targetUserId = userIdMatch ? userIdMatch[1] : null;

          if (!targetTelegramId && !targetUserId) {
            await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: ADMIN_ID,
                text: '⚠️ Не удалось определить получателя (Telegram ID или User ID) из исходного сообщения.',
                reply_to_message_id: message.message_id
              })
            });
            return NextResponse.json({ ok: true });
          }

          const { supportService } = await import('@/lib/supportService');
          let deliveredToTg = false;
          let deliveredToApp = false;

          // 1. Send anonymous reply to user in Telegram (from @Viralengin_bot)
          if (targetTelegramId) {
            try {
              const tgRes = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  chat_id: targetTelegramId,
                  text: `💬 <b>Служба поддержки Viral Studio:</b>\n\n${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}`,
                  parse_mode: 'HTML'
                })
              });
              const tgData = await tgRes.json();
              if (tgData.ok) {
                deliveredToTg = true;
              }
            } catch (tgErr) {
              console.error('[Admin Reply] Failed to send Telegram message to user:', tgErr);
            }
          }

          // 2. Save reply to Web App Support Dialog
          const appTarget = targetUserId || targetTelegramId;
          if (appTarget) {
            try {
              const saveRes = await supportService.saveAdminReply(appTarget, text);
              if (saveRes.success) {
                deliveredToApp = true;
              }
            } catch (appErr) {
              console.error('[Admin Reply] Failed to save reply to app:', appErr);
            }
          }

          // 3. Confirm to Admin
          const statusParts = [];
          if (deliveredToTg) statusParts.push('📱 Telegram (анонимно от лица бота)');
          if (deliveredToApp) statusParts.push('🌐 Веб-приложение (в открытый диалог)');
          const deliverySummary = statusParts.length > 0 ? statusParts.join(' и ') : '⚠️ Сохранено в системе';

          const ackReport =
            `✅ <b>ОТВЕТ УСПЕШНО ДОСТАВЛЕН!</b>\n\n` +
            `<b>👤 Кому:</b> ${targetTelegramId ? `TG: <code>${targetTelegramId}</code>` : ''} ${targetUserId ? `User: <code>${targetUserId}</code>` : ''}\n` +
            `<b>🚀 Каналы доставки:</b> ${deliverySummary}\n\n` +
            `<b>💬 Ваш ответ:</b>\n` +
            `${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}\n\n` +
            `<i>Пользователь видит ответ анонимно от лица «Службы поддержки Viral Studio».</i>`;

          await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: ADMIN_ID,
              text: ackReport,
              parse_mode: 'HTML',
              reply_to_message_id: message.message_id
            })
          });

          return NextResponse.json({ ok: true });
        }
      } else {
        // Regular user text message -> Forward to SuperAdmin
        const userNameStr = `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Пользователь';
        const userUsername = user.username ? `@${user.username}` : 'без_юзернейма';

        // Check if user has an existing web profile
        let webUserId = '';
        try {
          const { supabaseAdmin } = await import('@/lib/supabase');
          const { data: prof } = await supabaseAdmin
            .from('profiles')
            .select('id')
            .eq('telegram_id', String(user.id))
            .maybeSingle();
          if (prof?.id) webUserId = prof.id;

          // Save to support dialog history
          const { supportService } = await import('@/lib/supportService');
          if (webUserId) {
            await supportService.saveUserMessage(webUserId, text, userNameStr);
          }
        } catch (e) {}

        const forwardHeader = `🆘 <b>ОБРАЩЕНИЕ В ПОДДЕРЖКУ (ИЗ TELEGRAM)</b>\n\n` +
          `<b>👤 От:</b> ${userNameStr} (${userUsername})\n` +
          `<b>🆔 Telegram ID:</b> <code>${user.id}</code>\n` +
          (webUserId ? `<b>🆔 User ID:</b> <code>${webUserId}</code>\n` : '') +
          `\n💬 <b>Сообщение:</b>\n` +
          `${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}\n\n` +
          `👉 <i>Ответьте (Reply) на это сообщение в Telegram, чтобы отправить ответ пользователю анонимно!</i>`;

        // Forward to SuperAdmin
        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: ADMIN_ID,
            text: forwardHeader,
            parse_mode: 'HTML'
          })
        });

        // Reply confirmation to the user
        const locale = user.language_code === 'ru' ? 'ru' : 'en';
        const ackText = locale === 'ru'
          ? `✅ *Ваше сообщение доставлено в службу поддержки!*\n\nАдминистратор ответит вам прямо в этот чат.`
          : `✅ *Your message has been delivered to support!*\n\nAn administrator will reply directly here.`;

        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: ackText,
            parse_mode: 'Markdown'
          })
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Bot webhook error:', error);
    return NextResponse.json({ ok: true }); // Always return 200 to Telegram
  }
}
