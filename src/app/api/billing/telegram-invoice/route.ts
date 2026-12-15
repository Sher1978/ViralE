import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth';
import { notifyPaymentAttempt } from '@/lib/telegram';
import { PLANS, TOP_UP_PACKAGES, normalizePlanId } from '@/lib/pricing';

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

export async function POST(req: Request) {
  if (!TELEGRAM_BOT_TOKEN) {
    return NextResponse.json({ error: 'Telegram bot token is not configured on the server' }, { status: 500 });
  }

  try {
    const user = await getAuthenticatedUser();
    const userId = user.id;

    const { type, id, locale } = await req.json();
    const isRu = locale === 'ru';

    let title = '';
    let description = '';
    let credits = 0;
    let starsCount = 0;
    let itemId = String(id);

    if (type === 'topup') {
      const idx = parseInt(itemId, 10);
      const pkg = Number.isInteger(idx)
        ? TOP_UP_PACKAGES[idx]
        : TOP_UP_PACKAGES.find((p) => p.id === itemId);
      if (!pkg) {
        return NextResponse.json({ error: 'Invalid top-up package index' }, { status: 400 });
      }
      itemId = pkg.id;
      title = isRu
        ? `Пополнение: +${pkg.credits} Кредитов (~${pkg.approxVideos} видео)`
        : `Refill: +${pkg.credits} Credits (~${pkg.approxVideos} videos)`;
      description = isRu
        ? `Покупка ${pkg.credits} кредитов (не сгорают, подходят для авто-монтажа и генерации скиллов)`
        : `Purchase ${pkg.credits} credits (never expire, valid for auto-editing & custom skills)`;
      credits = pkg.credits;
      starsCount = pkg.starsPrice;
    } else if (type === 'plans' || type === 'plan') {
      const normalized = normalizePlanId(itemId);
      const plan = PLANS[normalized];
      if (!plan || plan.id === 'free') {
        return NextResponse.json({ error: 'Invalid plan ID' }, { status: 400 });
      }
      itemId = plan.id;
      title = isRu
        ? `Подписка ${plan.name} (${plan.monthlyCredits} CR)`
        : `${plan.name} Subscription (${plan.monthlyCredits} CR)`;
      description = isRu
        ? `Активация тарифа ${plan.name}: ${plan.monthlyCredits} кредитов/мес и до ${plan.maxSkills} персональных скиллов`
        : `Activate ${plan.name} plan: ${plan.monthlyCredits} credits/mo and up to ${plan.maxSkills} custom montage skills`;
      credits = plan.monthlyCredits;
      starsCount = plan.starsPrice;
    } else {
      return NextResponse.json({ error: 'Invalid checkout type' }, { status: 400 });
    }

    // Format: userId:creditsAmount:packageOrPlanId:checkoutType (under 128 bytes)
    const payload = `${userId}:${credits}:${itemId}:${type}`;

    console.log(`[Telegram Stars] Generating invoice link for User: ${userId}, Amount: ${starsCount} XTR, Payload: ${payload}`);

    const tgResponse = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/createInvoiceLink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        description,
        payload,
        provider_token: '', // Must be empty string for Telegram Stars (XTR)
        currency: 'XTR',
        prices: [
          {
            label: isRu ? 'Звезды Telegram' : 'Telegram Stars',
            amount: starsCount,
          },
        ],
      }),
    });

    const data = await tgResponse.json();

    if (!data.ok) {
      console.error('[Telegram Stars] Invoice link creation failed:', data);
      return NextResponse.json({ error: data.description || 'Failed to generate invoice link' }, { status: 400 });
    }

    notifyPaymentAttempt({
      userId,
      userEmail: user.email,
      fullName: user.user_metadata?.full_name,
      title,
      credits,
      starsCount,
      type
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      invoiceLink: data.result,
    });

  } catch (error: any) {
    console.error('[Telegram Stars] Invoice generation exception:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
